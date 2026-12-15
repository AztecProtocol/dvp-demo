import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App.tsx'

const roots: ReturnType<typeof createRoot>[] = []
const containers: HTMLElement[] = []

afterEach(() => {
  for (const root of roots) {
    act(() => {
      root.unmount()
    })
  }
  for (const container of containers) {
    container.remove()
  }
  roots.length = 0
  containers.length = 0
})

function mount(): HTMLElement {
  const container = document.createElement('div')
  document.body.appendChild(container)
  containers.push(container)
  const root = createRoot(container)
  roots.push(root)
  act(() => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
  return container
}

function laneOf(container: HTMLElement): HTMLElement {
  const el = Array.from(container.querySelectorAll('[aria-label="On-chain Flow"]'))[0] as HTMLElement
  if (!el) throw new Error('lane not found')
  return el
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function closeProveModalOf(container: HTMLElement) {
  const continueButton = Array.from(container.querySelectorAll('button')).find(
    (btn) => normalize(btn.textContent ?? '') === 'Continue',
  )
  if (continueButton) {
    act(() => {
      continueButton.click()
    })
  }
}

function snapshotStateBoxes(laneEl: HTMLElement) {
  const ccb = laneEl.querySelector('[data-state-box="CCB"]')
  const stablecoin = laneEl.querySelector('[data-state-box="Stablecoin"]')
  if (!ccb || !stablecoin) throw new Error('state box missing')
  const ccbValues = Array.from(ccb.querySelectorAll('[data-ccb-value]')).map((el) => ({
    key: el.getAttribute('data-ccb-value'),
    text: normalize(el.textContent ?? ''),
    change: el.getAttribute('data-change'),
  }))
  const cells = Array.from(stablecoin.querySelectorAll('[data-stablecoin-cell]')).map((el) => ({
    key: el.getAttribute('data-stablecoin-cell'),
    text: normalize(el.textContent ?? ''),
    change: el.getAttribute('data-change'),
  }))
  return { ccbValues, cells }
}

describe('mounting the root component twice: the two state boxes stay independent', () => {
  it('gives each instance its own state boxes, leaves B untouched while A advances, and leaks no id', () => {
    const a = mount()
    const b = mount()

    const laneA = laneOf(a)
    const laneB = laneOf(b)
    expect(laneA).not.toBe(laneB)

    for (const laneEl of [laneA, laneB]) {
      const ccb = laneEl.querySelector('[data-state-box="CCB"]')
      const stablecoin = laneEl.querySelector('[data-state-box="Stablecoin"]')
      expect(ccb).toBeTruthy()
      expect(stablecoin).toBeTruthy()
      expect(ccb!.querySelectorAll('[data-ccb-value]').length).toBe(6)
      expect(stablecoin!.querySelectorAll('[data-stablecoin-cell]').length).toBe(7)
      expect(stablecoin!.textContent).not.toContain('Held for bearer')
      expect(ccb!.querySelector('[data-ccb-row="Lender"]')).toBeNull()
      expect(stablecoin!.querySelector('[data-stablecoin-row="Lender"]')).toBeNull()
    }

    const snapBBefore = snapshotStateBoxes(laneB)

    const nextA = Array.from(a.querySelectorAll('button')).find((b) => normalize(b.textContent ?? '') === 'Next step')!
    act(() => {
      nextA.click()
    })
    closeProveModalOf(a)
    act(() => {
      ;(Array.from(a.querySelectorAll('button')).find((b) => normalize(b.textContent ?? '') === 'Next step') as HTMLButtonElement).click()
    })
    closeProveModalOf(a)

    const currentStepA = a.querySelector('[aria-label="Current step"]')
    expect(currentStepA?.textContent).toContain('Step 3 / 10')
    const tokenIdA = laneA.querySelector('[data-state-box="CCB"] [data-ccb-value="tokenId"]')
    expect(normalize(tokenIdA?.textContent ?? '')).not.toBe('—')

    const snapBAfter = snapshotStateBoxes(laneB)
    expect(snapBAfter).toEqual(snapBBefore)

    const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
    const seen = new Set<string>()
    for (const id of ids) {
      expect(seen.has(id), `id "${id}" repeats`).toBe(false)
      seen.add(id)
    }
  })

  it('leaves B untouched while A pledges and redeems the CCB, and shows the pledge in the state boxes of A only', () => {
    const a = mount()
    const b = mount()
    const laneA = laneOf(a)
    const laneB = laneOf(b)
    const snapBBefore = snapshotStateBoxes(laneB)

    function clickInA(matches: (text: string) => boolean) {
      const button = Array.from(a.querySelectorAll('button')).find((btn) => matches(normalize(btn.textContent ?? '')))
      if (!button) throw new Error('button not found in A')
      act(() => {
        button.click()
      })
      closeProveModalOf(a)
    }
    const currentStepOfA = () => a.querySelector('[aria-label="Current step"]')?.textContent
    const valueOfA = (key: string) => snapshotStateBoxes(laneA).ccbValues.find((v) => v.key === key)
    const cellOfA = (key: string) => snapshotStateBoxes(laneA).cells.find((v) => v.key === key)

    clickInA((text) => text === 'Next step')
    clickInA((text) => text === 'Next step')
    clickInA((text) => text.startsWith('Start Phase 2'))
    expect(currentStepOfA()).toContain('Step 4 / 10')
    expect(valueOfA('onHold')).toEqual({ key: 'onHold', text: '—', change: null })

    clickInA((text) => text === 'Next step')
    expect(currentStepOfA()).toContain('Step 5 / 10')
    expect(valueOfA('onHold')).toEqual({ key: 'onHold', text: '▲ FIDC, for Lending', change: 'up' })
    expect(valueOfA('FIDC')).toEqual({ key: 'FIDC', text: '▼ —', change: 'down' })
    expect(valueOfA('Lender')).toEqual({ key: 'Lender', text: '—', change: null })
    expect(cellOfA('FIDC:balance')).toEqual({ key: 'FIDC:balance', text: 'R$ 9,800 ▲ +8,800', change: 'up' })
    expect(cellOfA('Lender:pending')).toEqual({ key: 'Lender:pending', text: 'R$ 31,200 ▼ −8,800', change: 'down' })
    expect(snapshotStateBoxes(laneB)).toEqual(snapBBefore)

    clickInA((text) => text === 'Next step')
    expect(currentStepOfA()).toContain('Step 6 / 10')
    clickInA((text) => text === 'Next step')
    expect(currentStepOfA()).toContain('Step 7 / 10')
    expect(valueOfA('onHold')).toEqual({ key: 'onHold', text: '▼ —', change: 'down' })
    expect(cellOfA('FIDC:balance')).toEqual({ key: 'FIDC:balance', text: 'R$ 912 ▼ −8,888', change: 'down' })
    expect(cellOfA('Lender:balance')).toEqual({ key: 'Lender:balance', text: 'R$ 8,888 ▲ +8,888', change: 'up' })
    expect(cellOfA('Lender:pending')).toEqual({ key: 'Lender:pending', text: 'R$ 31,200', change: null })
    expect(snapshotStateBoxes(laneB)).toEqual(snapBBefore)

    const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
    const seen = new Set<string>()
    for (const id of ids) {
      expect(seen.has(id), `id "${id}" repeats`).toBe(false)
      seen.add(id)
    }
  })
})
