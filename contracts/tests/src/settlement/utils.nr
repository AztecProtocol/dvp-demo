use aztec::{
    protocol::address::AztecAddress,
    test::helpers::{authwit::add_private_authwit_from_call, test_environment::TestEnvironment},
};
use ccb::{CCB, loan_terms::LoanTerms};
use compressed_string::FieldCompressedString;
use settlement::{Settlement, terms::{MaturityTerms, OriginationTerms}};
use stablecoin::{pending_note::compute_lock, Stablecoin};

pub global fidc_funds: u128 = 1_000_000;
pub global scd_funds: u128 = 200_000;
pub global repayment_amount: u128 = 100_000;
pub global price: u128 = 95_782;
pub global loan_amount: u128 = 90_000;
pub global debtor_shortfall_at_maturity: u128 = repayment_amount - loan_amount;
pub global term_of_the_loan: u64 = 31_536_000;
pub global salt: Field = 1;

pub struct Deal {
    pub regulator: AztecAddress,
    pub minter: AztecAddress,
    pub debtor: AztecAddress,
    pub scd: AztecAddress,
    pub fidc: AztecAddress,
    pub money: AztecAddress,
    pub ccb: AztecAddress,
    pub settlement: AztecAddress,
    pub maturity: u64,
}

impl Deal {
    pub fn terms(self) -> OriginationTerms {
        OriginationTerms {
            loan: LoanTerms {
                debtor: self.debtor,
                money: self.money,
                repayment_amount,
                maturity: self.maturity,
                salt,
            },
            ccb: self.ccb,
            loan_amount,
            fidc: self.fidc,
            price,
        }
    }

    pub fn maturity_terms(self) -> MaturityTerms {
        MaturityTerms { loan: self.terms().loan, ccb: self.ccb, ccb_amount: repayment_amount }
    }
}

pub unconstrained fn setup() -> (TestEnvironment, Deal) {
    setup_with(true, false)
}

pub unconstrained fn setup_with_a_registered_regulator() -> (TestEnvironment, Deal) {
    setup_with(true, true)
}

pub unconstrained fn setup_without_the_debtors_money_registration_id() -> (TestEnvironment, Deal) {
    setup_with(false, false)
}

unconstrained fn setup_with(
    remember_the_debtors_money_registration_id: bool,
    regulator_is_a_registrant: bool,
) -> (TestEnvironment, Deal) {
    let mut env = TestEnvironment::new();
    let regulator = if regulator_is_a_registrant {
        env.create_contract_account()
    } else {
        env.create_light_account()
    };
    let minter = env.create_light_account();
    let debtor = env.create_light_account();
    let scd = env.create_contract_account();
    let fidc = env.create_contract_account();

    let money = deploy_money(&mut env, minter, regulator);
    let ccb = env.deploy("@ccb/CCB").with_public_initializer(
        minter,
        CCB::interface().constructor(
            FieldCompressedString::from_string("CCB0000000000000000000000000000"),
            FieldCompressedString::from_string("CCB0000000000000000000000000000"),
            regulator,
        ),
    );
    let settlement = deploy_settlement(&mut env);
    let maturity = env.last_block_timestamp() + term_of_the_loan;
    let deal = Deal { regulator, minter, debtor, scd, fidc, money, ccb, settlement, maturity };

    env.call_private(regulator, CCB::at(ccb).publish_regulator_keys());
    register_in_ccb(env, deal, debtor);
    register_in_ccb(env, deal, scd);
    register_in_ccb(env, deal, fidc);

    open_money(env, deal, remember_the_debtors_money_registration_id);

    if regulator_is_a_registrant {
        register_the_regulator(env, deal);
    }

    (env, deal)
}

pub unconstrained fn deploy_money(
    env: &mut TestEnvironment,
    minter: AztecAddress,
    regulator: AztecAddress,
) -> AztecAddress {
    env.deploy("@stablecoin/Stablecoin").with_public_initializer(
        minter,
        Stablecoin::interface().constructor_with_minter(
            "Stablecoin000000000000000000000",
            "STBL000000000000000000000000000",
            2,
            minter,
            regulator,
        ),
    )
}

pub unconstrained fn open_money(
    env: TestEnvironment,
    deal: Deal,
    remember_the_debtors_money_registration_id: bool,
) {
    env.call_private(deal.regulator, Stablecoin::at(deal.money).publish_regulator_keys());
    register_in_money(env, deal, deal.debtor, remember_the_debtors_money_registration_id);
    register_in_money(env, deal, deal.scd, true);
    register_in_money(env, deal, deal.fidc, true);

    mint_money(env, deal, deal.fidc, fidc_funds);
    mint_money(env, deal, deal.scd, scd_funds);
}

pub unconstrained fn deploy_settlement(env: &mut TestEnvironment) -> AztecAddress {
    env.deploy("@settlement/Settlement").without_initializer()
}

pub unconstrained fn register_in_money(env: TestEnvironment, deal: Deal, registrant: AztecAddress, remember: bool) {
    let money = Stablecoin::at(deal.money);
    env.call_private(registrant, money.request_registration());
    let id = env.execute_utility(money.get_registration_id(registrant));
    env.call_private(deal.regulator, money.register(registrant, id));
    if remember {
        env.execute_utility(money.remember_registration_id(registrant, id));
    }
}

pub unconstrained fn register_in_ccb(env: TestEnvironment, deal: Deal, registrant: AztecAddress) {
    let ccb = CCB::at(deal.ccb);
    env.call_private(registrant, ccb.request_registration());
    let id = env.execute_utility(ccb.get_registration_id(registrant));
    env.call_private(deal.regulator, ccb.register(registrant, id));
    env.execute_utility(ccb.remember_registration_id(registrant, id));
}

unconstrained fn register_the_regulator(env: TestEnvironment, deal: Deal) {
    let money = Stablecoin::at(deal.money);
    env.call_private(deal.regulator, money.request_registration());
    let money_id = env.execute_utility(money.get_registration_id(deal.regulator));
    env.call_private(deal.regulator, money.register(deal.regulator, money_id));

    let ccb = CCB::at(deal.ccb);
    env.call_private(deal.regulator, ccb.request_registration());
    let ccb_id = env.execute_utility(ccb.get_registration_id(deal.regulator));
    env.call_private(deal.regulator, ccb.register(deal.regulator, ccb_id));
}

pub unconstrained fn mint_money(env: TestEnvironment, deal: Deal, to: AztecAddress, amount: u128) {
    env.call_private(deal.minter, Stablecoin::at(deal.money).mint_to_private(to, amount));
}

pub unconstrained fn approve(env: TestEnvironment, deal: Deal, terms: OriginationTerms) {
    env.call_private(
        deal.debtor,
        CCB::at(terms.ccb).approve_mint(
            terms.loan.money,
            terms.loan.repayment_amount,
            terms.loan.maturity,
            terms.loan.salt,
            deal.scd,
            deal.settlement,
            terms.debtor_deal_hash(),
        ),
    );
}

pub fn lock(deal: Deal, terms: OriginationTerms) -> Field {
    compute_lock(deal.settlement, terms.fidc_deal_hash())
}

pub unconstrained fn set_aside(env: TestEnvironment, deal: Deal, terms: OriginationTerms) {
    env.call_private(
        deal.fidc,
        Stablecoin::at(deal.money).set_aside(deal.scd, terms.price, lock(deal, terms)),
    );
}

pub unconstrained fn cancel(env: TestEnvironment, deal: Deal, terms: OriginationTerms) {
    env.call_private(
        deal.fidc,
        Stablecoin::at(deal.money).cancel(deal.scd, terms.price, lock(deal, terms)),
    );
}

pub unconstrained fn sign_and_settle(env: TestEnvironment, deal: Deal, terms: OriginationTerms, nonce: Field) {
    sign_and_settle_as(env, deal, terms, nonce, deal.scd);
}

pub unconstrained fn sign_and_settle_as(
    env: TestEnvironment,
    deal: Deal,
    terms: OriginationTerms,
    nonce: Field,
    taker: AztecAddress,
) {
    authorize_origination(env, deal, terms, nonce, taker);
    env.call_private(taker, Settlement::at(deal.settlement).settle_origination(terms, nonce));
}

pub unconstrained fn authorize_origination(
    env: TestEnvironment, deal: Deal, terms: OriginationTerms, nonce: Field, taker: AztecAddress,
) {
    add_private_authwit_from_call(
        env,
        taker,
        deal.settlement,
        Stablecoin::at(terms.loan.money).transfer_private_to_private(
            taker,
            terms.loan.debtor,
            terms.loan_amount,
            nonce,
        ),
    );
    add_private_authwit_from_call(
        env,
        taker,
        deal.settlement,
        CCB::at(terms.ccb).transfer_private_to_private(
            taker,
            terms.fidc,
            terms.loan.token_id(),
            terms.loan.repayment_amount,
            nonce,
        ),
    );
}

pub unconstrained fn originate(env: TestEnvironment, deal: Deal) -> OriginationTerms {
    let terms = deal.terms();
    approve(env, deal, terms);
    set_aside(env, deal, terms);
    sign_and_settle(env, deal, terms, 1);
    terms
}

pub unconstrained fn mature(env: TestEnvironment, deal: Deal) {
    env.mine_block_at(deal.maturity);
}

pub unconstrained fn repay(env: TestEnvironment, deal: Deal) {
    mature(env, deal);
    repay_early(env, deal);
}

pub unconstrained fn repay_early(env: TestEnvironment, deal: Deal) {
    mint_money(env, deal, deal.debtor, debtor_shortfall_at_maturity);
    deposit_repayment(env, deal, deal.settlement, repayment_amount);
}

pub unconstrained fn deposit_repayment(env: TestEnvironment, deal: Deal, releaser: AztecAddress, amount: u128) {
    env.call_private(deal.debtor, Stablecoin::at(deal.money).make_repayment(amount, repayment_lock(env, deal, releaser)));
}

pub unconstrained fn repayment_lock(env: TestEnvironment, deal: Deal, releaser: AztecAddress) -> Field {
    let loan = deal.terms().loan;
    let repaid_ccb_hash = env.execute_utility(Settlement::at(deal.settlement).repaid_ccb_hash(deal.ccb, loan));
    env.execute_utility(Stablecoin::at(deal.money).lock_for(releaser, repaid_ccb_hash))
}

pub unconstrained fn sign_and_settle_maturity(
    env: TestEnvironment,
    deal: Deal,
    holder: AztecAddress,
    terms: MaturityTerms,
    nonce: Field,
) {
    add_private_authwit_from_call(
        env,
        holder,
        deal.settlement,
        CCB::at(terms.ccb).burn_private(holder, terms.loan.token_id(), terms.ccb_amount, nonce),
    );
    env.call_private(holder, Settlement::at(deal.settlement).settle_maturity(terms, nonce));
}

pub unconstrained fn money_balance(env: TestEnvironment, deal: Deal, owner: AztecAddress) -> u128 {
    env.execute_utility(Stablecoin::at(deal.money).balance_of_private(owner))
}

pub unconstrained fn ccb_balance(
    env: TestEnvironment,
    deal: Deal,
    terms: OriginationTerms,
    owner: AztecAddress,
) -> u128 {
    env.execute_utility(CCB::at(deal.ccb).balance_of_private(owner, terms.loan.token_id()))
}

pub unconstrained fn pending(env: TestEnvironment, deal: Deal) -> u128 {
    env.execute_utility(Stablecoin::at(deal.money).pending_amount(deal.fidc, deal.scd))
}
