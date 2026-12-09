/**
 * Whether a key belongs to the field that has the focus (a slider's arrows, typed text), or to a
 * question over the window.
 */
export const inField = (e: KeyboardEvent) =>
  (e.target instanceof Element && e.target.matches('input, select, textarea')) ||
  document.querySelector('dialog[open]') !== null
