"use client"

import * as React from "react"
import { flushSync } from "react-dom"

export type ThemeTransitionType = "circle" | "fade"

export interface ThemeTransitionOptions {
  /** `circle` reveals the new theme from the click point; `fade` cross-fades. Default `circle`. */
  type?: ThemeTransitionType
  /** Milliseconds. Default 500. */
  duration?: number
  /** CSS easing. Default `ease-in-out`. */
  easing?: string
}

/** Where a circle starts: a point, a pointer event, or an element's centre. */
export type ThemeTransitionOrigin =
  { x: number; y: number } | { clientX: number; clientY: number } | Element

export interface ThemeTransitionRun extends ThemeTransitionOptions {
  origin?: ThemeTransitionOrigin
}

interface ViewTransitionLike {
  ready: Promise<void>
  finished: Promise<void>
}
type DocumentWithTransitions = Document & {
  startViewTransition?: (
    update: () => void | Promise<void>
  ) => ViewTransitionLike
}

const STYLE_ID = "use-theme-transition-style"

function reducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

function point(origin: ThemeTransitionOrigin | undefined) {
  if (origin && "clientX" in origin)
    return { x: origin.clientX, y: origin.clientY }
  if (origin && "x" in origin) return { x: origin.x, y: origin.y }
  if (origin && "getBoundingClientRect" in origin) {
    const box = origin.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
}

/**
 * Change the theme with a View Transition: the new theme is revealed in a
 * growing circle (or cross-faded). When the browser has no View Transitions or
 * the person asked for reduced motion, `run` just calls your update at once.
 *
 * `update` must change the DOM synchronously (set state; it is wrapped in
 * `flushSync`) so the browser can capture the new look.
 *
 * @example
 * const { run, isSupported } = useThemeTransition()
 * <button onClick={(e) => run(() => setMode(next), { origin: e })}>Toggle</button>
 */
export function useThemeTransition(defaults: ThemeTransitionOptions = {}) {
  const [isSupported, setIsSupported] = React.useState(false)
  const [isTransitioning, setIsTransitioning] = React.useState(false)
  const defaultsRef = React.useRef(defaults)
  defaultsRef.current = defaults

  React.useEffect(() => {
    setIsSupported(
      typeof (document as DocumentWithTransitions).startViewTransition ===
        "function"
    )
  }, [])

  const run = React.useCallback(
    async (update: () => void, options: ThemeTransitionRun = {}) => {
      const doc = document as DocumentWithTransitions
      if (!doc.startViewTransition || reducedMotion()) {
        update()
        return false
      }
      const {
        type = "circle",
        duration = 500,
        easing = "ease-in-out",
      } = {
        ...defaultsRef.current,
        ...options,
      }
      // The default cross-fade fights a clip-path reveal, so switch it off for
      // the circle and only set its length for the fade.
      const style = document.createElement("style")
      style.id = STYLE_ID
      style.textContent =
        type === "circle"
          ? "::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}"
          : `::view-transition-group(root){animation-duration:${duration}ms;animation-timing-function:${easing}}`
      document.head.appendChild(style)
      setIsTransitioning(true)
      try {
        const transition = doc.startViewTransition(() => {
          flushSync(update)
        })
        if (type === "circle") {
          const { x, y } = point(options.origin)
          const radius = Math.hypot(
            Math.max(x, window.innerWidth - x),
            Math.max(y, window.innerHeight - y)
          )
          await transition.ready
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${radius}px at ${x}px ${y}px)`,
              ],
            },
            { duration, easing, pseudoElement: "::view-transition-new(root)" }
          )
        }
        await transition.finished
      } catch {
        // A skipped or interrupted transition has still applied the update.
      } finally {
        style.remove()
        setIsTransitioning(false)
      }
      return true
    },
    []
  )

  return { run, isSupported, isTransitioning }
}
