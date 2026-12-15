use crate::events::{private_events_received_by, was_received};
use crate::lending::utils::{
    self, advance, ccb_of, commitment_left, fidc_money_after_origination, lender_commitment, money_of, held,
    sign_and_pledge, sign_and_pledge_as,
};
use crate::settlement::utils::{mature, repay, repayment_amount, sign_and_settle_maturity};
use aztec::test::helpers::test_environment::PrivateContextOptions;
use ccb::CCB::{self, Held};
use lending::{Lending::Pledged, terms::limit_to_before_maturity};
use stablecoin::{pending_note::compute_lock, Stablecoin};

#[test]
unconstrained fn the_fidc_pledges_the_whole_ccb_and_receives_the_advance() {
    let (env, pledge) = utils::setup_with_a_commitment();

    sign_and_pledge(env, pledge);

    assert_eq(ccb_of(env, pledge, pledge.deal.fidc), 0);
    assert_eq(held(env, pledge), repayment_amount);
    assert_eq(money_of(env, pledge, pledge.deal.fidc), fidc_money_after_origination + 80_000);
}

#[test]
unconstrained fn the_advance_comes_out_of_the_lenders_commitment() {
    let (env, pledge) = utils::setup_with_a_commitment();

    sign_and_pledge(env, pledge);

    assert_eq(commitment_left(env, pledge), 200_000 - 80_000);
    assert_eq(money_of(env, pledge, pledge.lender), 0);
    assert_eq(ccb_of(env, pledge, pledge.lender), 0);
}

#[test]
unconstrained fn the_advance_is_less_than_the_face_value_of_the_ccb() {
    let (_env, pledge) = utils::setup_with_a_commitment();

    assert_eq(pledge.terms().advance(), advance);
    assert(advance < repayment_amount);
}

#[test]
unconstrained fn a_second_pledge_draws_from_what_is_left_of_the_commitment() {
    let (env, pledge) = utils::setup_with_a_commitment();
    let second = utils::originate_a_second_ccb(env, pledge);
    let mut second_terms = pledge.terms();
    second_terms.loan = second.loan;

    sign_and_pledge(env, pledge);
    sign_and_pledge_as(env, pledge, second_terms, lender_commitment - advance, 2, pledge.deal.fidc);

    assert_eq(commitment_left(env, pledge), 200_000 - 2 * 80_000);
    assert_eq(
        env.execute_utility(CCB::at(pledge.deal.ccb).held_amount(pledge.deal.fidc, second.loan.token_id())),
        repayment_amount,
    );
}

#[test(should_fail_with = "Insufficient allowance")]
unconstrained fn a_pledge_fails_when_the_commitment_does_not_cover_the_advance() {
    let (env, pledge) = utils::setup_with_a_commitment();
    let second = utils::originate_a_second_ccb(env, pledge);
    let mut second_terms = pledge.terms();
    second_terms.loan = second.loan;
    env.call_private(
        pledge.lender,
        Stablecoin::at(pledge.deal.money).cancel_allowance(pledge.deal.fidc, lender_commitment, pledge.commitment_lock()),
    );
    env.call_private(
        pledge.lender,
        Stablecoin::at(pledge.deal.money).set_allowance(pledge.deal.fidc, advance + 1, pledge.commitment_lock()),
    );
    sign_and_pledge_as(env, pledge, pledge.terms(), advance + 1, 1, pledge.deal.fidc);

    sign_and_pledge_as(env, pledge, second_terms, 1, 2, pledge.deal.fidc);
}

#[test]
unconstrained fn the_lender_is_sent_the_loan_terms_and_the_lending_authority_is_not() {
    let (env, pledge) = utils::setup_with_a_commitment();
    let loan = pledge.terms().loan;

    sign_and_pledge(env, pledge);

    let sent = Pledged {
        pledger: pledge.deal.fidc,
        lender: pledge.lender,
        ccb: pledge.deal.ccb,
        debtor: loan.debtor,
        money: loan.money,
        repayment_amount: loan.repayment_amount,
        maturity: loan.maturity,
        salt: loan.salt,
    };
    let to_the_lender = private_events_received_by::<Pledged>(pledge.lending, pledge.lender);
    assert_eq(to_the_lender.len(), 1);
    assert(was_received(to_the_lender, sent));
    assert_eq(private_events_received_by::<Pledged>(pledge.lending, pledge.lending_authority).len(), 0);
}

#[test]
unconstrained fn the_regulator_of_the_ccb_contract_is_told_of_a_hold_and_not_of_the_lender_or_of_the_terms() {
    let (env, pledge) = utils::setup_with_a_commitment();

    sign_and_pledge(env, pledge);

    let sent = Held {
        holder: pledge.deal.fidc,
        custodian: pledge.lending,
        id: pledge.token_id(),
        amount: repayment_amount,
        lock: pledge.hold_lock(),
    };
    let to_the_regulator = private_events_received_by::<Held>(pledge.deal.ccb, pledge.deal.regulator);
    assert_eq(to_the_regulator.len(), 1);
    assert(was_received(to_the_regulator, sent));
    assert_eq(private_events_received_by::<Pledged>(pledge.lending, pledge.deal.regulator).len(), 0);
    assert_eq(private_events_received_by::<Held>(pledge.deal.ccb, pledge.lender).len(), 0);
}

#[test]
unconstrained fn the_debtor_and_the_scd_are_sent_nothing_of_a_pledge() {
    let (env, pledge) = utils::setup_with_a_commitment();

    sign_and_pledge(env, pledge);

    assert_eq(private_events_received_by::<Pledged>(pledge.lending, pledge.deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<Pledged>(pledge.lending, pledge.deal.scd).len(), 0);
    assert_eq(private_events_received_by::<Held>(pledge.deal.ccb, pledge.deal.debtor).len(), 0);
    assert_eq(private_events_received_by::<Held>(pledge.deal.ccb, pledge.deal.scd).len(), 0);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_pledged_ccb_cannot_be_transferred() {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);

    env.call_private(
        pledge.deal.fidc,
        CCB::at(pledge.deal.ccb).transfer_private_to_private(
            pledge.deal.fidc,
            pledge.deal.scd,
            pledge.token_id(),
            repayment_amount,
            0,
        ),
    );
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_pledged_ccb_cannot_be_pledged_again() {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);

    sign_and_pledge_as(env, pledge, pledge.terms(), lender_commitment - advance, 2, pledge.deal.fidc);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn the_repayment_of_a_pledged_ccb_cannot_be_claimed() {
    let (env, pledge) = utils::setup_with_a_commitment();
    sign_and_pledge(env, pledge);
    repay(env, pledge.deal);

    sign_and_settle_maturity(env, pledge.deal, pledge.deal.fidc, pledge.deal.maturity_terms(), 1);
}

#[test(should_fail_with = "Balance too low")]
unconstrained fn a_party_that_does_not_hold_the_ccb_cannot_pledge_it() {
    let (env, pledge) = utils::setup_with_a_commitment();

    sign_and_pledge_as(env, pledge, pledge.terms(), lender_commitment, 1, pledge.deal.scd);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn the_commitment_pays_an_advance_to_the_fidc_only() {
    let (env, pledge) = utils::setup_with_a_commitment();
    env.call_private(
        pledge.deal.fidc,
        CCB::at(pledge.deal.ccb).transfer_private_to_private(
            pledge.deal.fidc,
            pledge.deal.scd,
            pledge.token_id(),
            repayment_amount,
            0,
        ),
    );

    sign_and_pledge_as(env, pledge, pledge.terms(), lender_commitment, 1, pledge.deal.scd);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn a_commitment_for_another_ccb_contract_pays_no_advance() {
    let (env, pledge) = utils::setup_without_a_commitment();
    utils::commit(env, pledge, compute_lock(pledge.lending, utils::criteria_of_another_ccb_contract(pledge)));

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn a_commitment_under_the_lock_of_another_contract_pays_no_advance() {
    let (env, pledge) = utils::setup_without_a_commitment();
    utils::commit(env, pledge, compute_lock(pledge.deal.settlement, pledge.terms().criteria(utils::fee)));

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn a_pledge_with_a_lower_fee_than_the_lender_committed_for_draws_no_advance() {
    let (env, pledge) = utils::setup_with_a_commitment();

    utils::sign_and_pledge_for_a_fee(
        env,
        pledge,
        pledge.terms(),
        utils::fee - 1,
        lender_commitment,
        1,
        pledge.deal.fidc,
    );
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn a_pledge_with_no_fee_draws_no_advance_from_a_commitment_for_a_fee() {
    let (env, pledge) = utils::setup_with_a_commitment();

    utils::sign_and_pledge_for_a_fee(env, pledge, pledge.terms(), 0, lender_commitment, 1, pledge.deal.fidc);
}

#[test(should_fail_with = "No matching Pending Note")]
unconstrained fn a_pledge_fails_without_a_commitment() {
    let (env, pledge) = utils::setup_without_a_commitment();

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "The CCB has matured")]
unconstrained fn a_ccb_cannot_be_pledged_at_its_maturity_date() {
    let (env, pledge) = utils::setup_with_a_commitment();
    mature(env, pledge.deal);

    sign_and_pledge(env, pledge);
}

#[test]
unconstrained fn a_pledge_that_is_proved_before_the_maturity_date_expires_before_it() {
    let (env, pledge) = utils::setup_with_a_commitment();

    let (now, expiry) = env.private_context_opts(
        PrivateContextOptions::new().at_contract_address(pledge.lending),
        |context| {
            let now = context.get_anchor_block_header().timestamp();
            limit_to_before_maturity(context, now + 100);
            (now, (*context).finish().expiration_timestamp)
        },
    );

    assert_eq(expiry, now + 99);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_fidc_cannot_pledge() {
    let (env, pledge) = utils::setup_with_a_commitment();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze(pledge.deal.fidc));

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_frozen_ccb_cannot_be_pledged() {
    let (env, pledge) = utils::setup_with_a_commitment();
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).freeze_asset(pledge.token_id()));

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn no_advance_is_paid_while_the_money_contract_is_frozen() {
    let (env, pledge) = utils::setup_with_a_commitment();
    env.call_private(pledge.deal.regulator, Stablecoin::at(pledge.deal.money).freeze_contract());

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn a_ccb_cannot_be_pledged_to_a_lender_that_is_not_registered_in_the_ccb_contract() {
    let (env, pledge) = utils::setup_with_a_lender_outside_the_ccb_contract();
    utils::commit(env, pledge, pledge.commitment_lock());
    let ccb = CCB::at(pledge.deal.ccb);
    let id = env.execute_utility(ccb.get_registration_id(pledge.lender));
    env.execute_utility(ccb.remember_registration_id(pledge.lender, id));

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "Not an approved custodian")]
unconstrained fn a_ccb_cannot_be_pledged_before_the_regulator_of_the_ccb_contract_approves_the_lending_contract() {
    let (env, pledge) = utils::setup_with_a_lending_contract_that_is_no_custodian();
    crate::settlement::utils::register_in_ccb(env, pledge.deal, pledge.lender);
    utils::commit(env, pledge, pledge.commitment_lock());

    sign_and_pledge(env, pledge);
}

#[test(should_fail_with = "Not an approved custodian")]
unconstrained fn a_ccb_cannot_be_pledged_after_the_approval_of_the_lending_contract_is_revoked() {
    let (env, pledge) = utils::setup_with_a_commitment();
    utils::revoke_as_custodian(env, pledge);

    sign_and_pledge(env, pledge);
}
