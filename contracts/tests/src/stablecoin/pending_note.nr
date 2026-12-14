use crate::events::{private_events_received_by, was_received};
use crate::stablecoin::utils::{self, mint_amount, Parties};
use aztec::{
    protocol::address::AztecAddress,
    test::helpers::test_environment::{CallPrivateOptions, TestEnvironment},
};
use stablecoin::{pending_note::compute_lock, Stablecoin::{self, Transfer}};

global set_aside_amount: u128 = 3_000;
global terms_hash: Field = 0x7e;

unconstrained fn lock(parties: Parties) -> Field {
    compute_lock(parties.minter, terms_hash)
}

unconstrained fn setup_set_aside() -> (TestEnvironment, Parties) {
    let (env, parties) = utils::setup_registered();
    utils::set_aside(env, parties, parties.alice, parties.bob, set_aside_amount, lock(parties));
    (env, parties)
}

unconstrained fn release(
    env: TestEnvironment,
    parties: Parties,
    caller: AztecAddress,
    amount: u128,
    presented_terms_hash: Field,
) {
    env.call_private_opts(
        caller,
        CallPrivateOptions::new().with_additional_scopes([parties.bob]),
        Stablecoin::at(parties.token).release(parties.alice, parties.bob, amount, presented_terms_hash),
    );
}

#[test]
unconstrained fn set_aside_moves_the_amount_out_of_the_makers_balance() {
    let (env, parties) = setup_set_aside();

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - set_aside_amount);
    assert_eq(utils::pending(env, parties, parties.alice, parties.bob), set_aside_amount);
    assert_eq(utils::balance(env, parties, parties.bob), 0);
}

#[test]
unconstrained fn release_credits_the_taker() {
    let (env, parties) = setup_set_aside();

    release(env, parties, parties.minter, set_aside_amount, terms_hash);

    assert_eq(utils::balance(env, parties, parties.bob), set_aside_amount);
    assert_eq(utils::pending(env, parties, parties.alice, parties.bob), 0);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn release_fails_for_another_caller() {
    let (env, parties) = setup_set_aside();

    release(env, parties, parties.bob, set_aside_amount, terms_hash);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn release_fails_under_another_terms_hash() {
    let (env, parties) = setup_set_aside();

    release(env, parties, parties.minter, set_aside_amount, terms_hash + 1);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn release_fails_for_another_amount() {
    let (env, parties) = setup_set_aside();

    release(env, parties, parties.minter, set_aside_amount - 1, terms_hash);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn release_fails_a_second_time() {
    let (env, parties) = setup_set_aside();
    release(env, parties, parties.minter, set_aside_amount, terms_hash);

    release(env, parties, parties.minter, set_aside_amount, terms_hash);
}

#[test]
unconstrained fn cancel_returns_the_amount_to_the_maker() {
    let (env, parties) = setup_set_aside();

    utils::cancel(env, parties, parties.alice, parties.bob, set_aside_amount, lock(parties));

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    assert_eq(utils::pending(env, parties, parties.alice, parties.bob), 0);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn cancel_by_the_taker_fails() {
    let (env, parties) = setup_set_aside();

    utils::cancel(env, parties, parties.bob, parties.bob, set_aside_amount, lock(parties));
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn release_after_cancel_fails() {
    let (env, parties) = setup_set_aside();
    utils::cancel(env, parties, parties.alice, parties.bob, set_aside_amount, lock(parties));

    release(env, parties, parties.minter, set_aside_amount, terms_hash);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_maker_cannot_set_aside() {
    let (env, parties) = utils::setup_registered();
    utils::freeze(env, parties, parties.alice);

    utils::set_aside(env, parties, parties.alice, parties.bob, set_aside_amount, lock(parties));
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_maker_cannot_cancel() {
    let (env, parties) = setup_set_aside();
    utils::freeze(env, parties, parties.alice);

    utils::cancel(env, parties, parties.alice, parties.bob, set_aside_amount, lock(parties));
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn set_aside_fails_for_a_taker_who_is_not_registered() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::mint(env, parties, parties.alice, mint_amount);
    utils::remember_own_registration_id(env, parties, parties.bob);

    utils::set_aside(env, parties, parties.alice, parties.bob, set_aside_amount, lock(parties));
}

#[test(should_fail_with = "This wallet does not know the registration id of the recipient")]
unconstrained fn set_aside_fails_for_a_taker_whose_registration_id_the_wallet_does_not_know() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::mint(env, parties, parties.alice, mint_amount);
    utils::register_without_telling_senders(env, parties, parties.bob);

    utils::set_aside(env, parties, parties.alice, parties.bob, set_aside_amount, lock(parties));
}

#[test]
unconstrained fn the_regulator_can_cancel_a_frozen_makers_pending_note() {
    let (env, parties) = setup_set_aside();
    utils::freeze(env, parties, parties.alice);

    env.call_private(
        parties.regulator,
        Stablecoin::at(parties.token).force_cancel(parties.alice, parties.bob, set_aside_amount, lock(parties)),
    );

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    utils::force_transfer(env, parties, parties.alice, parties.bob, mint_amount);
    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_force_a_cancel() {
    let (env, parties) = setup_set_aside();

    env.call_private(
        parties.alice,
        Stablecoin::at(parties.token).force_cancel(parties.alice, parties.bob, set_aside_amount, lock(parties)),
    );
}

#[test]
unconstrained fn the_regulator_is_told_of_a_release() {
    let (env, parties) = setup_set_aside();

    release(env, parties, parties.minter, set_aside_amount, terms_hash);

    let events = private_events_received_by::<Transfer>(parties.token, parties.regulator);
    assert(was_received(
        events,
        Transfer { from: parties.alice, to: parties.bob, amount: set_aside_amount },
    ));
}

#[test]
unconstrained fn the_lock_the_contract_gives_is_the_lock_release_computes() {
    let (env, parties) = utils::setup();

    let given = env.execute_utility(Stablecoin::at(parties.token).lock_for(parties.minter, terms_hash));

    assert_eq(given, lock(parties));
}
