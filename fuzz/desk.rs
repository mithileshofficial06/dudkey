//! The same for the desk. See pot.rs.
#![no_main]

use dudkey_desk::*;
use soroban_sdk::{
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

#[allow(dead_code, unused_imports)]
#[path = "../contracts/desk/src/test.rs"]
mod test;

libfuzzer_sys::fuzz_target!(|bytes: &[u8]| {
    test::play(bytes);
});
