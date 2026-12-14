import { describe, expect, it } from 'vitest'
import { formatAmount } from './domain'

describe('formatAmount', () => {
  it('matches the exact pairs HANDOFF.md section 2 and decision 5 require', () => {
    expect(formatAmount(1)).toBe('0.01')
    expect(formatAmount(99_900)).toBe('999')
    expect(formatAmount(100_000)).toBe('1,000')
    expect(formatAmount(100_000_000)).toBe('1,000,000')
    expect(formatAmount(1_234_567_800)).toBe('12,345,678')
    expect(formatAmount(100.5)).toBe('1.01')
    expect(formatAmount(-1_009_174)).toBe('−10,091.74')
  })

  it('shows whole reais with no decimals', () => {
    expect(formatAmount(0)).toBe('0')
    expect(formatAmount(200_000)).toBe('2,000')
    expect(formatAmount(10_000_000)).toBe('100,000')
  })

  it('shows two decimals for every other amount', () => {
    expect(formatAmount(1_009_174)).toBe('10,091.74')
    expect(formatAmount(8_990_826)).toBe('89,908.26')
  })

  it('uses U+2212, not a hyphen, for a negative amount', () => {
    const result = formatAmount(-1_009_174)
    expect(result.charCodeAt(0)).toBe(0x2212)
    expect(result).not.toContain('-')
  })
})
