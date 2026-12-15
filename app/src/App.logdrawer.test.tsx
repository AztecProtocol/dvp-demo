import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'
import { CONSTANTS, formatAmount } from './domain'
import type { Viewer } from './domain'

function logToggle() {
  return screen.getByRole('button', { name: /on-chain log/ })
}

function logCount(): number {
  const match = /\((\d+)\)$/.exec(logToggle().textContent ?? '')
  if (!match) throw new Error(`log-toggle button has no (n) count: ${logToggle().textContent}`)
  return Number(match[1])
}

function next() {
  return screen.getByRole('button', { name: 'Next step' })
}

function back() {
  return screen.getByRole('button', { name: 'Back' })
}

function phase2() {
  return screen.getByRole('button', { name: /Phase 2/ })
}

function phase3() {
  return screen.getByRole('button', { name: /Phase 3/ })
}

function startAgain() {
  return screen.getByRole('button', { name: 'Start again' })
}

function drawer(): HTMLElement {
  const heading = screen.getByRole('heading', { name: 'On-chain execution log' })
  const aside = heading.closest('aside')
  if (!aside) throw new Error('drawer heading is not inside an <aside>')
  return aside
}

function queryDrawer(): HTMLElement | null {
  const heading = screen.queryByRole('heading', { name: 'On-chain execution log' })
  return heading ? heading.closest('aside') : null
}

function topItems(aside: HTMLElement): HTMLLIElement[] {
  const ol = aside.querySelector('ol[aria-live="polite"]')
  if (!ol) return []
  return Array.from(ol.children).filter(
    (el) => el.tagName === 'LI' && el.querySelector(':scope > button'),
  ) as HTMLLIElement[]
}

function nestedItems(topLi: HTMLLIElement): HTMLLIElement[] {
  const ol = topLi.querySelector(':scope > div > ol')
  if (!ol) return []
  return Array.from(ol.children).filter((el) => el.tagName === 'LI') as HTMLLIElement[]
}

function headerButton(li: HTMLLIElement): HTMLButtonElement {
  const btn = li.querySelector(':scope > button')
  if (!btn) throw new Error('entry has no header button')
  return btn as HTMLButtonElement
}

async function openDrawer(user: ReturnType<typeof userEvent.setup>) {
  if (!queryDrawer()) {
    await user.click(logToggle())
  }
}

async function runToStep3(user: ReturnType<typeof userEvent.setup>) {
  await user.click(next())
  await closeProveModal(user)
  await user.click(next())
  await closeProveModal(user)
}

async function runToStep5(user: ReturnType<typeof userEvent.setup>) {
  await runToStep3(user)
  await user.click(phase2())
  await user.click(next())
  await closeProveModal(user)
}

async function runToStep7(user: ReturnType<typeof userEvent.setup>) {
  await runToStep5(user)
  await user.click(next())
  await user.click(next())
  await closeProveModal(user)
}

async function fullRun(user: ReturnType<typeof userEvent.setup>) {
  await runToStep7(user)
  await user.click(phase3())
  await user.click(next())
  await closeProveModal(user)
  await user.click(next())
  await closeProveModal(user)
}

function topByCall(tops: HTMLLIElement[], needle: string): HTMLLIElement {
  const top = tops.find((li) => headerButton(li).textContent?.includes(needle))
  if (!top) throw new Error(`no top-level entry names ${needle}`)
  return top
}

describe('opening and closing the drawer', () => {
  it('is absent on load, opens on the header button, and is removed again on a second press', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(queryDrawer()).toBeNull()

    await user.click(logToggle())
    const aside = drawer()
    expect(screen.getByRole('heading', { name: 'On-chain execution log' })).toBeInTheDocument()
    const subtitle = within(aside).getByText(/newest first/)
    expect(subtitle.textContent).not.toBe('')

    await user.click(logToggle())
    expect(queryDrawer()).toBeNull()
  })

  it('closes on its own close button, which has a non-empty accessible name', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(logToggle())
    const aside = drawer()
    const closeBtn = within(aside).getByRole('button', { name: 'Close log' })
    expect(closeBtn.tagName).toBe('BUTTON')
    expect(closeBtn.getAttribute('aria-label') || closeBtn.textContent).toBeTruthy()
    await user.click(closeBtn)
    expect(queryDrawer()).toBeNull()
  })

  it('is pinned to the right edge, full height, 460px wide, with the prototype border and shadow', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(logToggle())
    const aside = drawer()
    const style = getComputedStyle(aside)
    expect(style.position).toBe('fixed')
    expect(style.top).toBe('0px')
    expect(style.right).toBe('0px')
    expect(style.bottom).toBe('0px')
    expect(style.width).toBe('460px')
    expect(style.borderLeftWidth).toBe('1px')
    expect(style.borderLeftStyle).toBe('solid')
    expect(style.borderLeftColor).toBe('rgb(201, 201, 194)')
    expect(style.boxShadow).toContain('rgba(0, 0, 0, 0.12)')
    expect(style.boxShadow).toContain('-12px')
    expect(style.boxShadow).toContain('32px')
  })

  it('shows one empty-state line instead of any entry, and a (0) count, with no step action yet applied', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(logCount()).toBe(0)
    await user.click(logToggle())
    const aside = drawer()
    expect(topItems(aside)).toHaveLength(0)
    const list = aside.querySelector('ol[aria-live="polite"]')!
    expect(list.children).toHaveLength(1)
    expect(list.textContent).toMatch(/no on-chain activity/i)
  })

  it('also reads (0) and shows the empty-state line after "Start again"', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(logToggle())
    await user.click(next())
    await closeProveModal(user)
    await user.click(startAgain())
    expect(logCount()).toBe(0)
    const aside = drawer()
    expect(topItems(aside)).toHaveLength(0)
  })
})

describe('order, nesting and the header count across a full run', () => {
  it('walks step 1 through step 10 asserting the top-level order, the nested order/labels, and the count at each point', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)

    expect(logCount()).toBe(0)
    expect(topItems(drawer())).toHaveLength(0)

    await user.click(next())
    await closeProveModal(user)
    expect(logCount()).toBe(1)
    let tops = topItems(drawer())
    expect(tops).toHaveLength(1)
    expect(headerButton(tops[0]).textContent).toContain('CCB.approve_mint')

    await user.click(next())
    await closeProveModal(user)
    expect(logCount()).toBe(6)
    tops = topItems(drawer())
    expect(tops).toHaveLength(2)
    expect(headerButton(tops[0]).textContent).toContain('Settlement.settle_forward')
    expect(headerButton(tops[1]).textContent).toContain('CCB.approve_mint')
    const originationNested = nestedItems(tops[0])
    expect(originationNested).toHaveLength(4)
    const originationCallNames = originationNested.map((li) => headerButton(li).textContent)
    expect(originationCallNames[0]).toContain('Stablecoin.transfer_private_to_private')
    expect(originationCallNames[0]).toContain('SCD → Debtor')
    expect(originationCallNames[1]).toContain('CCB.mint_approved')
    expect(originationCallNames[2]).toContain('Stablecoin.draw_down')
    expect(originationCallNames[3]).toContain('CCB.transfer_private_to_private')
    expect(originationCallNames[3]).toContain('SCD → FIDC')
    const letters = originationNested.map((li) => li.querySelector('button > span')?.textContent)
    expect(letters).toEqual(['a', 'b', 'c', 'd'])
    expect(tops[0].textContent).toContain('Nested calls · one atomic transaction')

    await user.click(phase2())
    expect(logCount()).toBe(6)
    expect(topItems(drawer())).toHaveLength(2)

    await user.click(next())
    await closeProveModal(user)
    expect(logCount()).toBe(9)
    tops = topItems(drawer())
    expect(tops).toHaveLength(3)
    expect(headerButton(tops[0]).textContent).toContain('Lending.pledge')
    expect(headerButton(tops[1]).textContent).toContain('Settlement.settle_forward')
    expect(headerButton(tops[2]).textContent).toContain('CCB.approve_mint')
    const pledgeNested = nestedItems(tops[0])
    expect(pledgeNested).toHaveLength(2)
    const pledgeCallNames = pledgeNested.map((li) => headerButton(li).textContent)
    expect(pledgeCallNames[0]).toContain('CCB.hold')
    expect(pledgeCallNames[0]).toContain('CCB on hold')
    expect(pledgeCallNames[1]).toContain('Stablecoin.draw_down')
    expect(pledgeCallNames[1]).toContain('Lender commitment → FIDC')
    const pledgeLetters = pledgeNested.map((li) => li.querySelector('button > span')?.textContent)
    expect(pledgeLetters).toEqual(['a', 'b'])
    expect(tops[0].textContent).toContain('Nested calls · one atomic transaction')

    const topsAtStep5 = tops.map((li) => headerButton(li).textContent)
    await user.click(next())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(logCount()).toBe(9)
    tops = topItems(drawer())
    expect(tops).toHaveLength(3)
    expect(tops.map((li) => headerButton(li).textContent)).toEqual(topsAtStep5)

    await user.click(next())
    await closeProveModal(user)
    expect(logCount()).toBe(12)
    tops = topItems(drawer())
    expect(tops).toHaveLength(4)
    expect(headerButton(tops[0]).textContent).toContain('Lending.redeem')
    expect(headerButton(tops[1]).textContent).toContain('Lending.pledge')
    expect(headerButton(tops[2]).textContent).toContain('Settlement.settle_forward')
    expect(headerButton(tops[3]).textContent).toContain('CCB.approve_mint')
    const redeemNested = nestedItems(tops[0])
    expect(redeemNested).toHaveLength(2)
    const redeemCallNames = redeemNested.map((li) => headerButton(li).textContent)
    expect(redeemCallNames[0]).toContain('Stablecoin.transfer_private_to_private')
    expect(redeemCallNames[0]).toContain('FIDC → Lender')
    expect(redeemCallNames[1]).toContain('CCB.redeem')
    expect(redeemCallNames[1]).toContain('CCB → FIDC')
    const redeemLetters = redeemNested.map((li) => li.querySelector('button > span')?.textContent)
    expect(redeemLetters).toEqual(['a', 'b'])
    expect(tops[0].textContent).toContain('Nested calls · one atomic transaction')
    expect(nestedItems(tops[1])).toHaveLength(2)

    await user.click(phase3())
    expect(logCount()).toBe(12)
    expect(topItems(drawer())).toHaveLength(4)

    await user.click(next())
    await closeProveModal(user)
    expect(logCount()).toBe(13)
    tops = topItems(drawer())
    expect(tops).toHaveLength(5)
    expect(headerButton(tops[0]).textContent).toContain('Stablecoin.make_repayment')
    expect(headerButton(tops[1]).textContent).toContain('Lending.redeem')
    expect(headerButton(tops[2]).textContent).toContain('Lending.pledge')
    expect(headerButton(tops[3]).textContent).toContain('Settlement.settle_forward')
    expect(headerButton(tops[4]).textContent).toContain('CCB.approve_mint')

    await user.click(next())
    await closeProveModal(user)
    expect(logCount()).toBe(16)
    tops = topItems(drawer())
    expect(tops).toHaveLength(6)
    expect(headerButton(tops[0]).textContent).toContain('Settlement.settle_maturity')
    expect(headerButton(tops[1]).textContent).toContain('Stablecoin.make_repayment')
    expect(headerButton(tops[2]).textContent).toContain('Lending.redeem')
    expect(headerButton(tops[3]).textContent).toContain('Lending.pledge')
    expect(headerButton(tops[4]).textContent).toContain('Settlement.settle_forward')
    expect(headerButton(tops[5]).textContent).toContain('CCB.approve_mint')
    const maturityNested = nestedItems(tops[0])
    expect(maturityNested).toHaveLength(2)
    expect(headerButton(maturityNested[0]).textContent).toContain('CCB.burn_private')
    expect(headerButton(maturityNested[1]).textContent).toContain('Stablecoin.release_repayment')
    const maturityLetters = maturityNested.map((li) => li.querySelector('button > span')?.textContent)
    expect(maturityLetters).toEqual(['a', 'b'])
    expect(tops[0].textContent).toContain('Nested calls · one atomic transaction')

    await user.click(headerButton(tops[0]))
    expect(logCount()).toBe(16)
    await user.click(logToggle())
    expect(logCount()).toBe(16)
    await user.click(logToggle())
    expect(logCount()).toBe(16)
  })
})

describe('entry content: chevron, status, call name, summary, sections', () => {
  it('shows each top-level entry\'s chip, tag/txLabel substrings, corrected call name and exact summary', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    const byCall = (needle: string) => tops.find((li) => headerButton(li).textContent?.includes(needle))!

    const approve = byCall('CCB.approve_mint')
    expect(headerButton(approve).textContent).toMatch(/Committed · block #/)
    expect(headerButton(approve).textContent).toContain('step 1')
    expect(headerButton(approve).textContent).toContain('own transaction')
    expect(headerButton(approve).textContent).toContain('Debtor signed the loan formalization with SCD.')
    expect(headerButton(approve).getAttribute('aria-expanded')).toBe('false')

    const origination = byCall('Settlement.settle_forward')
    expect(headerButton(origination).textContent).toMatch(/Committed · block #/)
    expect(headerButton(origination).textContent).toContain('step 2')
    expect(headerButton(origination).textContent).toContain('settle_forward() transaction')
    expect(headerButton(origination).textContent).toContain('SCD executed the trade.')

    const pledge = byCall('Lending.pledge')
    expect(headerButton(pledge).textContent).toMatch(/Committed · block #/)
    expect(headerButton(pledge).textContent).toContain('step 4')
    expect(headerButton(pledge).textContent).toContain('pledge() transaction')
    expect(headerButton(pledge).textContent).toContain('FIDC pledged the CCB as collateral.')
    expect(headerButton(pledge).getAttribute('aria-expanded')).toBe('false')

    const redeem = byCall('Lending.redeem')
    expect(headerButton(redeem).textContent).toMatch(/Committed · block #/)
    expect(headerButton(redeem).textContent).toContain('step 6')
    expect(headerButton(redeem).textContent).toContain('redeem() transaction')
    expect(headerButton(redeem).textContent).toContain('FIDC redeemed the CCB.')
    expect(headerButton(redeem).getAttribute('aria-expanded')).toBe('false')

    const repay = byCall('Stablecoin.make_repayment')
    expect(headerButton(repay).textContent).toMatch(/Committed · block #/)
    expect(headerButton(repay).textContent).toContain('step 8')
    expect(headerButton(repay).textContent).toContain('own transaction')
    expect(headerButton(repay).textContent).toContain(
      'Debtor repaid R$ ' +
        formatAmount(CONSTANTS.F) +
        ' to its lender of record. The registry holds it for the CCB holder.',
    )

    const maturity = byCall('Settlement.settle_maturity')
    expect(headerButton(maturity).textContent).toMatch(/Committed · block #/)
    expect(headerButton(maturity).textContent).toContain('step 9')

    const tags = tops.map((li) => /step \d+/.exec(headerButton(li).textContent ?? '')?.[0])
    expect(tags).toEqual(['step 9', 'step 8', 'step 6', 'step 4', 'step 2', 'step 1'])
    expect(headerButton(maturity).textContent).toContain('settle_maturity() transaction')
    expect(headerButton(maturity).textContent).toContain('FIDC, as CCB holder, settled at maturity.')
  })

  it('matches the exact nested business summaries and the draw_down/money-transfer/CCB-transfer suffixes', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    const origination = tops.find((li) => headerButton(li).textContent?.includes('Settlement.settle_forward'))!
    const [moneyTransfer, mintApproved, drawDown, ccbTransfer] = nestedItems(origination)

    expect(headerButton(mintApproved).textContent).toContain('CCB.mint_approved')
    expect(headerButton(mintApproved).textContent).toContain('CCB minted to SCD.')

    expect(headerButton(drawDown).textContent).toContain('Stablecoin.draw_down')
    expect(headerButton(drawDown).textContent).toContain(
      'FIDC paid the purchase price R$ ' + formatAmount(CONSTANTS.P) + ' to the SCD.',
    )
    expect(headerButton(drawDown).textContent).toContain('R$ ' + formatAmount(CONSTANTS.P) + ' · FIDC allowance → SCD')

    expect(headerButton(moneyTransfer).textContent).toContain('Stablecoin.transfer_private_to_private')
    expect(headerButton(moneyTransfer).textContent).toContain(
      'SCD disbursed R$ ' + formatAmount(CONSTANTS.L) + ' to the debtor.',
    )
    expect(headerButton(moneyTransfer).textContent).toContain('R$ ' + formatAmount(CONSTANTS.L) + ' · SCD → Debtor')

    expect(headerButton(ccbTransfer).textContent).toContain('CCB.transfer_private_to_private')
    expect(headerButton(ccbTransfer).textContent).toContain('CCB assigned to FIDC. Phase 1 complete.')
    expect(headerButton(ccbTransfer).textContent).toContain('SCD → FIDC')
    expect(headerButton(mintApproved).textContent).not.toMatch(/FIDC allowance → SCD|SCD → Debtor|SCD → FIDC/)

    const pledge = topByCall(tops, 'Lending.pledge')
    const [ccbHold, advance] = nestedItems(pledge)
    expect(headerButton(ccbHold).textContent).toContain('CCB.hold')
    expect(headerButton(ccbHold).textContent).toContain('CCB put on hold, with the Lending contract as custodian.')
    expect(headerButton(ccbHold).textContent).toContain('· CCB on hold')
    expect(headerButton(ccbHold).textContent).not.toMatch(/Lender commitment → FIDC|FIDC → Lender|CCB → FIDC/)

    expect(headerButton(advance).textContent).toContain('Stablecoin.draw_down')
    expect(headerButton(advance).textContent).toContain(
      'Lender paid the advance R$ ' + formatAmount(CONSTANTS.A) + ' to the FIDC.',
    )
    expect(headerButton(advance).textContent).toContain('R$ ' + formatAmount(CONSTANTS.A) + ' · Lender commitment → FIDC')

    const redeem = topByCall(tops, 'Lending.redeem')
    const [repayAdvance, ccbRedeem] = nestedItems(redeem)
    expect(headerButton(repayAdvance).textContent).toContain('Stablecoin.transfer_private_to_private')
    expect(headerButton(repayAdvance).textContent).toContain(
      'FIDC paid the advance and the fee, R$ ' + formatAmount(CONSTANTS.R) + ', to the Lender.',
    )
    expect(headerButton(repayAdvance).textContent).toContain('R$ ' + formatAmount(CONSTANTS.R) + ' · FIDC → Lender')

    expect(headerButton(ccbRedeem).textContent).toContain('CCB.redeem')
    expect(headerButton(ccbRedeem).textContent).toContain('CCB returned to FIDC. Phase 2 complete.')
    expect(headerButton(ccbRedeem).textContent).toContain('· CCB → FIDC')

    const maturity = tops.find((li) => headerButton(li).textContent?.includes('Settlement.settle_maturity'))!
    const [burnPrivate, releaseRepayment] = nestedItems(maturity)
    expect(headerButton(burnPrivate).textContent).toContain('CCB.burn_private')
    expect(headerButton(burnPrivate).textContent).toContain('CCB burnt: it cannot be claimed again.')
    expect(headerButton(releaseRepayment).textContent).toContain('Stablecoin.release_repayment')
    expect(headerButton(releaseRepayment).textContent).toContain(
      'R$ ' + formatAmount(CONSTANTS.F) + ' paid to FIDC. Loan closed.',
    )
  })

  it('carries no "planned" mark anywhere in the log, and the same token id as the state box', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const aside = drawer()
    expect(within(aside).queryAllByText('planned')).toHaveLength(0)
    expect(aside.textContent).toContain('Stablecoin.draw_down')
    const stateToken = document.querySelector('[data-ccb-value="tokenId"]')!.textContent!
    for (const header of Array.from(aside.querySelectorAll('button[aria-expanded="false"]'))) await user.click(header)
    expect(aside.textContent).toContain('token_id := H(loan_terms) = ' + stateToken)
    expect(aside.textContent).toContain('Recompute token_id = ' + stateToken)
    expect(aside.textContent).toContain('FIDC owns the whole of token ' + stateToken)
    expect(aside.textContent).toContain('Hold Note · token ' + stateToken + ' · under the hold lock')
    const sectionItems = Array.from(aside.querySelectorAll('ul > li')).map((li) => li.textContent)
    expect(sectionItems).toContain('Hold Note · token ' + stateToken)
  })

  it('reveals caller and tx hash only once a top-level entry is opened, never while collapsed', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    const origination = tops.find((li) => headerButton(li).textContent?.includes('Settlement.settle_forward'))!
    const btn = headerButton(origination)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(origination.textContent).not.toMatch(/SCD \(private call\)/)
    expect(origination.querySelector('dt')).toBeNull()

    await user.click(btn)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    expect(origination.textContent).toContain('SCD (private call)')
    const dts = Array.from(origination.querySelectorAll(':scope > div > dl > dt')).map((d) => d.textContent)
    expect(dts).toEqual(['Caller', 'Tx hash'])
    const sectionTitles = Array.from(origination.querySelectorAll(':scope > div > div > span')).map(
      (s) => s.textContent,
    )
    expect(sectionTitles).toEqual(['Checks'])
    expect(origination.textContent).toContain(
      'Opens one transaction. Nested calls: money transfer → mint_approved → draw_down → CCB transfer.',
    )
  })

  it.each([
    {
      call: 'Lending.pledge',
      caller: 'FIDC as CCB holder (private call)',
      note: 'Opens one transaction. Nested calls: CCB hold → draw_down. The Loan Note is the record of the loan. The Lending Authority receives it, and no authority receives this call.',
      sections: ['Checks', 'Notes created', 'Encrypted logs'],
    },
    {
      call: 'Lending.redeem',
      caller: 'FIDC as pledger (private call)',
      note: 'Opens one transaction. Nested calls: money transfer → CCB redeem. The amount is the same on each day.',
      sections: ['Checks', 'Notes consumed', 'Nullifiers emitted'],
    },
  ])('reveals caller and tx hash of $call only once it is opened, never while collapsed', async ({ call, caller, note, sections }) => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const entry = topByCall(topItems(drawer()), call)
    const btn = headerButton(entry)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(entry.textContent).not.toContain(caller)
    expect(entry.textContent).not.toContain(note)
    expect(entry.querySelector('dt')).toBeNull()

    await user.click(btn)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    expect(entry.textContent).toContain(caller)
    const dts = Array.from(entry.querySelectorAll(':scope > div > dl > dt')).map((d) => d.textContent)
    expect(dts).toEqual(['Caller', 'Tx hash'])
    expect(entry.querySelector(':scope > div > dl > dd:nth-of-type(1)')?.textContent).toBe(caller)
    expect(entry.querySelector(':scope > div > dl > dd:nth-of-type(2)')?.textContent).toMatch(/^0x/)
    const sectionTitles = Array.from(entry.querySelectorAll(':scope > div > div > span')).map((s) => s.textContent)
    expect(sectionTitles).toEqual(sections)
    expect(entry.querySelector(':scope > div > p')?.textContent).toBe(note)
    for (const kid of nestedItems(entry)) {
      expect(headerButton(kid).getAttribute('aria-expanded')).toBe('false')
      expect(kid.querySelector('dl')).toBeNull()
    }
  })

  it('reveals caller and tx hash once a nested entry is opened, and shows its own sections only', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    const origination = tops.find((li) => headerButton(li).textContent?.includes('Settlement.settle_forward'))!
    const [, , drawDown] = nestedItems(origination)
    const btn = headerButton(drawDown)
    expect(btn.getAttribute('aria-expanded')).toBe('false')

    await user.click(btn)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    expect(drawDown.textContent).toContain('Settlement contract (nested in settle_forward)')
    const dts = Array.from(drawDown.querySelectorAll(':scope > div > dl > dt')).map((d) => d.textContent)
    expect(dts).toEqual(['Caller', 'Tx hash'])
    expect(drawDown.querySelector(':scope > div > dl > dd:nth-of-type(2)')?.textContent).toMatch(/^0x/)
    const sectionTitles = Array.from(drawDown.querySelectorAll(':scope > div > div > span')).map((s) => s.textContent)
    expect(sectionTitles).toEqual(['Checks', 'Notes consumed', 'Notes created', 'Nullifiers emitted', 'Encrypted logs'])
  })

  it.each([
    { parent: 'Lending.pledge', index: 0, call: 'CCB.hold', caller: 'Lending contract for FIDC (nested in pledge)' },
    { parent: 'Lending.pledge', index: 1, call: 'Stablecoin.draw_down', caller: 'Lending contract (nested in pledge)' },
    {
      parent: 'Lending.redeem',
      index: 0,
      call: 'Stablecoin.transfer_private_to_private',
      caller: 'Lending contract for FIDC (nested in redeem)',
    },
    { parent: 'Lending.redeem', index: 1, call: 'CCB.redeem', caller: 'Lending contract (nested in redeem)' },
  ])(
    'reveals caller and tx hash once the nested $call of $parent is opened, and shows its five sections',
    async ({ parent, index, call, caller }) => {
      const user = userEvent.setup()
      render(<App />)
      await openDrawer(user)
      await fullRun(user)
      const top = topByCall(topItems(drawer()), parent)
      const nested = nestedItems(top)[index]
      const btn = headerButton(nested)
      expect(btn.textContent).toContain(call)
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      expect(nested.querySelector('dl')).toBeNull()

      await user.click(btn)
      expect(btn.getAttribute('aria-expanded')).toBe('true')
      expect(headerButton(top).getAttribute('aria-expanded')).toBe('false')
      const dts = Array.from(nested.querySelectorAll(':scope > div > dl > dt')).map((d) => d.textContent)
      expect(dts).toEqual(['Caller', 'Tx hash'])
      expect(nested.querySelector(':scope > div > dl > dd:nth-of-type(1)')?.textContent).toBe(caller)
      expect(nested.querySelector(':scope > div > dl > dd:nth-of-type(2)')?.textContent).toMatch(/^0x/)
      const sectionTitles = Array.from(nested.querySelectorAll(':scope > div > div > span')).map((s) => s.textContent)
      expect(sectionTitles).toEqual(['Checks', 'Notes consumed', 'Notes created', 'Nullifiers emitted', 'Encrypted logs'])
    },
  )

  it('the two nested calls of one Phase 2 transaction show the tx hash of their parent', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const hashes: string[] = []
    for (const call of ['Lending.pledge', 'Lending.redeem']) {
      const top = topByCall(topItems(drawer()), call)
      await user.click(headerButton(top))
      const parentHash = top.querySelector(':scope > div > dl > dd:nth-of-type(2)')?.textContent
      expect(parentHash).toMatch(/^0x/)
      for (const kid of nestedItems(top)) {
        await user.click(headerButton(kid))
        expect(kid.querySelector(':scope > div > dl > dd:nth-of-type(2)')?.textContent).toBe(parentHash)
      }
      hashes.push(parentHash!)
    }
    expect(hashes[0]).not.toBe(hashes[1])
  })

  it('renders the note of a Phase 2 nested entry that has one, and no note placeholder for the one that has none', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    const [ccbHold, advance] = nestedItems(topByCall(tops, 'Lending.pledge'))
    const [repayAdvance, ccbRedeem] = nestedItems(topByCall(tops, 'Lending.redeem'))
    for (const nested of [ccbHold, advance, repayAdvance, ccbRedeem]) await user.click(headerButton(nested))
    expect(ccbHold.querySelector(':scope > div > p')?.textContent).toBe(
      'Nobody holds the CCB while it is on hold. Only the Lending contract can redeem it. The Hold Note does not name the Lender or the terms.',
    )
    expect(advance.querySelector(':scope > div > p')?.textContent).toBe(
      'Last nested call: pledge() commits, and the CCB is put on hold and the advance is paid together.',
    )
    expect(repayAdvance.querySelector(':scope > div > p')).toBeNull()
    expect(ccbRedeem.querySelector(':scope > div > p')?.textContent).toBe(
      'redeem() commits: the Lender is paid and the CCB returns together.',
    )
  })

  it('omits a detail section with zero items and renders no note placeholder when an entry has none', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    const origination = tops.find((li) => headerButton(li).textContent?.includes('Settlement.settle_forward'))!
    const [, mintApproved] = nestedItems(origination)
    await user.click(headerButton(mintApproved))
    const sectionTitles = Array.from(mintApproved.querySelectorAll(':scope > div > div > span')).map(
      (s) => s.textContent,
    )
    expect(sectionTitles).toEqual(['Checks', 'Notes created', 'Nullifiers emitted', 'Encrypted logs'])
    expect(mintApproved.querySelector(':scope > div > p')).toBeNull()
  })

  it('every rendered R$ amount is produced by formatAmount, and the full set is exactly the ten named strings', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const aside = drawer()
    for (const btn of within(aside).getAllByRole('button', { name: /.+/ })) {
      if (btn.getAttribute('aria-expanded') === 'false') await user.click(btn)
    }
    const eachAmountWithACommaOnlyBeforeADigit = /R\$ [0-9](?:[0-9]|,(?=[0-9]))*(?:\.[0-9]{2})?/g
    const amounts = new Set(Array.from(aside.textContent!.matchAll(eachAmountWithACommaOnlyBeforeADigit)).map((m) => m[0]))
    expect(aside.textContent).toContain('FIDC paid the advance and the fee, R$ 8,888, to the Lender.')
    const expected = new Set([
      'R$ ' + formatAmount(CONSTANTS.P),
      'R$ ' + formatAmount(CONSTANTS.L),
      'R$ ' + formatAmount(CONSTANTS.F),
      'R$ ' + formatAmount(CONSTANTS.C),
      'R$ ' + formatAmount(CONSTANTS.C - CONSTANTS.P),
      'R$ ' + formatAmount(CONSTANTS.A),
      'R$ ' + formatAmount(CONSTANTS.R),
      'R$ ' + formatAmount(CONSTANTS.R - CONSTANTS.A),
      'R$ ' + formatAmount(CONSTANTS.LC),
      'R$ ' + formatAmount(CONSTANTS.LC - CONSTANTS.A),
    ])
    expect(expected.size).toBe(10)
    expect(amounts).toEqual(expected)
    expect(amounts.has('R$ 88')).toBe(true)
    expect(amounts.has('R$ 10,091.74')).toBe(true)
    expect(amounts.has('R$ 8,800')).toBe(true)
    expect(amounts.has('R$ 8,888')).toBe(true)
    expect(amounts.has('R$ 40,000')).toBe(true)
    expect(amounts.has('R$ 31,200')).toBe(true)
  })

  it('reads the price at the loan-face-value spelling 10,091.74', () => {
    expect(formatAmount(CONSTANTS.P)).toBe('10,091.74')
  })

  it('reads the advance at 8,800 and the redemption at 8,888', () => {
    expect(formatAmount(CONSTANTS.A)).toBe('8,800')
    expect(formatAmount(CONSTANTS.R)).toBe('8,888')
  })
})

describe('no file under app/src (outside app/src/domain) uses the stale prototype names', () => {
  const modules = import.meta.glob('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<
    string,
    string
  >
  const STALE_PROTOTYPE_NAMES = ['Escrow.settle(', 'deposit_for_bearer', 'release_to_bearer']

  it('contains Settlement.settle_forward, Stablecoin.make_repayment and Stablecoin.release_repayment, and never the stale names', () => {
    const files = Object.entries(modules).filter(([path]) => !path.includes('/domain/'))
    expect(Object.keys(modules)).not.toContain('./App.logdrawer.test.tsx')
    expect(files.length).toBeGreaterThan(0)
    let sawSettleOrigination = false
    let sawMakeRepayment = false
    let sawReleaseRepayment = false
    for (const [, text] of files) {
      for (const needle of STALE_PROTOTYPE_NAMES) {
        expect(text).not.toContain(needle)
      }
      if (text.includes('Settlement.settle_forward')) sawSettleOrigination = true
      if (text.includes('Stablecoin.make_repayment')) sawMakeRepayment = true
      if (text.includes('Stablecoin.release_repayment')) sawReleaseRepayment = true
    }
    expect(sawSettleOrigination).toBe(true)
    expect(sawMakeRepayment).toBe(true)
    expect(sawReleaseRepayment).toBe(true)
  })
})

describe('masking via the optional `initialViewers` prop', () => {
  it('with no `initialViewers` prop (DEFAULT_VIEWERS), nothing reads "encrypted transaction" after a full run', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    expect(within(drawer()).queryByText('encrypted transaction')).toBeNull()
  })

  it('with initialViewers=["Outsider"], all sixteen entries render masked with only their hash, count stays 16', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)
    await openDrawer(user)
    await fullRun(user)
    expect(logCount()).toBe(16)
    const tops = topItems(drawer())
    expect(tops).toHaveLength(6)
    let total = 0
    for (const top of tops) {
      expect(headerButton(top).textContent).toContain('encrypted transaction')
      expect(headerButton(top).textContent).toMatch(/0x[0-9a-f]+…[0-9a-f]+/)
      expect(headerButton(top).textContent).not.toContain('Committed')
      total += 1
      const kids = nestedItems(top)
      for (const kid of kids) {
        expect(headerButton(kid).textContent).toContain('encrypted transaction')
        total += 1
        await user.click(headerButton(kid))
        expect(kid.textContent).not.toMatch(/Settlement|Lending|Debtor|SCD|Lender|FIDC \(/)
        expect(kid.querySelector('dl')).toBeNull()
      }
      if (kids.length > 0) {
        expect(top.textContent).toContain('Nested calls · one atomic transaction')
      }
      await user.click(headerButton(top))
      expect(top.querySelector(':scope > div > dl')).toBeNull()
    }
    expect(total).toBe(16)
    expect(within(drawer()).queryByText('CCB.approve_mint')).toBeNull()
    expect(drawer().textContent).not.toMatch(/Lending\.|CCB\.hold|CCB\.redeem|pledged|on hold|Hold Note|custodian|redeemed|Lender/)
  })

  it('with initialViewers=[], the result is identical to initialViewers=["Outsider"] and throws no error', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={[]} />)
    await openDrawer(user)
    await fullRun(user)
    expect(logCount()).toBe(16)
    const tops = topItems(drawer())
    expect(tops).toHaveLength(6)
    for (const top of tops) {
      expect(headerButton(top).textContent).toContain('encrypted transaction')
      for (const kid of nestedItems(top)) {
        expect(headerButton(kid).textContent).toContain('encrypted transaction')
      }
    }
  })

  it('with initialViewers=["Debtor"], approve_mint/make_repayment and the money-transfer nested entry render in full; the rest read encrypted', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    const approve = tops.find((li) => headerButton(li).textContent?.includes('CCB.approve_mint'))
    const repay = tops.find((li) => headerButton(li).textContent?.includes('Stablecoin.make_repayment'))
    expect(approve).toBeTruthy()
    expect(repay).toBeTruthy()

    const origination = tops.find(
      (li) => !headerButton(li).textContent?.includes('CCB.approve_mint') && li.textContent?.includes('a'),
    )!
    const maskedTops = tops.filter((li) => li !== approve && li !== repay)
    expect(maskedTops).toHaveLength(4)
    for (const top of maskedTops) {
      expect(headerButton(top).textContent).toContain('encrypted transaction')
    }
    expect(tops.indexOf(repay!)).toBe(1)
    expect(tops.indexOf(approve!)).toBe(5)
    const originationTop = maskedTops.find((li) => nestedItems(li).length === 4)!
    const [maturityTop, redeemTop, pledgeTop] = maskedTops
    expect(originationTop).toBeTruthy()
    expect(originationTop).toBe(maskedTops[3])
    expect(maturityTop).toBe(tops[0])
    expect(redeemTop).toBe(tops[2])
    expect(pledgeTop).toBe(tops[3])
    expect(nestedItems(maturityTop)).toHaveLength(2)
    expect(nestedItems(redeemTop)).toHaveLength(2)
    expect(nestedItems(pledgeTop)).toHaveLength(2)
    const [a, b, c, d] = nestedItems(originationTop)
    expect(headerButton(a).textContent).toContain('Stablecoin.transfer_private_to_private')
    expect(headerButton(b).textContent).toContain('encrypted transaction')
    expect(headerButton(c).textContent).toContain('encrypted transaction')
    expect(headerButton(a).textContent).toContain('SCD disbursed')
    expect(headerButton(d).textContent).toContain('encrypted transaction')
    await user.click(headerButton(a))
    expect(a.textContent).toContain('Settlement contract for SCD (nested in settle_forward)')
    expect(a.querySelector(':scope > div > dl')).not.toBeNull()

    const [ma, mb] = nestedItems(maturityTop)
    expect(headerButton(ma).textContent).toContain('encrypted transaction')
    expect(headerButton(mb).textContent).toContain('encrypted transaction')

    for (const phase2Top of [pledgeTop, redeemTop]) {
      for (const kid of nestedItems(phase2Top)) {
        expect(headerButton(kid).textContent).toContain('encrypted transaction')
        await user.click(headerButton(kid))
        expect(kid.querySelector('dl')).toBeNull()
      }
      await user.click(headerButton(phase2Top))
      expect(phase2Top.querySelector(':scope > div > dl')).toBeNull()
      expect(phase2Top.textContent).not.toMatch(/Lending|Lender|pledge|redeem|hold|custodian/i)
    }
    void origination
  })

  const PHASE_2_ENTRIES = ['pledge', 'pledge-a', 'pledge-b', 'redeem', 'redeem-a', 'redeem-b'] as const
  const PHASE_2_CALL: Record<(typeof PHASE_2_ENTRIES)[number], string> = {
    pledge: 'Lending.pledge(terms, fee, remaining, nonce)',
    'pledge-a': 'CCB.hold(fidc, token_id, amount, pledge_hash, lender, nonce) · CCB on hold',
    'pledge-b': 'Stablecoin.draw_down(lender, fidc, A, criteria_hash) · R$ 8,800 · Lender commitment → FIDC',
    redeem: 'Lending.redeem(terms, nonce)',
    'redeem-a': 'Stablecoin.transfer_private_to_private(fidc, lender, R, nonce) · R$ 8,888 · FIDC → Lender',
    'redeem-b': 'CCB.redeem(fidc, fidc, token_id, amount, pledge_hash) · CCB → FIDC',
  }

  it.each<{ viewers: Viewer[]; shown: Array<(typeof PHASE_2_ENTRIES)[number]> }>([
    { viewers: ['FIDC'], shown: ['pledge', 'pledge-a', 'pledge-b', 'redeem', 'redeem-a', 'redeem-b'] },
    { viewers: ['Lender'], shown: ['pledge-a', 'pledge-b', 'redeem-a', 'redeem-b'] },
    { viewers: ['CCB Authority'], shown: ['pledge-a', 'redeem-b'] },
    { viewers: ['Stablecoin Authority'], shown: ['pledge-b', 'redeem-a'] },
    { viewers: ['CCB Authority', 'Stablecoin Authority'], shown: ['pledge-a', 'pledge-b', 'redeem-a', 'redeem-b'] },
    { viewers: ['Debtor'], shown: [] },
    { viewers: ['SCD'], shown: [] },
    { viewers: ['Debtor', 'SCD'], shown: [] },
    { viewers: ['Debtor', 'SCD', 'Lender'], shown: ['pledge-a', 'pledge-b', 'redeem-a', 'redeem-b'] },
  ])(
    'with initialViewers=$viewers, the pledge and redeem entries shown in full are exactly $shown; the rest read encrypted',
    async ({ viewers, shown }) => {
      const user = userEvent.setup()
      render(<App initialViewers={viewers} />)
      await openDrawer(user)
      await fullRun(user)
      expect(logCount()).toBe(16)
      const tops = topItems(drawer())
      expect(tops).toHaveLength(6)
      const [redeemTop, pledgeTop] = [tops[2], tops[3]]
      const [pledgeA, pledgeB] = nestedItems(pledgeTop)
      const [redeemA, redeemB] = nestedItems(redeemTop)
      const entries: Record<(typeof PHASE_2_ENTRIES)[number], HTMLLIElement> = {
        pledge: pledgeTop,
        'pledge-a': pledgeA,
        'pledge-b': pledgeB,
        redeem: redeemTop,
        'redeem-a': redeemA,
        'redeem-b': redeemB,
      }
      for (const id of PHASE_2_ENTRIES) {
        const li = entries[id]
        const header = headerButton(li)
        const isTop = id === 'pledge' || id === 'redeem'
        const detail = isTop ? ':scope > div > dl' : 'dl'
        if (shown.includes(id)) {
          expect(header.textContent, id).toContain(PHASE_2_CALL[id])
          expect(header.textContent, id).not.toContain('encrypted transaction')
          await user.click(header)
          expect(li.querySelector(detail), id).not.toBeNull()
        } else {
          expect(header.textContent, id).toContain('encrypted transaction')
          expect(header.textContent, id).toMatch(/0x[0-9a-f]+…[0-9a-f]+/)
          expect(header.textContent, id).not.toContain(PHASE_2_CALL[id])
          expect(header.textContent, id).not.toMatch(/Lending|Lender|Committed/)
          await user.click(header)
          expect(li.querySelector(detail), id).toBeNull()
        }
      }
      expect(pledgeTop.textContent).toContain('Nested calls · one atomic transaction')
      expect(redeemTop.textContent).toContain('Nested calls · one atomic transaction')
    },
  )

  it('with initialViewers=["Lender"], every entry of Phase 1 and Phase 3 reads encrypted', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Lender']} />)
    await openDrawer(user)
    await fullRun(user)
    const tops = topItems(drawer())
    expect(tops).toHaveLength(6)
    for (const top of [tops[0], tops[1], tops[4], tops[5]]) {
      expect(headerButton(top).textContent).toContain('encrypted transaction')
      for (const kid of nestedItems(top)) {
        expect(headerButton(kid).textContent).toContain('encrypted transaction')
      }
    }
    expect(drawer().textContent).not.toMatch(/Settlement\.|approve_mint|make_repayment|burn_private|release_repayment|mint_approved/)
  })
})

describe('Back and Start again keep the log consistent with the run', () => {
  it('walks the count 16 -> 13 -> 12 -> 12 -> 9 -> 9 -> 6 -> 6 -> 1 -> 0 on repeated Back, removing exactly the entries the undone action added', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    expect(logCount()).toBe(16)

    const beforeMaturityUndo = topItems(drawer())
      .slice(1)
      .map((li) => headerButton(li).textContent)

    await user.click(back())
    expect(logCount()).toBe(13)
    let tops = topItems(drawer())
    expect(tops).toHaveLength(5)
    expect(tops.map((li) => headerButton(li).textContent)).toEqual(beforeMaturityUndo)

    const beforeRepaymentUndo = topItems(drawer())
      .slice(1)
      .map((li) => headerButton(li).textContent)
    await user.click(back())
    expect(logCount()).toBe(12)
    tops = topItems(drawer())
    expect(tops).toHaveLength(4)
    expect(tops.map((li) => headerButton(li).textContent)).toEqual(beforeRepaymentUndo)

    await user.click(back())
    expect(logCount()).toBe(12)
    tops = topItems(drawer())
    expect(tops).toHaveLength(4)
    expect(tops.map((li) => headerButton(li).textContent)).toEqual(beforeRepaymentUndo)
    expect(headerButton(tops[0]).textContent).toContain('Lending.redeem')

    const beforeRedeemUndo = topItems(drawer())
      .slice(1)
      .map((li) => headerButton(li).textContent)
    await user.click(back())
    expect(logCount()).toBe(9)
    tops = topItems(drawer())
    expect(tops).toHaveLength(3)
    expect(tops.map((li) => headerButton(li).textContent)).toEqual(beforeRedeemUndo)
    expect(headerButton(tops[0]).textContent).toContain('Lending.pledge')
    expect(nestedItems(tops[0])).toHaveLength(2)

    await user.click(back())
    expect(logCount()).toBe(9)
    tops = topItems(drawer())
    expect(tops).toHaveLength(3)
    expect(tops.map((li) => headerButton(li).textContent)).toEqual(beforeRedeemUndo)

    const beforePledgeUndo = topItems(drawer())
      .slice(1)
      .map((li) => headerButton(li).textContent)
    await user.click(back())
    expect(logCount()).toBe(6)
    tops = topItems(drawer())
    expect(tops).toHaveLength(2)
    expect(tops.map((li) => headerButton(li).textContent)).toEqual(beforePledgeUndo)
    expect(headerButton(tops[0]).textContent).toContain('Settlement.settle_forward')

    await user.click(back())
    expect(logCount()).toBe(6)
    expect(topItems(drawer())).toHaveLength(2)

    await user.click(back())
    expect(logCount()).toBe(1)
    tops = topItems(drawer())
    expect(tops).toHaveLength(1)
    expect(headerButton(tops[0]).textContent).toContain('CCB.approve_mint')

    await user.click(back())
    expect(logCount()).toBe(0)
    expect(topItems(drawer())).toHaveLength(0)
  })

  it('"Start again" empties the log and leaves the drawer open, since it was open', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    await user.click(startAgain())
    expect(queryDrawer()).not.toBeNull()
    expect(logCount()).toBe(0)
    expect(topItems(drawer())).toHaveLength(0)
  })

  it('"Start again" leaves the drawer closed, since it was closed', async () => {
    const user = userEvent.setup()
    render(<App />)
    await fullRun(user)
    expect(queryDrawer()).toBeNull()
    await user.click(startAgain())
    expect(queryDrawer()).toBeNull()
    expect(logCount()).toBe(0)
  })

  it('Back removes an expanded entry and its expanded nested entry; redoing the action recreates them collapsed', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)

    let tops = topItems(drawer())
    const origination = tops.find((li) => headerButton(li).textContent?.includes('Settlement.settle_forward'))!
    await user.click(headerButton(origination))
    const [, mintApproved] = nestedItems(origination)
    await user.click(headerButton(mintApproved))
    expect(headerButton(origination).getAttribute('aria-expanded')).toBe('true')
    expect(headerButton(mintApproved).getAttribute('aria-expanded')).toBe('true')

    await user.click(back())
    const topsAfterBack = topItems(drawer())
    expect(topsAfterBack).toHaveLength(1)
    expect(topsAfterBack.some((li) => headerButton(li).textContent?.includes('Settlement.settle_forward'))).toBe(
      false,
    )

    await user.click(next())
    await closeProveModal(user)
    tops = topItems(drawer())
    const originationAgain = tops.find((li) => headerButton(li).textContent?.includes('Settlement.settle_forward'))!
    expect(headerButton(originationAgain).getAttribute('aria-expanded')).toBe('false')
    const [mintApprovedAgain] = nestedItems(originationAgain)
    expect(headerButton(mintApprovedAgain).getAttribute('aria-expanded')).toBe('false')

    await user.click(headerButton(originationAgain))
    expect(originationAgain.textContent).toContain('SCD (private call)')
    expect(originationAgain.textContent).not.toContain('Recompute token_id and approved_nullifier')
  })

  it('Back removes an expanded pledge entry and its expanded nested entry; redoing the Pledge recreates them collapsed', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await runToStep5(user)

    let tops = topItems(drawer())
    const pledge = topByCall(tops, 'Lending.pledge')
    await user.click(headerButton(pledge))
    const [ccbHold] = nestedItems(pledge)
    await user.click(headerButton(ccbHold))
    expect(headerButton(pledge).getAttribute('aria-expanded')).toBe('true')
    expect(headerButton(ccbHold).getAttribute('aria-expanded')).toBe('true')

    await user.click(back())
    const topsAfterBack = topItems(drawer())
    expect(topsAfterBack).toHaveLength(2)
    expect(topsAfterBack.some((li) => headerButton(li).textContent?.includes('Lending.pledge'))).toBe(false)
    expect(drawer().textContent).not.toContain('FIDC as CCB holder (private call)')

    await user.click(next())
    await closeProveModal(user)
    tops = topItems(drawer())
    const pledgeAgain = topByCall(tops, 'Lending.pledge')
    expect(headerButton(pledgeAgain).getAttribute('aria-expanded')).toBe('false')
    const [ccbHoldAgain] = nestedItems(pledgeAgain)
    expect(headerButton(ccbHoldAgain).getAttribute('aria-expanded')).toBe('false')

    await user.click(headerButton(pledgeAgain))
    expect(pledgeAgain.textContent).toContain('FIDC as CCB holder (private call)')
    expect(pledgeAgain.textContent).not.toContain('FIDC owns the whole of token')
  })

  it('an expanded pledge entry stays expanded on "Next step" at step 5 and on the Redeem, and Back from step 6 keeps it', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await runToStep5(user)

    const pledgeHeader = () => headerButton(topByCall(topItems(drawer()), 'Lending.pledge'))
    await user.click(pledgeHeader())
    expect(pledgeHeader().getAttribute('aria-expanded')).toBe('true')

    await user.click(next())
    expect(logCount()).toBe(9)
    expect(pledgeHeader().getAttribute('aria-expanded')).toBe('true')

    await user.click(back())
    expect(logCount()).toBe(9)
    expect(pledgeHeader().getAttribute('aria-expanded')).toBe('true')

    await user.click(next())
    await user.click(next())
    await closeProveModal(user)
    expect(logCount()).toBe(12)
    expect(pledgeHeader().getAttribute('aria-expanded')).toBe('true')
    expect(headerButton(topByCall(topItems(drawer()), 'Lending.redeem')).getAttribute('aria-expanded')).toBe('false')
  })

  it('"Start again" while entries are expanded leaves no leftover detail content anywhere in the drawer', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    for (const btn of within(drawer()).getAllByRole('button', { name: /.+/ })) {
      if (btn.getAttribute('aria-expanded') === 'false') await user.click(btn)
    }
    expect(within(drawer()).getAllByText('Checks').length).toBeGreaterThan(0)

    await user.click(startAgain())
    const aside = drawer()
    expect(aside.textContent).toMatch(/no on-chain activity/i)
    expect(aside.querySelector('dl')).toBeNull()
    expect(within(aside).queryAllByText('Checks')).toHaveLength(0)
  })
})

describe('chevrons and the close button are real, keyboard-operable buttons', () => {
  it('every chevron and the close button carry aria-expanded or are the close button, and toggle on click', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const aside = drawer()
    const closeBtn = within(aside).getByRole('button', { name: 'Close log' })
    expect(closeBtn.tagName).toBe('BUTTON')

    const tops = topItems(aside)
    for (const top of tops) {
      const btn = headerButton(top)
      expect(btn.tagName).toBe('BUTTON')
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      for (const kid of nestedItems(top)) {
        const kidBtn = headerButton(kid)
        expect(kidBtn.tagName).toBe('BUTTON')
        expect(kidBtn.getAttribute('aria-expanded')).toBe('false')
      }
    }

    const firstTopBtn = headerButton(tops[0])
    await user.click(firstTopBtn)
    expect(firstTopBtn.getAttribute('aria-expanded')).toBe('true')
    await user.click(firstTopBtn)
    expect(firstTopBtn.getAttribute('aria-expanded')).toBe('false')
  })

  it('is reachable by Tab and activatable with Enter and with Space', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await user.click(next())
    await closeProveModal(user)
    const aside = drawer()
    const tops = topItems(aside)
    const btn = headerButton(tops[0])

    btn.focus()
    expect(document.activeElement).toBe(btn)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    await user.keyboard('{Enter}')
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    await user.keyboard(' ')
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })

  it('many entries may be open at the same time (no single-open exclusivity)', async () => {
    const user = userEvent.setup()
    render(<App />)
    await openDrawer(user)
    await fullRun(user)
    const aside = drawer()
    const buttons = within(aside).getAllByRole('button', { name: /.+/ }).filter((b) => b !== within(aside).getByRole('button', { name: 'Close log' }))
    for (const btn of buttons) {
      await user.click(btn)
    }
    const stillCollapsed = buttons.filter((b) => b.getAttribute('aria-expanded') === 'false')
    expect(stillCollapsed).toHaveLength(0)
  })
})
