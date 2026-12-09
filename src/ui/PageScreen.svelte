<script lang="ts">
  // One page open on its own: the page with zoom and pan, and beside it (below, in a narrow window)
  // why it looks as it does and its script.
  import type { Page } from '../core/script.ts'
  import { strings } from '../strings.ts'
  import type { PageDetails as Details } from './details.ts'
  import { inField } from './keys.ts'
  import PageDetails from './PageDetails.svelte'
  import type { Mark, Sheet } from './sheets.ts'
  import ZoomPage from './ZoomPage.svelte'

  let {
    page,
    sheet,
    marks,
    details,
    proposal,
    proposals,
    last,
    onback,
    onpage,
    onproposal,
  }: {
    page: Page
    sheet: Sheet
    marks: Mark[]
    details: Details
    proposal: number
    proposals: number
    /** The index of the chapter's last page. */
    last: number
    onback: () => void
    onpage: (index: number) => void
    onproposal: (by: number) => void
  } = $props()

  const s = strings.pageView

  function step(by: number) {
    const to = sheet.index + by
    if (to >= 0 && to <= last) onpage(to)
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || inField(e)) return
    if (e.key === 'ArrowLeft') step(-1)
    else if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'Escape') onback()
    else return
    e.preventDefault()
  }
</script>

<svelte:window {onkeydown} />

<div class="screen">
  <div class="bar">
    <button onclick={onback}>{s.back}</button>
    <button
      aria-label={s.previous}
      title={s.previous}
      disabled={sheet.index === 0}
      onclick={() => step(-1)}
    >
      ◀
    </button>
    <button
      aria-label={s.next}
      title={s.next}
      disabled={sheet.index === last}
      onclick={() => step(1)}
    >
      ▶
    </button>
    <h2>{strings.chapter.page(sheet.label)}</h2>
    <span class="muted">{strings.chapter.panels(sheet.panels)}</span>
    {#each marks as m, k (k)}
      <span class="mark {m.tone}" title={m.title || undefined}>{m.text}</span>
    {/each}
  </div>

  <!-- Another page starts fitted, its text from the top; another proposal keeps both -->
  {#key sheet.index}
    <div class="columns">
      <div class="page"><ZoomPage {sheet} /></div>
      <aside>
        <PageDetails {page} {details} {proposal} {proposals} {onproposal} />
      </aside>
    </div>
  {/key}
</div>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 12px;
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  .muted {
    color: var(--muted);
    font-size: 13px;
  }

  .columns {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(300px, 32%, 440px);
    grid-template-rows: minmax(0, 1fr);
    gap: 20px;
    min-height: 0;
  }

  aside {
    overflow: auto;
    padding-right: 8px;
  }

  @media (max-width: 760px) {
    .screen {
      height: auto;
    }

    .columns {
      display: block;
    }

    .page {
      height: 65vh;
      margin-bottom: 16px;
    }

    aside {
      overflow: visible;
      padding: 0;
    }
  }
</style>
