use crate::settlement::utils::{self, Deal};
use aztec::test::helpers::test_environment::TestEnvironment;
use settlement::{Settlement, terms::{forward_criteria, OriginationTerms}};
use stablecoin::{Stablecoin, pending_note::compute_lock};

unconstrained fn commitment() -> (TestEnvironment, Deal, OriginationTerms, Field) {
    let (env, deal) = utils::setup();
    let mut terms = deal.terms();
    terms.price = terms.loan.repayment_amount * 100 / 109;
    let lock = compute_lock(deal.settlement, forward_criteria(deal.ccb, deal.money, terms.loan_amount, terms.loan.repayment_amount));
    env.call_private(deal.fidc, Stablecoin::at(deal.money).set_allowance(deal.scd, 2 * terms.price, lock));
    (env, deal, terms, lock)
}

unconstrained fn draw(env: TestEnvironment, deal: Deal, terms: OriginationTerms, remaining: u128, nonce: Field) {
    utils::approve(env, deal, terms);
    utils::authorize_origination(env, deal, terms, nonce, deal.scd);
    env.call_private(deal.scd, Settlement::at(deal.settlement).settle_forward(terms, remaining, nonce));
}

#[test]
unconstrained fn two_loans_exhaust_one_commitment() {
    let (env, deal, mut terms, lock) = commitment();
    let money = Stablecoin::at(deal.money);
    draw(env, deal, terms, 2 * terms.price, 1);
    assert_eq(env.execute_utility(money.allowance_left(deal.fidc, deal.scd, lock)), terms.price);
    terms.loan.salt += 1;
    draw(env, deal, terms, terms.price, 2);
    assert_eq(env.execute_utility(money.allowance_left(deal.fidc, deal.scd, lock)), 0);
    assert_eq(utils::money_balance(env, deal, deal.debtor), terms.loan_amount * 2);
    assert_eq(utils::ccb_balance(env, deal, terms, deal.fidc), terms.loan.repayment_amount);
}

#[test(should_fail_with = "Wrong forward price")]
unconstrained fn forward_checks_the_discounted_price() {
    let (env, deal, mut terms, _) = commitment();
    let remaining = 2 * terms.price;
    terms.price += 1;
    draw(env, deal, terms, remaining, 1);
}

#[test]
unconstrained fn cancel_returns_only_unspent_commitment() {
    let (env, deal, terms, lock) = commitment();
    draw(env, deal, terms, 2 * terms.price, 1);
    env.call_private(deal.fidc, Stablecoin::at(deal.money).cancel_allowance(deal.scd, terms.price, lock));
    assert_eq(utils::money_balance(env, deal, deal.fidc), utils::fidc_funds - terms.price);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_contract_pause_blocks_drawdown_of_an_existing_allowance() {
    let (env, deal, terms, _) = commitment();
    env.call_private(deal.regulator, Stablecoin::at(deal.money).freeze_contract());
    draw(env, deal, terms, 2 * terms.price, 1);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn the_scd_pays_the_debtor_from_money_it_held_before_the_settle() {
    let (env, deal, terms, _) = commitment();
    let all_but_one_short_of_the_loan = utils::scd_funds - terms.loan_amount + 1;
    env.call_private(
        deal.scd,
        Stablecoin::at(deal.money).transfer_private_to_private(deal.scd, deal.fidc, all_but_one_short_of_the_loan, 0),
    );
    draw(env, deal, terms, 2 * terms.price, 1);
}
