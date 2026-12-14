use stablecoin::Stablecoin;
use crate::stablecoin::utils::{self, mint_amount};

#[test]
unconstrained fn the_regulator_can_force_a_transfer() {
    let (env, parties) = utils::setup_registered();

    utils::force_transfer(env, parties, parties.alice, parties.bob, 4_000);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - 4_000);
    assert_eq(utils::balance(env, parties, parties.bob), 4_000);
}

#[test]
unconstrained fn the_regulator_can_force_a_transfer_from_a_frozen_registrant() {
    let (env, parties) = utils::setup_registered();
    utils::freeze(env, parties, parties.alice);

    utils::force_transfer(env, parties, parties.alice, parties.bob, mint_amount);

    assert_eq(utils::balance(env, parties, parties.alice), 0);
    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
    assert(utils::is_frozen(env, parties, parties.alice));
}

#[test]
unconstrained fn a_registrant_can_spend_what_a_force_transfer_left_and_what_it_gave() {
    let (env, parties) = utils::setup_registered();
    utils::force_transfer(env, parties, parties.alice, parties.bob, 4_000);

    utils::transfer(env, parties, parties.alice, parties.bob, mint_amount - 4_000);
    utils::transfer(env, parties, parties.bob, parties.alice, mint_amount);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    assert_eq(utils::balance(env, parties, parties.bob), 0);
}

#[test]
unconstrained fn the_regulator_can_force_a_transfer_of_what_a_registrant_has_left() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 3_000);

    utils::force_transfer(env, parties, parties.alice, parties.bob, mint_amount - 3_000);

    assert_eq(utils::balance(env, parties, parties.alice), 0);
    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
}

#[test]
unconstrained fn a_force_transfer_spends_several_notes() {
    let (env, parties) = utils::setup_with_more_notes_than_one_call_spends();

    utils::force_transfer(env, parties, parties.alice, parties.bob, 4_500);

    assert_eq(utils::balance(env, parties, parties.alice), 500);
    assert_eq(utils::balance(env, parties, parties.bob), 4_500);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_force_a_transfer() {
    let (env, parties) = utils::setup_registered();

    env.call_private(
        parties.bob,
        Stablecoin::at(parties.token).force_transfer(parties.alice, parties.bob, 1_000),
    );
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn a_force_transfer_fails_to_an_account_that_is_not_registered() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::mint(env, parties, parties.alice, mint_amount);
    utils::remember_own_registration_id(env, parties, parties.bob);

    utils::force_transfer(env, parties, parties.alice, parties.bob, 1_000);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_force_transfer_fails_above_the_balance() {
    let (env, parties) = utils::setup_registered();

    utils::force_transfer(env, parties, parties.alice, parties.bob, mint_amount + 1);
}

#[test]
unconstrained fn the_regulator_needs_no_saved_registration_id() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::register_without_telling_senders(env, parties, parties.bob);
    utils::mint(env, parties, parties.alice, mint_amount);

    utils::force_transfer(env, parties, parties.alice, parties.bob, 1_000);

    assert_eq(utils::balance(env, parties, parties.bob), 1_000);
}

#[test(should_fail_with = "This wallet does not know the registration id of the recipient")]
unconstrained fn a_registrant_cannot_use_the_registration_ids_the_regulator_holds() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::register_without_telling_senders(env, parties, parties.bob);
    utils::mint(env, parties, parties.alice, mint_amount);

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
}
