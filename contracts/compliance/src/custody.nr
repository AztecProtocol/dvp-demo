//! The contracts that the Regulator lets take custody of tokens.
//!
//! A custodian is an address that can put the tokens of a holder on hold and is then the only one that can end the
//! hold. It needs no keys, so a contract can be one. The Regulator approves each custodian and can revoke it.
//!
//! The approval is not a secret. Anybody who knows the address of a custodian can compute its markers and ask a
//! node for them.
use aztec::{
    context::PrivateContext,
    protocol::{address::AztecAddress, hash::poseidon2_hash_bytes, traits::ToField},
};
use crate::{freeze_policy, regulation, switch::Switch};

global MARKER_DOMAIN: u32 = comptime { poseidon2_hash_bytes("dvp_dom_sep__custodian_marker".as_bytes()) as u32 };

// The switch is on while the custodian is approved.
fn switch_of(custodian: AztecAddress) -> Switch {
    Switch { domain: MARKER_DOMAIN, key: [custodian.to_field(), 0] }
}

/// Whether `custodian` is approved, as the node of this wallet answers.
pub unconstrained fn is_approved(custodian: AztecAddress) -> bool {
    switch_of(custodian).latest_sequence() % 2 == 1
}

/// Approves `custodian`, or revokes its approval. Fails unless the caller is the Regulator, and fails when the
/// custodian is already in that state.
pub fn set_approved(context: &mut PrivateContext, custodian: AztecAddress, approved: bool) {
    let _ = regulation::assert_caller_is_regulator(context);
    let switch = switch_of(custodian);
    // Safety: predecessor inclusion and uniqueness of the emitted successor bind the hint.
    let sequence = unsafe { switch.latest_sequence() };
    assert(((sequence + 1) % 2 == 1) == approved, "Custodian approval already set");
    switch.turn_after(context, sequence);
}

/// Proves that `custodian` is approved at the anchor block, and makes the transaction expire `MOVEMENT_LIFETIME`
/// after that block. A revocation is therefore certain to bind every hold that long after it is included.
pub fn assert_approved(context: &mut PrivateContext, custodian: AztecAddress) {
    let switch = switch_of(custodian);
    // Safety: the two historical witnesses prove the exact end of the marker prefix at this anchor.
    let sequence = unsafe { switch.latest_sequence() };
    assert(sequence % 2 == 1, "Not an approved custodian");
    switch.assert_latest(context, sequence);
    freeze_policy::limit_lifetime(context);
}
