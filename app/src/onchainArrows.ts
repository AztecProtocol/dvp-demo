export type OnchainArrowKey =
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

export type StepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export type PhaseNumber = 1 | 2 | 3

export const LAST_STEP = 10

export function phaseOfStep(n: number): PhaseNumber {
  return n <= 3 ? 1 : n <= 7 ? 2 : 3
}

export const LENDING_PHASE: PhaseNumber = 2

export function isLendingPhase(n: number): boolean {
  return phaseOfStep(n) === LENDING_PHASE
}

export const LIT_BY_N: Record<number, OnchainArrowKey[]> = {
  1: ['f1'],
  2: ['f2'],
  3: ['f5', 'f3', 'f4', 'f6'],
  4: ['h1'],
  5: ['h2', 'h3'],
  6: ['h4'],
  7: ['h5', 'h6'],
  8: ['g7'],
  9: ['g8'],
  10: ['g9', 'g10'],
}
