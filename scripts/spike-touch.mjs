// Spike `touch-editing` (throwaway, branch spike/touch-editing): run with the debug APK installed,
// the phone on the home screen: `node scripts/spike-touch.mjs <folder for screenshots>`.
// Automated checks for the touch-editing spike, on the phone.
// One finger goes through Android's real input path (`adb shell input`); two fingers, which adb
// cannot do, go through DevTools (`Input.dispatchTouchEvent`). Results as JSON lines on stdout.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const PKG = 'io.github.iareb.breakdown'
const PORT = 9335
const OUT = process.argv[2] ?? '.'
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim()
const sh = (cmd) => adb('shell', cmd)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = (name, data) => console.log(JSON.stringify({ test: name, ...data }))

// ---- the phone must be free ----
const focus = sh('dumpsys window | grep mCurrentFocus')
if (!/launcher|breakdown/i.test(focus)) {
  console.log(JSON.stringify({ stop: 'phone in use', focus }))
  process.exit(2)
}

// ---- open the app and DevTools ----
sh(`am force-stop ${PKG}`)
sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`)
await sleep(4000)
const pid = sh(`pidof ${PKG}`)
adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`)
const pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let nextId = 1
const waiting = new Map()
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data)
  if (msg.id && waiting.has(msg.id)) {
    waiting.get(msg.id)(msg)
    waiting.delete(msg.id)
  }
})
const cdp = (method, params = {}) =>
  new Promise((resolve) => {
    const id = nextId++
    waiting.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })
const js = async (expr) => {
  const r = await cdp('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  })
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails))
  return r.result?.result?.value
}
for (let i = 0; i < 40 && !(await js('typeof window.spike === "object"')); i++) await sleep(250)
const where = () => js('spike.where()')
const lastGesture = async () =>
  (await js('spike.stats.gestures.filter(g => g.gesture).at(-1)')) ?? { gesture: 'none' }
const lastDown = () => js('spike.stats.gestures.filter(g => g.event === "down").at(-1)')
const reset = async () => {
  await js('spike.reset()')
  await sleep(300)
}
// only the app's own screen: never capture another app the phone may be showing
const screenshot = (name) => {
  if (!sh('dumpsys window | grep mCurrentFocus').includes('breakdown')) return
  writeFileSync(`${OUT}/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p']))
}

// ---- from CSS pixels in the page to the phone's pixels: calibrate with one real tap ----
const s0 = await where()
const dpr = s0.dpr
const probe = s0.panels.find((p) => p.n === 4).screen
sh(`input tap ${Math.round(probe.x * dpr)} ${Math.round(probe.y * dpr)}`)
await sleep(500)
const down = await lastDown()
const offset = {
  x: Math.round(probe.x * dpr) - down.clientX * dpr,
  y: Math.round(probe.y * dpr) - down.clientY * dpr,
}
const dev = (p) => ({ x: Math.round(p.x * dpr + offset.x), y: Math.round(p.y * dpr + offset.y) })
out('setup', {
  dpr,
  viewport: s0.viewport,
  pxPerMm: s0.pxPerMm,
  offset,
  cssPxOnGlassMm: +((dpr / 450) * 25.4).toFixed(3),
  tapSelected: (await where()).selected,
})
await reset()
screenshot('touch-fit')

/** One finger dragged by (dx, dy) CSS pixels from `from`, through Android's input. */
async function swipe(from, dx, dy, ms = 600) {
  const a = dev(from)
  const b = { x: Math.round(a.x + dx * dpr), y: Math.round(a.y + dy * dpr) }
  sh(`input swipe ${a.x} ${a.y} ${b.x} ${b.y} ${ms}`)
  await sleep(250)
  return { actualDx: (b.x - a.x) / dpr, actualDy: (b.y - a.y) / dpr }
}

// ---- 1. dragging borders, at fit and zoomed ----
for (const zoom of [1, 3]) {
  for (const [i, delta] of [
    [0, 40],
    [1, -30],
    [2, 25],
    [3, -20],
  ]) {
    await reset()
    if (zoom !== 1) {
      const before = await where()
      const d = before.dividers[i]
      // centre the view on the middle of this border: cx, cy as fractions of the page
      const mm = {
        x: (d.screen.x - before.origin.x) / before.pxPerMm,
        y: (d.screen.y - before.origin.y) / before.pxPerMm,
      }
      await js(`spike.setView({ zoom: ${zoom}, cx: ${mm.x / 210}, cy: ${mm.y / 297} })`)
      await sleep(300)
    }
    const s = await where()
    const d = s.dividers[i]
    const { actualDx, actualDy } = await swipe(
      d.screen,
      d.along === 'x' ? delta : 0,
      d.along === 'y' ? delta : 0,
    )
    const after = await where()
    const moved = after.dividers[i].pos - d.pos
    const expected = (d.along === 'y' ? actualDy : actualDx) / s.pxPerMm
    const g = await lastGesture()
    out('border', {
      zoom,
      divider: d.id,
      cssPx: delta,
      expectedMm: +expected.toFixed(3),
      movedMm: +moved.toFixed(3),
      errorMm: +(moved - expected).toFixed(3),
      errorCssPx: +((moved - expected) * s.pxPerMm).toFixed(2),
      gesture: g.gesture,
      frames: g.frames,
      maxFrameGapMs: g.maxFrameGapMs,
      meanLatencyMs: g.meanLatencyMs,
    })
  }
}

// ---- 1b. the same vertical drag without Gutter's fix, to show the cause ----
for (const keep of [false, true]) {
  await reset()
  await js(`spike.setKeepTouches(${keep})`)
  const s = await where()
  const d = s.dividers[0]
  const { actualDy } = await swipe(d.screen, 0, 40)
  const after = await where()
  const events = await js('spike.stats.gestures.filter(g => g.event).slice(-2).map(g => g.event)')
  out('border-keepTouches', {
    keepTouches: keep,
    expectedMm: +(actualDy / s.pxPerMm).toFixed(3),
    movedMm: +(after.dividers[0].pos - d.pos).toFixed(3),
    lastEvents: events,
  })
}
await js('spike.setKeepTouches(true)')

// ---- 2. a fast flick on a border: does it keep up? ----
await reset()
{
  const s = await where()
  const d = s.dividers[0]
  const { actualDy } = await swipe(d.screen, 0, 60, 120)
  const after = await where()
  const moved = after.dividers[0].pos - d.pos
  const g = await lastGesture()
  out('border-fast', {
    ms: 120,
    expectedMm: +(actualDy / s.pxPerMm).toFixed(3),
    movedMm: +moved.toFixed(3),
    errorCssPx: +((moved - actualDy / s.pxPerMm) * s.pxPerMm).toFixed(2),
    frames: g.frames,
    maxFrameGapMs: g.maxFrameGapMs,
  })
}

// ---- 3. dragging a balloon ----
await reset()
{
  const s = await where()
  const b = s.balloons[0]
  const { actualDx, actualDy } = await swipe(b.screen, 35, 50)
  const after = (await where()).balloons[0]
  out('balloon', {
    expected: { x: +(actualDx / s.pxPerMm).toFixed(3), y: +(actualDy / s.pxPerMm).toFixed(3) },
    moved: { x: +(after.cx - b.cx).toFixed(3), y: +(after.cy - b.cy).toFixed(3) },
    gesture: (await lastGesture()).gesture,
  })
}

// ---- 4. where a border takes the finger: offsets across it, with each touch area ----
for (const hit of [24, 32, 48]) {
  const grabbed = []
  for (const off of [0, 6, 10, 14, 18, 22, 26]) {
    await reset()
    await js(`spike.setHit(${hit})`)
    await sleep(100)
    const s = await where()
    const d = s.dividers[0] // the border under panel 1
    await swipe({ x: d.screen.x + 60, y: d.screen.y + off }, 0, 20)
    const g = await lastGesture()
    grabbed.push([off, g.gesture])
  }
  out('touch-area', {
    hitPx: hit,
    hitMmOnGlass: +(hit * (dpr / 450) * 25.4).toFixed(1),
    offsets: grabbed,
  })
}

// ---- 5. one finger on a zoomed page pans it, and moves nothing ----
await reset()
{
  await js('spike.setView({ zoom: 2, cx: 0.5, cy: 0.5 })')
  await sleep(300)
  const s = await where()
  // the middle of the page area, which is on screen whatever the zoom
  const r = await js(
    '(({ left, top, width, height }) => ({ x: left + width / 2, y: top + height / 2 }))(document.querySelector(".area").getBoundingClientRect())',
  )
  const p = { x: r.x + 30, y: r.y + 30 }
  await swipe(p, -60, -40)
  const after = await where()
  out('pan', {
    view: after.view,
    viewMovedPx: {
      x: +((after.view.cx - s.view.cx) * 210 * s.pxPerMm).toFixed(1),
      y: +((after.view.cy - s.view.cy) * 297 * s.pxPerMm).toFixed(1),
    },
    bordersUnchanged:
      JSON.stringify(after.dividers.map((d) => d.pos)) ===
      JSON.stringify(s.dividers.map((d) => d.pos)),
    gesture: (await lastGesture()).gesture,
  })
}

// ---- 6. two fingers (DevTools): pinch to zoom, around the fingers ----
const touch = (type, points) =>
  cdp('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id, radiusX: 4, radiusY: 4, force: 1 })),
  })
async function pinch(center, from, to, steps = 12, startOn) {
  const a0 = startOn ?? { x: center.x - from / 2, y: center.y }
  const pts = (k) => {
    const half = (from + ((to - from) * k) / steps) / 2
    return [
      { x: center.x - half, y: center.y },
      { x: center.x + half, y: center.y },
    ]
  }
  await touch('touchStart', [a0])
  await sleep(30)
  await touch('touchStart', [a0, pts(0)[1]])
  for (let k = 1; k <= steps; k++) {
    await touch('touchMove', pts(k))
    await sleep(16)
  }
  await touch('touchEnd', [])
  await sleep(200)
}
await reset()
{
  // the page's origin on screen, from a horizontal and a vertical border
  const origin = (w) => {
    const h = w.dividers.find((d) => d.along === 'y')
    const v = w.dividers.find((d) => d.along === 'x')
    return { x: v.screen.x - v.pos * w.pxPerMm, y: h.screen.y - h.pos * w.pxPerMm }
  }
  const s = await where()
  const o = origin(s)
  const c = { x: o.x + 105 * s.pxPerMm, y: o.y + 148.5 * s.pxPerMm } // the page's centre
  await pinch(c, 80, 200)
  const a = await where()
  const o2 = origin(a)
  out('pinch', {
    expectedZoom: 2.5,
    zoom: +a.view.zoom.toFixed(3),
    bordersUnchanged:
      JSON.stringify(a.dividers.map((d) => d.pos)) === JSON.stringify(s.dividers.map((d) => d.pos)),
    // the page point that was under the fingers' midpoint: where is it now?
    anchorDriftCssPx: {
      x: +(o2.x + 105 * a.pxPerMm - c.x).toFixed(1),
      y: +(o2.y + 148.5 * a.pxPerMm - c.y).toFixed(1),
    },
    gesture: (await lastGesture()).gesture,
  })
  screenshot('touch-zoomed')
}

// ---- 7. a finger on a border, then a second finger: the drag is undone, it becomes a zoom ----
await reset()
{
  const s = await where()
  const d = s.dividers[0].screen
  await touch('touchStart', [d])
  for (let k = 1; k <= 5; k++) {
    await touch('touchMove', [{ x: d.x, y: d.y + 6 * k }])
    await sleep(16)
  }
  const during = (await where()).dividers[0].pos
  const moving = { x: d.x, y: d.y + 30 }
  await touch('touchStart', [moving, { x: d.x + 120, y: d.y + 30 }])
  for (let k = 1; k <= 8; k++) {
    await touch('touchMove', [
      { x: d.x - 5 * k, y: d.y + 30 },
      { x: d.x + 120 + 5 * k, y: d.y + 30 },
    ])
    await sleep(16)
  }
  await touch('touchEnd', [])
  await sleep(200)
  const a = await where()
  const gs = await js('spike.stats.gestures.filter(g => g.gesture).slice(-2)')
  out('drag-then-pinch', {
    startMm: s.dividers[0].pos,
    duringMm: during,
    afterMm: a.dividers[0].pos,
    restored: a.dividers[0].pos === s.dividers[0].pos,
    zoom: +a.view.zoom.toFixed(3),
    gestures: gs.map((g) => `${g.gesture}${g.cancelled ? ' (' + g.cancelled + ')' : ''}`),
  })
}

// ---- 8. a long press on a border: no menu, no selection, nothing moves ----
await reset()
{
  const s = await where()
  const a = dev(s.dividers[0].screen)
  sh(`input swipe ${a.x} ${a.y} ${a.x} ${a.y} 1200`)
  await sleep(400)
  const after = await where()
  out('long-press', {
    unchanged: after.dividers[0].pos === s.dividers[0].pos,
    selection: await js('String(getSelection())'),
    focus: sh('dumpsys window | grep mCurrentFocus').includes('breakdown') ? 'breakdown' : 'other',
  })
}

// ---- 9. Android's back gesture at the screen's edge ----
await reset()
for (const fromX of [3, 60]) {
  const s = await where()
  const b = dev(s.balloons[0].screen)
  sh(`input swipe ${fromX} ${b.y} ${fromX + 300} ${b.y} 400`)
  await sleep(800)
  const f = sh('dumpsys window | grep mCurrentFocus')
  const inApp = f.includes('breakdown')
  out('edge', {
    fromDevicePx: fromX,
    staysInApp: inApp,
    gesture: inApp ? (await lastGesture())?.gesture : null,
  })
  if (!inApp) {
    sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`)
    await sleep(2500)
  }
  await reset()
}

ws.close()
adb('forward', '--remove', `tcp:${PORT}`)
