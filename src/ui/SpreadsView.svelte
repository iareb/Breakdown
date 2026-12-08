<script lang="ts">
  // The pages as the printed comic shows them, two facing pages at a time, with the panels on
  // either side of each page turn marked; a click on a page opens it.
  import { strings } from '../strings.ts'
  import SheetView from './SheetView.svelte'
  import type { Sheet, SpreadsView } from './sheets.ts'

  let {
    sheets,
    view,
    onopen,
  }: { sheets: Sheet[]; view: SpreadsView; onopen: (index: number) => void } = $props()

  const s = strings.spreads
</script>

<p class="intro">
  {s.intro}
  <span class="legend out">↻</span>
  {s.legendOut} ·
  <span class="legend in">▶</span>
  {s.legendIn}
</p>

<ul class="spreads">
  {#each view.spreads as spread, i (i)}
    <li class="spread">
      <div class="head">
        <b>{spread.label}</b>
        {#if spread.notPrinted}
          <span class="mark warn" title={s.notPrintedTitle}>{s.notPrinted}</span>
        {/if}
        {#if spread.turn}
          <span class="muted">{s.thenTurn}</span>
        {/if}
      </div>
      <div class="sides">
        {#each spread.sides as side, k (k)}
          {#if side.kind === 'page'}
            {@const sheet = sheets[side.index]!}
            <button
              class="side"
              class:double={sheet.double}
              aria-label={strings.chapter.open(sheet.label)}
              onclick={() => onopen(side.index)}
            >
              <SheetView
                {sheet}
                turnOut={view.before.has(side.index)}
                turnIn={view.after.has(side.index)}
              />
            </button>
          {:else}
            <div class="side blank"><span>{side.text}</span></div>
          {/if}
        {/each}
      </div>
    </li>
  {/each}
</ul>

<style>
  .intro {
    margin: 0 0 16px;
    color: var(--muted);
    font-size: 13px;
  }

  .legend {
    font-weight: 700;
  }

  .legend.out {
    color: var(--accent);
  }

  .legend.in {
    color: var(--turn-in);
  }

  .spreads {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 22px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .spread {
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    margin-bottom: 8px;
    font-size: 13px;
  }

  .muted {
    color: var(--muted);
  }

  .sides {
    display: flex;
  }

  .side {
    display: block;
    width: var(--page);
    padding: 0;
    border: none;
    border-radius: 0;
    background: none;
  }

  .side.double {
    width: calc(var(--page) * 2);
  }

  .blank {
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 210 / 297;
    background: rgb(255 255 255 / 0.04);
    color: var(--muted);
    font-size: 12px;
  }
</style>
