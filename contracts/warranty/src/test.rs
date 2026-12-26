//! The warranty is tried against the real pot contract, as it is on the network.

extern crate std;

use core::cell::Cell;
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, AuthorizedFunction, EnvTestConfig, Events as _, Ledger as _,
    },
    vec, xdr, IntoVal, InvokeError, Symbol, TryFromVal, Val, Vec,
};
use std::{rc::Rc, str::FromStr, string::ToString, vec::Vec as StdVec};

use super::*;
use pot::Proof;

const XLM: i128 = 10_000_000;
const DAY: u64 = 86_400;
const NOW: u64 = 1_800_000_000;
/// How many units of the token there are, and so what its issuer promises.
const MOST: i128 = 1_000;
const TERMS: Terms = Terms {
    units: 100,
    price: 50 * XLM,
    kept: 40 * XLM,
    time: 5 * DAY,
};

struct Town {
    env: Env,
    xlm: Address,
    pots: pot::Client<'static>,
    warranty: DudkeyWarrantyClient<'static>,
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
        let warranty = env.register(DudkeyWarranty, (&pots.address, &xlm));
        let warranty = DudkeyWarrantyClient::new(&env, &warranty);
        let mut town = Town {
            holder: Address::generate(&env),
            issuer: xlm.clone(),
            token: xlm.clone(),
            env,
            xlm,
            pots,
            warranty,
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
        let (address, id) = self.nobody();
        self.open(&id, flags);
        (address, id)
    }

    /// An address without an account.
    fn nobody(&self) -> (Address, xdr::AccountId) {
        self.accounts.set(self.accounts.get() + 1);
        let key = xdr::Uint256([self.accounts.get(); 32]);
        let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(key));
        (xdr::ScAddress::Account(id.clone()).into_val(&self.env), id)
    }

    fn open(&self, id: &xdr::AccountId, flags: u32) {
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

    /// The holder offers 100 units for 50 XLM on the first pot, and leaves 40 of them here.
    fn offer(&self) -> u32 {
        self.warranty.offer(&self.holder, &self.token, &0, &TERMS)
    }

    /// Tries to offer units on another pot, or on other terms.
    fn refusal(&self, pot: u32, terms: Terms) -> Option<u32> {
        stopped(
            self.warranty
                .try_offer(&self.holder, &self.token, &pot, &terms),
        )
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

// ---- A sale with a warranty ----

#[test]
fn the_buyer_has_the_units_at_once_and_the_seller_the_rest_after_the_time() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    assert_eq!(town.has(&town.holder), (900, 0));
    assert_eq!(town.has(&town.warranty.address), (100, 0));
    assert_eq!(town.warranty.sale(&sale).unwrap().buyer, None);

    town.warranty.buy(&sale, &buyer, &MOST);
    assert_eq!(town.has(&buyer), (100, 99_950));
    assert_eq!(town.has(&town.holder), (900, 10));
    assert_eq!(town.has(&town.warranty.address), (0, 40));
    let until = NOW + 5 * DAY;
    let sold = town.warranty.sale(&sale).unwrap();
    assert_eq!((sold.buyer, sold.until), (Some(buyer), until));

    town.go_to(until - 1);
    assert_eq!(
        stopped(town.warranty.try_settle(&sale)),
        no(Error::TooEarly)
    );
    town.go_to(until);
    assert!(town.warranty.settle(&sale));
    assert_eq!(town.has(&town.holder), (900, 50));
    assert_eq!(town.has(&town.warranty.address), (0, 0));
    assert_eq!(town.warranty.sale(&sale), None);
    assert_eq!(
        stopped(town.warranty.try_settle(&sale)),
        no(Error::NoSuchSale)
    );
}

#[test]
fn one_proof_pays_every_buyer_back() {
    let town = Town::new();
    let buyers = [0, 1, 2].map(|_| (town.offer(), town.account(0).0));
    for (sale, buyer) in &buyers {
        town.warranty.buy(sale, buyer, &MOST);
    }

    town.go_to(NOW + 60);
    assert!(town.show_a_key(0));

    for (sale, buyer) in &buyers {
        assert!(!town.warranty.settle(sale));
        // They keep the units, and have paid 10 XLM for them in the end.
        assert_eq!(town.has(buyer), (100, 99_990));
    }
    assert_eq!(town.has(&town.holder), (700, 30));
    assert_eq!(town.has(&town.warranty.address), (0, 0));
    // From here on nobody sells this token here.
    assert_eq!(town.refusal(0, TERMS), no(Error::PotIsClosed));
}

#[test]
fn one_proof_counts_for_the_sales_of_its_pot_that_still_have_time() {
    let town = Town::new();
    // An exchange has put money on the same token too, in a pot of its own.
    let other = town.promise(&town.account(0).0, MOST, XLM, NOW + 100 * DAY);
    let sell = |pot: u32, days: u64| {
        let time = days * DAY;
        let terms = Terms { time, ..TERMS };
        let sale = town.warranty.offer(&town.holder, &town.token, &pot, &terms);
        let buyer = town.account(0).0;
        town.warranty.buy(&sale, &buyer, &MOST);
        (sale, buyer)
    };
    let (short, first) = sell(0, 1);
    let long = [sell(0, 5), sell(0, 6)];
    let (elsewhere, last) = sell(other, 5);

    town.go_to(NOW + DAY);
    assert!(town.show_a_key(0));

    // The time of the first one was over, at that very second. The seller gets the rest.
    assert!(town.warranty.settle(&short));
    assert_eq!(town.has(&first), (100, 99_950));
    for (sale, buyer) in &long {
        assert!(!town.warranty.settle(sale));
        assert_eq!(town.has(buyer), (100, 99_990));
    }
    // Nobody has shown anything to the other pot, so this buyer still waits, and then gets nothing.
    assert_eq!(
        stopped(town.warranty.try_settle(&elsewhere)),
        no(Error::TooEarly)
    );
    town.go_to(NOW + 5 * DAY);
    assert!(town.warranty.settle(&elsewhere));
    assert_eq!(town.has(&last), (100, 99_950));
    // Four times 10 XLM at once, and twice the other 40.
    assert_eq!(town.has(&town.holder), (600, 120));
    assert_eq!(town.has(&town.warranty.address), (0, 0));
}

#[test]
fn a_thief_who_sells_new_units_loses_what_stayed_here_if_anybody_looks() {
    let town = Town::new();
    let (thief, buyer) = (Address::generate(&town.env), town.account(0).0);
    let watcher = town.account(0).0;
    town.make(&thief, 5_000);
    let terms = Terms {
        units: 5_000,
        ..TERMS
    };
    let sale = town.warranty.offer(&thief, &town.token, &0, &terms);
    town.warranty.buy(&sale, &buyer, &MOST);

    // Everybody can see that the buyer alone has more than there should be. No key needed.
    let too_many = Proof::Holders(vec![&town.env, buyer.clone()]);
    town.pots.claim(&town.token, &0, &watcher, &too_many);

    assert!(!town.warranty.settle(&sale));
    assert_eq!(town.has(&watcher), (0, 100_100));
    assert_eq!(town.has(&buyer), (5_000, 99_990));
    assert_eq!(town.has(&thief), (0, 10));
}

#[test]
fn a_proof_in_time_counts_however_late_somebody_asks() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.warranty.buy(&sale, &buyer, &MOST);
    town.go_to(NOW + 5 * DAY - 1);
    assert!(town.show_a_key(0));

    town.go_to(NOW + 100 * DAY);
    assert!(!town.warranty.settle(&sale));
    assert_eq!(town.has(&buyer), (100, 99_990));
}

#[test]
fn a_proof_after_the_time_does_not_change_anything() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.warranty.buy(&sale, &buyer, &MOST);
    town.go_to(NOW + 5 * DAY);
    assert!(town.show_a_key(0));

    assert!(town.warranty.settle(&sale));
    assert_eq!(town.has(&town.holder), (900, 50));
}

#[test]
fn a_pot_may_go_home_as_soon_as_the_warranty_is_over() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.go_to(NOW + 25 * DAY);
    town.warranty.buy(&sale, &buyer, &MOST);
    town.go_to(NOW + 30 * DAY);
    town.pots.refund(&town.token, &0);

    assert!(town.warranty.settle(&sale));
    assert_eq!(town.has(&town.holder), (900, 50));
}

#[test]
fn all_of_the_price_can_stay() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let kept = TERMS.price;
    let terms = Terms { kept, ..TERMS };
    let sale = town.warranty.offer(&town.holder, &town.token, &0, &terms);

    town.warranty.buy(&sale, &buyer, &MOST);
    assert_eq!(town.has(&town.holder), (900, 0));
    assert!(town.show_a_key(0));
    town.warranty.settle(&sale);

    assert_eq!(town.has(&buyer), (100, 100_000));
}

// ---- What a warranty can rely on ----

#[test]
fn it_does_not_matter_whose_money_is_in_the_pot() {
    let town = Town::new();
    let (exchange, buyer) = (town.account(0).0, town.account(0).0);
    let pot = town.promise(&exchange, MOST, XLM, NOW + 30 * DAY);
    let sale = town.warranty.offer(&town.holder, &town.token, &pot, &TERMS);
    town.warranty.buy(&sale, &buyer, &MOST);

    // The pot of the issuer is another one.
    assert!(town.show_a_key(0));
    assert_eq!(
        stopped(town.warranty.try_settle(&sale)),
        no(Error::TooEarly)
    );
    assert!(town.show_a_key(pot));
    assert!(!town.warranty.settle(&sale));
}

#[test]
fn a_pot_has_to_exist_and_to_last_as_long_as_the_warranty() {
    let town = Town::new();
    let short = town.promise(&town.issuer, MOST, XLM, NOW + 5 * DAY - 1);
    let long_enough = town.promise(&town.issuer, MOST, XLM, NOW + 5 * DAY);

    assert_eq!(town.refusal(7, TERMS), no(Error::NoSuchPot));
    assert_eq!(town.refusal(short, TERMS), no(Error::PotEndsTooSoon));
    let time = u64::MAX;
    let forever = Terms { time, ..TERMS };
    assert_eq!(town.refusal(0, forever), no(Error::PotEndsTooSoon));
    // XLM itself, or a contract that only looks like a token, can have no pot.
    let other = town.warranty.try_offer(&town.holder, &town.xlm, &0, &TERMS);
    assert_eq!(stopped(other), no(Error::NoSuchPot));

    let long_enough = town
        .warranty
        .try_offer(&town.holder, &town.token, &long_enough, &TERMS);
    assert!(long_enough.is_ok());
}

#[test]
fn a_pot_is_looked_at_again_when_somebody_buys() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    let buy = || stopped(town.warranty.try_buy(&sale, &buyer, &MOST));

    town.go_to(NOW + 25 * DAY + 1);
    assert_eq!(buy(), no(Error::PotEndsTooSoon));
    assert!(town.show_a_key(0));
    assert_eq!(buy(), no(Error::PotIsClosed));
    assert_eq!(town.has(&buyer), (0, 100_000));
}

#[test]
fn the_buyer_says_how_many_units_there_may_be() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();

    assert_eq!(
        stopped(town.warranty.try_buy(&sale, &buyer, &(MOST - 1))),
        no(Error::PromiseIsTooWeak)
    );
    town.warranty.buy(&sale, &buyer, &MOST);
}

#[test]
fn terms_have_to_make_sense() {
    let town = Town::new();
    let nonsense = [
        Terms { units: 0, ..TERMS },
        Terms { units: -1, ..TERMS },
        Terms { kept: 0, ..TERMS },
        Terms { kept: -1, ..TERMS },
        Terms {
            kept: TERMS.price + 1,
            ..TERMS
        },
        Terms { time: 0, ..TERMS },
    ];
    for terms in nonsense {
        assert_eq!(town.refusal(0, terms), no(Error::BadTerms));
    }
    let least = Terms {
        units: 1,
        price: 1,
        kept: 1,
        time: 1,
    };
    town.warranty.offer(&town.holder, &town.token, &0, &least);
}

// ---- Who may do what ----

#[test]
fn only_the_seller_can_take_units_back_and_only_while_nobody_has_paid() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let (first, second) = (town.offer(), town.offer());

    town.warranty.withdraw(&first);
    assert_eq!(town.env.auths()[0].0, town.holder);
    assert_eq!(town.has(&town.holder), (900, 0));
    assert_eq!(town.warranty.sale(&first), None);

    town.warranty.buy(&second, &buyer, &MOST);
    assert_eq!(
        stopped(town.warranty.try_withdraw(&second)),
        no(Error::AlreadySold)
    );
    assert_eq!(
        stopped(town.warranty.try_buy(&second, &buyer, &MOST)),
        no(Error::AlreadySold)
    );
}

#[test]
fn nobody_offers_buys_or_withdraws_for_somebody_else() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    let warranty = town.warranty.set_auths(&[]);

    let offered = warranty.try_offer(&town.holder, &town.token, &0, &TERMS);
    assert_eq!(stopped(offered), None);
    assert_eq!(stopped(warranty.try_buy(&sale, &buyer, &MOST)), None);
    assert_eq!(stopped(warranty.try_withdraw(&sale)), None);
}

#[test]
fn a_signature_is_good_for_what_was_agreed_and_nothing_else() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let signed = |who: &Address, name: &str, said: Vec<Val>| {
        let (signer, call) = town.env.auths().remove(0);
        let name = Symbol::new(&town.env, name);
        let agreed = (town.warranty.address.clone(), name, said);
        assert_eq!(signer, *who);
        assert_eq!(call.function, AuthorizedFunction::Contract(agreed));
    };

    let sale = town.offer();
    let offer = (&town.holder, &town.token, 0u32, TERMS);
    signed(&town.holder, "offer", offer.into_val(&town.env));
    town.warranty.buy(&sale, &buyer, &MOST);
    let buy = (sale, &buyer, MOST);
    signed(&buyer, "buy", buy.into_val(&town.env));
}

#[test]
fn anybody_can_ask_for_the_payout() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let sale = town.offer();
    town.warranty.buy(&sale, &buyer, &MOST);
    town.go_to(NOW + 5 * DAY);

    assert!(town.warranty.set_auths(&[]).settle(&sale));
}

#[test]
fn a_sale_that_nobody_has_paid_for_cannot_be_settled() {
    let town = Town::new();
    let sale = town.offer();

    town.go_to(NOW + 9 * DAY);
    assert_eq!(
        stopped(town.warranty.try_settle(&sale)),
        no(Error::TooEarly)
    );
    assert!(town.show_a_key(0));
    assert_eq!(
        stopped(town.warranty.try_settle(&sale)),
        no(Error::TooEarly)
    );
    town.warranty.withdraw(&sale);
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

    town.warranty.buy(&sale, &buyer, &MOST);

    assert_eq!(units.balance(&buyer), 100);
}

#[test]
fn somebody_whom_the_locked_issuer_would_have_to_approve_cannot_buy() {
    let mut town = Town::new();
    let needs_approval = xdr::AccountFlags::RequiredFlag as u32;
    (town.issuer, town.token) = town.new_token(needs_approval);
    let asset = StellarAssetClient::new(&town.env, &town.token);
    asset.set_authorized(&town.holder, &true);
    asset.set_authorized(&town.warranty.address, &true);
    town.make(&town.holder, MOST);
    town.promise(&town.issuer, MOST, 100 * XLM, NOW + 30 * DAY);
    let (known, stranger) = (Address::generate(&town.env), town.account(0).0);
    asset.set_authorized(&known, &true);
    town.units(&town.xlm)
        .transfer(&stranger, &known, &(60 * XLM));
    let sale = town.offer();

    assert_eq!(
        stopped(town.warranty.try_buy(&sale, &stranger, &MOST)),
        no(Error::BuyerCannotHoldIt)
    );
    town.warranty.buy(&sale, &known, &MOST);
}

#[test]
fn a_seller_who_closed_the_account_is_paid_all_the_same() {
    let town = Town::new();
    town.env.ledger().set_base_reserve((XLM / 2) as u32);
    let buyer = town.account(0).0;
    // Ten XLM open the account again. A tenth of one cannot, so it waits.
    for (kept, waits) in [(10 * XLM, false), (XLM / 10, true)] {
        let (seller, id) = town.nobody();
        town.trust(&id, 100);
        town.make(&seller, 100);
        let terms = Terms {
            price: kept,
            kept,
            ..TERMS
        };
        let sale = town.warranty.offer(&seller, &town.token, &0, &terms);
        town.warranty.buy(&sale, &buyer, &MOST);
        town.go_to(town.env.ledger().timestamp() + 5 * DAY);

        if waits {
            assert!(town.warranty.try_settle(&sale).is_err());
            assert!(town.warranty.sale(&sale).is_some());
            town.open(&id, 0);
        }
        assert!(town.warranty.settle(&sale));
        let xlm = town.units(&town.xlm);
        assert_eq!(xlm.balance(&town.warranty.address), 0);
        assert!(xlm.balance(&seller) >= kept);
    }
}

// ---- What everybody can see ----

#[test]
fn every_change_is_announced() {
    let town = Town::new();
    let buyer = town.account(0).0;
    let names = || {
        let events = town
            .env
            .events()
            .all()
            .filter_by_contract(&town.warranty.address);
        let name = |event: &xdr::ContractEvent| {
            let xdr::ContractEventBody::V0(body) = &event.body;
            std::format!("{:?}", body.topics[0])
        };
        events.events().iter().map(name).collect::<StdVec<_>>()
    };

    let (first, second) = (town.offer(), town.offer());
    assert!(names()[0].contains("offered"));
    town.warranty.withdraw(&second);
    assert!(names()[0].contains("withdrawn"));
    town.warranty.buy(&first, &buyer, &MOST);
    assert!(names()[0].contains("bought"));
    town.go_to(NOW + 5 * DAY);
    town.warranty.settle(&first);
    assert!(names()[0].contains("settled"));
}

#[test]
fn a_sale_stays_on_the_ledger_as_long_as_the_network_allows() {
    let town = Town::new();
    let sale = town.offer();

    town.env.as_contract(&town.warranty.address, || {
        let storage = town.env.storage();
        let left = storage.persistent().get_ttl(&Key::Sale(sale));
        assert_eq!(left, storage.max_ttl());
    });
}

#[test]
fn users_pay_for_the_code_only_since_somebody_used_it_last() {
    let town = Town::new();
    let days_unpaid = || {
        town.env.as_contract(&town.warranty.address, || {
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

/// A pot as the rules see it.
struct Promise {
    ends: u64,
    /// When somebody broke it.
    broken: Option<u64>,
    refunded: bool,
}

impl Promise {
    fn until(ends: u64) -> Self {
        let (broken, refunded) = (None, false);
        Promise {
            ends,
            broken,
            refunded,
        }
    }
}

/// A sale as the rules see it. Money is in whole XLM here.
struct Deal {
    number: u32,
    pot: usize,
    units: i128,
    price: i128,
    kept: i128,
    time: u64,
    /// Who has bought, and when the warranty ends.
    sold: Option<(usize, u64)>,
}

/// The rules of the warranty, written a second time and as simply as possible.
struct Model {
    now: u64,
    promises: StdVec<Promise>,
    deals: StdVec<Deal>,
    /// What the seller, two buyers and the contract have, and which of them are frozen.
    units: [i128; 4],
    money: [i128; 4],
    frozen: [bool; 4],
}
const SELLER: usize = 0;
const HERE: usize = 3;

impl Model {
    /// Whether a warranty of this length may start now with this pot behind it.
    fn good(&self, pot: usize, time: u64) -> bool {
        let pot = &self.promises[pot];
        let open = pot.broken.is_none() && !pot.refunded;
        open && pot.ends >= self.now + time
    }

    /// Whether the promise behind a sale held. Nothing, as long as nobody can tell.
    fn outcome(&self, deal: &Deal) -> Option<bool> {
        let (_, until) = deal.sold?;
        match self.promises[deal.pot].broken {
            Some(at) if at < until => Some(false),
            _ if self.now < until => None,
            _ => Some(true),
        }
    }

    fn can_give(&self, from: usize, to: usize, units: i128) -> bool {
        self.units[from] >= units && !self.frozen[from] && !self.frozen[to]
    }

    /// Hands units over, if that is possible.
    fn give(&mut self, from: usize, to: usize, units: i128) -> bool {
        let can = self.can_give(from, to, units);
        if can {
            self.units[from] -= units;
            self.units[to] += units;
        }
        can
    }

    fn pay(&mut self, from: usize, to: usize, money: i128) {
        self.money[from] -= money;
        self.money[to] += money;
    }
}

/// Plays the moves that `bytes` stand for. Somebody has a key to the token, which can also
/// take units back and freeze people. After each move, the contract must have answered as the
/// rules say, and everybody must have what the rules say. Returns how the sales ended.
pub fn play(bytes: &[u8]) -> StdVec<&'static str> {
    let mut left = bytes.iter();
    // A number below `n`. After the last byte there are only zeros.
    let mut random = |n: u64| {
        let mut next = || u64::from(*left.next().unwrap_or(&0));
        (next() << 16 | next() << 8 | next()) % n
    };
    let town = Town::strict();
    let (warranty, asset) = (
        &town.warranty,
        StellarAssetClient::new(&town.env, &town.token),
    );
    let stranger = town.account(0).0;
    let people = [
        town.holder.clone(),
        town.account(0).0,
        Address::generate(&town.env),
        warranty.address.clone(),
    ];
    town.units(&town.xlm)
        .transfer(&town.account(0).0, &people[2], &(100_000 * XLM));
    let mut model = Model {
        now: NOW,
        // Every town has one pot from the start.
        promises: std::vec![Promise::until(NOW + 30 * DAY)],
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
        match random(16) {
            0..=2 => {
                // Mostly on the newest pot. Many of the others are closed by now.
                let pot = [pot, model.promises.len() - 1][usize::from(random(4) > 0)];
                let (units, price) = (random(150) as i128, 1 + random(60) as i128);
                let (kept, time) = (random(price as u64 + 2) as i128, random(6) * DAY);
                let makes_sense = units > 0 && kept > 0 && kept <= price && time > 0;
                let may = makes_sense && model.good(pot, time) && model.give(SELLER, HERE, units);
                let terms = Terms {
                    units,
                    price: price * XLM,
                    kept: kept * XLM,
                    time,
                };
                let got = warranty.try_offer(&people[SELLER], &town.token, &(pot as u32), &terms);
                assert_eq!(got.is_ok(), may);
                if let Ok(number) = got {
                    model.deals.push(Deal {
                        number: number.unwrap(),
                        pot,
                        units,
                        price,
                        kept,
                        time,
                        sold: None,
                    });
                }
            }
            3..=5 => {
                let who = 1 + random(2) as usize;
                let most = MOST - i128::from(random(8) == 7);
                let may = model.deals.get(which).is_some_and(|deal| {
                    deal.sold.is_none()
                        && most == MOST
                        && model.good(deal.pot, deal.time)
                        && model.can_give(HERE, who, deal.units)
                });
                assert_eq!(warranty.try_buy(&number, &people[who], &most).is_ok(), may);
                if may {
                    let deal = &mut model.deals[which];
                    deal.sold = Some((who, model.now + deal.time));
                    let (units, price, kept) = (deal.units, deal.price, deal.kept);
                    model.pay(who, HERE, kept);
                    model.pay(who, SELLER, price - kept);
                    model.give(HERE, who, units);
                }
            }
            6 => {
                let unsold = model.deals.get(which).filter(|deal| deal.sold.is_none());
                let units = unsold.map(|deal| deal.units);
                let may = units.is_some_and(|units| model.give(HERE, SELLER, units));
                assert_eq!(warranty.try_withdraw(&number).is_ok(), may);
                if may {
                    model.deals.remove(which);
                    endings.push("taken back");
                }
            }
            7 | 8 => {
                // Somebody asks about every sale.
                for deal in core::mem::take(&mut model.deals) {
                    let outcome = model.outcome(&deal);
                    let got = warranty.try_settle(&deal.number);
                    assert_eq!(got.ok().map(Result::unwrap), outcome);
                    match (outcome, deal.sold) {
                        (Some(true), _) => {
                            model.pay(HERE, SELLER, deal.kept);
                            endings.push("the promise held");
                        }
                        (Some(false), Some((buyer, _))) => {
                            model.pay(HERE, buyer, deal.kept);
                            endings.push("the promise was broken");
                        }
                        _ => model.deals.push(deal),
                    }
                }
            }
            9 | 10 => {
                model.now += random(2 * DAY);
                town.go_to(model.now);
            }
            11 | 12 => {
                let who = random(4) as usize;
                if random(2) == 0 {
                    let units = 1 + random(100) as i128;
                    let taken = asset.try_clawback(&people[who], &units).is_ok();
                    assert_eq!(taken, model.units[who] >= units);
                    model.units[who] -= if taken { units } else { 0 };
                } else {
                    let freeze = random(8) == 0;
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
                } else if kind < 4 {
                    let back = town.pots.try_refund(&town.token, &(pot as u32)).is_ok();
                    assert_eq!(back, open && now >= known.ends);
                    known.refunded |= back;
                } else {
                    let ends = now + (1 + random(12)) * DAY;
                    let funder = [&town.issuer, &stranger][random(2) as usize];
                    town.promise(funder, MOST, XLM, ends);
                    model.promises.push(Promise::until(ends));
                }
            }
        }
        for (who, person) in people.iter().enumerate() {
            assert_eq!(town.has(person), (model.units[who], model.money[who]));
        }
    }

    // Once every warranty is over no money stays here, whatever else has happened.
    town.go_to(model.now + 5 * DAY);
    for deal in model.deals.iter().filter(|deal| deal.sold.is_some()) {
        endings.push(match warranty.settle(&deal.number) {
            true => "the promise held",
            false => "the promise was broken",
        });
    }
    assert_eq!(town.has(&warranty.address).1, 0);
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
    for ending in ["the promise held", "the promise was broken", "taken back"] {
        let times = endings.iter().filter(|end| **end == ending).count();
        std::println!("{ending}: {times}");
        assert!(times >= 10, "only {times} times: {ending}");
    }
}
