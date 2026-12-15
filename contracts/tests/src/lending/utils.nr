use crate::settlement::utils as deals;
use crate::settlement::utils::Deal;
use aztec::{
    protocol::address::AztecAddress,
    test::helpers::{authwit::add_private_authwit_from_call, test_environment::TestEnvironment},
};
use ccb::{CCB, hold_note::compute_hold_lock};
use lending::{Lending, loan_note::Loan, terms::{lending_criteria, PledgeTerms}};
use settlement::terms::OriginationTerms;
use stablecoin::{pending_note::compute_lock, Stablecoin};

pub global lender_commitment: u128 = 200_000;
pub global advance: u128 = 80_000;
pub global fee: u128 = 800;
pub global redemption: u128 = advance + fee;
pub global fidc_money_after_origination: u128 = deals::fidc_funds - deals::price;

pub struct Pledge {
    pub deal: Deal,
    pub lender: AztecAddress,
    pub lending: AztecAddress,
    pub lending_authority: AztecAddress,
}

impl Pledge {
    pub fn terms(self) -> PledgeTerms {
        PledgeTerms { loan: self.deal.terms().loan, ccb: self.deal.ccb, lender: self.lender }
    }

    pub fn commitment_lock(self) -> Field {
        compute_lock(self.lending, self.terms().criteria(fee))
    }

    pub fn hold_lock(self) -> Field {
        compute_hold_lock(self.lending, self.terms().pledge_hash_for_the_advance(fee))
    }

    pub fn token_id(self) -> Field {
        self.deal.terms().loan.token_id()
    }
}

pub unconstrained fn setup_with_a_commitment() -> (TestEnvironment, Pledge) {
    let (env, pledge) = setup_without_a_commitment();
    commit(env, pledge, pledge.commitment_lock());
    (env, pledge)
}

pub unconstrained fn setup_without_a_commitment() -> (TestEnvironment, Pledge) {
    let (env, pledge) = setup_with_a_lender_outside_the_ccb_contract();
    deals::register_in_ccb(env, pledge.deal, pledge.lender);
    (env, pledge)
}

pub unconstrained fn setup_with_a_lender_outside_the_ccb_contract() -> (TestEnvironment, Pledge) {
    let (env, pledge) = setup_with_a_lending_contract_that_is_no_custodian();
    approve_as_custodian(env, pledge);
    (env, pledge)
}

pub unconstrained fn approve_as_custodian(env: TestEnvironment, pledge: Pledge) {
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).approve_custodian(pledge.lending));
}

pub unconstrained fn revoke_as_custodian(env: TestEnvironment, pledge: Pledge) {
    env.call_private(pledge.deal.regulator, CCB::at(pledge.deal.ccb).revoke_custodian(pledge.lending));
}

pub unconstrained fn setup_with_a_lending_contract_that_is_no_custodian() -> (TestEnvironment, Pledge) {
    let (mut env, deal) = deals::setup();
    let lender = env.create_contract_account();
    let lending_authority = env.create_contract_account();
    let lending = env.deploy("@lending/Lending").with_public_initializer(
        deal.minter,
        Lending::interface().constructor(lending_authority),
    );
    let pledge = Pledge { deal, lender, lending, lending_authority };

    deals::register_in_money(env, deal, lender, true);
    deals::mint_money(env, deal, lender, lender_commitment);
    let _ = deals::originate(env, deal);

    (env, pledge)
}

pub unconstrained fn commit(env: TestEnvironment, pledge: Pledge, lock: Field) {
    env.call_private(
        pledge.lender,
        Stablecoin::at(pledge.deal.money).set_allowance(pledge.deal.fidc, lender_commitment, lock),
    );
}

pub unconstrained fn sign_and_pledge(env: TestEnvironment, pledge: Pledge) {
    sign_and_pledge_as(env, pledge, pledge.terms(), lender_commitment, 1, pledge.deal.fidc);
}

pub unconstrained fn sign_and_pledge_as(
    env: TestEnvironment,
    pledge: Pledge,
    terms: PledgeTerms,
    remaining: u128,
    nonce: Field,
    pledger: AztecAddress,
) {
    sign_and_pledge_for_a_fee(env, pledge, terms, fee, remaining, nonce, pledger);
}

pub unconstrained fn sign_and_pledge_for_a_fee(
    env: TestEnvironment,
    pledge: Pledge,
    terms: PledgeTerms,
    loan_fee: u128,
    remaining: u128,
    nonce: Field,
    pledger: AztecAddress,
) {
    add_private_authwit_from_call(
        env,
        pledger,
        pledge.lending,
        CCB::at(terms.ccb).hold(
            pledger,
            terms.loan.token_id(),
            terms.loan.repayment_amount,
            terms.pledge_hash_for_the_advance(loan_fee),
            terms.lender,
            nonce,
        ),
    );
    env.call_private(pledger, Lending::at(pledge.lending).pledge(terms, loan_fee, remaining, nonce));
}

pub unconstrained fn loan(env: TestEnvironment, pledge: Pledge) -> Loan {
    env.execute_utility(Lending::at(pledge.lending).loan_of(pledge.deal.fidc, pledge.deal.ccb, pledge.token_id()))
}

pub unconstrained fn sign_and_redeem(env: TestEnvironment, pledge: Pledge) {
    sign_and_redeem_as(env, pledge, pledge.terms(), 1, pledge.deal.fidc);
}

pub unconstrained fn sign_and_redeem_as(
    env: TestEnvironment,
    pledge: Pledge,
    terms: PledgeTerms,
    nonce: Field,
    pledger: AztecAddress,
) {
    sign_and_redeem_paying(env, pledge, terms, terms.advance() + fee, nonce, pledger);
}

pub unconstrained fn sign_and_redeem_paying(
    env: TestEnvironment,
    pledge: Pledge,
    terms: PledgeTerms,
    amount: u128,
    nonce: Field,
    pledger: AztecAddress,
) {
    add_private_authwit_from_call(
        env,
        pledger,
        pledge.lending,
        Stablecoin::at(terms.loan.money).transfer_private_to_private(
            pledger,
            terms.lender,
            amount,
            nonce,
        ),
    );
    env.call_private(pledger, Lending::at(pledge.lending).redeem(terms, nonce));
}

pub unconstrained fn claim_collateral(env: TestEnvironment, pledge: Pledge) {
    claim_collateral_as(env, pledge, pledge.terms(), pledge.lender);
}

pub unconstrained fn claim_collateral_as(
    env: TestEnvironment,
    pledge: Pledge,
    terms: PledgeTerms,
    caller: AztecAddress,
) {
    env.call_private(caller, Lending::at(pledge.lending).claim_collateral(terms, pledge.deal.fidc));
}

pub unconstrained fn held(env: TestEnvironment, pledge: Pledge) -> u128 {
    env.execute_utility(CCB::at(pledge.deal.ccb).held_amount(pledge.deal.fidc, pledge.token_id()))
}

pub unconstrained fn commitment_left(env: TestEnvironment, pledge: Pledge) -> u128 {
    env.execute_utility(Stablecoin::at(pledge.deal.money).allowance_left(
        pledge.lender,
        pledge.deal.fidc,
        pledge.commitment_lock(),
    ))
}

pub unconstrained fn ccb_of(env: TestEnvironment, pledge: Pledge, owner: AztecAddress) -> u128 {
    deals::ccb_balance(env, pledge.deal, pledge.deal.terms(), owner)
}

pub unconstrained fn money_of(env: TestEnvironment, pledge: Pledge, owner: AztecAddress) -> u128 {
    deals::money_balance(env, pledge.deal, owner)
}

pub unconstrained fn originate_a_second_ccb(env: TestEnvironment, pledge: Pledge) -> OriginationTerms {
    let mut terms = pledge.deal.terms();
    terms.loan.salt += 1;
    deals::approve(env, pledge.deal, terms);
    deals::set_aside(env, pledge.deal, terms);
    deals::sign_and_settle(env, pledge.deal, terms, 2);
    terms
}

pub fn criteria_of_another_ccb_contract(pledge: Pledge) -> Field {
    let loan = pledge.deal.terms().loan;
    lending_criteria(pledge.deal.settlement, loan.money, loan.repayment_amount, fee)
}
