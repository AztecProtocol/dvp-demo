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
    protocol::{address::AztecAddress, traits::{Deserialize, Packable, Serialize, ToField}},
    state_vars::{OwnedStateVariable, PrivateSet},
    utils::comparison::Comparator,
};

#[derive(Eq, Packable)]
#[custom_note]
pub struct LoanNote {
    pub lender: AztecAddress,
    pub ccb: AztecAddress,
    pub token_id: Field,
    pub principal: u128,
    pub fee: u128,
    pub secret: Field,
}

impl LoanNote {
    fn keyless_nullifier(self, note_hash_for_nullification: Field) -> Field {
        compute_note_nullifier(note_hash_for_nullification, [self.secret])
    }
}

impl NoteHash for LoanNote {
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
    // nullifier it cannot compute, and that is the only thing that would stop the wallets of the lender and of the
    // Regulator from storing a note that they do not own.
    unconstrained fn compute_nullifier_unconstrained(
        self,
        _owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Option<Field> {
        Option::some(self.keyless_nullifier(note_hash_for_nullification))
    }
}

/// What a wallet reads of a loan. `open` is false when the wallet holds no Loan Note for the CCB, and the other values
/// are then zero.
#[derive(Deserialize, Eq, Serialize)]
pub struct Loan {
    pub open: bool,
    pub lender: AztecAddress,
    pub principal: u128,
    pub fee: u128,
}

pub struct LoanNotes<Context> {
    set: PrivateSet<LoanNote, Context>,
}

impl<Context> OwnedStateVariable<Context> for LoanNotes<Context> {
    fn new(context: Context, storage_slot: Field, pledger: AztecAddress) -> Self {
        Self { set: PrivateSet::new(context, storage_slot, pledger) }
    }
}

impl LoanNotes<UtilityContext> {
    pub unconstrained fn one_loan_on(self: Self, ccb: AztecAddress, token_id: Field) -> Loan {
        let options = NoteViewerOptions::new()
            .select(LoanNote::properties().ccb, Comparator.EQ, ccb)
            .select(LoanNote::properties().token_id, Comparator.EQ, token_id);
        let notes = self.set.view_notes(options);
        if notes.len() == 0 {
            Loan { open: false, lender: AztecAddress::zero(), principal: 0, fee: 0 }
        } else {
            let note = notes.get_unchecked(0);
            Loan { open: true, lender: note.lender, principal: note.principal, fee: note.fee }
        }
    }
}

impl LoanNotes<&mut PrivateContext> {
    pub fn open(
        self: Self,
        lender: AztecAddress,
        ccb: AztecAddress,
        token_id: Field,
        principal: u128,
        fee: u128,
    ) -> NoteMessage<LoanNote> {
        // Safety: the secret only has to be unknown to outsiders. The pledger picks it and is the one who is seen if
        // it is predictable: a party that knows it can tell when the loan closes. A known secret does not let anyone
        // close the loan.
        let secret = unsafe { random() };
        self.set.insert(LoanNote { lender, ccb, token_id, principal, fee, secret })
    }

    pub fn close(self: Self, lender: AztecAddress, ccb: AztecAddress, token_id: Field) -> LoanNote {
        let options = NoteGetterOptions::new()
            .select(LoanNote::properties().lender, Comparator.EQ, lender)
            .select(LoanNote::properties().ccb, Comparator.EQ, ccb)
            .select(LoanNote::properties().token_id, Comparator.EQ, token_id)
            .set_limit(1);
        let notes = self.set.pop_notes(options);
        assert(notes.len() == 1, "No matching Loan Note");
        notes.get(0)
    }
}
