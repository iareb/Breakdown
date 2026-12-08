<script lang="ts">
  // A page as drawn for the screen, or its empty sheet when it has no panels; on the spreads,
  // with the panel read last before a page turn and the one read first after it marked.
  import type { Rect } from '../core/tree.ts'
  import { strings } from '../strings.ts'
  import PageSvg from './PageSvg.svelte'
  import type { Sheet } from './sheets.ts'

  let {
    sheet,
    turnOut = false,
    turnIn = false,
  }: { sheet: Sheet; turnOut?: boolean; turnIn?: boolean } = $props()

  const box = (r: Rect) =>
    `left:${(r.x / sheet.w) * 100}%;top:${(r.y / sheet.h) * 100}%;` +
    `width:${(r.w / sheet.w) * 100}%;height:${(r.h / sheet.h) * 100}%`
</script>

<div class="sheet">
  {#if sheet.shapes}
    <PageSvg
      shapes={sheet.shapes}
      width={sheet.w}
      height={sheet.h}
      label={strings.chapter.page(sheet.label)}
    />
    {#if turnIn && sheet.first}
      <span class="turn in" style={box(sheet.first)}><i>{strings.spreads.turnIn}</i></span>
    {/if}
    {#if turnOut && sheet.last}
      <span class="turn out" style={box(sheet.last)}><i>{strings.spreads.turnOut}</i></span>
    {/if}
  {:else}
    <div class="empty" style:aspect-ratio="{sheet.w} / {sheet.h}">{strings.chapter.noPanels}</div>
  {/if}
</div>

<style>
  .sheet {
    position: relative;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.5);
  }

  .empty {
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--paper);
    color: #777;
    font-size: 13px;
  }

  .turn {
    position: absolute;
    box-sizing: border-box;
    pointer-events: none;
  }

  .turn i {
    position: absolute;
    right: 2px;
    padding: 0 4px;
    border-radius: 3px;
    color: var(--bg);
    font-size: 11px;
    font-style: normal;
    font-weight: 600;
    white-space: nowrap;
  }

  .turn.out {
    outline: 2px solid var(--accent);
  }

  .turn.out i {
    bottom: 2px;
    background: var(--accent);
  }

  .turn.in {
    outline: 2px solid var(--turn-in);
  }

  .turn.in i {
    top: 2px;
    background: var(--turn-in);
  }
</style>
