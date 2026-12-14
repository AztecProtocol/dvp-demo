## DvP flow
### Summary of objectives
#### Situation
Debtors want money from lenders. In exchange they mint CCBs. A CCB obliges the debtor to repay the lender, with interest, by the maturity date. CCBs can be transferred between parties, and are semi-fungible 1155 tokens.
#### Complication
No party trusts another. Nobody will send the CCB or the money without a guarantee of receiving the other (counterparty risk).
#### Solution
Each step is an atomic swap.

### Novel features
All actions are private, so external observers of the blockchain learn nothing. The Regulator can view all activity of all participants. Every action sends the Regulator an encrypted log that only the Regulator can decrypt.

The money token contract and the CCB token contract have two novel features:
- The Regulator can freeze an individual registrant, who can then make no further transfers.
- The Regulator can transfer any registrant's tokens (money or CCB).

A mint or a burn of money publishes no amount. The money contract keeps no public total supply, and the Regulator computes the supply from the mints and the burns that it is sent. No step of the DvP flow mints or burns money.

### Roles
1) Debtor (signs the creation of a CCB in exchange for money)
2) SCD (sends money in exchange for the CCB)
3) FIDC (buys the CCB from the lender in exchange for money)
4) Lender (pays the FIDC an advance for a pledged CCB)
5) Regulator (admin powers over all accounts, and viewing rights over all transactions). Each contract has its own Regulator. In the demo they are three actors: the CCB Authority, the Stablecoin Authority and the Lending Authority

### Aztec specifics
1) The Stablecoin is an AIP-20 contract and the CCB is a multi-token contract
2) Settlement contract uses the non-custodial escrow-kit flow, extended to three parties, for origination (see PHASE_1.md). A Lending contract lets the FIDC pledge the CCB for an advance, keeps a record of each loan, and returns the CCB for the advance and a fixed fee (see PHASE_2.md). At maturity the money contract holds the repayment (see PHASE_3.md)
3) Assume an ephemeral deployer that deploys all needed aztec contracts except for user account contracts


### Core flows
#### Preparation
See PHASE_0.md
#### Credit origination and transfer
See PHASE_1.md
#### Collateralisation
See PHASE_2.md
#### Maturity
See PHASE_3.md

### Regulator flows
See REGULATOR.md

### Governance
See GOVERNANCE.md
