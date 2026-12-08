<script lang="ts">
  import { strings } from '../strings.ts'
  import type { PageRef, Report } from './report.ts'

  let { report, onopen }: { report: Report; onopen: (index: number) => void } = $props()

  const s = strings.report
</script>

{#snippet link(page: PageRef, text: string)}
  <button
    class="page"
    aria-label={strings.chapter.open(page.label)}
    onclick={() => onopen(page.index)}
  >
    {text}
  </button>
{/snippet}

<section class="report">
  <ul class="numbers">
    {#each report.numbers as n (n.label)}
      <li class:warn={n.warn}><b>{n.value}</b><span>{n.label}</span></li>
    {/each}
  </ul>

  <div class="columns">
    <div>
      <h2>{s.readTitle}</h2>
      <ul class="box">
        {#each report.read as line (line)}
          <li>{line}</li>
        {/each}
      </ul>

      <h2>{s.doublesTitle}</h2>
      <ul class="box">
        {#each report.doubles as d (d.page.index)}
          <li>{@render link(d.page, s.page(d.page.label))} {d.text}</li>
        {:else}
          <li class="muted">{s.none}</li>
        {/each}
      </ul>
    </div>

    <div>
      <h2>{s.warningsTitle} ({report.warnings.length})</h2>
      <ul class="box">
        {#each report.warnings as w, i (i)}
          <li>
            {#if w.page}
              {@render link(w.page, s.page(w.page.label))}
            {:else}
              <span class="page none">{s.noPage}</span>
            {/if}
            {w.text}
          </li>
        {:else}
          <li class="muted">{s.none}</li>
        {/each}
      </ul>
    </div>
  </div>

  <h2>{s.hintsTitle} ({report.hints.length})</h2>
  {#if report.hints.length}
    <table class="box">
      <thead>
        <tr>
          <th>{s.hintColumns.page}</th>
          <th>{s.hintColumns.meaning}</th>
          <th>{s.hintColumns.sentence}</th>
          <th>{s.hintColumns.followed}</th>
        </tr>
      </thead>
      <tbody>
        {#each report.hints as h, i (i)}
          <tr>
            <td>{@render link(h.page, h.page.label)}</td>
            <td>{h.meaning}</td>
            <td><q>{h.sentence}</q> <span class="muted">{h.where}</span></td>
            <td>
              <span
                class="pill {h.followed}"
                title={h.followed === 'unused' ? s.hintUnusedNote : undefined}
              >
                {s.followed[h.followed]}
              </span>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <ul class="box"><li class="muted">{s.none}</li></ul>
  {/if}

  <h2>{s.unrecognizedTitle} ({report.unrecognized.length})</h2>
  <p class="muted note">{s.unrecognizedNote}</p>
  <ul class="box">
    {#each report.unrecognized as u, i (i)}
      <li>{@render link(u.page, s.page(u.page.label))} <q>{u.sentence}</q></li>
    {:else}
      <li class="muted">{s.none}</li>
    {/each}
  </ul>
</section>

<style>
  .report {
    max-width: 1100px;
    margin: 0 auto;
  }

  .numbers {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .numbers li {
    display: flex;
    flex-direction: column;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--card);
  }

  .numbers b {
    font-size: 22px;
  }

  .numbers span {
    color: var(--muted);
    font-size: 12px;
  }

  .numbers .warn {
    border-color: var(--accent);
  }

  .numbers .warn b {
    color: var(--accent);
  }

  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    gap: 0 20px;
  }

  h2 {
    margin: 22px 0 8px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .box {
    width: 100%;
    margin: 0;
    padding: 4px 0;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--card);
    list-style: none;
    border-collapse: collapse;
    font-size: 14px;
  }

  ul.box li {
    padding: 6px 12px;
  }

  ul.box li + li {
    border-top: 1px solid var(--line);
  }

  th,
  td {
    padding: 6px 12px;
    text-align: left;
    vertical-align: top;
  }

  th {
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }

  tbody tr {
    border-top: 1px solid var(--line);
  }

  .page {
    padding: 0;
    border: none;
    border-radius: 0;
    background: none;
    color: var(--accent);
    white-space: nowrap;
  }

  button.page:hover {
    text-decoration: underline;
  }

  .page.none {
    color: var(--muted);
  }

  q {
    font-style: italic;
  }

  .muted {
    color: var(--muted);
  }

  .note {
    margin: -4px 0 8px;
    font-size: 13px;
  }

  .pill {
    display: inline-block;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 12px;
    white-space: nowrap;
  }

  .pill.yes {
    background: #1f3a2a;
    color: #8fd6a8;
  }

  .pill.partly {
    background: #3a321c;
    color: var(--accent);
  }

  .pill.no {
    background: #3a1d1d;
    color: #f0a0a0;
  }

  .pill.unused {
    background: var(--line);
    color: var(--muted);
  }
</style>
