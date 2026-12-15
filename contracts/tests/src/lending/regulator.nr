use crate::events::{private_events_received_by, was_received};
use crate::lending::utils::{
    self, ccb_of, commit, held, lender_commitment, money_of, Pledge, sign_and_pledge, sign_and_pledge_as, sign_and_redeem,
    sign_and_redeem_as,
};
use crate::settlement::utils as deals;
use crate::settlement::utils::repayment_amount;
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::CCB::{self, HoldRedeemed};

unconstrained fn setup_pledged() -> (TestEnvironment, Pledge) {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);
    (env, pledge)
}

unconstrained fn force_redeem(env: TestEnvironment, pledge: Pledge, caller: AztecAddress, to: AztecAddress) {
    env.call_private(
        caller,
        CCB::at(pledge.deal.ccb).force_redeem(
            pledge.deal.fidc,
            to,
            pledge.token_id(),
            repayment_amount,
            pledge.hold_lock(),
        ),
    );
}

#[test]
unconstrained fn the_regulator_is_told_of_the_end_of_a_hold_and_the_parties_are_not() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem(env, pledge);

    let released = HoldRedeemed {
        holder: pledge.deal.fidc,
        to: pledge.deal.fidc,
        id: pledge.token_id(),
        amount: repayment_amount,
        lock: pledge.hold_lock(),
    };
    let to_the_regulator = private_events_received_by::<HoldRedeemed>(pledge.deal.ccb, pledge.deal.regulator);
    assert_eq(to_the_regulator.len(), 1);
    assert(was_received(to_the_regulator, released));
    assert_eq(private_events_received_by::<HoldRedeemed>(pledge.deal.ccb, pledge.lender).len(), 0);
    assert_eq(private_events_received_by::<HoldRedeemed>(pledge.deal.ccb, pledge.deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<HoldRedeemed>(pledge.deal.ccb, pledge.deal.scd).len(), 0);
}

#[test]
unconstrained fn the_regulator_can_return_a_pledged_ccb_to_its_pledger() {
    let (env, pledge) = setup_pledged();
    let money_of_the_fidc = money_of(env, pledge, pledge.deal.fidc);

    force_redeem(env, pledge, pledge.deal.regulator, pledge.deal.fidc);

    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
    assert_eq(held(env, pledge), 0);
    assert_eq(money_of(env, pledge, pledge.deal.fidc), money_of_the_fidc);
}

#[test]
unconstrained fn the_regulator_can_give_the_pledged_ccb_of_a_frozen_pledger_to_another_registrant() {
    let (env, pledge) = setup_pledged();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze(pledge.deal.fidc));

    force_redeem(env, pledge, pledge.deal.regulator, pledge.deal.scd);

    assert_eq(ccb_of(env, pledge, pledge.deal.scd), repayment_amount);
    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), 0);
    assert_eq(held(env, pledge), 0);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_force_the_end_of_a_hold() {
    let (env, pledge) = setup_pledged();

    force_redeem(env, pledge, pledge.lender, pledge.lender);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_force_transfer_does_not_reach_a_pledged_ccb() {
    let (env, pledge) = setup_pledged();

    env.call_private(
        pledge.deal.regulator,
        CCB::at(pledge.deal.ccb).force_transfer(pledge.deal.fidc, pledge.deal.scd, pledge.token_id(), repayment_amount),
    );
}

#[test(should_fail_with = "No matching Hold Note")]
unconstrained fn the_fidc_cannot_redeem_a_ccb_that_the_regulator_gave_away() {
    let (env, pledge) = setup_pledged();
    force_redeem(env, pledge, pledge.deal.regulator, pledge.deal.scd);

    sign_and_redeem(env, pledge);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn the_regulator_cannot_end_the_hold_of_a_frozen_ccb() {
    let (env, pledge) = setup_pledged();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze_asset(pledge.token_id()));

    force_redeem(env, pledge, pledge.deal.regulator, pledge.deal.fidc);
}

// The Regulator of the CCB contract returned the CCB and the Lending Authority did not close the loan, so the Loan
// Note of the first Lender is still there. The FIDC then pledges the same CCB to a second Lender.
unconstrained fn setup_with_a_later_pledge_to_a_second_lender() -> (TestEnvironment, Pledge, Pledge) {
    let (mut env, first) = setup_pledged();
    force_redeem(env, first, first.deal.regulator, first.deal.fidc);

    let second_lender = env.create_contract_account();
    deals::register_in_money(env, first.deal, second_lender, true);
    deals::register_in_ccb(env, first.deal, second_lender);
    deals::mint_money(env, first.deal, second_lender, lender_commitment);
    let second = Pledge {
        deal: first.deal,
        lender: second_lender,
        lending: first.lending,
        lending_authority: first.lending_authority,
    };
    commit(env, second, second.commitment_lock());
    sign_and_pledge_as(env, second, second.terms(), lender_commitment, 2, first.deal.fidc);

    (env, first, second)
}

#[test(should_fail_with = "No matching Hold Note")]
unconstrained fn a_loan_note_that_was_left_does_not_redeem_a_later_pledge_to_another_lender() {
    let (env, first, _) = setup_with_a_later_pledge_to_a_second_lender();

    sign_and_redeem_as(env, first, first.terms(), 3, first.deal.fidc);
}

#[test]
unconstrained fn a_later_pledge_to_another_lender_is_redeemed_with_that_lender() {
    let (env, first, second) = setup_with_a_later_pledge_to_a_second_lender();

    sign_and_redeem_as(env, second, second.terms(), 3, first.deal.fidc);

    assert_eq(ccb_of(env, second, first.deal.fidc), repayment_amount);
    assert_eq(held(env, second), 0);
}
