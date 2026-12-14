use crate::settlement::utils::{
    self, approve, ccb_balance, Deal, fidc_funds, money_balance, originate, repay, repayment_amount, scd_funds, set_aside,
    setup_with_a_registered_regulator, sign_and_settle, sign_and_settle_maturity,
};
use crate::events::{private_events_received_by, was_received};
use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::CCB::{self, MintApproved, TransferSingle};
use settlement::terms::OriginationTerms;
use stablecoin::Stablecoin::{self, Transfer};

unconstrained fn setup_settled() -> (TestEnvironment, Deal, OriginationTerms) {
    let (env, deal) = utils::setup();
    let terms = deal.terms();
    approve(env, deal, terms);
    set_aside(env, deal, terms);
    sign_and_settle(env, deal, terms, 1);
    (env, deal, terms)
}

#[test]
unconstrained fn the_regulator_is_told_of_every_step_of_an_origination() {
    let (_env, deal, terms) = setup_settled();
    let nobody = AztecAddress::zero();
    let id = terms.loan.token_id();

    let approvals = private_events_received_by::<MintApproved>(deal.ccb, deal.regulator);
    let approval = MintApproved {
        debtor: deal.debtor,
        money: deal.money,
        repayment_amount,
        maturity: terms.loan.maturity,
        salt: terms.loan.salt,
        recipient: deal.scd,
        settlement: deal.settlement,
    };
    assert_eq(approvals.len(), 1);
    assert(was_received(approvals, approval));

    let ccb_moves = private_events_received_by::<TransferSingle>(deal.ccb, deal.regulator);
    assert_eq(ccb_moves.len(), 2);
    assert(was_received(
        ccb_moves,
        TransferSingle { from: nobody, to: deal.scd, id, amount: 100_000 },
    ));
    assert(was_received(
        ccb_moves,
        TransferSingle { from: deal.scd, to: deal.fidc, id, amount: 100_000 },
    ));

    let money_moves = private_events_received_by::<Transfer>(deal.money, deal.regulator);
    assert_eq(money_moves.len(), 4);
    assert(was_received(money_moves, Transfer { from: nobody, to: deal.fidc, amount: fidc_funds }));
    assert(was_received(money_moves, Transfer { from: nobody, to: deal.scd, amount: scd_funds }));
    assert(was_received(money_moves, Transfer { from: deal.fidc, to: deal.scd, amount: 95_782 }));
    assert(was_received(money_moves, Transfer { from: deal.scd, to: deal.debtor, amount: 90_000 }));
}

#[test]
unconstrained fn the_regulator_can_force_a_transfer_of_a_ccb_after_origination() {
    let (env, deal, terms) = setup_settled();
    let id = terms.loan.token_id();

    env.call_private(deal.regulator, CCB::at(deal.ccb).force_transfer(deal.fidc, deal.scd, id, 100_000));

    assert_eq(ccb_balance(env, deal, terms, deal.fidc), 0);
    assert_eq(ccb_balance(env, deal, terms, deal.scd), 100_000);
}

#[test]
unconstrained fn the_regulator_can_redeem_a_ccb_on_behalf_of_a_frozen_holder() {
    let (env, deal) = setup_with_a_registered_regulator();
    let terms = originate(env, deal);
    repay(env, deal);
    env.call_private(deal.regulator, CCB::at(deal.ccb).freeze(deal.fidc));

    env.call_private(
        deal.regulator,
        CCB::at(deal.ccb).force_transfer(deal.fidc, deal.regulator, terms.loan.token_id(), 100_000),
    );
    sign_and_settle_maturity(env, deal, deal.regulator, deal.maturity_terms(), 1);
    env.call_private(
        deal.regulator,
        Stablecoin::at(deal.money).transfer_private_to_private(deal.regulator, deal.fidc, 100_000, 0),
    );

    assert_eq(ccb_balance(env, deal, terms, deal.fidc), 0);
    assert_eq(money_balance(env, deal, deal.fidc), 1_004_218);
    assert_eq(money_balance(env, deal, deal.regulator), 0);
}
