<script lang="ts">
  import { tick } from 'svelte'
  import type { OpenScript } from '../core/load.ts'
  import type { StoryboardContent } from '../core/storyboard.ts'
  import { strings } from '../strings.ts'
  import { pageDetails } from './details.ts'
  import OpenButton from './OpenButton.svelte'
  import PageScreen from './PageScreen.svelte'
  import PagesView from './PagesView.svelte'
  import { buildReport } from './report.ts'
  import ReportView from './ReportView.svelte'
  import { session, stepProposal } from './session.svelte.ts'
  import SettingsPanel from './SettingsPanel.svelte'
  import { drawSheet, drawSheets, pageMarks, spreadsView } from './sheets.ts'
  import SpreadsView from './SpreadsView.svelte'

  let { script }: { script: OpenScript } = $props()

  type Tab = keyof typeof strings.chapter.tabs
  type Mode = keyof typeof strings.chapter.modes

  let tab: Tab = $state('pages')
  let mode: Mode = $state('structure')
  /** The page open on its own, by index; `null` shows the tab. */
  let page: number | null = $state(null)
  /** The width of a page in the grid and the spreads, px. */
  let size = $state(260)
  let settings = $state(false)
  let main: HTMLElement | undefined = $state()
  let scroll = 0

  const report = $derived(buildReport(script, session.selected))
  // Not computed while a page is open: then only that page is drawn
  const sheets = $derived(drawSheets(script, mode, session.selected))
  const marks = $derived(pageMarks(script, report))
  const spreads = $derived(spreadsView(script))
  const tabs = Object.keys(strings.chapter.tabs) as Tab[]
  const modes = Object.keys(strings.chapter.modes) as (Mode & StoryboardContent)[]

  // Another script starts from its grid; the same one proposed again stays where it is
  const chapter = $derived(script.chapter)
  $effect.pre(() => {
    void chapter
    page = null
  })

  async function openPage(index: number) {
    scroll = main?.scrollTop ?? 0
    await showPage(index)
  }

  async function showPage(index: number) {
    page = index
    await tick()
    main?.scrollTo(0, 0)
  }

  /** Back to the tab, where it was left. */
  async function back() {
    page = null
    await tick()
    main?.scrollTo(0, scroll)
  }

  function choose(t: Tab) {
    tab = t
    page = null
    main?.scrollTo(0, 0)
  }
</script>

<div class="chapter">
  <header>
    <div class="title">
      <h1>{script.chapter.title || strings.chapter.untitled}</h1>
      <p class="muted">{[script.chapter.author, script.name].filter(Boolean).join(' · ')}</p>
    </div>
    <div class="actions">
      <button aria-expanded={settings} onclick={() => (settings = !settings)}>
        {strings.settings.title}
      </button>
      <OpenButton
        label={session.opening !== null ? strings.start.opening : strings.chapter.openAnother}
      />
    </div>
  </header>

  <nav>
    <div class="segmented" role="tablist">
      {#each tabs as t (t)}
        <button
          role="tab"
          aria-selected={tab === t && page === null}
          class:on={tab === t}
          onclick={() => choose(t)}
        >
          {strings.chapter.tabs[t]}
        </button>
      {/each}
    </div>
    {#if tab !== 'report' || page !== null}
      <div class="segmented">
        {#each modes as m (m)}
          <button aria-pressed={mode === m} class:on={mode === m} onclick={() => (mode = m)}>
            {strings.chapter.modes[m]}
          </button>
        {/each}
      </div>
    {/if}
    {#if tab !== 'report' && page === null}
      <label class="size">
        {strings.chapter.size}
        <input type="range" min="120" max="520" step="10" bind:value={size} />
      </label>
    {/if}
  </nav>

  <div class="body">
    <main bind:this={main} class:single={page !== null} style:--page="{size}px">
      {#if page !== null}
        <PageScreen
          page={script.chapter.pages[page]!}
          sheet={drawSheet(script, page, mode, session.selected[page])}
          marks={marks[page] ?? []}
          details={pageDetails(script, report, page)}
          proposal={session.selected[page] ?? 0}
          proposals={script.proposals[page]?.proposals.length ?? 0}
          last={script.chapter.pages.length - 1}
          onback={back}
          onpage={showPage}
          onproposal={(by) => page !== null && stepProposal(page, by)}
        />
      {:else if tab === 'pages'}
        <PagesView {sheets} {marks} onopen={openPage} />
      {:else if tab === 'spreads'}
        <SpreadsView {sheets} view={spreads} onopen={openPage} />
      {:else}
        <ReportView {report} onopen={openPage} />
      {/if}
    </main>
    {#if settings}
      <SettingsPanel onclose={() => (settings = false)} />
    {/if}
  </div>
</div>

<style>
  .chapter {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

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

  .size {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }

  .body {
    position: relative;
    flex: 1;
    display: flex;
    min-height: 0;
  }

  main {
    flex: 1;
    min-width: 0;
    overflow: auto;
    padding: 16px 20px 40px;
  }

  main.single {
    padding-bottom: 16px;
  }
</style>
