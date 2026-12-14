use crate::events::{private_events_received_by, was_received};
use crate::lending::utils::{self, ccb_of, money_of, Pledge, pledged, sign_and_pledge, sign_and_redeem};
use crate::settlement::utils::repayment_amount;
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::CCB::{self, PledgeReleased};

unconstrained fn setup_pledged() -> (TestEnvironment, Pledge) {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);
    (env, pledge)
}

unconstrained fn force_release(env: TestEnvironment, pledge: Pledge, caller: AztecAddress, to: AztecAddress) {
    env.call_private(
        caller,
        CCB::at(pledge.deal.ccb).force_release_pledge(
            pledge.deal.fidc,
            pledge.lender,
            to,
            pledge.token_id(),
            repayment_amount,
            pledge.pledge_lock(),
        ),
    );
}

#[test]
unconstrained fn the_regulator_is_told_of_the_release_of_a_pledge_and_the_parties_are_not() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem(env, pledge);

    let released = PledgeReleased {
        pledger: pledge.deal.fidc,
        lender: pledge.lender,
        to: pledge.deal.fidc,
        id: pledge.token_id(),
        amount: repayment_amount,
    };
    let to_the_regulator = private_events_received_by::<PledgeReleased>(pledge.deal.ccb, pledge.deal.regulator);
    assert_eq(to_the_regulator.len(), 1);
    assert(was_received(to_the_regulator, released));
    assert_eq(private_events_received_by::<PledgeReleased>(pledge.deal.ccb, pledge.lender).len(), 0);
    assert_eq(private_events_received_by::<PledgeReleased>(pledge.deal.ccb, pledge.deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<PledgeReleased>(pledge.deal.ccb, pledge.deal.scd).len(), 0);
}

#[test]
unconstrained fn the_regulator_can_return_a_pledged_ccb_to_its_pledger() {
    let (env, pledge) = setup_pledged();
    let money_of_the_fidc = money_of(env, pledge, pledge.deal.fidc);

    force_release(env, pledge, pledge.deal.regulator, pledge.deal.fidc);

    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
    assert_eq(pledged(env, pledge), 0);
    assert_eq(money_of(env, pledge, pledge.deal.fidc), money_of_the_fidc);
}

#[test]
unconstrained fn the_regulator_can_give_the_pledged_ccb_of_a_frozen_pledger_to_another_registrant() {
    let (env, pledge) = setup_pledged();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze(pledge.deal.fidc));

    force_release(env, pledge, pledge.deal.regulator, pledge.deal.scd);

    assert_eq(ccb_of(env, pledge, pledge.deal.scd), repayment_amount);
    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), 0);
    assert_eq(pledged(env, pledge), 0);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_force_the_release_of_a_pledge() {
    let (env, pledge) = setup_pledged();

    force_release(env, pledge, pledge.lender, pledge.lender);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_force_transfer_does_not_reach_a_pledged_ccb() {
    let (env, pledge) = setup_pledged();

    env.call_private(
        pledge.deal.regulator,
        CCB::at(pledge.deal.ccb).force_transfer(pledge.deal.fidc, pledge.deal.scd, pledge.token_id(), repayment_amount),
    );
}

#[test(should_fail_with = "No matching Pledge Note")]
unconstrained fn the_fidc_cannot_redeem_a_ccb_that_the_regulator_released() {
    let (env, pledge) = setup_pledged();
    force_release(env, pledge, pledge.deal.regulator, pledge.deal.scd);

    sign_and_redeem(env, pledge);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn the_regulator_cannot_release_a_pledge_of_a_frozen_ccb() {
    let (env, pledge) = setup_pledged();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze_asset(pledge.token_id()));

    force_release(env, pledge, pledge.deal.regulator, pledge.deal.fidc);
}
