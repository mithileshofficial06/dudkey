#![no_std]
//! # Dudkey warranty
//!
//! Sells units of a locked token with a warranty. The buyer gets the units at once, and a
//! part of the price stays here for a while. If somebody proves in that time that more of
//! the token can be made, this part goes back to the buyer. If nobody does, it goes to the
//! seller.
//!
//! The proof is made at the pot of the token, once and by anybody. All that this contract
//! does is ask the pot how the promise is doing. So one proof is enough for every buyer, and
//! nobody has to decide who is right.
//!
//! Both sides should know what they take on:
//!
//! - **The buyer** says how many units there are, and a pot that allows for more is refused.
//!   The warranty covers a broken promise that somebody proves in time. It does not cover
//!   what the token is worth.
//! - **The seller** answers for the lock. Somebody who still has a key could buy first and
//!   break the pot afterwards. That can cost the seller what stays here, and nothing else.
//!
//! The contract has no owner and cannot be upgraded. It has not been audited.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

/// All that this contract needs to know about pots is the code of the pot contract.
pub mod pot {
    soroban_sdk::contractimport!(file = "../../artifacts/dudkey_pot.wasm");
}
use pot::{Pot, State};

#[cfg(test)]
mod test;

/// Tokens number their errors from 1, and pots from 101.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// There must be something to sell, and some of its price has to stay here for some time.
    BadTerms = 201,
    NoSuchPot = 202,
    /// Somebody proved the promise false, or the money went back already.
    PotIsClosed = 203,
    /// The money could go back before the warranty is over.
    PotEndsTooSoon = 204,
    /// The promise allows for more units than the buyer knows of.
    PromiseIsTooWeak = 205,
    /// The issuer would have to approve this buyer first, and it is locked.
    BuyerCannotHoldIt = 206,
    /// It was never here, or it is over.
    NoSuchSale = 207,
    /// Somebody has paid already.
    AlreadySold = 208,
    /// Nobody has paid yet, or the warranty is not over.
    TooEarly = 209,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    /// What is for sale, in the smallest units of the token.
    pub units: i128,
    /// For all of it, in units of 0.0000001 XLM.
    pub price: i128,
    /// The part of the price that stays here at first.
    pub kept: i128,
    /// For how many seconds it stays.
    pub time: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Sale {
    pub seller: Address,
    pub token: Address,
    /// The number of the pot that the warranty relies on.
    pub pot: u32,
    pub terms: Terms,
    /// Nobody, as long as it is for sale.
    pub buyer: Option<Address>,
    /// Unix time. A proof before then pays the buyer. Zero, as long as there is none.
    pub until: u64,
}

const LEDGERS_IN_A_DAY: u32 = 17_280;

#[contracttype]
enum Key {
    /// Where the pots are.
    Pots,
    Xlm,
    /// How many sales there have been.
    Count,
    Sale(u32),
}

#[contractevent]
pub struct Offered {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
    pub seller: Address,
    pub pot: u32,
    pub units: i128,
    pub price: i128,
    pub kept: i128,
    pub time: u64,
}

#[contractevent]
pub struct Bought {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
    pub buyer: Address,
    pub until: u64,
}

#[contractevent]
pub struct Settled {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
    /// Whether the promise held. If not, the buyer got the money.
    pub held: bool,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
}

#[contract]
pub struct DudkeyWarranty;

#[contractimpl]
impl DudkeyWarranty {
    pub fn __constructor(env: Env, pots: Address, xlm: Address) {
        let storage = env.storage().instance();
        storage.set(&Key::Pots, &pots);
        storage.set(&Key::Xlm, &xlm);
        // Whoever puts the contract here pays for its code, and not the first who uses it.
        stay(&env);
    }

    /// Leaves units of `token` here for whoever pays the price. Returns the number of the
    /// sale. `pot` is the number of the pot that the warranty relies on. It does not matter
    /// whose money is in it.
    pub fn offer(env: Env, seller: Address, token: Address, pot: u32, terms: Terms) -> u32 {
        seller.require_auth();
        let all_there = terms.units > 0 && terms.kept > 0 && terms.time > 0;
        if !all_there || terms.kept > terms.price {
            panic_with_error!(&env, Error::BadTerms);
        }
        // Only a classic token can have a pot, so its contract can be trusted from here on.
        good_pot(&env, &token, pot, end_of(&env, &terms));

        let number = env.storage().instance().get(&Key::Count).unwrap_or(0u32);
        env.storage().instance().set(&Key::Count, &(number + 1));
        let here = env.current_contract_address();
        TokenClient::new(&env, &token).transfer(&seller, &here, &terms.units);
        Offered {
            token: token.clone(),
            number,
            seller: seller.clone(),
            pot,
            units: terms.units,
            price: terms.price,
            kept: terms.kept,
            time: terms.time,
        }
        .publish(&env);
        let sale = Sale {
            seller,
            token,
            pot,
            terms,
            buyer: None,
            until: 0,
        };
        save(&env, number, &sale);
        number
    }

    /// Pays the price and gets the units. `most` is how many units there are, as far as the
    /// buyer knows. A promise that allows for more is refused.
    ///
    /// A buyer who has never held the token gets a trustline for it on the way.
    pub fn buy(env: Env, number: u32, buyer: Address, most: i128) {
        buyer.require_auth();
        let mut sale = load(&env, number);
        if sale.buyer.is_some() {
            panic_with_error!(&env, Error::AlreadySold);
        }
        sale.until = end_of(&env, &sale.terms);
        if good_pot(&env, &sale.token, sale.pot, sale.until).most > most {
            panic_with_error!(&env, Error::PromiseIsTooWeak);
        }
        let token = StellarAssetClient::new(&env, &sale.token);
        token.trust(&buyer);
        if !token.authorized(&buyer) {
            panic_with_error!(&env, Error::BuyerCannotHoldIt);
        }

        let here = env.current_contract_address();
        let Terms { price, kept, .. } = sale.terms;
        xlm(&env).transfer(&buyer, &here, &kept);
        if price > kept {
            xlm(&env).transfer(&buyer, &sale.seller, &(price - kept));
        }
        token.transfer(&here, &buyer, &sale.terms.units);
        Bought {
            token: sale.token.clone(),
            number,
            buyer: buyer.clone(),
            until: sale.until,
        }
        .publish(&env);
        sale.buyer = Some(buyer);
        save(&env, number, &sale);
    }

    /// Pays out what stayed here: to the buyer if somebody broke the promise in time, and to
    /// the seller if nobody did. Anyone may ask. Returns whether the promise held.
    pub fn settle(env: Env, number: u32) -> bool {
        let sale = load(&env, number);
        let Some(buyer) = sale.buyer else {
            panic_with_error!(&env, Error::TooEarly);
        };
        let pot = pots(&env).pot(&sale.token, &sale.pot);
        let held = match pot.map(|pot| pot.state) {
            // The pot remembers when that was, so it does not matter how late somebody asks.
            Some(State::Broken(broken)) if broken.at < sale.until => false,
            _ if env.ledger().timestamp() < sale.until => panic_with_error!(&env, Error::TooEarly),
            _ => true,
        };
        env.storage().persistent().remove(&Key::Sale(number));
        let to = if held { &sale.seller } else { &buyer };
        let here = env.current_contract_address();
        xlm(&env).transfer(&here, to, &sale.terms.kept);
        Settled {
            token: sale.token,
            number,
            held,
        }
        .publish(&env);
        held
    }

    /// The seller takes the units back, as long as nobody has paid for them.
    pub fn withdraw(env: Env, number: u32) {
        let sale = load(&env, number);
        sale.seller.require_auth();
        if sale.buyer.is_some() {
            panic_with_error!(&env, Error::AlreadySold);
        }
        env.storage().persistent().remove(&Key::Sale(number));
        let here = env.current_contract_address();
        TokenClient::new(&env, &sale.token).transfer(&here, &sale.seller, &sale.terms.units);
        Withdrawn {
            token: sale.token,
            number,
        }
        .publish(&env);
    }

    /// A sale that is not over yet.
    pub fn sale(env: Env, number: u32) -> Option<Sale> {
        env.storage().persistent().get(&Key::Sale(number))
    }
}

/// The promise behind a token, if it is good until then. This is all that a contract has to
/// do to rely on a pot.
fn good_pot(env: &Env, token: &Address, number: u32, until: u64) -> Pot {
    let Some(pot) = pots(env).pot(token, &number) else {
        panic_with_error!(env, Error::NoSuchPot);
    };
    if pot.state != State::Open {
        panic_with_error!(env, Error::PotIsClosed);
    }
    // Before it ends, nobody gets the money without a proof.
    if pot.ends < until {
        panic_with_error!(env, Error::PotEndsTooSoon);
    }
    pot
}

/// When a warranty is over that starts now.
fn end_of(env: &Env, terms: &Terms) -> u64 {
    env.ledger().timestamp().saturating_add(terms.time)
}

fn load(env: &Env, number: u32) -> Sale {
    let sale = env.storage().persistent().get(&Key::Sale(number));
    sale.unwrap_or_else(|| panic_with_error!(env, Error::NoSuchSale))
}

fn save(env: &Env, number: u32, sale: &Sale) {
    let key = Key::Sale(number);
    let longest = env.storage().max_ttl();
    let storage = env.storage().persistent();
    storage.set(&key, sale);
    storage.extend_ttl(&key, longest / 2, longest);
    stay(env);
}

/// The contract itself stays on the ledger for as long as the network allows. Whoever uses it
/// pays for the days since somebody last did, and not for half a year at once.
fn stay(env: &Env) {
    let longest = env.storage().max_ttl();
    let storage = env.storage().instance();
    storage.extend_ttl(longest - LEDGERS_IN_A_DAY, longest);
}

fn pots(env: &Env) -> pot::Client<'_> {
    let pots: Address = env.storage().instance().get(&Key::Pots).unwrap();
    pot::Client::new(env, &pots)
}

fn xlm(env: &Env) -> TokenClient<'_> {
    let xlm: Address = env.storage().instance().get(&Key::Xlm).unwrap();
    TokenClient::new(env, &xlm)
}
