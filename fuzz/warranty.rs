//! The same for the warranty. See pot.rs.
#![no_main]

use dudkey_warranty::*;
use soroban_sdk::{
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

#[allow(dead_code, unused_imports)]
#[path = "../contracts/warranty/src/test.rs"]
mod test;

libfuzzer_sys::fuzz_target!(|bytes: &[u8]| {
    test::play(bytes);
});
