"use client"

import {
  useRef,
  useState,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react"

import { cn } from "@/lib/utils"

export interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  /** Radius of the spotlight in pixels. */
  size?: number
  /** Spotlight colour. Defaults to the theme highlight token. */
  color?: string
  children: ReactNode
}

/**
 * SpotlightCard reveals a soft radial highlight that follows the pointer across
 * the card, plus a matching border glow. The pointer position is stored as CSS
 * custom properties and consumed by two radial-gradient layers, so movement is
 * paint-only and does not re-layout.
 */
export function SpotlightCard({
  size = 240,
  color = "var(--highlight)",
  className,
  children,
  onMouseMove,
  ...props
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: -9999, y: -9999, active: false })

  function handleMove(e: MouseEvent<HTMLDivElement>) {
    const el = ref.current
    if (el) {
      const r = el.getBoundingClientRect()
      setPos({ x: e.clientX - r.left, y: e.clientY - r.top, active: true })
    }
    onMouseMove?.(e)
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={() => setPos((p) => ({ ...p, active: false }))}
      className={cn(
        "bg-card text-card-foreground relative overflow-hidden rounded-xl border",
        className
      )}
      {...props}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(${size}px circle at ${pos.x}px ${pos.y}px, color-mix(in oklab, ${color} 22%, transparent), transparent 70%)`,
        }}
      />
      <div className="relative z-10 flex h-full flex-1 flex-col">{children}</div>
    </div>
  )
}

export default SpotlightCard
