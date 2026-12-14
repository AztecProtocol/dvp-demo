import { useLayoutEffect, useRef, useState } from 'react'

const LARGEST_SCALE = 1.5

export function useFitScale<T extends HTMLElement>(contentWidth: number, contentHeight: number, smallestScale: number) {
  const containerRef = useRef<T>(null)
  const [fit, setFit] = useState({ scale: 1, smallestHeight: contentHeight * smallestScale })

  useLayoutEffect(() => {
    const container = containerRef.current
    if (container === null || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const { clientWidth, clientHeight } = container
      if (clientWidth === 0 || clientHeight === 0) return
      const scaleThatFitsTheWidth = clientWidth / contentWidth
      const scaleThatFitsTheHeight = clientHeight / contentHeight
      const smallestScaleInThisWidth = Math.min(scaleThatFitsTheWidth, smallestScale)
      const scale = Math.min(
        scaleThatFitsTheWidth,
        Math.max(scaleThatFitsTheHeight, smallestScaleInThisWidth),
        LARGEST_SCALE,
      )
      const smallestHeight = Math.ceil(contentHeight * smallestScaleInThisWidth)
      setFit((previous) =>
        previous.scale === scale && previous.smallestHeight === smallestHeight ? previous : { scale, smallestHeight },
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [contentWidth, contentHeight, smallestScale])

  return { containerRef, scale: fit.scale, smallestHeight: fit.smallestHeight }
}
