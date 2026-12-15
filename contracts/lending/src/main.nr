pub mod loan_note;
pub mod terms;

use aztec::macros::aztec;

#[aztec]
pub contract Lending {
    use aztec::{
        macros::{events::event, functions::{external, initializer}, storage::storage},
        messages::delivery::MessageDelivery,
        protocol::address::AztecAddress,
        state_vars::Owned,
    };
    use ccb::{CCB, loan_terms::LoanTerms};
    use compliance::regulation;
    use crate::loan_note::{Loan, LoanNotes};
    use crate::terms::{self, PledgeTerms};
    use stablecoin::Stablecoin;

    /// A pledge of a whole CCB. Sent privately to the Lender. It carries the five values behind the token id, so
    /// that the Lender can claim the repayment if it takes the CCB. The CCB contract does not send them: it knows
    /// that the CCB is on hold, and not why. The Regulator of this contract is not sent them either. It has the
    /// Loan Note, which names the CCB by its token id.
    #[event]
    pub struct Pledged {
        pub pledger: AztecAddress,
        pub lender: AztecAddress,
        pub ccb: AztecAddress,
        pub debtor: AztecAddress,
        pub money: AztecAddress,
        pub repayment_amount: u128,
        pub maturity: u64,
        pub salt: Field,
    }

    #[storage]
    struct Storage<Context> {
        loans: Owned<LoanNotes<Context>, Context>,
    }

    /// Sets the Regulator of this contract. It is sent each Loan Note, and it can close a loan. It has no power in
    /// the CCB contract or in the money contract, which have their own Regulators.
    #[external("public")]
    #[initializer]
    fn constructor(regulator: AztecAddress) {
        regulation::address(self.context).initialize(regulator);
    }

    /// Pledges a CCB for an advance. The whole CCB of `terms.loan` leaves the caller's balance and is on hold in the
    /// CCB contract, the advance goes from the Lender's commitment to the caller, and a Loan Note records the loan.
    /// All three happen, or none.
    ///
    /// This contract is the custodian of the hold. The Regulator of the CCB contract must have approved it as one.
    /// The CCB contract knows that the CCB is on hold for this contract. It does not know the Lender or the terms.
    ///
    /// The caller is the holder of the CCB. The advance is `ADVANCE_PERCENT` of the repayment amount of the CCB.
    /// This contract computes it, so the caller cannot ask for more.
    ///
    /// `fee` is the fixed amount that the caller pays with the advance when it redeems. It does not change with
    /// time. The caller names it, and the Lender's commitment decides it: the draw-down needs the Lender's
    /// commitment for the caller, under the lock of this contract and the criteria of `terms` and `fee`. A pledge
    /// with a different fee finds no commitment. The criteria name the CCB contract, so a pledge in another
    /// contract draws nothing. `remaining` is what is left of the commitment, as `Stablecoin.allowance_left` gives
    /// it.
    ///
    /// The Hold Note is locked under this contract and the pledge hash of `terms` and `fee`, which names the
    /// Lender. So only a Loan Note of that Lender ends the hold. Only `redeem` and
    /// `claim_collateral` end the hold. The CCB contract sends the Hold Note to the Lender too, whose wallet needs it
    /// to take the CCB.
    ///
    /// The Loan Note holds the advance and the fee. It is sent to the caller, to the Lender and to the Regulator.
    /// `Pledged` is sent to the Lender.
    ///
    /// Fails at or after the maturity date of the CCB. The pledge moves under an authwit from the caller that names
    /// this contract as the caller, with `nonce`.
    #[external("private")]
    fn pledge(terms: PledgeTerms, fee: u128, remaining: u128, nonce: Field) {
        let pledger = self.msg_sender();
        let loan = terms.loan;
        let principal = terms.advance();
        terms::limit_to_before_maturity(self.context, loan.maturity);

        let pledge_hash = terms.pledge_hash_for_a_principal(principal, fee);
        self.call(CCB::at(terms.ccb).hold(
            pledger,
            loan.token_id(),
            loan.repayment_amount,
            pledge_hash,
            terms.lender,
            nonce,
        ));
        self.call(Stablecoin::at(loan.money).draw_down(
            terms.lender,
            pledger,
            remaining,
            principal,
            terms.criteria(fee),
        ));

        let regulator = regulation::address(self.context).read();
        let loan_note = self.storage.loans.at(pledger).open(terms.lender, terms.ccb, loan.token_id(), principal, fee);
        loan_note.deliver(MessageDelivery::onchain_constrained());
        loan_note.deliver_to(terms.lender, MessageDelivery::onchain_constrained());
        loan_note.deliver_to(regulator, MessageDelivery::onchain_constrained());

        self.emit(Pledged {
            pledger,
            lender: terms.lender,
            ccb: terms.ccb,
            debtor: loan.debtor,
            money: loan.money,
            repayment_amount: loan.repayment_amount,
            maturity: loan.maturity,
            salt: loan.salt,
        }).deliver_to(terms.lender, MessageDelivery::onchain_constrained());
    }

    /// Redeems a pledged CCB. The caller pays the advance and the fee to the Lender, the CCB returns to the caller's
    /// balance, and the Loan Note is spent. All three happen, or none.
    ///
    /// The caller is the pledger. This contract reads the advance and the fee from the Loan Note, so the caller
    /// cannot pay less. The amount is the same on each day.
    ///
    /// There is no last date. A redeem works until the Lender takes the CCB with `claim_collateral`. The two
    /// spend the same Loan Note and the same Hold Note, so one of them succeeds.
    ///
    /// The CCB contract gives the CCB to the address that this contract names. This contract names the caller, and
    /// the Loan Note is stored under the caller, so nobody redeems the CCB of another pledger.
    ///
    /// The payment moves under an authwit from the caller that names this contract as the caller, with `nonce`.
    #[external("private")]
    fn redeem(terms: PledgeTerms, nonce: Field) {
        let pledger = self.msg_sender();
        let loan = terms.loan;
        let loan_note = self.storage.loans.at(pledger).close(terms.lender, terms.ccb, loan.token_id());

        self.call(Stablecoin::at(loan.money).transfer_private_to_private(
            pledger,
            terms.lender,
            loan_note.principal + loan_note.fee,
            nonce,
        ));
        self.call(CCB::at(terms.ccb).redeem(
            pledger,
            pledger,
            loan.token_id(),
            loan.repayment_amount,
            terms.pledge_hash_for_a_principal(loan_note.principal, loan_note.fee),
        ));
    }

    /// Takes a pledged CCB that its pledger did not redeem. The CCB goes to the Lender, which can then claim the
    /// repayment as the holder. The Loan Note is spent. The Lender gets no fee.
    ///
    /// The caller is the Lender that the Loan Note names. The CCB contract does not check who receives the CCB, so
    /// this check is the only one. Fails before the maturity date of the CCB. The check
    /// uses the time of the block that the transaction is anchored to. That block is in the past, so a claim can
    /// have to wait for the next block, but it is never early.
    #[external("private")]
    fn claim_collateral(terms: PledgeTerms, pledger: AztecAddress) {
        let lender = self.msg_sender();
        let loan = terms.loan;
        assert(lender == terms.lender, "Only the Lender takes the collateral");
        assert(self.context.get_anchor_block_header().timestamp() >= loan.maturity, "The CCB has not matured");
        let loan_note = self.storage.loans.at(pledger).close(lender, terms.ccb, loan.token_id());

        self.call(CCB::at(terms.ccb).redeem(
            pledger,
            lender,
            loan.token_id(),
            loan.repayment_amount,
            terms.pledge_hash_for_a_principal(loan_note.principal, loan_note.fee),
        ));
    }

    /// Removes the Loan Note of `pledger` with `lender` on one CCB. Only the Regulator can call this.
    ///
    /// It does not move the CCB. `CCB.force_redeem` moves a CCB that is on hold and does not remove the Loan Note.
    /// The Regulator of the CCB contract calls that function. The two Regulators act together, in each order.
    #[external("private")]
    fn force_close(pledger: AztecAddress, lender: AztecAddress, ccb: AztecAddress, token_id: Field) {
        let regulator = regulation::address(self.context).read();
        assert(self.msg_sender() == regulator, "caller is not regulator");

        let _ = self.storage.loans.at(pledger).close(lender, ccb, token_id);
    }

    /// The open loan of `pledger` on one CCB, as far as this wallet can tell. Only the wallets of the pledger, of
    /// the Lender and of the Regulator are sent the Loan Notes.
    #[external("utility")]
    unconstrained fn loan_of(pledger: AztecAddress, ccb: AztecAddress, token_id: Field) -> Loan {
        self.storage.loans.at(pledger).one_loan_on(ccb, token_id)
    }

    /// The criteria of a Lender's commitment for CCBs of `ccb` with the face value `face`, paid in `money`, for the
    /// fixed fee `fee`.
    #[external("utility")]
    unconstrained fn lending_criteria(ccb: AztecAddress, money: AztecAddress, face: u128, fee: u128) -> Field {
        terms::lending_criteria(ccb, money, face, fee)
    }

    /// The hash that the Hold Note of `loan` is locked under, for the fixed fee `fee`.
    #[external("utility")]
    unconstrained fn pledge_hash(loan: LoanTerms, lender: AztecAddress, fee: u128) -> Field {
        terms::pledge_hash(loan.money, terms::advance_for(loan.repayment_amount), fee, loan.maturity, lender)
    }

    /// The advance for a CCB with the face value `face`.
    #[external("utility")]
    unconstrained fn advance_for(face: u128) -> u128 {
        terms::advance_for(face)
    }
}
