import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import LiveDemo from './LiveDemo'
import { CONSTANTS, DEFAULT_VIEWERS, formatAmount, initialState, reduce, viewParameter } from './domain'

const EVERY_VIEWER = viewParameter(DEFAULT_VIEWERS)

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('replays the same confirmed approval across Back, Next and refresh without posting a job', async () => {
  const start = initialState()
  const hash = '0xconfirmedapproval'
  const checkpoints = [
    { state: start },
    {
      state: reduce(start, { type: 'ApproveMint' }),
      receipt: { hash, block: 7, elapsed: 1234, fee: '100' },
    },
  ]
  const fetch = vi.fn(async () =>
    Response.json({
      deployment: 'test',
      id: 1,
      active: 1,
      runs: 4,
      checkpoints,
    }),
  )
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  const mounted = render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  expect(bar).toHaveTextContent('Step 2 / 10')
  await user.click(within(bar).getByRole('button', { name: 'Back' }))
  expect(bar).toHaveTextContent('Step 1 / 10')
  mounted.unmount()
  render(<LiveDemo />)
  const restored = await screen.findByRole('region', { name: 'Current step' })
  expect(restored).toHaveTextContent('Step 1 / 10')
  await user.click(within(restored).getByRole('button', { name: 'Next step' }))
  expect(restored).toHaveTextContent('Step 2 / 10')
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent('Previously confirmed')
  expect(
    dialog.querySelector('[data-row-name="CCB.approve_mint"]'),
  ).toHaveTextContent('Confirmed call')
  expect(dialog).toHaveTextContent(hash)
  await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
  expect(fetch.mock.calls).toEqual([
    ['/api/live?view=' + EVERY_VIEWER],
    ['/api/live?view=' + EVERY_VIEWER],
  ])
})

it('retains the last confirmed step when the node is unavailable and retries the same action', async () => {
  const start = initialState()
  const loan = {
    deployment: 'test',
    id: 1,
    active: 1,
    runs: 4,
    checkpoints: [{ state: start }],
  }
  const confirmed = {
    ...loan,
    checkpoints: [
      ...loan.checkpoints,
      { state: reduce(start, { type: 'ApproveMint' }) },
    ],
  }
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(loan))
    .mockRejectedValueOnce(new Error('Connection lost'))
    .mockResolvedValueOnce(Response.json(confirmed))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  const next = within(bar).getByRole('button', { name: 'Next step' })
  await user.click(next)
  const dialog = await screen.findByRole('dialog')
  expect(await within(dialog).findByText('Connection lost')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(bar).toHaveTextContent('Step 1 / 10')
  await user.click(next)
  expect(bar).toHaveTextContent('Step 2 / 10')
  expect(fetch.mock.calls[1]).toEqual(fetch.mock.calls[2])
})

it('opens the live dialog on click and shows SDK witness timings through confirmation', async () => {
  const state = initialState()
  const loan = {
    deployment: 'current',
    id: 1,
    active: 1,
    runs: 4,
    checkpoints: [{ state }],
  }
  const proving = {
    circuits: [
      { name: 'Account:entrypoint', ms: 10 },
      { name: 'private_kernel_init', ms: 18 },
      { name: 'private_kernel_inner', ms: 3 },
      { name: 'private_kernel_inner', ms: 7 },
    ],
    provingMs: 6123,
  }
  let resolveAction!: (response: Response) => void
  const action = new Promise<Response>((resolve) => {
    resolveAction = resolve
  })
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === 'POST') return action
    if (path.startsWith('/api/live/progress?')) {
      expect(new URL(path, 'http://localhost').searchParams.get('loan')).toBe(
        '1',
      )
      expect(options?.headers).toEqual({ 'x-dvp-deployment': 'current' })
      return Response.json({
        status: 'Generating kernel witnesses',
        proving: {
          circuits: proving.circuits.slice(0, 2),
          activeKernel: 'PrivateKernelInnerArtifact',
        },
      })
    }
    return Response.json(loan)
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  await user.click(
    await screen.findByRole('button', { name: 'Sign loan formalization' }),
  )
  const dialog = await screen.findByRole('dialog', { name: 'CCB.approve_mint' })
  expect(dialog).toHaveTextContent('Preparing transaction')
  expect(dialog.querySelector('[data-prove-group="Prepare"]')).toHaveTextContent('Prepare and build inputs')
  expect(await within(dialog).findByText('Private kernel circuits')).toBeVisible()
  expect(dialog.querySelector('[data-row-status="proving"]')).toHaveTextContent(
    'PrivateKernelInnerArtifact',
  )
  expect(
    dialog.querySelector('[data-prove-group="Proving"] [data-row-name="Account:entrypoint"]'),
  ).toHaveTextContent('App circuit · 10 ms')
  await act(async () =>
    resolveAction(
      Response.json({
        ...loan,
        checkpoints: [
          ...loan.checkpoints,
          {
            state: reduce(state, { type: 'ApproveMint' }),
            receipt: {
              hash: '0xproof',
              block: 8,
              fee: '10',
              elapsed: 6500,
              submitMs: 45,
              acceptMs: 2340,
              checkpointMs: 3120,
              proving,
            },
          },
        ],
      }),
    ),
  )
  const repeats = dialog.querySelectorAll(
    '[data-prove-group="Proving"] [data-row-name="Private kernel circuits ×3"]',
  )
  expect(repeats).toHaveLength(1)
  expect(repeats[0]).toHaveTextContent('Kernel circuit · 28 ms')
  const provingRows = Array.from(dialog.querySelectorAll('[data-prove-group="Proving"] [data-row-name]'))
  expect(provingRows.map((row) => row.getAttribute('data-row-name'))).toEqual([
    'Account:entrypoint',
    'Private kernel circuits ×3',
    'Generate ClientIVC proof',
  ])
  expect(provingRows[2]).toHaveTextContent('Proof · 6.12 s')
  expect(dialog.querySelectorAll('[data-prove-group="Prepare"] [data-row-name]')).toHaveLength(1)
  const network = Array.from(dialog.querySelectorAll('[data-prove-group="Submission"] [data-row-name]'))
  expect(network.map((row) => row.textContent)).toEqual([
    '✓Submitted to the node Submitted · 45 ms',
    '✓Accepted into a block Block 8 · 2.34 s',
    '✓Added to a checkpoint Checkpointed · 3.12 s',
  ])
  expect(network.every((row) => row.getAttribute('data-row-status') === 'proven')).toBe(true)
  expect(dialog).toHaveTextContent('4 circuits ran')
  expect(dialog).toHaveTextContent('Included in block 8')
  expect(dialog).toHaveTextContent('6.12 s')
  await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(
    fetch.mock.calls.filter(([, opts]) => opts?.method === 'POST'),
  ).toHaveLength(1)
})

const STAGE_ACTIONS = [
  'ApproveMint',
  'SettleOrigination',
  null,
  'Pledge',
  null,
  'Redeem',
  'Mature',
  'MakeRepayment',
  'SettleMaturity',
] as const

function loanThroughStage(lastStage: number, receiptStages: number[]) {
  let state = initialState()
  const checkpoints: { state: typeof state; receipt?: object }[] = [{ state }]
  STAGE_ACTIONS.slice(0, lastStage).forEach((type, i) => {
    if (type) state = reduce(state, { type })
    const stage = i + 1
    checkpoints.push({
      state,
      receipt: receiptStages.includes(stage)
        ? { hash: '0xhash' + stage, block: 40 + stage, fee: '1234505000', elapsed: 900, proofMs: 21600 }
        : undefined,
    })
  })
  return { deployment: 'done', id: 1, active: 1, runs: 4, checkpoints }
}

function completedLoan(receiptStages: number[]) {
  return loanThroughStage(STAGE_ACTIONS.length, receiptStages)
}

async function backTimes(user: ReturnType<typeof userEvent.setup>, bar: HTMLElement, times: number) {
  const back = within(bar).getByRole('button', { name: 'Back' })
  for (let i = 0; i < times; i++) await user.click(back)
}

it('builds a completed loan of 10 checkpoints whose last state is the closed loan', () => {
  const { checkpoints } = completedLoan([1, 2, 4, 6, 8, 9])
  expect(checkpoints).toHaveLength(10)
  expect(checkpoints.map((c) => c.state.pc)).toEqual([
    'Start',
    'Signed',
    'Settled',
    'Settled',
    'Pledged',
    'Pledged',
    'Redeemed',
    'Redeemed',
    'Repaid',
    'Closed',
  ])
  expect(checkpoints.map((c) => c.state.matured)).toEqual([false, false, false, false, false, false, false, true, true, true])
  expect(checkpoints.map((c, stage) => (c.receipt ? stage : -1)).filter((stage) => stage >= 0)).toEqual([1, 2, 4, 6, 8, 9])
})

it('stops at step 3 until Phase 2 is started, like the standalone page', async () => {
  const fetch = vi.fn(async () => Response.json(completedLoan([1, 2, 4, 6, 8, 9])))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  expect(bar).toHaveTextContent('Step 10 / 10')
  await backTimes(user, bar, 7)
  expect(bar).toHaveTextContent('Step 3 / 10')
  expect(within(bar).getByRole('button', { name: 'Next step' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: /^Start Phase 2/ }))
  expect(bar).toHaveTextContent('Step 4 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('stops at step 7 until Phase 3 is started, like the standalone page', async () => {
  const fetch = vi.fn(async () => Response.json(completedLoan([1, 2, 4, 6, 8, 9])))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  await backTimes(user, bar, 3)
  expect(bar).toHaveTextContent('Step 7 / 10')
  expect(within(bar).getByRole('button', { name: 'Next step' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: /^Start Phase 3/ }))
  expect(bar).toHaveTextContent('Step 8 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('replays Phase 2 of a confirmed loan: the pledge and the redeem open their saved result, and step 5 opens none', async () => {
  const fetch = vi.fn(async () => Response.json(completedLoan([1, 2, 4, 6, 8, 9])))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  const next = within(bar).getByRole('button', { name: 'Next step' })
  await backTimes(user, bar, 6)
  expect(bar).toHaveTextContent('Step 4 / 10')
  expect(bar).toHaveTextContent('Phase 2 · Collateralisation')
  expect(screen.queryByRole('dialog')).toBeNull()

  await user.click(next)
  expect(bar).toHaveTextContent('Step 5 / 10')
  const pledge = await screen.findByRole('dialog', { name: 'Lending.pledge' })
  expect(pledge).toHaveTextContent('Previously confirmed')
  expect(pledge.querySelector('[data-row-name="Lending.pledge"]')).toHaveTextContent('Confirmed call')
  expect(pledge).toHaveTextContent('0xhash4')
  await user.click(within(pledge).getByRole('button', { name: 'Continue' }))

  expect(next).toBeEnabled()
  await user.click(next)
  expect(bar).toHaveTextContent('Step 6 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()

  await user.click(next)
  expect(bar).toHaveTextContent('Step 7 / 10')
  const redeem = await screen.findByRole('dialog', { name: 'Lending.redeem' })
  expect(redeem).toHaveTextContent('Previously confirmed')
  expect(redeem.querySelector('[data-row-name="Lending.redeem"]')).toHaveTextContent('Confirmed call')
  expect(redeem).toHaveTextContent('0xhash6')
  await user.click(within(redeem).getByRole('button', { name: 'Continue' }))
  expect(next).toBeDisabled()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('posts stage 3 for "Start Phase 2" and stage 5 for "Next step" at step 5, and opens no proof dialog for either', async () => {
  const posts: string[] = []
  let confirmedStage = 2
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      posts.push(path)
      confirmedStage += 1
    }
    return Response.json(loanThroughStage(confirmedStage, [1, 2, 4]))
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  const next = within(bar).getByRole('button', { name: 'Next step' })
  expect(bar).toHaveTextContent('Step 3 / 10')
  expect(next).toBeDisabled()

  await user.click(screen.getByRole('button', { name: /^Start Phase 2/ }))
  expect(bar).toHaveTextContent('Step 4 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(posts).toEqual(['/api/live/1/3?view=' + EVERY_VIEWER])

  await user.click(next)
  const pledge = await screen.findByRole('dialog', { name: 'Lending.pledge' })
  expect(bar).toHaveTextContent('Step 5 / 10')
  expect(posts).toEqual(['/api/live/1/3?view=' + EVERY_VIEWER, '/api/live/1/4?view=' + EVERY_VIEWER])
  await user.click(within(pledge).getByRole('button', { name: 'Continue' }))

  await user.click(next)
  expect(bar).toHaveTextContent('Step 6 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(posts).toEqual([
    '/api/live/1/3?view=' + EVERY_VIEWER,
    '/api/live/1/4?view=' + EVERY_VIEWER,
    '/api/live/1/5?view=' + EVERY_VIEWER,
  ])
  expect(next).toBeEnabled()
})

it('opens the live dialog for the pledge and for the redeem, each named after its Lending call', async () => {
  let confirmedStage = 3
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === 'POST') confirmedStage += 1
    else if (path.startsWith('/api/live/progress?')) return Response.json({ status: 'Idle' })
    return Response.json(loanThroughStage(confirmedStage, [1, 2, 4, 6]))
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  expect(bar).toHaveTextContent('Step 4 / 10')

  await user.click(await screen.findByRole('button', { name: 'Pledge the CCB as collateral' }))
  const pledge = await screen.findByRole('dialog', { name: 'Lending.pledge' })
  expect(bar).toHaveTextContent('Step 5 / 10')
  expect(pledge).toHaveTextContent('Included in block 44')
  expect(pledge).not.toHaveTextContent('Previously confirmed')
  await user.click(within(pledge).getByRole('button', { name: 'Continue' }))
  expect(screen.queryByRole('dialog')).toBeNull()

  await user.click(within(bar).getByRole('button', { name: 'Next step' }))
  expect(bar).toHaveTextContent('Step 6 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()

  await user.click(await screen.findByRole('button', { name: `Redeem the CCB for R$ ${formatAmount(CONSTANTS.R)}` }))
  const redeem = await screen.findByRole('dialog', { name: 'Lending.redeem' })
  expect(bar).toHaveTextContent('Step 7 / 10')
  expect(redeem).toHaveTextContent('Included in block 46')
  await user.click(within(redeem).getByRole('button', { name: 'Continue' }))
  expect(
    fetch.mock.calls.filter(([, opts]) => opts?.method === 'POST').map(([path]) => path),
  ).toEqual([
    '/api/live/1/4?view=' + EVERY_VIEWER,
    '/api/live/1/5?view=' + EVERY_VIEWER,
    '/api/live/1/6?view=' + EVERY_VIEWER,
  ])
})

it('reports "Advancing to maturity" while "Start Phase 3" moves the clock at stage 7, with no proof dialog', async () => {
  let resolveAdvance!: (response: Response) => void
  const advance = new Promise<Response>((resolve) => {
    resolveAdvance = resolve
  })
  const fetch = vi.fn(async (_path: string, options?: RequestInit) => {
    if (options?.method === 'POST') return advance
    return Response.json(loanThroughStage(6, [1, 2, 4, 6]))
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  expect(bar).toHaveTextContent('Step 7 / 10')
  expect(within(bar).getByRole('button', { name: 'Next step' })).toBeDisabled()

  await user.click(screen.getByRole('button', { name: /^Start Phase 3/ }))
  expect(await screen.findByText('Advancing to maturity…')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(bar).toHaveTextContent('Step 7 / 10')
  expect(within(bar).getByRole('button', { name: 'Back' })).toBeDisabled()
  expect(fetch.mock.calls.filter(([, opts]) => opts?.method === 'POST')).toEqual([
    [
      '/api/live/1/7?view=' + EVERY_VIEWER,
      { method: 'POST', headers: { 'x-dvp-action': '1', 'x-dvp-deployment': 'done' } },
    ],
  ])

  await act(async () => resolveAdvance(Response.json(loanThroughStage(7, [1, 2, 4, 6]))))
  expect(bar).toHaveTextContent('Step 8 / 10')
  expect(screen.queryByText('Advancing to maturity…')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(within(bar).getByRole('button', { name: 'Next step' })).toBeEnabled()
})

it('reports "Preparing", not the maturity advance, while "Start Phase 2" waits for stage 3', async () => {
  let resolveStart!: (response: Response) => void
  const start = new Promise<Response>((resolve) => {
    resolveStart = resolve
  })
  const fetch = vi.fn(async (_path: string, options?: RequestInit) => {
    if (options?.method === 'POST') return start
    return Response.json(loanThroughStage(2, [1, 2]))
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  expect(bar).toHaveTextContent('Step 3 / 10')

  await user.click(screen.getByRole('button', { name: /^Start Phase 2/ }))
  expect(await screen.findByText('Preparing…')).toBeInTheDocument()
  expect(screen.queryByText('Advancing to maturity…')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()

  await act(async () => resolveStart(Response.json(loanThroughStage(3, [1, 2]))))
  expect(bar).toHaveTextContent('Step 4 / 10')
  expect(screen.queryByText('Preparing…')).toBeNull()
})

it('offers the next loan only when the loan has all 10 checkpoints', async () => {
  let loan = loanThroughStage(5, [1, 2, 4])
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(loan)))
  const first = render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  expect(loan.checkpoints).toHaveLength(6)
  expect(bar).toHaveTextContent('Step 6 / 10')
  expect(screen.queryByRole('button', { name: 'Start next loan' })).toBeNull()
  first.unmount()

  loan = loanThroughStage(8, [1, 2, 4, 6, 8])
  const second = render(<LiveDemo />)
  expect(await screen.findByRole('region', { name: 'Current step' })).toHaveTextContent('Step 9 / 10')
  expect(screen.queryByRole('button', { name: 'Start next loan' })).toBeNull()
  second.unmount()

  loan = completedLoan([1, 2, 4, 6, 8, 9])
  render(<LiveDemo />)
  expect(await screen.findByRole('region', { name: 'Current step' })).toHaveTextContent('Step 10 / 10')
  expect(screen.getByRole('button', { name: 'Start next loan' })).toBeEnabled()
})

it('shows confirmed receipts in the on-chain log drawer, with nested calls and no invented hashes', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(completedLoan([1, 2, 4, 6, 8, 9]))))
  const user = userEvent.setup()
  render(<LiveDemo />)
  await user.click(await screen.findByRole('button', { name: 'Show on-chain log (16)' }))
  const drawer = screen.getByRole('complementary', { name: 'On-chain execution log' })
  expect(drawer).toHaveTextContent('Settlement.settle_forward(terms, remaining, nonce)')
  expect(drawer).toHaveTextContent('Lending.pledge(terms, fee, remaining, nonce)')
  expect(drawer).toHaveTextContent('Lending.redeem(terms, nonce)')
  expect(drawer).toHaveTextContent('Committed · block #44')
  expect(drawer).toHaveTextContent('Committed · block #46')
  expect(drawer).toHaveTextContent('Committed · block #49')
  expect(drawer).toHaveTextContent('Nested calls · one atomic transaction')
  expect(drawer).not.toHaveTextContent('planned')
  for (const header of Array.from(drawer.querySelectorAll('button[aria-expanded="false"]'))) await user.click(header)
  expect(drawer).toHaveTextContent('0xhash4')
  expect(drawer).toHaveTextContent('0xhash6')
  expect(drawer).toHaveTextContent('0xhash9')
  expect(drawer).toHaveTextContent('Fee · 1,234,505,000 Fee Juice base units')
  expect(drawer).toHaveTextContent('Private execution and client proof · 21.6 s')
  expect(drawer.textContent).not.toMatch(/0x[0-9a-f]{8}…/)
})

it('counts the log entries of a live loan by its stage: 9 from the pledge and 12 from the redeem', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(completedLoan([1, 2, 4, 6, 8, 9]))))
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  const logToggle = () => screen.getByRole('button', { name: /on-chain log/ })
  const counts: Record<number, string | null> = { 10: logToggle().textContent }
  for (let step = 9; step >= 1; step--) {
    await backTimes(user, bar, 1)
    expect(bar).toHaveTextContent(`Step ${step} / 10`)
    counts[step] = logToggle().textContent
  }
  expect(counts).toEqual({
    1: 'Show on-chain log (0)',
    2: 'Show on-chain log (1)',
    3: 'Show on-chain log (6)',
    4: 'Show on-chain log (6)',
    5: 'Show on-chain log (9)',
    6: 'Show on-chain log (9)',
    7: 'Show on-chain log (12)',
    8: 'Show on-chain log (12)',
    9: 'Show on-chain log (13)',
    10: 'Show on-chain log (16)',
  })
})

it('opens no proof dialog when replaying a step whose receipt the viewer cannot see', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(completedLoan([1, 8]))))
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  await user.click(within(bar).getByRole('button', { name: 'Back' }))
  expect(bar).toHaveTextContent('Step 9 / 10')
  await user.click(within(bar).getByRole('button', { name: 'Next step' }))
  expect(bar).toHaveTextContent('Step 10 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(screen.getByRole('button', { name: /on-chain log/ }))
  const drawer = screen.getByRole('complementary', { name: 'On-chain execution log' })
  expect(drawer).toHaveTextContent('Committed · block #48')
})

it('opens no proof dialog when replaying the pledge or the redeem without a receipt the viewer can see', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(completedLoan([1, 2, 8, 9]))))
  const user = userEvent.setup()
  render(<LiveDemo />)
  const bar = await screen.findByRole('region', { name: 'Current step' })
  const next = within(bar).getByRole('button', { name: 'Next step' })
  await backTimes(user, bar, 6)
  expect(bar).toHaveTextContent('Step 4 / 10')
  await user.click(next)
  expect(bar).toHaveTextContent('Step 5 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(next)
  expect(bar).toHaveTextContent('Step 6 / 10')
  await user.click(next)
  expect(bar).toHaveTextContent('Step 7 / 10')
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(screen.getByRole('button', { name: /on-chain log/ }))
  const drawer = screen.getByRole('complementary', { name: 'On-chain execution log' })
  expect(drawer).toHaveTextContent('Committed · block #42')
  expect(drawer).not.toHaveTextContent('Committed · block #44')
  expect(drawer).not.toHaveTextContent('Committed · block #46')
})

it('in Phase 2, asks the runner for the Lender with the other viewers, and reloads the loan without it when the Lender is deselected', async () => {
  const fetch = vi.fn(async () => Response.json(loanThroughStage(4, [1, 2, 4])))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  const mounted = render(<LiveDemo />)
  await screen.findByRole('region', { name: 'Current step' })
  const viewerButtons = () => within(screen.getByRole('group', { name: 'Viewable by' }))
  expect(EVERY_VIEWER.split(',')).toContain('Lender')
  expect(viewerButtons().getByRole('button', { name: 'Lender' })).toHaveAttribute('aria-pressed', 'true')

  await user.click(viewerButtons().getByRole('button', { name: 'Lender' }))
  expect(await viewerButtons().findByRole('button', { name: 'Lender', pressed: false })).toBeInTheDocument()
  const withoutLender = DEFAULT_VIEWERS.filter((viewer) => viewer !== 'Lender')
  expect(fetch.mock.calls).toEqual([
    ['/api/live?view=' + EVERY_VIEWER],
    ['/api/live?view=' + viewParameter(withoutLender) + '&loan=1'],
  ])
  expect(sessionStorage.getItem('dvp-viewers')).toBe(withoutLender.join(','))

  mounted.unmount()
  sessionStorage.setItem('dvp-viewers', 'Lender')
  render(<LiveDemo />)
  await screen.findByRole('region', { name: 'Current step' })
  expect(fetch.mock.calls.at(-1)).toEqual(['/api/live?view=Lender'])
  const pressed = viewerButtons()
    .getAllByRole('button', { pressed: true })
    .map((button) => button.textContent)
  expect(pressed).toEqual(['Lender'])
})
