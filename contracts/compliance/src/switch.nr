//! A switch that only its controller turns, kept as a chain of nullifiers.
//!
//! Markers form a contiguous prefix starting at 1. Each odd marker turns the switch on and each even marker turns
//! it off. The nullifier tree can prove that a marker is absent, so a private function can prove the last marker,
//! and with it the position of the switch, at its anchor block.
use aztec::{
    context::PrivateContext,
    history::nullifier::{assert_nullifier_did_not_exist_by, assert_nullifier_existed_by},
    oracle::nullifiers::check_nullifier_exists,
    protocol::hash::{compute_siloed_nullifier, poseidon2_hash_with_separator},
};

/// One switch of a contract. `domain` names the kind of switch and `key` names the thing that it is for.
/// Aztec silos each marker by the address of the contract that emits it.
pub struct Switch {
    pub domain: u32,
    pub key: [Field; 2],
}

impl Switch {
    fn marker(self, sequence: u64) -> Field {
        poseidon2_hash_with_separator([self.key[0], self.key[1], sequence as Field], self.domain)
    }

    /// The number of markers, as the node of this wallet answers. Odd when the switch is on.
    // Finds the end of the prefix in logarithmically many wallet queries, including after many turns.
    pub unconstrained fn latest_sequence(self) -> u64 {
        let mut low: u64 = 0;
        let mut high: u64 = 1;
        while (low < high) & check_nullifier_exists(self.marker(high)) {
            low = high;
            high = if high > u64::max_value() / 2 { u64::max_value() } else { high * 2 };
        }
        while high - low > 1 {
            let mid = low + (high - low) / 2;
            if check_nullifier_exists(self.marker(mid)) {
                low = mid;
            } else {
                high = mid;
            }
        }
        low
    }

    fn assert_predecessor(self, context: &mut PrivateContext, sequence: u64) {
        if sequence != 0 {
            assert_nullifier_existed_by(
                context.get_anchor_block_header(),
                compute_siloed_nullifier(context.this_address(), self.marker(sequence)),
            );
        }
    }

    /// Turns the switch, given that `sequence` is its last marker. The caller must have checked who is calling.
    ///
    /// A wrong `sequence` fails: a marker that does not exist fails the inclusion proof, and a marker that is not
    /// the last one makes this transaction emit a nullifier that exists.
    pub fn turn_after(self, context: &mut PrivateContext, sequence: u64) {
        self.assert_predecessor(context, sequence);
        context.push_nullifier_unsafe(self.marker(sequence + 1));
    }

    /// Proves that `sequence` is the last marker at the anchor block.
    ///
    /// This says nothing about the blocks after the anchor block, so the caller must also limit the lifetime of
    /// the transaction.
    pub fn assert_latest(self, context: &mut PrivateContext, sequence: u64) {
        self.assert_predecessor(context, sequence);
        assert_nullifier_did_not_exist_by(
            context.get_anchor_block_header(),
            compute_siloed_nullifier(context.this_address(), self.marker(sequence + 1)),
        );
    }
}
