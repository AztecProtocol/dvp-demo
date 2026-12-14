import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import './index.css'

describe('the Now bar stays pinned to the top of the viewport', () => {
  it('has position sticky (or fixed) and top 0 by computed style', () => {
    render(<App />)
    const nowBar = document.querySelector('[aria-label="Current step"]')
    expect(nowBar).not.toBeNull()
    const computed = getComputedStyle(nowBar as Element)
    expect(['sticky', 'fixed']).toContain(computed.position)
    expect(['0', '0px']).toContain(computed.top)
  })
})
