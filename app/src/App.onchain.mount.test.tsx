import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { within } from '@testing-library/react'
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

describe('mounting the root component twice: the On-chain Flow lane stays independent', () => {
  it('gives each instance its own lane, boxes and f1 lit arrow, and does not leak ids', () => {
    const a = mount()
    const b = mount()

    const laneA = laneOf(a)
    const laneB = laneOf(b)
    expect(laneA).not.toBe(laneB)

    for (const laneEl of [laneA, laneB]) {
      const boxes = laneEl.querySelectorAll('[data-box]')
      expect(boxes.length).toBe(6)
      expect(laneEl.querySelector('[data-box="Lending contract"]')).toBeNull()
      expect(laneEl.querySelector('[data-box="Lender"]')).toBeNull()
      expect(laneEl.querySelector('[data-state-placeholder="Lending contract"]')).toBeNull()
      const litPath = laneEl.querySelector('path[data-arrow="f1"][data-arrow-state="lit"]')
      expect(litPath).toBeTruthy()
      const labelWrapper = laneEl.querySelector('[data-arrow-label="f1"]')
      expect(labelWrapper).toBeTruthy()
      expect(within(labelWrapper as HTMLElement).getByText('CCB.approve_mint')).toBeTruthy()
      for (const key of ['CCB contract', 'Stablecoin contract']) {
        expect(laneEl.querySelector(`[data-state-arrow="${key}"]`)).toBeTruthy()
        expect(laneEl.querySelectorAll(`[data-state-placeholder="${key}"]`).length).toBe(1)
      }
    }

    const wrapperA = laneA.querySelector('[data-arrow-label="f1"]')!
    const buttonA = within(wrapperA as HTMLElement).getByRole('button')
    act(() => {
      buttonA.click()
    })

    const litKeysA = Array.from(laneA.querySelectorAll('path[data-arrow-state="lit"]')).map((p) =>
      p.getAttribute('data-arrow'),
    )
    expect(litKeysA).toEqual(['f2'])
    const currentStepA = a.querySelector('[aria-label="Current step"]')
    expect(currentStepA?.textContent).toContain('Step 2 / 10')

    const litKeysB = Array.from(laneB.querySelectorAll('path[data-arrow-state="lit"]')).map((p) =>
      p.getAttribute('data-arrow'),
    )
    expect(litKeysB).toEqual(['f1'])
    const highlightedB = Array.from(laneB.querySelectorAll('[data-box][data-highlight="true"]'))
      .map((e) => e.getAttribute('data-box'))
      .sort()
    expect(highlightedB).toEqual(['CCB contract', 'Debtor'])

    const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
    const seen = new Set<string>()
    for (const id of ids) {
      expect(seen.has(id), `id "${id}" repeats`).toBe(false)
      seen.add(id)
    }
  })

  it('leaves the second instance at f1 while the first one runs Phase 2 to the pledge and the redeem', () => {
    const a = mount()
    const b = mount()
    const laneA = laneOf(a)
    const laneB = laneOf(b)

    function buttonOfA(matches: (text: string) => boolean): HTMLButtonElement {
      const button = Array.from(a.querySelectorAll('button')).find((el) => matches(el.textContent ?? ''))
      if (!button) throw new Error('button not found in the first instance')
      return button as HTMLButtonElement
    }
    function clickInA(matches: (text: string) => boolean) {
      act(() => {
        buttonOfA(matches).click()
      })
    }
    function closeProveModalOfA() {
      const continueButton = Array.from(a.querySelectorAll('button')).find((el) => el.textContent === 'Continue')
      if (continueButton) {
        act(() => {
          continueButton.click()
        })
      }
    }
    function litKeysOf(laneEl: HTMLElement) {
      return Array.from(laneEl.querySelectorAll('path[data-arrow-state="lit"]')).map((p) => p.getAttribute('data-arrow'))
    }
    function highlightedOf(laneEl: HTMLElement) {
      return Array.from(laneEl.querySelectorAll('[data-box][data-highlight="true"]'))
        .map((e) => e.getAttribute('data-box'))
        .sort()
    }
    const currentStepOfA = () => a.querySelector('[aria-label="Current step"]')?.textContent

    clickInA((text) => text === 'Next step')
    closeProveModalOfA()
    clickInA((text) => text === 'Next step')
    closeProveModalOfA()
    clickInA((text) => text.startsWith('Start Phase 2'))
    expect(currentStepOfA()).toContain('Step 4 / 10')
    expect(litKeysOf(laneA)).toEqual(['h1'])
    expect(highlightedOf(laneA)).toEqual(['FIDC', 'Lending contract'])

    const wrapperH1 = laneA.querySelector('[data-arrow-label="h1"]')!
    const pledgeButton = within(wrapperH1 as HTMLElement).getByRole('button')
    expect(pledgeButton.textContent).toBe('Lending.pledge')
    act(() => {
      pledgeButton.click()
    })
    closeProveModalOfA()
    expect(currentStepOfA()).toContain('Step 5 / 10')
    expect(litKeysOf(laneA).sort()).toEqual(['h2', 'h3'])
    expect(highlightedOf(laneA)).toEqual(['CCB contract', 'Lending contract', 'Stablecoin contract'])
    expect(laneA.querySelector('[data-box="FIDC"] [data-line-value="CCB"]')?.textContent).toBe('on hold')

    clickInA((text) => text === 'Next step')
    expect(currentStepOfA()).toContain('Step 6 / 10')
    const wrapperH4 = laneA.querySelector('[data-arrow-label="h4"]')!
    const redeemButton = within(wrapperH4 as HTMLElement).getByRole('button')
    expect(redeemButton.textContent).toBe('Lending.redeem')
    act(() => {
      redeemButton.click()
    })
    closeProveModalOfA()
    expect(currentStepOfA()).toContain('Step 7 / 10')
    expect(litKeysOf(laneA).sort()).toEqual(['h5', 'h6'])

    expect(b.querySelector('[aria-label="Current step"]')?.textContent).toContain('Step 1 / 10')
    expect(litKeysOf(laneB)).toEqual(['f1'])
    expect(highlightedOf(laneB)).toEqual(['CCB contract', 'Debtor'])
    expect(laneB.querySelector('[data-box="FIDC"] [data-line-value="CCB"]')?.textContent).toBe('—')
    for (const key of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']) {
      expect(laneB.querySelector(`[data-arrow="${key}"]`), `${key} is not in the second instance`).toBeNull()
    }

    const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
    const seen = new Set<string>()
    for (const id of ids) {
      expect(seen.has(id), `id "${id}" repeats`).toBe(false)
      seen.add(id)
    }
  })
})
