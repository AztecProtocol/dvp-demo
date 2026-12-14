use crate::events::{private_events_received_by, was_received};
use crate::stablecoin::utils::{self, mint_amount, Parties};
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use stablecoin::{pending_note::compute_lock, Stablecoin::{self, Deposit, DepositReleased}};

global deposit_amount: u128 = 3_000;
global terms_hash: Field = 0x7e;

unconstrained fn lock(parties: Parties) -> Field {
    compute_lock(parties.minter, terms_hash)
}

unconstrained fn setup_deposited() -> (TestEnvironment, Parties) {
    let (env, parties) = utils::setup_registered();
    utils::make_repayment(env, parties, parties.alice, deposit_amount, lock(parties));
    (env, parties)
}

unconstrained fn release_repayment(
    env: TestEnvironment,
    parties: Parties,
    caller: AztecAddress,
    amount: u128,
    presented_terms_hash: Field,
) {
    env.call_private(
        caller,
        Stablecoin::at(parties.token).release_repayment(parties.bob, amount, presented_terms_hash),
    );
}

#[test]
unconstrained fn a_deposit_leaves_the_depositors_balance() {
    let (env, parties) = setup_deposited();

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - deposit_amount);
    assert(utils::is_deposited(env, parties, lock(parties), deposit_amount));
}

#[test]
unconstrained fn the_contract_the_lock_names_can_release_a_deposit() {
    let (env, parties) = setup_deposited();

    release_repayment(env, parties, parties.minter, deposit_amount, terms_hash);

    assert_eq(utils::balance(env, parties, parties.bob), deposit_amount);
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn a_deposit_is_released_only_once() {
    let (env, parties) = setup_deposited();
    release_repayment(env, parties, parties.minter, deposit_amount, terms_hash);

    release_repayment(env, parties, parties.minter, deposit_amount, terms_hash);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn release_fails_for_another_caller() {
    let (env, parties) = setup_deposited();

    release_repayment(env, parties, parties.bob, deposit_amount, terms_hash);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn release_fails_for_a_smaller_amount() {
    let (env, parties) = setup_deposited();

    release_repayment(env, parties, parties.minter, deposit_amount - 1, terms_hash);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn release_fails_for_a_larger_amount() {
    let (env, parties) = setup_deposited();

    release_repayment(env, parties, parties.minter, deposit_amount + 1, terms_hash);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn release_fails_under_another_terms_hash() {
    let (env, parties) = setup_deposited();

    release_repayment(env, parties, parties.minter, deposit_amount, terms_hash + 1);
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn a_second_deposit_under_the_same_lock_and_amount_fails() {
    let (env, parties) = setup_deposited();

    utils::make_repayment(env, parties, parties.alice, deposit_amount, lock(parties));
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_registrant_cannot_deposit() {
    let (env, parties) = utils::setup_registered();
    utils::freeze(env, parties, parties.alice);

    utils::make_repayment(env, parties, parties.alice, deposit_amount, lock(parties));
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn release_fails_to_an_account_that_is_not_registered() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::mint(env, parties, parties.alice, mint_amount);
    utils::remember_own_registration_id(env, parties, parties.bob);
    utils::make_repayment(env, parties, parties.alice, deposit_amount, lock(parties));

    release_repayment(env, parties, parties.minter, deposit_amount, terms_hash);
}

#[test]
unconstrained fn the_regulator_is_told_of_a_deposit_and_of_its_release() {
    let (env, parties) = setup_deposited();
    release_repayment(env, parties, parties.minter, deposit_amount, terms_hash);

    let deposits = private_events_received_by::<Deposit>(parties.token, parties.regulator);
    assert(was_received(
        deposits,
        Deposit { from: parties.alice, amount: deposit_amount, lock: lock(parties) },
    ));
    let releases = private_events_received_by::<DepositReleased>(parties.token, parties.regulator);
    assert(was_received(
        releases,
        DepositReleased { to: parties.bob, amount: deposit_amount, lock: lock(parties) },
    ));
    assert_eq(private_events_received_by::<Deposit>(parties.token, parties.alice).len(), 0);
    assert_eq(private_events_received_by::<DepositReleased>(parties.token, parties.alice).len(), 0);
}

#[test]
unconstrained fn the_regulator_can_force_the_release_of_a_repayment() {
    let (env, parties) = setup_deposited();

    utils::force_release_repayment(env, parties, parties.alice, deposit_amount, lock(parties));

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
}

#[test]
unconstrained fn the_regulator_can_recover_a_repayment_under_a_wrong_lock() {
    let (env, parties) = utils::setup_registered();
    let wrong_lock = 0xbad;
    utils::make_repayment(env, parties, parties.alice, deposit_amount, wrong_lock);

    utils::force_release_repayment(env, parties, parties.alice, deposit_amount, wrong_lock);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
}

#[test]
unconstrained fn the_regulator_can_force_a_release_to_a_frozen_registrant() {
    let (env, parties) = setup_deposited();
    utils::freeze(env, parties, parties.alice);

    utils::force_release_repayment(env, parties, parties.alice, deposit_amount, lock(parties));

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    assert(utils::is_frozen(env, parties, parties.alice));
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn a_forced_release_stops_the_release_by_the_caller_the_lock_names() {
    let (env, parties) = utils::setup_registered();
    let own_lock = compute_lock(parties.alice, terms_hash);
    utils::make_repayment(env, parties, parties.alice, deposit_amount, own_lock);
    utils::freeze(env, parties, parties.alice);
    utils::force_release_repayment(env, parties, parties.alice, deposit_amount, own_lock);

    release_repayment(env, parties, parties.alice, deposit_amount, terms_hash);
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn a_forced_release_fails_after_a_release() {
    let (env, parties) = setup_deposited();
    release_repayment(env, parties, parties.minter, deposit_amount, terms_hash);

    utils::force_release_repayment(env, parties, parties.alice, deposit_amount, lock(parties));
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn a_forced_release_fails_for_an_amount_that_was_not_deposited() {
    let (env, parties) = setup_deposited();

    utils::force_release_repayment(env, parties, parties.alice, deposit_amount + 1, lock(parties));
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_force_a_release() {
    let (env, parties) = setup_deposited();

    env.call_private(
        parties.alice,
        Stablecoin::at(parties.token).force_release_repayment(parties.alice, deposit_amount, lock(parties)),
    );
}

#[test]
unconstrained fn the_regulator_is_told_of_a_forced_release() {
    let (env, parties) = setup_deposited();

    utils::force_release_repayment(env, parties, parties.alice, deposit_amount, lock(parties));

    let releases = private_events_received_by::<DepositReleased>(parties.token, parties.regulator);
    assert(was_received(
        releases,
        DepositReleased { to: parties.alice, amount: deposit_amount, lock: lock(parties) },
    ));
}
