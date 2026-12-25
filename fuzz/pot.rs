//! Looks for a history in which the pot breaks its own rules. The moves and the rules are
//! those of the random histories in its tests. Here a fuzzer chooses the moves, and keeps
//! the ones that lead to code it has not seen yet.
#![no_main]

use dudkey_pot::*;
use soroban_sdk::{
    token::{StellarAssetClient, TokenClient},
    Address, Env, Vec,
};

#[allow(dead_code, unused_imports)]
#[path = "../contracts/pot/src/test.rs"]
mod test;

libfuzzer_sys::fuzz_target!(|bytes: &[u8]| {
    test::play(bytes);
});
