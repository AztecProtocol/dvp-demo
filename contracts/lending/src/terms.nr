use aztec::{
    context::PrivateContext,
    protocol::{
        address::AztecAddress,
        hash::poseidon2_hash_with_separator,
        traits::{Deserialize, Serialize, ToField},
    },
};
use ccb::loan_terms::LoanTerms;

pub global DOM_SEP__PLEDGE_TERMS: u32 = 886937233;
pub global DOM_SEP__LENDING_CRITERIA: u32 = 3252886356;

pub global ADVANCE_PERCENT: u128 = 80;

#[derive(Deserialize, Serialize)]
pub struct PledgeTerms {
    pub loan: LoanTerms,
    pub ccb: AztecAddress,
    pub lender: AztecAddress,
}

pub fn advance_for(face: u128) -> u128 {
    face * ADVANCE_PERCENT / 100
}

pub fn lending_criteria(ccb: AztecAddress, money: AztecAddress, face: u128, fee: u128) -> Field {
    poseidon2_hash_with_separator(
        [ccb.to_field(), money.to_field(), face as Field, ADVANCE_PERCENT as Field, fee as Field],
        DOM_SEP__LENDING_CRITERIA,
    )
}

/// What the lock of a pledged CCB holds. The CCB contract does not record the Lender of a hold, so this hash is
/// the only thing that ties the collateral to one Lender: a Loan Note of another Lender cannot end the hold.
pub fn pledge_hash(money: AztecAddress, principal: u128, fee: u128, maturity: u64, lender: AztecAddress) -> Field {
    poseidon2_hash_with_separator(
        [money.to_field(), principal as Field, fee as Field, maturity as Field, lender.to_field()],
        DOM_SEP__PLEDGE_TERMS,
    )
}

/// Makes a pledge impossible at or after the maturity date. The time of the anchor block is in the past, so it
/// cannot prove "before". The expiry of the transaction does: no block at or after `maturity` can include it.
pub fn limit_to_before_maturity(context: &mut PrivateContext, maturity: u64) {
    assert(context.get_anchor_block_header().timestamp() < maturity, "The CCB has matured");
    context.set_expiration_timestamp(maturity - 1);
}

impl PledgeTerms {
    pub fn advance(self) -> u128 {
        advance_for(self.loan.repayment_amount)
    }

    pub fn criteria(self, fee: u128) -> Field {
        lending_criteria(self.ccb, self.loan.money, self.loan.repayment_amount, fee)
    }

    pub fn pledge_hash_for_the_advance(self, fee: u128) -> Field {
        self.pledge_hash_for_a_principal(self.advance(), fee)
    }

    pub fn pledge_hash_for_a_principal(self, principal: u128, fee: u128) -> Field {
        pledge_hash(self.loan.money, principal, fee, self.loan.maturity, self.lender)
    }
}

mod tests {
    use aztec::protocol::{address::AztecAddress, traits::FromField};
    use ccb::loan_terms::LoanTerms;
    use super::{advance_for, lending_criteria, pledge_hash, PledgeTerms};

    fn address(value: Field) -> AztecAddress {
        AztecAddress::from_field(value)
    }

    fn terms(ccb: Field, lender: Field, face: u128, maturity: u64) -> PledgeTerms {
        PledgeTerms {
            loan: LoanTerms { debtor: address(1), money: address(3), repayment_amount: face, maturity, salt: 5 },
            ccb: address(ccb),
            lender: address(lender),
        }
    }

    #[test]
    fn the_advance_is_80_percent_of_the_face_value() {
        assert_eq(advance_for(1_100_000), 880_000);
        assert(advance_for(1_100_000) < 1_100_000);
    }

    #[test]
    fn the_advance_rounds_down() {
        assert_eq(advance_for(101), 80);
        assert_eq(advance_for(199), 159);
    }

    #[test]
    fn the_criteria_change_with_the_ccb_contract_the_money_the_face_value_and_the_fee() {
        let base = lending_criteria(address(2), address(3), 120, 8);

        assert(base != lending_criteria(address(8), address(3), 120, 8));
        assert(base != lending_criteria(address(2), address(4), 120, 8));
        assert(base != lending_criteria(address(2), address(3), 121, 8));
        assert(base != lending_criteria(address(2), address(3), 120, 7));
    }

    #[test]
    fn the_criteria_do_not_depend_on_the_lender_or_the_maturity_date() {
        assert_eq(terms(2, 7, 120, 1000).criteria(8), terms(2, 9, 120, 2000).criteria(8));
    }

    #[test]
    fn the_pledge_hash_changes_with_each_of_its_five_values() {
        let base = pledge_hash(address(3), 80, 8, 1000, address(7));

        assert(base != pledge_hash(address(4), 80, 8, 1000, address(7)));
        assert(base != pledge_hash(address(3), 79, 8, 1000, address(7)));
        assert(base != pledge_hash(address(3), 80, 9, 1000, address(7)));
        assert(base != pledge_hash(address(3), 80, 8, 1001, address(7)));
        assert(base != pledge_hash(address(3), 80, 8, 1000, address(9)));
    }

    #[test]
    fn the_pledge_hash_follows_the_face_value_the_fee_the_maturity_date_and_the_lender_of_the_loan() {
        let hash = terms(2, 7, 120, 1000).pledge_hash_for_the_advance(8);

        assert(hash != terms(2, 7, 200, 1000).pledge_hash_for_the_advance(8));
        assert(hash != terms(2, 7, 120, 1000).pledge_hash_for_the_advance(9));
        assert(hash != terms(2, 7, 120, 1001).pledge_hash_for_the_advance(8));
        assert(hash != terms(2, 9, 120, 1000).pledge_hash_for_the_advance(8));
        assert_eq(hash, terms(8, 7, 120, 1000).pledge_hash_for_the_advance(8));
        assert_eq(hash, terms(2, 7, 120, 1000).pledge_hash_for_a_principal(96, 8));
    }
}
