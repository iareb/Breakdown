<script lang="ts">
  import type { OpenScript } from '../core/load.ts'
  import { strings } from '../strings.ts'
  import OpenButton from './OpenButton.svelte'
  import { buildReport } from './report.ts'
  import ReportView from './ReportView.svelte'
  import { session } from './session.svelte.ts'

  let { script }: { script: OpenScript } = $props()

  const report = $derived(buildReport(script))
</script>

<header>
  <div class="title">
    <h1>{script.chapter.title || strings.chapter.untitled}</h1>
    <p class="muted">{[script.chapter.author, script.name].filter(Boolean).join(' · ')}</p>
  </div>
  <OpenButton
    label={session.opening !== null ? strings.start.opening : strings.chapter.openAnother}
  />
</header>

<main>
  <ReportView {report} />
</main>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 20px;
    border-bottom: 1px solid var(--line);
  }

  .title {
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: 18px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .muted {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }

  main {
    padding: 20px 20px 40px;
  }
</style>
