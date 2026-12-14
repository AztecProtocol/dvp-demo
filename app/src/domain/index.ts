export type Centavos = number

export const CONSTANTS = {
  L: 1_000_000,
  F: 1_100_000,
  P: 1_009_174,
  C: 10_000_000,
  D0: 200_000,
  S0: 1_500_000,
  F0: 100_000,
  A: 880_000,
  R: 888_800,
  LC: 4_000_000,
} as const

export type DealAmounts = Record<keyof typeof CONSTANTS, Centavos>

export const LOAN = {
  fee: 8_800,
} as const

export function loanFee(amounts: Pick<DealAmounts, 'A' | 'R'>): Centavos {
  return amounts.R - amounts.A
}

export type ActionType =
  | 'ApproveMint'
  | 'SettleOrigination'
  | 'Cancel'
  | 'SetAllowance'
  | 'Pledge'
  | 'Redeem'
  | 'Mature'
  | 'MakeRepayment'
  | 'SettleMaturity'

export interface DomainAction {
  type: ActionType
}

export type Viewer =
  | 'Outsider'
  | 'Debtor'
  | 'SCD'
  | 'FIDC'
  | 'Lender'
  | 'CCB Authority'
  | 'Stablecoin Authority'
  | 'Lending Authority'

export type Party = 'Debtor' | 'SCD' | 'FIDC' | 'Lender'

export const PARTIES: readonly Party[] = ['Debtor', 'SCD', 'FIDC', 'Lender']

export type VisibilityItem =
  | 'f1'
  | 'f2'
  | 'f3'
  | 'f4'
  | 'f5'
  | 'f6'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'g7'
  | 'g8'
  | 'g9'
  | 'g10'
  | 'ccbState:tokenId'
  | 'ccbState:nullifiers'
  | 'ccbState:holder:Debtor'
  | 'ccbState:holder:SCD'
  | 'ccbState:holder:FIDC'
  | 'ccbState:holder:Lender'
  | 'ccbState:pledged'
  | 'lendingState:loan'
  | 'stablecoinState:row:Debtor'
  | 'stablecoinState:row:SCD'
  | 'stablecoinState:row:FIDC'
  | 'stablecoinState:row:Lender'
  | 'stablecoinState:heldForBearer'
  | 'stablecoinState:nullifiers'

export interface DomainState {
  tokenId?: string | null
  pc: 'Start' | 'Signed' | 'Settled' | 'Pledged' | 'Redeemed' | 'Repaid' | 'Closed'
  bal: Record<Party, number>
  allowance: number
  credit: number
  held: number
  ccb: 'None' | 'FIDC' | 'Pledged' | 'Burnt'
  nullifiers: string[]
  cancelled: boolean
  matured: boolean
}

export function initialState(amounts: DealAmounts = CONSTANTS): DomainState {
  return {
    pc: 'Start',
    bal: { Debtor: amounts.D0, SCD: amounts.S0, FIDC: amounts.F0, Lender: 0 },
    allowance: amounts.C,
    credit: amounts.LC,
    held: 0,
    ccb: 'None',
    nullifiers: [],
    cancelled: false,
    matured: false,
  }
}

/** The guards of HANDOFF.md section 6.1. An action type this module does not recognise is never
 * enabled. */
export function isEnabled(state: DomainState, action: DomainAction, amounts: DealAmounts = CONSTANTS): boolean {
  switch (action.type) {
    case 'ApproveMint':
      return !state.nullifiers.includes('approved')
    case 'SettleOrigination':
      return state.pc === 'Signed' && !state.cancelled
    case 'Cancel':
      return !state.cancelled && state.ccb === 'None'
    case 'SetAllowance':
      return state.cancelled
    case 'Pledge':
      return state.pc === 'Settled' && state.ccb === 'FIDC' && !state.matured && state.credit >= amounts.A
    case 'Redeem':
      return state.pc === 'Pledged' && state.ccb === 'Pledged' && !state.matured && state.bal.FIDC >= amounts.R
    case 'Mature':
      return !state.matured && (state.pc === 'Redeemed' || state.pc === 'Repaid')
    case 'MakeRepayment':
      return state.pc === 'Redeemed'
    case 'SettleMaturity':
      return state.pc === 'Repaid' && state.matured
    default:
      return false
  }
}

export function reduce(state: DomainState, action: DomainAction, amounts: DealAmounts = CONSTANTS): DomainState {
  if (!isEnabled(state, action, amounts)) {
    return state
  }
  switch (action.type) {
    case 'ApproveMint':
      return { ...state, pc: 'Signed', nullifiers: [...state.nullifiers, 'approved'] }
    case 'SettleOrigination':
      return {
        ...state,
        pc: 'Settled',
        bal: {
          ...state.bal,
          Debtor: state.bal.Debtor + amounts.L,
          SCD: state.bal.SCD + (amounts.P - amounts.L),
        },
        allowance: state.allowance - amounts.P,
        ccb: 'FIDC',
        nullifiers: [...state.nullifiers, 'minted'],
      }
    case 'Cancel':
      return {
        ...state,
        bal: { ...state.bal, FIDC: state.bal.FIDC + state.allowance },
        allowance: 0,
        cancelled: true,
      }
    case 'SetAllowance':
      return {
        ...state,
        bal: { ...state.bal, FIDC: state.bal.FIDC - amounts.C },
        allowance: amounts.C,
        cancelled: false,
      }
    case 'Pledge':
      return {
        ...state,
        pc: 'Pledged',
        bal: { ...state.bal, FIDC: state.bal.FIDC + amounts.A },
        credit: state.credit - amounts.A,
        ccb: 'Pledged',
      }
    case 'Redeem':
      return {
        ...state,
        pc: 'Redeemed',
        bal: { ...state.bal, FIDC: state.bal.FIDC - amounts.R, Lender: state.bal.Lender + amounts.R },
        ccb: 'FIDC',
      }
    case 'Mature':
      return { ...state, matured: true }
    case 'MakeRepayment':
      return {
        ...state,
        pc: 'Repaid',
        bal: { ...state.bal, Debtor: state.bal.Debtor - amounts.F },
        held: state.held + amounts.F,
        nullifiers: [...state.nullifiers, 'repayMarker'],
      }
    case 'SettleMaturity':
      return {
        ...state,
        pc: 'Closed',
        bal: { ...state.bal, FIDC: state.bal.FIDC + state.held },
        held: 0,
        ccb: 'Burnt',
        nullifiers: [...state.nullifiers, 'claimed'],
      }
    default:
      return state
  }
}

export const DEFAULT_VIEWERS: readonly Viewer[] = [
  'Debtor',
  'SCD',
  'FIDC',
  'Lender',
  'CCB Authority',
  'Stablecoin Authority',
  'Lending Authority',
]

const VISIBLE_TO: Record<VisibilityItem, readonly Viewer[]> = {
  f1: ['Debtor', 'SCD', 'CCB Authority'],
  f2: ['SCD'],
  f3: ['SCD', 'CCB Authority'],
  f4: ['SCD', 'FIDC', 'Stablecoin Authority'],
  f5: ['SCD', 'Debtor', 'Stablecoin Authority'],
  f6: ['SCD', 'FIDC', 'CCB Authority'],
  h1: ['FIDC'],
  h2: ['FIDC', 'Lender', 'CCB Authority'],
  h3: ['FIDC', 'Lender', 'Stablecoin Authority'],
  h4: ['FIDC'],
  h5: ['FIDC', 'Lender', 'Stablecoin Authority'],
  h6: ['FIDC', 'Lender', 'CCB Authority'],
  g7: ['Debtor', 'Stablecoin Authority'],
  g8: ['FIDC'],
  g9: ['FIDC', 'CCB Authority'],
  g10: ['FIDC', 'Stablecoin Authority'],
  'ccbState:tokenId': ['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority'],
  'ccbState:nullifiers': ['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority'],
  'ccbState:holder:Debtor': ['Debtor', 'CCB Authority'],
  'ccbState:holder:SCD': ['SCD', 'CCB Authority'],
  'ccbState:holder:FIDC': ['FIDC', 'CCB Authority'],
  'ccbState:holder:Lender': ['Lender', 'CCB Authority'],
  'ccbState:pledged': ['FIDC', 'Lender', 'CCB Authority'],
  'lendingState:loan': ['FIDC', 'Lender', 'Lending Authority'],
  'stablecoinState:row:Debtor': ['Debtor', 'Stablecoin Authority'],
  'stablecoinState:row:SCD': ['SCD', 'Stablecoin Authority'],
  'stablecoinState:row:FIDC': ['FIDC', 'Stablecoin Authority'],
  'stablecoinState:row:Lender': ['Lender', 'Stablecoin Authority'],
  'stablecoinState:heldForBearer': ['Debtor', 'FIDC', 'Stablecoin Authority'],
  'stablecoinState:nullifiers': ['FIDC', 'Stablecoin Authority'],
}

export function canSee(selection: readonly Viewer[], item: VisibilityItem): boolean {
  if (!Object.hasOwn(VISIBLE_TO, item)) {
    return false
  }
  const visibleTo = VISIBLE_TO[item]
  return selection.some((viewer) => visibleTo.includes(viewer))
}

export function seesEverything(selection: readonly Viewer[]): boolean {
  return DEFAULT_VIEWERS.every((viewer) => selection.includes(viewer))
}

/** The "Viewable by" selection rule of HANDOFF.md section 8: Outsider replaces the whole
 * selection; a party or an authority replaces Outsider, accumulates with the others, and removes
 * itself on a second pick; removing the last one falls back to Outsider. */
export function toggleViewer(selection: readonly Viewer[], viewer: Viewer): Viewer[] {
  if (viewer === 'Outsider') {
    return ['Outsider']
  }
  const insiders = selection.filter((v) => v !== 'Outsider')
  if (insiders.includes(viewer)) {
    const next = insiders.filter((v) => v !== viewer)
    return next.length > 0 ? next : ['Outsider']
  }
  return [...insiders, viewer]
}

export function viewParameter(selection: readonly Viewer[]): string {
  return selection.map(encodeURIComponent).join(',')
}

/** The only number formatter (HANDOFF.md section 2 and decision 5). Whole reais show no decimals;
 * every other amount shows exactly two, with comma thousands separators. A non-integer centavo
 * count is rounded to the nearest centavo first. Negative amounts use U+2212 (minus sign), not a
 * hyphen. */
export function formatAmount(centavos: number): string {
  const rounded = Math.round(centavos)
  const negative = rounded < 0
  const abs = Math.abs(rounded)
  const isWhole = abs % 100 === 0
  const reais = abs / 100
  const digits = isWhole ? 0 : 2
  const formatted = reais.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return (negative ? '−' : '') + formatted
}
