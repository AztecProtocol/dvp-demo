//! Contract and CCB freeze markers. Ordinary transfers only read this state.
//!
//! A movement proves the markers at its anchor block and makes no public call. A movement proved before a freeze
//! can therefore still be included after it, until the movement expires. `MOVEMENT_LIFETIME` bounds that time.
use aztec::{context::PrivateContext, protocol::hash::poseidon2_hash_bytes};
use crate::{regulation, switch::Switch};

/// The time, in seconds, that a movement stays valid after its anchor block. A freeze of a contract or of an asset
/// is certain to bind every movement this long after the freeze is included.
pub global MOVEMENT_LIFETIME: u64 = 600;

global MARKER_DOMAIN: u32 = comptime { poseidon2_hash_bytes("dvp_dom_sep__freeze_policy_marker".as_bytes()) as u32 };

// None denotes the contract. Some(id) is a distinct domain even for id zero.
// The switch is on while the contract or the asset is frozen.
fn switch_of(asset: Option<Field>) -> Switch {
    Switch { domain: MARKER_DOMAIN, key: [asset.is_some() as Field, asset.unwrap_or(0)] }
}

pub unconstrained fn is_frozen(asset: Option<Field>) -> bool {
    switch_of(asset).latest_sequence() % 2 == 1
}

pub fn transition(context: &mut PrivateContext, asset: Option<Field>, freeze: bool) {
    let _ = regulation::assert_caller_is_regulator(context);
    let switch = switch_of(asset);
    // Safety: predecessor inclusion and uniqueness of the emitted successor bind the hint.
    let sequence = unsafe { switch.latest_sequence() };
    assert(((sequence + 1) % 2 == 1) == freeze, "Freeze status already set");
    switch.turn_after(context, sequence);
}

fn assert_active(context: &mut PrivateContext, asset: Option<Field>) {
    let switch = switch_of(asset);
    // Safety: the two historical witnesses prove the exact end of the marker prefix at this anchor.
    let sequence = unsafe { switch.latest_sequence() };
    assert(sequence % 2 == 0, "Transfers frozen");
    switch.assert_latest(context, sequence);
}

/// Makes the transaction expire `MOVEMENT_LIFETIME` after its anchor block.
pub fn limit_lifetime(context: &mut PrivateContext) {
    context.set_expiration_timestamp(context.get_anchor_block_header().timestamp() + MOVEMENT_LIFETIME);
}

/// Proves that the contract, and `asset` if one is given, are active at the anchor block, and makes the transaction
/// expire `MOVEMENT_LIFETIME` after that block.
pub fn assert_active_and_limit_lifetime(context: &mut PrivateContext, asset: Option<Field>) {
    assert_active(context, Option::none());
    if asset.is_some() {
        assert_active(context, asset);
    }
    limit_lifetime(context);
}
