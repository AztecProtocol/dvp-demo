use aztec::protocol::{
    address::AztecAddress,
    hash::poseidon2_hash_with_separator,
    traits::{Deserialize, Serialize, ToField},
};

pub global DOM_SEP__CCB_TOKEN_ID: u32 = 3310117719;
pub global DOM_SEP__MINT_APPROVAL: u32 = 1440344675;
pub global DOM_SEP__CCB_MINTED: u32 = 1084589040;

#[derive(Deserialize, Eq, Serialize)]
pub struct LoanTerms {
    pub debtor: AztecAddress,
    pub money: AztecAddress,
    pub repayment_amount: u128,
    pub maturity: u64,
    pub salt: Field,
}

impl LoanTerms {
    pub fn token_id(self) -> Field {
        poseidon2_hash_with_separator(
            [
                self.debtor.to_field(),
                self.money.to_field(),
                self.repayment_amount as Field,
                self.maturity as Field,
                self.salt,
            ],
            DOM_SEP__CCB_TOKEN_ID,
        )
    }
}

pub fn compute_approval_marker(
    token_id: Field,
    recipient: AztecAddress,
    settlement: AztecAddress,
    deal_hash: Field,
) -> Field {
    poseidon2_hash_with_separator(
        [token_id, recipient.to_field(), settlement.to_field(), deal_hash],
        DOM_SEP__MINT_APPROVAL,
    )
}

pub fn compute_minted_nullifier(token_id: Field) -> Field {
    poseidon2_hash_with_separator([token_id], DOM_SEP__CCB_MINTED)
}
