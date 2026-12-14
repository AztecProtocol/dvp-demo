use stablecoin::Stablecoin;
use crate::stablecoin::utils::{self, mint_amount};

#[test]
unconstrained fn transfer_moves_the_amount() {
    let (env, parties) = utils::setup_registered();

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - 1_000);
    assert_eq(utils::balance(env, parties, parties.bob), 1_000);
}

#[test]
unconstrained fn a_registrant_can_transfer_again_and_again() {
    let (env, parties) = utils::setup_registered();

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
    utils::transfer(env, parties, parties.alice, parties.bob, 2_000);
    utils::transfer(env, parties, parties.bob, parties.alice, 500);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - 2_500);
    assert_eq(utils::balance(env, parties, parties.bob), 2_500);
}

#[test]
unconstrained fn transfer_of_the_whole_balance_leaves_no_change() {
    let (env, parties) = utils::setup_registered();

    utils::transfer(env, parties, parties.alice, parties.bob, mint_amount);

    assert_eq(utils::balance(env, parties, parties.alice), 0);
    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
}

#[test]
unconstrained fn transfer_spends_many_notes_recursively() {
    let (env, parties) = utils::setup_with_more_notes_than_one_call_spends();

    utils::transfer(env, parties, parties.alice, parties.bob, 4_500);

    assert_eq(utils::balance(env, parties, parties.alice), 500);
    assert_eq(utils::balance(env, parties, parties.bob), 4_500);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn transfer_fails_above_the_balance() {
    let (env, parties) = utils::setup_registered();

    utils::transfer(env, parties, parties.alice, parties.bob, mint_amount + 1);
}

#[test(should_fail_with = "This wallet does not know the registration id of the recipient")]
unconstrained fn transfer_fails_to_an_account_whose_registration_id_the_wallet_does_not_know() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::mint(env, parties, parties.alice, mint_amount);

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn transfer_fails_to_an_account_that_is_not_registered() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::mint(env, parties, parties.alice, mint_amount);
    utils::remember_own_registration_id(env, parties, parties.bob);

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn transfer_fails_with_a_registration_id_of_another_registrant() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::register(env, parties, parties.bob);
    utils::mint(env, parties, parties.alice, mint_amount);

    let alice_registration_id = utils::registration_id(env, parties, parties.alice);
    utils::remember_registration_id(env, parties, parties.bob, alice_registration_id);

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn transfer_fails_from_an_account_that_is_not_registered() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.bob);

    utils::transfer(env, parties, parties.alice, parties.bob, 0);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn mint_fails_to_an_account_that_is_not_registered() {
    let (env, parties) = utils::setup();
    utils::remember_own_registration_id(env, parties, parties.alice);

    utils::mint(env, parties, parties.alice, mint_amount);
}

#[test(should_fail_with = "caller is not minter")]
unconstrained fn mint_fails_from_anyone_but_the_minter() {
    let (env, parties) = utils::setup();

    env.call_private(
        parties.alice,
        Stablecoin::at(parties.token).mint_to_private(parties.alice, 1),
    );
}

#[test]
unconstrained fn burn_lowers_the_balance() {
    let (env, parties) = utils::setup_registered();

    utils::burn(env, parties, parties.alice, 4_000);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - 4_000);
}
