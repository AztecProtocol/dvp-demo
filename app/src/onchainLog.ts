import { CONSTANTS, formatAmount, loanFee, type DealAmounts, type DomainState, type VisibilityItem } from './domain'
import { displayToken } from './tokenDisplay'

export interface LogSectionData {
  title: string
  items: string[]
}

export interface EntryBase {
  id: string
  visibilityItem: VisibilityItem
  callName: string
  summary: string
  caller: string
  txHash: string
  sections: LogSectionData[]
  note?: string
}

export interface NestedEntry extends EntryBase {
  letter: string
}

export interface TopEntry extends EntryBase {
  tag: string
  txLabel: string
  block: string
  children: NestedEntry[]
}

function displayHash(seed: number): string {
  let h = ''
  let x = Math.imul(seed + 1, 2654435761) >>> 0
  for (let k = 0; k < 12; k++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0
    h += ((x >>> 16) % 16).toString(16)
  }
  return '0x' + h.slice(0, 8) + '…' + h.slice(8)
}

export interface LiveReceiptSummary {
  hash: string
  block: number
  fee?: string
  proofMs?: number
  acceptMs?: number
  checkpointMs?: number
}

export interface LogOptions {
  amounts?: DealAmounts
  live?: {
    stage: number
    receipts: Partial<Record<number, LiveReceiptSummary>>
    allowanceBeforeSettle?: number
  }
}

interface LogContext {
  amounts: DealAmounts
  token: string
  live: LogOptions['live']
  computed: (seed: number) => string
  transaction: (stage: number, hashSeed: number, block: string) => { txHash: string; block: string; receipt: LogSectionData[] }
}

function groupDigits(value: string): string {
  return /^\d+$/.test(value) ? value.replace(/\B(?=(\d{3})+$)/g, ',') : value
}

function logContext(state: DomainState, options: LogOptions): LogContext {
  const live = options.live
  return {
    amounts: options.amounts ?? CONSTANTS,
    token: displayToken(state),
    live,
    computed: (seed) => (live ? '' : ' = ' + displayHash(seed)),
    transaction: (stage, hashSeed, block) => {
      if (!live) return { txHash: displayHash(hashSeed), block, receipt: [] }
      const receipt = live.receipts[stage]
      if (!receipt) return { txHash: '', block: '', receipt: [] }
      const items: string[] = []
      if (receipt.fee) items.push('Fee · ' + groupDigits(receipt.fee) + ' Fee Juice base units')
      if (receipt.proofMs != null) items.push('Private execution and client proof · ' + (receipt.proofMs / 1000).toFixed(1) + ' s')
      if (receipt.acceptMs != null) items.push('Accepted into a block · ' + (receipt.acceptMs / 1000).toFixed(1) + ' s after submission')
      if (receipt.checkpointMs != null)
        items.push('Added to a checkpoint · ' + (receipt.checkpointMs / 1000).toFixed(1) + ' s after submission')
      return {
        txHash: receipt.hash,
        block: '#' + receipt.block.toLocaleString('en-US'),
        receipt: items.length > 0 ? [{ title: 'Receipt', items }] : [],
      }
    },
  }
}

function buildSections(
  checks: string[],
  consumed: string[],
  created: string[],
  nullifiers: string[],
  enc: string[],
): LogSectionData[] {
  const defs: Array<[string, string[]]> = [
    ['Checks', checks],
    ['Notes consumed', consumed],
    ['Notes created', created],
    ['Nullifiers emitted', nullifiers],
    ['Encrypted logs', enc],
  ]
  return defs.filter(([, items]) => items.length > 0).map(([title, items]) => ({ title, items }))
}

function approveMintEntry(ctx: LogContext): TopEntry {
  const { token, computed } = ctx
  const tx = ctx.transaction(1, 201, '#8,412,880')
  return {
    id: 'approve_mint',
    visibilityItem: 'f1',
    tag: 'step 1',
    txLabel: 'own transaction',
    block: tx.block,
    callName: 'CCB.approve_mint(scd, loan_terms, amount, deal_hash)',
    summary: 'Debtor signed the loan formalization with SCD.',
    caller: 'Debtor (private call)',
    txHash: tx.txHash,
    sections: [...buildSections(
      ['Standard transfer checks', 'token_id := H(loan_terms) = ' + token],
      [],
      [],
      ['approved_nullifier = H(scd, token_id, amount, settlement_addr, deal_hash)' + computed(41)],
      ['Loan terms → SCD', 'Loan terms → Regulator'],
    ), ...tx.receipt],
    note: 'Nothing is minted yet: the marker only records the debtor’s approval.',
    children: [],
  }
}

function settleOriginationEntry(ctx: LogContext): TopEntry {
  const { amounts, token, computed } = ctx
  const { txHash, block, receipt } = ctx.transaction(2, 202, '#8,412,906')
  const mintApproved: NestedEntry = {
    id: 'settle_forward-b',
    letter: 'b',
    visibilityItem: 'f3',
    callName: 'CCB.mint_approved(debtor, scd, loan_terms, amount, deal_hash)',
    summary: 'CCB minted to SCD.',
    caller: 'Settlement contract (nested in settle_forward)',
    txHash,
    sections: buildSections(
      ['Recompute token_id and approved_nullifier', 'Membership proof: approved_nullifier is in the tree'],
      [],
      ['CCB note · owner SCD · token ' + token + ' · amount R$ ' + formatAmount(amounts.L)],
      ['minted nullifier' + computed(53)],
      ['CCB note → SCD', 'Details → Regulator'],
    ),
  }
  const allowanceBefore = ctx.live ? ctx.live.allowanceBeforeSettle : amounts.C
  const allowanceNote = ctx.live
    ? 'Allowance note' + (allowanceBefore != null ? ' · R$ ' + formatAmount(allowanceBefore) : '')
    : 'Allowance note C = R$ ' + formatAmount(amounts.C)
  const allowanceChangeNote =
    'Allowance change note' + (allowanceBefore != null ? ' · R$ ' + formatAmount(allowanceBefore - amounts.P) : '')
  const drawDown: NestedEntry = {
    id: 'settle_forward-c',
    letter: 'c',
    visibilityItem: 'f4',
    callName:
      'Stablecoin.draw_down(fidc, scd, P, criteria_hash) · R$ ' +
      formatAmount(amounts.P) +
      ' · FIDC allowance → SCD',
    summary: 'FIDC paid the purchase price R$ ' + formatAmount(amounts.P) + ' to the SCD.',
    caller: 'Settlement contract (nested in settle_forward)',
    txHash,
    sections: buildSections(
      [
        'Allowance lock = H(settlement_addr, criteria_hash)' + computed(37),
        'Loan meets the commitment criteria',
        'P = F / (1 + 9%)^(252/252) = R$ ' + formatAmount(amounts.P),
      ],
      [allowanceNote + ' (recipient SCD, locked)'],
      [
        'BRLx note · owner SCD · R$ ' + formatAmount(amounts.P),
        allowanceChangeNote + ' (stays locked)',
      ],
      ['Allowance note nullifier' + computed(81)],
      ['P note → SCD', 'Remaining allowance → FIDC, SCD', 'Details → Regulator'],
    ),
  }
  const moneyTransfer: NestedEntry = {
    id: 'settle_forward-a',
    letter: 'a',
    visibilityItem: 'f5',
    callName:
      'Stablecoin.transfer_private_to_private(scd, debtor, L, nonce) · R$ ' +
      formatAmount(amounts.L) +
      ' · SCD → Debtor',
    summary: 'SCD disbursed R$ ' + formatAmount(amounts.L) + ' to the debtor.',
    caller: 'Settlement contract for SCD (nested in settle_forward)',
    txHash,
    sections: buildSections(
      ['SCD notes held before this transaction cover L'],
      ['SCD BRLx notes ≥ R$ ' + formatAmount(amounts.L)],
      ['BRLx note · owner Debtor · R$ ' + formatAmount(amounts.L), 'SCD change note'],
      ['SCD input note nullifiers' + computed(91)],
      ['L note → Debtor', 'Change → SCD', 'Details → Regulator'],
    ),
  }
  const ccbTransfer: NestedEntry = {
    id: 'settle_forward-d',
    letter: 'd',
    visibilityItem: 'f6',
    callName: 'CCB.transfer_private_to_private(scd, fidc, token_id, amount, nonce) · SCD → FIDC',
    summary: 'CCB assigned to FIDC. Phase 1 complete.',
    caller: 'Settlement contract for SCD (nested in settle_forward)',
    txHash,
    sections: buildSections(
      ['SCD owns token ' + token],
      ['CCB note · owner SCD'],
      ['CCB note · owner FIDC · loan terms attached'],
      ['SCD CCB note nullifier' + computed(97)],
      ['CCB note + loan terms → FIDC', 'Details → Regulator'],
    ),
    note: 'Last nested call: settle_forward() commits and steps 2–6 become final together.',
  }
  return {
    id: 'settle_forward',
    visibilityItem: 'f2',
    tag: 'step 2',
    txLabel: 'settle_forward() transaction',
    block,
    callName: 'Settlement.settle_forward(terms, remaining, nonce)',
    summary: 'SCD executed the trade.',
    caller: 'SCD (private call)',
    txHash,
    sections: [...buildSections(
      [
        'Terms: debtor_addr, fidc_addr, loan_terms, CCB_addr, money_addr',
        'debtor_deal_hash' + computed(67),
        'fidc_deal_hash = H(ccb_addr, MULTITOKEN_STD, token_id, repayment_amount, fidc_addr)' + computed(71),
      ],
      [],
      [],
      [],
      [],
    ), ...receipt],
    note: 'Opens one transaction. Nested calls: money transfer → mint_approved → draw_down → CCB transfer.',
    children: [moneyTransfer, mintApproved, drawDown, ccbTransfer],
  }
}

function pledgeEntry(ctx: LogContext): TopEntry {
  const { amounts, token, computed } = ctx
  const { txHash, block, receipt } = ctx.transaction(4, 203, '#8,733,154')
  const ccbHold: NestedEntry = {
    id: 'pledge-a',
    letter: 'a',
    visibilityItem: 'h2',
    callName: 'CCB.hold(fidc, token_id, amount, pledge_hash, lender, nonce) · CCB on hold',
    summary: 'CCB put on hold, with the Lending contract as custodian.',
    caller: 'Lending contract for FIDC (nested in pledge)',
    txHash,
    sections: buildSections(
      [
        'The CCB Authority approved the Lending contract as a custodian',
        'FIDC owns the whole of token ' + token,
        'Lender is registered',
        'Hold lock = H(lending_addr, pledge_hash)' + computed(131),
      ],
      ['CCB note · owner FIDC'],
      ['Hold Note · token ' + token + ' · under the hold lock'],
      ['FIDC CCB note nullifier' + computed(137)],
      ['Hold Note → FIDC, Lender, Regulator', 'Holder, custodian, token and amount → Regulator'],
    ),
    note: 'Nobody holds the CCB while it is on hold. Only the Lending contract can redeem it. The Hold Note does not name the Lender or the terms.',
  }
  const advance: NestedEntry = {
    id: 'pledge-b',
    letter: 'b',
    visibilityItem: 'h3',
    callName:
      'Stablecoin.draw_down(lender, fidc, A, criteria_hash) · R$ ' +
      formatAmount(amounts.A) +
      ' · Lender commitment → FIDC',
    summary: 'Lender paid the advance R$ ' + formatAmount(amounts.A) + ' to the FIDC.',
    caller: 'Lending contract (nested in pledge)',
    txHash,
    sections: buildSections(
      [
        'Commitment lock = H(lending_addr, criteria_hash)' + computed(139),
        'Criteria name the CCB contract, the money contract, the face value and the fee',
        'A = 80% of F = R$ ' + formatAmount(amounts.A),
      ],
      ['Commitment note' + (ctx.live ? '' : ' · R$ ' + formatAmount(amounts.LC)) + ' (recipient FIDC, locked)'],
      [
        'BRLx note · owner FIDC · R$ ' + formatAmount(amounts.A),
        'Commitment change note' + (ctx.live ? '' : ' · R$ ' + formatAmount(amounts.LC - amounts.A)) + ' (stays locked)',
      ],
      ['Commitment note nullifier' + computed(149)],
      ['A note → FIDC', 'Remaining commitment → Lender, FIDC', 'Details → Regulator'],
    ),
    note: 'Last nested call: pledge() commits, and the CCB is put on hold and the advance is paid together.',
  }
  return {
    id: 'pledge',
    visibilityItem: 'h1',
    tag: 'step 4',
    txLabel: 'pledge() transaction',
    block,
    callName: 'Lending.pledge(terms, fee, remaining, nonce)',
    summary: 'FIDC pledged the CCB as collateral.',
    caller: 'FIDC as CCB holder (private call)',
    txHash,
    sections: [...buildSections(
      [
        'Terms: loan_terms, CCB_addr, lender_addr',
        'fee = R$ ' + formatAmount(loanFee(amounts)) + ': a fixed amount, which the commitment of the Lender names',
        'Anchor block is before the maturity date, and the transaction expires before it',
        'pledge_hash = H(money_addr, A, fee, maturity, lender)' + computed(151),
      ],
      [],
      ['Loan Note · owner FIDC · lender Lender · token ' + token + ' · principal R$ ' + formatAmount(amounts.A) + ' · fee R$ ' + formatAmount(loanFee(amounts))],
      [],
      ['Loan Note → FIDC, Lender, Lending Authority', 'Loan terms → Lender'],
    ), ...receipt],
    note: 'Opens one transaction. Nested calls: CCB hold → draw_down. The Loan Note is the record of the loan. The Lending Authority receives it, and no authority receives this call.',
    children: [ccbHold, advance],
  }
}

function redeemEntry(ctx: LogContext): TopEntry {
  const { amounts, token, computed } = ctx
  const { txHash, block, receipt } = ctx.transaction(6, 205, '#8,951,437')
  const repayAdvance: NestedEntry = {
    id: 'redeem-a',
    letter: 'a',
    visibilityItem: 'h5',
    callName:
      'Stablecoin.transfer_private_to_private(fidc, lender, R, nonce) · R$ ' +
      formatAmount(amounts.R) +
      ' · FIDC → Lender',
    summary: 'FIDC paid the advance and the fee, R$ ' + formatAmount(amounts.R) + ', to the Lender.',
    caller: 'Lending contract for FIDC (nested in redeem)',
    txHash,
    sections: buildSections(
      ['FIDC notes cover R', 'R = A + fee = R$ ' + formatAmount(amounts.R)],
      ['FIDC BRLx notes ≥ R$ ' + formatAmount(amounts.R)],
      ['BRLx note · owner Lender · R$ ' + formatAmount(amounts.R), 'FIDC change note'],
      ['FIDC input note nullifiers' + computed(157)],
      ['R note → Lender', 'Change → FIDC', 'Details → Regulator'],
    ),
  }
  const ccbRedeem: NestedEntry = {
    id: 'redeem-b',
    letter: 'b',
    visibilityItem: 'h6',
    callName: 'CCB.redeem(fidc, fidc, token_id, amount, pledge_hash) · CCB → FIDC',
    summary: 'CCB returned to FIDC. Phase 2 complete.',
    caller: 'Lending contract (nested in redeem)',
    txHash,
    sections: buildSections(
      ['Rebuild the hold lock from msg.sender and pledge_hash', 'The CCB goes to the address that the custodian names, which is registered'],
      ['Hold Note · token ' + token],
      ['CCB note · owner FIDC'],
      ['Hold Note nullifier' + computed(163) + ' (stops a second redeem)'],
      ['CCB note → FIDC', 'Details → Regulator'],
    ),
    note: 'redeem() commits: the Lender is paid and the CCB returns together.',
  }
  return {
    id: 'redeem',
    visibilityItem: 'h4',
    tag: 'step 6',
    txLabel: 'redeem() transaction',
    block,
    callName: 'Lending.redeem(terms, nonce)',
    summary: 'FIDC redeemed the CCB.',
    caller: 'FIDC as pledger (private call)',
    txHash,
    sections: [...buildSections(
      [
        'The caller has a Loan Note for this CCB and this Lender, so the CCB goes to the caller',
        'R = principal + fee of the Loan Note = R$ ' + formatAmount(amounts.R),
        'Recompute pledge_hash' + computed(151),
      ],
      ['Loan Note · principal R$ ' + formatAmount(amounts.A) + ' · fee R$ ' + formatAmount(loanFee(amounts))],
      [],
      ['Loan Note nullifier' + computed(167) + ' (closes the loan)'],
      [],
    ), ...receipt],
    note: 'Opens one transaction. Nested calls: money transfer → CCB redeem. The amount is the same on each day.',
    children: [repayAdvance, ccbRedeem],
  }
}

function makeRepaymentEntry(ctx: LogContext): TopEntry {
  const { amounts, computed } = ctx
  const tx = ctx.transaction(8, 207, '#9,104,221')
  return {
    id: 'make_repayment',
    visibilityItem: 'g7',
    tag: 'step 8',
    txLabel: 'own transaction',
    block: tx.block,
    callName: 'Stablecoin.make_repayment(F, lock)',
    summary:
      'Debtor repaid R$ ' +
      formatAmount(amounts.F) +
      ' to its lender of record. The registry holds it for the CCB holder.',
    caller: 'Debtor (private call)',
    txHash: tx.txHash,
    sections: [...buildSections(
      [
        'Standard transfer checks',
        'repayment_hash = H(ccb_addr, token_id, repayment_amount)' + computed(103),
        'lock = H(settlement_addr, repayment_hash)' + computed(107),
      ],
      ['Debtor BRLx notes ≥ R$ ' + formatAmount(amounts.F)],
      [
        'Bearer note · R$ ' + formatAmount(amounts.F) + ' · held by Stablecoin contract under lock',
        'Debtor change note',
      ],
      ['Marker nullifier H(F || lock)' + computed(109)],
      ['Details → Regulator'],
    ), ...tx.receipt],
    note: 'The debtor never learns who the holder is. This deposit cannot be cancelled.',
    children: [],
  }
}

function settleMaturityEntry(ctx: LogContext): TopEntry {
  const { amounts, token, computed } = ctx
  const { txHash, block, receipt } = ctx.transaction(9, 208, '#9,104,260')
  const burnPrivate: NestedEntry = {
    id: 'settle_maturity-a',
    letter: 'a',
    visibilityItem: 'g9',
    callName: 'CCB.burn_private(holder, token_id, amount, nonce)',
    summary: 'CCB burnt: it cannot be claimed again.',
    caller: 'Settlement contract (nested in settle_maturity)',
    txHash,
    sections: buildSections(
      ['Holder owns token ' + token],
      ['CCB note · owner FIDC'],
      [],
      ['CCB note nullifier' + computed(113) + ' (stops a second claim)'],
      ['Details → Regulator'],
    ),
  }
  const releaseRepayment: NestedEntry = {
    id: 'settle_maturity-b',
    letter: 'b',
    visibilityItem: 'g10',
    callName: 'Stablecoin.release_repayment(holder, F, repayment_hash)',
    summary: 'R$ ' + formatAmount(amounts.F) + ' paid to FIDC. Loan closed.',
    caller: 'Settlement contract (nested in settle_maturity)',
    txHash,
    sections: buildSections(
      ['Rebuild lock from msg.sender and repayment_hash', 'Prove marker nullifier' + (ctx.live ? '' : ' ' + displayHash(109)) + ' exists'],
      ['Bearer note · R$ ' + formatAmount(amounts.F)],
      ['BRLx note · owner FIDC · R$ ' + formatAmount(amounts.F)],
      ['Bearer note nullifier' + computed(127)],
      ['F note → FIDC', 'Details → Regulator'],
    ),
    note: 'settle_maturity() commits: CCB burnt and F paid together.',
  }
  return {
    id: 'settle_maturity',
    visibilityItem: 'g8',
    tag: 'step 9',
    txLabel: 'settle_maturity() transaction',
    block,
    callName: 'Settlement.settle_maturity(terms, nonce)',
    summary: 'FIDC, as CCB holder, settled at maturity.',
    caller: 'FIDC as CCB holder (private call)',
    txHash,
    sections: [...buildSections(['Recompute token_id = ' + token], [], [], [], []), ...receipt],
    note: 'Opens one transaction. Nested calls: burn_private → release_repayment.',
    children: [burnPrivate, releaseRepayment],
  }
}

const PC_ORDER: DomainState['pc'][] = ['Start', 'Signed', 'Settled', 'Pledged', 'Redeemed', 'Repaid', 'Closed']

export function buildLog(state: DomainState, options: LogOptions = {}): TopEntry[] {
  const ctx = logContext(state, options)
  const live = options.live
  const reached = live
    ? {
        approved: live.stage >= 1,
        settled: live.stage >= 2,
        pledged: live.stage >= 4,
        redeemed: live.stage >= 6,
        repaid: live.stage >= 8,
        claimed: live.stage >= 9,
      }
    : {
        approved: state.nullifiers.includes('approved'),
        settled: state.nullifiers.includes('minted'),
        pledged: PC_ORDER.indexOf(state.pc) >= PC_ORDER.indexOf('Pledged'),
        redeemed: PC_ORDER.indexOf(state.pc) >= PC_ORDER.indexOf('Redeemed'),
        repaid: state.nullifiers.includes('repayMarker'),
        claimed: state.nullifiers.includes('claimed'),
      }
  const entries: TopEntry[] = []
  if (reached.approved) entries.push(approveMintEntry(ctx))
  if (reached.settled) entries.push(settleOriginationEntry(ctx))
  if (reached.pledged) entries.push(pledgeEntry(ctx))
  if (reached.redeemed) entries.push(redeemEntry(ctx))
  if (reached.repaid) entries.push(makeRepaymentEntry(ctx))
  if (reached.claimed) entries.push(settleMaturityEntry(ctx))
  return entries.reverse()
}

export function logEntryCount(state: DomainState, options: LogOptions = {}): number {
  return buildLog(state, options).reduce((total, e) => total + 1 + e.children.length, 0)
}

export function collectIds(entries: TopEntry[]): Set<string> {
  const ids = new Set<string>()
  for (const e of entries) {
    ids.add(e.id)
    for (const c of e.children) ids.add(c.id)
  }
  return ids
}
