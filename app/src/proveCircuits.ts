import type { ActionType, VisibilityItem } from './domain'

export type ProveActionType = 'ApproveMint' | 'SettleOrigination' | 'Pledge' | 'Redeem' | 'MakeRepayment' | 'SettleMaturity'

export type ProveGroup = 'Prepare' | 'Proving' | 'Submission' | 'App circuits' | 'Private kernel circuits' | 'Client proof' | 'Network'

export interface ProveCircuitRow {
  readonly group: ProveGroup
  readonly name: string
}

export interface ProveActionSpec {
  readonly step: 1 | 2 | 4 | 6 | 8 | 9
  readonly call: string
  readonly prover: 'Debtor' | 'SCD' | 'FIDC'
  readonly rows: readonly ProveCircuitRow[]
}

const KERNELS_BESIDE_INNER = 3

function kernelAndRollupRows(innerCount: number): ProveCircuitRow[] {
  return [
    { group: 'Private kernel circuits', name: `Private kernel circuits ×${innerCount + KERNELS_BESIDE_INNER}` },
    { group: 'Network', name: 'Rollup · base → block root → root (sequencer and provers)' },
  ]
}

export const PROVE_SPECS: Readonly<Record<ProveActionType, ProveActionSpec>> = {
  ApproveMint: {
    step: 1,
    call: 'CCB.approve_mint',
    prover: 'Debtor',
    rows: [{ group: 'App circuits', name: 'CCB::approve_mint' }, ...kernelAndRollupRows(0)],
  },
  SettleOrigination: {
    step: 2,
    call: 'Settlement.settle_forward',
    prover: 'SCD',
    rows: [
      { group: 'App circuits', name: 'Settlement::settle_forward' },
      { group: 'App circuits', name: 'Stablecoin::transfer_private_to_private (SCD → Debtor)' },
      { group: 'App circuits', name: 'CCB::mint_approved' },
      { group: 'App circuits', name: 'Stablecoin::draw_down' },
      { group: 'App circuits', name: 'CCB::transfer_private_to_private (SCD → FIDC)' },
      ...kernelAndRollupRows(4),
    ],
  },
  Pledge: {
    step: 4,
    call: 'Lending.pledge',
    prover: 'FIDC',
    rows: [
      { group: 'App circuits', name: 'Lending::pledge' },
      { group: 'App circuits', name: 'CCB::pledge' },
      { group: 'App circuits', name: 'Stablecoin::draw_down (Lender’s commitment → FIDC)' },
      ...kernelAndRollupRows(2),
    ],
  },
  Redeem: {
    step: 6,
    call: 'Lending.redeem',
    prover: 'FIDC',
    rows: [
      { group: 'App circuits', name: 'Lending::redeem' },
      { group: 'App circuits', name: 'Stablecoin::transfer_private_to_private (FIDC → Lender)' },
      { group: 'App circuits', name: 'CCB::release_pledge' },
      ...kernelAndRollupRows(2),
    ],
  },
  MakeRepayment: {
    step: 8,
    call: 'Stablecoin.make_repayment',
    prover: 'Debtor',
    rows: [{ group: 'App circuits', name: 'Stablecoin::make_repayment' }, ...kernelAndRollupRows(0)],
  },
  SettleMaturity: {
    step: 9,
    call: 'Settlement.settle_maturity',
    prover: 'FIDC',
    rows: [
      { group: 'App circuits', name: 'Settlement::settle_maturity' },
      { group: 'App circuits', name: 'CCB::burn_private' },
      { group: 'App circuits', name: 'Stablecoin::release_repayment' },
      ...kernelAndRollupRows(2),
    ],
  },
}

export function isProveAction(action: ActionType): action is ProveActionType {
  return Object.hasOwn(PROVE_SPECS, action)
}

export const PROVE_TICK_MS = 320

export const LIVE_PROOF_STEPS: Record<number, { call: string; prover: string; visibility: VisibilityItem }> = {
  1: { ...PROVE_SPECS.ApproveMint, visibility: 'f1' },
  2: { ...PROVE_SPECS.SettleOrigination, visibility: 'f2' },
  4: { ...PROVE_SPECS.Pledge, visibility: 'h1' },
  6: { ...PROVE_SPECS.Redeem, visibility: 'h4' },
  8: { ...PROVE_SPECS.MakeRepayment, visibility: 'g7' },
  9: { ...PROVE_SPECS.SettleMaturity, visibility: 'g8' },
}
