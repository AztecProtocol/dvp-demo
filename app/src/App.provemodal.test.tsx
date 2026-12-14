import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import type { ProveActionType } from './proveCircuits'

/*
 *  - `fireEvent` for clicks made while `vi.useFakeTimers()` is active. `@testing-library/user-event`
 *    14.6.14's own internal event-sequencing promises never resolve against this project's fake
 *    timers (confirmed empirically: a plain `userEvent.click`/`.keyboard()` call hangs indefinitely
 *    as soon as `vi.useFakeTimers()` is active, with or without the `advanceTimers` option, with or
 *    without `delay: null`), which both this file and a disposable scratch repro file confirmed
 *    before this was adopted.
 */

interface Expected {
  step: 1 | 2 | 4 | 6 | 8 | 9
  call: string
  prover: 'Debtor' | 'SCD' | 'FIDC'
  appNames: string[]
  kernelInner: number
  total: number
}

const EXPECTED: Record<ProveActionType, Expected> = {
  ApproveMint: {
    step: 1,
    call: 'CCB.approve_mint',
    prover: 'Debtor',
    appNames: ['CCB::approve_mint'],
    kernelInner: 0,
    total: 3,
  },
  SettleOrigination: {
    step: 2,
    call: 'Settlement.settle_forward',
    prover: 'SCD',
    appNames: [
      'Settlement::settle_forward',
      'Stablecoin::transfer_private_to_private',
      'CCB::mint_approved',
      'Stablecoin::draw_down',
      'CCB::transfer_private_to_private',
    ],
    kernelInner: 4,
    total: 7,
  },
  Pledge: {
    step: 4,
    call: 'Lending.pledge',
    prover: 'FIDC',
    appNames: ['Lending::pledge', 'CCB::pledge', 'Stablecoin::draw_down'],
    kernelInner: 2,
    total: 5,
  },
  Redeem: {
    step: 6,
    call: 'Lending.redeem',
    prover: 'FIDC',
    appNames: ['Lending::redeem', 'Stablecoin::transfer_private_to_private', 'CCB::release_pledge'],
    kernelInner: 2,
    total: 5,
  },
  MakeRepayment: {
    step: 8,
    call: 'Stablecoin.make_repayment',
    prover: 'Debtor',
    appNames: ['Stablecoin::make_repayment'],
    kernelInner: 0,
    total: 3,
  },
  SettleMaturity: {
    step: 9,
    call: 'Settlement.settle_maturity',
    prover: 'FIDC',
    appNames: ['Settlement::settle_maturity', 'CCB::burn_private', 'Stablecoin::release_repayment'],
    kernelInner: 2,
    total: 5,
  },
}

const ACTIONS: ProveActionType[] = ['ApproveMint', 'SettleOrigination', 'Pledge', 'Redeem', 'MakeRepayment', 'SettleMaturity']

const TRIGGERING_STEPS = [1, 2, 4, 6, 8, 9]

function nowBar() {
  return screen.getByRole('region', { name: 'Current step' })
}

function next() {
  return screen.getByRole('button', { name: 'Next step' })
}

function phase2() {
  return screen.getByRole('button', { name: /Phase 2/ })
}

function phase3() {
  return screen.getByRole('button', { name: /Phase 3/ })
}

function phase1() {
  return screen.getByRole('button', { name: /^Phase 1/ })
}

function back() {
  return screen.getByRole('button', { name: 'Back' })
}

function startAgain() {
  return screen.getByRole('button', { name: 'Start again' })
}

function routeSwitch() {
  return screen.getByRole('switch', { name: 'Show full route' })
}

function logToggle() {
  return screen.getByRole('button', { name: /on-chain log/ })
}

function businessLane() {
  return screen.getByRole('region', { name: 'Business Flow' })
}

function onchainLane() {
  return screen.getByRole('region', { name: 'On-chain Flow' })
}

function queryDialog() {
  return screen.queryByRole('dialog')
}

function dialog() {
  return screen.getByRole('dialog')
}

async function closeModal(user: ReturnType<typeof userEvent.setup>) {
  const dlg = queryDialog()
  if (dlg) {
    await user.click(within(dlg).getByRole('button', { name: 'Continue' }))
  }
}

function closeModalFE() {
  const dlg = queryDialog()
  if (dlg) {
    fireEvent.click(within(dlg).getByRole('button', { name: 'Continue' }))
  }
}

async function driveToTrigger(user: ReturnType<typeof userEvent.setup>, action: ProveActionType) {
  await user.click(next())
  if (action === 'ApproveMint') return
  await closeModal(user)
  await user.click(next())
  if (action === 'SettleOrigination') return
  await closeModal(user)
  await user.click(phase2())
  await user.click(next())
  if (action === 'Pledge') return
  await closeModal(user)
  await user.click(next())
  await user.click(next())
  if (action === 'Redeem') return
  await closeModal(user)
  await user.click(phase3())
  await user.click(next())
  if (action === 'MakeRepayment') return
  await closeModal(user)
  await user.click(next())
}

function driveToTriggerFE(action: ProveActionType) {
  fireEvent.click(next())
  if (action === 'ApproveMint') return
  closeModalFE()
  fireEvent.click(next())
  if (action === 'SettleOrigination') return
  closeModalFE()
  fireEvent.click(phase2())
  fireEvent.click(next())
  if (action === 'Pledge') return
  closeModalFE()
  fireEvent.click(next())
  fireEvent.click(next())
  if (action === 'Redeem') return
  closeModalFE()
  fireEvent.click(phase3())
  fireEvent.click(next())
  if (action === 'MakeRepayment') return
  closeModalFE()
  fireEvent.click(next())
}

async function driveToStep5(user: ReturnType<typeof userEvent.setup>) {
  await driveToTrigger(user, 'Pledge')
  await closeModal(user)
}

async function driveToStep7(user: ReturnType<typeof userEvent.setup>) {
  await driveToTrigger(user, 'Redeem')
  await closeModal(user)
}

function rowsIn(dlg: HTMLElement): HTMLElement[] {
  return Array.from(dlg.querySelectorAll<HTMLElement>('[data-row-name]'))
}

function groupOf(row: HTMLElement): string | null {
  return row.closest('[data-prove-group]')?.getAttribute('data-prove-group') ?? null
}

function progressbar(dlg: HTMLElement): HTMLElement {
  return within(dlg).getByRole('progressbar')
}

afterEach(() => {
  vi.useRealTimers()
})

describe('the modal opens at each of the six triggering points', () => {
  it.each(ACTIONS)('names the step, the call, and the prover for %s', async (action) => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, action)

    const dlg = dialog()
    expect(dlg).toHaveAttribute('aria-modal', 'true')
    expect(dlg.getAttribute('role')).toBe('dialog')

    const name = dlg.getAttribute('aria-labelledby')
      ? document.getElementById(dlg.getAttribute('aria-labelledby')!)?.textContent
      : null
    expect(name && name.length > 0).toBe(true)

    const exp = EXPECTED[action]

    const proverEl = Array.from(dlg.querySelectorAll<HTMLElement>('span')).find((el) =>
      /\b(Debtor|SCD|FIDC|Lender)(['’]s)?\s+PXE\b/.test(el.textContent ?? ''),
    )
    expect(proverEl).toBeTruthy()
    expect(proverEl!.textContent).toMatch(new RegExp(`\\b${exp.prover}(['’]s)?\\s+PXE\\b`))
    expect(proverEl!.textContent).toMatch(/client[-\s]?side/i)

    const panelText = dlg.textContent ?? ''
    expect(panelText).toMatch(new RegExp(`\\bStep\\s*${exp.step}\\b`))
    for (const other of TRIGGERING_STEPS) {
      if (other === exp.step) continue
      expect(panelText).not.toMatch(new RegExp(`\\bStep\\s*${other}\\b`))
    }
    expect(panelText).toContain(exp.call)
  })
})

describe('the group contents and ordered app-circuit list', () => {
  it.each(ACTIONS)('renders exactly the HANDOFF.md section 9 rows for %s', async (action) => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, action)
    const dlg = dialog()
    const exp = EXPECTED[action]

    const rows = rowsIn(dlg)
    expect(rows).toHaveLength(exp.total)

    const groupsSeen = rows.map(groupOf)
    const firstKernel = groupsSeen.indexOf('Private kernel circuits')
    const firstNetwork = groupsSeen.indexOf('Network')
    expect(firstKernel).toBeGreaterThan(0)
    expect(firstNetwork).toBeGreaterThan(firstKernel)
    expect(groupsSeen.slice(0, firstKernel).every((g) => g === 'App circuits')).toBe(true)
    expect(groupsSeen.slice(firstKernel, firstNetwork).every((g) => g === 'Private kernel circuits')).toBe(true)
    expect(groupsSeen.slice(firstNetwork).every((g) => g === 'Network')).toBe(true)

    const appRows = rows.filter((r) => groupOf(r) === 'App circuits')
    expect(appRows).toHaveLength(exp.appNames.length)
    appRows.forEach((row, i) => {
      const circuitName = (row.getAttribute('data-row-name') ?? '').split(' (')[0]
      expect(circuitName).toBe(exp.appNames[i])
    })

    const kernelRows = rows.filter((r) => groupOf(r) === 'Private kernel circuits')
    expect(kernelRows).toHaveLength(1)
    expect(kernelRows[0]).toHaveTextContent(`Private kernel circuits ×${exp.kernelInner + 3}`)

    const networkRows = rows.filter((r) => groupOf(r) === 'Network')
    expect(networkRows).toHaveLength(1)
    expect(networkRows[0].textContent).toMatch(/rollup/i)

    const plannedRows = rows.filter((r) => /planned/i.test(r.textContent ?? ''))
    expect(plannedRows).toHaveLength(0)
  })
})

describe('the opening frame', () => {
  it.each(ACTIONS)('shows exactly one row proving…, the rest queued, none proven, for %s', async (action) => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, action)
    const rows = rowsIn(dialog())
    expect(rows[0].getAttribute('data-row-status')).toBe('proving')
    expect(rows[0].textContent).toMatch(/\bproving/i)
    for (const row of rows.slice(1)) {
      expect(row.getAttribute('data-row-status')).toBe('queued')
      expect(row.textContent).toMatch(/\bqueued\b/)
    }
    expect(rows.some((r) => r.getAttribute('data-row-status') === 'proven')).toBe(false)
  })
})

describe('the controlled-clock progression', () => {
  it('249ms crosses nothing, a further 151ms (400ms total) crosses at least one boundary', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('ApproveMint')
    const rowsBefore = rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))

    act(() => {
      vi.advanceTimersByTime(249)
    })
    expect(rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))).toEqual(rowsBefore)

    act(() => {
      vi.advanceTimersByTime(151)
    })
    const rowsAfter = rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))
    expect(rowsAfter).not.toEqual(rowsBefore)
    vi.useRealTimers()
  })

  it.each(ACTIONS)(
    'reaches completion within at most N 400ms advances, one row at a time, progress bar tracking, for %s',
    (action) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      render(<App />)
      driveToTriggerFE(action)
      const total = EXPECTED[action].total

      let advances = 0
      let done = false
      while (!done && advances < total) {
        act(() => {
          vi.advanceTimersByTime(400)
        })
        advances += 1

        const dlg = dialog()
        const rows = rowsIn(dlg)
        const statuses = rows.map((r) => r.getAttribute('data-row-status'))
        const provenCount = statuses.filter((s) => s === 'proven').length
        const provingCount = statuses.filter((s) => s === 'proving').length
        const queuedCount = statuses.filter((s) => s === 'queued').length

        done = provenCount === total
        if (!done) {
          expect(provingCount).toBe(1)
          expect(provenCount + 1 + queuedCount).toBe(total)
          expect(statuses.slice(0, provenCount).every((s) => s === 'proven')).toBe(true)
          expect(statuses[provenCount]).toBe('proving')
          expect(statuses.slice(provenCount + 1).every((s) => s === 'queued')).toBe(true)
        } else {
          expect(provingCount).toBe(0)
          expect(queuedCount).toBe(0)
        }

        const bar = progressbar(dlg)
        expect(bar).toHaveAttribute('aria-valuemin', '0')
        expect(bar).toHaveAttribute('aria-valuemax', String(total))
        expect(bar).toHaveAttribute('aria-valuenow', String(provenCount))
      }

      expect(done).toBe(true)
      expect(advances).toBeLessThanOrEqual(total)

      const dlg = dialog()
      expect(dlg.textContent).toMatch(/all proofs.*generated.*verified/i)
      expect(dlg.textContent).toMatch(/transaction.*included/i)

      const snapshot1 = document.body.innerHTML
      act(() => {
        vi.advanceTimersByTime(400)
      })
      const snapshot2 = document.body.innerHTML
      expect(snapshot2).toBe(snapshot1)
      act(() => {
        vi.advanceTimersByTime(4000)
      })
      const snapshot3 = document.body.innerHTML
      expect(snapshot3).toBe(snapshot1)
      expect(progressbar(dialog())).toHaveAttribute('aria-valuenow', String(total))
      expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)

      vi.useRealTimers()
    },
  )
})

describe('"Continue" and "✕" both close the modal', () => {
  it('are both real buttons with accessible names, reachable by Tab from inside the dialog', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, 'ApproveMint')
    const dlg = dialog()

    const continueButton = within(dlg).getByRole('button', { name: 'Continue' })
    const closeButton = within(dlg).getByRole('button', { name: 'Close' })
    expect(continueButton.tagName).toBe('BUTTON')
    expect(closeButton.tagName).toBe('BUTTON')

    expect(dlg.contains(document.activeElement)).toBe(true)

    const reached = new Set<Element>()
    for (let i = 0; i < 4 && reached.size < 2; i++) {
      await user.tab()
      if (document.activeElement === continueButton || document.activeElement === closeButton) {
        reached.add(document.activeElement)
      }
    }
    expect(reached.has(continueButton)).toBe(true)
    expect(reached.has(closeButton)).toBe(true)
  })

  it.each(['{Enter}', '{ }'] as const)(
    'activating "✕" with %s removes the modal at the opening frame, mid-animation, and at completion',
    async (key) => {
      const user = userEvent.setup()

      render(<App />)
      fireEvent.click(next())
      const closeButtonAtOpen = within(dialog()).getByRole('button', { name: 'Close' })
      closeButtonAtOpen.focus()
      await user.keyboard(key)
      expect(queryDialog()).toBeNull()
      cleanup()

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      render(<App />)
      fireEvent.click(next())
      act(() => {
        vi.advanceTimersByTime(400)
      })
      expect(rowsIn(dialog()).some((r) => r.getAttribute('data-row-status') === 'proving')).toBe(true)
      vi.useRealTimers()
      const closeButtonMid = within(dialog()).getByRole('button', { name: 'Close' })
      closeButtonMid.focus()
      await user.keyboard(key)
      expect(queryDialog()).toBeNull()
      cleanup()

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      render(<App />)
      fireEvent.click(next())
      for (let i = 0; i < 5; i++) {
        act(() => {
          vi.advanceTimersByTime(400)
        })
      }
      expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)
      vi.useRealTimers()
      const closeButtonDone = within(dialog()).getByRole('button', { name: 'Close' })
      closeButtonDone.focus()
      await user.keyboard(key)
      expect(queryDialog()).toBeNull()
    },
  )

  it.each(['{Enter}', '{ }'] as const)('activating "Continue" with %s removes the modal', async (key) => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, 'ApproveMint')
    const continueButton = within(dialog()).getByRole('button', { name: 'Continue' })
    continueButton.focus()
    await user.keyboard(key)
    expect(queryDialog()).toBeNull()
  })
})

describe('closing early leaves no timer and no later change', () => {
  it('via the close button, mid-animation', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('ApproveMint')
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(rowsIn(dialog()).some((r) => r.getAttribute('data-row-status') === 'proving')).toBe(true)

    act(() => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))
    })
    expect(vi.getTimerCount()).toBe(0)

    const before = document.body.innerHTML
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    const after = document.body.innerHTML
    expect(after).toBe(before)
    expect(queryDialog()).toBeNull()
    vi.useRealTimers()
  })

  it('via unmounting the component mid-animation', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const result = render(<App />)
    driveToTriggerFE('ApproveMint')
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(rowsIn(dialog()).some((r) => r.getAttribute('data-row-status') === 'proving')).toBe(true)

    act(() => {
      result.unmount()
    })
    expect(vi.getTimerCount()).toBe(0)

    const before = document.body.innerHTML
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    const after = document.body.innerHTML
    expect(after).toBe(before)
    expect(queryDialog()).toBeNull()
    vi.useRealTimers()
  })
})

describe('the Now bar step reading before and after closing', () => {
  const expectedStepAfter: Record<ProveActionType, number> = {
    ApproveMint: 2,
    SettleOrigination: 3,
    Pledge: 5,
    Redeem: 7,
    MakeRepayment: 9,
    SettleMaturity: 10,
  }

  it.each(ACTIONS)(
    'already reads the next step before the modal closes, and is unchanged by closing, for %s',
    async (action) => {
      const user = userEvent.setup()
      render(<App />)
      await driveToTrigger(user, action)

      expect(nowBar().textContent).toContain(`Step ${expectedStepAfter[action]} / 10`)
      await closeModal(user)
      expect(nowBar().textContent).toContain(`Step ${expectedStepAfter[action]} / 10`)
    },
  )

  it('closing at the opening frame, then advancing the clock through completion, changes nothing further', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('SettleOrigination')
    const stepText = nowBar().textContent

    act(() => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))
    })
    expect(queryDialog()).toBeNull()
    expect(nowBar().textContent).toBe(stepText)

    for (let i = 0; i < 13; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(queryDialog()).toBeNull()
    expect(nowBar().textContent).toBe(stepText)

    vi.useRealTimers()
  })
})

describe('two instances mounted in one document', () => {
  it('opening and completing the modal in instance A leaves instance B untouched', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    const a = render(<App />)
    const b = render(<App />)

    const nextButtonsBeforeTrigger = screen.getAllByRole('button', { name: 'Next step' })
    expect(nextButtonsBeforeTrigger).toHaveLength(2)

    act(() => {
      fireEvent.click(within(a.container).getByRole('button', { name: 'Next step' }))
    })

    const dialogs = screen.getAllByRole('dialog')
    expect(dialogs).toHaveLength(1)
    expect(a.container.contains(dialogs[0])).toBe(true)
    expect(b.container.contains(dialogs[0])).toBe(false)

    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(dialogs[0].textContent).toMatch(/all proofs.*generated.*verified/i)

    act(() => {
      fireEvent.click(within(dialogs[0]).getByRole('button', { name: 'Continue' }))
    })
    expect(screen.queryAllByRole('dialog')).toHaveLength(0)

    expect(within(b.container).getByRole('region', { name: 'Current step' }).textContent).toContain('Step 1 / 10')

    vi.useRealTimers()
  })
})

describe('reopening after a close leaves no stale row or progress', () => {
  it('after closing at completion', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('ApproveMint')
    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    act(() => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }))
    })

    act(() => {
      fireEvent.click(next())
    })
    const dlg = dialog()
    const rows = rowsIn(dlg)
    expect(rows).toHaveLength(7)
    expect(rows.some((r) => r.getAttribute('data-row-name')?.includes('approve_mint'))).toBe(false)
    expect(progressbar(dlg)).toHaveAttribute('aria-valuenow', '0')

    for (let i = 0; i < 13; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)

    vi.useRealTimers()
  })

  it('after closing at the opening frame', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, 'ApproveMint')
    await closeModal(user)

    await user.click(next())
    const dlg = dialog()
    const rows = rowsIn(dlg)
    expect(rows).toHaveLength(7)
    expect(rows.some((r) => r.getAttribute('data-row-name')?.includes('approve_mint'))).toBe(false)
    expect(progressbar(dlg)).toHaveAttribute('aria-valuenow', '0')
  })

  it('the Redeem modal after the Pledge modal completed, which has the same number of rows', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('Pledge')
    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)
    act(() => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }))
    })

    act(() => {
      fireEvent.click(next())
    })
    expect(queryDialog()).toBeNull()
    act(() => {
      fireEvent.click(next())
    })
    const dlg = dialog()
    const rows = rowsIn(dlg)
    expect(rows).toHaveLength(5)
    expect(rows[0].getAttribute('data-row-name')).toContain('Lending::redeem')
    expect(rows.some((r) => r.getAttribute('data-row-name')?.includes('Lending::pledge'))).toBe(false)
    expect(rows.some((r) => r.getAttribute('data-row-name')?.includes('CCB::pledge'))).toBe(false)
    expect(rows.some((r) => r.getAttribute('data-row-name')?.includes('draw_down'))).toBe(false)
    expect(rows[0].getAttribute('data-row-status')).toBe('proving')
    expect(rows.slice(1).every((r) => r.getAttribute('data-row-status') === 'queued')).toBe(true)
    expect(progressbar(dlg)).toHaveAttribute('aria-valuenow', '0')
    expect(dlg.textContent).not.toMatch(/all proofs.*generated.*verified/i)

    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)

    vi.useRealTimers()
  })
})

describe('controls that must never open the modal', () => {
  it('no dialog before any action is triggered', () => {
    render(<App />)
    expect(queryDialog()).toBeNull()
  })

  it('"Next step" while disabled at step 3, at step 7 and at step 10', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeModal(user)
    await user.click(next())
    await closeModal(user)
    expect(nowBar().textContent).toContain('Step 3 / 10')
    expect(next()).toBeDisabled()
    await user.click(next())
    expect(queryDialog()).toBeNull()
    expect(nowBar().textContent).toContain('Step 3 / 10')

    await user.click(phase2())
    await user.click(next())
    await closeModal(user)
    await user.click(next())
    await user.click(next())
    await closeModal(user)
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(next()).toBeDisabled()
    await user.click(next())
    expect(queryDialog()).toBeNull()
    expect(nowBar().textContent).toContain('Step 7 / 10')

    await user.click(phase3())
    await user.click(next())
    await closeModal(user)
    await user.click(next())
    await closeModal(user)
    expect(nowBar().textContent).toContain('Step 10 / 10')
    expect(next()).toBeDisabled()
    await user.click(next())
    expect(queryDialog()).toBeNull()
    expect(nowBar().textContent).toContain('Step 10 / 10')
  })

  it('"Next step" at step 5, which shows step 6 and does no action', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToStep5(user)
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(next()).toBeEnabled()
    await user.click(next())
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(queryDialog()).toBeNull()
  })

  it('the Phase 2 button at step 3', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeModal(user)
    await user.click(next())
    await closeModal(user)
    await user.click(phase2())
    expect(nowBar().textContent).toContain('Step 4 / 10')
    expect(queryDialog()).toBeNull()
  })

  it('the Phase 3 button at step 7', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToStep7(user)
    expect(nowBar().textContent).toContain('Step 7 / 10')
    await user.click(phase3())
    expect(nowBar().textContent).toContain('Step 8 / 10')
    expect(queryDialog()).toBeNull()
  })

  it('the Phase 2 button at step 8', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToStep7(user)
    await user.click(phase3())
    expect(phase2()).toBeEnabled()
    await user.click(phase2())
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(queryDialog()).toBeNull()
  })

  it('"Back" from step 5 and from step 7', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToStep5(user)
    await user.click(back())
    expect(nowBar().textContent).toContain('Step 4 / 10')
    expect(queryDialog()).toBeNull()

    await user.click(next())
    await closeModal(user)
    await user.click(next())
    await user.click(next())
    await closeModal(user)
    expect(nowBar().textContent).toContain('Step 7 / 10')
    await user.click(back())
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(queryDialog()).toBeNull()
    await user.click(back())
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(queryDialog()).toBeNull()
  })

  it('the Phase 1 button at step 4', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeModal(user)
    await user.click(next())
    await closeModal(user)
    await user.click(phase2())
    expect(phase1()).toBeEnabled()
    await user.click(phase1())
    expect(nowBar().textContent).toContain('Step 3 / 10')
    expect(queryDialog()).toBeNull()
  })

  it('"Back", once enabled', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeModal(user)
    expect(nowBar().textContent).toContain('Step 2 / 10')
    expect(back()).toBeEnabled()
    await user.click(back())
    expect(queryDialog()).toBeNull()
  })

  it('"Start again", past step 1', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeModal(user)
    await user.click(startAgain())
    expect(queryDialog()).toBeNull()
  })

  it('the "Show full route" switch and the log-drawer toggle, at step 1', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(routeSwitch())
    expect(queryDialog()).toBeNull()
    await user.click(logToggle())
    expect(queryDialog()).toBeNull()
  })
})

describe('the lane step buttons also open the modal', () => {
  it('the Business lane step button for ApproveMint opens the ApproveMint modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    const wrapper = businessLane().querySelector('[data-arrow-label="dToS"]')!
    const laneButton = within(wrapper as HTMLElement).getByRole('button')
    await user.click(laneButton)
    const dlg = dialog()
    expect(rowsIn(dlg)).toHaveLength(EXPECTED.ApproveMint.total)
    expect(dlg.textContent).toContain(EXPECTED.ApproveMint.call)
  })

  it('the On-chain lane step button for SettleOrigination opens the SettleOrigination modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeModal(user)
    const wrapper = onchainLane().querySelector('[data-arrow-label="f2"]')!
    const laneButton = within(wrapper as HTMLElement).getByRole('button')
    await user.click(laneButton)
    const dlg = dialog()
    expect(rowsIn(dlg)).toHaveLength(EXPECTED.SettleOrigination.total)
    expect(dlg.textContent).toContain(EXPECTED.SettleOrigination.call)
  })

  it('the Business lane step button for Pledge opens the Pledge modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, 'SettleOrigination')
    await closeModal(user)
    await user.click(phase2())
    const wrapper = businessLane().querySelector('[data-arrow-label="fToLp"]')!
    const laneButton = within(wrapper as HTMLElement).getByRole('button')
    await user.click(laneButton)
    const dlg = dialog()
    expect(rowsIn(dlg)).toHaveLength(EXPECTED.Pledge.total)
    expect(dlg.textContent).toContain(EXPECTED.Pledge.call)
    expect(rowsIn(dlg)[0].getAttribute('data-row-name')).toContain('Lending::pledge')
  })

  it('the On-chain lane step button for Pledge opens the Pledge modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToTrigger(user, 'SettleOrigination')
    await closeModal(user)
    await user.click(phase2())
    const wrapper = onchainLane().querySelector('[data-arrow-label="h1"]')!
    const laneButton = within(wrapper as HTMLElement).getByRole('button')
    await user.click(laneButton)
    const dlg = dialog()
    expect(rowsIn(dlg)).toHaveLength(EXPECTED.Pledge.total)
    expect(dlg.textContent).toContain(EXPECTED.Pledge.call)
    expect(rowsIn(dlg)[0].getAttribute('data-row-name')).toContain('Lending::pledge')
  })

  it('the Business lane step button for Redeem opens the Redeem modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToStep5(user)
    await user.click(next())
    const wrapper = businessLane().querySelector('[data-arrow-label="fToLr"]')!
    const laneButton = within(wrapper as HTMLElement).getByRole('button')
    await user.click(laneButton)
    const dlg = dialog()
    expect(rowsIn(dlg)).toHaveLength(EXPECTED.Redeem.total)
    expect(dlg.textContent).toContain(EXPECTED.Redeem.call)
    expect(rowsIn(dlg)[0].getAttribute('data-row-name')).toContain('Lending::redeem')
  })

  it('the On-chain lane step button for Redeem opens the Redeem modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveToStep5(user)
    await user.click(next())
    const wrapper = onchainLane().querySelector('[data-arrow-label="h4"]')!
    const laneButton = within(wrapper as HTMLElement).getByRole('button')
    await user.click(laneButton)
    const dlg = dialog()
    expect(rowsIn(dlg)).toHaveLength(EXPECTED.Redeem.total)
    expect(dlg.textContent).toContain(EXPECTED.Redeem.call)
    expect(rowsIn(dlg)[0].getAttribute('data-row-name')).toContain('Lending::redeem')
  })
})

describe('a second trigger while the modal is open is a no-op', () => {
  it('"Next step" while the step-1 modal is open mid-animation', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('ApproveMint')
    act(() => {
      vi.advanceTimersByTime(400)
    })

    const rowsBefore = rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))
    const nextButton = next()
    expect(nextButton).toBeEnabled()
    expect(nextButton).not.toHaveAttribute('inert')
    expect(getComputedStyle(nextButton).pointerEvents).not.toBe('none')

    act(() => {
      fireEvent.click(nextButton)
    })

    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))).toEqual(rowsBefore)
    expect(rowsIn(dialog())).toHaveLength(3)
    expect(nowBar().textContent).toContain('Step 2 / 10')

    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(rowsIn(dialog())).toHaveLength(3)
    expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)

    vi.useRealTimers()
  })

  it("the On-chain lane's own step-2 button while the step-1 modal is open mid-animation", () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('ApproveMint')
    act(() => {
      vi.advanceTimersByTime(400)
    })

    const rowsBefore = rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))
    const wrapper = onchainLane().querySelector('[data-arrow-label="f2"]')!
    const laneButton = within(wrapper as HTMLElement).getByRole('button')
    expect(laneButton).toBeEnabled()
    expect(getComputedStyle(laneButton).pointerEvents).not.toBe('none')

    act(() => {
      fireEvent.click(laneButton)
    })

    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))).toEqual(rowsBefore)
    expect(rowsIn(dialog())).toHaveLength(3)
    expect(nowBar().textContent).toContain('Step 2 / 10')

    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(rowsIn(dialog())).toHaveLength(3)
    expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)

    vi.useRealTimers()
  })

  it('"Next step" while the step-4 modal is open mid-animation, which must not show step 6', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App />)
    driveToTriggerFE('Pledge')
    act(() => {
      vi.advanceTimersByTime(400)
    })

    const rowsBefore = rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))
    const nextButton = next()
    expect(nextButton).toBeEnabled()
    expect(nextButton).not.toHaveAttribute('inert')
    expect(getComputedStyle(nextButton).pointerEvents).not.toBe('none')
    expect(nowBar().textContent).toContain('Step 5 / 10')

    act(() => {
      fireEvent.click(nextButton)
    })

    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))).toEqual(rowsBefore)
    expect(rowsIn(dialog())).toHaveLength(5)
    expect(nowBar().textContent).toContain('Step 5 / 10')

    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
    }
    expect(rowsIn(dialog())).toHaveLength(5)
    expect(dialog().textContent).toMatch(/all proofs.*generated.*verified/i)
    expect(dialog().textContent).toContain('Lending.pledge')
    expect(nowBar().textContent).toContain('Step 5 / 10')

    vi.useRealTimers()
  })
})

describe('mounted under StrictMode', () => {
  it('no row skipped, no leaked timer, reaches completion within 5 advances', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    const { StrictMode } = await import('react')
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    act(() => {
      fireEvent.click(next())
    })
    const rows0 = rowsIn(dialog())
    expect(rows0[0].getAttribute('data-row-status')).toBe('proving')
    expect(progressbar(dialog())).toHaveAttribute('aria-valuenow', '0')

    let advances = 0
    let done = false
    while (!done && advances < 5) {
      act(() => {
        vi.advanceTimersByTime(400)
      })
      advances += 1
      const statuses = rowsIn(dialog()).map((r) => r.getAttribute('data-row-status'))
      expect(statuses.filter((s) => s === 'proving').length).toBeLessThanOrEqual(1)
      done = statuses.every((s) => s === 'proven')
    }
    expect(done).toBe(true)
    expect(advances).toBeLessThanOrEqual(5)

    const after = document.body.innerHTML
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(document.body.innerHTML).toBe(after)

    vi.useRealTimers()
  })

  it('closing mid-animation under StrictMode leaves no timer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { StrictMode } = await import('react')
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    act(() => {
      fireEvent.click(next())
    })
    act(() => {
      vi.advanceTimersByTime(400)
    })
    act(() => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))
    })
    expect(vi.getTimerCount()).toBe(0)

    vi.useRealTimers()
  })
})

describe('both close controls, independently', () => {
  it('"✕" closes the modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    expect(queryDialog()).not.toBeNull()
    await user.click(within(dialog()).getByRole('button', { name: 'Close' }))
    expect(queryDialog()).toBeNull()
  })

  it('"Continue" closes the modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    expect(queryDialog()).not.toBeNull()
    await user.click(within(dialog()).getByRole('button', { name: 'Continue' }))
    expect(queryDialog()).toBeNull()
  })
})
