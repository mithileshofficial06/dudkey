#![no_std]
//! # Dudkey desk
//!
//! An example of a contract that relies on a pot: a small exchange. It sells a token
//! only while the token's issuer has money on the promise that no more will be made.
//!
//! The seller leaves units at the desk, a buyer pays for them, and then everything
//! waits. If the promise holds until the wait is over, the units go to the buyer and
//! the money to the seller. If somebody breaks it before that, the sale is off, and both
//! get back what they brought.
//!
//! Three rules protect a buyer from somebody who still has a key to the token:
//!
//! - **The wait.** A thief could sell new units first and show the key later. But new
//!   units are public, and the pot pays whoever adds up the holders and finds too many.
//! - **The limit.** All the money that waits for a token is never more than what is in
//!   its pot. So whoever shows a key gets at least as much as by selling here, and at once.
//! - **The units.** A key can also take units back or freeze them. If that happens to
//!   those of a sale, the sale is off as well.
//!
//! This is an example. It has not been audited, and somebody who buys from themselves can
//! use up the limit for as long as the wait takes.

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
    /// There must be something to sell, for some money.
    BadAmount = 201,
    NoSuchPot = 202,
    /// Anybody can open a pot. Only the issuer can promise something about its token.
    NotFromTheIssuer = 203,
    /// Somebody proved the promise false, or the money went back already.
    PotIsEmpty = 204,
    /// The money could go back before the sale is over.
    PotEndsTooSoon = 205,
    /// More money would wait for this token than there is in its pot.
    PotIsTooSmall = 206,
    /// The promise allows for more units than the buyer knows of.
    PromiseIsTooWeak = 207,
    /// The issuer would have to approve this buyer first, and it is locked.
    BuyerCannotHoldIt = 208,
    /// It was never here, or it is over.
    NoSuchSale = 209,
    /// Somebody has paid already.
    Sold = 210,
    /// Nobody has paid yet, or the wait is not over.
    TooEarly = 211,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Sale {
    pub seller: Address,
    pub token: Address,
    /// The number of the pot that this sale relies on.
    pub pot: u32,
    /// Units at the desk. Zero once they have left.
    pub units: i128,
    /// In units of 0.0000001 XLM.
    pub price: i128,
    pub buyer: Option<Address>,
    /// Money at the desk. Zero before somebody has paid, and after it has left.
    pub money: i128,
    /// Unix time. If nobody has broken the promise by then, the sale counts.
    pub until: u64,
    /// Whether the promise held. Nothing until somebody asks after the wait.
    pub held: Option<bool>,
}

const LEDGERS_IN_A_DAY: u32 = 17_280;

#[contracttype]
enum Key {
    /// Where the pots are.
    Pots,
    Xlm,
    /// How many seconds the money waits.
    Wait,
    /// How many sales there have been.
    Count,
    Sale(u32),
    /// The money that waits for a token, for each pot that its sales rely on.
    Waiting(Address, u32),
}

#[contractevent]
pub struct Offered {
    #[topic]
    pub token: Address,
    #[topic]
    pub number: u32,
    pub seller: Address,
    pub units: i128,
    pub price: i128,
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
    /// Whether the promise held. If not, everything went back.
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
pub struct DudkeyDesk;

#[contractimpl]
impl DudkeyDesk {
    /// `wait` is in seconds. It has to be long enough for people to look at the token.
    pub fn __constructor(env: Env, pots: Address, xlm: Address, wait: u64) {
        let storage = env.storage().instance();
        storage.set(&Key::Pots, &pots);
        storage.set(&Key::Xlm, &xlm);
        storage.set(&Key::Wait, &wait);
        // Whoever puts the desk here pays for its code, and not the first who uses it.
        stay(&env);
    }

    /// Leaves `units` of `token` at the desk for whoever pays `price`. Returns the number
    /// of the sale. `pot` is the number of the pot that the buyer can rely on.
    pub fn offer(
        env: Env,
        seller: Address,
        token: Address,
        pot: u32,
        units: i128,
        price: i128,
    ) -> u32 {
        seller.require_auth();
        if units <= 0 || price <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        // Only a classic token can have a pot, so its contract can be trusted from here on.
        good_pot(&env, &token, pot, price);

        let number = env.storage().instance().get(&Key::Count).unwrap_or(0u32);
        env.storage().instance().set(&Key::Count, &(number + 1));
        let desk = env.current_contract_address();
        TokenClient::new(&env, &token).transfer(&seller, &desk, &units);
        Offered {
            token: token.clone(),
            number,
            seller: seller.clone(),
            units,
            price,
        }
        .publish(&env);
        let sale = Sale {
            seller,
            token,
            pot,
            units,
            price,
            buyer: None,
            money: 0,
            until: 0,
            held: None,
        };
        save(&env, number, &sale);
        number
    }

    /// Pays for the units. The money waits here, and so do they. `most` is how many units
    /// there are, as far as the buyer knows. A promise that allows for more is refused.
    ///
    /// A buyer who has never held the token gets a trustline for it on the way.
    pub fn buy(env: Env, number: u32, buyer: Address, most: i128) {
        buyer.require_auth();
        let mut sale = load(&env, number);
        if sale.buyer.is_some() {
            panic_with_error!(&env, Error::Sold);
        }
        let waiting = Key::Waiting(sale.token.clone(), sale.pot);
        let stored = env.storage().persistent().get(&waiting);
        let at_stake = stored.unwrap_or(0i128) + sale.price;
        if good_pot(&env, &sale.token, sale.pot, at_stake).most > most {
            panic_with_error!(&env, Error::PromiseIsTooWeak);
        }
        let token = StellarAssetClient::new(&env, &sale.token);
        token.trust(&buyer);
        if !token.authorized(&buyer) {
            panic_with_error!(&env, Error::BuyerCannotHoldIt);
        }

        xlm(&env).transfer(&buyer, env.current_contract_address(), &sale.price);
        keep(&env, &waiting, &at_stake);
        sale.money = sale.price;
        sale.until = env.ledger().timestamp() + wait(&env);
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

    /// Gives everybody what is theirs, once the wait is over or somebody has broken the
    /// promise. Anyone may ask. Returns whether the promise held.
    pub fn settle(env: Env, number: u32) -> bool {
        let mut sale = load(&env, number);
        let Some(buyer) = sale.buyer.clone() else {
            panic_with_error!(&env, Error::TooEarly);
        };
        let held = sale.held.unwrap_or_else(|| {
            let Some(held) = outcome(&env, &sale, &buyer) else {
                panic_with_error!(&env, Error::TooEarly);
            };
            // This money does not depend on the pot any more.
            let waiting = Key::Waiting(sale.token.clone(), sale.pot);
            let at_stake: i128 = env.storage().persistent().get(&waiting).unwrap();
            keep(&env, &waiting, &(at_stake - sale.price));
            Settled {
                token: sale.token.clone(),
                number,
                held,
            }
            .publish(&env);
            held
        });
        sale.held = Some(held);

        let (gets_units, gets_money) = match held {
            true => (&buyer, &sale.seller),
            false => (&sale.seller, &buyer),
        };
        // Somebody who cannot receive their part, say because they closed their account,
        // must not hold up the other one. It stays here then, and anyone can ask again.
        let desk = env.current_contract_address();
        let token = TokenClient::new(&env, &sale.token);
        let sent = |token: &TokenClient, to: &Address, amount: i128| {
            amount > 0 && token.try_transfer(&desk, to, &amount).is_ok()
        };
        if sent(&token, gets_units, sale.units) {
            sale.units = 0;
        }
        if sent(&xlm(&env), gets_money, sale.money) {
            sale.money = 0;
        }
        save(&env, number, &sale);
        held
    }

    /// The seller takes the units back, as long as nobody has paid for them.
    pub fn withdraw(env: Env, number: u32) {
        let mut sale = load(&env, number);
        sale.seller.require_auth();
        if sale.buyer.is_some() {
            panic_with_error!(&env, Error::Sold);
        }
        let desk = env.current_contract_address();
        TokenClient::new(&env, &sale.token).transfer(&desk, &sale.seller, &sale.units);
        sale.units = 0;
        save(&env, number, &sale);
        Withdrawn {
            token: sale.token,
            number,
        }
        .publish(&env);
    }

    pub fn sale(env: Env, number: u32) -> Option<Sale> {
        env.storage().persistent().get(&Key::Sale(number))
    }
}

/// The promise behind a token, if it is good enough for sales of this much money. This is
/// all that a contract has to do to rely on a pot.
fn good_pot(env: &Env, token: &Address, number: u32, money: i128) -> Pot {
    let Some(pot) = pots(env).pot(token, &number) else {
        panic_with_error!(env, Error::NoSuchPot);
    };
    if pot.funder != pot.issuer {
        panic_with_error!(env, Error::NotFromTheIssuer);
    }
    if pot.state != State::Open {
        panic_with_error!(env, Error::PotIsEmpty);
    }
    if pot.ends < env.ledger().timestamp() + wait(env) {
        panic_with_error!(env, Error::PotEndsTooSoon);
    }
    if pot.xlm < money {
        panic_with_error!(env, Error::PotIsTooSmall);
    }
    pot
}

/// Whether the promise held while the money waited. Nothing, as long as it still waits.
fn outcome(env: &Env, sale: &Sale, buyer: &Address) -> Option<bool> {
    // The pot remembers when it was broken, so it does not matter how late somebody asks.
    match pots(env).pot(&sale.token, &sale.pot)?.state {
        State::Broken(broken) if broken.at < sale.until => return Some(false),
        _ if env.ledger().timestamp() < sale.until => return None,
        _ => {}
    }
    // Only somebody with a key can take units back, or freeze whoever has them.
    let desk = env.current_contract_address();
    let token = StellarAssetClient::new(env, &sale.token);
    let frozen = |who: &Address| token.try_authorized(who) == Ok(Ok(false));
    Some(token.balance(&desk) >= sale.units && !frozen(&desk) && !frozen(buyer))
}

fn load(env: &Env, number: u32) -> Sale {
    let sale = env.storage().persistent().get(&Key::Sale(number));
    sale.unwrap_or_else(|| panic_with_error!(env, Error::NoSuchSale))
}

/// A sale that is over leaves nothing behind.
fn save(env: &Env, number: u32, sale: &Sale) {
    let key = Key::Sale(number);
    if sale.units == 0 && sale.money == 0 {
        env.storage().persistent().remove(&key);
    } else {
        keep(env, &key, sale);
    }
}

fn keep<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, value: &V) {
    let longest = env.storage().max_ttl();
    let storage = env.storage().persistent();
    storage.set(key, value);
    storage.extend_ttl(key, longest / 2, longest);
    stay(env);
}

/// The desk itself stays on the ledger for as long as the network allows. Whoever uses it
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

fn wait(env: &Env) -> u64 {
    env.storage().instance().get(&Key::Wait).unwrap()
}
