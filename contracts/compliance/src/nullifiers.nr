use aztec::{
    context::{NullifierExistenceRequest, PrivateContext},
    protocol::hash::compute_siloed_nullifier,
};

pub fn assert_settled(context: &mut PrivateContext, nullifier: Field) {
    let siloed_nullifier = compute_siloed_nullifier(context.this_address(), nullifier);
    context.assert_nullifier_exists(NullifierExistenceRequest::for_settled(siloed_nullifier));
}
