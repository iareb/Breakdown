<script lang="ts">
  import type { OpenScript } from '../core/load.ts'
  import type { StoryboardContent } from '../core/storyboard.ts'
  import { strings } from '../strings.ts'
  import OpenButton from './OpenButton.svelte'
  import PagesView from './PagesView.svelte'
  import { buildReport } from './report.ts'
  import ReportView from './ReportView.svelte'
  import { session } from './session.svelte.ts'

  let { script }: { script: OpenScript } = $props()

  type Tab = keyof typeof strings.chapter.tabs
  type Mode = keyof typeof strings.chapter.modes

  let tab: Tab = $state('pages')
  let mode: Mode = $state('structure')

  const report = $derived(buildReport(script))
  const tabs = Object.keys(strings.chapter.tabs) as Tab[]
  const modes = Object.keys(strings.chapter.modes) as (Mode & StoryboardContent)[]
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

<nav>
  <div class="segmented" role="tablist">
    {#each tabs as t (t)}
      <button role="tab" aria-selected={tab === t} class:on={tab === t} onclick={() => (tab = t)}>
        {strings.chapter.tabs[t]}
      </button>
    {/each}
  </div>
  {#if tab === 'pages'}
    <div class="segmented">
      {#each modes as m (m)}
        <button aria-pressed={mode === m} class:on={mode === m} onclick={() => (mode = m)}>
          {strings.chapter.modes[m]}
        </button>
      {/each}
    </div>
  {/if}
</nav>

<main>
  {#if tab === 'pages'}
    <PagesView {script} {mode} />
  {:else}
    <ReportView {report} />
  {/if}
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

  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    padding: 12px 20px 0;
  }

  .segmented {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 6px;
    overflow: hidden;
  }

  .segmented button {
    border: none;
    border-radius: 0;
    background: var(--card);
    color: var(--muted);
  }

  .segmented button + button {
    border-left: 1px solid var(--line);
  }

  .segmented button.on {
    background: var(--line);
    color: var(--ink);
  }

  main {
    padding: 20px 20px 40px;
  }
</style>
