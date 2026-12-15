use aztec::{
    context::{PrivateContext, UtilityContext},
    macros::notes::custom_note,
    note::{
        note_getter_options::NoteGetterOptions,
        note_interface::{NoteHash, NoteProperties},
        note_viewer_options::NoteViewerOptions,
        NoteMessage,
        utils::{compute_note_hash, compute_note_nullifier},
    },
    oracle::random::random,
    protocol::{
        address::AztecAddress,
        hash::poseidon2_hash_with_separator,
        traits::{Packable, ToField},
    },
    state_vars::{OwnedStateVariable, PrivateSet},
    utils::comparison::Comparator,
};

pub global DOM_SEP__HOLD_LOCK: u32 = 703846606;

/// The lock of a hold. It names the custodian, which is the only address that can end the hold, and the hash of
/// the custodian's terms, which this contract cannot interpret.
pub fn compute_hold_lock(custodian: AztecAddress, terms_hash: Field) -> Field {
    poseidon2_hash_with_separator(
        [custodian.to_field(), terms_hash],
        DOM_SEP__HOLD_LOCK,
    )
}

/// Units of one token id that are in no balance. The note is stored under the address that held the units.
///
/// Its nullifier needs the secret and no key, so every wallet that was sent the note can spend it. The secret
/// authorises nothing: the contract lets only the custodian of the lock, or the Regulator, spend the note.
#[derive(Eq, Packable)]
#[custom_note]
pub struct HoldNote {
    pub token_id: Field,
    pub amount: u128,
    pub secret: Field,
    pub lock: Field,
}

impl HoldNote {
    fn keyless_nullifier(self, note_hash_for_nullification: Field) -> Field {
        compute_note_nullifier(note_hash_for_nullification, [self.secret])
    }
}

impl NoteHash for HoldNote {
    fn compute_note_hash(
        self,
        owner: AztecAddress,
        storage_slot: Field,
        randomness: Field,
    ) -> Field {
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

    // This must return a value on every path and must equal `compute_nullifier`: a wallet discards a note whose
    // nullifier it cannot compute, and that is the only thing that would stop the wallet of a counterparty from
    // storing a note it does not own.
    unconstrained fn compute_nullifier_unconstrained(
        self,
        _owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Option<Field> {
        Option::some(self.keyless_nullifier(note_hash_for_nullification))
    }
}

pub struct HoldNotes<Context> {
    set: PrivateSet<HoldNote, Context>,
}

impl<Context> OwnedStateVariable<Context> for HoldNotes<Context> {
    fn new(context: Context, storage_slot: Field, holder: AztecAddress) -> Self {
        Self { set: PrivateSet::new(context, storage_slot, holder) }
    }
}

impl HoldNotes<UtilityContext> {
    pub unconstrained fn amount_of(self: Self, token_id: Field) -> u128 {
        self.amount_with_offset(token_id, 0)
    }

    unconstrained fn amount_with_offset(self: Self, token_id: Field, offset: u32) -> u128 {
        let mut options = NoteViewerOptions::new();
        options = options.set_offset(offset).select(
            HoldNote::properties().token_id,
            Comparator.EQ,
            token_id,
        );
        let notes = self.set.view_notes(options);
        let mut amount = 0 as u128;
        for i in 0..options.limit {
            if i < notes.len() {
                amount += notes.get_unchecked(i).amount;
            }
        }
        if notes.len() == options.limit {
            amount += self.amount_with_offset(token_id, offset + options.limit);
        }
        amount
    }
}

impl HoldNotes<&mut PrivateContext> {
    pub fn add(self: Self, token_id: Field, amount: u128, lock: Field) -> NoteMessage<HoldNote> {
        // Safety: the secret only has to be unknown to outsiders. The holder picks it and is the one who loses if
        // it is predictable, and even a known secret does not let anyone end the hold.
        let secret = unsafe { random() };
        self.set.insert(HoldNote { token_id, amount, secret, lock })
    }

    pub fn spend(self: Self, token_id: Field, amount: u128, lock: Field) {
        let options = NoteGetterOptions::new()
            .select(HoldNote::properties().token_id, Comparator.EQ, token_id)
            .select(HoldNote::properties().amount, Comparator.EQ, amount)
            .select(HoldNote::properties().lock, Comparator.EQ, lock)
            .set_limit(1);
        assert(self.set.pop_notes(options).len() == 1, "No matching Hold Note");
    }
}
