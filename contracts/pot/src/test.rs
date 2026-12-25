//! Claims in these tests carry real Ed25519 signatures. The network's own code
//! checks them against real account entries, with weights and thresholds, so a
//! refusal here is refused for the same reason on the network.

extern crate std;

use core::cell::Cell;
use ed25519_dalek::{Signer as _, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig, Events as _, Ledger as _,
    },
    vec,
    xdr::{self, Limits, WriteXdr},
    IntoVal, InvokeError, TryFromVal, Val,
};
use std::{collections::BTreeMap, rc::Rc, vec::Vec as StdVec};

use super::*;

const XLM: i128 = 10_000_000;
const DAY: u64 = 86_400;
const NOW: u64 = 1_800_000_000;
const MASTER_ONLY: (u8, u8) = (1, 1);
const LOCKED: (u8, u8) = (0, 1);

/// What stopped a call.
#[derive(Debug, PartialEq)]
enum No {
    /// The pot said no.
    Pot(Error),
    /// The token's own contract said no, with this error number.
    Token(u32),
    /// A signature is missing or does not count.
    Signature,
}
const NO_ALLOWANCE: No = No::Token(9);
const FROZEN: No = No::Token(11);

struct Account {
    key: SigningKey,
    id: xdr::AccountId,
    address: Address,
}

struct Net {
    env: Env,
    xlm: Address,
    pot: DudkeyPotClient<'static>,
    next: Cell<u8>,
    nonce: Cell<i64>,
}

impl Net {
    fn new() -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.ledger().set_timestamp(NOW);
        env.cost_estimate().budget().reset_unlimited();
        let xlm = classic(&env, xdr::Asset::Native);
        let pot = DudkeyPotClient::new(&env, &env.register(DudkeyPot, (&xlm,)));
        Net {
            env,
            xlm,
            pot,
            next: Cell::new(1),
            nonce: Cell::new(1),
        }
    }

    fn key(&self) -> SigningKey {
        self.next.set(self.next.get() + 1);
        SigningKey::from_bytes(&[self.next.get(); 32])
    }

    /// A funded account that is controlled by its own key.
    fn account(&self) -> Account {
        let key = self.key();
        let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256(
            key.verifying_key().to_bytes(),
        )));
        let account = Account {
            address: xdr::ScAddress::Account(id.clone()).into_val(&self.env),
            key,
            id,
        };
        self.control(&account, MASTER_ONLY, &[]);
        account
    }

    /// Rewrites who controls `account`: the weight of its own key, what a
    /// signature needs, and the other signers, which weigh one each.
    fn control(&self, account: &Account, (own, needed): (u8, u8), others: &[&SigningKey]) {
        self.write_account(account, 0, (own, needed), others);
    }

    fn write_account(
        &self,
        account: &Account,
        flags: u32,
        (own, needed): (u8, u8),
        others: &[&SigningKey],
    ) {
        let mut signers: StdVec<_> = others
            .iter()
            .map(|key| xdr::Signer {
                key: xdr::SignerKey::Ed25519(xdr::Uint256(key.verifying_key().to_bytes())),
                weight: 1,
            })
            .collect();
        signers.sort_by(|a, b| a.key.cmp(&b.key));
        self.write(
            xdr::LedgerKey::Account(xdr::LedgerKeyAccount {
                account_id: account.id.clone(),
            }),
            xdr::LedgerEntryData::Account(xdr::AccountEntry {
                account_id: account.id.clone(),
                balance: (100_000 * XLM) as i64,
                seq_num: xdr::SequenceNumber(0),
                num_sub_entries: signers.len() as u32,
                inflation_dest: None,
                flags,
                home_domain: Default::default(),
                thresholds: xdr::Thresholds([own, needed, needed, needed]),
                signers: signers.try_into().unwrap(),
                ext: xdr::AccountEntryExt::V0,
            }),
        );
    }

    /// Lets `account` hold `asset`, with a balance, as the network would store it.
    fn trust(&self, account: &Account, asset: &xdr::AlphaNum4, balance: i64) {
        let asset = xdr::TrustLineAsset::CreditAlphanum4(asset.clone());
        self.write(
            xdr::LedgerKey::Trustline(xdr::LedgerKeyTrustLine {
                account_id: account.id.clone(),
                asset: asset.clone(),
            }),
            xdr::LedgerEntryData::Trustline(xdr::TrustLineEntry {
                account_id: account.id.clone(),
                asset,
                balance,
                limit: i64::MAX,
                flags: xdr::TrustLineFlags::AuthorizedFlag as u32,
                ext: xdr::TrustLineEntryExt::V0,
            }),
        );
    }

    fn write(&self, key: xdr::LedgerKey, data: xdr::LedgerEntryData) {
        let entry = xdr::LedgerEntry {
            last_modified_ledger_seq: 0,
            data,
            ext: xdr::LedgerEntryExt::V0,
        };
        self.env
            .host()
            .add_ledger_entry(&Rc::new(key), &Rc::new(entry), None)
            .unwrap();
    }

    /// A token called DUD and its contract.
    fn token(&self, issuer: &Account) -> Address {
        classic(&self.env, xdr::Asset::CreditAlphanum4(dud(issuer)))
    }

    /// The issuer hands `amount` to somebody new.
    fn holder(&self, token: &Address, issuer: &Account, amount: i128) -> Address {
        let holder = Address::generate(&self.env);
        self.env.mock_all_auths();
        TokenClient::new(&self.env, token).transfer(&issuer.address, &holder, &amount);
        holder
    }

    /// Before the lock, the issuer lets `spender` spend. Zero cancels it.
    fn allow(&self, token: &Address, issuer: &Account, spender: &Account, amount: i128) {
        self.env.mock_all_auths();
        TokenClient::new(&self.env, token).approve(
            &issuer.address,
            &spender.address,
            &amount,
            &(self.env.ledger().sequence() + 1_000),
        );
    }

    /// A pot of 100 XLM for 30 days, paid by a stranger.
    fn open(&self, token: &Address, most: i128) -> u32 {
        self.env.mock_all_auths();
        let team = self.account().address;
        self.pot
            .open(&team, &team, token, &most, &(100 * XLM), &(NOW + 30 * DAY))
    }

    fn claim(&self, token: &Address, finder: &Address, proof: &Proof) -> Result<i128, No> {
        answer(self.pot.set_auths(&[]).try_claim(token, &0, finder, proof))
    }

    /// A claim for the issuer, signed by `keys`.
    fn claim_as_issuer(
        &self,
        token: &Address,
        issuer: &Account,
        keys: &[&SigningKey],
        finder: &Address,
    ) -> Result<i128, No> {
        let to = Address::generate(&self.env);
        let proof = Proof::Issuer(to.clone());
        let mint = self.call(
            token,
            "transfer",
            (&issuer.address, &to, 1i128).into_val(&self.env),
            &[],
        );
        let claim = self.claim_call(token, finder, &proof, mint);
        let signed = self.sign(issuer, keys, claim);
        answer(
            self.pot
                .set_auths(&[signed])
                .try_claim(token, &0, finder, &proof),
        )
    }

    /// A claim for somebody with an old allowance. The unit goes to `to`.
    fn claim_as_spender(
        &self,
        token: &Address,
        issuer: &Account,
        spender: &Account,
        to: &Address,
        finder: &Address,
    ) -> Result<i128, No> {
        let proof = Proof::Allowance(spender.address.clone(), to.clone());
        let mint = self.call(
            token,
            "transfer_from",
            (&spender.address, &issuer.address, to, 1i128).into_val(&self.env),
            &[],
        );
        let claim = self.claim_call(token, finder, &proof, mint);
        let signed = self.sign(spender, &[&spender.key], claim);
        answer(
            self.pot
                .set_auths(&[signed])
                .try_claim(token, &0, finder, &proof),
        )
    }

    fn claim_call(
        &self,
        token: &Address,
        finder: &Address,
        proof: &Proof,
        mint: xdr::SorobanAuthorizedInvocation,
    ) -> xdr::SorobanAuthorizedInvocation {
        self.call(
            &self.pot.address,
            "claim",
            (token, 0u32, finder, proof.clone()).into_val(&self.env),
            &[mint],
        )
    }

    fn call(
        &self,
        contract: &Address,
        function: &str,
        args: Vec<Val>,
        inside: &[xdr::SorobanAuthorizedInvocation],
    ) -> xdr::SorobanAuthorizedInvocation {
        xdr::SorobanAuthorizedInvocation {
            function: xdr::SorobanAuthorizedFunction::ContractFn(xdr::InvokeContractArgs {
                contract_address: contract.into(),
                function_name: function.try_into().unwrap(),
                args: args.into(),
            }),
            sub_invocations: inside.to_vec().try_into().unwrap(),
        }
    }

    /// What a wallet does: hash the exact call, sign the hash with every key.
    fn sign(
        &self,
        account: &Account,
        keys: &[&SigningKey],
        invocation: xdr::SorobanAuthorizedInvocation,
    ) -> xdr::SorobanAuthorizationEntry {
        let nonce = self.nonce.replace(self.nonce.get() + 1);
        let signature_expiration_ledger = self.env.ledger().sequence() + 100;
        let payload =
            xdr::HashIdPreimage::SorobanAuthorization(xdr::HashIdPreimageSorobanAuthorization {
                network_id: xdr::Hash(self.env.ledger().network_id().to_array()),
                nonce,
                signature_expiration_ledger,
                invocation: invocation.clone(),
            });
        let hash = Sha256::digest(payload.to_xdr(Limits::none()).unwrap());

        let mut keys = keys.to_vec();
        keys.sort_by_key(|key| key.verifying_key().to_bytes());
        let signatures: StdVec<xdr::ScVal> = keys
            .iter()
            .map(|key| {
                let field = |name: &str, bytes: &[u8]| xdr::ScMapEntry {
                    key: xdr::ScVal::Symbol(name.try_into().unwrap()),
                    val: xdr::ScVal::Bytes(bytes.to_vec().try_into().unwrap()),
                };
                xdr::ScVal::Map(Some(
                    std::vec![
                        field("public_key", &key.verifying_key().to_bytes()),
                        field("signature", &key.sign(&hash).to_bytes()),
                    ]
                    .try_into()
                    .unwrap(),
                ))
            })
            .collect();

        xdr::SorobanAuthorizationEntry {
            credentials: xdr::SorobanCredentials::Address(xdr::SorobanAddressCredentials {
                address: (&account.address).into(),
                nonce,
                signature_expiration_ledger,
                signature: xdr::ScVal::Vec(Some(signatures.try_into().unwrap())),
            }),
            root_invocation: invocation,
        }
    }

    fn xlm(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.xlm).balance(who)
    }

    fn someone(&self) -> Address {
        Address::generate(&self.env)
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

fn dud(issuer: &Account) -> xdr::AlphaNum4 {
    xdr::AlphaNum4 {
        asset_code: xdr::AssetCode4(*b"DUD\0"),
        issuer: issuer.id.clone(),
    }
}

fn answer<T, C: core::fmt::Debug>(
    result: Result<Result<T, C>, Result<soroban_sdk::Error, InvokeError>>,
) -> Result<T, No> {
    let stopped = match result {
        Ok(value) => return Ok(value.unwrap()),
        Err(Ok(error)) => InvokeError::from(error),
        Err(Err(error)) => error,
    };
    Err(match stopped {
        InvokeError::Abort => No::Signature,
        InvokeError::Contract(number) => match POT_ERRORS.get(number.wrapping_sub(101) as usize) {
            Some(error) => No::Pot(*error),
            None => No::Token(number),
        },
    })
}

const POT_ERRORS: [Error; 12] = [
    Error::NotXlm,
    Error::NotAClassicToken,
    Error::AdminIsNotIssuer,
    Error::BadAmount,
    Error::BadEnd,
    Error::IssuerCannotBeRefunded,
    Error::NoSuchPot,
    Error::PotIsEmpty,
    Error::TooEarly,
    Error::NothingProved,
    Error::SameHolderTwice,
    Error::IssuerIsNotAHolder,
];

// ---- Somebody can still sign for the issuer ----

#[test]
fn a_live_key_takes_the_pot_with_one_unit() {
    let net = Net::new();
    let (issuer, finder) = (net.account(), net.someone());
    let token = net.token(&issuer);
    net.open(&token, 1_000);

    let paid = net.claim_as_issuer(&token, &issuer, &[&issuer.key], &finder);

    assert_eq!(paid, Ok(100 * XLM));
    assert_eq!(net.xlm(&finder), 100 * XLM);
    assert_eq!(net.xlm(&net.pot.address), 0);
    assert_eq!(
        net.pot.pot(&token, &0).unwrap().state,
        State::Broken(Broken {
            finder,
            how: symbol_short!("issuer"),
            at: NOW,
        })
    );
}

#[test]
fn a_key_without_weight_takes_nothing() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    net.control(&issuer, LOCKED, &[]);

    let paid = net.claim_as_issuer(&token, &issuer, &[&issuer.key], &net.someone());

    assert_eq!(paid, Err(No::Signature));
    assert_eq!(net.xlm(&net.pot.address), 100 * XLM);
}

#[test]
fn a_forgotten_signer_takes_the_pot() {
    let net = Net::new();
    let (issuer, forgotten) = (net.account(), net.key());
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    net.control(&issuer, LOCKED, &[&forgotten]);

    let paid = net.claim_as_issuer(&token, &issuer, &[&forgotten], &net.someone());

    assert_eq!(paid, Ok(100 * XLM));
}

#[test]
fn four_keys_are_not_enough_where_five_are_needed() {
    let net = Net::new();
    let issuer = net.account();
    let keys: [SigningKey; 5] = core::array::from_fn(|_| net.key());
    let all: StdVec<&SigningKey> = keys.iter().collect();
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    net.control(&issuer, (0, 5), &all);

    let four = net.claim_as_issuer(&token, &issuer, &all[..4], &net.someone());
    let five = net.claim_as_issuer(&token, &issuer, &all, &net.someone());

    assert_eq!(four, Err(No::Signature));
    assert_eq!(five, Ok(100 * XLM));
}

#[test]
fn a_copied_signature_cannot_send_the_money_elsewhere() {
    let net = Net::new();
    let (issuer, finder, thief) = (net.account(), net.someone(), net.someone());
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    let to = net.someone();
    let proof = Proof::Issuer(to.clone());
    let mint = net.call(
        &token,
        "transfer",
        (&issuer.address, &to, 1i128).into_val(&net.env),
        &[],
    );
    let call = net.claim_call(&token, &finder, &proof, mint);
    let signed = [net.sign(&issuer, &[&issuer.key], call)];

    let stolen = net
        .pot
        .set_auths(&signed)
        .try_claim(&token, &0, &thief, &proof);
    let paid = net
        .pot
        .set_auths(&signed)
        .try_claim(&token, &0, &finder, &proof);

    assert_eq!(answer(stolen), Err(No::Signature));
    assert_eq!(answer(paid), Ok(100 * XLM));
    assert_eq!(net.xlm(&thief), 0);
}

#[test]
fn a_unit_that_goes_back_to_the_issuer_proves_nothing() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    net.open(&token, 1_000);

    net.env.mock_all_auths();
    let paid = net.pot.try_claim(
        &token,
        &0,
        &net.someone(),
        &Proof::Issuer(issuer.address.clone()),
    );

    assert_eq!(answer(paid), Err(No::Pot(Error::NothingProved)));
}

// ---- Somebody can still spend from the issuer ----

#[test]
fn an_old_allowance_takes_the_pot_although_no_key_works() {
    let net = Net::new();
    let (issuer, partner, finder) = (net.account(), net.account(), net.someone());
    let token = net.token(&issuer);
    net.allow(&token, &issuer, &partner, 1_000_000);
    net.open(&token, 1_000);
    net.control(&issuer, LOCKED, &[]);
    let to = net.someone();

    let paid = net.claim_as_spender(&token, &issuer, &partner, &to, &finder);

    assert_eq!(paid, Ok(100 * XLM));
    assert_eq!(net.xlm(&finder), 100 * XLM);
    // One unit is all it took. The rest of the allowance was left alone.
    let dud = TokenClient::new(&net.env, &token);
    assert_eq!(dud.balance(&to), 1);
    assert_eq!(dud.allowance(&issuer.address, &partner.address), 999_999);
}

#[test]
fn a_cancelled_allowance_takes_nothing() {
    let net = Net::new();
    let (issuer, partner) = (net.account(), net.account());
    let token = net.token(&issuer);
    net.allow(&token, &issuer, &partner, 1_000_000);
    net.allow(&token, &issuer, &partner, 0);
    net.open(&token, 1_000);
    net.control(&issuer, LOCKED, &[]);

    let paid = net.claim_as_spender(&token, &issuer, &partner, &net.someone(), &net.someone());

    assert_eq!(paid, Err(NO_ALLOWANCE));
}

#[test]
fn an_allowance_from_a_holder_proves_nothing() {
    let net = Net::new();
    let (issuer, holder, spender) = (net.account(), net.account(), net.account());
    let token = net.token(&issuer);
    net.trust(&holder, &dud(&issuer), 500);
    net.allow(&token, &holder, &spender, 500);
    net.open(&token, 1_000);
    net.control(&issuer, LOCKED, &[]);

    let paid = net.claim_as_spender(&token, &issuer, &spender, &net.someone(), &net.someone());

    assert_eq!(paid, Err(NO_ALLOWANCE));
}

#[test]
fn a_finder_who_may_not_hold_the_token_sends_the_unit_to_a_holder() {
    let net = Net::new();
    let (issuer, partner, holder) = (net.account(), net.account(), net.account());
    let token = net.token(&issuer);
    net.trust(&holder, &dud(&issuer), 500);
    net.allow(&token, &issuer, &partner, 10);
    net.open(&token, 1_000);
    // From here on only accounts that the issuer approved can hold the token.
    let needs_approval = xdr::AccountFlags::RequiredFlag as u32;
    net.write_account(&issuer, needs_approval, LOCKED, &[]);

    let stranger = net.claim_as_spender(&token, &issuer, &partner, &net.someone(), &net.someone());
    let known = net.claim_as_spender(&token, &issuer, &partner, &holder.address, &net.someone());

    assert_eq!(stranger, Err(FROZEN));
    assert_eq!(known, Ok(100 * XLM));
}

// ---- The token's contract obeys somebody else ----

#[test]
fn another_admin_is_proof() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    assert_eq!(
        net.claim(&token, &net.someone(), &Proof::Admin),
        Err(No::Pot(Error::NothingProved))
    );

    net.env.mock_all_auths();
    StellarAssetClient::new(&net.env, &token).set_admin(&net.someone());

    assert_eq!(
        net.claim(&token, &net.someone(), &Proof::Admin),
        Ok(100 * XLM)
    );
}

// ---- Too many units ----

#[test]
fn one_unit_too_many_is_proof_and_nobody_has_to_sign() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    let (a, b) = (
        net.holder(&token, &issuer, 600),
        net.holder(&token, &issuer, 400),
    );
    net.open(&token, 1_000);
    let proof = Proof::Holders(vec![&net.env, a.clone(), b.clone()]);
    assert_eq!(
        net.claim(&token, &net.someone(), &proof),
        Err(No::Pot(Error::NothingProved))
    );

    let c = net.holder(&token, &issuer, 1);
    let proof = Proof::Holders(vec![&net.env, a, b, c]);

    assert_eq!(net.claim(&token, &net.someone(), &proof), Ok(100 * XLM));
}

#[test]
fn a_holder_counts_once_and_the_issuer_never() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    let a = net.holder(&token, &issuer, 600);
    net.open(&token, 1_000);

    let twice = Proof::Holders(vec![&net.env, a.clone(), a.clone()]);
    let endless = Proof::Holders(vec![&net.env, a, issuer.address.clone()]);

    assert_eq!(
        net.claim(&token, &net.someone(), &twice),
        Err(No::Pot(Error::SameHolderTwice))
    );
    assert_eq!(
        net.claim(&token, &net.someone(), &endless),
        Err(No::Pot(Error::IssuerIsNotAHolder))
    );
}

#[test]
fn a_holder_who_left_cannot_stop_a_claim() {
    let net = Net::new();
    let (issuer, whale, gone) = (net.account(), net.account(), net.account());
    let token = net.token(&issuer);
    net.trust(&whale, &dud(&issuer), 1_001);
    net.open(&token, 1_000);

    let nobody = Proof::Holders(vec![&net.env, gone.address.clone()]);
    let both = Proof::Holders(vec![&net.env, gone.address, whale.address]);

    assert_eq!(
        net.claim(&token, &net.someone(), &nobody),
        Err(No::Pot(Error::NothingProved))
    );
    assert_eq!(net.claim(&token, &net.someone(), &both), Ok(100 * XLM));
}

/// The finished code, as it is on testnet. CI builds it again and compares.
const DEPLOYED: &[u8] = include_bytes!("../../../artifacts/dudkey_pot.wasm");

#[test]
fn a_sum_that_is_too_large_stops_the_deployed_code() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    // No account can own this much, but a contract can.
    let [a, b] = [net.someone(), net.someone()];
    net.env.mock_all_auths();
    for holder in [&a, &b] {
        StellarAssetClient::new(&net.env, &token).mint(holder, &i128::MAX);
    }
    // Only the build decides whether sums are checked, so this looks at what came out of it.
    let id = net.env.register(DEPLOYED, (&net.xlm,));
    let pot = DudkeyPotClient::new(&net.env, &id);
    let net = Net { pot, ..net };
    net.open(&token, 1);

    let both = Proof::Holders(vec![&net.env, a.clone(), b]);
    let both = net.claim(&token, &net.someone(), &both);
    let one = net.claim(&token, &net.someone(), &Proof::Holders(vec![&net.env, a]));

    // Unchecked, the sum would be -2, and the pot would say that this proves nothing.
    assert!(!matches!(both, Ok(_) | Err(No::Pot(_))), "{both:?}");
    assert_eq!(one, Ok(100 * XLM));
}

// ---- The money ----

#[test]
fn the_issuer_can_open_the_pot_itself_as_the_last_thing_it_signs() {
    let net = Net::new();
    let (issuer, team) = (net.account(), net.someone());
    let token = net.token(&issuer);
    let pay = net.call(
        &net.xlm,
        "transfer",
        (&issuer.address, &net.pot.address, 5 * XLM).into_val(&net.env),
        &[],
    );
    let open = net.call(
        &net.pot.address,
        "open",
        (
            &issuer.address,
            &team,
            &token,
            1_000i128,
            5 * XLM,
            NOW + DAY,
        )
            .into_val(&net.env),
        &[pay],
    );
    let signed = net.sign(&issuer, &[&issuer.key], open);

    let number = net.pot.set_auths(&[signed]).open(
        &issuer.address,
        &team,
        &token,
        &1_000,
        &(5 * XLM),
        &(NOW + DAY),
    );

    let pot = net.pot.pot(&token, &number).unwrap();
    assert_eq!(pot.funder, pot.issuer);
    assert_eq!(pot.xlm, 5 * XLM);
    assert_eq!(net.xlm(&net.pot.address), 5 * XLM);
}

#[test]
fn nobody_pays_for_a_pot_without_signing() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);

    let opened = net.pot.set_auths(&[]).try_open(
        &issuer.address,
        &net.someone(),
        &token,
        &1_000,
        &XLM,
        &(NOW + DAY),
    );

    assert_eq!(answer(opened), Err(No::Signature));
}

#[test]
fn the_money_goes_back_after_the_end_and_not_a_second_before() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    let team = net.pot.pot(&token, &0).unwrap().refund_to;
    let before = net.xlm(&team);
    let refund = || answer(net.pot.set_auths(&[]).try_refund(&token, &0));

    net.env.ledger().set_timestamp(NOW + 30 * DAY - 1);
    assert_eq!(refund(), Err(No::Pot(Error::TooEarly)));
    net.env.ledger().set_timestamp(NOW + 30 * DAY);
    assert_eq!(refund(), Ok(100 * XLM));
    assert_eq!(refund(), Err(No::Pot(Error::PotIsEmpty)));

    assert_eq!(net.xlm(&team), before + 100 * XLM);
    assert_eq!(net.pot.pot(&token, &0).unwrap().state, State::Refunded);
}

#[test]
fn a_pot_pays_once() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    let first = net.someone();

    let claim = |finder| net.claim_as_issuer(&token, &issuer, &[&issuer.key], finder);
    assert_eq!(claim(&first), Ok(100 * XLM));
    assert_eq!(claim(&net.someone()), Err(No::Pot(Error::PotIsEmpty)));
    net.env.ledger().set_timestamp(NOW + 31 * DAY);
    assert_eq!(
        answer(net.pot.try_refund(&token, &0)),
        Err(No::Pot(Error::PotIsEmpty))
    );

    // The record of the first proof stays as it was.
    let State::Broken(broken) = net.pot.pot(&token, &0).unwrap().state else {
        panic!("the pot forgot that it was broken");
    };
    assert_eq!((broken.finder, broken.at), (first, NOW));
}

#[test]
fn a_proof_still_counts_after_the_end_until_the_money_is_back() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    net.open(&token, 1_000);
    net.env.ledger().set_timestamp(NOW + 365 * DAY);

    let paid = net.claim_as_issuer(&token, &issuer, &[&issuer.key], &net.someone());

    assert_eq!(paid, Ok(100 * XLM));
}

#[test]
fn a_leak_in_one_token_does_not_touch_the_pot_of_another() {
    let net = Net::new();
    let (leaky, sound) = (net.account(), net.account());
    let (first, second) = (net.token(&leaky), net.token(&sound));
    net.open(&first, 1_000);
    net.open(&second, 1_000);
    net.control(&sound, LOCKED, &[]);

    // The leaky issuer signs, but names the other token's pot.
    let wrong = net.claim_as_issuer(&second, &leaky, &[&leaky.key], &net.someone());
    let right = net.claim_as_issuer(&first, &leaky, &[&leaky.key], &net.someone());

    assert_eq!(wrong, Err(No::Signature));
    assert_eq!(right, Ok(100 * XLM));
    assert_eq!(net.xlm(&net.pot.address), 100 * XLM);
    assert_eq!(net.pot.pot(&second, &0).unwrap().state, State::Open);
}

#[test]
fn open_refuses_terms_that_make_no_sense() {
    let net = Net::new();
    let (issuer, team) = (net.account(), net.account().address);
    let token = net.token(&issuer);
    net.env.mock_all_auths();
    let open = |token: &Address, refund_to: &Address, most: i128, xlm: i128, ends: u64| {
        answer(
            net.pot
                .try_open(&team, refund_to, token, &most, &xlm, &ends),
        )
    };
    let soon = NOW + 1;

    let xlm_itself = open(&net.xlm, &team, 1, 1, soon);
    let not_a_token = open(&net.pot.address, &team, 1, 1, soon);
    let no_contract = open(&net.someone(), &team, 1, 1, soon);
    for refused in [xlm_itself, not_a_token, no_contract] {
        assert_eq!(refused, Err(No::Pot(Error::NotAClassicToken)));
    }
    for (most, xlm) in [(-1, 1), (1, 0), (1, -1)] {
        assert_eq!(
            open(&token, &team, most, xlm, soon),
            Err(No::Pot(Error::BadAmount))
        );
    }
    assert_eq!(open(&token, &team, 1, 1, NOW), Err(No::Pot(Error::BadEnd)));
    assert_eq!(
        open(&token, &issuer.address, 1, 1, soon),
        Err(No::Pot(Error::IssuerCannotBeRefunded))
    );
    assert_eq!(net.pot.count(&token), 0);

    assert_eq!(open(&token, &team, 0, 1, soon), Ok(0));
    assert_eq!(open(&token, &team, 0, 1, soon), Ok(1));
    assert_eq!(net.pot.count(&token), 2);

    StellarAssetClient::new(&net.env, &token).set_admin(&team);
    assert_eq!(
        open(&token, &team, 1, 1, soon),
        Err(No::Pot(Error::AdminIsNotIssuer))
    );
}

#[test]
fn a_code_can_have_twelve_letters() {
    let net = Net::new();
    let issuer = net.account();
    let asset = xdr::Asset::CreditAlphanum12(xdr::AlphaNum12 {
        asset_code: xdr::AssetCode12(*b"TWELVELETTER"),
        issuer: issuer.id.clone(),
    });
    let token = classic(&net.env, asset);

    net.open(&token, 1_000);

    assert_eq!(net.pot.pot(&token, &0).unwrap().issuer, issuer.address);
}

#[test]
fn a_pot_stays_on_the_ledger_as_long_as_the_network_allows() {
    let net = Net::new();
    let token = net.token(&net.account());
    net.open(&token, 1_000);

    net.env.as_contract(&net.pot.address, || {
        let longest = net.env.storage().max_ttl();
        let entries = net.env.storage().persistent();
        assert_eq!(entries.get_ttl(&Key::Pot(token.clone(), 0)), longest);
        assert_eq!(entries.get_ttl(&Key::Count(token.clone())), longest);
        assert_eq!(net.env.storage().instance().get_ttl(), longest);
    });
}

#[test]
fn a_pot_that_was_never_opened_does_not_exist() {
    let net = Net::new();
    let token = net.token(&net.account());

    assert_eq!(net.pot.pot(&token, &0), None);
    assert_eq!(
        net.claim(&token, &net.someone(), &Proof::Admin),
        Err(No::Pot(Error::NoSuchPot))
    );
    assert_eq!(
        answer(net.pot.try_refund(&token, &0)),
        Err(No::Pot(Error::NoSuchPot))
    );
}

#[test]
#[should_panic(expected = "Error(Contract, #101)")]
fn the_contract_starts_only_with_the_real_xlm() {
    let net = Net::new();
    let token = net.token(&net.account());
    net.env.register(DudkeyPot, (&token,));
}

#[test]
fn every_change_is_announced() {
    let net = Net::new();
    let issuer = net.account();
    let token = net.token(&issuer);
    let names = || {
        let from_pot = net.env.events().all().filter_by_contract(&net.pot.address);
        from_pot
            .events()
            .iter()
            .map(|event| {
                let xdr::ContractEventBody::V0(body) = &event.body;
                std::format!("{:?}", body.topics[0])
            })
            .collect::<StdVec<_>>()
    };

    net.open(&token, 1_000);
    assert!(names()[0].contains("opened"));
    net.claim_as_issuer(&token, &issuer, &[&issuer.key], &net.someone())
        .unwrap();
    assert!(names()[0].contains("won"));
    net.open(&token, 1_000);
    net.env.ledger().set_timestamp(NOW + 30 * DAY);
    net.pot.refund(&token, &1);
    assert!(names()[0].contains("refunded"));
}

// ---- Random histories ----

/// The rules of the pot, written a second time and as simply as possible.
#[derive(Default)]
struct Model {
    key_works: bool,
    other_admin: bool,
    allowed: i128,
    supply: i128,
    holders: StdVec<Address>,
}

/// Holds nothing once it is won or paid back.
#[derive(Clone, Copy)]
struct ModelPot {
    most: i128,
    xlm: i128,
    ends: u64,
}

/// Plays the moves that `bytes` stand for, on two tokens. After each one, the contract
/// must have answered as the rules say, and must hold exactly the money of its open pots.
/// Returns how the pots ended.
pub fn play(bytes: &[u8]) -> StdVec<&'static str> {
    let mut left = bytes.iter();
    // A number below `n`. After the last byte there are only zeros.
    let mut random = |n: u64| {
        let mut next = || u64::from(*left.next().unwrap_or(&0));
        (next() << 16 | next() << 8 | next()) % n
    };
    let net = Net::new();
    let issuers = [net.account(), net.account()];
    let partner = net.account();
    let team = net.account().address;
    let tokens = [net.token(&issuers[0]), net.token(&issuers[1])];
    let mut models = [Model::default(), Model::default()];
    models.iter_mut().for_each(|model| model.key_works = true);
    let mut pots: BTreeMap<(usize, u32), ModelPot> = BTreeMap::new();
    let mut now = NOW;
    let mut endings = StdVec::new();

    for _ in 0..(bytes.len() / 12).min(200) {
        let which = random(2) as usize;
        let (token, issuer, model) = (&tokens[which], &issuers[which], &mut models[which]);
        let opened = pots.keys().filter(|(t, _)| *t == which).count() as u32;
        let number = random(u64::from(opened) + 1) as u32;
        let finder = net.someone();
        net.env.mock_all_auths();
        match random(10) {
            0 | 1 => {
                let pot = ModelPot {
                    most: model.supply + random(3) as i128,
                    xlm: 1 + random(50) as i128,
                    ends: now + 1 + random(10),
                };
                let got = answer(
                    net.pot
                        .try_open(&team, &team, token, &pot.most, &pot.xlm, &pot.ends),
                );
                if model.other_admin {
                    assert_eq!(got, Err(No::Pot(Error::AdminIsNotIssuer)));
                } else {
                    assert_eq!(got, Ok(opened));
                    pots.insert((which, opened), pot);
                }
            }
            2 => {
                let amount = 1 + random(3) as i128;
                model.holders.push(net.holder(token, issuer, amount));
                model.supply += amount;
            }
            3 => {
                model.key_works = !model.key_works;
                let control = if model.key_works { MASTER_ONLY } else { LOCKED };
                net.control(issuer, control, &[]);
            }
            4 => {
                model.allowed = random(3) as i128;
                net.allow(token, issuer, &partner, model.allowed);
            }
            5 => {
                model.other_admin = random(3) == 0;
                let admin = match model.other_admin {
                    true => &team,
                    false => &issuer.address,
                };
                StellarAssetClient::new(&net.env, token).set_admin(admin);
            }
            6 => {
                now += random(6);
                net.env.ledger().set_timestamp(now);
                let pot = pots.get_mut(&(which, number));
                let want = match &pot {
                    None => Err(No::Pot(Error::NoSuchPot)),
                    Some(pot) if pot.xlm == 0 => Err(No::Pot(Error::PotIsEmpty)),
                    Some(pot) if now < pot.ends => Err(No::Pot(Error::TooEarly)),
                    Some(pot) => Ok(pot.xlm),
                };
                assert_eq!(answer(net.pot.try_refund(token, &number)), want);
                if want.is_ok() {
                    pot.unwrap().xlm = 0;
                    endings.push("refunded");
                }
            }
            _ => {
                let to = net.someone();
                let pot = pots.get_mut(&(which, number));
                let most = pot.as_ref().map_or(0, |pot| pot.most);
                // What wins, whether it holds, what stops it if not, and who signs which call.
                let nothing = No::Pot(Error::NothingProved);
                let (ending, proof, holds, otherwise, signs) = match random(4) {
                    0 => (
                        "won with a key",
                        Proof::Issuer(to.clone()),
                        model.key_works,
                        No::Signature,
                        Some((
                            issuer,
                            "transfer",
                            (&issuer.address, &to, 1i128).into_val(&net.env),
                        )),
                    ),
                    1 => (
                        "won with an allowance",
                        Proof::Allowance(partner.address.clone(), to.clone()),
                        model.allowed > 0,
                        NO_ALLOWANCE,
                        Some((
                            &partner,
                            "transfer_from",
                            (&partner.address, &issuer.address, &to, 1i128).into_val(&net.env),
                        )),
                    ),
                    2 => (
                        "won by showing another admin",
                        Proof::Admin,
                        model.other_admin,
                        nothing,
                        None,
                    ),
                    _ => (
                        "won by counting",
                        Proof::Holders(Vec::from_slice(&net.env, &model.holders)),
                        model.supply > most,
                        nothing,
                        None,
                    ),
                };
                let auths: StdVec<_> = signs
                    .into_iter()
                    .map(|(who, does, args)| {
                        let mint = net.call(token, does, args, &[]);
                        let claim = (token, number, &finder, proof.clone()).into_val(&net.env);
                        let claim = net.call(&net.pot.address, "claim", claim, &[mint]);
                        net.sign(who, &[&who.key], claim)
                    })
                    .collect();
                let want = match &pot {
                    None => Err(No::Pot(Error::NoSuchPot)),
                    Some(pot) if pot.xlm == 0 => Err(No::Pot(Error::PotIsEmpty)),
                    Some(_) if !holds => Err(otherwise),
                    Some(pot) => Ok(pot.xlm),
                };
                let claims = net.pot.set_auths(&auths);
                let got = answer(claims.try_claim(token, &number, &finder, &proof));
                assert_eq!(got, want);
                assert_eq!(net.xlm(&finder), want.as_ref().copied().unwrap_or(0));
                if want.is_ok() {
                    pot.unwrap().xlm = 0;
                    endings.push(ending);
                    // Two of the proofs make one more unit.
                    if matches!(proof, Proof::Issuer(_) | Proof::Allowance(..)) {
                        model.holders.push(to);
                        model.supply += 1;
                    }
                    if matches!(proof, Proof::Allowance(..)) {
                        model.allowed -= 1;
                    }
                }
            }
        }
        let held: i128 = pots.values().map(|pot| pot.xlm).sum();
        assert_eq!(net.xlm(&net.pot.address), held);
    }
    endings
}

#[test]
fn random_histories_follow_the_rules() {
    let mut endings = StdVec::new();
    for seed in 1..=40u64 {
        let mut state = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15);
        let bytes: StdVec<u8> = (0..600)
            .map(|_| {
                state ^= state << 13;
                state ^= state >> 7;
                state ^= state << 17;
                (state >> 32) as u8
            })
            .collect();
        endings.extend(play(&bytes));
    }
    // A test in which no pot is ever won would prove nothing.
    for ending in [
        "won with a key",
        "won with an allowance",
        "won by showing another admin",
        "won by counting",
        "refunded",
    ] {
        let times = endings.iter().filter(|end| **end == ending).count();
        std::println!("{ending}: {times}");
        assert!(times >= 5, "only {times} times: {ending}");
    }
}
