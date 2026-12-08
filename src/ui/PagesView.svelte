<script lang="ts">
  // Every page of the chapter with its marks; a click opens it.
  import { strings } from '../strings.ts'
  import SheetView from './SheetView.svelte'
  import type { Mark, Sheet } from './sheets.ts'

  let {
    sheets,
    marks,
    onopen,
  }: { sheets: Sheet[]; marks: Mark[][]; onopen: (index: number) => void } = $props()
</script>

<ul class="pages">
  {#each sheets as sheet (sheet.index)}
    <li class:double={sheet.double}>
      <button
        class="card"
        aria-label={strings.chapter.open(sheet.label)}
        onclick={() => onopen(sheet.index)}
      >
        <span class="head">
          <b>{strings.chapter.page(sheet.label)}</b>
          <span class="muted">{strings.chapter.panels(sheet.panels)}</span>
          {#each marks[sheet.index] ?? [] as m, k (k)}
            <span class="mark {m.tone}" title={m.title || undefined}>{m.text}</span>
          {/each}
        </span>
        <SheetView {sheet} />
      </button>
    </li>
  {/each}
</ul>

<style>
  .pages {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 20px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    width: var(--page);
  }

  li.double {
    width: calc(var(--page) * 2);
  }

  .card {
    display: block;
    width: 100%;
    padding: 8px;
    border-radius: 10px;
    text-align: left;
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
</style>
