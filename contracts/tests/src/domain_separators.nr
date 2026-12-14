use aztec::protocol::hash::poseidon2_hash_bytes;
use ccb::{loan_terms::{DOM_SEP__CCB_MINTED, DOM_SEP__CCB_TOKEN_ID, DOM_SEP__MINT_APPROVAL}, pledge_note::DOM_SEP__PLEDGE_LOCK};
use lending::terms::{DOM_SEP__LENDING_CRITERIA, DOM_SEP__PLEDGE_TERMS};
use settlement::terms::{DOM_SEP__DEBTOR_DEAL, DOM_SEP__FIDC_DEAL, DOM_SEP__REPAID_CCB};
use compliance::{
    registration::{
        DOM_SEP__REGISTRATION_ID_CAPSULE, DOM_SEP__REGISTRATION_MARKER, DOM_SEP__REGISTRATION_REQUEST,
        REGISTRATION_NOTES_SLOT,
    },
    regulation::{REGULATOR_ADDRESS_SLOT, REGULATOR_KEYS_SLOT},
    shared_secret::SYNCING_ACCOUNT_SLOT,
};
use stablecoin::{deposit::{DOM_SEP__DEPOSIT_CLAIMED, DOM_SEP__DEPOSIT_MARKER}, pending_note::DOM_SEP__PENDING_NOTE_LOCK};

fn derived<let N: u32>(name: str<N>) -> u32 {
    poseidon2_hash_bytes("dvp_dom_sep__".as_bytes().concat(name.as_bytes())) as u32
}

#[test]
fn each_domain_separator_and_fixed_slot_is_derived_from_its_name() {
    assert_eq(DOM_SEP__REGISTRATION_REQUEST, derived("registration_request"));
    assert_eq(DOM_SEP__REGISTRATION_MARKER, derived("registration_marker"));
    assert_eq(DOM_SEP__REGISTRATION_ID_CAPSULE, derived("registration_id_capsule"));
    assert_eq(REGISTRATION_NOTES_SLOT, derived("registration_notes_slot") as Field);
    assert_eq(REGULATOR_ADDRESS_SLOT, derived("regulator_address_slot") as Field);
    assert_eq(REGULATOR_KEYS_SLOT, derived("regulator_keys_slot") as Field);
    assert_eq(SYNCING_ACCOUNT_SLOT, derived("syncing_account_slot") as Field);
    assert_eq(DOM_SEP__PENDING_NOTE_LOCK, derived("pending_note_lock"));
    assert_eq(DOM_SEP__DEPOSIT_MARKER, derived("deposit_marker"));
    assert_eq(DOM_SEP__DEPOSIT_CLAIMED, derived("deposit_claimed"));
    assert_eq(DOM_SEP__CCB_TOKEN_ID, derived("ccb_token_id"));
    assert_eq(DOM_SEP__MINT_APPROVAL, derived("mint_approval"));
    assert_eq(DOM_SEP__CCB_MINTED, derived("ccb_minted"));
    assert_eq(DOM_SEP__DEBTOR_DEAL, derived("debtor_deal"));
    assert_eq(DOM_SEP__FIDC_DEAL, derived("fidc_deal"));
    assert_eq(DOM_SEP__REPAID_CCB, derived("repaid_ccb"));
    assert_eq(DOM_SEP__PLEDGE_LOCK, derived("pledge_lock"));
    assert_eq(DOM_SEP__PLEDGE_TERMS, derived("pledge_terms"));
    assert_eq(DOM_SEP__LENDING_CRITERIA, derived("lending_criteria"));
}
