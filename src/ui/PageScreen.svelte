<script lang="ts">
  // One page, drawn large. Zoom, the page's script and other proposals come with the page view
  // (M2.5); for now it shows the page and goes back.
  import { strings } from '../strings.ts'
  import SheetView from './SheetView.svelte'
  import type { Mark, Sheet } from './sheets.ts'

  let { sheet, marks, onback }: { sheet: Sheet; marks: Mark[]; onback: () => void } = $props()
</script>

<div class="bar">
  <button onclick={onback}>{strings.chapter.back}</button>
  <h2>{strings.chapter.page(sheet.label)}</h2>
  <span class="muted">{strings.chapter.panels(sheet.panels)}</span>
  {#each marks as m, k (k)}
    <span class="mark {m.tone}" title={m.title || undefined}>{m.text}</span>
  {/each}
</div>

<div class="page" style:--ratio={sheet.w / sheet.h}>
  <SheetView {sheet} />
</div>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 16px;
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  .muted {
    color: var(--muted);
    font-size: 13px;
  }

  /* As large as the window allows, below the header and the bars */
  .page {
    width: min(100%, calc((100vh - 220px) * var(--ratio)));
    margin: 0 auto;
  }
</style>
