use crate::ccb::hold::{redeem, setup_with_a_custodian, setup_with_a_hold, sign_and_hold};
use crate::ccb::utils::{self, mint_amount, Parties, token_id};
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::CCB;

global terms_hash: Field = 5;

unconstrained fn approve(env: TestEnvironment, parties: Parties, caller: AztecAddress, custodian: AztecAddress) {
    env.call_private(caller, CCB::at(parties.token).approve_custodian(custodian));
}

unconstrained fn revoke(env: TestEnvironment, parties: Parties, caller: AztecAddress, custodian: AztecAddress) {
    env.call_private(caller, CCB::at(parties.token).revoke_custodian(custodian));
}

unconstrained fn is_custodian(env: TestEnvironment, parties: Parties, custodian: AztecAddress) -> bool {
    env.execute_utility(CCB::at(parties.token).is_custodian(custodian))
}

#[test]
unconstrained fn an_address_is_a_custodian_from_its_approval_to_its_revocation() {
    let (env, parties) = utils::setup_registered();
    assert(!is_custodian(env, parties, parties.minter));

    approve(env, parties, parties.regulator, parties.minter);
    assert(is_custodian(env, parties, parties.minter));
    assert(!is_custodian(env, parties, parties.alice));

    revoke(env, parties, parties.regulator, parties.minter);
    assert(!is_custodian(env, parties, parties.minter));
}

#[test(should_fail_with = "Not an approved custodian")]
unconstrained fn a_holder_cannot_put_its_own_units_on_hold_without_an_approval() {
    let (env, parties) = utils::setup_registered();

    env.call_private(
        parties.alice,
        CCB::at(parties.token).hold(parties.alice, token_id(parties), mint_amount, terms_hash, parties.bob, 0),
    );
}

#[test(should_fail_with = "Not an approved custodian")]
unconstrained fn a_custodian_whose_approval_was_revoked_cannot_hold() {
    let (env, parties) = setup_with_a_custodian();
    revoke(env, parties, parties.regulator, parties.minter);

    sign_and_hold(env, parties, mint_amount, parties.bob);
}

#[test]
unconstrained fn a_custodian_whose_approval_was_revoked_can_still_redeem_the_holds_that_it_made() {
    let (env, parties) = setup_with_a_hold();
    revoke(env, parties, parties.regulator, parties.minter);

    redeem(env, parties, parties.minter, parties.alice, terms_hash);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount);
}

#[test]
unconstrained fn a_custodian_can_hold_again_after_a_second_approval() {
    let (env, parties) = setup_with_a_custodian();
    revoke(env, parties, parties.regulator, parties.minter);
    approve(env, parties, parties.regulator, parties.minter);

    sign_and_hold(env, parties, mint_amount, parties.bob);

    assert_eq(utils::balance(env, parties, parties.alice), 0);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_approves_a_custodian() {
    let (env, parties) = utils::setup_registered();

    approve(env, parties, parties.minter, parties.minter);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_revokes_a_custodian() {
    let (env, parties) = setup_with_a_custodian();

    revoke(env, parties, parties.alice, parties.minter);
}

#[test(should_fail_with = "Custodian approval already set")]
unconstrained fn a_custodian_is_not_approved_twice() {
    let (env, parties) = setup_with_a_custodian();

    approve(env, parties, parties.regulator, parties.minter);
}

#[test(should_fail_with = "Custodian approval already set")]
unconstrained fn an_address_that_was_never_approved_cannot_be_revoked() {
    let (env, parties) = utils::setup_registered();

    revoke(env, parties, parties.regulator, parties.minter);
}
