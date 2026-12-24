#![no_std]
//! # Dudkey pot
//!
//! A deposit behind the promise "no more of this token will ever be made".
//!
//! A Stellar contract cannot read how much of a classic token exists, so the pot
//! cannot compare two numbers. It uses what a contract *can* see:
//!
//! - **One new unit.** Whoever can still make the token does it in front of the
//!   pot, through the token's own contract. One unit, 0.0000001 of a token, is
//!   enough, and it does the token no harm.
//! - **Too many units.** Anyone lists holders whose balances add up to more than
//!   was promised. Balances are public, so nobody has to sign.
//! - **Another admin.** The token's contract answers to somebody other than the
//!   issuer, who can therefore make units.
//!
//! The first proof takes the whole pot. Without one, the money goes back after
//! the end date. Nobody can stop, change or empty a pot before that: the
//! contract has no owner and cannot be upgraded.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    symbol_short,
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, Env, Executable, Map, Symbol, Vec,
};

#[cfg(test)]
mod test;

/// The token's own contract numbers its errors from 1, so these start higher.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The constructor needs the network's own XLM contract.
    NotXlm = 101,
    /// Only the built-in contract of a classic token has an issuer.
    NotAClassicToken = 102,
    /// The token's contract already answers to somebody other than the issuer.
    AdminIsNotIssuer = 103,
    /// A pot must hold something, and a promise cannot be below zero.
    BadAmount = 104,
    /// The end must lie in the future.
    BadEnd = 105,
    /// A locked issuer could never use the money it got back.
    IssuerCannotBeRefunded = 106,
    NoSuchPot = 107,
    /// The money was won or went back already.
    PotIsEmpty = 108,
    /// The money can only go back after the end date.
    TooEarly = 109,
    NothingProved = 110,
    SameHolderTwice = 111,
    /// The token's contract reports an endless balance for its issuer.
    IssuerIsNotAHolder = 112,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pot {
    /// The account that is promised to be locked.
    pub issuer: Address,
    /// No more units than this will ever exist.
    pub most: i128,
    /// The money that was put in, in units of 0.0000001 XLM.
    pub xlm: i128,
    /// Who put the money in. If this is the issuer, the issuer itself signed the promise.
    pub funder: Address,
    pub refund_to: Address,
    /// Unix time. Claims stay possible after it, until somebody asks for the refund.
    pub ends: u64,
    pub state: State,
}

/// A pot starts open and ends once, for good.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum State {
    /// The money is here and nobody has proved the promise false.
    Open,
    /// Somebody proved it false and got the money.
    Broken(Broken),
    /// Nobody did before the end, and the money went back.
    Refunded,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Broken {
    pub finder: Address,
    /// The proof: issuer, allowance, admin or holders.
    pub how: Symbol,
    pub at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Proof {
    /// Somebody can still sign for the issuer: with an old key, a forgotten
    /// signer or a deleted account that was opened again. The new unit goes to
    /// this address.
    Issuer(Address),
    /// Somebody can still spend from the issuer, which makes new units. First
    /// the spender, who signs, then the address that gets the unit.
    Allowance(Address, Address),
    /// The token's contract has an admin other than the issuer.
    Admin,
    /// These holders own more than was promised.
    Holders(Vec<Address>),
}

#[contracttype]
enum Key {
    Xlm,
    /// How many pots a token has had.
    Count(Address),
    Pot(Address, u32),
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
    pub funder: Address,
    pub most: i128,
    pub xlm: i128,
    pub ends: u64,
}

#[contractevent]
pub struct Won {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
    pub finder: Address,
    pub how: Symbol,
    pub xlm: i128,
}

#[contractevent]
pub struct Refunded {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
    pub xlm: i128,
}

#[contract]
pub struct DudkeyPot;

#[contractimpl]
impl DudkeyPot {
    pub fn __constructor(env: Env, xlm: Address) {
        if xlm.executable() != Some(Executable::StellarAsset)
            || TokenClient::new(&env, &xlm).name() != soroban_sdk::String::from_str(&env, "native")
        {
            panic_with_error!(&env, Error::NotXlm);
        }
        env.storage().instance().set(&Key::Xlm, &xlm);
    }

    /// Puts `xlm` behind the promise that no more than `most` units of `token`
    /// will ever exist. Returns the number of the pot, counted per token.
    ///
    /// Anyone may open one, for any token. A pot is only as good as its terms,
    /// so read them: a `most` far above the real supply makes one kind of proof
    /// useless.
    pub fn open(
        env: Env,
        funder: Address,
        refund_to: Address,
        token: Address,
        most: i128,
        xlm: i128,
        ends: u64,
    ) -> u32 {
        funder.require_auth();
        let issuer = issuer_of(&env, &token);
        if StellarAssetClient::new(&env, &token).admin() != issuer {
            panic_with_error!(&env, Error::AdminIsNotIssuer);
        }
        if xlm <= 0 || most < 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        if ends <= env.ledger().timestamp() {
            panic_with_error!(&env, Error::BadEnd);
        }
        if refund_to == issuer {
            panic_with_error!(&env, Error::IssuerCannotBeRefunded);
        }

        let count = Key::Count(token.clone());
        let number = env.storage().persistent().get(&count).unwrap_or(0u32);
        save(&env, &count, &(number + 1));
        let pot = Pot {
            issuer,
            most,
            xlm,
            funder: funder.clone(),
            refund_to,
            ends,
            state: State::Open,
        };
        save(&env, &Key::Pot(token.clone(), number), &pot);
        let keep = env.storage().max_ttl();
        env.storage().instance().extend_ttl(keep / 2, keep);

        xlm_client(&env).transfer(&funder, env.current_contract_address(), &xlm);
        Opened {
            token,
            number,
            funder,
            most,
            xlm,
            ends,
        }
        .publish(&env);
        number
    }

    /// Pays the whole pot to `finder` if `proof` holds.
    ///
    /// Whoever signs the proof signs this call, `finder` included, so a copied
    /// signature cannot be used to send the money elsewhere.
    pub fn claim(env: Env, token: Address, number: u32, finder: Address, proof: Proof) -> i128 {
        let key = Key::Pot(token.clone(), number);
        let mut pot = load_open(&env, &key);
        let how = check(&env, &token, &pot, proof);
        pot.state = State::Broken(Broken {
            finder: finder.clone(),
            how: how.clone(),
            at: env.ledger().timestamp(),
        });
        save(&env, &key, &pot);
        xlm_client(&env).transfer(&env.current_contract_address(), &finder, &pot.xlm);
        Won {
            token,
            number,
            finder,
            how,
            xlm: pot.xlm,
        }
        .publish(&env);
        pot.xlm
    }

    /// Sends an unclaimed pot back after its end date. Anyone may ask.
    pub fn refund(env: Env, token: Address, number: u32) -> i128 {
        let key = Key::Pot(token.clone(), number);
        let mut pot = load_open(&env, &key);
        if env.ledger().timestamp() < pot.ends {
            panic_with_error!(&env, Error::TooEarly);
        }
        pot.state = State::Refunded;
        save(&env, &key, &pot);
        xlm_client(&env).transfer(&env.current_contract_address(), &pot.refund_to, &pot.xlm);
        Refunded {
            token,
            number,
            xlm: pot.xlm,
        }
        .publish(&env);
        pot.xlm
    }

    pub fn pot(env: Env, token: Address, number: u32) -> Option<Pot> {
        env.storage().persistent().get(&Key::Pot(token, number))
    }

    /// How many pots `token` has had. They are numbered from zero.
    pub fn count(env: Env, token: Address) -> u32 {
        env.storage()
            .persistent()
            .get(&Key::Count(token))
            .unwrap_or(0)
    }
}

/// Stops the whole call unless `proof` holds. Returns the name of the proof.
fn check(env: &Env, token: &Address, pot: &Pot, proof: Proof) -> Symbol {
    let asset = StellarAssetClient::new(env, token);
    match proof {
        Proof::Issuer(to) => {
            pot.issuer.require_auth();
            see_one_more(env, &asset, &to, || {
                asset.transfer(&pot.issuer, &to, &1);
            });
            symbol_short!("issuer")
        }
        Proof::Allowance(spender, to) => {
            spender.require_auth();
            see_one_more(env, &asset, &to, || {
                asset.transfer_from(&spender, &pot.issuer, &to, &1);
            });
            symbol_short!("allowance")
        }
        Proof::Admin => {
            if asset.admin() == pot.issuer {
                panic_with_error!(env, Error::NothingProved);
            }
            symbol_short!("admin")
        }
        Proof::Holders(holders) => {
            let mut seen: Map<Address, ()> = Map::new(env);
            let mut total = 0i128;
            for holder in holders {
                if holder == pot.issuer {
                    panic_with_error!(env, Error::IssuerIsNotAHolder);
                }
                if seen.contains_key(holder.clone()) {
                    panic_with_error!(env, Error::SameHolderTwice);
                }
                // Somebody who closed their account meanwhile owns nothing. They must
                // not be able to stop the claim that way.
                if let Ok(Ok(balance)) = asset.try_balance(&holder) {
                    total += balance;
                }
                seen.set(holder, ());
            }
            if total <= pot.most {
                panic_with_error!(env, Error::NothingProved);
            }
            symbol_short!("holders")
        }
    }
}

/// Runs `make` and insists that it left exactly one more unit at `to`. A unit
/// sent to the issuer disappears again, and so does not count.
fn see_one_more(env: &Env, asset: &StellarAssetClient, to: &Address, make: impl FnOnce()) {
    let before = asset.balance(to);
    make();
    if asset.balance(to) != before + 1 {
        panic_with_error!(env, Error::NothingProved);
    }
}

/// The issuer of a classic token. Its contract is built into the network, so
/// its name can be trusted: "CODE:ISSUER".
fn issuer_of(env: &Env, token: &Address) -> Address {
    const ADDRESS: usize = 56;
    const LONGEST: usize = 12 + 1 + ADDRESS;

    if token.executable() != Some(Executable::StellarAsset) {
        panic_with_error!(env, Error::NotAClassicToken);
    }
    let name = TokenClient::new(env, token).name();
    let len = name.len() as usize;
    // XLM is called "native" and has no issuer.
    if len <= ADDRESS || len > LONGEST {
        panic_with_error!(env, Error::NotAClassicToken);
    }
    let mut text = [0u8; LONGEST];
    name.copy_into_slice(&mut text[..len]);
    Address::from_string_bytes(&Bytes::from_slice(env, &text[len - ADDRESS..len]))
}

/// Only an open pot can be paid out, so no money leaves twice.
fn load_open(env: &Env, key: &Key) -> Pot {
    match env.storage().persistent().get::<_, Pot>(key) {
        Some(pot) if pot.state == State::Open => pot,
        Some(_) => panic_with_error!(env, Error::PotIsEmpty),
        None => panic_with_error!(env, Error::NoSuchPot),
    }
}

fn save<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, value: &V) {
    let storage = env.storage().persistent();
    storage.set(key, value);
    let keep = env.storage().max_ttl();
    storage.extend_ttl(key, keep / 2, keep);
}

fn xlm_client(env: &Env) -> TokenClient<'_> {
    let xlm: Address = env.storage().instance().get(&Key::Xlm).unwrap();
    TokenClient::new(env, &xlm)
}
