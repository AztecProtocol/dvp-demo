use aztec::{protocol::address::AztecAddress, test::helpers::test_environment::TestEnvironment};
use ccb::{CCB, CCB::{MintApproved, TransferSingle}, loan_terms::LoanTerms};
use crate::ccb::utils::{self, Parties, placeholder_maturity, placeholder_money};
use crate::events::{private_events_received_by, was_received};

global amount: u128 = 100_000;
global salt: Field = 1;

unconstrained fn setup_registered() -> (TestEnvironment, Parties) {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::register(env, parties, parties.bob);
    (env, parties)
}

unconstrained fn approve(env: TestEnvironment, parties: Parties, debtor: AztecAddress) {
    env.call_private(
        debtor,
        CCB::at(parties.token).approve_mint(placeholder_money, amount, placeholder_maturity, salt, parties.bob, parties.minter, 0),
    );
}

unconstrained fn mint_approved(env: TestEnvironment, parties: Parties, settlement: AztecAddress, loan: LoanTerms) {
    env.call_private(settlement, CCB::at(parties.token).mint_approved(loan, parties.bob, 0));
}

unconstrained fn withdraw(env: TestEnvironment, parties: Parties) {
    env.call_private(
        parties.alice,
        CCB::at(parties.token).withdraw_approval(placeholder_money, amount, placeholder_maturity, salt),
    );
}

fn loan(parties: Parties) -> LoanTerms {
    utils::loan(parties, salt, amount)
}

#[test]
unconstrained fn an_approved_mint_creates_as_many_units_as_the_repayment_amount() {
    let (env, parties) = setup_registered();

    let id = utils::mint_id(env, parties, parties.bob, salt, amount);

    assert_eq(utils::balance_id(env, parties, parties.bob, id), amount);
}

#[test]
unconstrained fn the_token_id_is_the_hash_of_the_loan_terms() {
    let (env, parties) = utils::setup();
    let loan = loan(parties);
    let id = loan.token_id();

    assert_eq(env.execute_utility(CCB::at(parties.token).token_id_of(loan)), id);
    let mut changed = loan;
    changed.debtor = parties.bob;
    assert(changed.token_id() != id);
    changed = loan;
    changed.money = parties.token;
    assert(changed.token_id() != id);
    changed = loan;
    changed.repayment_amount = amount + 1;
    assert(changed.token_id() != id);
    changed = loan;
    changed.maturity = placeholder_maturity + 1;
    assert(changed.token_id() != id);
    changed = loan;
    changed.salt = salt + 1;
    assert(changed.token_id() != id);
}

#[test]
unconstrained fn approval_mints_nothing() {
    let (env, parties) = setup_registered();

    approve(env, parties, parties.alice);

    assert_eq(utils::balance_id(env, parties, parties.bob, loan(parties).token_id()), 0);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn mint_fails_without_an_approval() {
    let (env, parties) = setup_registered();

    mint_approved(env, parties, parties.minter, loan(parties));
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn mint_fails_for_another_settlement_contract() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);

    mint_approved(env, parties, parties.bob, loan(parties));
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn mint_fails_for_another_recipient() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);

    env.call_private(
        parties.minter,
        CCB::at(parties.token).mint_approved(loan(parties), parties.alice, 0),
    );
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn mint_fails_under_another_deal_hash() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);

    env.call_private(
        parties.minter,
        CCB::at(parties.token).mint_approved(loan(parties), parties.bob, 1),
    );
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn mint_fails_for_another_repayment_amount() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);

    mint_approved(env, parties, parties.minter, utils::loan(parties, salt, amount + 1));
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn nobody_can_approve_in_the_name_of_another_debtor() {
    let (env, parties) = setup_registered();

    approve(env, parties, parties.bob);

    mint_approved(env, parties, parties.minter, loan(parties));
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn a_ccb_cannot_be_minted_twice() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);
    mint_approved(env, parties, parties.minter, loan(parties));

    mint_approved(env, parties, parties.minter, loan(parties));
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn mint_fails_after_the_debtor_withdraws_the_approval() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);
    withdraw(env, parties);

    mint_approved(env, parties, parties.minter, loan(parties));
}

#[test(should_fail_with = "duplicate nullifiers")]
unconstrained fn withdraw_fails_after_the_mint() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);
    mint_approved(env, parties, parties.minter, loan(parties));

    withdraw(env, parties);
}

#[test]
unconstrained fn nobody_else_can_withdraw_a_debtors_approval() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);
    env.call_private(parties.bob, CCB::at(parties.token).withdraw_approval(placeholder_money, amount, placeholder_maturity, salt));

    mint_approved(env, parties, parties.minter, loan(parties));

    assert_eq(utils::balance_id(env, parties, parties.bob, loan(parties).token_id()), amount);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_debtor_cannot_withdraw_an_approval() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);
    utils::freeze(env, parties, parties.alice);

    withdraw(env, parties);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_debtor_cannot_approve() {
    let (env, parties) = setup_registered();
    utils::freeze(env, parties, parties.alice);

    approve(env, parties, parties.alice);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn an_account_that_is_not_registered_cannot_approve() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.bob);

    approve(env, parties, parties.alice);
}

#[test(should_fail_with = "unknown nullifier")]
unconstrained fn mint_fails_to_a_recipient_who_is_not_registered() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::remember_own_registration_id(env, parties, parties.bob);
    approve(env, parties, parties.alice);

    mint_approved(env, parties, parties.minter, loan(parties));
}

#[test]
unconstrained fn the_recipient_and_the_regulator_are_told_of_an_approval() {
    let (env, parties) = setup_registered();
    approve(env, parties, parties.alice);
    mint_approved(env, parties, parties.minter, loan(parties));

    let approval = MintApproved {
        debtor: parties.alice,
        money: placeholder_money,
        repayment_amount: amount,
        maturity: placeholder_maturity,
        salt,
        recipient: parties.bob,
        settlement: parties.minter,
    };
    let bob_events = private_events_received_by::<MintApproved>(parties.token, parties.bob);
    let regulator_events = private_events_received_by::<MintApproved>(parties.token, parties.regulator);
    assert(was_received(bob_events, approval));
    assert(was_received(regulator_events, approval));
    assert_eq(private_events_received_by::<TransferSingle>(parties.token, parties.alice).len(), 0);
}
