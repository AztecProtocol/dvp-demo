use stablecoin::Stablecoin;
use crate::stablecoin::utils::{self, mint_amount};

#[test]
unconstrained fn a_registrant_can_receive_and_send() {
    let (env, parties) = utils::setup();

    utils::register(env, parties, parties.alice);
    utils::register(env, parties, parties.bob);
    assert(!utils::is_frozen(env, parties, parties.alice));

    utils::mint(env, parties, parties.alice, mint_amount);
    utils::transfer(env, parties, parties.alice, parties.bob, 1);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - 1);
    assert_eq(utils::balance(env, parties, parties.bob), 1);
}

#[test]
unconstrained fn the_registration_id_is_the_same_before_and_after_registering() {
    let (env, parties) = utils::setup();

    let before = utils::registration_id(env, parties, parties.alice);
    utils::register(env, parties, parties.alice);

    assert_eq(utils::registration_id(env, parties, parties.alice), before);
    assert(before != utils::registration_id(env, parties, parties.bob));
    assert(before != 0);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_register() {
    let (env, parties) = utils::setup();

    let registration_id = utils::registration_id(env, parties, parties.alice);
    env.call_private(
        parties.alice,
        Stablecoin::at(parties.token).register(parties.alice, registration_id),
    );
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn registering_twice_fails() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);

    let registration_id = utils::registration_id(env, parties, parties.alice);
    env.call_private(
        parties.regulator,
        Stablecoin::at(parties.token).register(parties.alice, registration_id),
    );
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn requesting_registration_twice_fails() {
    let (env, parties) = utils::setup();
    env.call_private(parties.alice, Stablecoin::at(parties.token).request_registration());

    env.call_private(parties.alice, Stablecoin::at(parties.token).request_registration());
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn registering_an_account_that_has_not_requested_it_fails() {
    let (env, parties) = utils::setup();

    let registration_id = utils::registration_id(env, parties, parties.alice);
    env.call_private(
        parties.regulator,
        Stablecoin::at(parties.token).register(parties.alice, registration_id),
    );
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn registering_under_an_id_the_account_did_not_request_fails() {
    let (env, parties) = utils::setup();
    env.call_private(parties.alice, Stablecoin::at(parties.token).request_registration());

    env.call_private(
        parties.regulator,
        Stablecoin::at(parties.token).register(parties.alice, 1234),
    );
}
