"use client"

import * as React from "react"

export interface DebouncedValueControls {
  /** True while a newer value is waiting for the delay to pass. */
  isPending: boolean
  /** Apply the latest value now instead of waiting (for example on Enter). */
  flush: () => void
}

/**
 * Follow `value`, but only after it has stopped changing for `delay` ms.
 *
 * Use it to keep a search box fast: bind the input to the live value and run
 * the query on the debounced one. The first value is returned immediately,
 * `flush` applies the latest value at once, and the timer is cleared on
 * unmount. A `delay` of 0 or less applies changes on the next render.
 *
 * @example
 * const [query, setQuery] = React.useState("")
 * const [debouncedQuery, { isPending }] = useDebouncedValue(query, 250)
 */
export function useDebouncedValue<T>(
  value: T,
  delay = 300
): [T, DebouncedValueControls] {
  const [debounced, setDebounced] = React.useState(value)
  const latest = React.useRef(value)
  latest.current = value

  React.useEffect(() => {
    if (Object.is(value, debounced)) return
    if (delay <= 0) {
      setDebounced(value)
      return
    }
    const timer = setTimeout(() => setDebounced(latest.current), delay)
    return () => clearTimeout(timer)
  }, [value, delay, debounced])

  const flush = React.useCallback(() => setDebounced(latest.current), [])

  return [debounced, { isPending: !Object.is(value, debounced), flush }]
}
