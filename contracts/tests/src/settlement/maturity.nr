use crate::settlement::utils::{
    self, ccb_balance, Deal, deposit_repayment, fidc_funds, mature, originate, price, repay, repayment_amount,
    repayment_lock, sign_and_settle_maturity,
};
use crate::events::{private_events_received_by, was_received};
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::CCB::{self, TransferSingle};
use settlement::terms::OriginationTerms;
use stablecoin::Stablecoin::{self, Deposit, DepositReleased, Transfer};

unconstrained fn setup_originated() -> (TestEnvironment, Deal, OriginationTerms) {
    let (env, deal) = utils::setup();
    let terms = originate(env, deal);
    (env, deal, terms)
}

unconstrained fn setup_repaid() -> (TestEnvironment, Deal, OriginationTerms) {
    let (env, deal, terms) = setup_originated();
    repay(env, deal);
    (env, deal, terms)
}

unconstrained fn claim(env: TestEnvironment, deal: Deal, holder: AztecAddress) {
    sign_and_settle_maturity(env, deal, holder, deal.maturity_terms(), 1);
}

unconstrained fn transfer_ccb(
    env: TestEnvironment,
    deal: Deal,
    terms: OriginationTerms,
    to: AztecAddress,
    amount: u128,
) {
    env.call_private(
        deal.fidc,
        CCB::at(deal.ccb).transfer_private_to_private(deal.fidc, to, terms.loan.token_id(), amount, 0),
    );
}

#[test]
unconstrained fn the_holder_burns_the_ccb_and_receives_the_repayment() {
    let (env, deal, terms) = setup_repaid();

    claim(env, deal, deal.fidc);

    assert_eq(ccb_balance(env, deal, terms, deal.fidc), 0);
    assert_eq(utils::money_balance(env, deal, deal.fidc), 904_218 + 100_000);
    assert_eq(utils::money_balance(env, deal, deal.debtor), 0);
}

#[test]
unconstrained fn a_later_holder_can_claim() {
    let (env, deal, terms) = setup_repaid();
    transfer_ccb(env, deal, terms, deal.scd, repayment_amount);
    let before = utils::money_balance(env, deal, deal.scd);

    claim(env, deal, deal.scd);

    assert_eq(utils::money_balance(env, deal, deal.scd), before + 100_000);
    assert_eq(ccb_balance(env, deal, terms, deal.scd), 0);
}

#[test]
unconstrained fn the_holder_finds_the_deposit_without_hearing_from_the_debtor() {
    let (env, deal, _terms) = setup_repaid();

    let lock = repayment_lock(env, deal, deal.settlement);

    assert(env.execute_utility(Stablecoin::at(deal.money).is_deposited(lock, 100_000)));
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn claim_fails_before_the_debtor_deposits() {
    let (env, deal, terms) = setup_originated();
    mature(env, deal);
    assert_eq(ccb_balance(env, deal, terms, deal.fidc), repayment_amount);

    claim(env, deal, deal.fidc);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_second_claim_fails_at_the_ccb_burn() {
    let (env, deal, _terms) = setup_repaid();
    claim(env, deal, deal.fidc);

    claim(env, deal, deal.fidc);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_holder_of_part_of_the_ccb_cannot_claim() {
    let (env, deal, terms) = setup_repaid();
    transfer_ccb(env, deal, terms, deal.scd, 1);

    claim(env, deal, deal.fidc);
}

#[test(should_fail_with = "The whole CCB must be handed in")]
unconstrained fn claim_of_part_of_the_ccb_fails() {
    let (env, deal, _terms) = setup_repaid();
    let mut terms = deal.maturity_terms();
    terms.ccb_amount = 50_000;

    sign_and_settle_maturity(env, deal, deal.fidc, terms, 1);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn the_holder_cannot_claim_more_than_the_ccb_repays() {
    let (env, deal, _terms) = setup_repaid();
    let mut terms = deal.maturity_terms();
    terms.loan.repayment_amount = 100_001;
    terms.ccb_amount = 100_001;

    sign_and_settle_maturity(env, deal, deal.fidc, terms, 1);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn a_deposit_under_another_settlement_contract_is_not_a_repayment() {
    let (env, deal, _terms) = setup_originated();
    mature(env, deal);
    utils::mint_money(env, deal, deal.debtor, utils::debtor_shortfall_at_maturity);
    deposit_repayment(env, deal, deal.minter, repayment_amount);

    claim(env, deal, deal.fidc);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn a_deposit_in_another_money_contract_is_not_a_repayment() {
    let (mut env, deal, _terms) = setup_originated();
    mature(env, deal);
    let mut other = deal;
    other.money = utils::deploy_money(&mut env, deal.minter, deal.regulator);
    utils::open_money(env, other, true);
    let lock = utils::repayment_lock(env, deal, deal.settlement);
    env.call_private(deal.fidc, Stablecoin::at(other.money).make_repayment(repayment_amount, lock));

    claim(env, deal, deal.fidc);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn the_holder_cannot_claim_from_another_money_contract() {
    let (mut env, deal, _terms) = setup_repaid();
    let mut other = deal;
    other.money = utils::deploy_money(&mut env, deal.minter, deal.regulator);
    let mut terms = deal.maturity_terms();
    terms.loan.money = other.money;

    sign_and_settle_maturity(env, deal, deal.fidc, terms, 1);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn a_deposit_of_the_wrong_amount_cannot_be_claimed() {
    let (env, deal, _terms) = setup_originated();
    mature(env, deal);
    utils::mint_money(env, deal, deal.debtor, utils::debtor_shortfall_at_maturity);
    deposit_repayment(env, deal, deal.settlement, 99_999);

    claim(env, deal, deal.fidc);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_holder_cannot_claim() {
    let (env, deal, _terms) = setup_repaid();
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze(deal.fidc));

    claim(env, deal, deal.fidc);
}

#[test]
unconstrained fn the_debtor_learns_nothing_of_the_claim() {
    let (env, deal, _terms) = setup_repaid();

    claim(env, deal, deal.fidc);

    assert_eq(utils::money_balance(env, deal, deal.fidc), fidc_funds - price + repayment_amount);
    assert_eq(private_events_received_by::<Transfer>(deal.money, deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<DepositReleased>(deal.money, deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<TransferSingle>(deal.ccb, deal.debtor).len(), 0);
}

#[test]
unconstrained fn the_regulator_is_told_of_the_repayment_and_the_claim() {
    let (env, deal, terms) = setup_repaid();
    let lock = repayment_lock(env, deal, deal.settlement);

    claim(env, deal, deal.fidc);

    let deposits = private_events_received_by::<Deposit>(deal.money, deal.regulator);
    assert(was_received(deposits, Deposit { from: deal.debtor, amount: 100_000, lock }));
    let releases = private_events_received_by::<DepositReleased>(deal.money, deal.regulator);
    assert(was_received(releases, DepositReleased { to: deal.fidc, amount: 100_000, lock }));
    let ccb_moves = private_events_received_by::<TransferSingle>(deal.ccb, deal.regulator);
    assert(was_received(
        ccb_moves,
        TransferSingle { from: deal.fidc, to: AztecAddress::zero(), id: terms.loan.token_id(), amount: 100_000 },
    ));
}

#[test(should_fail_with = "The CCB has not matured")]
unconstrained fn claim_fails_before_the_maturity_date() {
    let (env, deal, _terms) = setup_originated();
    utils::repay_early(env, deal);

    claim(env, deal, deal.fidc);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_holder_cannot_claim_early_with_an_earlier_maturity() {
    let (env, deal, _terms) = setup_originated();
    utils::repay_early(env, deal);
    let mut terms = deal.maturity_terms();
    terms.loan.maturity = env.last_block_timestamp() - 1;

    sign_and_settle_maturity(env, deal, deal.fidc, terms, 1);
}

#[test]
unconstrained fn the_debtor_can_deposit_before_the_maturity_date() {
    let (env, deal, _terms) = setup_originated();
    utils::repay_early(env, deal);
    assert_eq(utils::money_balance(env, deal, deal.debtor), 0);
    mature(env, deal);

    claim(env, deal, deal.fidc);

    assert_eq(utils::money_balance(env, deal, deal.fidc), fidc_funds - price + repayment_amount);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_ccb_asset_freeze_blocks_maturity_redemption() {
    let (env, deal, terms) = setup_repaid();
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze_asset(terms.loan.token_id()));
    claim(env, deal, deal.fidc);
}

#[test]
unconstrained fn a_ccb_is_redeemed_at_maturity_after_its_asset_freeze_ends() {
    let (env, deal, terms) = setup_repaid();
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze_asset(terms.loan.token_id()));
    env.call_private(deal.regulator, CCB::at(deal.ccb).unfreeze_asset(terms.loan.token_id()));
    claim(env, deal, deal.fidc);
    assert_eq(ccb_balance(env, deal, terms, deal.fidc), 0);
    assert_eq(utils::money_balance(env, deal, deal.fidc), fidc_funds - price + repayment_amount);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_money_pause_blocks_release_of_a_previously_deposited_repayment() {
    let (env, deal, _terms) = setup_repaid();
    env.call_private(deal.regulator, Stablecoin::at(deal.money).freeze_contract());
    claim(env, deal, deal.fidc);
}
