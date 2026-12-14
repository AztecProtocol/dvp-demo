use crate::ccb::utils::{self, loan, mint_amount, Parties, token_id};
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::CCB;

global terms_hash: Field = 5;

unconstrained fn pledge_directly(env: TestEnvironment, parties: Parties, lender: AztecAddress) {
    env.call_private(
        parties.alice,
        CCB::at(parties.token).pledge(parties.alice, lender, loan(parties, 7, mint_amount), terms_hash, 0),
    );
}

unconstrained fn release(env: TestEnvironment, parties: Parties, caller: AztecAddress, to: AztecAddress, hash: Field) {
    env.call_private(
        caller,
        CCB::at(parties.token).release_pledge(parties.alice, parties.bob, to, token_id(parties), mint_amount, hash),
    );
}

unconstrained fn pledged(env: TestEnvironment, parties: Parties) -> u128 {
    env.execute_utility(CCB::at(parties.token).pledged_amount(parties.alice, token_id(parties)))
}

#[test]
unconstrained fn a_pledge_takes_the_ccb_out_of_the_balance_of_its_holder() {
    let (env, parties) = utils::setup_registered();

    pledge_directly(env, parties, parties.bob);

    assert_eq(utils::balance(env, parties, parties.alice), 0);
    assert_eq(utils::balance(env, parties, parties.bob), 0);
    assert_eq(pledged(env, parties), mint_amount);
}

#[test]
unconstrained fn the_address_that_pledged_can_take_the_ccb_back() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);

    release(env, parties, parties.alice, parties.alice, terms_hash);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    assert_eq(pledged(env, parties), 0);
}

#[test]
unconstrained fn the_address_that_pledged_can_give_the_ccb_to_the_lender() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);

    release(env, parties, parties.alice, parties.bob, terms_hash);

    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
    assert_eq(utils::balance(env, parties, parties.alice), 0);
}

#[test(should_fail_with = "A pledged CCB goes to its pledger or to its lender")]
unconstrained fn a_pledged_ccb_goes_to_no_third_address() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);

    release(env, parties, parties.alice, parties.regulator, terms_hash);
}

#[test(should_fail_with = "No matching Pledge Note")]
unconstrained fn the_lender_cannot_release_a_pledge_that_another_address_made() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);

    release(env, parties, parties.bob, parties.bob, terms_hash);
}

#[test(should_fail_with = "No matching Pledge Note")]
unconstrained fn a_release_with_other_terms_finds_no_pledge() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);

    release(env, parties, parties.alice, parties.alice, terms_hash + 1);
}

#[test(should_fail_with = "No matching Pledge Note")]
unconstrained fn a_pledge_is_released_once() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);
    release(env, parties, parties.alice, parties.alice, terms_hash);

    release(env, parties, parties.alice, parties.bob, terms_hash);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_holder_of_a_part_of_the_ccb_cannot_pledge() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 1);

    pledge_directly(env, parties, parties.bob);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_holder_cannot_pledge() {
    let (env, parties) = utils::setup_registered();
    utils::freeze(env, parties, parties.alice);

    pledge_directly(env, parties, parties.bob);
}

#[test(should_fail_with = "This wallet does not know the registration id of the recipient")]
unconstrained fn a_pledge_fails_when_the_wallet_does_not_know_the_registration_id_of_the_lender() {
    let (env, parties) = utils::setup_registered();

    pledge_directly(env, parties, parties.minter);
}

#[test]
unconstrained fn a_holder_that_was_frozen_after_its_pledge_can_still_release_it_to_the_lender() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);
    utils::freeze(env, parties, parties.alice);

    release(env, parties, parties.alice, parties.bob, terms_hash);

    assert_eq(utils::balance(env, parties, parties.bob), mint_amount);
}

#[test]
unconstrained fn the_regulator_can_release_a_direct_pledge_before_the_frozen_holder_does() {
    let (env, parties) = utils::setup_registered();
    pledge_directly(env, parties, parties.bob);
    utils::freeze(env, parties, parties.alice);
    let ccb = CCB::at(parties.token);
    let lock = env.execute_utility(ccb.pledge_lock_for(parties.alice, terms_hash));

    env.call_private(
        parties.regulator,
        ccb.force_release_pledge(parties.alice, parties.bob, parties.alice, token_id(parties), mint_amount, lock),
    );

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
    assert_eq(pledged(env, parties), 0);
    assert(utils::is_frozen(env, parties, parties.alice));
}
