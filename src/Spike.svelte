<script lang="ts">
  // Spike `touch-editing` (throwaway): drag panel borders and balloons with a finger on a page
  // that also zooms with two fingers and pans with one. Gutter's view module does the zoom.
  // Everything a test needs to check is exposed on `window.spike`.
  import { onMount } from 'svelte'
  import { FIT_VIEW, panView, shownSize, zoomAround, type Size, type View } from './spike/view'

  // ---- the page, in millimetres ----
  const PAGE = { w: 210, h: 297 }
  const MARGIN = 10
  const GUTTER = 4
  const MIN_PANEL = 15

  type Leaf = { panel: number }
  type Split = { dir: 'rows' | 'cols'; sizes: number[]; kids: Tree[] }
  type Tree = Leaf | Split
  type Box = { x: number; y: number; w: number; h: number }
  type Divider = { id: string; node: Split; i: number; box: Box; along: 'x' | 'y'; pos: number }
  type Balloon = { id: string; cx: number; cy: number; rx: number; ry: number }

  const startTree = (): Split => ({
    dir: 'rows',
    sizes: [0.3, 0.4, 0.3],
    kids: [
      { panel: 1 },
      { dir: 'cols', sizes: [0.5, 0.5], kids: [{ panel: 2 }, { panel: 3 }] },
      { dir: 'cols', sizes: [0.35, 0.65], kids: [{ panel: 4 }, { panel: 5 }] },
    ],
  })
  const startBalloons = (): Balloon[] => [
    { id: 'b1', cx: 60, cy: 40, rx: 22, ry: 10 },
    { id: 'b2', cx: 150, cy: 150, rx: 18, ry: 9 },
  ]

  let tree = $state<Split>(startTree())
  let balloons = $state<Balloon[]>(startBalloons())
  let selected = $state(0)

  /** Panels and dividers of the tree, laid out in the page. */
  function layout(t: Split) {
    const panels: { n: number; box: Box }[] = []
    const dividers: Divider[] = []
    const walk = (node: Tree, box: Box, path: string) => {
      if ('panel' in node) {
        panels.push({ n: node.panel, box })
        return
      }
      const rows = node.dir === 'rows'
      const total = (rows ? box.h : box.w) - GUTTER * (node.kids.length - 1)
      let at = rows ? box.y : box.x
      node.kids.forEach((kid, i) => {
        const len = node.sizes[i] * total
        const kidBox = rows
          ? { x: box.x, y: at, w: box.w, h: len }
          : { x: at, y: box.y, w: len, h: box.h }
        walk(kid, kidBox, `${path}.${i}`)
        at += len
        if (i < node.kids.length - 1) {
          dividers.push({
            id: `${path}/${i}`,
            node,
            i,
            box,
            along: rows ? 'y' : 'x',
            pos: at + GUTTER / 2,
          })
          at += GUTTER
        }
      })
    }
    walk(t, { x: MARGIN, y: MARGIN, w: PAGE.w - 2 * MARGIN, h: PAGE.h - 2 * MARGIN }, 'r')
    return { panels, dividers }
  }
  const laid = $derived(layout(tree))

  // ---- the view: Gutter's zoom and pan, in CSS pixels ----
  let viewport = $state<Size>({ width: 360, height: 640 })
  let view = $state<View>(FIT_VIEW)
  /** Touch area of a divider, across it, in CSS pixels whatever the zoom. */
  let hitPx = $state(32)
  let snap = $state(false)
  /** Cancel touchstart on the page (Gutter's fix); off only to show the problem. */
  let keepTouches = true

  const fit = $derived.by<Size>(() => {
    const room = { width: viewport.width - 16, height: viewport.height - 16 }
    const scale = Math.min(room.width / PAGE.w, room.height / PAGE.h)
    return { width: PAGE.w * scale, height: PAGE.h * scale }
  })
  const shown = $derived(shownSize(fit, view.zoom))
  const origin = $derived({
    x:
      shown.width <= viewport.width
        ? (viewport.width - shown.width) / 2
        : viewport.width / 2 - view.cx * shown.width,
    y:
      shown.height <= viewport.height
        ? (viewport.height - shown.height) / 2
        : viewport.height / 2 - view.cy * shown.height,
  })
  const pxPerMm = $derived(shown.width / PAGE.w)

  let area: HTMLDivElement
  const local = (e: { clientX: number; clientY: number }) => {
    const r = area.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const toPage = (p: { x: number; y: number }) => ({
    x: (p.x - origin.x) / pxPerMm,
    y: (p.y - origin.y) / pxPerMm,
  })

  // ---- gestures ----
  type Gesture =
    | { kind: 'none' }
    | { kind: 'divider'; d: Divider; start: number; startSizes: number[]; pointer: number }
    | {
        kind: 'balloon'
        b: Balloon
        startX: number
        startY: number
        cx: number
        cy: number
        pointer: number
      }
    | {
        kind: 'pan'
        last: { x: number; y: number }
        moved: number
        downAt: number
        pointer: number
      }
    | { kind: 'pinch'; dist: number; mid: { x: number; y: number } }
    | { kind: 'done' } // a pinch ended with a finger still down: ignore it until it lifts
  let gesture: Gesture = { kind: 'none' }
  // the fingers down: not shown, so not reactive
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const pointers = new Map<number, { x: number; y: number }>()
  let mode = $state('idle')
  let snapshot: { tree: Split; balloons: Balloon[] } | null = null

  /** What the tests read after each gesture. */
  const stats = {
    gestures: [] as Record<string, unknown>[],
    frames: 0,
    maxGap: 0,
    lastFrame: 0,
    latency: [] as number[],
    pendingEvent: 0,
  }
  function note(entry: Record<string, unknown>) {
    stats.gestures.push({ t: Math.round(performance.now()), ...entry })
    if (stats.gestures.length > 200) stats.gestures.shift()
  }

  function frame(now: number) {
    if (mode !== 'idle') {
      stats.frames++
      if (stats.lastFrame) stats.maxGap = Math.max(stats.maxGap, now - stats.lastFrame)
      if (stats.pendingEvent) {
        stats.latency.push(now - stats.pendingEvent)
        stats.pendingEvent = 0
      }
    }
    stats.lastFrame = now
    requestAnimationFrame(frame)
  }

  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

  function begin(kind: string) {
    mode = kind
    stats.frames = 0
    stats.maxGap = 0
    stats.latency = []
  }

  function end(extra: Record<string, unknown> = {}) {
    const lat = stats.latency
    note({
      gesture: mode,
      frames: stats.frames,
      maxFrameGapMs: +stats.maxGap.toFixed(1),
      meanLatencyMs: lat.length ? +(lat.reduce((a, b) => a + b, 0) / lat.length).toFixed(1) : null,
      ...extra,
    })
    mode = 'idle'
  }

  /** The divider whose touch area holds the point, the nearest if several. */
  function dividerAt(p: { x: number; y: number }) {
    const half = hitPx / pxPerMm / 2
    let best: Divider | null = null
    let bestDist = Infinity
    for (const d of laid.dividers) {
      const inside =
        d.along === 'y'
          ? p.x >= d.box.x && p.x <= d.box.x + d.box.w
          : p.y >= d.box.y && p.y <= d.box.y + d.box.h
      const dist = Math.abs((d.along === 'y' ? p.y : p.x) - d.pos)
      if (inside && dist <= half && dist < bestDist) {
        best = d
        bestDist = dist
      }
    }
    return best
  }

  function balloonAt(p: { x: number; y: number }) {
    const pad = 8 / pxPerMm // a little room around the outline
    return [...balloons].reverse().find((b) => {
      const dx = (p.x - b.cx) / (b.rx + pad)
      const dy = (p.y - b.cy) / (b.ry + pad)
      return dx * dx + dy * dy <= 1
    })
  }

  function onDown(e: PointerEvent) {
    try {
      area.setPointerCapture(e.pointerId)
    } catch {
      // a synthetic pointer (DevTools, tests) cannot be captured; real ones can
    }
    const p = local(e)
    pointers.set(e.pointerId, p)
    note({
      event: 'down',
      id: e.pointerId,
      type: e.pointerType,
      clientX: e.clientX,
      clientY: e.clientY,
    })
    if (pointers.size === 2) {
      // A second finger: whatever the first was doing is undone, and this is a zoom
      if (gesture.kind === 'divider' || gesture.kind === 'balloon') {
        if (snapshot) {
          tree = snapshot.tree
          balloons = snapshot.balloons
        }
        end({ cancelled: 'second finger' })
      } else if (mode !== 'idle') end()
      const [a, b] = [...pointers.values()]
      gesture = {
        kind: 'pinch',
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      }
      begin('pinch')
      return
    }
    if (pointers.size > 2 || gesture.kind === 'done') return
    snapshot = { tree: clone(tree), balloons: clone(balloons) }
    const q = toPage(p)
    const b = balloonAt(q)
    if (b) {
      gesture = {
        kind: 'balloon',
        b,
        startX: p.x,
        startY: p.y,
        cx: b.cx,
        cy: b.cy,
        pointer: e.pointerId,
      }
      begin('balloon')
      return
    }
    const d = dividerAt(q)
    if (d) {
      gesture = {
        kind: 'divider',
        d,
        start: d.along === 'y' ? p.y : p.x,
        startSizes: [...d.node.sizes],
        pointer: e.pointerId,
      }
      begin('divider')
      return
    }
    gesture = { kind: 'pan', last: p, moved: 0, downAt: performance.now(), pointer: e.pointerId }
    begin('pan')
  }

  function onMove(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return
    const p = local(e)
    pointers.set(e.pointerId, p)
    stats.pendingEvent ||= e.timeStamp
    const g = gesture
    if (g.kind === 'pinch' && pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      let v = zoomAround(view, dist / g.dist, mid, fit, viewport)
      v = panView(v, g.mid.x - mid.x, g.mid.y - mid.y, shownSize(fit, v.zoom), viewport)
      view = v
      g.dist = dist
      g.mid = mid
    } else if (g.kind === 'divider' && e.pointerId === g.pointer) {
      moveDivider(g, (g.d.along === 'y' ? p.y : p.x) - g.start)
    } else if (g.kind === 'balloon' && e.pointerId === g.pointer) {
      const b = balloons.find((x) => x.id === g.b.id)!
      b.cx = Math.min(Math.max(g.cx + (p.x - g.startX) / pxPerMm, b.rx), PAGE.w - b.rx)
      b.cy = Math.min(Math.max(g.cy + (p.y - g.startY) / pxPerMm, b.ry), PAGE.h - b.ry)
    } else if (g.kind === 'pan' && e.pointerId === g.pointer) {
      g.moved += Math.hypot(p.x - g.last.x, p.y - g.last.y)
      view = panView(view, g.last.x - p.x, g.last.y - p.y, shown, viewport)
      g.last = p
    }
  }

  function moveDivider(g: Extract<Gesture, { kind: 'divider' }>, deltaPx: number) {
    const node = findNode(tree, g.d.id)
    const rows = node.dir === 'rows'
    const total = (rows ? g.d.box.h : g.d.box.w) - GUTTER * (node.kids.length - 1)
    const min = MIN_PANEL / total
    let f = deltaPx / pxPerMm / total
    const a = g.startSizes[g.d.i]
    const b = g.startSizes[g.d.i + 1]
    f = Math.min(Math.max(f, min - a), b - min)
    if (snap) {
      // the border snaps to halves and thirds of the pair it sits between
      const share = (a + f) / (a + b)
      for (const s of [1 / 3, 1 / 2, 2 / 3]) {
        if (Math.abs(share - s) * (a + b) * total < 2) f = s * (a + b) - a
      }
    }
    node.sizes[g.d.i] = a + f
    node.sizes[g.d.i + 1] = b - f
  }

  function findNode(t: Split, id: string): Split {
    const path = id.split('/')[0].split('.').slice(1).map(Number)
    let node: Split = t
    for (const i of path) node = node.kids[i] as Split
    return node
  }

  function onUp(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return
    // the finger's last position counts, in case no move reported it
    if (e.type === 'pointerup') onMove(e)
    pointers.delete(e.pointerId)
    note({
      event: e.type === 'pointercancel' ? 'cancel' : 'up',
      id: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
    })
    const g = gesture
    if (g.kind === 'pinch') {
      end({ zoom: +view.zoom.toFixed(3) })
      gesture = pointers.size ? { kind: 'done' } : { kind: 'none' }
      return
    }
    if (pointers.size) return
    if (g.kind === 'divider') {
      const node = findNode(tree, g.d.id)
      end({ divider: g.d.id, from: g.startSizes, to: [...node.sizes] })
    } else if (g.kind === 'balloon') {
      const b = balloons.find((x) => x.id === g.b.id)!
      end({ balloon: b.id, cx: +b.cx.toFixed(3), cy: +b.cy.toFixed(3) })
    } else if (g.kind === 'pan') {
      const tap = g.moved < 10 && performance.now() - g.downAt < 500
      if (tap) {
        const q = toPage(local(e))
        selected =
          laid.panels.find(
            (x) =>
              q.x >= x.box.x &&
              q.x <= x.box.x + x.box.w &&
              q.y >= x.box.y &&
              q.y <= x.box.y + x.box.h,
          )?.n ?? 0
      }
      end({ tap, selected, moved: +g.moved.toFixed(1) })
    }
    gesture = { kind: 'none' }
  }

  /** Where things are on screen, in CSS pixels of the window, for the tests. */
  function where() {
    const r = area.getBoundingClientRect()
    const scr = (x: number, y: number) => ({
      x: +(r.left + origin.x + x * pxPerMm).toFixed(2),
      y: +(r.top + origin.y + y * pxPerMm).toFixed(2),
    })
    return {
      dpr: devicePixelRatio,
      origin: { x: +(r.left + origin.x).toFixed(2), y: +(r.top + origin.y).toFixed(2) },
      keepTouches,
      viewport: { ...viewport },
      view: { ...view },
      pxPerMm: +pxPerMm.toFixed(4),
      hitPx,
      snap,
      mode,
      selected,
      dividers: laid.dividers.map((d) => {
        const mid =
          d.along === 'y' ? scr(d.box.x + d.box.w / 2, d.pos) : scr(d.pos, d.box.y + d.box.h / 2)
        return {
          id: d.id,
          along: d.along,
          pos: +d.pos.toFixed(4),
          sizes: [...d.node.sizes],
          screen: mid,
        }
      }),
      balloons: balloons.map((b) => ({ id: b.id, cx: b.cx, cy: b.cy, screen: scr(b.cx, b.cy) })),
      panels: laid.panels.map((x) => ({
        n: x.n,
        screen: scr(x.box.x + x.box.w / 2, x.box.y + x.box.h / 2),
      })),
    }
  }

  function reset() {
    tree = startTree()
    balloons = startBalloons()
    view = FIT_VIEW
    selected = 0
    gesture = { kind: 'none' }
    pointers.clear()
    stats.gestures = []
    mode = 'idle'
  }

  onMount(() => {
    const ro = new ResizeObserver(() => {
      viewport = { width: area.clientWidth, height: area.clientHeight }
    })
    ro.observe(area)
    // As in Gutter (keepTouches): touch-action alone is not enough on Android, the webview
    // still starts gestures of its own. A cancelled touchstart stops them; pointer events arrive.
    const keep = (e: TouchEvent) => {
      if (keepTouches && e.cancelable) e.preventDefault()
    }
    area.addEventListener('touchstart', keep, { passive: false })
    requestAnimationFrame(frame)
    Object.assign(window, {
      spike: {
        where,
        reset,
        stats,
        setHit: (px: number) => (hitPx = px),
        setSnap: (on: boolean) => (snap = on),
        setView: (v: View) => (view = v),
        setKeepTouches: (on: boolean) => (keepTouches = on),
      },
    })
    return () => ro.disconnect()
  })
</script>

<div class="root">
  <div class="bar">
    <b>touch-editing</b>
    <span>{mode}</span>
    <span>zoom {view.zoom.toFixed(2)}</span>
    <span>{selected ? `panel ${selected}` : ''}</span>
    <select bind:value={hitPx}>
      <option value={24}>hit 24 px</option>
      <option value={32}>hit 32 px</option>
      <option value={48}>hit 48 px</option>
    </select>
    <label><input type="checkbox" bind:checked={snap} /> snap</label>
    <button onclick={reset}>Reset</button>
  </div>

  <div
    class="area"
    bind:this={area}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onUp}
    oncontextmenu={(e) => e.preventDefault()}
    role="application"
  >
    <svg
      style:left="{origin.x}px"
      style:top="{origin.y}px"
      width={shown.width}
      height={shown.height}
      viewBox="0 0 {PAGE.w} {PAGE.h}"
    >
      <rect class="paper" width={PAGE.w} height={PAGE.h} />
      {#each laid.panels as p (p.n)}
        <rect
          class="panel"
          class:sel={selected === p.n}
          x={p.box.x}
          y={p.box.y}
          width={p.box.w}
          height={p.box.h}
        />
        <text x={p.box.x + 2} y={p.box.y + 7} class="num">{p.n}</text>
      {/each}
      {#each laid.dividers as d (d.id)}
        {#if d.along === 'y'}
          <rect
            class="handle"
            class:active={mode === 'divider'}
            x={d.box.x + d.box.w / 2 - 6}
            y={d.pos - 1}
            width="12"
            height="2"
            rx="1"
          />
        {:else}
          <rect
            class="handle"
            class:active={mode === 'divider'}
            x={d.pos - 1}
            y={d.box.y + d.box.h / 2 - 6}
            width="2"
            height="12"
            rx="1"
          />
        {/if}
      {/each}
      {#each balloons as b (b.id)}
        <ellipse class="balloon" cx={b.cx} cy={b.cy} rx={b.rx} ry={b.ry} />
        <text x={b.cx} y={b.cy + 1.5} class="btext">Ciao!</text>
      {/each}
    </svg>
  </div>
</div>

<style>
  .root {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .bar {
    /* one line, always the same height: if it grew when a gesture starts, the page under it
       would move and every later finger position would be off (seen in portrait: 36 px) */
    flex: none;
    height: 32px;
    overflow: hidden;
    white-space: nowrap;
    display: flex;
    flex-wrap: nowrap;
    gap: 10px;
    align-items: center;
    padding: 6px 10px;
    padding-top: max(6px, env(safe-area-inset-top));
    font-size: 13px;
    border-bottom: 1px solid var(--line);
  }
  .bar select,
  .bar button {
    font: inherit;
    padding: 4px 8px;
    background: var(--card);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .area {
    position: relative;
    flex: 1;
    overflow: hidden;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  svg {
    position: absolute;
  }
  .paper {
    fill: var(--paper);
  }
  .panel {
    fill: none;
    stroke: #222;
    stroke-width: 0.6;
  }
  .panel.sel {
    fill: rgba(242, 184, 75, 0.18);
  }
  .num {
    font: bold 5px sans-serif;
    fill: #222;
  }
  .handle {
    fill: #888;
  }
  .handle.active {
    fill: var(--accent);
  }
  .balloon {
    fill: white;
    stroke: #222;
    stroke-width: 0.5;
  }
  .btext {
    font: 4px sans-serif;
    text-anchor: middle;
    fill: #222;
  }
</style>
