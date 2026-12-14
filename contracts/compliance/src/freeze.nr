use aztec::{
    context::{PrivateContext, UtilityContext},
    macros::notes::{custom_note, note},
    messages::delivery::MessageDelivery,
    note::{
        note_getter_options::NoteGetterOptions,
        note_interface::{NoteHash, NoteProperties},
        note_viewer_options::NoteViewerOptions,
        utils::{compute_note_hash, compute_note_nullifier},
    },
    oracle::random::random,
    protocol::{address::AztecAddress, traits::{Packable, ToField}},
    state_vars::{Owned, OwnedStateVariable, PrivateSet},
    utils::comparison::Comparator,
};

/// A note that says "I am not frozen". A Registrant can spend only while they hold one.
///
/// The Registrant is the note's owner. The contract also sends every note to the Regulator, who can therefore
/// nullify it.
#[derive(Eq, Packable)]
#[custom_note]
pub struct FreezeNote {
    /// What the nullifier is derived from, so that the Registrant and the Regulator compute the same one. It
    /// authorises nothing, because the contract decides who may nullify the note.
    pub secret: Field,
}

impl FreezeNote {
    fn keyless_nullifier(self, note_hash_for_nullification: Field) -> Field {
        compute_note_nullifier(note_hash_for_nullification, [self.secret])
    }
}

impl NoteHash for FreezeNote {
    fn compute_note_hash(self, owner: AztecAddress, storage_slot: Field, randomness: Field) -> Field {
        compute_note_hash(
            storage_slot,
            self.pack().concat([owner.to_field(), randomness]),
        )
    }

    fn compute_nullifier(
        self,
        _context: &mut PrivateContext,
        _owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Field {
        self.keyless_nullifier(note_hash_for_nullification)
    }

    // This must return a value on every path. A wallet discards a note whose nullifier it cannot compute, and the
    // Regulator's wallet has to keep notes it does not own.
    unconstrained fn compute_nullifier_unconstrained(
        self,
        _owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Option<Field> {
        Option::some(self.keyless_nullifier(note_hash_for_nullification))
    }
}

/// The regulator receives one receipt per successful freeze and consumes it on unfreeze.
#[derive(Eq, Packable)]
#[note]
pub struct FrozenAccount {
    pub registrant: AztecAddress,
}

pub type FrozenAccounts<Context> = Owned<PrivateSet<FrozenAccount, Context>, Context>;

impl FrozenAccount {
    pub(crate) fn issue(receipts: FrozenAccounts<&mut PrivateContext>, regulator: AztecAddress, registrant: AztecAddress) {
        receipts.at(regulator).insert(Self { registrant }).deliver(MessageDelivery::onchain_constrained());
    }

    pub(crate) fn consume(receipts: FrozenAccounts<&mut PrivateContext>, regulator: AztecAddress, registrant: AztecAddress) {
        let options = NoteGetterOptions::new().select(Self::properties().registrant, Comparator.EQ, registrant).set_limit(1);
        assert(receipts.at(regulator).pop_notes(options).len() == 1, "Account is not frozen");
    }
}

/// Whether one Registrant is Frozen, kept as the presence or absence of a [`FreezeNote`].
///
/// This is the "current design" of REGULATOR.md. A spend nullifies the note and creates a new one, because only
/// nullifying a note proves it is the latest. The Regulator freezes by nullifying the note and creating none, and
/// unfreezes by creating one.
///
/// Every new note is delivered, constrained, to the Registrant and to the Regulator. A note the Regulator never
/// receives is one they cannot nullify.
pub struct FreezeStatus<Context> {
    set: PrivateSet<FreezeNote, Context>,
}

impl<Context> OwnedStateVariable<Context> for FreezeStatus<Context> {
    fn new(context: Context, storage_slot: Field, registrant: AztecAddress) -> Self {
        Self { set: PrivateSet::new(context, storage_slot, registrant) }
    }
}

impl<Context> FreezeStatus<Context> {
    pub(crate) fn registrant(self) -> AztecAddress {
        self.set.owner
    }
}

impl FreezeStatus<&mut PrivateContext> {
    pub(crate) fn context(self) -> &mut PrivateContext {
        self.set.context
    }

    /// Creates a freeze note for the Registrant, at Registration or to unfreeze them, and delivers it to them and
    /// to `regulator`.
    pub(crate) fn set_unfrozen(self, regulator: AztecAddress) {
        // Safety: the secret only has to be unknown to outsiders. Whoever picks it is the Registrant or the
        // Regulator, the only two who may know it, and a predictable one lets nobody else nullify the note.
        let secret = unsafe { random() };
        let freeze_note = self.set.insert(FreezeNote { secret });
        freeze_note.deliver(MessageDelivery::onchain_constrained());
        freeze_note.deliver_to(regulator, MessageDelivery::onchain_constrained());
    }

    /// Fails when the Registrant is Frozen or was never registered. Otherwise nullifies their freeze note and
    /// creates the next one, which it delivers to them and to `regulator`.
    pub fn spend_and_renew(self, regulator: AztecAddress) {
        self.nullify_current("Frozen or not registered");
        self.set_unfrozen(regulator);
    }

    pub(crate) fn set_frozen(self) {
        self.nullify_current("Already frozen or not registered");
    }

    fn nullify_current<let N: u32>(self, message: str<N>) {
        let nullified = self.set.pop_notes(NoteGetterOptions::new().set_limit(1));
        assert(nullified.len() == 1, message);
    }
}

impl FreezeStatus<UtilityContext> {
    /// Whether this wallet holds no freeze note for the Registrant. That is true of a Frozen Registrant, and also
    /// of one who never registered and of one whose notes this wallet was never sent.
    pub unconstrained fn is_frozen(self) -> bool {
        let mut options = NoteViewerOptions::new();
        self.set.view_notes(options.set_limit(1)).len() == 0
    }
}
