//! The desk is tried against the real pot contract, as it is on the network.

extern crate std;

use core::cell::Cell;
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig, Events as _, Ledger as _,
    },
    vec, xdr, IntoVal, InvokeError, TryFromVal,
};
use std::{rc::Rc, str::FromStr, string::ToString, vec::Vec as StdVec};

use super::*;
use pot::Proof;

const XLM: i128 = 10_000_000;
const DAY: u64 = 86_400;
const NOW: u64 = 1_800_000_000;
/// How many units of the token there are, and so what its issuer promises.
const MOST: i128 = 1_000;

struct Town {
    env: Env,
    xlm: Address,
    pots: pot::Client<'static>,
    desk: DudkeyDeskClient<'static>,
    issuer: Address,
    token: Address,
    /// Owns all units that should exist.
    holder: Address,
    accounts: Cell<u8>,
}

impl Town {
    /// A token whose issuer has put 100 XLM on "never more than 1,000 units".
    fn new() -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.ledger().set_timestamp(NOW);
        env.cost_estimate().budget().reset_unlimited();
        env.mock_all_auths_allowing_non_root_auth();
        let xlm = classic(&env, xdr::Asset::Native);
        let pots = pot::Client::new(&env, &env.register(pot::WASM, (&xlm,)));
        let desk = env.register(DudkeyDesk, (&pots.address, &xlm, DAY));
        let desk = DudkeyDeskClient::new(&env, &desk);
        let mut town = Town {
            holder: Address::generate(&env),
            issuer: xlm.clone(),
            token: xlm.clone(),
            env,
            xlm,
            pots,
            desk,
            accounts: Cell::new(0),
        };
        (town.issuer, town.token) = town.new_token(0);
        town.make(&town.holder, MOST);
        town.promise(&town.issuer, MOST, 100 * XLM, NOW + 30 * DAY);
        town
    }

    /// The same, but the issuer can also take units back and freeze people.
    fn strict() -> Self {
        let mut town = Town::new();
        let flags =
            xdr::AccountFlags::RevocableFlag as u32 | xdr::AccountFlags::ClawbackEnabledFlag as u32;
        (town.issuer, town.token) = town.new_token(flags);
        town.make(&town.holder, MOST);
        town.promise(&town.issuer, MOST, 100 * XLM, NOW + 30 * DAY);
        town
    }

    fn new_token(&self, flags: u32) -> (Address, Address) {
        let (issuer, id) = self.account(flags);
        let asset = xdr::Asset::CreditAlphanum4(xdr::AlphaNum4 {
            asset_code: xdr::AssetCode4(*b"DUD\0"),
            issuer: id,
        });
        (issuer, classic(&self.env, asset))
    }

    /// An account with 100,000 XLM, as the network would store it.
    fn account(&self, flags: u32) -> (Address, xdr::AccountId) {
        self.accounts.set(self.accounts.get() + 1);
        let key = xdr::Uint256([self.accounts.get(); 32]);
        let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(key));
        let account = xdr::AccountEntry {
            account_id: id.clone(),
            balance: (100_000 * XLM) as i64,
            seq_num: xdr::SequenceNumber(0),
            num_sub_entries: 0,
            inflation_dest: None,
            flags,
            home_domain: Default::default(),
            thresholds: xdr::Thresholds([1, 0, 0, 0]),
            signers: Default::default(),
            ext: xdr::AccountEntryExt::V0,
        };
        let account_id = id.clone();
        let key = xdr::LedgerKey::Account(xdr::LedgerKeyAccount { account_id });
        self.write(key, xdr::LedgerEntryData::Account(account));
        (xdr::ScAddress::Account(id.clone()).into_val(&self.env), id)
    }

    /// Lets an account hold up to `limit` units, as the network would store it.
    fn trust(&self, id: &xdr::AccountId, limit: i64) {
        let name = self.units(&self.token).name().to_string();
        let issuer = xdr::AccountId::from_str(&name[4..]).unwrap();
        let asset = xdr::TrustLineAsset::CreditAlphanum4(xdr::AlphaNum4 {
            asset_code: xdr::AssetCode4(*b"DUD\0"),
            issuer,
        });
        let line = xdr::TrustLineEntry {
            account_id: id.clone(),
            asset: asset.clone(),
            balance: 0,
            limit,
            flags: xdr::TrustLineFlags::AuthorizedFlag as u32,
            ext: xdr::TrustLineEntryExt::V0,
        };
        let account_id = id.clone();
        let key = xdr::LedgerKey::Trustline(xdr::LedgerKeyTrustLine { account_id, asset });
        self.write(key, xdr::LedgerEntryData::Trustline(line));
    }

    fn write(&self, key: xdr::LedgerKey, data: xdr::LedgerEntryData) {
        let entry = xdr::LedgerEntry {
            last_modified_ledger_seq: 0,
            data,
            ext: xdr::LedgerEntryExt::V0,
        };
        let host = self.env.host();
        host.add_ledger_entry(&Rc::new(key), &Rc::new(entry), None)
            .unwrap();
    }

    /// The issuer makes units for somebody.
    fn make(&self, who: &Address, units: i128) {
        self.units(&self.token).transfer(&self.issuer, who, &units);
    }

    /// Somebody puts money on the promise that there will never be more than `most` units.
    fn promise(&self, funder: &Address, most: i128, xlm: i128, ends: u64) -> u32 {
        let home = self.account(0).0;
        self.pots
            .open(funder, &home, &self.token, &most, &xlm, &ends)
    }

    fn units(&self, token: &Address) -> TokenClient<'static> {
        TokenClient::new(&self.env, token)
    }

    /// Who has what: units, and whole XLM.
    fn has(&self, who: &Address) -> (i128, i128) {
        let xlm = self.units(&self.xlm).balance(who);
        (
            self.units(&self.token)
                .try_balance(who)
                .map_or(0, Result::unwrap),
            xlm / XLM,
        )
    }

    /// The holder offers 400 units for 50 XLM, on the first pot.
    fn offer(&self) -> u32 {
        self.desk
            .offer(&self.holder, &self.token, &0, &400, &(50 * XLM))
    }

    /// Somebody still has the issuer's key and shows it. Returns whether a pot paid.
    fn show_a_key(&self, pot: u32) -> bool {
        let (finder, to) = (self.account(0).0, Address::generate(&self.env));
        let proof = Proof::Issuer(to);
        let claimed = self.pots.try_claim(&self.token, &pot, &finder, &proof);
        claimed.is_ok()
    }

    fn go_to(&self, time: u64) {
        self.env.ledger().set_timestamp(time);
    }
}

/// The built-in contract of a classic asset.
fn classic(env: &Env, asset: xdr::Asset) -> Address {
    let create = xdr::HostFunction::CreateContract(xdr::CreateContractArgs {
        contract_id_preimage: xdr::ContractIdPreimage::Asset(asset),
        executable: xdr::ContractExecutable::StellarAsset,
    });
    let id = env.host().invoke_function(create).unwrap();
    Address::try_from_val(env, &id).unwrap()
}

/// The number of the error that stopped a call. None, if a signature was missing.
fn stopped<T, C>(
    result: Result<Result<T, C>, Result<soroban_sdk::Error, InvokeError>>,
) -> Option<u32> {
    let error = match result {
        Ok(_) => panic!("nothing stopped it"),
        Err(Ok(error)) => InvokeError::from(error),
        Err(Err(error)) => error,
    };
    match error {
        InvokeError::Contract(number) => Some(number),
        InvokeError::Abort => None,
    }
}

const fn no(error: Error) -> Option<u32> {
    Some(error as u32)
}

// ---- A sale ----

#[test]
fn a_sale_waits_a_day_and_then_both_get_what_they_came_for() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    assert_eq!(town.has(&town.holder), (600, 0));
    let offered = town.desk.sale(&sale).unwrap();
    assert_eq!((offered.units, offered.buyer), (400, None));

    town.desk.buy(&sale, &buyer, &MOST);
    assert_eq!(town.has(&buyer), (0, 99_950));
    assert_eq!(town.has(&town.desk.address), (400, 50));
    let sold = town.desk.sale(&sale).unwrap();
    assert_eq!((sold.buyer, sold.until), (Some(buyer.clone()), NOW + DAY));
    town.go_to(NOW + DAY - 1);
    assert_eq!(stopped(town.desk.try_settle(&sale)), no(Error::TooEarly));

    town.go_to(NOW + DAY);
    assert!(town.desk.settle(&sale));
    assert_eq!(town.has(&buyer), (400, 99_950));
    assert_eq!(town.has(&town.holder), (600, 50));
    assert_eq!(town.has(&town.desk.address), (0, 0));
    assert_eq!(town.desk.sale(&sale), None);
    assert_eq!(stopped(town.desk.try_settle(&sale)), no(Error::NoSuchSale));
}

#[test]
fn a_broken_promise_calls_the_sale_off_at_once() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.desk.buy(&sale, &buyer, &MOST);

    town.go_to(NOW + 60);
    assert!(town.show_a_key(0));

    assert!(!town.desk.settle(&sale));
    assert_eq!(town.has(&buyer), (0, 100_000));
    assert_eq!(town.has(&town.holder), (1_000, 0));
    // From here on nobody sells this token here.
    let again = town
        .desk
        .try_offer(&town.holder, &town.token, &0, &400, &(50 * XLM));
    assert_eq!(stopped(again), no(Error::PotIsEmpty));
}

#[test]
fn a_thief_who_sells_new_units_first_gets_nothing_if_anybody_looks() {
    let town = Town::new();
    let (thief, buyer) = (Address::generate(&town.env), town.account(0).0);
    let watcher = town.account(0).0;
    town.make(&thief, 5_000);
    let sale = town
        .desk
        .offer(&thief, &town.token, &0, &5_000, &(100 * XLM));
    town.desk.buy(&sale, &buyer, &MOST);

    // Everybody can see that the desk alone holds more than there should be. No key needed.
    town.go_to(NOW + DAY - 1);
    let too_many = Proof::Holders(vec![&town.env, town.desk.address.clone()]);
    town.pots.claim(&town.token, &0, &watcher, &too_many);
    town.go_to(NOW + 9 * DAY);

    assert!(!town.desk.settle(&sale));
    assert_eq!(town.has(&watcher), (0, 100_100));
    assert_eq!(town.has(&buyer), (0, 100_000));
    assert_eq!(town.has(&thief), (5_000, 0));
}

#[test]
fn what_happens_after_the_wait_does_not_change_a_sale() {
    for settled_late in [false, true] {
        let town = Town::new();
        let buyer = town.account(0).0;
        let sale = town.offer();
        town.desk.buy(&sale, &buyer, &MOST);
        town.go_to(NOW + DAY);
        assert!(town.show_a_key(0));
        if settled_late {
            town.go_to(NOW + 100 * DAY);
        }

        assert!(town.desk.settle(&sale));
        assert_eq!(town.has(&town.holder), (600, 50));
    }
}

#[test]
fn a_sale_counts_although_the_pot_went_home_since() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.go_to(NOW + 29 * DAY);
    town.desk.buy(&sale, &buyer, &MOST);
    town.go_to(NOW + 30 * DAY);
    town.pots.refund(&town.token, &0);

    assert!(town.desk.settle(&sale));
    assert_eq!(town.has(&buyer), (400, 99_950));
}

// ---- Which pots are good enough ----

#[test]
fn only_the_promise_of_the_issuer_counts() {
    let town = Town::new();
    let stranger = town.account(0).0;
    let pot = town.promise(&stranger, MOST, 100 * XLM, NOW + 30 * DAY);

    let offered = town
        .desk
        .try_offer(&town.holder, &town.token, &pot, &400, &(50 * XLM));

    assert_eq!(stopped(offered), no(Error::NotFromTheIssuer));
}

#[test]
fn a_pot_has_to_exist_to_outlast_the_wait_and_to_hold_the_price() {
    let town = Town::new();
    let offer = |pot: u32, price: i128| {
        stopped(
            town.desk
                .try_offer(&town.holder, &town.token, &pot, &400, &price),
        )
    };
    let short = town.promise(&town.issuer, MOST, 100 * XLM, NOW + DAY - 1);

    assert_eq!(offer(7, XLM), no(Error::NoSuchPot));
    assert_eq!(offer(short, XLM), no(Error::PotEndsTooSoon));
    assert_eq!(offer(0, 100 * XLM + 1), no(Error::PotIsTooSmall));
    assert_eq!(offer(0, 0), no(Error::BadAmount));
    // XLM itself, or a contract that only looks like a token, can have no pot.
    let other = town.desk.try_offer(&town.holder, &town.xlm, &0, &400, &XLM);
    assert_eq!(stopped(other), no(Error::NoSuchPot));
}

#[test]
fn a_pot_is_looked_at_again_when_somebody_buys() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let (first, second) = (town.offer(), town.offer());

    town.go_to(NOW + 29 * DAY + 1);
    assert_eq!(
        stopped(town.desk.try_buy(&first, &buyer, &MOST)),
        no(Error::PotEndsTooSoon)
    );
    assert!(town.show_a_key(0));
    assert_eq!(
        stopped(town.desk.try_buy(&second, &buyer, &MOST)),
        no(Error::PotIsEmpty)
    );
    assert_eq!(town.has(&buyer), (0, 100_000));
}

#[test]
fn the_buyer_says_how_many_units_there_may_be() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();

    assert_eq!(
        stopped(town.desk.try_buy(&sale, &buyer, &(MOST - 1))),
        no(Error::PromiseIsTooWeak)
    );
    town.desk.buy(&sale, &buyer, &MOST);
}

#[test]
fn all_the_money_that_waits_for_a_token_is_never_more_than_its_pot() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sell = |units: i128, price: i128| {
        town.desk
            .offer(&town.holder, &town.token, &0, &units, &price)
    };
    let (first, second, third) = (town.offer(), town.offer(), sell(100, 50 * XLM));
    let small = sell(1, 1);
    let buy = |sale: u32| town.desk.try_buy(&sale, &buyer, &MOST);

    // Twice 50 XLM is what the pot holds.
    buy(first).unwrap().unwrap();
    buy(second).unwrap().unwrap();
    assert_eq!(stopped(buy(small)), no(Error::PotIsTooSmall));

    // Once a sale is settled there is room for as much again, and not for more.
    town.go_to(NOW + DAY);
    town.desk.settle(&first);
    buy(third).unwrap().unwrap();
    assert_eq!(stopped(buy(small)), no(Error::PotIsTooSmall));
}

// ---- Who may do what ----

#[test]
fn only_the_seller_can_take_units_back_and_only_while_nobody_has_paid() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let (first, second) = (town.offer(), town.offer());

    town.desk.withdraw(&first);
    assert_eq!(town.env.auths()[0].0, town.holder);
    assert_eq!(town.has(&town.holder), (600, 0));
    assert_eq!(town.desk.sale(&first), None);

    town.desk.buy(&second, &buyer, &MOST);
    assert_eq!(stopped(town.desk.try_withdraw(&second)), no(Error::Sold));
    assert_eq!(
        stopped(town.desk.try_buy(&second, &buyer, &MOST)),
        no(Error::Sold)
    );
}

#[test]
fn nobody_offers_buys_or_withdraws_for_somebody_else() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    let desk = town.desk.set_auths(&[]);

    let offered = desk.try_offer(&town.holder, &town.token, &0, &1, &XLM);
    assert_eq!(stopped(offered), None);
    assert_eq!(stopped(desk.try_buy(&sale, &buyer, &MOST)), None);
    assert_eq!(stopped(desk.try_withdraw(&sale)), None);
}

#[test]
fn a_sale_that_nobody_has_paid_for_cannot_be_settled() {
    let town = Town::new();
    let sale = town.offer();

    town.go_to(NOW + 5 * DAY);
    assert_eq!(stopped(town.desk.try_settle(&sale)), no(Error::TooEarly));
    assert!(town.show_a_key(0));
    assert_eq!(stopped(town.desk.try_settle(&sale)), no(Error::TooEarly));
    town.desk.withdraw(&sale);
    assert_eq!(town.has(&town.holder), (1_000, 0));
}

// ---- Getting it to people ----

#[test]
fn a_buyer_gets_a_trustline_on_the_way() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    let units = town.units(&town.token);
    assert!(units.try_balance(&buyer).is_err());

    town.desk.buy(&sale, &buyer, &MOST);

    assert_eq!(units.balance(&buyer), 0);
}

#[test]
fn somebody_whom_the_locked_issuer_would_have_to_approve_cannot_buy() {
    let mut town = Town::new();
    let needs_approval = xdr::AccountFlags::RequiredFlag as u32;
    (town.issuer, town.token) = town.new_token(needs_approval);
    let asset = StellarAssetClient::new(&town.env, &town.token);
    asset.set_authorized(&town.holder, &true);
    asset.set_authorized(&town.desk.address, &true);
    town.make(&town.holder, MOST);
    town.promise(&town.issuer, MOST, 100 * XLM, NOW + 30 * DAY);
    let (known, stranger) = (Address::generate(&town.env), town.account(0).0);
    asset.set_authorized(&known, &true);
    town.units(&town.xlm)
        .transfer(&stranger, &known, &(60 * XLM));
    let sale = town.offer();

    assert_eq!(
        stopped(town.desk.try_buy(&sale, &stranger, &MOST)),
        no(Error::BuyerCannotHoldIt)
    );
    town.desk.buy(&sale, &known, &MOST);
}

#[test]
fn somebody_who_cannot_be_paid_does_not_hold_up_the_other_side() {
    let town = Town::new();
    let (buyer, id) = town.account(0);
    let sale = town.offer();
    town.desk.buy(&sale, &buyer, &MOST);
    town.go_to(NOW + DAY);

    // The buyer has set a limit of 100 units for this token.
    town.trust(&id, 100);
    assert!(town.desk.settle(&sale));
    assert_eq!(town.has(&town.holder), (600, 50));
    assert_eq!(town.has(&town.desk.address), (400, 0));

    town.trust(&id, 400);
    assert!(town.desk.settle(&sale));
    let moved = |token: &Address| {
        let events = town.env.events().all().filter_by_contract(token);
        events.events().len()
    };
    // The money left the first time, so now only units move.
    assert_eq!((moved(&town.token), moved(&town.xlm)), (1, 0));
    assert_eq!(town.has(&buyer), (400, 99_950));
    assert_eq!(town.has(&town.holder), (600, 50));
    assert_eq!(town.desk.sale(&sale), None);
}

// ---- What else a key can do ----

/// A sale of a token whose issuer can take units back and freeze people. Nobody has shown
/// the key when the wait is over.
fn sold_by_a_strict_issuer() -> (Town, Address, u32) {
    let town = Town::strict();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.desk.buy(&sale, &buyer, &MOST);
    town.go_to(NOW + DAY);
    (town, buyer, sale)
}

#[test]
fn a_seller_who_takes_the_units_back_with_a_key_is_not_paid() {
    let (town, buyer, sale) = sold_by_a_strict_issuer();
    let asset = StellarAssetClient::new(&town.env, &town.token);

    asset.clawback(&town.desk.address, &1);

    assert!(!town.desk.settle(&sale));
    assert_eq!(town.has(&buyer), (0, 100_000));
    assert_eq!(town.has(&town.holder), (600, 0));
}

#[test]
fn a_seller_who_freezes_the_buyer_or_the_desk_is_not_paid() {
    for freeze_the_desk in [false, true] {
        let (town, buyer, sale) = sold_by_a_strict_issuer();
        let asset = StellarAssetClient::new(&town.env, &town.token);
        let frozen = if freeze_the_desk {
            &town.desk.address
        } else {
            &buyer
        };

        asset.set_authorized(frozen, &false);
        assert!(!town.desk.settle(&sale));
        assert_eq!(town.has(&buyer), (0, 100_000));

        // What was decided stays decided. The units go home, not to the buyer.
        asset.set_authorized(frozen, &true);
        assert!(town
            .desk
            .sale(&sale)
            .is_none_or(|sale| sale.held == Some(false)));
        let _ = town.desk.try_settle(&sale);
        assert_eq!(town.has(&buyer), (0, 100_000));
        assert_eq!(town.has(&town.holder), (1_000, 0));
    }
}

#[test]
fn every_change_is_announced() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let names = || {
        let events = town
            .env
            .events()
            .all()
            .filter_by_contract(&town.desk.address);
        let name = |event: &xdr::ContractEvent| {
            let xdr::ContractEventBody::V0(body) = &event.body;
            std::format!("{:?}", body.topics[0])
        };
        events.events().iter().map(name).collect::<StdVec<_>>()
    };

    let (first, second) = (town.offer(), town.offer());
    assert!(names()[0].contains("offered"));
    town.desk.withdraw(&second);
    assert!(names()[0].contains("withdrawn"));
    town.desk.buy(&first, &buyer, &MOST);
    assert!(names()[0].contains("bought"));
    town.go_to(NOW + DAY);
    town.desk.settle(&first);
    assert!(names()[0].contains("settled"));
}

#[test]
fn a_sale_stays_on_the_ledger_as_long_as_the_network_allows() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.desk.buy(&sale, &buyer, &MOST);

    town.env.as_contract(&town.desk.address, || {
        let longest = town.env.storage().max_ttl();
        let entries = town.env.storage().persistent();
        let waiting = Key::Waiting(town.token.clone(), 0);
        assert_eq!(entries.get_ttl(&Key::Sale(sale)), longest);
        assert_eq!(entries.get_ttl(&waiting), longest);
    });
}

#[test]
fn users_pay_for_the_code_only_since_somebody_used_it_last() {
    let town = Town::new();
    let days_unpaid = || {
        town.env.as_contract(&town.desk.address, || {
            let storage = town.env.storage();
            (storage.max_ttl() - storage.instance().get_ttl()) / LEDGERS_IN_A_DAY
        })
    };
    let wait = |ledgers: u32| {
        let now = town.env.ledger().sequence();
        town.env.ledger().set_sequence_number(now + ledgers);
    };

    // Nobody has used it so far.
    assert_eq!(days_unpaid(), 0);
    wait(3 * LEDGERS_IN_A_DAY);
    assert_eq!(days_unpaid(), 3);
    town.offer();
    assert_eq!(days_unpaid(), 0);
}

// ---- Random histories ----

/// A pot as the rules see it. Money is in whole XLM here.
struct Promise {
    xlm: i128,
    ends: u64,
    /// When somebody broke it.
    broken: Option<u64>,
    refunded: bool,
}

impl Promise {
    fn new(xlm: i128, ends: u64) -> Self {
        let (broken, refunded) = (None, false);
        Promise {
            xlm,
            ends,
            broken,
            refunded,
        }
    }
}

/// A sale as the rules see it.
struct Deal {
    number: u32,
    pot: usize,
    units: i128,
    price: i128,
    /// Who has paid, and until when the money waits.
    sold: Option<(usize, u64)>,
    money: i128,
    held: Option<bool>,
}

/// The rules of the desk, written a second time and as simply as possible.
struct Model {
    now: u64,
    promises: StdVec<Promise>,
    deals: StdVec<Deal>,
    /// What the seller, two buyers and the desk have, and which of them are frozen.
    units: [i128; 4],
    money: [i128; 4],
    frozen: [bool; 4],
}
const SELLER: usize = 0;
const DESK: usize = 3;

impl Model {
    /// Whether this much money may wait with this pot behind it.
    fn good(&self, pot: usize, money: i128) -> bool {
        let pot = &self.promises[pot];
        let open = pot.broken.is_none() && !pot.refunded;
        open && pot.ends >= self.now + DAY && pot.xlm >= money
    }

    /// The money that waits with this pot behind it.
    fn waiting(&self, pot: usize) -> i128 {
        let waits = |deal: &&Deal| deal.pot == pot && deal.sold.is_some() && deal.held.is_none();
        self.deals.iter().filter(waits).map(|deal| deal.price).sum()
    }

    /// Whether the promise behind a sale held, and if not, what went wrong.
    fn outcome(&self, deal: &Deal) -> Option<(bool, &'static str)> {
        let (buyer, until) = deal.sold?;
        if let Some(held) = deal.held {
            return Some((held, "asked again"));
        }
        let units_are_fine =
            self.units[DESK] >= deal.units && !self.frozen[DESK] && !self.frozen[buyer];
        match self.promises[deal.pot].broken {
            Some(at) if at < until => Some((false, "off, the promise is broken")),
            _ if self.now < until => None,
            _ if units_are_fine => Some((true, "sold")),
            _ => Some((false, "off, a key was used on the units")),
        }
    }

    /// Hands units over, if that is possible.
    fn give(&mut self, from: usize, to: usize, units: i128) -> bool {
        let can = self.units[from] >= units && !self.frozen[from] && !self.frozen[to];
        if can {
            self.units[from] -= units;
            self.units[to] += units;
        }
        can
    }
}

/// Plays the moves that `bytes` stand for. Somebody has a key to the token, which can also
/// take units back and freeze people. After each move, the desk must have answered as the
/// rules say, and everybody must have what the rules say. Returns how the sales ended.
pub fn play(bytes: &[u8]) -> StdVec<&'static str> {
    let mut left = bytes.iter();
    // A number below `n`. After the last byte there are only zeros.
    let mut random = |n: u64| {
        let mut next = || u64::from(*left.next().unwrap_or(&0));
        (next() << 16 | next() << 8 | next()) % n
    };
    let town = Town::strict();
    let (desk, asset) = (&town.desk, StellarAssetClient::new(&town.env, &town.token));
    let people = [
        town.holder.clone(),
        town.account(0).0,
        Address::generate(&town.env),
        desk.address.clone(),
    ];
    town.units(&town.xlm)
        .transfer(&town.account(0).0, &people[2], &(100_000 * XLM));
    let mut model = Model {
        now: NOW,
        // Every town has one pot from the start.
        promises: std::vec![Promise::new(100, NOW + 30 * DAY)],
        deals: StdVec::new(),
        units: [MOST, 0, 0, 0],
        money: [0, 100_000, 100_000, 0],
        frozen: [false; 4],
    };
    let mut endings = StdVec::new();

    for _ in 0..(bytes.len() / 15).min(200) {
        let pot = random(model.promises.len() as u64) as usize;
        let which = random(model.deals.len() as u64 + 1) as usize;
        let number = model.deals.get(which).map_or(99_999, |deal| deal.number);
        match random(14) {
            0..=2 => {
                let (units, price) = (random(150) as i128, random(60) as i128);
                let may = units > 0
                    && price > 0
                    && model.good(pot, price)
                    && model.give(SELLER, DESK, units);
                let got = desk.try_offer(
                    &people[SELLER],
                    &town.token,
                    &(pot as u32),
                    &units,
                    &(price * XLM),
                );
                assert_eq!(got.is_ok(), may);
                if let Ok(number) = got {
                    model.deals.push(Deal {
                        number: number.unwrap(),
                        pot,
                        units,
                        price,
                        sold: None,
                        money: 0,
                        held: None,
                    });
                }
            }
            3..=5 => {
                let who = 1 + random(2) as usize;
                let most = MOST - i128::from(random(8) == 7);
                let may = model.deals.get(which).is_some_and(|deal| {
                    deal.sold.is_none()
                        && most == MOST
                        && model.good(deal.pot, model.waiting(deal.pot) + deal.price)
                        && !model.frozen[who]
                });
                assert_eq!(desk.try_buy(&number, &people[who], &most).is_ok(), may);
                if may {
                    let deal = &mut model.deals[which];
                    deal.sold = Some((who, model.now + DAY));
                    deal.money = deal.price;
                    model.money[who] -= deal.price;
                    model.money[DESK] += deal.price;
                }
            }
            6 => {
                let unsold = model.deals.get(which).filter(|deal| deal.sold.is_none());
                let units = unsold.map(|deal| deal.units);
                let may = units.is_some_and(|units| model.give(DESK, SELLER, units));
                assert_eq!(desk.try_withdraw(&number).is_ok(), may);
                if may {
                    model.deals.remove(which);
                    endings.push("taken back");
                }
            }
            7 | 8 => {
                // Somebody asks about every sale.
                for mut deal in core::mem::take(&mut model.deals) {
                    let outcome = model.outcome(&deal);
                    let got = desk.try_settle(&deal.number);
                    assert_eq!(got.ok().map(Result::unwrap), outcome.map(|(held, _)| held));
                    if let (Some((held, ending)), Some((buyer, _))) = (outcome, deal.sold) {
                        endings.push(ending);
                        let (gets_units, gets_money) = match held {
                            true => (buyer, SELLER),
                            false => (SELLER, buyer),
                        };
                        model.money[DESK] -= deal.money;
                        model.money[gets_money] += deal.money;
                        (deal.money, deal.held) = (0, Some(held));
                        if model.give(DESK, gets_units, deal.units) {
                            continue;
                        }
                    }
                    model.deals.push(deal);
                }
            }
            9 | 10 => {
                model.now += random(2 * DAY);
                town.go_to(model.now);
            }
            11 | 12 => {
                let who = random(4) as usize;
                if random(2) == 0 {
                    let units = 1 + random(300) as i128;
                    let taken = asset.try_clawback(&people[who], &units).is_ok();
                    assert_eq!(taken, model.units[who] >= units);
                    model.units[who] -= if taken { units } else { 0 };
                } else {
                    let freeze = random(4) == 0;
                    // An account that has never held the token cannot be frozen.
                    if asset.try_set_authorized(&people[who], &!freeze).is_ok() {
                        model.frozen[who] = freeze;
                    }
                }
            }
            _ => {
                let kind = random(8);
                let now = model.now;
                // Mostly it is about the pot behind a sale.
                let pot = model.deals.get(which).map_or(pot, |deal| deal.pot);
                let known = &mut model.promises[pot];
                let open = known.broken.is_none() && !known.refunded;
                if kind < 3 {
                    assert_eq!(town.show_a_key(pot as u32), open);
                    known.broken = known.broken.or(open.then_some(now));
                } else if kind < 5 {
                    let back = town.pots.try_refund(&town.token, &(pot as u32)).is_ok();
                    assert_eq!(back, open && now >= known.ends);
                    known.refunded |= back;
                } else {
                    let (xlm, ends) = (1 + random(100) as i128, now + (1 + random(6)) * DAY);
                    town.promise(&town.issuer, MOST, xlm * XLM, ends);
                    model.promises.push(Promise::new(xlm, ends));
                }
            }
        }
        for (who, person) in people.iter().enumerate() {
            assert_eq!(town.has(person), (model.units[who], model.money[who]));
        }
    }

    // Once every wait is over, no money stays at the desk, whatever else has happened.
    town.go_to(model.now + DAY);
    for deal in model.deals.iter().filter(|deal| deal.sold.is_some()) {
        desk.settle(&deal.number);
    }
    assert_eq!(town.has(&desk.address).1, 0);
    endings
}

#[test]
fn random_histories_follow_the_rules() {
    let mut endings = StdVec::new();
    for seed in 1..=40u64 {
        let mut state = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15);
        let bytes: StdVec<u8> = (0..900)
            .map(|_| {
                state ^= state << 13;
                state ^= state >> 7;
                state ^= state << 17;
                (state >> 32) as u8
            })
            .collect();
        endings.extend(play(&bytes));
    }
    // A test that never gets to the end of a sale would prove nothing.
    for ending in [
        "sold",
        "off, the promise is broken",
        "off, a key was used on the units",
        "asked again",
        "taken back",
    ] {
        let times = endings.iter().filter(|end| **end == ending).count();
        std::println!("{ending}: {times}");
        assert!(times >= 5, "only {times} times: {ending}");
    }
}
