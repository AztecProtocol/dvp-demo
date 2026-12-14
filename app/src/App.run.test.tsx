import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'
import { CONSTANTS, formatAmount, initialState, reduce } from './domain'

function nowBar() {
  return screen.getByRole('region', { name: 'Current step' })
}

function next() {
  return screen.getByRole('button', { name: 'Next step' })
}

function back() {
  return screen.getByRole('button', { name: 'Back' })
}

function phase1() {
  return screen.getByRole('button', { name: /^Phase 1/ })
}

function phase2() {
  return screen.getByRole('button', { name: /Phase 2/ })
}

function phase3() {
  return screen.getByRole('button', { name: /Phase 3/ })
}

function routeSwitch() {
  return screen.getByRole('switch', { name: 'Show full route' })
}

function startAgain() {
  return screen.getByRole('button', { name: 'Start again' })
}

function logToggle() {
  return screen.getByRole('button', { name: /on-chain log/ })
}

async function driveTo(user: ReturnType<typeof userEvent.setup>, target: 4 | 5 | 6 | 7 | 8) {
  await user.click(next())
  await closeProveModal(user)
  await user.click(next())
  await closeProveModal(user)
  await user.click(phase2())
  if (target >= 5) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (target >= 6) await user.click(next())
  if (target >= 7) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (target >= 8) await user.click(phase3())
  expect(nowBar().textContent).toContain(`Step ${target} / 10`)
}

describe('the full run, driven through accessible roles and names', () => {
  it('walks step 1 through step 10, then Back x9 to step 1, then Start again', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(nowBar().textContent).toContain('Step 1 / 10')
    expect(nowBar().textContent).toContain('Phase 1 · Origination + transfer')
    expect(nowBar().textContent).not.toContain('Maturity date: not passed')
    expect(back()).toBeDisabled()
    expect(phase1()).toBeDisabled()
    expect(phase2()).toBeDisabled()
    expect(phase3()).toBeDisabled()
    expect(phase1().textContent).toBe('Phase 1 · Origination + transfer · steps 1–3')
    expect(phase2().textContent).toBe('Phase 2 · Collateralisation · steps 4–7')
    expect(phase3().textContent).toBe('Phase 3 · Repayment at maturity · steps 8–10')
    expect(logToggle().textContent).toBe('Show on-chain log (0)')

    await user.click(next())
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 2 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (1)')
    expect(back()).toBeEnabled()

    await user.click(next())
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 3 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (6)')
    expect(nowBar().textContent).not.toContain('Maturity date: not passed')
    expect(next()).toBeDisabled()
    expect(phase2()).toBeEnabled()
    expect(phase2().textContent).toBe('Start Phase 2 · Collateralisation · steps 4–7')
    expect(phase3()).toBeDisabled()
    expect(phase3().textContent).toBe('Phase 3 · Repayment at maturity · steps 8–10')

    await user.click(phase2())
    expect(nowBar().textContent).toContain('Step 4 / 10')
    expect(nowBar().textContent).toContain('Phase 2 · Collateralisation')
    expect(logToggle().textContent).toBe('Show on-chain log (6)')
    expect(next()).toBeEnabled()
    expect(phase1()).toBeEnabled()
    expect(phase1().textContent).toBe('Phase 1 · Origination + transfer · steps 1–3 ✓')
    expect(phase2()).toBeDisabled()
    expect(phase2().textContent).toBe('Phase 2 · Collateralisation · steps 4–7')
    expect(phase3()).toBeDisabled()

    await user.click(next())
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (9)')
    expect(next()).toBeEnabled()
    expect(phase1()).toBeDisabled()
    expect(phase1().textContent).toBe('Phase 1 · Origination + transfer · steps 1–3 ✓')

    await user.click(next())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (9)')
    expect(next()).toBeEnabled()

    await user.click(next())
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(nowBar().textContent).toContain('Phase 2 · Collateralisation')
    expect(logToggle().textContent).toBe('Show on-chain log (12)')
    expect(nowBar().textContent).not.toContain('Maturity date: not passed')
    expect(next()).toBeDisabled()
    expect(phase1()).toBeDisabled()
    expect(phase2()).toBeDisabled()
    expect(phase2().textContent).toBe('Phase 2 · Collateralisation · steps 4–7')
    expect(phase3()).toBeEnabled()
    expect(phase3().textContent).toBe('Start Phase 3 · Repayment at maturity · steps 8–10')

    await user.click(phase3())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(nowBar().textContent).toContain('Step 8 / 10')
    expect(nowBar().textContent).toContain('Phase 3 · Repayment at maturity')
    expect(nowBar().textContent).not.toContain('Maturity date: passed')
    expect(logToggle().textContent).toBe('Show on-chain log (12)')
    expect(next()).toBeEnabled()
    expect(phase1()).toBeDisabled()
    expect(phase1().textContent).toBe('Phase 1 · Origination + transfer · steps 1–3 ✓')
    expect(phase2()).toBeEnabled()
    expect(phase2().textContent).toBe('Phase 2 · Collateralisation · steps 4–7 ✓')
    expect(phase3()).toBeDisabled()
    expect(phase3().textContent).toBe('Phase 3 · Repayment at maturity · steps 8–10')

    await user.click(next())
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 9 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (13)')
    expect(phase2()).toBeDisabled()

    await user.click(next())
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 10 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (16)')
    expect(next()).toBeDisabled()
    expect(phase1()).toBeDisabled()
    expect(phase2()).toBeDisabled()
    expect(phase3()).toBeDisabled()
    expect(phase1().textContent).toBe('Phase 1 · Origination + transfer · steps 1–3 ✓')
    expect(phase2().textContent).toBe('Phase 2 · Collateralisation · steps 4–7 ✓')
    expect(phase3().textContent).toBe('Phase 3 · Repayment at maturity · steps 8–10 ✓')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 9 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (13)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 8 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (12)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(nowBar().textContent).not.toContain('Maturity date: not passed')
    expect(logToggle().textContent).toBe('Show on-chain log (12)')
    expect(phase3().textContent).toBe('Start Phase 3 · Repayment at maturity · steps 8–10')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (9)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (9)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 4 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (6)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 3 / 10')
    expect(nowBar().textContent).not.toContain('Maturity date: not passed')
    expect(logToggle().textContent).toBe('Show on-chain log (6)')
    expect(phase2().textContent).toBe('Start Phase 2 · Collateralisation · steps 4–7')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 2 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (1)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 1 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (0)')
    expect(back()).toBeDisabled()

    await user.click(startAgain())
    expect(nowBar().textContent).toContain('Step 1 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (0)')
    expect(back()).toBeDisabled()
  })

  it('also drives the Phase 1 button by its accessible name, at its step-4 point', async () => {
    const user = userEvent.setup()
    render(<App />)

    await driveTo(user, 4)

    expect(nowBar().textContent).toContain('Step 4 / 10')
    expect(phase1()).toBeEnabled()

    await user.click(phase1())
    expect(nowBar().textContent).toContain('Step 3 / 10')
  })

  it('also drives the Phase 2 button by its accessible name, at its step-8 point', async () => {
    const user = userEvent.setup()
    render(<App />)

    await driveTo(user, 8)

    expect(nowBar().textContent).toContain('Step 8 / 10')
    expect(phase2()).toBeEnabled()

    await user.click(phase2())
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (12)')
    expect(next()).toBeDisabled()

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 8 / 10')
  })

  it('moves from step 5 to step 6 on "Next step" with no proving modal and no new log entry, and remembers one Back snapshot', async () => {
    const user = userEvent.setup()
    render(<App />)

    await driveTo(user, 5)
    expect(within(nowBar()).getByText('Advance received')).toBeTruthy()
    expect(logToggle().textContent).toBe('Show on-chain log (9)')

    await user.click(next())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(nowBar().textContent).toContain('Phase 2 · Collateralisation')
    expect(logToggle().textContent).toBe('Show on-chain log (9)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (9)')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 4 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (6)')
  })

  it('goes back to step 1 on Start again from inside Phase 2, with the three phase buttons as at load', async () => {
    const user = userEvent.setup()
    render(<App />)

    await driveTo(user, 6)
    await user.click(startAgain())

    expect(nowBar().textContent).toContain('Step 1 / 10')
    expect(logToggle().textContent).toBe('Show on-chain log (0)')
    expect(back()).toBeDisabled()
    expect(next()).toBeEnabled()
    expect(phase1()).toBeDisabled()
    expect(phase2()).toBeDisabled()
    expect(phase3()).toBeDisabled()
    expect(phase1().textContent).toBe('Phase 1 · Origination + transfer · steps 1–3')
    expect(phase2().textContent).toBe('Phase 2 · Collateralisation · steps 4–7')
    expect(phase3().textContent).toBe('Phase 3 · Repayment at maturity · steps 8–10')
  })

  it('leaves the log-drawer setting and the route setting untouched by Back and Start again', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(logToggle())
    await user.click(routeSwitch())
    expect(logToggle().textContent).toBe('Hide on-chain log (0)')
    expect(routeSwitch()).toHaveAttribute('aria-checked', 'false')

    await user.click(next())
    await closeProveModal(user)
    expect(logToggle().textContent).toBe('Hide on-chain log (1)')
    expect(routeSwitch()).toHaveAttribute('aria-checked', 'false')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 1 / 10')
    expect(logToggle().textContent).toBe('Hide on-chain log (0)')
    expect(routeSwitch()).toHaveAttribute('aria-checked', 'false')

    await user.click(next())
    await closeProveModal(user)
    await user.click(startAgain())
    expect(nowBar().textContent).toContain('Step 1 / 10')
    expect(logToggle().textContent).toBe('Hide on-chain log (0)')
    expect(routeSwitch()).toHaveAttribute('aria-checked', 'false')
  })

  it('toggles the log-toggle button name between Show and Hide, with the count unaffected by the press', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(logToggle().textContent).toBe('Show on-chain log (0)')
    await user.click(logToggle())
    expect(logToggle().textContent).toBe('Hide on-chain log (0)')
    await user.click(logToggle())
    expect(logToggle().textContent).toBe('Show on-chain log (0)')
  })

  it('reports the route switch as pressed on load and toggles aria-checked on each press', async () => {
    const user = userEvent.setup()
    render(<App />)
    const sw = routeSwitch()
    expect(sw).toHaveAttribute('aria-checked', 'true')
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'true')
  })
})

describe('the Business and On-chain block amounts, computed from the domain state at each step', () => {
  it('matches P, L, A, R, F and P - L as reduce and formatAmount actually produce them', async () => {
    const user = userEvent.setup()
    render(<App />)

    const s0 = initialState()
    const s1 = reduce(s0, { type: 'ApproveMint' })
    const s2 = reduce(s1, { type: 'SettleOrigination' })
    const s2p = reduce(s2, { type: 'Pledge' })
    const s2r = reduce(s2p, { type: 'Redeem' })
    const s3 = reduce(s2r, { type: 'MakeRepayment' })
    const s3m = reduce(s3, { type: 'Mature' })
    const s4 = reduce(s3m, { type: 'SettleMaturity' })

    const L = s2.bal.Debtor - s1.bal.Debtor
    const PminusL = s2.bal.SCD - s1.bal.SCD
    const P = s1.allowance - s2.allowance
    const A = s2p.bal.FIDC - s2.bal.FIDC
    const R = s2p.bal.FIDC - s2r.bal.FIDC
    const F = s2r.bal.Debtor - s3.bal.Debtor
    expect(s2.credit - s2p.credit).toBe(A)
    expect(s2r.bal.Lender - s2p.bal.Lender).toBe(R)
    expect(s4.bal.FIDC - s3.bal.FIDC).toBe(F)
    expect(P).toBe(CONSTANTS.P)
    expect(L).toBe(CONSTANTS.L)
    expect(A).toBe(CONSTANTS.A)
    expect(R).toBe(CONSTANTS.R)
    expect(F).toBe(CONSTANTS.F)

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    const businessFlow = within(screen.getByRole('region', { name: 'Business Flow' }))
    expect(businessFlow.getByText(`Purchase price · R$ ${formatAmount(P)}`)).toBeTruthy()
    expect(businessFlow.getByText(`Loan disbursed · R$ ${formatAmount(L)}`)).toBeTruthy()
    expect(within(nowBar()).getByText('Loan funded')).toBeTruthy()
    expect(
      within(nowBar()).getByText(`FIDC holds the CCB · SCD keeps R$ ${formatAmount(PminusL)}`),
    ).toBeTruthy()

    await user.click(phase2())
    expect(within(nowBar()).getByText('Pledge the CCB as collateral')).toBeTruthy()

    await user.click(next())
    await closeProveModal(user)
    expect(businessFlow.getByText('CCB pledged')).toBeTruthy()
    expect(businessFlow.getByText(`Advance · R$ ${formatAmount(A)}`)).toBeTruthy()
    expect(within(nowBar()).getByText('Advance received')).toBeTruthy()
    expect(
      within(nowBar()).getByText(`CCB locked for the Lender · FIDC received R$ ${formatAmount(A)} · fixed fee R$ ${formatAmount(R - A)}`),
    ).toBeTruthy()

    await user.click(next())
    expect(within(nowBar()).getByText(`Redeem the CCB for R$ ${formatAmount(R)}`)).toBeTruthy()
    expect(
      within(nowBar()).getByText(`Advance R$ ${formatAmount(A)} + fixed fee R$ ${formatAmount(R - A)}`),
    ).toBeTruthy()

    await user.click(next())
    await closeProveModal(user)
    expect(businessFlow.getByText(`Advance and fee · R$ ${formatAmount(R)}`)).toBeTruthy()
    expect(businessFlow.getByText('CCB returned')).toBeTruthy()
    expect(within(nowBar()).getByText('CCB redeemed')).toBeTruthy()
    expect(
      within(nowBar()).getByText(`FIDC holds the CCB again · Lender earned the fee of R$ ${formatAmount(R - A)}`),
    ).toBeTruthy()

    await user.click(phase3())
    expect(within(nowBar()).getByText(`Repay R$ ${formatAmount(F)} at maturity`)).toBeTruthy()

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    expect(businessFlow.getByText('CCB burnt')).toBeTruthy()
    expect(businessFlow.getByText(`Paid to FIDC · R$ ${formatAmount(F)}`)).toBeTruthy()
    expect(within(nowBar()).getByText('Loan closed')).toBeTruthy()
    expect(within(nowBar()).getByText('The debtor never learns who held the CCB.')).toBeTruthy()
  })
})
