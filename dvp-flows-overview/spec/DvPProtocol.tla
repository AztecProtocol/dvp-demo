---------------------------- MODULE DvPProtocol ----------------------------
EXTENDS Integers, FiniteSets

CONSTANTS
  Loans,
  L,
  F,
  P,
  Amounts,
  Funds,
  Funding,
  Commitment,
  CriteriaBindCcb,
  Approvals,
  SetAsides,
  Deposits,
  Withdrawals,
  Callers,
  CcbAddrs,
  Buyers,
  Freezable,
  RegulatorActs,
  TransferAmounts,
  PublicFeePayer,
  Lenders,
  A,
  Fee,
  FeeChoices,
  LenderCommitment,
  PledgeTo

Parties   == {"Debtor", "SCD", "FIDC", "Other", "Regulator"} \cup Lenders
Addresses == Parties \cup {"Settlement", "Lending"}
CcbSet    == {"CCB", "Fake"}

ApprovalMarkers == [loan : Loans, recipient : Parties, settlement : Addresses,
                    amount : Amounts]
PendingNotes    == [maker : Parties, taker : Parties, amount : Amounts,
                    releaser : Addresses, ccb : CcbSet, loan : Loans,
                    fidc : Parties]
DepositMarkers  == [releaser : Addresses, ccb : CcbSet, loan : Loans,
                    amount : Amounts]
DepositCalls    == [by : Parties, releaser : Addresses, ccb : CcbSet,
                    loan : Loans, amount : Amounts]

ASSUME /\ {L, F, P} \subseteq Amounts /\ Amounts \subseteq Nat
       /\ Funds \in [Parties -> Nat]
       /\ Funding \in {"PendingNote", "Allowance"}
       /\ Commitment \in Nat
       /\ CriteriaBindCcb \in BOOLEAN
       /\ Approvals \subseteq ApprovalMarkers
       /\ SetAsides \subseteq PendingNotes
       /\ Deposits \subseteq DepositCalls
       /\ Withdrawals \subseteq Loans
       /\ Callers \subseteq Parties /\ Buyers \subseteq Parties
       /\ CcbAddrs \subseteq CcbSet
       /\ Freezable \subseteq Parties \ {"Regulator"}
       /\ RegulatorActs \in BOOLEAN /\ PublicFeePayer \in BOOLEAN
       /\ TransferAmounts \subseteq Nat
       /\ Lenders \subseteq {"Lender"} /\ PledgeTo \subseteq Parties
       /\ A \in Nat /\ LenderCommitment \in Nat
       /\ FeeChoices \subseteq Nat /\ Fee \in FeeChoices
       /\ Lenders = {} => LenderCommitment = 0

HonestApproval(l) == [loan |-> l, recipient |-> "SCD", settlement |-> "Settlement",
                      amount |-> L]
HonestNote(l)     == [maker |-> "FIDC", taker |-> "SCD", amount |-> P,
                      releaser |-> "Settlement", ccb |-> "CCB", loan |-> l,
                      fidc |-> "FIDC"]
HonestDeposit(l)  == [by |-> "Debtor", releaser |-> "Settlement", ccb |-> "CCB",
                      loan |-> l, amount |-> F]
Marker(x)         == [releaser |-> x.releaser, ccb |-> x.ccb, loan |-> x.loan,
                      amount |-> x.amount]
Markers           == {Marker(x) : x \in Deposits}

VARIABLES
  bal,
  pending,
  allowance,
  allowanceLive,
  deposits,
  claimed,
  frozenInMoney,
  approvals,
  mintedNul,
  holder,
  pledge,
  credit,
  redeemed,
  seized,
  frozenInCcb,
  matured,
  mints,
  mintedTo,
  ccbTo,
  viaSettlement,
  released,
  drawn,
  payouts,
  paidTo,
  lastHolder,
  forced,
  leak,
  caller,
  loanRec

moneyVars == <<bal, pending, allowance, allowanceLive, deposits, claimed, credit>>
ccbVars   == <<approvals, mintedNul, holder, pledge, redeemed, seized>>
pledgeVars == <<pledge, redeemed, seized>>
regVars   == <<frozenInMoney, frozenInCcb>>
origHist  == <<mints, mintedTo, ccbTo, viaSettlement, released, drawn>>
matHist   == <<payouts, paidTo, lastHolder, forced, leak>>
lendVars  == <<loanRec>>
vars      == <<moneyVars, ccbVars, regVars, matured, origHist, matHist, caller, lendVars>>

NoParty == "None"

PledgeOf(p, lender, releaser, funded) ==
  [pledger |-> p, lender |-> lender, releaser |-> releaser, funded |-> funded]
NoPledge == PledgeOf(NoParty, NoParty, NoParty, FALSE)

LoanOf(p, lender, fee) == [open |-> TRUE, pledger |-> p, lender |-> lender, fee |-> fee]
NoLoan == [open |-> FALSE, pledger |-> NoParty, lender |-> NoParty, fee |-> 0]

R == A + Fee

LendingAuthority == "LendingAuthority"

IncrementUpToTwo(x) == IF x < 2 THEN x + 1 ELSE x

Init ==
  /\ bal = Funds
  /\ pending = [n \in SetAsides |-> 0]
  /\ allowance = IF Funding = "Allowance" THEN Commitment ELSE 0
  /\ allowanceLive = (Funding = "Allowance")
  /\ deposits = {} /\ claimed = {}
  /\ frozenInMoney = {} /\ frozenInCcb = {}
  /\ approvals = {} /\ mintedNul = {}
  /\ holder = [l \in Loans |-> "None"]
  /\ pledge = [l \in Loans |-> NoPledge]
  /\ credit = LenderCommitment
  /\ redeemed = {} /\ seized = {}
  /\ matured = {}
  /\ mints = [l \in Loans |-> 0]
  /\ mintedTo = [l \in Loans |-> NoParty]
  /\ ccbTo = [l \in Loans |-> NoParty]
  /\ viaSettlement = [l \in Loans |-> 0]
  /\ released = [n \in SetAsides |-> 0]
  /\ drawn = [l \in Loans |-> 0]
  /\ payouts = [d \in Markers |-> 0]
  /\ paidTo = [d \in Markers |-> NoParty]
  /\ forced = {}
  /\ lastHolder = [l \in Loans |-> NoParty]
  /\ leak = {}
  /\ caller = NoParty
  /\ loanRec = [l \in Loans |-> NoLoan]

-----------------------------------------------------------------------------

ApproveMint(a) ==
  /\ a \in Approvals
  /\ "Debtor" \notin frozenInCcb                    \* freeze:debtor-approve
  /\ a \notin approvals
  /\ approvals' = approvals \cup {a}
  /\ caller' = "Debtor"
  /\ UNCHANGED <<mintedNul, holder, pledgeVars, moneyVars, regVars, matured, origHist, matHist>>

WithdrawApproval(l) ==
  /\ l \in Withdrawals
  /\ "Debtor" \notin frozenInCcb                    \* freeze:debtor-withdraw
  /\ l \notin mintedNul
  /\ mintedNul' = mintedNul \cup {l}
  /\ caller' = "Debtor"
  /\ UNCHANGED <<approvals, holder, pledgeVars, moneyVars, regVars, matured, origHist, matHist>>

HasApproval(l, r, e, a) ==
  \E m \in approvals :
     /\ m.loan = l
     /\ m.recipient = r                             \* bind:recipient
     /\ m.settlement = e                                \* bind:settlement
     /\ m.amount = a                                \* bind:deal

DirectMint(c, l, r, a) ==
  /\ HasApproval(l, r, c, a)
  /\ l \notin mintedNul
  /\ mintedNul' = mintedNul \cup {l}
  /\ holder' = [holder EXCEPT ![l] = r]
  /\ mints' = [mints EXCEPT ![l] = @ + 1]
  /\ mintedTo' = [mintedTo EXCEPT ![l] = r]
  /\ ccbTo' = [ccbTo EXCEPT ![l] = r]
  /\ caller' = c
  /\ UNCHANGED <<approvals, pledgeVars, moneyVars, regVars, matured, viaSettlement, released, drawn, matHist>>

TransferCCB(c, l, to) ==
  /\ holder[l] \in Parties
  /\ c = holder[l]                                  \* auth:ccb-transfer
  /\ to \in Buyers /\ to # holder[l]
  /\ holder[l] \notin frozenInCcb                   \* freeze:ccb-transfer
  /\ holder' = [holder EXCEPT ![l] = to]
  /\ caller' = c
  /\ UNCHANGED <<approvals, mintedNul, pledgeVars, moneyVars, regVars, matured, origHist, matHist>>

BurnCCB(c, l) ==
  /\ holder[l] = c                                  \* auth:ccb-burn
  /\ c \notin frozenInCcb                           \* freeze:ccb-burn
  /\ holder' = [holder EXCEPT ![l] = "Burnt"]
  /\ lastHolder' = [lastHolder EXCEPT ![l] = holder[l]]
  /\ caller' = c
  /\ UNCHANGED <<approvals, mintedNul, pledgeVars, moneyVars, regVars, matured, origHist, payouts, paidTo, forced, leak>>

-----------------------------------------------------------------------------

SetAside(n) ==
  /\ Funding = "PendingNote"
  /\ n \in SetAsides
  /\ n.maker \notin frozenInMoney                   \* freeze:maker-set-aside
  /\ bal[n.maker] >= n.amount
  /\ bal' = [bal EXCEPT ![n.maker] = @ - n.amount]
  /\ pending' = [pending EXCEPT ![n] = @ + 1]
  /\ caller' = n.maker
  /\ UNCHANGED <<allowance, allowanceLive, deposits, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

Cancel(n) ==
  /\ Funding = "PendingNote"
  /\ n \in SetAsides
  /\ n.maker \notin frozenInMoney                   \* freeze:maker-cancel
  /\ pending[n] > 0
  /\ pending' = [pending EXCEPT ![n] = @ - 1]
  /\ bal' = [bal EXCEPT ![n.maker] = @ + n.amount]
  /\ caller' = n.maker
  /\ UNCHANGED <<allowance, allowanceLive, deposits, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

DirectRelease(c, n) ==
  /\ Funding = "PendingNote"
  /\ n \in SetAsides
  /\ n.releaser = c                                 \* lock:releaser
  /\ pending[n] > 0
  /\ pending' = [pending EXCEPT ![n] = @ - 1]
  /\ bal' = [bal EXCEPT ![n.taker] = @ + n.amount]
  /\ released' = [released EXCEPT ![n] = IncrementUpToTwo(@)]
  /\ caller' = c
  /\ UNCHANGED <<allowance, allowanceLive, deposits, claimed, credit, ccbVars, regVars, matured,
                 mints, mintedTo, ccbTo, viaSettlement, drawn, matHist>>

SetAllowance ==
  /\ Funding = "Allowance"
  /\ ~allowanceLive
  /\ "FIDC" \notin frozenInMoney
  /\ bal["FIDC"] >= Commitment
  /\ bal' = [bal EXCEPT !["FIDC"] = @ - Commitment]
  /\ allowance' = Commitment
  /\ allowanceLive' = TRUE
  /\ caller' = "FIDC"
  /\ UNCHANGED <<pending, deposits, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

CancelAllowance ==
  /\ Funding = "Allowance"
  /\ allowanceLive
  /\ "FIDC" \notin frozenInMoney
  /\ bal' = [bal EXCEPT !["FIDC"] = @ + allowance]
  /\ allowance' = 0
  /\ allowanceLive' = FALSE
  /\ caller' = "FIDC"
  /\ UNCHANGED <<pending, deposits, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

MakeRepayment(x) ==
  /\ x \in Deposits
  /\ x.by \notin frozenInMoney                      \* freeze:depositor
  /\ bal[x.by] >= x.amount
  /\ Marker(x) \notin deposits                      \* marker:unique
  /\ deposits' = deposits \cup {Marker(x)}
  /\ bal' = [bal EXCEPT ![x.by] = @ - x.amount]
  /\ caller' = x.by
  /\ UNCHANGED <<pending, allowance, allowanceLive, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

DirectReleaseRepayment(c, d, to) ==
  /\ d \in deposits
  /\ d.releaser = c                                 \* lock:deposit-releaser
  /\ d \notin claimed                               \* claimed:direct
  /\ claimed' = claimed \cup {d}
  /\ bal' = [bal EXCEPT ![to] = @ + d.amount]
  /\ payouts' = [payouts EXCEPT ![d] = @ + 1]
  /\ paidTo' = [paidTo EXCEPT ![d] = to]
  /\ caller' = c
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, credit, ccbVars, regVars, matured,
                 origHist, lastHolder, forced, leak>>

TransferMoney(c, from, to, a) ==
  /\ a \in TransferAmounts
  /\ from # to
  /\ c = from                                       \* auth:money-transfer
  /\ from \notin frozenInMoney                      \* freeze:money-transfer
  /\ bal[from] >= a
  /\ bal' = [bal EXCEPT ![from] = @ - a, ![to] = @ + a]
  /\ caller' = c
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

-----------------------------------------------------------------------------

SettleOrigination(taker, ccbAddr, loan, loanAmount, fidc, price) ==
  /\ IF ccbAddr = "CCB"
       THEN /\ HasApproval(loan, taker, "Settlement", loanAmount)
            /\ loan \notin mintedNul                \* mint:once
            /\ taker \notin frozenInCcb             \* freeze:scd-ccb
            /\ mintedNul' = mintedNul \cup {loan}
            /\ holder' = [holder EXCEPT ![loan] = fidc]  \* ccb:to-fidc
            /\ mints' = [mints EXCEPT ![loan] = @ + 1]
            /\ mintedTo' = [mintedTo EXCEPT ![loan] = taker]
            /\ ccbTo' = [ccbTo EXCEPT ![loan] = holder'[loan]]
            /\ viaSettlement' = [viaSettlement EXCEPT ![loan] = @ + 1]
       ELSE UNCHANGED <<mintedNul, holder, mints, mintedTo, ccbTo, viaSettlement>>
  /\ \/ /\ Funding = "PendingNote"
        /\ \E n \in SetAsides :
              /\ n.maker = fidc
              /\ n.taker = taker
              /\ n.releaser = "Settlement"
              /\ n.ccb = ccbAddr                    \* lock:ccb
              /\ n.loan = loan                      \* lock:loan
              /\ n.fidc = fidc                      \* lock:fidc
              /\ n.amount = price                   \* note:amount
              /\ pending[n] > 0
              /\ pending' = [pending EXCEPT ![n] = @ - 1]
              /\ released' = [released EXCEPT ![n] = IncrementUpToTwo(@)]
        /\ UNCHANGED <<allowance, allowanceLive, drawn>>
     \/ /\ Funding = "Allowance"
        /\ fidc = "FIDC" /\ taker = "SCD"
        /\ CriteriaBindCcb => ccbAddr = "CCB"       \* criteria:ccb
        /\ price = P                                \* price:recomputed
        /\ allowanceLive                            \* allowance:live
        /\ allowance >= price                       \* allowance:enough
        /\ allowance' = allowance - price
        /\ drawn' = [drawn EXCEPT ![loan] = @ + price]
        /\ UNCHANGED <<pending, released, allowanceLive>>
  /\ taker \notin frozenInMoney                     \* freeze:scd-money
  /\ bal[taker] >= loanAmount                        \* pay:own-funds
  /\ bal' = [bal EXCEPT ![taker] = @ + price - loanAmount, !["Debtor"] = @ + loanAmount]  \* pay:debtor
  /\ caller' = taker
  /\ UNCHANGED <<approvals, deposits, claimed, credit, pledgeVars, regVars, matured, matHist>>

SettleMaturity(claimant, ccbAddr, loan) ==
  /\ claimant \in Parties
  /\ loan \in matured                               \* maturity:check
  /\ IF ccbAddr = "CCB"
       THEN /\ holder[loan] = claimant              \* burn:holder
            /\ claimant \notin frozenInCcb          \* freeze:holder-ccb
            /\ holder' = [holder EXCEPT ![loan] = "Burnt"]
            /\ lastHolder' = [lastHolder EXCEPT ![loan] = holder[loan]]
       ELSE UNCHANGED <<holder, lastHolder>>
  /\ \E d \in deposits :
       /\ d.releaser = "Settlement" /\ d.loan = loan /\ d.amount = F
       /\ d.ccb = ccbAddr                           \* lock:deposit-ccb
       /\ d \notin claimed                          \* claimed:settlement
       /\ claimed' = claimed \cup {d}
       /\ payouts' = [payouts EXCEPT ![d] = @ + 1]
       /\ paidTo' = [paidTo EXCEPT ![d] = claimant]
  /\ bal' = [bal EXCEPT ![claimant] = @ + F]
  /\ leak' = IF PublicFeePayer THEN leak \cup {claimant} ELSE leak
  /\ caller' = claimant
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, credit, approvals, mintedNul, pledgeVars,
                 regVars, matured, origHist, forced>>

-----------------------------------------------------------------------------

LendPledge(c, ccbAddr, l, f) ==
  /\ "Lender" \in Lenders
  /\ l \notin matured                               \* pledge:before-maturity
  /\ IF ccbAddr = "CCB"
       THEN /\ holder[l] = c                        \* pledge:holder
            /\ c \notin frozenInCcb                 \* freeze:pledger
            /\ holder' = [holder EXCEPT ![l] = "Pledged"]  \* pledge:locks
            /\ pledge' = [pledge EXCEPT ![l] = PledgeOf(c, "Lender", "Lending", TRUE)]  \* pledge:lender
            /\ loanRec' = [loanRec EXCEPT ![l] = LoanOf(c, "Lender", f)]  \* loan:records
       ELSE UNCHANGED <<holder, pledge, loanRec>>
  /\ c = "FIDC"                                     \* credit:taker
  /\ CriteriaBindCcb => ccbAddr = "CCB"             \* credit:ccb
  /\ f = Fee                                        \* credit:fee
  /\ credit >= A                                    \* credit:enough
  /\ credit' = credit - A
  /\ bal' = [bal EXCEPT ![c] = @ + A]
  /\ caller' = c
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, claimed, approvals, mintedNul, redeemed,
                 seized, regVars, matured, origHist, matHist>>

DirectPledge(c, l, lender) ==
  /\ lender \in PledgeTo
  /\ holder[l] = c                                  \* auth:ccb-pledge
  /\ c \in Parties
  /\ c \notin frozenInCcb                           \* freeze:direct-pledger
  /\ holder' = [holder EXCEPT ![l] = "Pledged"]
  /\ pledge' = [pledge EXCEPT ![l] = PledgeOf(c, lender, c, FALSE)]
  /\ caller' = c
  /\ UNCHANGED <<approvals, mintedNul, redeemed, seized, moneyVars, regVars, matured, origHist, matHist, lendVars>>

LendRedeem(c, l) ==
  /\ holder[l] = "Pledged"
  /\ pledge[l].releaser = "Lending"                 \* pledge-lock:redeem
  /\ pledge[l].pledger = c                          \* redeem:pledger
  /\ loanRec[l].open /\ loanRec[l].pledger = c      \* redeem:record
  /\ c \notin frozenInMoney                         \* freeze:redeemer
  /\ bal[c] >= A + loanRec[l].fee
  /\ bal' = [bal EXCEPT ![c] = @ - (A + loanRec[l].fee), ![pledge[l].lender] = @ + (A + loanRec[l].fee)]  \* redeem:pays-lender
  /\ holder' = [holder EXCEPT ![l] = c]
  /\ pledge' = [pledge EXCEPT ![l] = NoPledge]
  /\ loanRec' = [loanRec EXCEPT ![l] = NoLoan]      \* redeem:closes-record
  /\ redeemed' = redeemed \cup {l}
  /\ caller' = c
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, claimed, credit, approvals, mintedNul,
                 seized, regVars, matured, origHist, matHist>>

LendClaim(c, l) ==
  /\ holder[l] = "Pledged"
  /\ pledge[l].releaser = "Lending"                 \* pledge-lock:claim
  /\ pledge[l].lender = c                           \* claim:lender
  /\ loanRec[l].open /\ loanRec[l].lender = c       \* claim:record
  /\ l \in matured                                  \* claim:after-maturity
  /\ holder' = [holder EXCEPT ![l] = c]
  /\ pledge' = [pledge EXCEPT ![l] = NoPledge]
  /\ loanRec' = [loanRec EXCEPT ![l] = NoLoan]      \* claim:closes-record
  /\ seized' = seized \cup {l}
  /\ caller' = c
  /\ UNCHANGED <<approvals, mintedNul, redeemed, moneyVars, regVars, matured, origHist, matHist>>

DirectReleasePledge(c, l, to) ==
  /\ holder[l] = "Pledged"
  /\ pledge[l].releaser = c                         \* pledge-lock:caller
  /\ to \in {pledge[l].pledger, pledge[l].lender}   \* release:to
  /\ holder' = [holder EXCEPT ![l] = to]
  /\ pledge' = [pledge EXCEPT ![l] = NoPledge]
  /\ caller' = c
  /\ UNCHANGED <<approvals, mintedNul, redeemed, seized, moneyVars, regVars, matured, origHist, matHist, lendVars>>

CancelCredit ==
  /\ "Lender" \in Lenders
  /\ credit > 0
  /\ "Lender" \notin frozenInMoney
  /\ bal' = [bal EXCEPT !["Lender"] = @ + credit]
  /\ credit' = 0
  /\ caller' = "Lender"
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, claimed, ccbVars, regVars, matured, origHist, matHist,
                 lendVars>>

ForceClose(l) ==
  /\ RegulatorActs
  /\ loanRec[l].open
  /\ loanRec' = [loanRec EXCEPT ![l] = NoLoan]
  /\ caller' = LendingAuthority                     \* forced:close-by-authority
  /\ UNCHANGED <<moneyVars, ccbVars, regVars, matured, origHist, matHist>>

LendingStep ==
  \/ \E c \in Callers, k \in CcbAddrs, l \in Loans, f \in FeeChoices : LendPledge(c, k, l, f)
  \/ \E c \in Callers, l \in Loans, to \in Parties : DirectPledge(c, l, to)
  \/ \E c \in Callers, l \in Loans : LendRedeem(c, l) \/ LendClaim(c, l)
  \/ \E c \in Callers, l \in Loans, to \in Parties : DirectReleasePledge(c, l, to)
  \/ CancelCredit
  \/ \E l \in Loans : ForceClose(l)

-----------------------------------------------------------------------------

FreezeMoney(p) ==
  /\ RegulatorActs /\ p \in Freezable /\ p \notin frozenInMoney
  /\ frozenInMoney' = frozenInMoney \cup {p}
  /\ caller' = "Regulator"
  /\ UNCHANGED <<frozenInCcb, moneyVars, ccbVars, matured, origHist, matHist>>

UnfreezeMoney(p) ==
  /\ RegulatorActs /\ p \in frozenInMoney
  /\ frozenInMoney' = frozenInMoney \ {p}
  /\ caller' = "Regulator"
  /\ UNCHANGED <<frozenInCcb, moneyVars, ccbVars, matured, origHist, matHist>>

FreezeCCB(p) ==
  /\ RegulatorActs /\ p \in Freezable /\ p \notin frozenInCcb
  /\ frozenInCcb' = frozenInCcb \cup {p}
  /\ caller' = "Regulator"
  /\ UNCHANGED <<frozenInMoney, moneyVars, ccbVars, matured, origHist, matHist>>

UnfreezeCCB(p) ==
  /\ RegulatorActs /\ p \in frozenInCcb
  /\ frozenInCcb' = frozenInCcb \ {p}
  /\ caller' = "Regulator"
  /\ UNCHANGED <<frozenInMoney, moneyVars, ccbVars, matured, origHist, matHist>>

ForceCancel(n) ==
  /\ RegulatorActs
  /\ Funding = "PendingNote"
  /\ n \in SetAsides
  /\ pending[n] > 0
  /\ pending' = [pending EXCEPT ![n] = @ - 1]
  /\ bal' = [bal EXCEPT ![n.maker] = @ + n.amount]
  /\ caller' = "Regulator"
  /\ UNCHANGED <<allowance, allowanceLive, deposits, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

ForceReleaseRepayment(d, to) ==
  /\ RegulatorActs
  /\ d \in deposits
  /\ d \notin claimed                               \* claimed:forced
  /\ claimed' = claimed \cup {d}
  /\ bal' = [bal EXCEPT ![to] = @ + d.amount]
  /\ payouts' = [payouts EXCEPT ![d] = @ + 1]
  /\ paidTo' = [paidTo EXCEPT ![d] = to]
  /\ forced' = forced \cup {d}
  /\ caller' = "Regulator"
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, credit, ccbVars, regVars, matured,
                 origHist, lastHolder, leak>>

ForceTransferMoney(from, to, a) ==
  /\ RegulatorActs
  /\ a \in TransferAmounts
  /\ from # to
  /\ bal[from] >= a
  /\ bal' = [bal EXCEPT ![from] = @ - a, ![to] = @ + a]
  /\ caller' = "Regulator"
  /\ UNCHANGED <<pending, allowance, allowanceLive, deposits, claimed, credit, ccbVars, regVars, matured, origHist, matHist>>

ForceTransferCCB(l, to) ==
  /\ RegulatorActs
  /\ holder[l] \in Parties
  /\ to \in Buyers \cup {"Regulator"} /\ to # holder[l]
  /\ holder' = [holder EXCEPT ![l] = to]
  /\ caller' = "Regulator"
  /\ UNCHANGED <<approvals, mintedNul, pledgeVars, moneyVars, regVars, matured, origHist, matHist>>

ForceReleasePledge(l, to) ==
  /\ RegulatorActs
  /\ holder[l] = "Pledged"
  /\ to \in Buyers \cup {"Regulator"} \cup Lenders
  /\ holder' = [holder EXCEPT ![l] = to]
  /\ pledge' = [pledge EXCEPT ![l] = NoPledge]
  /\ caller' = "Regulator"                          \* forced:regulator
  /\ UNCHANGED <<approvals, mintedNul, redeemed, seized, moneyVars, regVars, matured, origHist, matHist>>

RegulatorStep ==
  \/ \E p \in Parties : FreezeMoney(p) \/ UnfreezeMoney(p) \/ FreezeCCB(p) \/ UnfreezeCCB(p)
  \/ \E n \in SetAsides : ForceCancel(n)
  \/ \E d \in Markers, to \in Parties : ForceReleaseRepayment(d, to)
  \/ \E from, to \in Parties, a \in TransferAmounts : ForceTransferMoney(from, to, a)
  \/ \E l \in Loans, to \in Parties : ForceTransferCCB(l, to)
  \/ \E l \in Loans, to \in Parties : ForceReleasePledge(l, to)

-----------------------------------------------------------------------------

Mature(l) ==
  /\ l \notin matured
  /\ matured' = matured \cup {l}
  /\ caller' = caller
  /\ UNCHANGED <<moneyVars, ccbVars, regVars, origHist, matHist>>

-----------------------------------------------------------------------------
PartyStep ==
  \/ \E a \in Approvals : ApproveMint(a)
  \/ \E l \in Loans : WithdrawApproval(l)
  \/ \E c \in Callers, l \in Loans, r \in Parties, a \in Amounts : DirectMint(c, l, r, a)
  \/ \E c \in Callers, l \in Loans, to \in Parties : TransferCCB(c, l, to)
  \/ \E c \in Callers, l \in Loans : BurnCCB(c, l)
  \/ \E n \in SetAsides : SetAside(n) \/ Cancel(n)
  \/ \E c \in Callers, n \in SetAsides : DirectRelease(c, n)
  \/ SetAllowance \/ CancelAllowance
  \/ \E x \in Deposits : MakeRepayment(x)
  \/ \E c \in Callers, d \in Markers, to \in Parties : DirectReleaseRepayment(c, d, to)
  \/ \E c \in Callers, from, to \in Parties, a \in TransferAmounts : TransferMoney(c, from, to, a)
  \/ \E c \in Callers, k \in CcbAddrs, l \in Loans, la \in Amounts, f \in Parties, p \in Amounts :
        SettleOrigination(c, k, l, la, f, p)
  \/ \E c \in Callers, k \in CcbAddrs, l \in Loans : SettleMaturity(c, k, l)

Next ==
  \/ LendingStep
  \/ /\ PartyStep \/ RegulatorStep \/ \E l \in Loans : Mature(l)
     /\ UNCHANGED lendVars

Spec == Init /\ [][Next]_vars

HappyNext ==
  /\ \E l \in Loans :
    \/ ApproveMint(HonestApproval(l))
    \/ /\ Funding = "PendingNote"
       /\ pending[HonestNote(l)] = 0 /\ released[HonestNote(l)] = 0
       /\ SetAside(HonestNote(l))
    \/ SettleOrigination("SCD", "CCB", l, L, "FIDC", P)
    \/ Mature(l)
    \/ (holder[l] = "FIDC" /\ MakeRepayment(HonestDeposit(l)))
    \/ SettleMaturity("FIDC", "CCB", l)
  /\ UNCHANGED lendVars

HappySpec == Init /\ [][HappyNext]_vars /\ WF_vars(HappyNext)

-----------------------------------------------------------------------------

PartyOrNone == Parties \cup {NoParty}

TypeOK ==
  /\ bal \in [Parties -> Nat]
  /\ pending \in [SetAsides -> Nat]
  /\ allowance \in Nat /\ allowanceLive \in BOOLEAN
  /\ Markers \subseteq DepositMarkers
  /\ deposits \subseteq Markers /\ claimed \subseteq deposits
  /\ frozenInMoney \subseteq Parties /\ frozenInCcb \subseteq Parties
  /\ approvals \subseteq Approvals
  /\ mintedNul \subseteq Loans
  /\ holder \in [Loans -> Parties \cup {"None", "Burnt", "Pledged"}]
  /\ \A l \in Loans : pledge[l] \in [pledger : PartyOrNone, lender : PartyOrNone,
                                      releaser : Addresses \cup {NoParty}, funded : BOOLEAN]
  /\ credit \in Nat
  /\ redeemed \subseteq Loans /\ seized \subseteq Loans
  /\ matured \subseteq Loans
  /\ mints \in [Loans -> Nat] /\ viaSettlement \in [Loans -> Nat]
  /\ mintedTo \in [Loans -> PartyOrNone] /\ ccbTo \in [Loans -> PartyOrNone]
  /\ released \in [SetAsides -> 0..2] /\ drawn \in [Loans -> Nat]
  /\ payouts \in [Markers -> Nat]
  /\ paidTo \in [Markers -> PartyOrNone]
  /\ lastHolder \in [Loans -> PartyOrNone]
  /\ forced \subseteq claimed
  /\ leak \subseteq Parties
  /\ caller \in PartyOrNone \cup {LendingAuthority}
  /\ \A l \in Loans : loanRec[l] \in [open : BOOLEAN, pledger : PartyOrNone, lender : PartyOrNone,
                                       fee : FeeChoices \cup {0}]

RECURSIVE PendingTotal(_)
PendingTotal(S) ==
  IF S = {} THEN 0
  ELSE LET n == CHOOSE x \in S : TRUE
       IN  n.amount * pending[n] + PendingTotal(S \ {n})

RECURSIVE DepositTotal(_)
DepositTotal(S) ==
  IF S = {} THEN 0
  ELSE LET d == CHOOSE x \in S : TRUE
       IN  d.amount + DepositTotal(S \ {d})

BalTotal(b) == b["Debtor"] + b["SCD"] + b["FIDC"] + b["Other"] + b["Regulator"]
               + (IF "Lender" \in Lenders THEN b["Lender"] ELSE 0)

Held == DepositTotal(deposits \ claimed)

Total == BalTotal(Funds) + (IF Funding = "Allowance" THEN Commitment ELSE 0) + LenderCommitment

Conservation ==
  BalTotal(bal) + PendingTotal(SetAsides) + allowance + credit + Held = Total

MintOnce == \A l \in Loans : mints[l] <= 1

MintNeedsApproval ==
  \A l \in Loans : holder[l] # "None" =>
     /\ l \in mintedNul
     /\ mints[l] > 0
     /\ \E m \in approvals : m.loan = l

FidcProtected ==
  /\ \A n \in SetAsides : (n.releaser = "Settlement" /\ n.ccb = "CCB" /\ released[n] > 0) =>
        /\ n.fidc = n.maker
        /\ ccbTo[n.loan] = n.fidc
  /\ \A l \in Loans : drawn[l] > 0 => (ccbTo[l] = "FIDC" /\ drawn[l] = P)

PaysOncePerCCB ==
  \A n1, n2 \in SetAsides :
     (/\ n1.releaser = "Settlement" /\ n2.releaser = "Settlement"
      /\ n1.ccb = "CCB" /\ n2.ccb = "CCB"
      /\ n1.loan = n2.loan /\ n1.maker = n2.maker
      /\ released[n1] > 0 /\ released[n2] > 0)
     => (n1 = n2 /\ released[n1] = 1)

RepaymentToBurner ==
  \A d \in Markers \ forced : (d.releaser = "Settlement" /\ d.ccb = "CCB" /\ payouts[d] > 0) =>
     /\ d.amount = F
     /\ holder[d.loan] = "Burnt"
     /\ paidTo[d] = lastHolder[d.loan]

PayoutOnce == \A d \in Markers : payouts[d] <= 1

NoEarlyClaim ==
  \A d \in Markers \ forced : (d.releaser = "Settlement" /\ payouts[d] > 0) => d.loan \in matured

BurnNeedsHolder ==
  \A l \in Loans : holder[l] = "Burnt" => (mints[l] > 0 /\ lastHolder[l] \in Parties)

\* The Debtor never sees the address of a claimant (docs/PHASE_2.md, Notes).
\* This is true by construction when PublicFeePayer = FALSE: the model has no
\* other leak. It records the condition. It is not a proof of privacy.
DebtorNeverLearnsHolder == leak \subseteq {"Debtor"}

-----------------------------------------------------------------------------

DebtorProtected ==
  [][ \A l \in Loans : mints'[l] > mints[l] =>
        \E m \in approvals :
           /\ m.loan = l /\ m.settlement = "Settlement" /\ m.recipient = mintedTo'[l]
           /\ caller' # "Debtor" => bal'["Debtor"] = bal["Debtor"] + m.amount ]_vars

Monotone ==
  [][ /\ approvals \subseteq approvals' /\ mintedNul \subseteq mintedNul'
      /\ deposits \subseteq deposits' /\ claimed \subseteq claimed'
      /\ matured \subseteq matured'
      /\ \A l \in Loans : holder[l] = "Burnt" => holder'[l] = "Burnt"
      /\ \A l \in Loans : holder[l] # "None" => holder'[l] # "None" ]_vars

FrozenHoldingsDoNotDecrease ==
  [][ \/ caller' = "Regulator"
      \/ /\ \A p \in frozenInMoney : bal'[p] >= bal[p]
         /\ \A l \in Loans : holder[l] \in frozenInCcb => holder'[l] = holder[l] ]_vars

FrozenMakerCannotCancel ==
  [][ \/ caller' = "Regulator"
      \/ \A n \in SetAsides :
           (n.maker \in frozenInMoney /\ n.maker # n.taker /\ pending'[n] < pending[n])
           => bal'[n.maker] = bal[n.maker] ]_vars

FrozenScdCannotSettle ==
  [][ \A l \in Loans : viaSettlement'[l] > viaSettlement[l]
         => mintedTo'[l] \notin (frozenInMoney \cup frozenInCcb) ]_vars

FrozenDebtorCannotApprove ==
  [][ "Debtor" \in frozenInCcb =>
        /\ approvals' = approvals
        /\ \A l \in Loans : (l \in mintedNul' /\ l \notin mintedNul) => mints'[l] > mints[l] ]_vars

NoTheft ==
  [][ \A p \in Parties : bal'[p] < bal[p] => caller' \in {p, "Regulator"} ]_vars

NoCcbTheft ==
  [][ \A l \in Loans : (holder[l] \in Parties /\ holder'[l] # holder[l])
         => caller' \in {holder[l], "Regulator"} ]_vars

Claimable(d) ==
  \/ d.releaser \in Parties
  \/ d.ccb # "CCB"
  \/ /\ d.amount = F
     /\ \/ holder[d.loan] \in Parties
        \/ holder[d.loan] = "Pledged"
        \/ (holder[d.loan] = "None" /\ d.loan \notin mintedNul)
StuckDepositStaysStuck ==
  [][ \/ caller' = "Regulator"
      \/ \A d \in deposits \ claimed : ~Claimable(d) => d \notin claimed' ]_vars

-----------------------------------------------------------------------------

PledgeConsistent == \A l \in Loans : (holder[l] = "Pledged") <=> (pledge[l] # NoPledge)

Unlocked(l) == holder[l] = "Pledged" /\ holder'[l] # "Pledged"

ReleaseToPledgerOrLender ==
  [][ \A l \in Loans : Unlocked(l) =>
        \/ caller' = "Regulator"
        \/ holder'[l] \in {pledge[l].pledger, pledge[l].lender} ]_vars

PledgerProtected ==
  [][ \A l \in Loans : (Unlocked(l) /\ pledge[l].releaser = "Lending") =>
        \/ caller' = "Regulator"
        \/ (holder'[l] = pledge[l].pledger /\ caller' = pledge[l].pledger)
        \/ (holder'[l] = pledge[l].lender /\ caller' = pledge[l].lender /\ l \in matured) ]_vars

ReleaseByReleaser ==
  [][ \A l \in Loans : Unlocked(l) =>
        \/ caller' = "Regulator"
        \/ pledge[l].releaser = "Lending"
        \/ caller' = pledge[l].releaser ]_vars

LenderProtected ==
  [][ \A l \in Loans : (Unlocked(l) /\ pledge[l].funded /\ holder'[l] # pledge[l].lender) =>
        \/ caller' = "Regulator"
        \/ bal'[pledge[l].lender] = bal[pledge[l].lender] + R ]_vars

LoanMatchesPledge ==
  \A l \in Loans :
    /\ loanRec[l].open <=> (pledge[l] # NoPledge /\ pledge[l].releaser = "Lending")
    /\ loanRec[l].open =>
          /\ loanRec[l].pledger = pledge[l].pledger /\ loanRec[l].lender = pledge[l].lender
          /\ loanRec[l].fee = Fee

PartiesKeepTheRecord ==
  [][ (LoanMatchesPledge /\ caller' \notin {"Regulator", LendingAuthority}) => LoanMatchesPledge' ]_vars

OnlyTheLendingAuthorityClosesALoanAlone ==
  [][ \A l \in Loans : (loanRec[l].open /\ ~loanRec'[l].open /\ holder'[l] = holder[l])
        => caller' = LendingAuthority ]_vars

AdvanceNeedsPledge ==
  [][ credit' < credit =>
        \/ caller' = "Lender"
        \/ /\ caller' = "FIDC"
           /\ credit' = credit - A /\ bal'["FIDC"] = bal["FIDC"] + A
           /\ \E l \in Loans :
                 /\ holder[l] = "FIDC" /\ holder'[l] = "Pledged" /\ l \notin matured
                 /\ pledge'[l] = PledgeOf("FIDC", "Lender", "Lending", TRUE)
                 /\ loanRec'[l].open /\ loanRec'[l].fee = Fee ]_vars

-----------------------------------------------------------------------------

AllClosed == \A l \in Loans : holder[l] = "Burnt" /\ payouts[Marker(HonestDeposit(l))] = 1
EventuallyAllClosed == <>AllClosed

-----------------------------------------------------------------------------

W_AllClosed == ~AllClosed

W_NoStuckDeposit == \A d \in deposits \ claimed : Claimable(d)

W_BurnNeedsRepayment ==
  \A l \in Loans : holder[l] = "Burnt" => \E d \in claimed : d.loan = l

W_FrozenPartyNotSettled ==
  [][ \A l \in Loans : mints'[l] > mints[l]
         => ("Debtor" \notin frozenInCcb /\ "FIDC" \notin frozenInMoney) ]_vars

W_MoneyFrozenHolderCannotClaim ==
  [][ \A l \in Loans : (holder[l] \in Parties /\ holder'[l] = "Burnt" /\ lastHolder'[l] \in frozenInMoney)
         => bal' = bal ]_vars

W_FrozenMovesNoMoney ==
  [][ caller' \in frozenInMoney => \A p \in Parties \ {caller'} : bal'[p] <= bal[p] ]_vars

W_StuckDepositNeverRecovered ==
  [][ \A d \in deposits \ claimed : ~Claimable(d) => d \notin claimed' ]_vars

W_NoForcedReturn ==
  ~ \E d \in forced : d.releaser \in frozenInMoney /\ paidTo[d] = d.releaser

W_NoForceRedeem ==
  ~ \E l \in Loans :
       /\ lastHolder[l] = "Regulator" /\ ccbTo[l] = "FIDC"
       /\ "FIDC" \in frozenInCcb /\ bal["FIDC"] = Funds["FIDC"] - P + F
       /\ bal["Regulator"] = Funds["Regulator"] /\ bal["Other"] = Funds["Other"]

W_FidcPaysAgreedPrice ==
  \A n \in SetAsides : (n.releaser = "Settlement" /\ released[n] > 0) => n.amount = P

W_DebtorPaidAgreedAmount ==
  [][ \A l \in Loans : (viaSettlement'[l] > viaSettlement[l] /\ caller' # "Debtor")
         => bal'["Debtor"] >= bal["Debtor"] + L ]_vars

W_ReleaseDeliversCCB ==
  \A n \in SetAsides : released[n] > 0 => ccbTo[n.loan] = n.fidc

W_OnlyDebtorRepays ==
  \A l \in Loans : holder[l] = "Burnt" => bal["Other"] >= Funds["Other"]

W_LenderNeverTakesCcb == seized = {}

W_LenderNeverCollects ==
  ~ \E l \in Loans : l \in seized /\ lastHolder[l] = "Lender" /\ payouts[Marker(HonestDeposit(l))] = 1

W_RedeemOnlyBeforeMaturity == [][ \A l \in Loans : l \in redeemed' \ redeemed => l \notin matured ]_vars

W_NoCloseAfterRedeem == ~(AllClosed /\ redeemed = Loans)

W_FrozenFidcKeepsCollateral == ~ \E l \in seized : "FIDC" \in frozenInMoney

W_FrozenPledgerKeepsPledge ==
  [][ \A l \in Loans : (Unlocked(l) /\ pledge[l].pledger \in frozenInCcb /\ caller' # "Regulator")
         => holder'[l] = pledge[l].pledger ]_vars

W_RegulatorNeverReleasesPledge == [][ \A l \in Loans : Unlocked(l) => caller' # "Regulator" ]_vars

W_AdvanceNeedsRealCcb ==
  [][ credit' < credit /\ caller' # "Lender" => \E l \in Loans : holder'[l] = "Pledged" /\ holder[l] # "Pledged" ]_vars

W_RecordAlwaysMatches == LoanMatchesPledge

W_AuthorityNeverClosesALoan ==
  [][ \A l \in Loans : (loanRec[l].open /\ ~loanRec'[l].open) => holder'[l] # holder[l] ]_vars

W_AllowanceNeverShort ==
  ~ \E l \in Loans :
       /\ HonestApproval(l) \in approvals /\ l \notin mintedNul
       /\ allowanceLive /\ allowance < P
=============================================================================
