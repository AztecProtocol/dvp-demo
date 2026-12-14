use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};

pub global mint_amount: u128 = 10_000;
pub global more_notes_than_one_call_spends: u32 = 5;

pub struct Parties {
    pub token: AztecAddress,
    pub minter: AztecAddress,
    pub regulator: AztecAddress,
    pub alice: AztecAddress,
    pub bob: AztecAddress,
}

pub unconstrained fn create_accounts(env: &mut TestEnvironment) -> Parties {
    let regulator = env.create_light_account();
    let minter = env.create_light_account();
    let alice = env.create_light_account();
    let bob = env.create_light_account();
    Parties { token: AztecAddress::zero(), minter, regulator, alice, bob }
}
