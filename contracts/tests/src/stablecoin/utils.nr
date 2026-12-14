use stablecoin::Stablecoin;
use aztec::{
    protocol::address::AztecAddress,
    test::helpers::test_environment::TestEnvironment,
};

pub use crate::common::{mint_amount, Parties};
use crate::common::{create_accounts, more_notes_than_one_call_spends};

pub unconstrained fn setup() -> (TestEnvironment, Parties) {
    let mut env = TestEnvironment::new();
    let mut parties = create_accounts(&mut env);

    parties.token = env.deploy("@stablecoin/Stablecoin").with_public_initializer(
        parties.minter,
        Stablecoin::interface().constructor_with_minter(
            "Stablecoin000000000000000000000",
            "STBL000000000000000000000000000",
            2,
            parties.minter,
            parties.regulator,
        ),
    );

    env.call_private(parties.regulator, Stablecoin::at(parties.token).publish_regulator_keys());

    (env, parties)
}

pub unconstrained fn setup_registered() -> (TestEnvironment, Parties) {
    let (env, parties) = setup();
    register(env, parties, parties.alice);
    register(env, parties, parties.bob);
    mint(env, parties, parties.alice, mint_amount);
    (env, parties)
}

pub unconstrained fn setup_with_more_notes_than_one_call_spends() -> (TestEnvironment, Parties) {
    let (env, parties) = setup();
    register(env, parties, parties.alice);
    register(env, parties, parties.bob);
    for _ in 0..more_notes_than_one_call_spends {
        mint(env, parties, parties.alice, 1_000);
    }
    (env, parties)
}

pub unconstrained fn register(env: TestEnvironment, parties: Parties, registrant: AztecAddress) {
    register_without_telling_senders(env, parties, registrant);
    remember_own_registration_id(env, parties, registrant);
}

pub unconstrained fn register_without_telling_senders(
    env: TestEnvironment,
    parties: Parties,
    registrant: AztecAddress,
) {
    env.call_private(registrant, Stablecoin::at(parties.token).request_registration());
    let id = registration_id(env, parties, registrant);
    env.call_private(parties.regulator, Stablecoin::at(parties.token).register(registrant, id));
}

pub unconstrained fn registration_id(env: TestEnvironment, parties: Parties, registrant: AztecAddress) -> Field {
    env.execute_utility(Stablecoin::at(parties.token).get_registration_id(registrant))
}

pub unconstrained fn remember_registration_id(
    env: TestEnvironment,
    parties: Parties,
    account: AztecAddress,
    registration_id: Field,
) {
    env.execute_utility(Stablecoin::at(parties.token).remember_registration_id(account, registration_id));
}

pub unconstrained fn remember_own_registration_id(env: TestEnvironment, parties: Parties, account: AztecAddress) {
    remember_registration_id(env, parties, account, registration_id(env, parties, account));
}

pub unconstrained fn mint(env: TestEnvironment, parties: Parties, to: AztecAddress, amount: u128) {
    env.call_private(
        parties.minter,
        Stablecoin::at(parties.token).mint_to_private(to, amount),
    );
}

pub unconstrained fn transfer(
    env: TestEnvironment,
    parties: Parties,
    from: AztecAddress,
    to: AztecAddress,
    amount: u128,
) {
    env.call_private(
        from,
        Stablecoin::at(parties.token).transfer_private_to_private(from, to, amount, 0),
    );
}

pub unconstrained fn burn(env: TestEnvironment, parties: Parties, from: AztecAddress, amount: u128) {
    env.call_private(from, Stablecoin::at(parties.token).burn_private(from, amount, 0));
}

pub unconstrained fn set_aside(
    env: TestEnvironment,
    parties: Parties,
    maker: AztecAddress,
    taker: AztecAddress,
    amount: u128,
    lock: Field,
) {
    env.call_private(maker, Stablecoin::at(parties.token).set_aside(taker, amount, lock));
}

pub unconstrained fn make_repayment(
    env: TestEnvironment,
    parties: Parties,
    depositor: AztecAddress,
    amount: u128,
    lock: Field,
) {
    env.call_private(depositor, Stablecoin::at(parties.token).make_repayment(amount, lock));
}

pub unconstrained fn force_release_repayment(
    env: TestEnvironment,
    parties: Parties,
    to: AztecAddress,
    amount: u128,
    lock: Field,
) {
    env.call_private(
        parties.regulator,
        Stablecoin::at(parties.token).force_release_repayment(to, amount, lock),
    );
}

pub unconstrained fn is_deposited(env: TestEnvironment, parties: Parties, lock: Field, amount: u128) -> bool {
    env.execute_utility(Stablecoin::at(parties.token).is_deposited(lock, amount))
}

pub unconstrained fn cancel(
    env: TestEnvironment,
    parties: Parties,
    maker: AztecAddress,
    taker: AztecAddress,
    amount: u128,
    lock: Field,
) {
    env.call_private(maker, Stablecoin::at(parties.token).cancel(taker, amount, lock));
}

pub unconstrained fn force_transfer(
    env: TestEnvironment,
    parties: Parties,
    from: AztecAddress,
    to: AztecAddress,
    amount: u128,
) {
    env.call_private(
        parties.regulator,
        Stablecoin::at(parties.token).force_transfer(from, to, amount),
    );
}

pub unconstrained fn freeze(env: TestEnvironment, parties: Parties, registrant: AztecAddress) {
    env.call_private(parties.regulator, Stablecoin::at(parties.token).freeze(registrant));
}

pub unconstrained fn unfreeze(env: TestEnvironment, parties: Parties, registrant: AztecAddress) {
    env.call_private(parties.regulator, Stablecoin::at(parties.token).unfreeze(registrant));
}

pub unconstrained fn is_frozen(env: TestEnvironment, parties: Parties, registrant: AztecAddress) -> bool {
    env.execute_utility(Stablecoin::at(parties.token).is_frozen(registrant))
}

pub unconstrained fn balance(env: TestEnvironment, parties: Parties, owner: AztecAddress) -> u128 {
    env.execute_utility(Stablecoin::at(parties.token).balance_of_private(owner))
}

pub unconstrained fn pending(
    env: TestEnvironment,
    parties: Parties,
    maker: AztecAddress,
    taker: AztecAddress,
) -> u128 {
    env.execute_utility(Stablecoin::at(parties.token).pending_amount(maker, taker))
}

