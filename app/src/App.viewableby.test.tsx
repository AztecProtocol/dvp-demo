import { render, screen, within, fireEvent, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, afterEach } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'
import { DEFAULT_VIEWERS, toggleViewer, type Viewer } from './domain'

const VIEWER_NAMES: readonly Viewer[] = ['Outsider', 'Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority']

afterEach(() => {
  cleanup()
})

function group(): HTMLElement {
  return screen.getByRole('group', { name: 'Viewable by' })
}

function viewerButton(name: Viewer): HTMLElement {
  return within(group()).getByRole('button', { name })
}

const VIEWERS_WITH_A_BUTTON_IN_PHASE_2_ONLY: readonly Viewer[] = ['Lender', 'Lending Authority']

const VIEWER_NAMES_OUTSIDE_PHASE_2: readonly Viewer[] = VIEWER_NAMES.filter(
  (name) => !VIEWERS_WITH_A_BUTTON_IN_PHASE_2_ONLY.includes(name),
)

function viewerNamesAtStep(n: number): readonly Viewer[] {
  return n >= 4 && n <= 7 ? VIEWER_NAMES : VIEWER_NAMES_OUTSIDE_PHASE_2
}

function shownButtons(): HTMLElement[] {
  return within(group()).getAllByRole('button')
}

function shownNames(): string[] {
  return shownButtons().map((button) => button.textContent ?? '')
}

function pressed(name: Viewer): boolean {
  return viewerButton(name).getAttribute('aria-pressed') === 'true'
}

function pressedSet(): Set<Viewer> {
  const names = shownButtons()
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent as Viewer)
  return new Set(names)
}

function selectEverythingThatHasAButton() {
  for (const name of DEFAULT_VIEWERS) {
    const button = within(group()).queryByRole('button', { name })
    if (button && button.getAttribute('aria-pressed') !== 'true') fireEvent.click(button)
  }
}

function nowBar() {
  return screen.getByRole('region', { name: 'Current step' })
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

function startAgain() {
  return screen.getByRole('button', { name: 'Start again' })
}

function logToggle() {
  return screen.getByRole('button', { name: /on-chain log/ })
}

function phase3() {
  return screen.getByRole('button', { name: /Phase 3/ })
}

const LAST_N = 10

async function forwardFrom(n: number, user: ReturnType<typeof userEvent.setup>) {
  if (n === 3) {
    await user.click(phase2())
  } else if (n === 7) {
    await user.click(phase3())
  } else {
    await user.click(next())
    await closeProveModal(user)
  }
}

async function runTo(targetN: number, user: ReturnType<typeof userEvent.setup>) {
  for (let n = 1; n < targetN; n++) await forwardFrom(n, user)
  expect(nowBar().textContent).toContain(`Step ${targetN} / 10`)
}

async function fullRun(user: ReturnType<typeof userEvent.setup>) {
  await runTo(LAST_N, user)
}

async function renderInPhase2(props: { initialViewers?: readonly Viewer[] } = {}) {
  const user = userEvent.setup()
  render(<App {...props} />)
  await runTo(4, user)
  expect(shownNames(), 'each of the eight buttons is on screen in Phase 2').toEqual([...VIEWER_NAMES])
  return user
}

describe('structure and initial state', () => {
  it('in Phase 2, renders a role=group "Viewable by" holding exactly eight buttons, in document order, named by a visible text node', async () => {
    await renderInPhase2()
    const g = group()
    const buttons = within(g).getAllByRole('button')
    expect(buttons).toHaveLength(8)
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Outsider',
      'Debtor',
      'SCD',
      'FIDC',
      'Lender',
      'CCB Authority',
      'Stablecoin Authority',
      'Lending Authority',
    ])

    const label = within(g).getByText('Viewable by')
    expect(label).toBeVisible()
    expect(g.getAttribute('aria-label')).toBeNull()
  })

  it('outside Phase 2 the group holds six buttons, without Lender and Lending Authority, at every step of a full run, of the Back walk and after Start again', async () => {
    const user = userEvent.setup()
    render(<App />)
    const expectTheButtonsOfStep = (n: number, where: string) => {
      expect(nowBar().textContent, where).toContain(`Step ${n} / 10`)
      expect(shownNames(), where).toEqual([...viewerNamesAtStep(n)])
      for (const name of VIEWERS_WITH_A_BUTTON_IN_PHASE_2_ONLY) {
        expect(within(group()).queryAllByRole('button', { name }), `${where}: ${name}`).toHaveLength(n >= 4 && n <= 7 ? 1 : 0)
      }
    }
    expect(VIEWER_NAMES_OUTSIDE_PHASE_2).toEqual(['Outsider', 'Debtor', 'SCD', 'FIDC', 'CCB Authority', 'Stablecoin Authority'])
    expectTheButtonsOfStep(1, 'at the start')
    for (let n = 1; n < LAST_N; n++) {
      await forwardFrom(n, user)
      expectTheButtonsOfStep(n + 1, `after the step forward from n=${n}`)
    }
    for (let n = LAST_N - 1; n >= 1; n--) {
      await user.click(back())
      expectTheButtonsOfStep(n, `after Back to n=${n}`)
    }
    await runTo(5, user)
    await user.click(startAgain())
    expectTheButtonsOfStep(1, 'after Start again')
  }, 30000)

  it('each button carries aria-pressed="true" or "false"; the four parties and the three authorities are pressed on a fresh, no-props mount', async () => {
    render(<App />)
    expect(pressedSet(), 'at step 1, each viewer that has a button is pressed').toEqual(
      new Set(['Debtor', 'SCD', 'FIDC', 'CCB Authority', 'Stablecoin Authority']),
    )
    await runTo(4, userEvent.setup())
    for (const name of VIEWER_NAMES) {
      expect(['true', 'false']).toContain(viewerButton(name).getAttribute('aria-pressed'))
    }
    expect(pressedSet()).toEqual(new Set(DEFAULT_VIEWERS))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority']))
    expect(pressed('Lender')).toBe(true)
    expect(pressed('Outsider')).toBe(false)
  })
})

describe('click rules match toggleViewer exactly', () => {
  it('clicking Outsider from the initial state leaves only Outsider pressed', async () => {
    await renderInPhase2()
    fireEvent.click(viewerButton('Outsider'))
    expect(pressedSet()).toEqual(new Set(['Outsider']))
  })

  it.each(['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority'] as const)(
    'clicking %s from the initial state unpresses only that one',
    async (viewer) => {
      await renderInPhase2()
      fireEvent.click(viewerButton(viewer))
      expect(pressedSet()).toEqual(new Set(DEFAULT_VIEWERS.filter((v) => v !== viewer)))
    },
  )

  it.each(['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority'] as const)(
    'clicking %s from Outsider leaves only that one pressed',
    async (viewer) => {
      await renderInPhase2({ initialViewers: ['Outsider'] })
      fireEvent.click(viewerButton(viewer))
      expect(pressedSet()).toEqual(new Set([viewer]))
    },
  )

  it('a two-click accumulating selection: Debtor then SCD leaves both pressed, Outsider and the three authorities unpressed', async () => {
    await renderInPhase2({ initialViewers: ['Outsider'] })
    fireEvent.click(viewerButton('Debtor'))
    fireEvent.click(viewerButton('SCD'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD']))
    expect(pressed('Outsider')).toBe(false)
    expect(pressed('Lender')).toBe(false)
    expect(pressed('CCB Authority')).toBe(false)
    expect(pressed('Stablecoin Authority')).toBe(false)
    expect(pressed('Lending Authority')).toBe(false)
  })

  it('a two-click accumulating selection: FIDC then Lender leaves both pressed, and a second click on FIDC leaves only the Lender', async () => {
    await renderInPhase2({ initialViewers: ['Outsider'] })
    fireEvent.click(viewerButton('FIDC'))
    fireEvent.click(viewerButton('Lender'))
    expect(pressedSet()).toEqual(new Set(['FIDC', 'Lender']))
    expect(pressed('Outsider')).toBe(false)
    fireEvent.click(viewerButton('FIDC'))
    expect(pressedSet()).toEqual(new Set(['Lender']))
  })

  it('from a two-party selection, clicking an already-pressed party leaves only the other pressed', async () => {
    await renderInPhase2({ initialViewers: ['Outsider'] })
    fireEvent.click(viewerButton('Debtor'))
    fireEvent.click(viewerButton('SCD'))
    fireEvent.click(viewerButton('Debtor'))
    expect(pressedSet()).toEqual(new Set(['SCD']))
  })

  it.each(['FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority'] as const)(
    'from a selection of only %s, clicking it again falls back to Outsider',
    async (viewer) => {
      await renderInPhase2({ initialViewers: ['Outsider'] })
      fireEvent.click(viewerButton(viewer))
      fireEvent.click(viewerButton(viewer))
      expect(pressedSet()).toEqual(new Set(['Outsider']))
    },
  )

  it('clicking Outsider from a multi-party selection clears the rest; an authority accumulates with the parties and toggles off on a second click', async () => {
    await renderInPhase2({ initialViewers: ['Outsider'] })
    fireEvent.click(viewerButton('Debtor'))
    fireEvent.click(viewerButton('SCD'))
    fireEvent.click(viewerButton('FIDC'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'FIDC']))
    fireEvent.click(viewerButton('Outsider'))
    expect(pressedSet()).toEqual(new Set(['Outsider']))

    fireEvent.click(viewerButton('Debtor'))
    fireEvent.click(viewerButton('SCD'))
    fireEvent.click(viewerButton('CCB Authority'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'CCB Authority']))
    fireEvent.click(viewerButton('Stablecoin Authority'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'CCB Authority', 'Stablecoin Authority']))
    fireEvent.click(viewerButton('CCB Authority'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'Stablecoin Authority']))
    fireEvent.click(viewerButton('Stablecoin Authority'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD']))

    fireEvent.click(viewerButton('Lender'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'Lender']))
    fireEvent.click(viewerButton('FIDC'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'FIDC', 'Lender']))
    fireEvent.click(viewerButton('Outsider'))
    expect(pressedSet()).toEqual(new Set(['Outsider']))
  })

  it('clicking Outsider from the both-authorities selection clears them', async () => {
    await renderInPhase2({ initialViewers: ['CCB Authority', 'Stablecoin Authority'] })
    fireEvent.click(viewerButton('Outsider'))
    expect(pressedSet()).toEqual(new Set(['Outsider']))
  })
})

describe('each click gives the pressed set that toggleViewer returns', () => {
  const SELECTIONS: Viewer[][] = [
    [...DEFAULT_VIEWERS],
    ['Outsider'],
    ['Debtor'],
    ['SCD'],
    ['FIDC'],
    ['CCB Authority'],
    ['Stablecoin Authority'],
    ['CCB Authority', 'Stablecoin Authority'],
    ['Debtor', 'SCD'],
    ['Debtor', 'FIDC'],
    ['SCD', 'FIDC'],
    ['Debtor', 'CCB Authority'],
    ['FIDC', 'Stablecoin Authority'],
    ['Debtor', 'SCD', 'FIDC'],
    ['Lender'],
    ['FIDC', 'Lender'],
    ['Debtor', 'Lender'],
    ['Lender', 'CCB Authority'],
    ['Lender', 'Stablecoin Authority'],
    ['Debtor', 'SCD', 'FIDC', 'Lender'],
    ['Lending Authority'],
    ['Lender', 'Lending Authority'],
    ['CCB Authority', 'Stablecoin Authority', 'Lending Authority'],
  ]

  it('for each of the 23 selections and each of the 8 buttons', async () => {
    await renderInPhase2()
    const buttons = Object.fromEntries(VIEWER_NAMES.map((name) => [name, viewerButton(name)])) as Record<
      Viewer,
      HTMLElement
    >
    function currentPressedSet(): Set<Viewer> {
      const pressed = new Set<Viewer>()
      for (const name of VIEWER_NAMES) {
        if (buttons[name].getAttribute('aria-pressed') === 'true') pressed.add(name)
      }
      return pressed
    }
    function select(selection: Viewer[]) {
      fireEvent.click(buttons.Outsider)
      for (const name of selection) {
        if (name !== 'Outsider') fireEvent.click(buttons[name])
      }
    }

    let transitions = 0
    for (const selection of SELECTIONS) {
      for (const clicked of VIEWER_NAMES) {
        select(selection)
        expect(currentPressedSet(), `selection ${selection.join('+')}`).toEqual(new Set(selection))
        fireEvent.click(buttons[clicked])
        expect(currentPressedSet(), `selection ${selection.join('+')}, click ${clicked}`).toEqual(
          new Set(toggleViewer(selection, clicked)),
        )
        transitions++
      }
    }
    expect(SELECTIONS).toHaveLength(23)
    expect(transitions).toBe(184)
  }, 60000)
})

describe('the live log drawer reflects the current selection', () => {
  it('after a full run with the drawer open, Outsider masks every entry and gets no call in the bar, and re-selecting the parties and the authorities restores them, with no reload/reset', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(logToggle())
    await fullRun(user)

    const heading = screen.getByRole('heading', { name: 'On-chain execution log' })
    const aside = heading.closest('aside')!
    const list = aside.querySelector('ol[aria-live="polite"]')!

    const beforeStep = nowBar().textContent
    const beforeCount = logToggle().textContent
    const beforeText = list.textContent

    await user.click(viewerButton('Outsider'))

    const rawOnchainCall = 'CCB.burn_private · Stablecoin.release_repayment'
    const noCallVisible = 'No call visible to the selected viewer'
    expect(beforeStep).toContain(rawOnchainCall)
    expect(nowBar().textContent).toBe(
      beforeStep
        ?.replace(rawOnchainCall, noCallVisible)
        .replace('On-chain · Nested in settle_maturity', 'On-chain'),
    )
    expect(nowBar().textContent).not.toContain('encrypted call')
    expect(logToggle().textContent).toBe(beforeCount)
    const entryButtons = Array.from(list.querySelectorAll('button'))
    expect(entryButtons.length).toBeGreaterThan(0)
    for (const b of entryButtons) {
      expect(b.textContent, `entry button: ${b.textContent}`).toContain('encrypted transaction')
    }
    expect(list.textContent).not.toBe(beforeText)
    expect(list.textContent).not.toContain('Settlement.settle_forward')
    expect(list.textContent).not.toContain('CCB.approve_mint')

    selectEverythingThatHasAButton()
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD', 'FIDC', 'CCB Authority', 'Stablecoin Authority']))
    expect(nowBar().textContent).toBe(beforeStep)
    expect(logToggle().textContent).toBe(beforeCount)
    expect(list.textContent).toBe(beforeText)
  }, 30000)

  it.each<[number, string, string]>([
    [5, 'CCB.hold · Stablecoin.draw_down', 'On-chain · Nested in pledge'],
    [7, 'Stablecoin.transfer_private_to_private · CCB.redeem', 'On-chain · Nested in redeem'],
  ])(
    'at step %i of Phase 2 with the drawer open, Outsider masks every entry and gets no call in the bar, the Lender reads the nested calls without their parent, and re-selecting everything restores them',
    async (n, rawOnchainCall, nestedHeading) => {
      const user = userEvent.setup()
      render(<App />)
      await user.click(logToggle())
      await runTo(n, user)

      const heading = screen.getByRole('heading', { name: 'On-chain execution log' })
      const aside = heading.closest('aside')!
      const list = aside.querySelector('ol[aria-live="polite"]')!

      const beforeStep = nowBar().textContent
      const beforeCount = logToggle().textContent
      const beforeText = list.textContent
      expect(beforeStep).toContain(rawOnchainCall)
      expect(beforeStep).toContain(nestedHeading)
      expect(beforeText).toContain(n === 5 ? 'Lending.pledge' : 'Lending.redeem')

      await user.click(viewerButton('Outsider'))
      const noCallVisible = 'No call visible to the selected viewer'
      expect(nowBar().textContent).toBe(beforeStep?.replace(rawOnchainCall, noCallVisible).replace(nestedHeading, 'On-chain'))
      expect(nowBar().textContent).not.toContain('encrypted call')
      expect(logToggle().textContent).toBe(beforeCount)
      const entryButtons = Array.from(list.querySelectorAll('button'))
      expect(entryButtons.length).toBeGreaterThan(0)
      for (const b of entryButtons) {
        expect(b.textContent, `entry button: ${b.textContent}`).toContain('encrypted transaction')
      }
      expect(list.textContent).not.toBe(beforeText)
      expect(list.textContent).not.toContain('Lending.pledge')
      expect(list.textContent).not.toContain('Lending.redeem')
      expect(list.textContent).not.toContain('CCB.hold')
      expect(list.textContent).not.toContain('CCB.redeem')

      await user.click(viewerButton('Lender'))
      expect(pressedSet()).toEqual(new Set(['Lender']))
      expect(nowBar().textContent).toBe(beforeStep?.replace(nestedHeading, 'On-chain'))
      expect(logToggle().textContent).toBe(beforeCount)
      expect(list.textContent).not.toContain('Lending.pledge')
      expect(list.textContent).not.toContain('Lending.redeem')
      expect(list.textContent).toContain('CCB.hold')

      selectEverythingThatHasAButton()
      expect(pressedSet()).toEqual(new Set(DEFAULT_VIEWERS))
      expect(nowBar().textContent).toBe(beforeStep)
      expect(logToggle().textContent).toBe(beforeCount)
      expect(list.textContent).toBe(beforeText)
    },
  )
})

describe('the optional `initialViewers` prop seeds the initial selection only', () => {
  it('mounting with initialViewers={["Outsider"]} renders Outsider pressed and the rest unpressed', () => {
    render(<App initialViewers={['Outsider']} />)
    expect(pressedSet()).toEqual(new Set(['Outsider']))
  })

  it('clicking a button after a non-default seed moves the selection away from the seed, exactly as toggleViewer says', () => {
    render(<App initialViewers={['Outsider']} />)
    fireEvent.click(viewerButton('Debtor'))
    expect(pressedSet()).toEqual(new Set(['Debtor']))
    fireEvent.click(viewerButton('SCD'))
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD']))
  })
})

describe('"Next step", "Back" and "Start again" leave the selection unchanged', () => {
  it('a full run forward, then Back, then Start again, never changes any button\'s aria-pressed', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor', 'SCD']} />)
    const before = pressedSet()

    await user.click(next())
    await closeProveModal(user)
    expect(pressedSet()).toEqual(before)

    await user.click(back())
    expect(pressedSet()).toEqual(before)

    for (let n = 1; n < LAST_N; n++) {
      await forwardFrom(n, user)
      expect(nowBar().textContent, `after the step forward from n=${n}`).toContain(`Step ${n + 1} / 10`)
      expect(pressedSet(), `after the step forward from n=${n}`).toEqual(before)
    }

    for (let n = LAST_N - 1; n >= 1; n--) {
      await user.click(back())
      expect(nowBar().textContent, `after Back to n=${n}`).toContain(`Step ${n} / 10`)
      expect(pressedSet(), `after Back to n=${n}`).toEqual(before)
    }

    await runTo(5, user)
    await user.click(startAgain())
    expect(nowBar().textContent).toContain('Step 1 / 10')
    expect(pressedSet()).toEqual(before)
  }, 30000)

  it('the Lender alone stays the selection through the pledge, the redeem, both phase buttons, Back and Start again', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Lender']} />)
    const pressedAtStep = (n: number) => new Set<Viewer>(n >= 4 && n <= 7 ? ['Lender'] : [])
    expect(pressedSet(), 'the Lender has no button at step 1').toEqual(pressedAtStep(1))

    for (let n = 1; n < LAST_N; n++) {
      await forwardFrom(n, user)
      expect(shownNames(), `after the step forward from n=${n}`).toEqual([...viewerNamesAtStep(n + 1)])
      expect(pressedSet(), `after the step forward from n=${n}`).toEqual(pressedAtStep(n + 1))
    }
    for (let n = LAST_N - 1; n >= 4; n--) {
      await user.click(back())
      expect(pressedSet(), `after Back to n=${n}`).toEqual(pressedAtStep(n))
    }
    expect(pressedSet(), 'the Lender is still the selection in Phase 2').toEqual(new Set(['Lender']))
    await user.click(startAgain())
    expect(pressedSet()).toEqual(pressedAtStep(1))
    await runTo(4, user)
    expect(pressedSet(), 'the Lender is still the selection after Start again').toEqual(new Set(['Lender']))
  }, 30000)

  it('a viewer that has no button keeps its selection: the two stay selected through Phase 1, and a change made in Phase 2 is kept through Phase 3', async () => {
    const user = userEvent.setup()
    render(<App />)
    fireEvent.click(viewerButton('Debtor'))
    expect(pressedSet()).toEqual(new Set(['SCD', 'FIDC', 'CCB Authority', 'Stablecoin Authority']))
    await runTo(4, user)
    expect(pressedSet(), 'Lender and Lending Authority are still selected in Phase 2').toEqual(
      new Set(DEFAULT_VIEWERS.filter((viewer) => viewer !== 'Debtor')),
    )
    fireEvent.click(viewerButton('Lender'))
    const inPhase2 = new Set(DEFAULT_VIEWERS.filter((viewer) => viewer !== 'Debtor' && viewer !== 'Lender'))
    expect(pressedSet()).toEqual(inPhase2)
    for (let n = 4; n < 8; n++) await forwardFrom(n, user)
    expect(nowBar().textContent).toContain('Step 8 / 10')
    expect(pressedSet()).toEqual(new Set(['SCD', 'FIDC', 'CCB Authority', 'Stablecoin Authority']))
    await user.click(back())
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(pressedSet(), 'back in Phase 2, the selection is the one made there').toEqual(inPhase2)
  }, 30000)

  it('Outsider at step 1 also clears the two viewers that have no button there', async () => {
    const user = userEvent.setup()
    render(<App />)
    fireEvent.click(viewerButton('Outsider'))
    fireEvent.click(viewerButton('Debtor'))
    expect(pressedSet()).toEqual(new Set(['Debtor']))
    await runTo(4, user)
    expect(pressedSet(), 'Lender and Lending Authority are not selected in Phase 2').toEqual(new Set(['Debtor']))
  })
})

describe('the selection does not change enablement or the step the page is on', () => {
  it.each(['Outsider', 'Debtor', 'SCD', 'FIDC', 'CCB Authority', 'Stablecoin Authority'] as const)(
    'with %s selected, the step number and the four controls\' enabled state at step 1 match the baseline',
    (viewer) => {
      render(<App />)
      fireEvent.click(viewerButton(viewer))
      expect(nowBar().textContent).toContain('Step 1 / 10')
      expect(next()).toBeEnabled()
      expect(back()).toBeDisabled()
    },
  )

  it.each(['Lender', 'Lending Authority'] as const)(
    'with %s clicked at step 4, the step number and the enabled state of "Next step" and "Back" stay the same',
    async (viewer) => {
      await renderInPhase2()
      fireEvent.click(viewerButton(viewer))
      expect(nowBar().textContent).toContain('Step 4 / 10')
      expect(next()).toBeEnabled()
      expect(back()).toBeEnabled()
    },
  )

  function controls() {
    const phaseButtons = within(screen.getByRole('group', { name: 'Phase' })).getAllByRole('button')
    return {
      step: nowBar().querySelector('[data-step-text]')?.textContent,
      phase: nowBar().querySelector('[data-phase-text]')?.textContent,
      next: !(next() as HTMLButtonElement).disabled,
      back: !(back() as HTMLButtonElement).disabled,
      phaseButtons: phaseButtons.map((b) => ({ name: b.textContent, enabled: !(b as HTMLButtonElement).disabled })),
    }
  }

  it('with each of the eight viewers alone, the step, the phase, "Next step", "Back" and the three phase buttons match the baseline at every step of a full run', async () => {
    const userBaseline = userEvent.setup()
    render(<App />)
    const baselineAtN: Record<number, ReturnType<typeof controls>> = { 1: controls() }
    for (let n = 2; n <= LAST_N; n++) {
      await forwardFrom(n - 1, userBaseline)
      baselineAtN[n] = controls()
    }
    cleanup()

    expect(baselineAtN[3].next, '"Next step" stops for the Phase 2 button').toBe(false)
    expect(baselineAtN[5].next, '"Next step" at step 5 offers the Redeem').toBe(true)
    expect(baselineAtN[7].next, '"Next step" stops for the Phase 3 button').toBe(false)
    expect(baselineAtN[10].next).toBe(false)
    expect(baselineAtN[3].phaseButtons[1]).toEqual({ name: 'Start Phase 2 · Collateralisation · steps 4–7', enabled: true })
    expect(baselineAtN[7].phaseButtons[2]).toEqual({ name: 'Start Phase 3 · Repayment at maturity · steps 8–10', enabled: true })
    expect(baselineAtN[8].phaseButtons[1]).toEqual({ name: 'Phase 2 · Collateralisation · steps 4–7 ✓', enabled: true })
    expect(baselineAtN[5].step).toBe('Step 5 / 10')
    expect(baselineAtN[5].phase).toBe('Phase 2 · Collateralisation')

    for (const viewer of VIEWER_NAMES) {
      const user = userEvent.setup()
      render(<App initialViewers={[viewer]} />)
      expect(controls(), `n=1 viewer=${viewer}`).toEqual(baselineAtN[1])
      for (let n = 2; n <= LAST_N; n++) {
        await forwardFrom(n - 1, user)
        expect(controls(), `n=${n} viewer=${viewer}`).toEqual(baselineAtN[n])
      }
      cleanup()
    }
  }, 60000)
})

describe('keyboard operability', () => {
  async function tabToward(
    user: ReturnType<typeof userEvent.setup>,
    target: HTMLElement,
    maxTabs = 60,
  ): Promise<boolean> {
    document.body.focus()
    for (let i = 0; i < maxTabs; i++) {
      await user.tab()
      if (document.activeElement === target) return true
    }
    return false
  }

  it.each(['{Enter}', '{ }'] as const)('at step 1, every one of the six buttons is reachable by Tab and activated by %s', async (key) => {
    const user = userEvent.setup()
    render(<App />)
    for (const name of VIEWER_NAMES_OUTSIDE_PHASE_2) {
      const target = viewerButton(name)
      const reached = await tabToward(user, target)
      expect(reached, `${name} reachable by Tab`).toBe(true)
      const before = pressedSet()
      await user.keyboard(key)
      const after = pressedSet()
      expect(after, `${name} activation via ${key}`).not.toEqual(before)
    }
  })

  it.each(['{Enter}', '{ }'] as const)('in Phase 2, every one of the eight buttons is reachable by Tab and activated by %s', async (key) => {
    const user = await renderInPhase2()
    for (const name of VIEWER_NAMES) {
      const target = viewerButton(name)
      const reached = await tabToward(user, target)
      expect(reached, `${name} reachable by Tab`).toBe(true)
      const before = pressedSet()
      await user.keyboard(key)
      const after = pressedSet()
      expect(after, `${name} activation via ${key}`).not.toEqual(before)
    }
  })
})

describe('degenerate `initialViewers` seeds', () => {
  it('initialViewers={[]}: all six unpressed at step 1 and all eight unpressed in Phase 2, no error', async () => {
    render(<App initialViewers={[]} />)
    expect(pressedSet()).toEqual(new Set())
    expect(shownNames()).toEqual([...VIEWER_NAMES_OUTSIDE_PHASE_2])
    await runTo(4, userEvent.setup())
    expect(pressedSet()).toEqual(new Set())
    for (const name of VIEWER_NAMES) {
      expect(['true', 'false']).toContain(viewerButton(name).getAttribute('aria-pressed'))
    }
  })

  it('initialViewers={["Debtor","Debtor"]}: only Debtor pressed', () => {
    render(<App initialViewers={['Debtor', 'Debtor']} />)
    expect(pressedSet()).toEqual(new Set(['Debtor']))
  })

  it('initialViewers={["Debtor","SCD"]}: both pressed, the other six not', () => {
    render(<App initialViewers={['Debtor', 'SCD']} />)
    expect(pressedSet()).toEqual(new Set(['Debtor', 'SCD']))
  })

  it('initialViewers={["Lender"]}: no button pressed at step 1, and only the Lender pressed in Phase 2', async () => {
    render(<App initialViewers={['Lender']} />)
    expect(pressedSet()).toEqual(new Set())
    expect(shownNames()).toEqual([...VIEWER_NAMES_OUTSIDE_PHASE_2])
    await runTo(4, userEvent.setup())
    expect(pressedSet()).toEqual(new Set(['Lender']))
  })

  it('from each of those four seeds, clicking any button in Phase 2 matches toggleViewer', async () => {
    const seeds: (readonly Viewer[])[] = [[], ['Debtor', 'Debtor'], ['Debtor', 'SCD'], ['Lender']]
    for (const seed of seeds) {
      for (const clicked of VIEWER_NAMES) {
        cleanup()
        await renderInPhase2({ initialViewers: seed })
        fireEvent.click(viewerButton(clicked))
        const expected = toggleViewer(seed, clicked)
        expect(pressedSet(), `seed ${JSON.stringify(seed)} + click ${clicked}`).toEqual(new Set(expected))
      }
    }
  }, 120000)
})

describe('two mounts in one document move independently', () => {
  it('clicking Debtor in the first instance leaves the second at the initial state', () => {
    const { container: containerA } = render(<App />)
    const { container: containerB } = render(<App />)

    const groupA = within(containerA).getByRole('group', { name: 'Viewable by' })
    const groupB = within(containerB).getByRole('group', { name: 'Viewable by' })

    fireEvent.click(within(groupA).getByRole('button', { name: 'Debtor' }))

    expect(within(groupA).getByRole('button', { name: 'Debtor' }).getAttribute('aria-pressed')).toBe('false')
    expect(within(groupA).getByRole('button', { name: 'CCB Authority' }).getAttribute('aria-pressed')).toBe('true')

    expect(within(groupB).getByRole('button', { name: 'Debtor' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(groupB).getByRole('button', { name: 'CCB Authority' }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(within(groupB).getByRole('button', { name: 'SCD' }))
    expect(within(groupB).getByRole('button', { name: 'SCD' }).getAttribute('aria-pressed')).toBe('false')
    expect(within(groupA).getByRole('button', { name: 'SCD' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(groupA).getByRole('button', { name: 'Debtor' }).getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(within(groupA).getByRole('button', { name: 'FIDC' }))
    expect(within(groupA).getByRole('button', { name: 'FIDC' }).getAttribute('aria-pressed')).toBe('false')
    expect(within(groupB).getByRole('button', { name: 'FIDC' }).getAttribute('aria-pressed')).toBe('true')
    for (const groupEl of [groupA, groupB]) {
      expect(within(groupEl).queryByRole('button', { name: 'Lender' })).toBeNull()
      expect(within(groupEl).queryByRole('button', { name: 'Lending Authority' })).toBeNull()
    }
  })
})
