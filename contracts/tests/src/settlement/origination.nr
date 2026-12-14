use crate::settlement::utils::{
    self, approve, ccb_balance, Deal, fidc_funds, loan_amount, money_balance, price, repayment_amount, scd_funds, set_aside,
    sign_and_settle,
};
use crate::events::private_events_received_by;
use aztec::test::helpers::test_environment::TestEnvironment;
use ccb::CCB::{self, MintApproved, TransferSingle};
use settlement::{Settlement, terms::OriginationTerms};
use stablecoin::Stablecoin::{self, Transfer};

unconstrained fn setup_approved_and_set_aside() -> (TestEnvironment, Deal, OriginationTerms) {
    let (env, deal) = utils::setup();
    let terms = deal.terms();
    approve(env, deal, terms);
    set_aside(env, deal, terms);
    (env, deal, terms)
}

unconstrained fn assert_settled(env: TestEnvironment, deal: Deal, terms: OriginationTerms) {
    assert_eq(money_balance(env, deal, deal.debtor), loan_amount);
    assert_eq(money_balance(env, deal, deal.scd), scd_funds + price - loan_amount);
    assert_eq(ccb_balance(env, deal, terms, deal.scd), 0);
    assert_eq(money_balance(env, deal, deal.fidc), fidc_funds - price);
    assert_eq(ccb_balance(env, deal, terms, deal.fidc), repayment_amount);
    assert_eq(utils::pending(env, deal), 0);
}

#[test]
unconstrained fn settle_pays_the_debtor_the_scd_and_the_fidc() {
    let (env, deal, terms) = setup_approved_and_set_aside();

    sign_and_settle(env, deal, terms, 1);

    assert_eq(money_balance(env, deal, deal.debtor), 90_000);
    assert_eq(money_balance(env, deal, deal.scd), 205_782);
    assert_eq(ccb_balance(env, deal, terms, deal.scd), 0);
    assert_eq(money_balance(env, deal, deal.fidc), 904_218);
    assert_eq(ccb_balance(env, deal, terms, deal.fidc), 100_000);
    assert_eq(utils::pending(env, deal), 0);
}

#[test]
unconstrained fn approval_and_set_aside_can_happen_in_either_order() {
    let (env, deal) = utils::setup();
    let terms = deal.terms();
    set_aside(env, deal, terms);
    approve(env, deal, terms);

    sign_and_settle(env, deal, terms, 1);

    assert_settled(env, deal, terms);
}

#[test]
unconstrained fn the_hashes_the_settlement_contract_gives_are_the_hashes_it_presents() {
    let (env, deal) = utils::setup();
    let terms = deal.terms();
    let settlement = Settlement::at(deal.settlement);

    let debtor_deal_hash =
        env.execute_utility(settlement.debtor_deal_hash(terms.loan.money, terms.loan_amount, terms.loan.debtor));
    let fidc_deal_hash = env.execute_utility(settlement.fidc_deal_hash(terms.ccb, terms.loan, terms.fidc));

    assert_eq(debtor_deal_hash, terms.debtor_deal_hash());
    assert_eq(fidc_deal_hash, terms.fidc_deal_hash());
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn settle_fails_without_the_debtors_approval() {
    let (env, deal) = utils::setup();
    let terms = deal.terms();
    set_aside(env, deal, terms);

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn settle_fails_without_the_fidcs_pending_note() {
    let (env, deal) = utils::setup();
    let terms = deal.terms();
    approve(env, deal, terms);

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn settle_fails_when_the_scd_pays_the_debtor_less_than_approved() {
    let (env, deal, approved) = setup_approved_and_set_aside();
    let mut terms = approved;
    terms.loan_amount = 89_999;

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn settle_fails_when_the_scd_pays_another_money_contract() {
    let (mut env, deal, approved) = setup_approved_and_set_aside();
    let mut other = deal;
    other.money = utils::deploy_money(&mut env, deal.minter, deal.regulator);
    utils::open_money(env, other, true);
    let mut terms = approved;
    terms.loan.money = other.money;
    set_aside(env, other, terms);

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn settle_fails_when_the_scd_gives_the_fidc_another_ccb() {
    let (env, deal) = utils::setup();
    let set_aside_for = deal.terms();
    set_aside(env, deal, set_aside_for);
    let mut terms = set_aside_for;
    terms.loan.salt = 2;
    approve(env, deal, terms);

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn settle_fails_for_another_price() {
    let (env, deal, agreed) = setup_approved_and_set_aside();
    let mut terms = agreed;
    terms.price = 95_781;

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn settle_fails_through_a_settlement_contract_the_parties_did_not_choose() {
    let (mut env, chosen, terms) = setup_approved_and_set_aside();
    let mut deal = chosen;
    deal.settlement = utils::deploy_settlement(&mut env);
    assert(deal.settlement != chosen.settlement);

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn settle_fails_through_a_settlement_contract_the_debtor_did_not_choose() {
    let (mut env, approved_for) = utils::setup();
    let terms = approved_for.terms();
    let mut deal = approved_for;
    deal.settlement = utils::deploy_settlement(&mut env);
    approve(env, approved_for, terms);
    set_aside(env, deal, terms);

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn settle_by_an_account_that_is_not_the_scd_fails() {
    let (env, deal, terms) = setup_approved_and_set_aside();

    utils::sign_and_settle_as(env, deal, terms, 1, deal.fidc);
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn the_same_terms_cannot_be_settled_twice() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    sign_and_settle(env, deal, terms, 1);
    set_aside(env, deal, terms);

    sign_and_settle(env, deal, terms, 2);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn settle_fails_after_the_fidc_cancels() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    utils::cancel(env, deal, terms);
    assert_eq(money_balance(env, deal, deal.fidc), 1_000_000);

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn settle_fails_after_the_debtor_withdraws() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    env.call_private(
        deal.debtor,
        CCB::at(deal.ccb).withdraw_approval(
            terms.loan.money,
            terms.loan.repayment_amount,
            terms.loan.maturity,
            terms.loan.salt,
        ),
    );

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_scd_cannot_settle() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    env.call_private(deal.regulator, Stablecoin::at(deal.money).freeze(deal.scd));

    sign_and_settle(env, deal, terms, 1);
}

#[test]
unconstrained fn a_debtor_frozen_after_approval_is_still_settled() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    env.call_private(deal.regulator, Stablecoin::at(deal.money).freeze(deal.debtor));
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze(deal.debtor));

    sign_and_settle(env, deal, terms, 1);

    assert_settled(env, deal, terms);
}

#[test]
unconstrained fn an_fidc_frozen_after_set_aside_is_still_settled() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    env.call_private(deal.regulator, Stablecoin::at(deal.money).freeze(deal.fidc));
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze(deal.fidc));

    sign_and_settle(env, deal, terms, 1);

    assert_settled(env, deal, terms);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn an_scd_frozen_in_the_ccb_contract_cannot_settle() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze(deal.scd));

    sign_and_settle(env, deal, terms, 1);
}

#[test(should_fail_with = "This wallet does not know the registration id of the recipient")]
unconstrained fn settle_fails_in_a_wallet_that_does_not_know_the_debtors_registration_id() {
    let (env, deal) = utils::setup_without_the_debtors_money_registration_id();
    let terms = deal.terms();
    approve(env, deal, terms);
    set_aside(env, deal, terms);

    sign_and_settle(env, deal, terms, 1);
}

#[test]
unconstrained fn the_scd_can_pay_a_loan_above_the_price_from_its_own_balance() {
    let (env, deal) = utils::setup();
    let mut terms = deal.terms();
    terms.loan_amount = 97_000;
    approve(env, deal, terms);
    set_aside(env, deal, terms);

    sign_and_settle(env, deal, terms, 1);

    assert_eq(money_balance(env, deal, deal.debtor), 97_000);
    assert_eq(money_balance(env, deal, deal.scd), 198_782);
    assert_eq(ccb_balance(env, deal, terms, deal.fidc), repayment_amount);
}

#[test]
unconstrained fn the_debtor_is_told_nothing_that_names_the_fidc() {
    let (env, deal, terms) = setup_approved_and_set_aside();

    sign_and_settle(env, deal, terms, 1);

    assert_eq(money_balance(env, deal, deal.debtor), loan_amount);
    assert_eq(private_events_received_by::<Transfer>(deal.money, deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<TransferSingle>(deal.ccb, deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<MintApproved>(deal.ccb, deal.debtor).len(), 0);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn an_asset_frozen_after_approval_blocks_delivery_at_origination() {
    let (env, deal, terms) = setup_approved_and_set_aside();
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze_asset(terms.loan.token_id()));
    sign_and_settle(env, deal, terms, 1);
}
