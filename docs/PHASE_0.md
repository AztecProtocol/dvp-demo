### Phase 0: Off chain preparation

#### Forward flow agreement (once, before any loan)
1) The SCD and an FIDC enter a forward flow agreement. The FIDC commits liquidity up to an agreed amount.
2) The agreement fixes which loans qualify. P, the price of a CCB, is not negotiated per loan. It follows from the loan's terms by a fixed discount formula (see Price in PHASE_1.md).
3) The SCD sells every loan that qualifies to the FIDC, and each sale draws down on what is left of the commitment. There is no Offer of Assignment per loan.

#### Lending agreement (once, before any loan)
1) The FIDC and a Lender enter a lending agreement. The Lender commits liquidity up to an agreed amount.
2) The agreement fixes which CCBs the FIDC can pledge (the CCB contract and the face value), the advance as a part of the face value, and the fee of each loan, which is a fixed amount of money (see PHASE_2.md).
3) The Lender sets the whole commitment aside in the money contract as an allowance for the FIDC, under a lock that names the Lending contract and holds the hash of the criteria. Each pledge draws its advance from what is left.

#### Step 1
1) The Debtor sends a loan request to the SCD. For now it contains only the term length, the value and a basic interest.
2) The SCD can revise the terms and performs KYC.
3) The SCD checks that the loan qualifies under the forward flow agreement and that enough of the commitment is left to cover P.

#### Step 2
1) The SCD accepts the loan request. The loan draws down P on the FIDC's commitment (the FIDC is the eventual owner).
2) The SCD notifies the FIDC of the drawdown, with the loan's terms and P.
3) The SCD sends the Debtor a signed loan proposal for it to sign.

#### Stretch goal: the liquidity commitment on-chain
The stretch goal is built (`set_allowance`, `draw_down` and `settle_forward`). Without it everything above is off-chain. The stretch goal (see Stretch goals in PHASE_1.md) puts the liquidity commitment on-chain and lets it broker the deal, so the SCD deals with the commitment and never with the FIDC. Phase 0 then changes as follows:
1) Once, before any loan, the SCD and the FIDC still make the forward flow agreement off-chain, and the criteria stay there. The FIDC then sets the whole commitment aside in the money contract as an allowance for the SCD, under a lock that holds the hash of the criteria.
2) In step 1.3, the SCD reads what is left of the commitment from the money contract. It knows the criteria from the agreement.
3) Step 2.2 goes. There is no drawdown notice, and the FIDC learns of a loan when it receives the CCB.
