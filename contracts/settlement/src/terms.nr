use aztec::protocol::{
    address::AztecAddress,
    hash::poseidon2_hash_with_separator,
    traits::{Deserialize, Serialize, ToField},
};
use ccb::loan_terms::LoanTerms;

pub global DOM_SEP__DEBTOR_DEAL: u32 = 3985004110;
pub global DOM_SEP__FIDC_DEAL: u32 = 1095763237;
pub global DOM_SEP__REPAID_CCB: u32 = 2289343420;

#[derive(Deserialize, Serialize)]
pub struct Leg {
    pub instrument: AztecAddress,
    pub token_id: Field,
    pub amount: u128,
}

#[derive(Deserialize, Serialize)]
pub struct OriginationTerms {
    pub loan: LoanTerms,
    pub ccb: AztecAddress,
    pub loan_amount: u128,
    pub fidc: AztecAddress,
    pub price: u128,
}

#[derive(Deserialize, Serialize)]
pub struct MaturityTerms {
    pub loan: LoanTerms,
    pub ccb: AztecAddress,
    pub ccb_amount: u128,
}

pub global DISCOUNT_PERIOD_SECONDS: u64 = 31_536_000;
pub global SETTLEMENT_WINDOW_SECONDS: u64 = 86_400;

pub fn forward_criteria(ccb: AztecAddress, money: AztecAddress, principal: u128, face: u128) -> Field {
    poseidon2_hash_with_separator(
        [ccb.to_field(), money.to_field(), principal as Field, face as Field, 900, DISCOUNT_PERIOD_SECONDS as Field],
        0x46574431,
    )
}

pub fn debtor_deal_hash(money: AztecAddress, loan_amount: u128, debtor: AztecAddress) -> Field {
    poseidon2_hash_with_separator(
        [money.to_field(), loan_amount as Field, debtor.to_field()],
        DOM_SEP__DEBTOR_DEAL,
    )
}

pub fn fidc_deal_hash(ccb_leg: Leg, fidc: AztecAddress) -> Field {
    poseidon2_hash_with_separator(
        [ccb_leg.instrument.to_field(), ccb_leg.token_id, ccb_leg.amount as Field, fidc.to_field()],
        DOM_SEP__FIDC_DEAL,
    )
}

pub fn repaid_ccb_hash(ccb_leg: Leg) -> Field {
    poseidon2_hash_with_separator(
        [ccb_leg.instrument.to_field(), ccb_leg.token_id, ccb_leg.amount as Field],
        DOM_SEP__REPAID_CCB,
    )
}

impl OriginationTerms {
    pub fn ccb_leg(self) -> Leg {
        Leg { instrument: self.ccb, token_id: self.loan.token_id(), amount: self.loan.repayment_amount }
    }

    pub fn debtor_deal_hash(self) -> Field {
        debtor_deal_hash(self.loan.money, self.loan_amount, self.loan.debtor)
    }

    pub fn fidc_deal_hash(self) -> Field {
        fidc_deal_hash(self.ccb_leg(), self.fidc)
    }
}

impl MaturityTerms {
    pub fn ccb_leg(self) -> Leg {
        Leg { instrument: self.ccb, token_id: self.loan.token_id(), amount: self.ccb_amount }
    }

    pub fn repaid_ccb_hash(self) -> Field {
        repaid_ccb_hash(self.ccb_leg())
    }
}

mod tests {
    use aztec::protocol::{address::AztecAddress, traits::FromField};
    use ccb::loan_terms::LoanTerms;
    use super::{debtor_deal_hash, MaturityTerms, OriginationTerms};

    fn address(value: Field) -> AztecAddress {
        AztecAddress::from_field(value)
    }

    fn loan(salt: Field) -> LoanTerms {
        LoanTerms { debtor: address(1), money: address(3), repayment_amount: 120, maturity: 1000, salt }
    }

    fn origination(ccb: Field, salt: Field, fidc: Field, price: u128, loan_amount: u128) -> OriginationTerms {
        OriginationTerms {
            loan: loan(salt),
            ccb: address(ccb),
            loan_amount,
            fidc: address(fidc),
            price,
        }
    }

    fn maturity(ccb: Field, salt: Field, ccb_amount: u128) -> MaturityTerms {
        MaturityTerms { loan: loan(salt), ccb: address(ccb), ccb_amount }
    }

    #[test]
    fn the_debtors_deal_hash_changes_with_each_of_its_three_values() {
        let base = debtor_deal_hash(address(3), 100, address(1));

        assert(base != debtor_deal_hash(address(4), 100, address(1)));
        assert(base != debtor_deal_hash(address(3), 101, address(1)));
        assert(base != debtor_deal_hash(address(3), 100, address(4)));
    }

    #[test]
    fn the_fidcs_deal_hash_changes_with_the_ccb_contract_the_loan_terms_and_the_fidc() {
        let hash = origination(2, 5, 7, 90, 100).fidc_deal_hash();

        assert(hash != origination(8, 5, 7, 90, 100).fidc_deal_hash());
        assert(hash != origination(2, 6, 7, 90, 100).fidc_deal_hash());
        assert(hash != origination(2, 5, 9, 90, 100).fidc_deal_hash());
    }

    #[test]
    fn the_debtors_deal_hash_does_not_depend_on_the_fidc_or_the_price() {
        let one = origination(2, 5, 7, 90, 100);
        let other = origination(2, 5, 9, 95, 100);

        assert_eq(one.debtor_deal_hash(), other.debtor_deal_hash());
    }

    #[test]
    fn the_fidcs_deal_hash_does_not_depend_on_the_loan_amount() {
        let one = origination(2, 5, 7, 90, 100);
        let other = origination(2, 5, 7, 90, 50);

        assert_eq(one.fidc_deal_hash(), other.fidc_deal_hash());
    }

    #[test]
    fn the_repaid_ccb_hash_changes_with_the_ccb_contract_the_loan_terms_and_the_amount() {
        let hash = maturity(2, 5, 120).repaid_ccb_hash();

        assert(hash != maturity(8, 5, 120).repaid_ccb_hash());
        assert(hash != maturity(2, 6, 120).repaid_ccb_hash());
        assert(hash != maturity(2, 5, 121).repaid_ccb_hash());
    }
}
