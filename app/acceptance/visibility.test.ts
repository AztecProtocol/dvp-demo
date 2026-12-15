import { describe, expect, it } from 'vitest'
import { DEFAULT_VIEWERS, canSee, toggleViewer } from '../src/domain'
import type { Viewer, VisibilityItem } from '../src/domain'

type Insider = Exclude<Viewer, 'Outsider'>

const VISIBLE_TO: Record<VisibilityItem, Insider[]> = {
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
  'ccbState:onHold': ['FIDC', 'Lender', 'CCB Authority'],
  'lendingState:loan': ['FIDC', 'Lender', 'Lending Authority'],
  'stablecoinState:row:Debtor': ['Debtor', 'Stablecoin Authority'],
  'stablecoinState:row:SCD': ['SCD', 'Stablecoin Authority'],
  'stablecoinState:row:FIDC': ['FIDC', 'Stablecoin Authority'],
  'stablecoinState:row:Lender': ['Lender', 'Stablecoin Authority'],
  'stablecoinState:heldForBearer': ['Debtor', 'FIDC', 'Stablecoin Authority'],
  'stablecoinState:nullifiers': ['FIDC', 'Stablecoin Authority'],
}

const ITEMS = Object.keys(VISIBLE_TO) as VisibilityItem[]

const SELECTIONS: Insider[][] = [
  ['Debtor'],
  ['SCD'],
  ['FIDC'],
  ['Lender'],
  ['CCB Authority'],
  ['Stablecoin Authority'],
  ['Lending Authority'],
  ['Debtor', 'SCD'],
  ['Debtor', 'FIDC'],
  ['SCD', 'FIDC'],
  ['Debtor', 'SCD', 'FIDC'],
  ['FIDC', 'Lender'],
  ['Debtor', 'SCD', 'Lender'],
  ['Lender', 'CCB Authority'],
  ['CCB Authority', 'Stablecoin Authority'],
  ['Debtor', 'CCB Authority'],
  ['FIDC', 'Stablecoin Authority'],
  ['Debtor', 'Lending Authority'],
  ['CCB Authority', 'Stablecoin Authority', 'Lending Authority'],
]

const CCB_ITEMS = ITEMS.filter((item) => ['f1', 'f3', 'f6', 'h2', 'h6', 'g9'].includes(item) || item.startsWith('ccbState:'))
const BRLX_ITEMS = ITEMS.filter((item) => ['f4', 'f5', 'h3', 'h5', 'g7', 'g10'].includes(item) || item.startsWith('stablecoinState:'))
const SETTLEMENT_ITEMS: VisibilityItem[] = ['f2', 'g8']
const LENDING_CALLS: VisibilityItem[] = ['h1', 'h4']
const LOAN_RECORD: VisibilityItem = 'lendingState:loan'
const LENDING_ITEMS: VisibilityItem[] = [...LENDING_CALLS, LOAN_RECORD]
const PLEDGE_ITEMS: VisibilityItem[] = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ccbState:onHold', 'lendingState:loan', 'ccbState:holder:Lender', 'stablecoinState:row:Lender']

const asSet = (viewers: readonly Viewer[]) => [...viewers].sort()

describe('the visibility table of HANDOFF.md section 8', () => {
  describe.each(ITEMS)('%s', (item) => {
    it('is visible to a selection if one of its viewers can see it', () => {
      for (const selection of SELECTIONS) {
        const expected = selection.some((viewer) => VISIBLE_TO[item].includes(viewer))
        expect(canSee(selection, item), `${item} for ${selection.join('+')}`).toBe(expected)
      }
    })

    it('is visible to the starting selection and hidden from the Outsider', () => {
      expect(canSee(DEFAULT_VIEWERS, item)).toBe(true)
      expect(canSee(['Outsider'], item)).toBe(false)
    })
  })

  it('never shows the Debtor which party holds its CCB', () => {
    const hidden: VisibilityItem[] = [
      'f6', 'g8', 'g9', 'g10', 'ccbState:holder:FIDC', 'stablecoinState:row:FIDC', 'stablecoinState:nullifiers',
    ]
    for (const item of hidden) expect(canSee(['Debtor'], item), item).toBe(false)
  })

  it('never shows the Debtor or the SCD that the CCB was pledged', () => {
    for (const item of PLEDGE_ITEMS) {
      expect(canSee(['Debtor'], item), item).toBe(false)
      expect(canSee(['SCD'], item), item).toBe(false)
      expect(canSee(['Debtor', 'SCD'], item), item).toBe(false)
    }
  })

  it('shows the Lender the CCB hold, the CCB redeem, the loan record and its own money, and no call of another phase', () => {
    const shown = ITEMS.filter((item) => canSee(['Lender'], item))
    expect(shown.sort()).toEqual(
      ['h2', 'h3', 'h5', 'h6', 'ccbState:tokenId', 'ccbState:nullifiers', 'ccbState:holder:Lender', 'ccbState:onHold', 'lendingState:loan', 'stablecoinState:row:Lender'].sort(),
    )
  })

  it('shows the loan record to the two parties of the loan and to the Lending Authority only', () => {
    const insiders = DEFAULT_VIEWERS as Insider[]
    expect(insiders.filter((viewer) => canSee([viewer], LOAN_RECORD)).sort()).toEqual(['FIDC', 'Lender', 'Lending Authority'])
  })

  it('each item belongs to the CCB, to BRLx, to the Settlement contract or to the Lending contract', () => {
    expect([...CCB_ITEMS, ...BRLX_ITEMS, ...SETTLEMENT_ITEMS, ...LENDING_ITEMS].sort()).toEqual([...ITEMS].sort())
  })

  it('the CCB Authority sees each CCB item and nothing else', () => {
    for (const item of ITEMS) expect(canSee(['CCB Authority'], item), item).toBe(CCB_ITEMS.includes(item))
  })

  it('the Lending Authority sees the loan record and nothing else', () => {
    for (const item of ITEMS) expect(canSee(['Lending Authority'], item), item).toBe(item === LOAN_RECORD)
  })

  it('the Stablecoin Authority sees each BRLx item and nothing else', () => {
    for (const item of ITEMS) expect(canSee(['Stablecoin Authority'], item), item).toBe(BRLX_ITEMS.includes(item))
  })

  it('the three authorities together do not see the two Settlement calls or the two Lending calls', () => {
    for (const item of [...SETTLEMENT_ITEMS, ...LENDING_CALLS]) {
      expect(canSee(['CCB Authority', 'Stablecoin Authority', 'Lending Authority'], item), item).toBe(false)
    }
  })
})

describe('the "Viewable by" buttons', () => {
  it('starts with the four parties and the three authorities', () => {
    expect(asSet(DEFAULT_VIEWERS)).toEqual(['CCB Authority', 'Debtor', 'FIDC', 'Lender', 'Lending Authority', 'SCD', 'Stablecoin Authority'])
  })

  it('a party or an authority replaces the Outsider', () => {
    expect(asSet(toggleViewer(['Outsider'], 'FIDC'))).toEqual(['FIDC'])
    expect(asSet(toggleViewer(['Outsider'], 'CCB Authority'))).toEqual(['CCB Authority'])
  })

  it('parties and authorities add up', () => {
    expect(asSet(toggleViewer(['Debtor'], 'SCD'))).toEqual(['Debtor', 'SCD'])
    expect(asSet(toggleViewer(['Debtor', 'SCD'], 'FIDC'))).toEqual(['Debtor', 'FIDC', 'SCD'])
    expect(asSet(toggleViewer(['Debtor'], 'Stablecoin Authority'))).toEqual(['Debtor', 'Stablecoin Authority'])
    expect(asSet(toggleViewer(['CCB Authority'], 'Stablecoin Authority'))).toEqual(['CCB Authority', 'Stablecoin Authority'])
  })

  it('a second click removes a party or an authority', () => {
    expect(asSet(toggleViewer(['Debtor', 'SCD'], 'Debtor'))).toEqual(['SCD'])
    expect(asSet(toggleViewer(['Debtor', 'CCB Authority'], 'CCB Authority'))).toEqual(['Debtor'])
  })

  it('goes back to the Outsider when the last one is removed', () => {
    expect(asSet(toggleViewer(['SCD'], 'SCD'))).toEqual(['Outsider'])
    expect(asSet(toggleViewer(['Stablecoin Authority'], 'Stablecoin Authority'))).toEqual(['Outsider'])
  })

  it('the Outsider removes all the others', () => {
    expect(asSet(toggleViewer(['Debtor', 'FIDC'], 'Outsider'))).toEqual(['Outsider'])
    expect(asSet(toggleViewer(DEFAULT_VIEWERS, 'Outsider'))).toEqual(['Outsider'])
  })
})
