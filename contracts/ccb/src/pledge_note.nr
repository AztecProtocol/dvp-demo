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

pub global DOM_SEP__PLEDGE_LOCK: u32 = 1053038534;

pub fn compute_pledge_lock(releaser: AztecAddress, terms_hash: Field) -> Field {
    poseidon2_hash_with_separator(
        [releaser.to_field(), terms_hash],
        DOM_SEP__PLEDGE_LOCK,
    )
}

#[derive(Eq, Packable)]
#[custom_note]
pub struct PledgeNote {
    pub lender: AztecAddress,
    pub token_id: Field,
    pub amount: u128,
    pub secret: Field,
    pub lock: Field,
}

impl PledgeNote {
    fn keyless_nullifier(self, note_hash_for_nullification: Field) -> Field {
        compute_note_nullifier(note_hash_for_nullification, [self.secret])
    }
}

impl NoteHash for PledgeNote {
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
    // nullifier it cannot compute, and that is the only thing that would stop the Lender's wallet from storing a
    // note it does not own.
    unconstrained fn compute_nullifier_unconstrained(
        self,
        _owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Option<Field> {
        Option::some(self.keyless_nullifier(note_hash_for_nullification))
    }
}

pub struct PledgeNotes<Context> {
    set: PrivateSet<PledgeNote, Context>,
}

impl<Context> OwnedStateVariable<Context> for PledgeNotes<Context> {
    fn new(context: Context, storage_slot: Field, pledger: AztecAddress) -> Self {
        Self { set: PrivateSet::new(context, storage_slot, pledger) }
    }
}

impl PledgeNotes<UtilityContext> {
    pub unconstrained fn amount_of(self: Self, token_id: Field) -> u128 {
        self.amount_with_offset(token_id, 0)
    }

    unconstrained fn amount_with_offset(self: Self, token_id: Field, offset: u32) -> u128 {
        let mut options = NoteViewerOptions::new();
        options = options.set_offset(offset).select(
            PledgeNote::properties().token_id,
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

impl PledgeNotes<&mut PrivateContext> {
    pub fn add(
        self: Self,
        lender: AztecAddress,
        token_id: Field,
        amount: u128,
        lock: Field,
    ) -> NoteMessage<PledgeNote> {
        // Safety: the secret only has to be unknown to outsiders. The pledger picks it and is the one who loses if
        // it is predictable, and even a known secret does not let anyone release the note.
        let secret = unsafe { random() };
        self.set.insert(PledgeNote { lender, token_id, amount, secret, lock })
    }

    pub fn spend(self: Self, lender: AztecAddress, token_id: Field, amount: u128, lock: Field) {
        let options = NoteGetterOptions::new()
            .select(PledgeNote::properties().lender, Comparator.EQ, lender)
            .select(PledgeNote::properties().token_id, Comparator.EQ, token_id)
            .select(PledgeNote::properties().amount, Comparator.EQ, amount)
            .select(PledgeNote::properties().lock, Comparator.EQ, lock)
            .set_limit(1);
        assert(self.set.pop_notes(options).len() == 1, "No matching Pledge Note");
    }
}
