use crate::{nullifiers, shared_secret};
use aztec::{
    context::PrivateContext,
    keys::getters::{get_nhk_app, get_public_keys},
    macros::notes::note,
    messages::delivery::MessageDelivery,
    note::{note_interface::NoteProperties, note_viewer_options::NoteViewerOptions},
    oracle::{capsules, execution::get_utility_context},
    protocol::{
        address::AztecAddress,
        hash::poseidon2_hash_with_separator,
        traits::{Packable, ToField},
    },
    state_vars::{OwnedStateVariable, PrivateSet},
    utils::comparison::Comparator,
};

pub global DOM_SEP__REGISTRATION_REQUEST: u32 = 2882167632;
pub global DOM_SEP__REGISTRATION_MARKER: u32 = 4010425549;
pub global DOM_SEP__REGISTRATION_ID_CAPSULE: u32 = 122214098;
pub global REGISTRATION_NOTES_SLOT: Field = 1788433134;

/// The Regulator's record of one Registrant's registration id. The Regulator owns it and nobody ever nullifies it,
/// so a wallet that syncs for the Regulator knows the id of every Registrant.
#[derive(Eq, Packable)]
#[note]
pub struct RegistrationNote {
    pub registrant: AztecAddress,
    pub registration_id: Field,
}

fn registration_notes<Context>(context: Context, regulator: AztecAddress) -> PrivateSet<RegistrationNote, Context> {
    PrivateSet::new(context, REGISTRATION_NOTES_SLOT, regulator)
}

/// The value a Registrant gives a counterparty, with their address, so that the counterparty can prove the
/// Registrant is registered.
///
/// It is the x coordinate of the public key of the Registrant's nullifier key for this contract. Every balance note
/// carries its owner's, and the Regulator derives the note's nullifier from it (see `shared_secret`).
pub fn compute_registration_id(nhk_app: Field) -> Field {
    shared_secret::public_key(nhk_app).x
}

fn compute_registration_request(registrant: AztecAddress, registration_id: Field) -> Field {
    poseidon2_hash_with_separator(
        [registrant.to_field(), registration_id],
        DOM_SEP__REGISTRATION_REQUEST,
    )
}

/// The nullifier that says "`registrant` is registered".
///
/// It commits to the address, so a registration id proves nothing about any other address. It also commits to the
/// registration id, so somebody who knows only the address cannot tell whether it is registered.
pub fn compute_registration_marker(registrant: AztecAddress, registration_id: Field) -> Field {
    poseidon2_hash_with_separator(
        [registrant.to_field(), registration_id],
        DOM_SEP__REGISTRATION_MARKER,
    )
}

/// Records that `registrant` asks to be registered, under the registration id their key gives. Only the
/// Registrant's own wallet can do this, so it is what proves the registration id is theirs.
///
/// The caller must have checked that `registrant` is the one calling.
pub fn request_registration(context: &mut PrivateContext, registrant: AztecAddress) {
    let nhk_app = context.request_nhk_app(get_public_keys(registrant).npk_m_hash);
    let registration_id = compute_registration_id(nhk_app);
    context.push_nullifier_unsafe(compute_registration_request(registrant, registration_id));
}

pub(crate) fn mark_registered(
    context: &mut PrivateContext,
    regulator: AztecAddress,
    registrant: AztecAddress,
    registration_id: Field,
) {
    nullifiers::assert_settled(context, compute_registration_request(registrant, registration_id));

    context.push_nullifier_unsafe(compute_registration_marker(registrant, registration_id));

    registration_notes(context, regulator).insert(RegistrationNote { registrant, registration_id }).deliver(
        MessageDelivery::onchain_constrained(),
    );
}

/// The registration id of `registrant`. Fails unless they registered in an earlier block.
///
/// The id comes from the wallet that runs the call. The Regulator's wallet has it in a [`RegistrationNote`], and
/// any other wallet must have saved it (see [`remember_registration_id`]). The call fails in a wallet with neither.
pub fn assert_registered(context: &mut PrivateContext, regulator: AztecAddress, registrant: AztecAddress) -> Field {
    // Safety: the marker commits to the address and the id, so the check below fails for any id but the one
    // `registrant` registered under.
    let registration_id = unsafe { recall_registration_id(regulator, registrant) };
    nullifiers::assert_settled(context, compute_registration_marker(registrant, registration_id));
    registration_id
}

fn registration_id_capsule_slot(account: AztecAddress) -> Field {
    poseidon2_hash_with_separator([account.to_field()], DOM_SEP__REGISTRATION_ID_CAPSULE)
}

/// Saves the registration id of `account` in this wallet, for every account it holds. A wallet needs it before it
/// can send `account` tokens, unless it syncs for the Regulator. A wallet restored from its keys has lost it.
pub unconstrained fn remember_registration_id(account: AztecAddress, registration_id: Field) {
    capsules::store(
        get_utility_context().this_address(),
        registration_id_capsule_slot(account),
        registration_id,
        AztecAddress::zero(),
    );
}

unconstrained fn recall_registration_id(regulator: AztecAddress, account: AztecAddress) -> Field {
    let utility_context = get_utility_context();
    let mut options = NoteViewerOptions::new();
    let registration_notes = registration_notes(utility_context, regulator).view_notes(options
        .select(RegistrationNote::properties().registrant, Comparator.EQ, account)
        .set_limit(1));

    if registration_notes.len() == 1 {
        registration_notes.get(0).registration_id
    } else {
        let saved: Option<Field> =
            capsules::load(utility_context.this_address(), registration_id_capsule_slot(account), AztecAddress::zero());
        assert(saved.is_some(), "This wallet does not know the registration id of the recipient");
        saved.unwrap_unchecked()
    }
}

/// The registration id of `registrant`, for a wallet that holds their keys. They send it to the Regulator when
/// they ask to be registered, and to whoever will send them tokens.
pub unconstrained fn get_registration_id(registrant: AztecAddress) -> Field {
    let npk_m_hash = get_public_keys(registrant).npk_m_hash;
    compute_registration_id(get_nhk_app(npk_m_hash))
}
