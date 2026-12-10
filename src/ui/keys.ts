/** The keys that move a slider. Any other one, such as Ctrl+Z after moving it, is the page's. */
const SLIDER = /^(Arrow|Page|Home$|End$)/

/**
 * Whether a key belongs to the field that has the focus (a slider's arrows, typed text), or to a
 * question over the window.
 */
export function inField(e: KeyboardEvent): boolean {
  if (document.querySelector('dialog[open]')) return true
  if (!(e.target instanceof Element)) return false
  if (e.target.matches('input[type="range"]')) return SLIDER.test(e.key)
  return e.target.matches('input:not([type="checkbox"]), select, textarea')
}
