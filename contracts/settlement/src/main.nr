pub mod terms;

use aztec::macros::aztec;

#[aztec]
pub contract Settlement {
    use aztec::{macros::functions::{external, internal}, protocol::address::AztecAddress};
    use ccb::{CCB, loan_terms::LoanTerms};
    use crate::terms::{self, Leg, MaturityTerms, OriginationTerms};
    use stablecoin::Stablecoin;

    /// Settles an origination. The SCD pays the loan amount to the Debtor, the CCB is minted to the SCD, the FIDC's
    /// price goes to the SCD, and the SCD hands the CCB to the FIDC. All four happen, or none.
    ///
    /// The SCD pays the Debtor before the FIDC's price arrives, so the loan amount comes out of money the SCD held
    /// before this transaction.
    ///
    /// The caller is the SCD. The mint needs the Debtor's approval for the SCD, this Settlement contract and the Debtor's deal
    /// hash. The release needs the FIDC's Pending Note for the SCD, under the lock of this Settlement contract and the FIDC's deal
    /// hash. So a change to any value of `terms` makes the Settle fail.
    ///
    /// The two transfers out of the SCD's balance move under authwits from the SCD that name this contract as the
    /// caller, with `nonce`. Both use the same `nonce`. They are calls to different contracts with different
    /// arguments, so the two authwits differ.
    #[external("private")]
    fn settle_origination(terms: OriginationTerms, nonce: Field) {
        let scd = self.msg_sender();
        let loan = terms.loan;

        self.internal._pay_debtor(terms, nonce, scd);
        self.call(CCB::at(terms.ccb).mint_approved(loan, scd, terms.debtor_deal_hash()));
        self.call(Stablecoin::at(loan.money).release(
            terms.fidc,
            scd,
            terms.price,
            terms.fidc_deal_hash(),
        ));
        self.internal._assign_ccb(terms, nonce, scd);
    }

    #[external("utility")]
    unconstrained fn forward_criteria(ccb: AztecAddress, money: AztecAddress, principal: u128, face: u128) -> Field {
        terms::forward_criteria(ccb, money, principal, face)
    }

    #[external("private")]
    fn settle_forward(terms: OriginationTerms, remaining: u128, nonce: Field) {
        let scd = self.msg_sender();
        let loan = terms.loan;
        let anchor = self.context.get_anchor_block_header().timestamp();
        assert(loan.maturity <= anchor + terms::DISCOUNT_PERIOD_SECONDS, "Tenor too long");
        assert(loan.maturity >= anchor + terms::DISCOUNT_PERIOD_SECONDS - terms::SETTLEMENT_WINDOW_SECONDS, "Stale origination");
        let price = loan.repayment_amount * 100 / 109;
        assert(terms.price == price, "Wrong forward price");
        let criteria = terms::forward_criteria(terms.ccb, loan.money, terms.loan_amount, loan.repayment_amount);
        self.internal._pay_debtor(terms, nonce, scd);
        self.call(CCB::at(terms.ccb).mint_approved(loan, scd, terms.debtor_deal_hash()));
        self.call(Stablecoin::at(loan.money).draw_down(terms.fidc, scd, remaining, price, criteria));
        self.internal._assign_ccb(terms, nonce, scd);
    }

    #[internal("private")]
    fn _pay_debtor(terms: OriginationTerms, nonce: Field, scd: AztecAddress) {
        self.call(Stablecoin::at(terms.loan.money).transfer_private_to_private(
            scd,
            terms.loan.debtor,
            terms.loan_amount,
            nonce,
        ));
    }

    #[internal("private")]
    fn _assign_ccb(terms: OriginationTerms, nonce: Field, scd: AztecAddress) {
        let loan = terms.loan;
        self.call(CCB::at(terms.ccb).transfer_private_to_private(
            scd,
            terms.fidc,
            loan.token_id(),
            loan.repayment_amount,
            nonce,
        ));
    }

    /// Settles a repayment at maturity. The holder burns the whole CCB of `terms.loan` and receives the Debtor's
    /// repayment, which the money contract holds for the bearer. The money contract is `terms.loan.money`. The token
    /// id binds it, so the holder cannot claim from any other.
    ///
    /// The caller is the holder. The release finds the Debtor's deposit only under the lock of this Settlement contract and the
    /// hash of the CCB the repayment binds, so the holder needs nothing from the Debtor. A deposit is released once.
    ///
    /// Fails before the maturity date of `terms.loan`. The check uses the time of the block that the transaction is
    /// anchored to. That block is in the past, so a claim can have to wait for the next block, but it is never early.
    ///
    /// The burn moves under an authwit from the holder that names this contract as the caller, with `nonce`.
    #[external("private")]
    fn settle_maturity(terms: MaturityTerms, nonce: Field) {
        let holder = self.msg_sender();
        let loan = terms.loan;
        assert(terms.ccb_amount == loan.repayment_amount, "The whole CCB must be handed in");
        assert(self.context.get_anchor_block_header().timestamp() >= loan.maturity, "The CCB has not matured");

        self.call(CCB::at(terms.ccb).burn_private(holder, loan.token_id(), terms.ccb_amount, nonce));
        self.call(Stablecoin::at(loan.money).release_repayment(
            holder,
            loan.repayment_amount,
            terms.repaid_ccb_hash(),
        ));
    }

    /// The hash of the Debtor's deal: the money, the loan amount, and the Debtor. The Debtor needs no other value
    /// of the Terms to compute it.
    #[external("utility")]
    unconstrained fn debtor_deal_hash(money: AztecAddress, loan_amount: u128, debtor: AztecAddress) -> Field {
        terms::debtor_deal_hash(money, loan_amount, debtor)
    }

    /// The hash of the FIDC's deal: the CCB leg for `loan`, with `fidc` as the recipient. The Leg amount is
    /// `loan.repayment_amount`.
    #[external("utility")]
    unconstrained fn fidc_deal_hash(ccb: AztecAddress, loan: LoanTerms, fidc: AztecAddress) -> Field {
        terms::fidc_deal_hash(
            Leg { instrument: ccb, token_id: loan.token_id(), amount: loan.repayment_amount },
            fidc,
        )
    }

    /// The hash of the CCB that a repayment binds: the CCB leg for `loan`. The Leg amount is
    /// `loan.repayment_amount`.
    #[external("utility")]
    unconstrained fn repaid_ccb_hash(ccb: AztecAddress, loan: LoanTerms) -> Field {
        terms::repaid_ccb_hash(Leg { instrument: ccb, token_id: loan.token_id(), amount: loan.repayment_amount })
    }
}
