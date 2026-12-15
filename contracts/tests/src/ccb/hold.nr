use crate::ccb::utils::{self, mint_amount, Parties, token_id};
use crate::events::{private_events_received_by, was_received};
use aztec::{
    protocol::address::AztecAddress,
    test::helpers::{
        authwit::add_private_authwit_from_call,
        test_environment::{CallPrivateOptions, TestEnvironment},
    },
};
use ccb::CCB::{self, Held, HoldRedeemed};

global terms_hash: Field = 5;

// The custodian is the minter's account. It is not registered and it never has a balance. Alice holds the CCB and
// Bob is the counterparty of each hold. Alice has a contract account here, because the custodian moves her units
// under her authwit.
//
// A custodian is a contract in practice, and the wallet of the holder or of the counterparty executes its calls.
// Here an account stands for it, so each of its calls also reads with the secrets of Alice.
pub unconstrained fn setup_with_a_custodian() -> (TestEnvironment, Parties) {
    let (mut env, mut parties) = utils::setup();
    parties.alice = env.create_contract_account();
    utils::register(env, parties, parties.alice);
    utils::register(env, parties, parties.bob);
    utils::mint(env, parties, parties.alice);
    env.call_private(parties.regulator, CCB::at(parties.token).approve_custodian(parties.minter));
    (env, parties)
}

pub unconstrained fn sign_and_hold(env: TestEnvironment, parties: Parties, amount: u128, counterparty: AztecAddress) {
    let hold = CCB::at(parties.token).hold(parties.alice, token_id(parties), amount, terms_hash, counterparty, 1);
    add_private_authwit_from_call(env, parties.alice, parties.minter, hold);
    env.call_private_opts(parties.minter, CallPrivateOptions::new().with_additional_scopes([parties.alice]), hold);
}

pub unconstrained fn setup_with_a_hold() -> (TestEnvironment, Parties) {
    let (env, parties) = setup_with_a_custodian();
    sign_and_hold(env, parties, mint_amount, parties.bob);
    (env, parties)
}

pub unconstrained fn redeem(env: TestEnvironment, parties: Parties, caller: AztecAddress, to: AztecAddress, hash: Field) {
    env.call_private_opts(
        caller,
        CallPrivateOptions::new().with_additional_scopes([parties.alice]),
        CCB::at(parties.token).redeem(parties.alice, to, token_id(parties), mint_amount, hash),
    );
}

unconstrained fn held(env: TestEnvironment, parties: Parties) -> u128 {
    env.execute_utility(CCB::at(parties.token).held_amount(parties.alice, token_id(parties)))
}

unconstrained fn lock(env: TestEnvironment, parties: Parties) -> Field {
    env.execute_utility(CCB::at(parties.token).hold_lock_for(parties.minter, terms_hash))
}

#[test]
unconstrained fn a_hold_takes_the_units_out_of_the_balance_of_their_holder() {
    let (env, parties) = setup_with_a_custodian();

    sign_and_hold(env, parties, mint_amount, parties.bob);

    assert_eq(utils::balance(env, parties, parties.alice), 0);
    assert_eq(utils::balance(env, parties, parties.bob), 0);
    assert_eq(utils::balance(env, parties, parties.minter), 0);
    assert_eq(held(env, parties), mint_amount);
}

#[test]
unconstrained fn a_hold_can_take_a_part_of_the_units_of_a_holder() {
    let (env, parties) = setup_with_a_custodian();

    sign_and_hold(env, parties, 100, parties.bob);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - 100);
    assert_eq(held(env, parties), 100);
}

#[test]
unconstrained fn the_custodian_can_return_the_units_to_their_holder() {
    let (env, parties) = setup_with_a_hold();

    redeem(env, parties, parties.minter, parties.alice, terms_hash);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    assert_eq(held(env, parties), 0);
}

#[test]
unconstrained fn the_custodian_can_give_the_units_to_the_counterparty() {
    let (env, parties) = setup_with_a_hold();

    redeem(env, parties, parties.minter, parties.bob, terms_hash);

    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
    assert_eq(utils::balance(env, parties, parties.alice), 0);
    assert_eq(held(env, parties), 0);
}

#[test(should_fail_with = "This wallet does not know the registration id of the recipient")]
unconstrained fn the_custodian_cannot_give_the_units_to_an_address_that_is_not_registered() {
    let (env, parties) = setup_with_a_hold();

    redeem(env, parties, parties.minter, parties.minter, terms_hash);
}

#[test(should_fail_with = "No matching Hold Note")]
unconstrained fn the_holder_cannot_end_a_hold_that_a_custodian_made() {
    let (env, parties) = setup_with_a_hold();

    redeem(env, parties, parties.alice, parties.alice, terms_hash);
}

#[test(should_fail_with = "No matching Hold Note")]
unconstrained fn the_counterparty_cannot_end_a_hold() {
    let (env, parties) = setup_with_a_hold();

    redeem(env, parties, parties.bob, parties.bob, terms_hash);
}

#[test(should_fail_with = "No matching Hold Note")]
unconstrained fn a_redeem_with_other_terms_finds_no_hold() {
    let (env, parties) = setup_with_a_hold();

    redeem(env, parties, parties.minter, parties.alice, terms_hash + 1);
}

#[test(should_fail_with = "No matching Hold Note")]
unconstrained fn a_hold_is_redeemed_once() {
    let (env, parties) = setup_with_a_hold();
    redeem(env, parties, parties.minter, parties.alice, terms_hash);

    redeem(env, parties, parties.minter, parties.bob, terms_hash);
}

#[test(should_fail_with = "Unknown auth witness for message hash")]
unconstrained fn a_custodian_cannot_hold_units_without_the_authorisation_of_their_holder() {
    let (env, parties) = setup_with_a_custodian();

    env.call_private_opts(
        parties.minter,
        CallPrivateOptions::new().with_additional_scopes([parties.alice]),
        CCB::at(parties.token).hold(parties.alice, token_id(parties), mint_amount, terms_hash, parties.bob, 1),
    );
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_hold_cannot_take_more_units_than_the_holder_has() {
    let (env, parties) = setup_with_a_custodian();
    utils::transfer(env, parties, parties.alice, parties.bob, 1);

    sign_and_hold(env, parties, mint_amount, parties.bob);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn the_units_of_a_frozen_holder_cannot_be_put_on_hold() {
    let (env, parties) = setup_with_a_custodian();
    utils::freeze(env, parties, parties.alice);

    sign_and_hold(env, parties, mint_amount, parties.bob);
}

#[test(should_fail_with = "This wallet does not know the registration id of the recipient")]
unconstrained fn a_hold_fails_when_the_wallet_does_not_know_the_registration_id_of_the_counterparty() {
    let (env, parties) = setup_with_a_custodian();

    sign_and_hold(env, parties, mint_amount, parties.minter);
}

#[test]
unconstrained fn the_units_of_a_holder_that_was_frozen_after_the_hold_can_still_go_to_the_counterparty() {
    let (env, parties) = setup_with_a_hold();
    utils::freeze(env, parties, parties.alice);

    redeem(env, parties, parties.minter, parties.bob, terms_hash);

    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
}

#[test]
unconstrained fn the_regulator_can_end_a_hold_without_the_custodian() {
    let (env, parties) = setup_with_a_hold();
    utils::freeze(env, parties, parties.alice);
    let lock = lock(env, parties);

    env.call_private(
        parties.regulator,
        CCB::at(parties.token).force_redeem(parties.alice, parties.alice, token_id(parties), mint_amount, lock),
    );

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    assert_eq(held(env, parties), 0);
    assert(utils::is_frozen(env, parties, parties.alice));
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn the_custodian_cannot_end_a_hold_with_the_lock_alone() {
    let (env, parties) = setup_with_a_hold();
    let lock = lock(env, parties);

    env.call_private_opts(
        parties.minter,
        CallPrivateOptions::new().with_additional_scopes([parties.alice]),
        CCB::at(parties.token).force_redeem(parties.alice, parties.bob, token_id(parties), mint_amount, lock),
    );
}

#[test]
unconstrained fn the_regulator_is_told_of_a_hold_and_of_its_custodian_and_the_counterparty_is_not() {
    let (env, parties) = setup_with_a_hold();

    let sent = Held {
        holder: parties.alice,
        custodian: parties.minter,
        id: token_id(parties),
        amount: mint_amount,
        lock: lock(env, parties),
    };
    let to_the_regulator = private_events_received_by::<Held>(parties.token, parties.regulator);
    assert_eq(to_the_regulator.len(), 1);
    assert(was_received(to_the_regulator, sent));
    assert_eq(private_events_received_by::<Held>(parties.token, parties.bob).len(), 0);
    assert_eq(private_events_received_by::<Held>(parties.token, parties.alice).len(), 0);
}

#[test]
unconstrained fn the_regulator_is_told_who_received_the_units_of_a_hold() {
    let (env, parties) = setup_with_a_hold();

    redeem(env, parties, parties.minter, parties.bob, terms_hash);

    let sent = HoldRedeemed {
        holder: parties.alice,
        to: parties.bob,
        id: token_id(parties),
        amount: mint_amount,
        lock: lock(env, parties),
    };
    let to_the_regulator = private_events_received_by::<HoldRedeemed>(parties.token, parties.regulator);
    assert_eq(to_the_regulator.len(), 1);
    assert(was_received(to_the_regulator, sent));
    assert_eq(private_events_received_by::<HoldRedeemed>(parties.token, parties.bob).len(), 0);
}
