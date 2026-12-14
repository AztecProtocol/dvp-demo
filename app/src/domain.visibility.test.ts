import { describe, expect, it } from 'vitest'
import { DEFAULT_VIEWERS, canSee, toggleViewer } from './domain'
import type { Viewer, VisibilityItem } from './domain'

type Insider = Exclude<Viewer, 'Outsider'>

const ITEMS: VisibilityItem[] = [
  'f1',
  'f2',
  'f3',
  'f4',
  'f5',
  'f6',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'g7',
  'g8',
  'g9',
  'g10',
  'ccbState:tokenId',
  'ccbState:nullifiers',
  'ccbState:holder:Debtor',
  'ccbState:holder:SCD',
  'ccbState:holder:FIDC',
  'ccbState:holder:Lender',
  'ccbState:pledged',
  'lendingState:loan',
  'stablecoinState:row:Debtor',
  'stablecoinState:row:SCD',
  'stablecoinState:row:FIDC',
  'stablecoinState:row:Lender',
  'stablecoinState:heldForBearer',
  'stablecoinState:nullifiers',
]

const PARTIES: Insider[] = ['Debtor', 'SCD', 'FIDC', 'Lender']

const PLEDGE_ITEMS: VisibilityItem[] = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ccbState:pledged',
  'lendingState:loan',
  'ccbState:holder:Lender',
  'stablecoinState:row:Lender',
]

const asSet = (viewers: readonly Viewer[]) => [...viewers].sort()

describe('canSee on an empty selection', () => {
  it('is false for every one of the 30 VisibilityItem values', () => {
    expect(new Set(ITEMS).size).toBe(30)
    for (const item of ITEMS) {
      expect(canSee([], item), item).toBe(false)
    }
  })
})

describe('canSee and the three authorities', () => {
  it('is true for every item when the selection holds the four parties and the three authorities', () => {
    for (const item of ITEMS) {
      expect(canSee(DEFAULT_VIEWERS, item), item).toBe(true)
    }
  })

  it('an authority in a selection adds to what a co-selected party sees and removes nothing', () => {
    const authorities: Viewer[] = ['CCB Authority', 'Stablecoin Authority', 'Lending Authority']
    for (const item of ITEMS) {
      for (const authority of authorities) {
        for (const party of PARTIES) {
          const expected = canSee([party], item) || canSee([authority], item)
          expect(canSee([party, authority], item), `${item} for ${party}+${authority}`).toBe(expected)
        }
      }
    }
  })

  it('no authority sees the Settlement calls f2 and g8 or the Lending calls h1 and h4, alone or together', () => {
    for (const item of ['f2', 'g8', 'h1', 'h4'] as VisibilityItem[]) {
      expect(canSee(['CCB Authority'], item), item).toBe(false)
      expect(canSee(['Stablecoin Authority'], item), item).toBe(false)
      expect(canSee(['Lending Authority'], item), item).toBe(false)
      expect(canSee(['CCB Authority', 'Stablecoin Authority', 'Lending Authority'], item), item).toBe(false)
    }
  })

  it('Outsider in a selection neither grants nor suppresses a co-selected party\'s visibility', () => {
    for (const item of ITEMS) {
      for (const party of PARTIES) {
        expect(canSee(['Outsider', party], item), `${item} for Outsider+${party}`).toBe(canSee([party], item))
      }
    }
  })

  it('the CCB Authority sees the pledge, its release, the "Pledged" row and the Lender holder row, and no money transfer of the pledge and no loan record', () => {
    const shown = PLEDGE_ITEMS.filter((item) => canSee(['CCB Authority'], item))
    expect(shown).toEqual(['h2', 'h6', 'ccbState:pledged', 'ccbState:holder:Lender'])
  })

  it('the Lending Authority sees the loan record, and no other item of the page', () => {
    expect(ITEMS.filter((item) => canSee(['Lending Authority'], item))).toEqual(['lendingState:loan'])
  })

  it('the Stablecoin Authority sees the advance, the redemption and the Lender money row, and no CCB item of the pledge', () => {
    const shown = PLEDGE_ITEMS.filter((item) => canSee(['Stablecoin Authority'], item))
    expect(shown).toEqual(['h3', 'h5', 'stablecoinState:row:Lender'])
  })
})

describe('canSee on an unrecognised item', () => {
  it('is false, and does not throw', () => {
    expect(() => canSee(['Debtor'], 'notAnItem' as VisibilityItem)).not.toThrow()
    expect(canSee(['Debtor'], 'notAnItem' as VisibilityItem)).toBe(false)
  })

  it('is false and does not throw for a name that collides with Object.prototype', () => {
    const prototypeNames = ['toString', 'constructor', 'hasOwnProperty', '__proto__', 'valueOf']
    for (const name of prototypeNames) {
      const item = name as VisibilityItem
      expect(() => canSee(['Debtor'], item), name).not.toThrow()
      expect(canSee(['Debtor'], item), name).toBe(false)
    }
  })
})

describe('canSee(["Debtor"], ...) never reveals which party holds the CCB', () => {
  it('is false for f6, g8, g9, g10, ccbState:holder:FIDC, stablecoinState:row:FIDC and stablecoinState:nullifiers', () => {
    const hidden: VisibilityItem[] = [
      'f6',
      'g8',
      'g9',
      'g10',
      'ccbState:holder:FIDC',
      'stablecoinState:row:FIDC',
      'stablecoinState:nullifiers',
    ]
    for (const item of hidden) {
      expect(canSee(['Debtor'], item), item).toBe(false)
    }
  })
})

describe('canSee(["Debtor"], ...) and canSee(["SCD"], ...) never reveal that the CCB was pledged', () => {
  it('is false for h1 to h6, ccbState:pledged, lendingState:loan, ccbState:holder:Lender and stablecoinState:row:Lender', () => {
    for (const item of PLEDGE_ITEMS) {
      expect(canSee(['Debtor'], item), `${item} for Debtor`).toBe(false)
      expect(canSee(['SCD'], item), `${item} for SCD`).toBe(false)
      expect(canSee(['Debtor', 'SCD'], item), `${item} for Debtor+SCD`).toBe(false)
    }
  })

  it('the SCD sees no FIDC holder row, so it cannot see the holder row go empty at the pledge', () => {
    expect(canSee(['SCD'], 'ccbState:holder:FIDC')).toBe(false)
    expect(canSee(['SCD'], 'ccbState:holder:SCD')).toBe(true)
  })
})

describe('canSee(["Lender"], ...) and canSee(["FIDC"], ...) on the pledge', () => {
  it('the Lender sees the CCB pledge, the advance, the redemption, the release, the token id, the CCB nullifiers, the loan record and its own rows, and nothing else', () => {
    const shown = ITEMS.filter((item) => canSee(['Lender'], item))
    expect(shown).toEqual([
      'h2',
      'h3',
      'h5',
      'h6',
      'ccbState:tokenId',
      'ccbState:nullifiers',
      'ccbState:holder:Lender',
      'ccbState:pledged',
      'lendingState:loan',
      'stablecoinState:row:Lender',
    ])
  })

  it('the Lender sees neither Lending call (h1, h4), no call of Phase 1 or Phase 3, and no row of another party', () => {
    const hidden: VisibilityItem[] = [
      'h1',
      'h4',
      'f1',
      'f2',
      'f3',
      'f4',
      'f5',
      'f6',
      'g7',
      'g8',
      'g9',
      'g10',
      'ccbState:holder:Debtor',
      'ccbState:holder:SCD',
      'ccbState:holder:FIDC',
      'stablecoinState:row:Debtor',
      'stablecoinState:row:SCD',
      'stablecoinState:row:FIDC',
      'stablecoinState:heldForBearer',
      'stablecoinState:nullifiers',
    ]
    for (const item of hidden) {
      expect(canSee(['Lender'], item), item).toBe(false)
    }
  })

  it('the FIDC sees each of h1 to h6, the "Pledged" row and the loan record, and not the rows of the Lender', () => {
    for (const item of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ccbState:pledged', 'lendingState:loan'] as VisibilityItem[]) {
      expect(canSee(['FIDC'], item), item).toBe(true)
    }
    expect(canSee(['FIDC'], 'ccbState:holder:Lender')).toBe(false)
    expect(canSee(['FIDC'], 'stablecoinState:row:Lender')).toBe(false)
  })

  it('only the FIDC sees the two Lending calls', () => {
    for (const item of ['h1', 'h4'] as VisibilityItem[]) {
      for (const viewer of DEFAULT_VIEWERS) {
        expect(canSee([viewer], item), `${item} for ${viewer}`).toBe(viewer === 'FIDC')
      }
    }
  })
})

describe('toggleViewer', () => {
  it('starts with DEFAULT_VIEWERS equal to the four parties and the three authorities', () => {
    expect(asSet(DEFAULT_VIEWERS)).toEqual(['CCB Authority', 'Debtor', 'FIDC', 'Lender', 'Lending Authority', 'SCD', 'Stablecoin Authority'])
  })

  it('a party or an authority pick replaces Outsider', () => {
    expect(asSet(toggleViewer(['Outsider'], 'FIDC'))).toEqual(['FIDC'])
    expect(asSet(toggleViewer(['Outsider'], 'Lender'))).toEqual(['Lender'])
    expect(asSet(toggleViewer(['Outsider'], 'Stablecoin Authority'))).toEqual(['Stablecoin Authority'])
    expect(asSet(toggleViewer(['Outsider'], 'Lending Authority'))).toEqual(['Lending Authority'])
  })

  it('parties and authorities accumulate', () => {
    expect(asSet(toggleViewer(['Debtor'], 'SCD'))).toEqual(['Debtor', 'SCD'])
    expect(asSet(toggleViewer(['Debtor', 'SCD'], 'FIDC'))).toEqual(['Debtor', 'FIDC', 'SCD'])
    expect(asSet(toggleViewer(['Debtor', 'SCD'], 'CCB Authority'))).toEqual(['CCB Authority', 'Debtor', 'SCD'])
    expect(asSet(toggleViewer(['Debtor', 'SCD', 'FIDC'], 'Lender'))).toEqual(['Debtor', 'FIDC', 'Lender', 'SCD'])
    expect(asSet(toggleViewer(['Lender'], 'Stablecoin Authority'))).toEqual(['Lender', 'Stablecoin Authority'])
  })

  it('a second pick of the same party or authority removes it', () => {
    expect(asSet(toggleViewer(['Debtor', 'SCD'], 'Debtor'))).toEqual(['SCD'])
    expect(asSet(toggleViewer(DEFAULT_VIEWERS, 'CCB Authority'))).toEqual(['Debtor', 'FIDC', 'Lender', 'Lending Authority', 'SCD', 'Stablecoin Authority'])
    expect(asSet(toggleViewer(DEFAULT_VIEWERS, 'Lender'))).toEqual(['CCB Authority', 'Debtor', 'FIDC', 'Lending Authority', 'SCD', 'Stablecoin Authority'])
    expect(asSet(toggleViewer(DEFAULT_VIEWERS, 'Lending Authority'))).toEqual(['CCB Authority', 'Debtor', 'FIDC', 'Lender', 'SCD', 'Stablecoin Authority'])
    expect(asSet(toggleViewer(['FIDC', 'Lender'], 'Lender'))).toEqual(['FIDC'])
  })

  it('removing the last one falls back to Outsider', () => {
    expect(asSet(toggleViewer(['SCD'], 'SCD'))).toEqual(['Outsider'])
    expect(asSet(toggleViewer(['CCB Authority'], 'CCB Authority'))).toEqual(['Outsider'])
    expect(asSet(toggleViewer(['Lender'], 'Lender'))).toEqual(['Outsider'])
  })

  it('Outsider collapses any selection to the single value', () => {
    expect(asSet(toggleViewer(['Debtor', 'FIDC'], 'Outsider'))).toEqual(['Outsider'])
    expect(asSet(toggleViewer(['FIDC', 'Lender'], 'Outsider'))).toEqual(['Outsider'])
    expect(asSet(toggleViewer(DEFAULT_VIEWERS, 'Outsider'))).toEqual(['Outsider'])
  })

  it('re-picking an already-selected Outsider is a no-op, not an empty array', () => {
    expect(toggleViewer(['Outsider'], 'Outsider')).toEqual(['Outsider'])
  })

  it('an empty selection has nothing to replace, so a pick simply becomes the new selection', () => {
    expect(toggleViewer([], 'Debtor')).toEqual(['Debtor'])
    expect(toggleViewer([], 'Outsider')).toEqual(['Outsider'])
    expect(toggleViewer([], 'CCB Authority')).toEqual(['CCB Authority'])
    expect(toggleViewer([], 'Lender')).toEqual(['Lender'])
  })
})

describe('the visibility table of HANDOFF.md section 8, for the selections the protected test does not reach', () => {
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
    'ccbState:pledged': ['FIDC', 'Lender', 'CCB Authority'],
    'lendingState:loan': ['FIDC', 'Lender', 'Lending Authority'],
    'stablecoinState:row:Debtor': ['Debtor', 'Stablecoin Authority'],
    'stablecoinState:row:SCD': ['SCD', 'Stablecoin Authority'],
    'stablecoinState:row:FIDC': ['FIDC', 'Stablecoin Authority'],
    'stablecoinState:row:Lender': ['Lender', 'Stablecoin Authority'],
    'stablecoinState:heldForBearer': ['Debtor', 'FIDC', 'Stablecoin Authority'],
    'stablecoinState:nullifiers': ['FIDC', 'Stablecoin Authority'],
  }

  it('is visible to a selection mixing a seeing and a non-seeing viewer, for every item', () => {
    for (const item of ITEMS) {
      const seeing = VISIBLE_TO[item][0]
      const nonSeeing = (DEFAULT_VIEWERS as Insider[]).find((p) => !VISIBLE_TO[item].includes(p))
      if (nonSeeing) {
        expect(canSee([seeing, nonSeeing], item), `${item} for ${seeing}+${nonSeeing}`).toBe(true)
      }
    }
  })

  it('names each of the 30 items, and no item has every starting viewer in its list', () => {
    expect(Object.keys(VISIBLE_TO).sort()).toEqual([...ITEMS].sort())
    for (const item of ITEMS) {
      expect(VISIBLE_TO[item].length, item).toBeLessThan(DEFAULT_VIEWERS.length)
    }
  })

  it('is hidden from the selection of all the starting viewers that are not in its list, for every item', () => {
    for (const item of ITEMS) {
      const nonSeeing = (DEFAULT_VIEWERS as Insider[]).filter((p) => !VISIBLE_TO[item].includes(p))
      expect(canSee(nonSeeing, item), `${item} for ${nonSeeing.join('+')}`).toBe(false)
    }
  })

  it('is visible to each single viewer in its list, for every item', () => {
    for (const item of ITEMS) {
      for (const viewer of VISIBLE_TO[item]) {
        expect(canSee([viewer], item), `${item} for ${viewer}`).toBe(true)
      }
    }
  })
})
