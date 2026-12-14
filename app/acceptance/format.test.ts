import { describe, expect, it } from 'vitest'
import { formatAmount } from '../src/domain'

describe('the display rule of HANDOFF.md section 2', () => {
  it('shows whole reais with no decimals', () => {
    expect(formatAmount(0)).toBe('0')
    expect(formatAmount(200_000)).toBe('2,000')
    expect(formatAmount(1_000_000)).toBe('10,000')
    expect(formatAmount(10_000_000)).toBe('100,000')
  })

  it('shows two decimals for the price and the amounts that come from it', () => {
    expect(formatAmount(1_009_174)).toBe('10,091.74')
    expect(formatAmount(509_174)).toBe('5,091.74')
    expect(formatAmount(8_990_826)).toBe('89,908.26')
    expect(formatAmount(1_009_105)).toBe('10,091.05')
  })
})
