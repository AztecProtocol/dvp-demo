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
  const el = Array.from(container.querySelectorAll('[aria-label="Business Flow"]'))[0] as HTMLElement
  if (!el) throw new Error('lane not found')
  return el
}

describe('mounting the root component twice: the Business Flow lane stays independent', () => {
  it('gives each instance its own lane, boxes and dToS lit arrow, and does not leak ids', () => {
    const a = mount()
    const b = mount()

    const laneA = laneOf(a)
    const laneB = laneOf(b)
    expect(laneA).not.toBe(laneB)

    for (const laneEl of [laneA, laneB]) {
      const boxes = laneEl.querySelectorAll('[data-box]')
      expect(boxes.length).toBe(4)
      expect(laneEl.querySelector('[data-box="Lender"]')).toBeNull()
      const litPath = laneEl.querySelector('path[data-arrow="dToS"][data-arrow-state="lit"]')
      expect(litPath).toBeTruthy()
      const labelWrapper = laneEl.querySelector('[data-arrow-label="dToS"]')
      expect(labelWrapper).toBeTruthy()
      expect(within(labelWrapper as HTMLElement).getByRole('button', { name: 'Sign loan formalization' })).toBeTruthy()
    }

    const wrapperA = laneA.querySelector('[data-arrow-label="dToS"]')!
    const buttonA = within(wrapperA as HTMLElement).getByRole('button')
    act(() => {
      buttonA.click()
    })

    const litKeysB = Array.from(laneB.querySelectorAll('path[data-arrow-state="lit"]')).map((p) =>
      p.getAttribute('data-arrow'),
    )
    expect(litKeysB).toEqual(['dToS'])
    const highlightedB = Array.from(laneB.querySelectorAll('[data-box][data-highlight="true"]'))
      .map((e) => e.getAttribute('data-box'))
      .sort()
    expect(highlightedB).toEqual(['Debtor', 'SCD'])

    const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
    const seen = new Set<string>()
    for (const id of ids) {
      expect(seen.has(id), `id "${id}" repeats`).toBe(false)
      seen.add(id)
    }
  })

  it('drives instance A through the pledge of Phase 2 and leaves the lane of instance B at step 1', () => {
    const a = mount()
    const b = mount()
    const laneA = laneOf(a)
    const laneB = laneOf(b)

    const buttonOf = (container: HTMLElement, name: string | RegExp): HTMLElement => {
      const button = Array.from(container.querySelectorAll('button')).find((btn) =>
        typeof name === 'string' ? btn.textContent === name : name.test(btn.textContent ?? ''),
      )
      if (!button) throw new Error(`button ${name} not found`)
      return button
    }
    const clickIn = (container: HTMLElement, name: string | RegExp) => {
      act(() => {
        buttonOf(container, name).click()
      })
    }
    const laneButtonOf = (laneEl: HTMLElement, arrow: string): HTMLElement =>
      within(laneEl.querySelector(`[data-arrow-label="${arrow}"]`) as HTMLElement).getByRole('button')
    const litKeysOf = (laneEl: HTMLElement) =>
      Array.from(laneEl.querySelectorAll('path[data-arrow-state="lit"]')).map((p) => p.getAttribute('data-arrow'))
    const highlightedOf = (laneEl: HTMLElement) =>
      Array.from(laneEl.querySelectorAll('[data-box][data-highlight="true"]'))
        .map((e) => e.getAttribute('data-box'))
        .sort()

    act(() => {
      laneButtonOf(laneA, 'dToS').click()
    })
    clickIn(a, 'Continue')
    act(() => {
      laneButtonOf(laneA, 'sToR').click()
    })
    clickIn(a, 'Continue')
    clickIn(a, /^Start Phase 2/)

    expect(litKeysOf(laneA)).toEqual(['fToLp'])
    expect(highlightedOf(laneA)).toEqual(['FIDC', 'Lender'])
    expect(laneButtonOf(laneA, 'fToLp')).toHaveAccessibleName('Pledge the CCB as collateral')

    act(() => {
      laneButtonOf(laneA, 'fToLp').click()
    })
    clickIn(a, 'Continue')

    expect(litKeysOf(laneA)).toEqual(['fPledge', 'lToF'])
    expect(highlightedOf(laneA)).toEqual(['FIDC', 'Lender'])
    expect(within(laneA).queryAllByRole('button')).toHaveLength(0)
    expect(laneA.querySelector('span[data-arrow-label="fPledge"]')?.textContent).toBe('CCB pledged')

    expect(litKeysOf(laneB)).toEqual(['dToS'])
    expect(highlightedOf(laneB)).toEqual(['Debtor', 'SCD'])
    expect(laneB.querySelectorAll('[data-arrow="fToLp"], [data-arrow="fPledge"], [data-arrow="lToF"]')).toHaveLength(0)
    expect(laneButtonOf(laneB, 'dToS')).toHaveAccessibleName('Sign loan formalization')

    const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
