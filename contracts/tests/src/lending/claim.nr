use crate::lending::utils::{
    self, ccb_of, claim_collateral, claim_collateral_as, fidc_money_after_origination, money_of, Pledge, pledged,
    sign_and_pledge, sign_and_redeem,
};
use crate::settlement::utils::{mature, repay, repayment_amount, sign_and_settle_maturity};
use aztec::test::helpers::test_environment::TestEnvironment;

unconstrained fn setup_pledged() -> (TestEnvironment, Pledge) {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);
    (env, pledge)
}

#[test]
unconstrained fn the_lender_takes_a_ccb_that_was_not_redeemed_by_the_maturity_date() {
    let (env, pledge) = setup_pledged();
    mature(env, pledge.deal);

    claim_collateral(env, pledge);

    assert_eq(ccb_of(env, pledge, pledge.lender), repayment_amount);
    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), 0);
    assert_eq(pledged(env, pledge), 0);
}

#[test]
unconstrained fn the_fidc_keeps_the_advance_when_the_lender_takes_the_ccb() {
    let (env, pledge) = setup_pledged();
    mature(env, pledge.deal);

    claim_collateral(env, pledge);

    assert_eq(money_of(env, pledge, pledge.deal.fidc), fidc_money_after_origination + 80_000);
}

#[test]
unconstrained fn the_lender_claims_the_repayment_of_the_ccb_that_it_took() {
    let (env, pledge) = setup_pledged();
    repay(env, pledge.deal);
    claim_collateral(env, pledge);

    sign_and_settle_maturity(env, pledge.deal, pledge.lender, pledge.deal.maturity_terms(), 1);

    assert_eq(ccb_of(env, pledge, pledge.lender), 0);
    assert_eq(money_of(env, pledge, pledge.lender), 100_000);
}

#[test(should_fail_with = "The CCB has not matured")]
unconstrained fn the_lender_cannot_take_the_ccb_before_the_maturity_date() {
    let (env, pledge) = setup_pledged();

    claim_collateral(env, pledge);
}

#[test(should_fail_with = "Only the Lender takes the collateral")]
unconstrained fn another_party_cannot_take_the_ccb_for_the_lender() {
    let (env, pledge) = setup_pledged();
    mature(env, pledge.deal);

    claim_collateral_as(env, pledge, pledge.terms(), pledge.deal.scd);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn a_party_that_names_itself_as_the_lender_finds_no_loan() {
    let (env, pledge) = setup_pledged();
    mature(env, pledge.deal);
    let mut terms = pledge.terms();
    terms.lender = pledge.deal.scd;

    claim_collateral_as(env, pledge, terms, pledge.deal.scd);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn the_fidc_cannot_redeem_a_ccb_that_the_lender_took() {
    let (env, pledge) = setup_pledged();
    mature(env, pledge.deal);
    claim_collateral(env, pledge);

    sign_and_redeem(env, pledge);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn the_lender_cannot_take_a_ccb_that_the_fidc_redeemed() {
    let (env, pledge) = setup_pledged();
    sign_and_redeem(env, pledge);
    mature(env, pledge.deal);

    claim_collateral(env, pledge);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn the_lender_cannot_take_a_ccb_that_was_not_pledged() {
    let (env, pledge) = utils::setup_with_a_commitment();
    mature(env, pledge.deal);

    claim_collateral(env, pledge);
}
