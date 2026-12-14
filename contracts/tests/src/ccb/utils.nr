use ccb::{CCB, loan_terms::LoanTerms};
use compressed_string::FieldCompressedString;
use aztec::{
    protocol::{address::AztecAddress, traits::FromField},
    test::helpers::test_environment::TestEnvironment,
};

pub use crate::common::{mint_amount, Parties};
use crate::common::{create_accounts, more_notes_than_one_call_spends};

pub global placeholder_maturity: u64 = 2_000_000_000;

pub global placeholder_money: AztecAddress = AztecAddress::from_field(0x3a);

pub fn loan(parties: Parties, salt: Field, amount: u128) -> LoanTerms {
    LoanTerms {
        debtor: parties.alice,
        money: placeholder_money,
        repayment_amount: amount,
        maturity: placeholder_maturity,
        salt,
    }
}

pub fn token_id(parties: Parties) -> Field {
    loan(parties, 7, mint_amount).token_id()
}

pub fn other_token_id(parties: Parties) -> Field {
    loan(parties, 8, 300).token_id()
}

pub unconstrained fn setup() -> (TestEnvironment, Parties) {
    let mut env = TestEnvironment::new();
    let mut parties = create_accounts(&mut env);

    parties.token = env.deploy("@ccb/CCB").with_public_initializer(
        parties.minter,
        CCB::interface().constructor(
            FieldCompressedString::from_string("CCB0000000000000000000000000000"),
            FieldCompressedString::from_string("CCB0000000000000000000000000000"),
            parties.regulator,
        ),
    );

    env.call_private(parties.regulator, CCB::at(parties.token).publish_regulator_keys());

    (env, parties)
}

pub unconstrained fn setup_registered() -> (TestEnvironment, Parties) {
    let (env, parties) = setup();
    register(env, parties, parties.alice);
    register(env, parties, parties.bob);
    mint(env, parties, parties.alice);
    (env, parties)
}

pub unconstrained fn setup_with_more_notes_than_one_call_spends() -> (TestEnvironment, Parties) {
    let (env, parties) = setup();
    register(env, parties, parties.alice);
    register(env, parties, parties.bob);
    mint(env, parties, parties.bob);
    for _ in 0..more_notes_than_one_call_spends {
        transfer(env, parties, parties.bob, parties.alice, 1_000);
    }
    (env, parties)
}

pub unconstrained fn register(env: TestEnvironment, parties: Parties, registrant: AztecAddress) {
    register_without_telling_senders(env, parties, registrant);
    remember_own_registration_id(env, parties, registrant);
}

pub unconstrained fn register_without_telling_senders(
    env: TestEnvironment,
    parties: Parties,
    registrant: AztecAddress,
) {
    env.call_private(registrant, CCB::at(parties.token).request_registration());
    let id = registration_id(env, parties, registrant);
    env.call_private(parties.regulator, CCB::at(parties.token).register(registrant, id));
}

pub unconstrained fn registration_id(env: TestEnvironment, parties: Parties, registrant: AztecAddress) -> Field {
    env.execute_utility(CCB::at(parties.token).get_registration_id(registrant))
}

pub unconstrained fn remember_registration_id(
    env: TestEnvironment,
    parties: Parties,
    account: AztecAddress,
    registration_id: Field,
) {
    env.execute_utility(CCB::at(parties.token).remember_registration_id(account, registration_id));
}

pub unconstrained fn remember_own_registration_id(env: TestEnvironment, parties: Parties, account: AztecAddress) {
    remember_registration_id(env, parties, account, registration_id(env, parties, account));
}

pub unconstrained fn mint(env: TestEnvironment, parties: Parties, to: AztecAddress) {
    let _ = mint_id(env, parties, to, 7, mint_amount);
}

pub unconstrained fn mint_id(
    env: TestEnvironment,
    parties: Parties,
    to: AztecAddress,
    salt: Field,
    amount: u128,
) -> Field {
    env.call_private(
        parties.alice,
        CCB::at(parties.token).approve_mint(placeholder_money, amount, placeholder_maturity, salt, to, parties.minter, 0),
    );
    let terms = loan(parties, salt, amount);
    env.call_private(parties.minter, CCB::at(parties.token).mint_approved(terms, to, 0));
    terms.token_id()
}

pub unconstrained fn transfer(
    env: TestEnvironment,
    parties: Parties,
    from: AztecAddress,
    to: AztecAddress,
    amount: u128,
) {
    env.call_private(
        from,
        CCB::at(parties.token).transfer_private_to_private(from, to, token_id(parties), amount, 0),
    );
}

pub unconstrained fn burn(env: TestEnvironment, parties: Parties, from: AztecAddress, amount: u128) {
    env.call_private(from, CCB::at(parties.token).burn_private(from, token_id(parties), amount, 0));
}

pub unconstrained fn force_transfer(
    env: TestEnvironment,
    parties: Parties,
    from: AztecAddress,
    to: AztecAddress,
    amount: u128,
) {
    env.call_private(
        parties.regulator,
        CCB::at(parties.token).force_transfer(from, to, token_id(parties), amount),
    );
}

pub unconstrained fn freeze(env: TestEnvironment, parties: Parties, registrant: AztecAddress) {
    env.call_private(parties.regulator, CCB::at(parties.token).freeze(registrant));
}

pub unconstrained fn unfreeze(env: TestEnvironment, parties: Parties, registrant: AztecAddress) {
    env.call_private(parties.regulator, CCB::at(parties.token).unfreeze(registrant));
}

pub unconstrained fn is_frozen(env: TestEnvironment, parties: Parties, registrant: AztecAddress) -> bool {
    env.execute_utility(CCB::at(parties.token).is_frozen(registrant))
}

pub unconstrained fn balance(env: TestEnvironment, parties: Parties, owner: AztecAddress) -> u128 {
    balance_id(env, parties, owner, token_id(parties))
}

pub unconstrained fn balance_id(env: TestEnvironment, parties: Parties, owner: AztecAddress, id: Field) -> u128 {
    env.execute_utility(CCB::at(parties.token).balance_of_private(owner, id))
}
