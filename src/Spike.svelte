<script lang="ts">
  // Spike `android-docx` (throwaway): pick a DOCX on Android, open it again after a restart,
  // and follow its size and date as the provider (Google Drive, the phone's storage) reports them.
  import { invoke } from '@tauri-apps/api/core'
  import { onMount } from 'svelte'

  type Kept = { uri: string; name: string }
  type Entry = { t: string; kind: string; detail: string }
  type Stat = { size?: number; modified?: number; us: number; error?: string }
  type Read = { bytes?: number; fingerprint?: string; ms: number; error?: string }

  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const call = <T,>(cmd: string, args: Record<string, unknown> = {}) =>
    invoke<T>(`plugin:documents|${cmd}`, args)

  let kept = $state<Kept[]>(JSON.parse(localStorage.getItem('spike-kept') ?? '[]'))
  let current = $state(localStorage.getItem('spike-current') ?? '')
  let interval = $state(1000)
  let alsoRead = $state(false)
  let running = $state(false)
  let entries = $state<Entry[]>([])
  let stats = $state({ checks: 0, totalUs: 0, maxUs: 0, errors: 0, changes: 0, ready: 0 })
  let timer: ReturnType<typeof setInterval> | undefined

  function log(kind: string, detail: unknown) {
    const t = new Date().toISOString().slice(11, 23)
    const text = typeof detail === 'string' ? detail : JSON.stringify(detail)
    entries = [{ t, kind, detail: text }, ...entries].slice(0, 400)
    console.log(`[spike] ${t} ${kind} ${text}`)
  }

  function save() {
    localStorage.setItem('spike-kept', JSON.stringify(kept))
    localStorage.setItem('spike-current', current)
  }

  async function pick(onlyDocx: boolean) {
    try {
      const res = await call<{ files: (Kept & Record<string, unknown>)[] }>('pick_files', {
        args: { action: 'open', multiple: false, mime: onlyDocx ? [DOCX] : [] },
      })
      for (const f of res.files) {
        log('picked', f)
        if (!kept.some((k) => k.uri === f.uri)) kept = [...kept, { uri: f.uri, name: f.name }]
        current = f.uri
      }
      save()
    } catch (e) {
      log('error', String(e))
    }
  }

  async function describe() {
    log('describe', await call('describe', { uri: current }))
  }

  async function stat() {
    const s = await call<Stat>('stat', { uri: current })
    log('stat', s)
    return s
  }

  async function read() {
    const r = await call<Read>('read', { uri: current })
    log('read', r)
    return r
  }

  async function held() {
    log('held', await call('held'))
  }

  function start() {
    stop()
    stats = { checks: 0, totalUs: 0, maxUs: 0, errors: 0, changes: 0, ready: 0 }
    running = true
    let last = ''
    let pending = false
    let lastPrint = ''
    let busy = false
    log('start', `every ${interval} ms${alsoRead ? ', reading each time' : ''}`)
    timer = setInterval(async () => {
      if (busy) return // a slow answer from the provider: skip rather than pile up
      busy = true
      try {
        const s = await call<Stat>('stat', { uri: current })
        stats.checks++
        stats.totalUs += s.us
        stats.maxUs = Math.max(stats.maxUs, s.us)
        if (s.error) {
          stats.errors++
          log('poll error', s)
          pending = true
          last = ''
        } else {
          const stamp = `${s.size} @ ${s.modified}`
          if (last && stamp !== last) {
            stats.changes++
            log('changed', `${stamp} (${s.us} µs)`)
            pending = true
          } else if (pending && stamp === last) {
            stats.ready++
            pending = false
            const r = await read()
            log('ready', `stable for two checks; ${r.bytes} bytes, ${r.fingerprint}, ${r.ms} ms`)
            lastPrint = r.fingerprint ?? lastPrint
          }
          last = stamp
        }
        if (alsoRead) {
          const r = await call<Read>('read', { uri: current })
          if (r.fingerprint && lastPrint && r.fingerprint !== lastPrint)
            log('content changed', `${r.fingerprint} with size and date ${last} (${r.ms} ms)`)
          if (r.fingerprint) lastPrint = r.fingerprint
        }
      } catch (e) {
        stats.errors++
        log('poll error', String(e))
      } finally {
        busy = false
      }
    }, interval)
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = undefined
    if (running) log('stop', `${stats.checks} checks`)
    running = false
  }

  function forget(uri: string) {
    kept = kept.filter((k) => k.uri !== uri)
    if (current === uri) current = kept[0]?.uri ?? ''
    save()
  }

  onMount(() => {
    // for driving the spike from DevTools
    Object.assign(window, { spike: { pick, describe, stat, read, held, start, stop, log } })
    log('app', `opened; ${kept.length} kept file(s)`)
    return stop
  })
</script>

<main>
  <h1>Spike: android-docx</h1>
  <div class="row">
    <button onclick={() => pick(true)}>Pick DOCX</button>
    <button onclick={() => pick(false)}>Pick any file</button>
    <button onclick={held}>Kept permissions</button>
  </div>

  {#each kept as k (k.uri)}
    <label class="file">
      <input type="radio" bind:group={current} value={k.uri} onchange={save} />
      <span><b>{k.name}</b><small>{k.uri}</small></span>
      <button onclick={() => forget(k.uri)}>×</button>
    </label>
  {/each}

  {#if current}
    <div class="row">
      <button onclick={describe}>Describe</button>
      <button onclick={stat}>Size and date</button>
      <button onclick={read}>Read</button>
    </div>
    <div class="row">
      <select bind:value={interval}>
        <option value={1000}>every 1 s</option>
        <option value={2000}>every 2 s</option>
        <option value={5000}>every 5 s</option>
        <option value={10000}>every 10 s</option>
      </select>
      <label><input type="checkbox" bind:checked={alsoRead} /> read each time</label>
      {#if running}<button onclick={stop}>Stop</button>{:else}<button onclick={start}>
          Follow
        </button>{/if}
    </div>
  {/if}

  {#if stats.checks}
    <div class="stats">
      <div><b>{stats.checks}</b><span>checks</span></div>
      <div>
        <b>{Math.round(stats.totalUs / stats.checks)} µs</b><span>mean (max {stats.maxUs})</span>
      </div>
      <div><b>{stats.changes}</b><span>changes</span></div>
      <div><b>{stats.ready}</b><span>ready</span></div>
      <div><b>{stats.errors}</b><span>errors</span></div>
    </div>
  {/if}

  <table>
    <tbody>
      {#each entries as e, i (entries.length - i)}
        <tr><td>{e.t}</td><td>{e.kind}</td><td>{e.detail}</td></tr>
      {/each}
    </tbody>
  </table>
</main>

<style>
  main {
    padding: 12px;
    padding-top: max(12px, env(safe-area-inset-top));
    font-size: 14px;
  }
  h1 {
    font-size: 18px;
    margin: 0 0 10px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 8px 0;
  }
  button,
  select {
    font: inherit;
    padding: 8px 12px;
    background: var(--card);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .file {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px solid var(--line);
  }
  .file span {
    flex: 1;
    min-width: 0;
  }
  .file small {
    display: block;
    color: var(--muted);
    overflow-wrap: anywhere;
    font-size: 11px;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .stats div {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 6px 10px;
  }
  .stats b {
    display: block;
  }
  .stats span {
    color: var(--muted);
    font-size: 12px;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin-top: 8px;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 11px;
  }
  td {
    padding: 2px 4px;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
    overflow-wrap: anywhere;
  }
</style>
