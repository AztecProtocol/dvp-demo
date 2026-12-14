use crate::lending::utils::{
    self, ccb_of, claim_collateral, loan, money_of, Pledge, pledged, sign_and_pledge, sign_and_pledge_as,
    sign_and_redeem, sign_and_redeem_as,
};
use crate::settlement::utils::{mature, repayment_amount};
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::CCB;
use lending::{Lending, loan_note::Loan};

unconstrained fn setup_pledged() -> (TestEnvironment, Pledge) {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);
    (env, pledge)
}

unconstrained fn force_close(env: TestEnvironment, pledge: Pledge, caller: AztecAddress) {
    env.call_private(
        caller,
        Lending::at(pledge.lending).force_close(pledge.deal.fidc, pledge.lender, pledge.deal.ccb, pledge.token_id()),
    );
}

unconstrained fn force_release_to_the_fidc(env: TestEnvironment, pledge: Pledge) {
    env.call_private(
        pledge.deal.regulator,
        CCB::at(pledge.deal.ccb).force_release_pledge(
            pledge.deal.fidc,
            pledge.lender,
            pledge.deal.fidc,
            pledge.token_id(),
            repayment_amount,
            pledge.pledge_lock(),
        ),
    );
}

#[test]
unconstrained fn there_is_no_loan_before_a_pledge() {
    let (env, pledge) = utils::setup_with_a_commitment();

    assert_eq(loan(env, pledge), Loan { open: false, lender: AztecAddress::zero(), principal: 0, fee: 0 });
}

#[test]
unconstrained fn a_pledge_opens_a_loan_with_the_lender_the_advance_and_the_fee() {
    let (env, pledge) = utils::setup_with_a_commitment();

    sign_and_pledge(env, pledge);

    assert_eq(loan(env, pledge), Loan { open: true, lender: pledge.lender, principal: 80_000, fee: 800 });
}

#[test]
unconstrained fn a_redeem_closes_the_loan() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem(env, pledge);

    assert(!loan(env, pledge).open);
}

#[test]
unconstrained fn the_lender_closes_the_loan_when_it_takes_the_ccb() {
    let (env, pledge) = setup_pledged();
    mature(env, pledge.deal);

    claim_collateral(env, pledge);

    assert(!loan(env, pledge).open);
}

#[test]
unconstrained fn a_ccb_that_is_pledged_again_has_a_new_loan() {
    let (env, pledge) = setup_pledged();
    sign_and_redeem(env, pledge);
    assert(!loan(env, pledge).open);

    sign_and_pledge_as(env, pledge, pledge.terms(), 200_000 - 80_000, 2, pledge.deal.fidc);

    assert_eq(loan(env, pledge), Loan { open: true, lender: pledge.lender, principal: 80_000, fee: 800 });
}

#[test]
unconstrained fn a_loan_is_recorded_for_its_pledger_only() {
    let (env, pledge) = setup_pledged();

    let of_the_lender: Loan = env.execute_utility(Lending::at(pledge.lending).loan_of(
        pledge.lender,
        pledge.deal.ccb,
        pledge.token_id(),
    ));
    let on_another_ccb: Loan = env.execute_utility(Lending::at(pledge.lending).loan_of(
        pledge.deal.fidc,
        pledge.deal.ccb,
        pledge.token_id() + 1,
    ));

    assert(!of_the_lender.open);
    assert(!on_another_ccb.open);
}

#[test]
unconstrained fn the_lending_authority_can_close_a_loan_and_the_ccb_stays_pledged() {
    let (env, pledge) = setup_pledged();

    force_close(env, pledge, pledge.lending_authority);

    assert(!loan(env, pledge).open);
    assert_eq(pledged(env, pledge), repayment_amount);
    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), 0);
    assert_eq(money_of(env, pledge, pledge.lender), 0);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn the_fidc_cannot_close_its_loan_without_a_payment() {
    let (env, pledge) = setup_pledged();

    force_close(env, pledge, pledge.deal.fidc);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn the_lender_cannot_close_a_loan() {
    let (env, pledge) = setup_pledged();

    force_close(env, pledge, pledge.lender);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn the_regulator_of_the_ccb_contract_cannot_close_a_loan() {
    let (env, pledge) = setup_pledged();

    force_close(env, pledge, pledge.deal.regulator);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn the_lending_authority_cannot_release_a_pledge() {
    let (env, pledge) = setup_pledged();

    env.call_private(
        pledge.lending_authority,
        CCB::at(pledge.deal.ccb).force_release_pledge(
            pledge.deal.fidc,
            pledge.lender,
            pledge.deal.fidc,
            pledge.token_id(),
            repayment_amount,
            pledge.pledge_lock(),
        ),
    );
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn the_lending_authority_cannot_close_a_loan_that_does_not_exist() {
    let (env, pledge) = utils::setup_with_a_commitment();

    force_close(env, pledge, pledge.lending_authority);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn the_fidc_cannot_redeem_a_loan_that_the_lending_authority_closed() {
    let (env, pledge) = setup_pledged();
    force_close(env, pledge, pledge.lending_authority);

    sign_and_redeem_as(env, pledge, pledge.terms(), 1, pledge.deal.fidc);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn the_lender_cannot_take_the_ccb_of_a_loan_that_the_lending_authority_closed() {
    let (env, pledge) = setup_pledged();
    force_close(env, pledge, pledge.lending_authority);
    mature(env, pledge.deal);

    claim_collateral(env, pledge);
}

#[test]
unconstrained fn the_two_authorities_end_a_loan_with_a_release_of_the_pledge_and_a_close_of_the_loan() {
    let (env, pledge) = setup_pledged();
    force_release_to_the_fidc(env, pledge);
    assert(loan(env, pledge).open);

    force_close(env, pledge, pledge.lending_authority);

    assert(!loan(env, pledge).open);
    assert_eq(pledged(env, pledge), 0);
    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
}

#[test]
unconstrained fn the_regulator_can_release_the_pledge_of_a_loan_that_the_lending_authority_closed() {
    let (env, pledge) = setup_pledged();
    force_close(env, pledge, pledge.lending_authority);

    force_release_to_the_fidc(env, pledge);

    assert_eq(pledged(env, pledge), 0);
    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
}
