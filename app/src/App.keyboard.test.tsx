import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'

const KEYS = ['{Enter}', '{ }'] as const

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

async function tabToward(
  user: ReturnType<typeof userEvent.setup>,
  target: HTMLElement,
  maxTabs = 40,
): Promise<{ reached: boolean }> {
  document.body.focus()
  for (let i = 0; i < maxTabs; i++) {
    await user.tab()
    if (document.activeElement === target) {
      return { reached: true }
    }
  }
  ;(document.activeElement as HTMLElement | null)?.blur()
  return { reached: false }
}

async function driveTo(user: ReturnType<typeof userEvent.setup>, target: number) {
  if (target >= 2) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (target >= 3) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (target >= 4) await user.click(phase2())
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
  if (target >= 9) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (target >= 10) {
    await user.click(next())
    await closeProveModal(user)
  }
  expect(nowBar().textContent).toContain(`Step ${target} / 10`)
}

describe.each(KEYS)('keyboard activation with %s', (key) => {
  it('activates the log toggle button (always enabled) and alternates its name', async () => {
    const user = userEvent.setup()
    render(<App />)
    const target = logToggle()
    const before = target.textContent
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(logToggle().textContent).not.toBe(before)
  })

  it('activates "Start again" (always enabled)', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeProveModal(user)
    const target = startAgain()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 1 / 10')
  })

  it('activates "Start again" from inside Phase 2', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 5)
    const target = startAgain()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 1 / 10')
  })

  it('activates "Next step" at its step-1 enabled point', async () => {
    const user = userEvent.setup()
    render(<App />)
    const target = next()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 2 / 10')
  })

  it('activates "Next step" at its step-4 enabled point, the Pledge', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 4)
    const target = next()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(nowBar().textContent).toContain('Step 5 / 10')
  })

  it('activates "Next step" at its step-5 enabled point, which shows step 6 and opens no proving modal', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 5)
    const target = next()
    expect(target).toBeEnabled()
    const beforeLog = logToggle().textContent
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(logToggle().textContent).toBe(beforeLog)
  })

  it('activates "Next step" at its step-6 enabled point, the Redeem', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 6)
    const target = next()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(nowBar().textContent).toContain('Step 7 / 10')
  })

  it('does nothing when "Next step" is disabled at step 3', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    const target = next()
    expect(target).toBeDisabled()
    const before = nowBar().textContent
    const beforeLog = logToggle().textContent
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(false)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)
    expect(logToggle().textContent).toBe(beforeLog)
  })

  it('does nothing when "Next step" is disabled at step 7', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 7)
    const target = next()
    expect(target).toBeDisabled()
    const before = nowBar().textContent
    const beforeLog = logToggle().textContent
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(false)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)
    expect(logToggle().textContent).toBe(beforeLog)
  })

  it('does nothing when "Next step" is disabled at step 10', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 10)
    const target = next()
    expect(target).toBeDisabled()
    const before = nowBar().textContent
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)
  })

  it('activates "Back" once it is enabled, restoring the previous step', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeProveModal(user)
    const target = back()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 1 / 10')
  })

  it('activates "Back" at step 6, restoring step 5', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 6)
    const target = back()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 5 / 10')
  })

  it('does nothing when "Back" is disabled at the start', async () => {
    const user = userEvent.setup()
    render(<App />)
    const target = back()
    expect(target).toBeDisabled()
    const before = nowBar().textContent
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(false)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)
  })

  it('activates the Phase 2 button at its step-3 enabled point', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    const target = phase2()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 4 / 10')
  })

  it('activates the Phase 2 button at its step-8 enabled point', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 8)
    const target = phase2()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 7 / 10')
  })

  it('does nothing when the Phase 2 button is disabled at the start, at steps 4 to 7, at step 9 or at step 10', async () => {
    const user = userEvent.setup()
    render(<App />)
    let target = phase2()
    expect(target).toBeDisabled()
    let before = nowBar().textContent
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    await user.click(phase2())
    target = phase2()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    target = phase2()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 5 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    target = phase2()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 6 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    target = phase2()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 7 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(phase3())
    await user.click(next())
    await closeProveModal(user)
    target = phase2()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 9 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    target = phase2()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 10 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)
  })

  it('activates the Phase 3 button at its step-7 enabled point', async () => {
    const user = userEvent.setup()
    render(<App />)
    await driveTo(user, 7)
    const target = phase3()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 8 / 10')
  })

  it('does nothing when the Phase 3 button is disabled at the start, at step 3, at step 8 or at step 10', async () => {
    const user = userEvent.setup()
    render(<App />)
    let target = phase3()
    expect(target).toBeDisabled()
    let before = nowBar().textContent
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    target = phase3()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 3 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(phase2())
    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await user.click(next())
    await closeProveModal(user)
    await user.click(phase3())
    target = phase3()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 8 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    target = phase3()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 10 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)
  })

  it('activates the Phase 1 button at its step-4 enabled point', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    await user.click(phase2())
    const target = phase1()
    expect(target).toBeEnabled()
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(nowBar().textContent).toContain('Step 3 / 10')
  })

  it('does nothing when the Phase 1 button is disabled at the start, at step 3, at step 5, at step 8 or at step 10', async () => {
    const user = userEvent.setup()
    render(<App />)
    let target = phase1()
    expect(target).toBeDisabled()
    let before = nowBar().textContent
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    target = phase1()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(phase2())
    await user.click(next())
    await closeProveModal(user)
    target = phase1()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 5 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await user.click(next())
    await closeProveModal(user)
    await user.click(phase3())
    target = phase1()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 8 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    target = phase1()
    expect(target).toBeDisabled()
    before = nowBar().textContent
    expect(before).toContain('Step 10 / 10')
    await tabToward(user, target)
    await user.keyboard(key)
    expect(nowBar().textContent).toBe(before)
  })

  it('activates the route switch (always enabled), toggling aria-checked', async () => {
    const user = userEvent.setup()
    render(<App />)
    const target = routeSwitch()
    expect(target.getAttribute('aria-checked')).toBe('true')
    const { reached } = await tabToward(user, target)
    expect(reached).toBe(true)
    await user.keyboard(key)
    expect(routeSwitch().getAttribute('aria-checked')).toBe('false')
  })
})
