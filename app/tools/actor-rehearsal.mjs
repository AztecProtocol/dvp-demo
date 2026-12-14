import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const EVERY_VIEWER = ['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority']
  .map(encodeURIComponent)
  .join(',')
const target = new URL(process.argv[2] ?? 'http://localhost:5173')
const origin = target.origin
const browser = await chromium.launch()
try {
  const page = await browser.newPage(
    target.username
      ? { httpCredentials: { username: decodeURIComponent(target.username), password: decodeURIComponent(target.password) } }
      : {},
  )
  page.setDefaultTimeout(600_000)
  let actions = 0
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname.startsWith('/api/live/')
    )
      actions++
  })
  async function readLoan(id) {
    const response = await page.request.get(
      origin + '/api/live?view=' + EVERY_VIEWER + '&loan=' + id,
    )
    assert.ok(response.ok(), await response.text())
    return response.json()
  }
  const { runs, amounts } = await readLoan(1)
  const hashes = new Set()
  const payers = new Set()
  await page.goto(origin)
  const bar = page.getByRole('region', { name: 'Current step' })
  const back = bar.getByRole('button', { name: 'Back', exact: true })
  const next = bar.getByRole('button', { name: 'Next step', exact: true })
  const startPhase2 = page.getByRole('button', { name: /^Start Phase 2/ })
  const startPhase3 = page.getByRole('button', { name: /^Start Phase 3/ })
  const START_PHASE_2 = 3
  const SHOW_THE_REDEEM = 5
  const START_PHASE_3 = 7
  const LAST_STAGE = 9
  const TRANSACTIONS_OF_A_LOAN = 6
  const sendsATransaction = (stage) => ![START_PHASE_2, SHOW_THE_REDEEM, START_PHASE_3].includes(stage)
  const forward = (stage) => (stage === START_PHASE_2 ? startPhase2 : stage === START_PHASE_3 ? startPhase3 : next)
  for (let id = 1; id <= runs; id++) {
    const selector = page.getByRole('combobox', { name: 'Loan' })
    if (await selector.count()) await selector.selectOption(String(id))
    await page
      .getByText('Overview of the DvP Flows · Loan ' + id + '/' + runs, {
        exact: true,
      })
      .waitFor()
    await page.getByRole('button', { name: 'Replay loan' }).click()
    for (let stage = 1; stage <= LAST_STAGE; stage++) {
      const completed = bar.getByText('Step ' + (stage + 1) + ' / 10', {
        exact: true,
      })
      await forward(stage).click()
      if (sendsATransaction(stage))
        await page
          .getByRole('button', { name: 'Continue', exact: true })
          .click()
      await completed.waitFor()
      const { checkpoints } = await readLoan(id)
      const { state, receipt } = checkpoints[stage]
      if (sendsATransaction(stage)) {
        assert.ok(receipt.proofMs > 0)
        assert.ok(receipt.hash && !hashes.has(receipt.hash))
        hashes.add(receipt.hash)
        assert.ok(receipt.payer)
        payers.add(receipt.payer)
      } else {
        assert.equal(receipt, undefined)
      }
      const issued = stage >= 2 ? id : id - 1
      const pledged = stage >= 4 ? id : id - 1
      const redeemed = stage >= 6 ? id : id - 1
      const repaid = stage >= 8 ? id : id - 1
      const claimed = stage === 9 ? id : id - 1
      assert.deepEqual(state.bal, {
        Debtor: amounts.D0 + issued * amounts.L - repaid * amounts.F,
        SCD: amounts.S0 + issued * (amounts.P - amounts.L),
        FIDC: amounts.F0 + pledged * amounts.A - redeemed * amounts.R + claimed * amounts.F,
        Lender: redeemed * amounts.R,
      })
      assert.equal(state.held, (repaid - claimed) * amounts.F)
      assert.equal(state.allowance, amounts.C - issued * amounts.P)
      assert.equal(state.credit, amounts.LC - pledged * amounts.A)
      assert.equal(state.ccb, stage === 9 ? 'Burnt' : pledged > redeemed ? 'Pledged' : stage >= 2 ? 'FIDC' : 'None')
      const before = actions
      await back.click()
      await forward(stage).click()
      if (sendsATransaction(stage))
        await page
          .getByRole('button', { name: 'Continue', exact: true })
          .click()
      await completed.waitFor()
      await page.reload()
      await completed.waitFor()
      assert.equal(actions, before, 'Replay or refresh submitted an action')
    }
    console.log('Completed and replayed loan', id)
    const start = page.getByRole('button', { name: 'Start next loan' })
    if (id < runs && (await start.count())) await start.click()
  }
  assert.equal(payers.size, 1)
  assert.equal(hashes.size, TRANSACTIONS_OF_A_LOAN * runs)
  console.log(
    hashes.size,
    'distinct business receipts;',
    actions,
    'action requests',
  )
} finally {
  await browser.close()
}
