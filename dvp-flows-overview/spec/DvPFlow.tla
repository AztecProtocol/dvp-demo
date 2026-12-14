------------------------------ MODULE DvPFlow ------------------------------
EXTENDS Integers, FiniteSets

CONSTANTS L,
          F,
          P,
          C,
          D0,
          S0,
          F0,
          A,
          R,
          Fee,
          LC

ASSUME /\ L \in Nat /\ F \in Nat /\ P \in Nat /\ C \in Nat
       /\ D0 \in Nat /\ S0 \in Nat /\ F0 \in Nat
       /\ A \in Nat /\ R \in Nat /\ LC \in Nat /\ Fee \in Nat
       /\ L <= P /\ P <= F /\ P <= C
       /\ D0 + L >= F
       /\ 0 < A /\ A < R /\ R <= F
       /\ R = A + Fee
       /\ A <= LC
       /\ F0 + A >= R

Parties  == {"Debtor", "SCD", "FIDC", "Lender"}
Stages   == {"Start", "Signed", "Settled", "Pledged", "Redeemed", "Repaid", "Closed"}
Holders  == {"None", "FIDC", "Pledged", "Burnt"}
Nulls    == {"approved", "minted", "repayMarker", "claimed"}
Facts    == {"loanTerms", "fidcIdentity", "ccbHolder", "pledge"}
Total    == D0 + S0 + C + F0 + LC
AfterSettle == {"Settled", "Pledged", "Redeemed", "Repaid", "Closed"}
AfterPledge == {"Pledged", "Redeemed", "Repaid", "Closed"}
AfterRedeem == {"Redeemed", "Repaid", "Closed"}

VARIABLES pc,
          bal,
          allowance,
          credit,
          held,
          ccb,
          nullifiers,
          cancelled,
          matured,
          knows

vars == <<pc, bal, allowance, credit, held, ccb, nullifiers, cancelled, matured, knows>>

Init ==
  /\ pc = "Start"
  /\ bal = [p \in Parties |-> CASE p = "Debtor" -> D0
                               [] p = "SCD"    -> S0
                               [] p = "FIDC"   -> F0
                               [] p = "Lender" -> 0]
  /\ allowance = C
  /\ credit = LC
  /\ held = 0
  /\ ccb = "None"
  /\ nullifiers = {}
  /\ cancelled = FALSE
  /\ matured = FALSE
  /\ knows = [p \in Parties |-> IF p = "SCD" THEN {"fidcIdentity"} ELSE {}]

-----------------------------------------------------------------------------
ApproveMint ==
  /\ pc = "Start"
  /\ pc' = "Signed"
  /\ nullifiers' = nullifiers \cup {"approved"}
  /\ knows' = [knows EXCEPT !["Debtor"] = @ \cup {"loanTerms"},
                            !["SCD"]    = @ \cup {"loanTerms"}]
  /\ UNCHANGED <<bal, allowance, credit, held, ccb, cancelled, matured>>

SettleOrigination ==
  /\ pc = "Signed"
  /\ "approved" \in nullifiers
  /\ "minted" \notin nullifiers
  /\ ~cancelled                     \* draw_down: commitment still live
  /\ allowance >= P                 \* draw_down: enough allowance
  /\ bal["SCD"] >= L                \* the SCD pays from money it already held
  /\ pc' = "Settled"
  /\ allowance' = allowance - P
  /\ bal' = [bal EXCEPT !["SCD"] = @ + P - L, !["Debtor"] = @ + L]
  /\ ccb' = "FIDC"
  /\ nullifiers' = nullifiers \cup {"minted"}
  /\ knows' = [knows EXCEPT !["FIDC"] = @ \cup {"loanTerms", "ccbHolder"},
                            !["SCD"]  = @ \cup {"ccbHolder"}]
  /\ UNCHANGED <<credit, held, cancelled, matured>>

Cancel ==
  /\ pc \in {"Start", "Signed"}
  /\ ~cancelled
  /\ bal' = [bal EXCEPT !["FIDC"] = @ + allowance]
  /\ allowance' = 0
  /\ cancelled' = TRUE
  /\ UNCHANGED <<pc, credit, held, ccb, nullifiers, matured, knows>>

SetAllowance ==
  /\ pc \in {"Start", "Signed"}
  /\ cancelled
  /\ bal["FIDC"] >= C
  /\ bal' = [bal EXCEPT !["FIDC"] = @ - C]
  /\ allowance' = C
  /\ cancelled' = FALSE
  /\ UNCHANGED <<pc, credit, held, ccb, nullifiers, matured, knows>>

Pledge ==
  /\ pc = "Settled"
  /\ ccb = "FIDC"                   \* pledge: the caller holds the CCB
  /\ ~matured                       \* pledge: before the maturity date
  /\ credit >= A                    \* draw_down: enough of the Lender's commitment
  /\ pc' = "Pledged"
  /\ ccb' = "Pledged"
  /\ credit' = credit - A
  /\ bal' = [bal EXCEPT !["FIDC"] = @ + A]
  /\ knows' = [knows EXCEPT !["FIDC"]   = @ \cup {"pledge"},
                            !["Lender"] = @ \cup {"loanTerms", "fidcIdentity", "ccbHolder", "pledge"}]
  /\ UNCHANGED <<allowance, held, nullifiers, cancelled, matured>>

Redeem ==
  /\ pc = "Pledged"
  /\ ccb = "Pledged"
  /\ ~matured                       \* redeem: before the maturity date
  /\ bal["FIDC"] >= R
  /\ pc' = "Redeemed"
  /\ ccb' = "FIDC"
  /\ bal' = [bal EXCEPT !["FIDC"] = @ - R, !["Lender"] = @ + R]
  /\ UNCHANGED <<allowance, credit, held, nullifiers, cancelled, matured, knows>>

Mature ==
  /\ pc \in {"Redeemed", "Repaid"}
  /\ ~matured
  /\ matured' = TRUE
  /\ UNCHANGED <<pc, bal, allowance, credit, held, ccb, nullifiers, cancelled, knows>>

MakeRepayment ==
  /\ pc = "Redeemed"
  /\ bal["Debtor"] >= F
  /\ pc' = "Repaid"
  /\ bal' = [bal EXCEPT !["Debtor"] = @ - F]
  /\ held' = held + F
  /\ nullifiers' = nullifiers \cup {"repayMarker"}
  /\ UNCHANGED <<allowance, credit, ccb, cancelled, matured, knows>>

SettleMaturity ==
  /\ pc = "Repaid"
  /\ matured                        \* settle_maturity: the date has passed
  /\ ccb = "FIDC"
  /\ "repayMarker" \in nullifiers
  /\ "claimed" \notin nullifiers
  /\ held >= F
  /\ pc' = "Closed"
  /\ ccb' = "Burnt"
  /\ nullifiers' = nullifiers \cup {"claimed"}
  /\ held' = held - F
  /\ bal' = [bal EXCEPT !["FIDC"] = @ + F]
  /\ UNCHANGED <<allowance, credit, cancelled, matured, knows>>

StutterWhenClosed == pc = "Closed" /\ UNCHANGED vars

Progress == ApproveMint \/ SettleOrigination \/ Pledge \/ Redeem \/ Mature \/ MakeRepayment \/ SettleMaturity

Next == Progress \/ Cancel \/ SetAllowance \/ StutterWhenClosed

Spec      == Init /\ [][Next]_vars
HappySpec == Init /\ [][Progress \/ StutterWhenClosed]_vars /\ WF_vars(Progress)
FairSpec  == /\ Init /\ [][Next]_vars
             /\ WF_vars(ApproveMint) /\ WF_vars(SetAllowance)
             /\ SF_vars(SettleOrigination)
             /\ WF_vars(Pledge) /\ WF_vars(Redeem)
             /\ WF_vars(Mature)
             /\ WF_vars(MakeRepayment) /\ WF_vars(SettleMaturity)

-----------------------------------------------------------------------------
TypeOK ==
  /\ pc \in Stages
  /\ bal \in [Parties -> Nat]
  /\ allowance \in Nat /\ credit \in Nat /\ held \in Nat
  /\ ccb \in Holders
  /\ nullifiers \subseteq Nulls
  /\ cancelled \in BOOLEAN
  /\ matured \in BOOLEAN
  /\ knows \in [Parties -> SUBSET Facts]

Conservation ==
  bal["Debtor"] + bal["SCD"] + bal["FIDC"] + bal["Lender"] + allowance + credit + held = Total

MintNeedsApproval == "minted" \in nullifiers => "approved" \in nullifiers

AtomicSettle ==
  /\ ("minted" \in nullifiers) <=> (pc \in AfterSettle)
  /\ pc \in AfterSettle =>
        /\ ccb \in {"FIDC", "Pledged", "Burnt"}
        /\ allowance = C - P

AtomicPledge ==
  /\ (ccb = "Pledged") <=> (pc = "Pledged")
  /\ credit = IF pc \in AfterPledge THEN LC - A ELSE LC
  /\ pc = "Pledged" => bal["FIDC"] = F0 + A

LenderSecured ==
  /\ ccb # "Pledged" => bal["Lender"] + credit >= LC
  /\ pc \in AfterRedeem => bal["Lender"] + credit = LC + (R - A)

PledgedCannotBeClaimed == ccb = "Pledged" => ~ENABLED SettleMaturity

NoCCBBeforeSettle == pc \in {"Start", "Signed"} => ccb = "None"

\* The SCD holds the CCB only inside settle_origination. The type of ccb has
\* no "SCD" value, so TypeOK already gives this. It is stated for section 11.
NoSCDHoldsAtRest == ccb # "SCD"

NoDoubleClaim ==
  /\ ("claimed" \in nullifiers) <=> (ccb = "Burnt")
  /\ pc = "Closed" => held = 0

NoEarlyClaim ==
  /\ pc = "Closed" => matured
  /\ matured => pc \in AfterRedeem

RepayBeforeRelease ==
  /\ (bal["FIDC"] > F0 + A /\ ~cancelled) => {"repayMarker", "claimed"} \subseteq nullifiers
  /\ pc = "Closed" => {"repayMarker", "claimed"} \subseteq nullifiers

DepositIrrevocable ==
  "repayMarker" \in nullifiers => held + bal["FIDC"] >= F

CancelOnlyBeforeSettle == cancelled => pc \in {"Start", "Signed"}

SettleNeedsCommitment == cancelled => ~ENABLED SettleOrigination

DebtorNeverLearnsHolder ==
  knows["Debtor"] \cap {"fidcIdentity", "ccbHolder"} = {}

PledgeIsPrivate == "pledge" \notin (knows["Debtor"] \cup knows["SCD"])

ExpectedValues ==
  /\ pc \in {"Start", "Signed"} =>
        /\ bal["Debtor"] = D0 /\ bal["SCD"] = S0 /\ bal["Lender"] = 0
        /\ credit = LC /\ held = 0 /\ ccb = "None"
        /\ IF cancelled THEN bal["FIDC"] = F0 + C /\ allowance = 0
                        ELSE bal["FIDC"] = F0 /\ allowance = C
        /\ nullifiers = IF pc = "Start" THEN {} ELSE {"approved"}
  /\ pc = "Settled" =>
        /\ bal = [Debtor |-> D0 + L, SCD |-> S0 + P - L, FIDC |-> F0, Lender |-> 0]
        /\ allowance = C - P /\ credit = LC /\ held = 0 /\ ccb = "FIDC"
        /\ nullifiers = {"approved", "minted"}
  /\ pc = "Pledged" =>
        /\ bal = [Debtor |-> D0 + L, SCD |-> S0 + P - L, FIDC |-> F0 + A, Lender |-> 0]
        /\ allowance = C - P /\ credit = LC - A /\ held = 0 /\ ccb = "Pledged"
        /\ nullifiers = {"approved", "minted"}
  /\ pc = "Redeemed" =>
        /\ bal = [Debtor |-> D0 + L, SCD |-> S0 + P - L, FIDC |-> F0 + A - R, Lender |-> R]
        /\ allowance = C - P /\ credit = LC - A /\ held = 0 /\ ccb = "FIDC"
        /\ nullifiers = {"approved", "minted"}
  /\ pc = "Repaid" =>
        /\ bal = [Debtor |-> D0 + L - F, SCD |-> S0 + P - L, FIDC |-> F0 + A - R, Lender |-> R]
        /\ allowance = C - P /\ credit = LC - A /\ held = F /\ ccb = "FIDC"
        /\ nullifiers = {"approved", "minted", "repayMarker"}
  /\ pc = "Closed" =>
        /\ bal = [Debtor |-> D0 + L - F, SCD |-> S0 + P - L, FIDC |-> F0 + A - R + F, Lender |-> R]
        /\ allowance = C - P /\ credit = LC - A /\ held = 0 /\ ccb = "Burnt"
        /\ nullifiers = Nulls

NullifiersMonotone == [][nullifiers \subseteq nullifiers']_vars
DepositStays ==
  []("repayMarker" \in nullifiers => [](held + bal["FIDC"] >= F))
EventuallyClosed   == <>(pc = "Closed")
=============================================================================
