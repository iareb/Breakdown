// The layout settings the user can change, as text to keep and back. Only what differs from the
// defaults is written, so a default tuned in a later version reaches whoever never touched it.
// What is read is checked value by value: a wrong one falls back to its default.

import { DEFAULT_LAYOUT_OPTIONS, type LayoutOptions } from './layout.ts'
import type { Shot } from './script.ts'

export type Range = { min: number; max: number; step: number }

/** Millimetres. */
export const MARGIN: Range = { min: 4, max: 20, step: 1 }
export const GUTTER: Range = { min: 1, max: 10, step: 0.5 }
export const SHOT_WEIGHT: Range = { min: -2, max: 2, step: 1 }

export const SHOTS = Object.keys(DEFAULT_LAYOUT_OPTIONS.shotWeights) as Shot[]

/** A value on its range's steps; `null` when it isn't a number. */
export function inRange(value: unknown, { min, max, step }: Range): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.min(max, Math.max(min, min + Math.round((value - min) / step) * step))
}

/** What differs from the defaults, as JSON; `{}` when nothing does. */
export function writeSettings(options: LayoutOptions): string {
  const base = DEFAULT_LAYOUT_OPTIONS
  const weights = SHOTS.filter((s) => options.shotWeights[s] !== base.shotWeights[s])
  return JSON.stringify({
    ...(options.margin !== base.margin && { margin: options.margin }),
    ...(options.gutter !== base.gutter && { gutter: options.gutter }),
    ...(options.useShots !== base.useShots && { useShots: options.useShots }),
    ...(weights.length && {
      shotWeights: Object.fromEntries(weights.map((s) => [s, options.shotWeights[s]])),
    }),
  })
}

export const isDefault = (options: LayoutOptions) => writeSettings(options) === '{}'

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

/** The options written by `writeSettings`; the defaults for what is missing or not valid. */
export function readSettings(text: string | null): LayoutOptions {
  const base = DEFAULT_LAYOUT_OPTIONS
  let saved: Record<string, unknown> = {}
  try {
    saved = record(JSON.parse(text ?? '{}'))
  } catch {
    // Not JSON: as if nothing had been saved
  }
  const weights = record(saved.shotWeights)
  return {
    margin: inRange(saved.margin, MARGIN) ?? base.margin,
    gutter: inRange(saved.gutter, GUTTER) ?? base.gutter,
    useShots: typeof saved.useShots === 'boolean' ? saved.useShots : base.useShots,
    shotWeights: Object.fromEntries(
      SHOTS.map((s) => [s, inRange(weights[s], SHOT_WEIGHT) ?? base.shotWeights[s]]),
    ) as Record<Shot, number>,
  }
}
