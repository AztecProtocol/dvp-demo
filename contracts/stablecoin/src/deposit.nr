use aztec::protocol::hash::poseidon2_hash_with_separator;

pub global DOM_SEP__DEPOSIT_MARKER: u32 = 794004784;
pub global DOM_SEP__DEPOSIT_CLAIMED: u32 = 1269603845;

pub fn compute_deposit_marker(lock: Field, amount: u128) -> Field {
    poseidon2_hash_with_separator([lock, amount as Field], DOM_SEP__DEPOSIT_MARKER)
}

pub fn compute_claimed_nullifier(marker: Field) -> Field {
    poseidon2_hash_with_separator([marker], DOM_SEP__DEPOSIT_CLAIMED)
}
