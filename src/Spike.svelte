<script lang="ts">
  // Spike `follow-file` (throwaway): follow a file with notifications and polling at once.
  import { invoke } from '@tauri-apps/api/core'
  import { listen } from '@tauri-apps/api/event'
  import { onMount } from 'svelte'

  type Entry = { t: number; source: string; kind: string; detail: string }
  type PollStats = {
    checks: number
    total_us: number
    max_us: number
    errors: number
    changes: number
    ready: number
  }
  type Status = {
    running: boolean
    seconds: number
    cpu_ms: number
    poll: PollStats
    log_path: string
  }

  let path = $state('')
  let interval = $state(1000)
  let entries = $state<Entry[]>([])
  let status = $state<Status | null>(null)
  let error = $state('')
  /** CPU used by the app over the last 10 seconds, sampled every second, with or without a session. */
  let recentCpu = $state(0)
  const samples: [number, number][] = []

  const notifyTarget = $derived(
    entries.filter((e) => e.source === 'notify' && e.kind === 'target').length,
  )
  const notifyOther = $derived(
    entries.filter((e) => e.source === 'notify' && e.kind === 'other').length,
  )

  async function start() {
    error = ''
    entries = []
    try {
      await invoke('spike_start', { path, intervalMs: interval })
    } catch (e) {
      error = String(e)
    }
  }

  async function stop() {
    await invoke('spike_stop')
  }

  onMount(() => {
    const unlisten = listen<Entry>('spike-log', (e) => {
      entries = [e.payload, ...entries].slice(0, 500)
    })
    const timer = setInterval(async () => {
      status = await invoke<Status>('spike_status')
      const cpu = await invoke<number>('spike_cpu_ms')
      samples.push([performance.now(), cpu])
      while (samples.length > 11) samples.shift()
      if (samples.length > 1) {
        const [t0, c0] = samples[0]
        const [t1, c1] = samples[samples.length - 1]
        recentCpu = ((c1 - c0) / (t1 - t0)) * 100
      }
    }, 1000)
    return () => {
      clearInterval(timer)
      unlisten.then((f) => f())
    }
  })

  const fmtT = (ms: number) => (ms / 1000).toFixed(3)
</script>

<main>
  <h1>Spike: follow-file</h1>
  <div class="row">
    <input bind:value={path} placeholder="Full path of a .docx, e.g. G:\My Drive\…\chapter.docx" />
    <select bind:value={interval}>
      <option value={500}>poll 0.5 s</option>
      <option value={1000}>poll 1 s</option>
      <option value={2000}>poll 2 s</option>
      <option value={5000}>poll 5 s</option>
    </select>
    <button onclick={start}>Start</button>
    <button onclick={stop}>Stop</button>
  </div>
  {#if error}<p class="error">{error}</p>{/if}

  <div class="stats">
    <div><b>{recentCpu.toFixed(2)}%</b><span>app CPU, last 10 s</span></div>
    {#if status?.running}
      <div><b>{status.seconds.toFixed(0)} s</b><span>session</span></div>
      <div>
        <b>{((status.cpu_ms / (status.seconds * 1000)) * 100).toFixed(2)}%</b>
        <span>app CPU, session</span>
      </div>
      <div><b>{status.poll.checks}</b><span>checks</span></div>
      <div>
        <b>{status.poll.checks ? Math.round(status.poll.total_us / status.poll.checks) : 0} µs</b>
        <span>mean check (max {status.poll.max_us})</span>
      </div>
      <div><b>{status.poll.changes}</b><span>poll: changes</span></div>
      <div><b>{status.poll.ready}</b><span>poll: ready</span></div>
      <div><b>{status.poll.errors}</b><span>poll: errors</span></div>
      <div><b>{notifyTarget}</b><span>notify: on the file</span></div>
      <div><b>{notifyOther}</b><span>notify: other files</span></div>
    {/if}
  </div>
  {#if status}<p class="muted">Log file: {status.log_path}</p>{/if}

  <table>
    <thead><tr><th>s</th><th>source</th><th>kind</th><th>detail</th></tr></thead>
    <tbody>
      {#each entries as e, i (entries.length - i)}
        <tr class={e.source}>
          <td>{fmtT(e.t)}</td><td>{e.source}</td><td>{e.kind}</td><td>{e.detail}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</main>

<style>
  main {
    padding: 16px;
    font-size: 13px;
  }
  h1 {
    font-size: 18px;
    margin: 0 0 10px;
  }
  .row {
    display: flex;
    gap: 8px;
  }
  input {
    flex: 1;
  }
  input,
  select,
  button {
    font: inherit;
    padding: 4px 8px;
    background: var(--card);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 12px 0 4px;
  }
  .stats div {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 6px 10px;
  }
  .stats b {
    display: block;
    font-size: 16px;
  }
  .stats span,
  .muted {
    color: var(--muted);
  }
  .error {
    color: #ef6b6b;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin-top: 8px;
  }
  td,
  th {
    text-align: left;
    padding: 2px 8px;
    border-bottom: 1px solid var(--line);
    font-family: ui-monospace, Consolas, monospace;
  }
  tr.notify td:nth-child(2) {
    color: #8ab4ff;
  }
  tr.poll td:nth-child(2) {
    color: var(--accent);
  }
</style>
