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

function mount(): { container: HTMLElement; root: ReturnType<typeof createRoot> } {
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
  return { container, root }
}

function logToggleOf(container: HTMLElement): HTMLElement {
  const button = Array.from(container.querySelectorAll('button')).find((btn) =>
    /on-chain log/.test(btn.textContent ?? ''),
  )
  if (!button) throw new Error('log toggle button not found')
  return button
}

function phaseButtonsOf(container: HTMLElement): { phase1: HTMLElement; phase2: HTMLElement; phase3: HTMLElement } {
  const buttons = Array.from(container.querySelectorAll('button'))
  const phase1 = buttons.find((btn) => (btn.textContent ?? '').startsWith('Phase 1'))
  const phase2 = buttons.find((btn) => /Phase 2/.test(btn.textContent ?? ''))
  const phase3 = buttons.find((btn) => /Phase 3/.test(btn.textContent ?? ''))
  if (!phase1 || !phase2 || !phase3) throw new Error('phase buttons not found')
  return { phase1, phase2, phase3 }
}

function clickButton(container: HTMLElement, text: string): void {
  const button = Array.from(container.querySelectorAll('button')).find((btn) => btn.textContent === text)
  if (!button) throw new Error(`button "${text}" not found`)
  act(() => {
    button.click()
  })
}

describe('mounting the root component twice in one document', () => {
  it('mounts both instances under StrictMode with no error, drives A, and leaves B exactly as it was at load', () => {
    const a = mount()
    const b = mount()

    expect(a.container.textContent).toContain('Overview of the DvP Flows')
    expect(b.container.textContent).toContain('Overview of the DvP Flows')

    const nowBarB = () => b.container.querySelector('[aria-label="Current step"]')!
    const loadRst = {
      nowBarText: nowBarB().textContent,
      logToggleText: logToggleOf(b.container).textContent,
      phase1Name: phaseButtonsOf(b.container).phase1.textContent,
      phase2Name: phaseButtonsOf(b.container).phase2.textContent,
      phase3Name: phaseButtonsOf(b.container).phase3.textContent,
    }
    expect(loadRst.nowBarText).toContain('Step 1 / 10')
    expect(loadRst.nowBarText).toContain('Phase 1 · Origination + transfer')
    expect(loadRst.nowBarText).not.toContain('Maturity date: not passed')
    expect(loadRst.nowBarText).toContain('Business · Debtor → SCD')
    expect(loadRst.nowBarText).toContain('Sign loan formalization')
    expect(loadRst.nowBarText).toContain('On-chain · Debtor')
    expect(loadRst.nowBarText).toContain('CCB.approve_mint')
    expect(loadRst.nowBarText).toContain('Private transaction')
    expect(loadRst.logToggleText).toBe('Show on-chain log (0)')
    expect(loadRst.phase1Name).toBe('Phase 1 · Origination + transfer · steps 1–3')
    expect(loadRst.phase2Name).toBe('Phase 2 · Collateralisation · steps 4–7')
    expect(loadRst.phase3Name).toBe('Phase 3 · Repayment at maturity · steps 8–10')

    const buttonsA = Array.from(a.container.querySelectorAll('button'))
    const nextA = buttonsA.find((btn) => btn.textContent === 'Next step')
    expect(nextA).toBeDefined()
    act(() => {
      nextA!.click()
    })

    expect(a.container.querySelector('[aria-label="Current step"]')?.textContent).toContain('Step 2 / 10')
    expect(nowBarB().textContent).toContain('Step 1 / 10')

    expect(nowBarB().textContent).toBe(loadRst.nowBarText)
    expect(logToggleOf(b.container).textContent).toBe(loadRst.logToggleText)
    expect(phaseButtonsOf(b.container).phase1.textContent).toBe(loadRst.phase1Name)
    expect(phaseButtonsOf(b.container).phase2.textContent).toBe(loadRst.phase2Name)
    expect(phaseButtonsOf(b.container).phase3.textContent).toBe(loadRst.phase3Name)

    const routeSwitchB = Array.from(b.container.querySelectorAll('button')).find(
      (btn) => btn.getAttribute('role') === 'switch',
    )
    expect(routeSwitchB?.getAttribute('aria-checked')).toBe('true')
  })

  it('drives A into Phase 2 and through the pledge, and leaves B exactly as it was at load', () => {
    const a = mount()
    const b = mount()

    const nowBarA = () => a.container.querySelector('[aria-label="Current step"]')!
    const nowBarB = () => b.container.querySelector('[aria-label="Current step"]')!
    const loadRst = {
      nowBarText: nowBarB().textContent,
      logToggleText: logToggleOf(b.container).textContent,
      phase1Name: phaseButtonsOf(b.container).phase1.textContent,
      phase2Name: phaseButtonsOf(b.container).phase2.textContent,
      phase3Name: phaseButtonsOf(b.container).phase3.textContent,
    }

    clickButton(a.container, 'Next step')
    clickButton(a.container, 'Continue')
    clickButton(a.container, 'Next step')
    clickButton(a.container, 'Continue')
    expect(nowBarA().textContent).toContain('Step 3 / 10')
    expect(phaseButtonsOf(a.container).phase2.textContent).toBe('Start Phase 2 · Collateralisation · steps 4–7')

    clickButton(a.container, 'Start Phase 2 · Collateralisation · steps 4–7')
    expect(nowBarA().textContent).toContain('Step 4 / 10')
    expect(nowBarA().textContent).toContain('Phase 2 · Collateralisation')
    expect(nowBarA().textContent).toContain('Business · FIDC → Lender')
    expect(nowBarA().textContent).toContain('Pledge the CCB as collateral')
    expect(nowBarA().textContent).toContain('On-chain · FIDC (CCB holder)')
    expect(nowBarA().textContent).toContain('Lending.pledge')
    expect(nowBarA().textContent).toContain('Private call · starts T2')
    expect(phaseButtonsOf(a.container).phase1.textContent).toBe('Phase 1 · Origination + transfer · steps 1–3 ✓')
    expect(phaseButtonsOf(a.container).phase2.textContent).toBe('Phase 2 · Collateralisation · steps 4–7')

    clickButton(a.container, 'Next step')
    clickButton(a.container, 'Continue')
    expect(nowBarA().textContent).toContain('Step 5 / 10')
    expect(nowBarA().textContent).toContain('Advance received')
    expect(nowBarA().textContent).toContain('On-chain · Nested in pledge')
    expect(nowBarA().textContent).toContain('CCB.pledge · Stablecoin.draw_down')
    expect(nowBarA().textContent).toContain('T2 · Atomic')
    expect(logToggleOf(a.container).textContent).toBe('Show on-chain log (9)')

    expect(nowBarB().textContent).toContain('Step 1 / 10')
    expect(nowBarB().textContent).toBe(loadRst.nowBarText)
    expect(logToggleOf(b.container).textContent).toBe(loadRst.logToggleText)
    expect(phaseButtonsOf(b.container).phase1.textContent).toBe(loadRst.phase1Name)
    expect(phaseButtonsOf(b.container).phase2.textContent).toBe(loadRst.phase2Name)
    expect(phaseButtonsOf(b.container).phase3.textContent).toBe(loadRst.phase3Name)
    for (const button of Object.values(phaseButtonsOf(b.container))) {
      expect(button).toBeDisabled()
    }
  })
})
