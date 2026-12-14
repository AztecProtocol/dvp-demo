use crate::lending::utils::{
    self, advance, ccb_of, commitment_left, fee, fidc_money_after_origination, lender_commitment, money_of, Pledge,
    pledged, redemption, sign_and_pledge, sign_and_redeem, sign_and_redeem_as, sign_and_redeem_paying,
};
use crate::settlement::utils::{mature, repay, repayment_amount, sign_and_settle_maturity, term_of_the_loan};
use aztec::test::helpers::test_environment::TestEnvironment;
use ccb::CCB;
use stablecoin::{pending_note::compute_lock, Stablecoin};

unconstrained fn setup_pledged() -> (TestEnvironment, Pledge) {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);
    (env, pledge)
}

#[test]
unconstrained fn the_fidc_pays_the_advance_and_the_fee_and_gets_the_ccb_back() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem(env, pledge);

    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
    assert_eq(pledged(env, pledge), 0);
    assert_eq(money_of(env, pledge, pledge.deal.fidc), fidc_money_after_origination + 80_000 - 80_800);
}

#[test]
unconstrained fn the_lender_receives_the_advance_and_the_fee() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem(env, pledge);

    assert_eq(money_of(env, pledge, pledge.lender), 80_800);
    assert_eq(redemption, advance + fee);
    assert_eq(commitment_left(env, pledge), 200_000 - 80_000);
}

#[test]
unconstrained fn the_fee_is_the_same_after_a_long_time() {
    let (env, pledge) = setup_pledged();
    env.mine_block_at(env.last_block_timestamp() + term_of_the_loan / 2);

    sign_and_redeem(env, pledge);

    assert_eq(money_of(env, pledge, pledge.lender), 80_800);
}

#[test]
unconstrained fn a_loan_has_the_fee_that_the_lender_committed_for() {
    let (env, pledge) = utils::setup_without_a_commitment();
    let terms = pledge.terms();
    utils::commit(env, pledge, compute_lock(pledge.lending, terms.criteria(1_500)));
    utils::sign_and_pledge_for_a_fee(env, pledge, terms, 1_500, lender_commitment, 1, pledge.deal.fidc);

    sign_and_redeem_paying(env, pledge, terms, advance + 1_500, 1, pledge.deal.fidc);

    assert_eq(utils::loan(env, pledge).open, false);
    assert_eq(money_of(env, pledge, pledge.lender), 80_000 + 1_500);
    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
}

#[test]
unconstrained fn a_loan_can_have_no_fee_if_the_lender_commits_for_that() {
    let (env, pledge) = utils::setup_without_a_commitment();
    let terms = pledge.terms();
    utils::commit(env, pledge, compute_lock(pledge.lending, terms.criteria(0)));
    utils::sign_and_pledge_for_a_fee(env, pledge, terms, 0, lender_commitment, 1, pledge.deal.fidc);

    sign_and_redeem_paying(env, pledge, terms, advance, 1, pledge.deal.fidc);

    assert_eq(money_of(env, pledge, pledge.lender), 80_000);
}

#[test(should_fail_with = "Unknown auth witness for message hash")]
unconstrained fn a_redeem_that_pays_the_advance_without_the_fee_fails() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem_paying(env, pledge, pledge.terms(), advance, 1, pledge.deal.fidc);
}

#[test(should_fail_with = "Unknown auth witness for message hash")]
unconstrained fn a_redeem_that_pays_one_unit_less_than_the_fee_fails() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem_paying(env, pledge, pledge.terms(), advance + fee - 1, 1, pledge.deal.fidc);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn a_ccb_is_redeemed_once() {
    let (env, pledge) = setup_pledged();
    sign_and_redeem(env, pledge);

    sign_and_redeem_as(env, pledge, pledge.terms(), 2, pledge.deal.fidc);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn a_ccb_that_was_not_pledged_cannot_be_redeemed() {
    let (env, pledge) = utils::setup_with_a_commitment();

    sign_and_redeem(env, pledge);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_redeem_needs_the_whole_redemption() {
    let (env, pledge) = setup_pledged();
    let all_but_one_short_of_the_redemption = money_of(env, pledge, pledge.deal.fidc) - redemption + 1;
    env.call_private(
        pledge.deal.fidc,
        Stablecoin::at(pledge.deal.money).transfer_private_to_private(
            pledge.deal.fidc,
            pledge.deal.scd,
            all_but_one_short_of_the_redemption,
            0,
        ),
    );

    sign_and_redeem(env, pledge);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn another_party_cannot_redeem_the_ccb_of_the_fidc() {
    let (env, pledge) = setup_pledged();

    sign_and_redeem_as(env, pledge, pledge.terms(), 1, pledge.deal.scd);
}

#[test(should_fail_with = "No matching Loan Note")]
unconstrained fn a_redeem_with_another_lender_in_the_terms_finds_no_loan() {
    let (env, pledge) = setup_pledged();
    let mut terms = pledge.terms();
    terms.lender = pledge.deal.scd;

    sign_and_redeem_as(env, pledge, terms, 1, pledge.deal.fidc);
}

#[test]
unconstrained fn a_redeem_after_the_maturity_date_works_and_pays_the_same_fee() {
    let (env, pledge) = setup_pledged();
    mature(env, pledge.deal);

    sign_and_redeem(env, pledge);

    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
    assert_eq(money_of(env, pledge, pledge.lender), 80_800);
}

#[test]
unconstrained fn the_fidc_claims_the_repayment_of_a_ccb_that_it_redeemed() {
    let (env, pledge) = setup_pledged();
    sign_and_redeem(env, pledge);
    repay(env, pledge.deal);

    sign_and_settle_maturity(env, pledge.deal, pledge.deal.fidc, pledge.deal.maturity_terms(), 1);

    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), 0);
    assert_eq(money_of(env, pledge, pledge.deal.fidc), fidc_money_after_origination - 800 + 100_000);
}

#[test]
unconstrained fn a_redeemed_ccb_can_be_pledged_again() {
    let (env, pledge) = setup_pledged();
    sign_and_redeem(env, pledge);

    utils::sign_and_pledge_as(env, pledge, pledge.terms(), 200_000 - 80_000, 2, pledge.deal.fidc);

    assert_eq(pledged(env, pledge), repayment_amount);
    assert_eq(commitment_left(env, pledge), 200_000 - 2 * 80_000);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn an_fidc_that_is_frozen_in_the_money_contract_cannot_redeem() {
    let (env, pledge) = setup_pledged();
    env.call_private(pledge.deal.regulator, Stablecoin::at(pledge.deal.money).freeze(pledge.deal.fidc));

    sign_and_redeem(env, pledge);
}

#[test]
unconstrained fn an_fidc_that_is_frozen_in_the_ccb_contract_can_redeem() {
    let (env, pledge) = setup_pledged();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze(pledge.deal.fidc));

    sign_and_redeem(env, pledge);

    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), repayment_amount);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_frozen_ccb_cannot_be_redeemed() {
    let (env, pledge) = setup_pledged();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze_asset(pledge.token_id()));

    sign_and_redeem(env, pledge);
}
