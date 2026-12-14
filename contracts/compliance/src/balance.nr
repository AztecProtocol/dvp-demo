use crate::{registration, shared_secret};
use aztec::{
    context::{PrivateContext, UtilityContext},
    macros::notes::custom_note,
    messages::delivery::MessageDelivery,
    note::{
        HintedNote,
        note_getter_options::{NoteGetterOptions, SortOrder},
        note_interface::{NoteHash, NoteProperties},
        note_viewer_options::NoteViewerOptions,
        utils::compute_note_hash,
    },
    protocol::{
        address::AztecAddress,
        constants::MAX_NOTE_HASH_READ_REQUESTS_PER_CALL,
        traits::{Packable, ToField},
    },
    state_vars::{OwnedStateVariable, PrivateSet},
    utils::comparison::Comparator,
};

/// An amount of one token id that belongs to a Registrant. The owner and the Regulator can each nullify it.
#[derive(Eq, Packable)]
#[custom_note]
pub struct BalanceNote {
    pub token_id: Field,
    pub value: u128,
    /// The registration id of the note's owner, which the Regulator derives the nullifier from.
    pub owner_registration_id: Field,
}

impl NoteHash for BalanceNote {
    fn compute_note_hash(self, owner: AztecAddress, storage_slot: Field, randomness: Field) -> Field {
        compute_note_hash(
            storage_slot,
            self.pack().concat([owner.to_field(), randomness]),
        )
    }

    fn compute_nullifier(
        self,
        context: &mut PrivateContext,
        owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Field {
        shared_secret::compute_nullifier(
            context,
            owner,
            self.owner_registration_id,
            note_hash_for_nullification,
        )
    }

    unconstrained fn compute_nullifier_unconstrained(
        self,
        owner: AztecAddress,
        note_hash_for_nullification: Field,
    ) -> Option<Field> {
        shared_secret::compute_nullifier_unconstrained(
            owner,
            self.owner_registration_id,
            note_hash_for_nullification,
        )
    }
}

/// One Registrant's balances. A single storage slot holds their notes for every token id.
pub struct BalanceSet<Context> {
    set: PrivateSet<BalanceNote, Context>,
}

impl<Context> OwnedStateVariable<Context> for BalanceSet<Context> {
    fn new(context: Context, storage_slot: Field, owner: AztecAddress) -> Self {
        Self { set: PrivateSet::new(context, storage_slot, owner) }
    }
}

impl BalanceSet<UtilityContext> {
    pub unconstrained fn balance_of(self, token_id: Field) -> u128 {
        self.balance_of_with_offset(token_id, 0)
    }

    unconstrained fn balance_of_with_offset(self, token_id: Field, offset: u32) -> u128 {
        let mut options = NoteViewerOptions::new();
        let notes = self.set.view_notes(options.set_offset(offset).select(
            BalanceNote::properties().token_id,
            Comparator.EQ,
            token_id,
        ));
        let mut balance: u128 = 0;
        for i in 0..options.limit {
            if i < notes.len() {
                balance += notes.get_unchecked(i).value;
            }
        }
        if notes.len() == options.limit {
            balance += self.balance_of_with_offset(token_id, offset + options.limit);
        }
        balance
    }
}

impl BalanceSet<&mut PrivateContext> {
    /// Credits `amount` of `token_id` to the owner, and delivers the note to them and to `regulator`. Fails unless
    /// the owner is registered. Creates no note for a zero amount.
    pub fn add(self, token_id: Field, amount: u128, regulator: AztecAddress) {
        let owner_registration_id = registration::assert_registered(self.set.context, regulator, self.set.owner);
        self.insert(token_id, amount, owner_registration_id, regulator);
    }

    /// Nullifies up to `max_notes` of the owner's notes of `token_id`, largest first, stopping once they cover
    /// `amount`, and credits the owner what they hold above it. Returns how much of `amount` they did not cover.
    pub fn sub(self, token_id: Field, amount: u128, max_notes: u32, regulator: AztecAddress) -> u128 {
        let options = NoteGetterOptions::with_preprocessor(keep_until_sum, amount)
            .select(BalanceNote::properties().token_id, Comparator.EQ, token_id)
            .sort(BalanceNote::properties().value, SortOrder.DESC)
            .set_limit(max_notes);
        let notes = self.set.pop_notes(options);

        let mut nullified: u128 = 0;
        let mut owner_registration_id = 0;
        for i in 0..options.limit {
            if i < notes.len() {
                let note = notes.get_unchecked(i);
                nullified += note.value;
                owner_registration_id = note.owner_registration_id;
            }
        }

        if nullified >= amount {
            self.insert(token_id, nullified - amount, owner_registration_id, regulator);
            0
        } else {
            amount - nullified
        }
    }

    fn insert(self, token_id: Field, amount: u128, owner_registration_id: Field, regulator: AztecAddress) {
        if amount != 0 {
            let note = self.set.insert(BalanceNote { token_id, value: amount, owner_registration_id });
            note.deliver(MessageDelivery::onchain_constrained());
            note.deliver_to(regulator, MessageDelivery::onchain_constrained());
        }
    }
}

fn keep_until_sum(
    notes: [Option<HintedNote<BalanceNote>>; MAX_NOTE_HASH_READ_REQUESTS_PER_CALL],
    min_sum: u128,
) -> [Option<HintedNote<BalanceNote>>; MAX_NOTE_HASH_READ_REQUESTS_PER_CALL] {
    let mut selected = [Option::none(); MAX_NOTE_HASH_READ_REQUESTS_PER_CALL];
    let mut sum: u128 = 0;
    for i in 0..notes.len() {
        if notes[i].is_some() & (sum < min_sum) {
            let hinted_note = notes[i].unwrap_unchecked();
            selected[i] = Option::some(hinted_note);
            sum += hinted_note.note.value;
        }
    }
    selected
}
