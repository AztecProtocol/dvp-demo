----------------------------- MODULE MCProtocol -----------------------------
(***************************************************************************)
(* Scenarios for DvPProtocol.tla. A TLC configuration file cannot contain  *)
(* a record, so the sets of markers, notes and deposits are defined here   *)
(* and the .cfg files select them (for example Approvals <- HonestApprovals).*)
(***************************************************************************)
EXTENDS DvPProtocol

FundsNote == [Debtor |-> 2000, SCD |-> 15000, FIDC |-> 25000, Other |-> 23000, Regulator |-> 0]
FundsFwd  == [Debtor |-> 2000, SCD |-> 15000, FIDC |-> 0, Other |-> 12000, Regulator |-> 0]
FundsPage == [Debtor |-> 200000, SCD |-> 1500000, FIDC |-> 0, Other |-> 0, Regulator |-> 0]

FundsLend     == [Debtor |-> 2000, SCD |-> 15000, FIDC |-> 1000, Other |-> 0, Regulator |-> 0, Lender |-> 0]
FundsPageLend == [Debtor |-> 200000, SCD |-> 1500000, FIDC |-> 100000, Other |-> 0, Regulator |-> 0,
                  Lender |-> 0]
FundsDemo     == [Debtor |-> 400000, SCD |-> 1500000, FIDC |-> 100000, Other |-> 0, Regulator |-> 0,
                  Lender |-> 0]

DemoNext ==
  \E l \in Loans :
    /\ \A prior \in Loans : prior < l => holder[prior] = "Burnt"
    /\ \/ (l \notin redeemed /\ LendPledge("FIDC", "CCB", l, Fee))
       \/ LendRedeem("FIDC", l)
       \/ /\ \/ ApproveMint(HonestApproval(l))
             \/ SettleOrigination("SCD", "CCB", l, L, "FIDC", P)
             \/ (holder[l] = "FIDC" /\ l \in redeemed /\ Mature(l))
             \/ (l \in matured /\ holder[l] = "FIDC" /\ MakeRepayment(HonestDeposit(l)))
             \/ SettleMaturity("FIDC", "CCB", l)
          /\ UNCHANGED lendVars

DemoSpec == Init /\ [][DemoNext]_vars /\ WF_vars(DemoNext)

DemoBalances ==
  LET originations == Cardinality(mintedNul)
      closed == Cardinality({l \in Loans : holder[l] = "Burnt"})
      redemptions == Cardinality(redeemed)
      advances == redemptions + Cardinality({l \in Loans : holder[l] = "OnHold"})
  IN /\ allowance = Commitment - originations * P
     /\ credit = LenderCommitment - advances * A
     /\ bal["Debtor"] = Funds["Debtor"] + originations * L - closed * F - Held
     /\ bal["SCD"] = Funds["SCD"] + originations * (P - L)
     /\ bal["FIDC"] = Funds["FIDC"] + advances * A - redemptions * R + closed * F
     /\ bal["Lender"] = redemptions * R
     /\ seized = {}

TheLoan == CHOOSE l \in Loans : TRUE

Note(m, t, a, r, k, l, f) ==
  [maker |-> m, taker |-> t, amount |-> a, releaser |-> r, ccb |-> k, loan |-> l, fidc |-> f]
Dep(b, r, k, l, a) ==
  [by |-> b, releaser |-> r, ccb |-> k, loan |-> l, amount |-> a]

HonestApprovals == {HonestApproval(l) : l \in Loans}
HonestSetAsides == {HonestNote(l) : l \in Loans}
HonestDeposits  == {HonestDeposit(l) : l \in Loans}

OtherNote(l)        == Note("Other", "Other", P, "Settlement", "CCB", l, "Other")
OtherSelfNote(l)    == Note("Other", "Other", P, "Other", "CCB", l, "Other")
CrossNote(l)        == Note("FIDC", "SCD", P, "Settlement", "CCB", l, "Other")
OtherDeposit(l)     == Dep("Other", "Settlement", "CCB", l, F)
OtherSelfDeposit(l) == Dep("Other", "Other", "CCB", l, F)

AdvSetAsides == HonestSetAsides \cup {OtherNote(l) : l \in Loans}
                                \cup {OtherSelfNote(TheLoan), CrossNote(TheLoan)}
AdvDeposits  == HonestDeposits \cup {OtherDeposit(l) : l \in Loans}
                               \cup {OtherSelfDeposit(TheLoan)}

TwoLoanSetAsides == HonestSetAsides \cup {OtherNote(l) : l \in Loans}
TwoLoanDeposits  == HonestDeposits \cup {OtherDeposit(l) : l \in Loans}

RogueApproval(l)      == [loan |-> l, recipient |-> "SCD", settlement |-> "Other", amount |-> L]
SecondApproval(l)     == [loan |-> l, recipient |-> "SCD", settlement |-> "Settlement", amount |-> 9000]
WrongAmountDeposit(l) == Dep("Debtor", "Settlement", "CCB", l, P)
WrongLockDeposit(l)   == Dep("Debtor", "Other", "CCB", l, F)
WrongCcbDeposit(l)    == Dep("Debtor", "Settlement", "Fake", l, F)

RogueApprovals  == HonestApprovals \cup {RogueApproval(l) : l \in Loans}
TwoApprovals    == HonestApprovals \cup {SecondApproval(l) : l \in Loans}
DebtorMistakeApprovals == RogueApprovals \cup TwoApprovals
WrongDeposits   == HonestDeposits \cup {WrongAmountDeposit(l) : l \in Loans}
                                  \cup {WrongLockDeposit(l) : l \in Loans}
                                  \cup {WrongCcbDeposit(l) : l \in Loans}

BigNote(l)     == Note("FIDC", "SCD", F, "Settlement", "CCB", l, "FIDC")
RogueNote(l)   == Note("FIDC", "SCD", P, "SCD", "CCB", l, "FIDC")
FakeCcbNote(l) == Note("FIDC", "SCD", P, "Settlement", "Fake", l, "FIDC")

TwoNoteSetAsides == HonestSetAsides \cup {BigNote(l) : l \in Loans}
RogueSetAsides   == HonestSetAsides \cup {RogueNote(l) : l \in Loans}
FakeCcbSetAsides == HonestSetAsides \cup {FakeCcbNote(l) : l \in Loans}
FidcMistakeSetAsides == TwoNoteSetAsides \cup RogueSetAsides \cup FakeCcbSetAsides

FidcSelfDeposit(l) == Dep("FIDC", "FIDC", "CCB", l, F)
RegDeposits        == HonestDeposits \cup {FidcSelfDeposit(l) : l \in Loans}
                                     \cup {WrongAmountDeposit(l) : l \in Loans}
FidcSelfNote(l)    == Note("FIDC", "Other", P, "FIDC", "CCB", l, "FIDC")
RegSetAsides       == HonestSetAsides \cup {FidcSelfNote(l) : l \in Loans}

-----------------------------------------------------------------------------

PageNext ==
  LET l == TheLoan IN
  \/ (l \notin redeemed /\ LendPledge("FIDC", "CCB", l, Fee))
  \/ LendRedeem("FIDC", l)
  \/ /\ \/ ApproveMint(HonestApproval(l))
        \/ SettleOrigination("SCD", "CCB", l, L, "FIDC", P)
        \/ (holder[l] = "FIDC" /\ l \in redeemed /\ MakeRepayment(HonestDeposit(l)))
        \/ SettleMaturity("FIDC", "CCB", l)
        \/ (holder[l] = "FIDC" /\ l \in redeemed /\ Mature(l))
        \/ (l \notin mintedNul /\ CancelAllowance)
        \/ (l \notin mintedNul /\ SetAllowance)
     /\ UNCHANGED lendVars

PageSpec == Init /\ [][PageNext]_vars

PageParties == {"Debtor", "SCD", "FIDC", "Lender"}
PageApproved == approvals # {}
PageMinted == TheLoan \in mintedNul
PagePledged == holder[TheLoan] = "OnHold" \/ TheLoan \in redeemed

PagePc ==
  CASE holder[TheLoan] = "Burnt" -> "Closed"
    [] holder[TheLoan] # "Burnt" /\ deposits # {} -> "Repaid"
    [] holder[TheLoan] = "OnHold" /\ deposits = {} -> "Pledged"
    [] holder[TheLoan] = "FIDC" /\ TheLoan \in redeemed /\ deposits = {} -> "Redeemed"
    [] holder[TheLoan] = "FIDC" /\ TheLoan \notin redeemed /\ deposits = {} -> "Settled"
    [] holder[TheLoan] = "None" /\ deposits = {} /\ PageApproved -> "Signed"
    [] OTHER -> "Start"

PageNulls ==
  (IF PageApproved THEN {"approved"} ELSE {}) \cup
  (IF PageMinted THEN {"minted"} ELSE {}) \cup
  (IF deposits # {} THEN {"repayMarker"} ELSE {}) \cup
  (IF claimed # {} THEN {"claimed"} ELSE {})

PageKnows ==
  [p \in PageParties |->
     CASE p = "Debtor" -> IF PageApproved THEN {"loanTerms"} ELSE {}
       [] p = "SCD"    -> {"fidcIdentity"} \cup (IF PageApproved THEN {"loanTerms"} ELSE {})
                                           \cup (IF PageMinted THEN {"ccbHolder"} ELSE {})
       [] p = "FIDC"   -> (IF PageMinted THEN {"loanTerms", "ccbHolder"} ELSE {})
                          \cup (IF PagePledged THEN {"pledge"} ELSE {})
       [] p = "Lender" -> IF PagePledged THEN {"loanTerms", "fidcIdentity", "ccbHolder", "pledge"} ELSE {}]

PageModel == INSTANCE DvPFlow WITH
  C <- Commitment, D0 <- Funds["Debtor"], S0 <- Funds["SCD"], F0 <- Funds["FIDC"],
  LC <- LenderCommitment,
  pc <- PagePc,
  bal <- [p \in PageParties |-> bal[p]],
  held <- Held,
  ccb <- IF holder[TheLoan] = "OnHold" THEN "Pledged" ELSE holder[TheLoan],
  nullifiers <- PageNulls,
  cancelled <- ~allowanceLive,
  matured <- (TheLoan \in matured),
  knows <- PageKnows

PageRefinement == PageModel!Spec
=============================================================================
