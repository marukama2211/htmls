"use client"

import { useHotkeys, type Options } from "react-hotkeys-hook"

export type HotkeyOptions = Options

/**
 * Run `handler` when `keys` is pressed. `mod` means Cmd on Mac, Ctrl elsewhere.
 *
 * @example
 * useHotkey("mod+k", () => setOpen(true))
 */
export function useHotkey<T extends HTMLElement = HTMLElement>(
  keys: string | string[],
  handler: (event: KeyboardEvent) => void,
  options: HotkeyOptions = {}
) {
  return useHotkeys<T>(keys, (event) => handler(event), {
    preventDefault: true,
    ...options,
  })
}

const MAC_SYMBOLS: Record<string, string> = {
  mod: "⌘",
  meta: "⌘",
  cmd: "⌘",
  shift: "⇧",
  alt: "⌥",
  option: "⌥",
  ctrl: "⌃",
  control: "⌃",
  enter: "↵",
  escape: "⎋",
  esc: "⎋",
  backspace: "⌫",
  delete: "⌦",
  tab: "⇥",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
}

const PC_NAMES: Record<string, string> = {
  mod: "Ctrl",
  meta: "Win",
  cmd: "Win",
  alt: "Alt",
  option: "Alt",
  ctrl: "Ctrl",
  control: "Ctrl",
  shift: "Shift",
  enter: "Enter",
  escape: "Esc",
  esc: "Esc",
  backspace: "Backspace",
  delete: "Del",
  tab: "Tab",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
}

/**
 * Format a hotkey for display: "mod+shift+k" becomes "⌘⇧K" on Mac and
 * "Ctrl+Shift+K" elsewhere.
 */
export function formatHotkey(keys: string, platform?: "mac" | "pc"): string {
  const resolved =
    platform ??
    (typeof navigator !== "undefined" &&
    /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
      ? "mac"
      : "pc")
  const parts = keys.split("+").map((part) => part.trim().toLowerCase())
  const labels = parts.map((part) => {
    const named = (resolved === "mac" ? MAC_SYMBOLS : PC_NAMES)[part]
    if (named) return named
    return part.length === 1
      ? part.toUpperCase()
      : part[0].toUpperCase() + part.slice(1)
  })
  return resolved === "mac" ? labels.join("") : labels.join("+")
}
