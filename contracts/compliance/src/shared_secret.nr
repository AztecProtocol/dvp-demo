use crate::regulation;
use aztec::{
    context::PrivateContext,
    ephemeral::EphemeralArray,
    keys::{ecdh_shared_secret::derive_ecdh_shared_secret, getters::{get_nhk_app, get_public_keys}},
    messages::{
        discovery::{ComputeNoteHash, ComputeNoteNullifier, CustomMessageHandler, do_sync_state},
        processing::offchain::OffchainInboxSync,
    },
    note::utils::compute_note_nullifier,
    oracle::execution::get_utility_context,
    protocol::{address::AztecAddress, point::EmbeddedCurvePoint, scalar::Scalar},
    utils::point::point_from_x_coord,
};
use std::embedded_curve_ops::fixed_base_scalar_mul;

pub global SYNCING_ACCOUNT_SLOT: Field = 737014500;

/// The public key of the nullifier key `nhk_app`.
pub fn public_key(nhk_app: Field) -> EmbeddedCurvePoint {
    fixed_base_scalar_mul(Scalar::from_field(nhk_app))
}

fn shared_secret(nhk_app: Field, their_public_key: EmbeddedCurvePoint) -> Field {
    derive_ecdh_shared_secret(Scalar::from_field(nhk_app), their_public_key).x
}

/// The nullifier of a note that its owner and the Regulator can both nullify, and nobody else.
///
/// `owner_registration_id` is the x coordinate of the owner's public key (see `registration`). The Regulator
/// derives the shared secret from it and their own key, and anyone else from the owner's key and the Regulator's
/// public key. Both give the same nullifier, so whichever of the two spends second fails.
///
/// The caller decides the derivation. It is the Regulator's when the Regulator calls, and the owner's otherwise,
/// which includes a call under the owner's authwit.
pub fn compute_nullifier(
    context: &mut PrivateContext,
    owner: AztecAddress,
    owner_registration_id: Field,
    note_hash_for_nullification: Field,
) -> Field {
    let regulator = regulation::keys(context).read();
    let caller = context.maybe_msg_sender().unwrap_or(AztecAddress::zero());

    let (key_holder, their_public_key) = if caller == regulator.address {
        (regulator.address, point_from_x_coord(owner_registration_id).unwrap())
    } else {
        (owner, regulator.public_key)
    };
    let nhk_app = context.request_nhk_app(get_public_keys(key_holder).npk_m_hash);
    compute_note_nullifier(note_hash_for_nullification, [shared_secret(nhk_app, their_public_key)])
}

/// What a wallet computes when it receives such a note. It is `none` in a wallet that is syncing for neither the
/// owner nor the Regulator, which then skips the note.
///
/// The contract must use [`sync_remembering_account`] as its sync handler. A wallet refuses to hand over the key of
/// any account but the one it is syncing for, and that refusal aborts the sync, so this must know the account
/// before it asks for a key.
pub unconstrained fn compute_nullifier_unconstrained(
    owner: AztecAddress,
    owner_registration_id: Field,
    note_hash_for_nullification: Field,
) -> Option<Field> {
    let regulator = regulation::keys(get_utility_context()).read();
    let syncing_accounts: EphemeralArray<AztecAddress> = EphemeralArray::at(SYNCING_ACCOUNT_SLOT);

    let secret = if syncing_accounts.len() != 1 {
        Option::none()
    } else if syncing_accounts.get(0) == owner {
        let nhk_app = get_nhk_app(get_public_keys(owner).npk_m_hash);
        Option::some(shared_secret(nhk_app, regulator.public_key))
    } else if syncing_accounts.get(0) == regulator.address {
        let nhk_app = get_nhk_app(get_public_keys(regulator.address).npk_m_hash);
        point_from_x_coord(owner_registration_id).map(|owner_public_key| shared_secret(nhk_app, owner_public_key))
    } else {
        Option::none()
    };
    secret.map(|secret| compute_note_nullifier(note_hash_for_nullification, [secret]))
}

/// The sync handler of a contract whose notes use [`compute_nullifier_unconstrained`]. It records the account the
/// wallet is syncing for, where that function reads it, and then syncs as usual.
pub unconstrained fn sync_remembering_account(
    contract_address: AztecAddress,
    compute_note_hash: ComputeNoteHash,
    compute_note_nullifier: ComputeNoteNullifier,
    process_custom_message: Option<CustomMessageHandler>,
    offchain_inbox_sync: Option<OffchainInboxSync>,
    scope: AztecAddress,
) {
    // `scope` is the account the wallet is syncing for. `do_sync_state` does not pass it to the code that computes a
    // note's nullifier, so we leave it in the wallet's scratch memory at `SYNCING_ACCOUNT_SLOT`.
    // `compute_nullifier_unconstrained` reads it back from the same slot. Nothing else uses this variable. The slot
    // number is the only link between the two functions.
    let syncing_accounts: EphemeralArray<AztecAddress> = EphemeralArray::empty_at(SYNCING_ACCOUNT_SLOT);
    syncing_accounts.push(scope);

    do_sync_state(
        contract_address,
        compute_note_hash,
        compute_note_nullifier,
        process_custom_message,
        offchain_inbox_sync,
        scope,
    );
}
