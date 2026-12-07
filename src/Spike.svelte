<script lang="ts">
  // Spike `save-pdf` (throwaway): write a PDF in the app and save or share it, on Windows
  // (the system's save dialog) and on Android ("Save to…" and the share sheet).
  import { invoke } from '@tauri-apps/api/core'
  import { onMount } from 'svelte'
  import { testChapter } from './spike/pdf'

  type Entry = { t: string; kind: string; detail: string }

  const android = /Android/i.test(navigator.userAgent)
  let pages = $state(1)
  let pdf = $state<Uint8Array | null>(null)
  let name = $state('')
  let entries = $state<Entry[]>([])

  function log(kind: string, detail: unknown) {
    const t = new Date().toISOString().slice(11, 23)
    const text = typeof detail === 'string' ? detail : JSON.stringify(detail)
    entries = [{ t, kind, detail: text }, ...entries].slice(0, 200)
    console.log(`[spike] ${t} ${kind} ${text}`)
  }

  function make(count: number) {
    pages = count
    const t0 = performance.now()
    pdf = testChapter(count)
    name = `Capitolo di prova_storyboard_${count}p.pdf`
    log('made', `${count} pages, ${pdf.length} bytes in ${(performance.now() - t0).toFixed(1)} ms`)
  }

  function base64(bytes: Uint8Array): string {
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }

  /** Windows: the system's save dialog, then the raw bytes to Rust. */
  async function saveDesktop() {
    if (!pdf) return
    const t0 = performance.now()
    const path = await invoke<string | null>('plugin:dialog|save', {
      options: { defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }] },
    })
    const dialogMs = performance.now() - t0
    if (!path) return log('cancelled', `dialog open ${(dialogMs / 1000).toFixed(1)} s`)
    const t1 = performance.now()
    const res = await invoke('write_file', pdf, { headers: { path: encodeURIComponent(path) } })
    log('saved', { ...(res as object), roundTripMs: +(performance.now() - t1).toFixed(1) })
  }

  /** Android: "Save to…", the system asks where. */
  async function saveAndroid() {
    if (!pdf) return
    const t0 = performance.now()
    const data = base64(pdf)
    const encodeMs = +(performance.now() - t0).toFixed(1)
    try {
      const res = await invoke('plugin:documents|save_as', {
        args: { name, mime: 'application/pdf', data },
      })
      log('saved', { ...(res as object), encodeMs })
    } catch (e) {
      log('save', String(e))
    }
  }

  /** Android: the share sheet. */
  async function share() {
    if (!pdf) return
    try {
      const res = await invoke('plugin:documents|share', {
        args: { name, mime: 'application/pdf', data: base64(pdf) },
      })
      log('share closed', res)
    } catch (e) {
      log('share', String(e))
    }
  }

  onMount(() => {
    Object.assign(window, { spike: { make, saveDesktop, saveAndroid, share, log } })
    log('app', android ? 'Android' : 'desktop')
    make(1)
  })
</script>

<main>
  <h1>Spike: save-pdf</h1>
  <div class="row">
    <button class:on={pages === 1} onclick={() => make(1)}>PDF, 1 page</button>
    <button class:on={pages === 63} onclick={() => make(63)}>PDF, 63 pages</button>
  </div>
  {#if pdf}<p class="muted">{name} · {(pdf.length / 1024).toFixed(0)} KB</p>{/if}
  <div class="row">
    {#if android}
      <button onclick={saveAndroid}>Save to…</button>
      <button onclick={share}>Share</button>
    {:else}
      <button onclick={saveDesktop}>Save as…</button>
    {/if}
  </div>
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
    margin: 8px 0;
  }
  button {
    font: inherit;
    padding: 10px 14px;
    background: var(--card);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  button.on {
    border-color: var(--accent);
  }
  .muted {
    color: var(--muted);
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
