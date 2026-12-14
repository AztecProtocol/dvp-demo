import { screen, within } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'

export async function closeProveModal(user: ReturnType<typeof userEvent.setup>) {
  const dialog = screen.queryByRole('dialog')
  if (dialog) {
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
  }
}
