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

pub global DOM_SEP__PENDING_NOTE_LOCK: u32 = 43445264;

pub fn compute_lock(releaser: AztecAddress, terms_hash: Field) -> Field {
    poseidon2_hash_with_separator(
        [releaser.to_field(), terms_hash],
        DOM_SEP__PENDING_NOTE_LOCK,
    )
}

#[derive(Eq, Packable)]
#[custom_note]
pub struct PendingNote {
    pub taker: AztecAddress,
    pub amount: u128,
    pub secret: Field,
    pub lock: Field,
}

impl PendingNote {
    fn keyless_nullifier(self, note_hash_for_nullification: Field) -> Field {
        compute_note_nullifier(note_hash_for_nullification, [self.secret])
    }
}

impl NoteHash for PendingNote {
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
    // nullifier it cannot compute, and that is the only thing that would stop the Taker's wallet from storing a
    // note it does not own.
    unconstrained fn compute_nullifier_unconstrained(
        self,
        _owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Option<Field> {
        Option::some(self.keyless_nullifier(note_hash_for_nullification))
    }
}

pub struct PendingNotes<Context> {
    set: PrivateSet<PendingNote, Context>,
}

impl<Context> OwnedStateVariable<Context> for PendingNotes<Context> {
    fn new(context: Context, storage_slot: Field, maker: AztecAddress) -> Self {
        Self { set: PrivateSet::new(context, storage_slot, maker) }
    }
}

impl PendingNotes<UtilityContext> {
    pub unconstrained fn amount_for(self: Self, taker: AztecAddress) -> u128 {
        self.amount_for_with_offset(taker, Option::none(), 0)
    }

    pub unconstrained fn amount_under_lock(self: Self, taker: AztecAddress, lock: Field) -> u128 {
        self.amount_for_with_offset(taker, Option::some(lock), 0)
    }

    unconstrained fn amount_for_with_offset(self: Self, taker: AztecAddress, lock: Option<Field>, offset: u32) -> u128 {
        let mut options = NoteViewerOptions::new();
        options = options.set_offset(offset).select(
            PendingNote::properties().taker,
            Comparator.EQ,
            taker,
        );
        if lock.is_some() {
            options = options.select(PendingNote::properties().lock, Comparator.EQ, lock.unwrap());
        }
        let notes = self.set.view_notes(options);
        let mut amount = 0 as u128;
        for i in 0..options.limit {
            if i < notes.len() {
                amount += notes.get_unchecked(i).amount;
            }
        }
        if notes.len() == options.limit {
            amount += self.amount_for_with_offset(taker, lock, offset + options.limit);
        }
        amount
    }
}

impl PendingNotes<&mut PrivateContext> {
    pub fn add(
        self: Self,
        taker: AztecAddress,
        amount: u128,
        lock: Field,
    ) -> NoteMessage<PendingNote> {
        // Safety: the secret only has to be unknown to outsiders. The Maker picks it and is the one who loses if it
        // is predictable, and even a known secret does not let anyone spend the note.
        let secret = unsafe { random() };
        self.set.insert(PendingNote { taker, amount, secret, lock })
    }

    pub fn spend(self: Self, taker: AztecAddress, amount: u128, lock: Field) {
        let options = NoteGetterOptions::new()
            .select(PendingNote::properties().taker, Comparator.EQ, taker)
            .select(PendingNote::properties().amount, Comparator.EQ, amount)
            .select(PendingNote::properties().lock, Comparator.EQ, lock)
            .set_limit(1);
        assert(self.set.pop_notes(options).len() == 1, "No matching Pending Note");
    }
}
