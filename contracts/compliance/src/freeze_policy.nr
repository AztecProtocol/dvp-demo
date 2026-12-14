//! Contract and CCB freeze markers. Ordinary transfers only read this state.
//!
//! A movement proves the markers at its anchor block and makes no public call. A movement proved before a freeze
//! can therefore still be included after it, until the movement expires. `MOVEMENT_LIFETIME` bounds that time.
use aztec::{
    context::PrivateContext,
    history::nullifier::{assert_nullifier_did_not_exist_by, assert_nullifier_existed_by},
    oracle::nullifiers::check_nullifier_exists,
    protocol::hash::{compute_siloed_nullifier, poseidon2_hash_bytes, poseidon2_hash_with_separator},
};
use crate::regulation;

/// The time, in seconds, that a movement stays valid after its anchor block. A freeze of a contract or of an asset
/// is certain to bind every movement this long after the freeze is included.
pub global MOVEMENT_LIFETIME: u64 = 600;

global MARKER_DOMAIN: u32 = comptime { poseidon2_hash_bytes("dvp_dom_sep__freeze_policy_marker".as_bytes()) as u32 };

// None denotes the contract. Some(id) is a distinct domain even for id zero.
// Aztec silos the resulting nullifier by the emitting contract address.
fn marker(asset: Option<Field>, sequence: u64) -> Field {
    poseidon2_hash_with_separator(
        [asset.is_some() as Field, asset.unwrap_or(0), sequence as Field],
        MARKER_DOMAIN,
    )
}

// Markers form a contiguous prefix starting at 1. Odd markers freeze, even markers reopen.
// Find the end in logarithmically many wallet queries, including after many freeze cycles.
unconstrained fn latest_sequence(asset: Option<Field>) -> u64 {
    let mut low: u64 = 0;
    let mut high: u64 = 1;
    while (low < high) & check_nullifier_exists(marker(asset, high)) {
        low = high;
        high = if high > u64::max_value() / 2 { u64::max_value() } else { high * 2 };
    }
    while high - low > 1 {
        let mid = low + (high - low) / 2;
        if check_nullifier_exists(marker(asset, mid)) {
            low = mid;
        } else {
            high = mid;
        }
    }
    low
}

pub unconstrained fn is_frozen(asset: Option<Field>) -> bool {
    latest_sequence(asset) % 2 == 1
}

fn assert_predecessor(context: &mut PrivateContext, asset: Option<Field>, sequence: u64) {
    if sequence != 0 {
        assert_nullifier_existed_by(
            context.get_anchor_block_header(),
            compute_siloed_nullifier(context.this_address(), marker(asset, sequence)),
        );
    }
}

pub fn transition(context: &mut PrivateContext, asset: Option<Field>, freeze: bool) {
    let _ = regulation::assert_caller_is_regulator(context);
    // Safety: predecessor inclusion and uniqueness of the emitted successor bind the hint.
    let sequence = unsafe { latest_sequence(asset) };
    let next = sequence + 1;
    assert((next % 2 == 1) == freeze, "Freeze status already set");
    assert_predecessor(context, asset, sequence);
    context.push_nullifier_unsafe(marker(asset, next));
}

fn assert_active(context: &mut PrivateContext, asset: Option<Field>) {
    // Safety: the two historical witnesses prove the exact end of the marker prefix at this anchor.
    let sequence = unsafe { latest_sequence(asset) };
    assert(sequence % 2 == 0, "Transfers frozen");
    assert_predecessor(context, asset, sequence);
    assert_nullifier_did_not_exist_by(
        context.get_anchor_block_header(),
        compute_siloed_nullifier(context.this_address(), marker(asset, sequence + 1)),
    );
}

/// Proves that the contract, and `asset` if one is given, are active at the anchor block, and makes the transaction
/// expire `MOVEMENT_LIFETIME` after that block.
pub fn assert_active_and_limit_lifetime(context: &mut PrivateContext, asset: Option<Field>) {
    assert_active(context, Option::none());
    if asset.is_some() {
        assert_active(context, asset);
    }
    context.set_expiration_timestamp(context.get_anchor_block_header().timestamp() + MOVEMENT_LIFETIME);
}
