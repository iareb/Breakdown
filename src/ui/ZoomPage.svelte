<script lang="ts">
  // A page in its viewport, with zoom and pan: Ctrl+wheel or a pinch zooms around the pointer, the
  // wheel and a drag move a zoomed page, a double click zooms in and back. The page is an SVG, so
  // it stays sharp at any zoom.
  import {
    clampView,
    FIT_VIEW,
    MAX_ZOOM,
    panView,
    shownSize,
    zoomAround,
    zoomView,
    type View,
  } from '../core/view.ts'
  import { strings } from '../strings.ts'
  import { inField } from './keys.ts'
  import SheetView from './SheetView.svelte'
  import type { Sheet } from './sheets.ts'

  let { sheet }: { sheet: Sheet } = $props()

  const s = strings.pageView
  /** Left around the fitted page, px. */
  const ROOM = 12
  const STEP = 1.25
  const DOUBLE_CLICK_ZOOM = 2.5

  let box: HTMLElement | undefined = $state()
  let width = $state(0)
  let height = $state(0)
  let wanted: View = $state.raw(FIT_VIEW)
  let dragging = $state(false)

  const viewport = $derived({ width, height })
  const fit = $derived.by(() => {
    const scale = Math.max(
      0.1,
      Math.min((width - 2 * ROOM) / sheet.w, (height - 2 * ROOM) / sheet.h),
    )
    return { width: sheet.w * scale, height: sheet.h * scale }
  })
  const shown = $derived(shownSize(fit, wanted.zoom))
  // Clamped again here: the window may have changed size since the view was set
  const view = $derived(clampView(wanted, shown, viewport))

  const point = (e: MouseEvent) => {
    const r = box!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const zoomAt = (factor: number, at: { x: number; y: number }) =>
    (wanted = zoomAround(view, factor, at, fit, viewport))
  const pan = (dx: number, dy: number) => (wanted = panView(view, dx, dy, shown, viewport))
  const step = (factor: number) => (wanted = zoomView(view, factor))

  function onwheel(e: WheelEvent) {
    // Always: the webview would zoom the whole interface with Ctrl+wheel
    e.preventDefault()
    // A trackpad pinch arrives as Ctrl+wheel with small deltas, a wheel notch as about 100
    if (e.ctrlKey) zoomAt(Math.exp(-Math.max(-25, Math.min(25, e.deltaY)) * 0.01), point(e))
    else if (e.shiftKey && !e.deltaX) pan(e.deltaY, 0)
    else pan(e.deltaX, e.deltaY)
  }

  function ondblclick(e: MouseEvent) {
    if (view.zoom > 1) wanted = FIT_VIEW
    else zoomAt(DOUBLE_CLICK_ZOOM, point(e))
  }

  /** The pointers held down on the page, at most two: one drags, two pinch. */
  const held: { id: number; x: number; y: number }[] = []

  function onpointerdown(e: PointerEvent) {
    if (e.button !== 0 || held.length === 2) return
    box!.setPointerCapture(e.pointerId)
    held.push({ id: e.pointerId, ...point(e) })
    dragging = true
  }

  function onpointermove(e: PointerEvent) {
    const pointer = held.find((p) => p.id === e.pointerId)
    if (!pointer) return
    const span = () => {
      const [a, b] = [held[0]!, held[held.length - 1]!]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, length: Math.hypot(a.x - b.x, a.y - b.y) }
    }
    const before = span()
    Object.assign(pointer, point(e))
    const after = span()
    if (before.length > 0 && after.length > 0) zoomAt(after.length / before.length, before)
    pan(before.x - after.x, before.y - after.y)
  }

  function onpointerend(e: PointerEvent) {
    const i = held.findIndex((p) => p.id === e.pointerId)
    if (i >= 0) held.splice(i, 1)
    dragging = held.length > 0
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.altKey || e.metaKey || inField(e)) return
    if (e.key === '+' || e.key === '=') step(STEP)
    else if (e.key === '-') step(1 / STEP)
    else if (e.key === '0') wanted = FIT_VIEW
    else return
    // With Ctrl too, or the webview would zoom the whole interface
    e.preventDefault()
  }
</script>

<svelte:window {onkeydown} />

<div class="zoom">
  <!-- Keyboard users zoom with the buttons or with + − 0 -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="viewport"
    class:zoomed={view.zoom > 1}
    class:dragging
    bind:this={box}
    bind:clientWidth={width}
    bind:clientHeight={height}
    {onwheel}
    {ondblclick}
    {onpointerdown}
    {onpointermove}
    onpointerup={onpointerend}
    onpointercancel={onpointerend}
  >
    <div
      class="page"
      style:width="{shown.width}px"
      style:left="{width / 2 - view.cx * shown.width}px"
      style:top="{height / 2 - view.cy * shown.height}px"
    >
      <SheetView {sheet} />
    </div>
  </div>
  <div class="controls">
    <button aria-label={s.zoomOut} disabled={view.zoom <= 1} onclick={() => step(1 / STEP)}>
      −
    </button>
    <output>{s.zoom(view.zoom)}</output>
    <button aria-label={s.zoomIn} disabled={view.zoom >= MAX_ZOOM} onclick={() => step(STEP)}>
      +
    </button>
    <button disabled={view.zoom === 1} onclick={() => (wanted = FIT_VIEW)}>{s.fit}</button>
  </div>
</div>

<style>
  .zoom {
    position: relative;
    height: 100%;
  }

  .viewport {
    position: relative;
    height: 100%;
    overflow: hidden;
    border-radius: 8px;
    background: rgb(0 0 0 / 0.25);
    touch-action: none;
    user-select: none;
  }

  .viewport.zoomed {
    cursor: grab;
  }

  .viewport.zoomed.dragging {
    cursor: grabbing;
  }

  .page {
    position: absolute;
  }

  .controls {
    position: absolute;
    right: 10px;
    bottom: 10px;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--card);
    font-size: 13px;
  }

  .controls button {
    padding: 2px 10px;
  }

  output {
    min-width: 44px;
    text-align: center;
  }
</style>
