<script lang="ts">
  // Beside the page: whether it shows a proposal or the user's layout, why it looks as it does, the warnings, the page's notes and its script, read-only.
  import type { Balloon, Page } from '../core/script.ts'
  import { strings } from '../strings.ts'
  import FrameSliders from './FrameSliders.svelte'
  import type { PageDetails } from './details.ts'

  let {
    page,
    details,
    proposal,
    proposals,
    edited,
    selected,
    frame,
    own,
    onframe,
    onframedone,
    onframereset,
    onproposal,
    onreset,
  }: {
    page: Page
    details: PageDetails
    /** The proposal shown, from 0, of how many. */
    proposal: number
    proposals: number
    /** The page has a layout of the user's. */
    edited: boolean
    /** The script panels in the selected frame, by position; `null` with no frame selected. */
    selected: number[] | null
    /** The margin and gutter the page shows, and which are its own. */
    frame: { margin: number; gutter: number }
    own: { margin: boolean; gutter: boolean }
    /** While a slider moves, and when it is let go. */
    onframe: (change: { margin?: number; gutter?: number }) => void
    onframedone: () => void
    onframereset: () => void
    onproposal: (by: number) => void
    /** Back to the proposal. */
    onreset: () => void
  } = $props()

  const s = strings.pageView
  const sections: HTMLElement[] = $state([])
  const first = $derived(selected?.[0])

  // Selecting a panel shows its script; in a narrow window the script is below the page, and
  // scrolling there would take the page away
  $effect(() => {
    if (first !== undefined && matchMedia('(min-width: 761px)').matches)
      sections[first - 1]?.scrollIntoView({ block: 'nearest' })
  })

  const FOLLOWED = { yes: '✓', partly: '◐', no: '✗', unused: '–' }
</script>

{#snippet balloon(b: Balloon)}
  <div class="balloon {b.type}">
    <span class="speaker">
      {[b.speaker || s.noSpeaker, b.type === 'thought' ? s.thought : '', b.off ? s.off : '']
        .filter(Boolean)
        .join(' · ')}
    </span>
    <p>
      {#each b.runs as r, i (i)}<span
          class:bold={r.bold}
          class:italic={r.italic}
          class:underline={r.underline}
        >
          {r.text}
        </span>{/each}
    </p>
  </div>
{/snippet}

{#if edited}
  <div class="proposal">
    <b class="edited">{s.edited}</b>
    <button onclick={onreset}>{s.reset(proposal + 1)}</button>
  </div>
  <p class="differs">
    {details.differs.length ? s.differs(details.differs) : s.asScript}
  </p>
{:else if proposals > 0}
  <div class="proposal">
    <b>{s.proposal(proposal + 1, proposals)}</b>
    <button
      aria-label={s.previousProposal}
      title={s.previousProposal}
      disabled={proposals < 2}
      onclick={() => onproposal(-1)}
    >
      ◀
    </button>
    <button disabled={proposals < 2} onclick={() => onproposal(1)}>{s.another}</button>
  </div>
{/if}

{#if proposals > 0}
  <div class="frame">
    <h3>{s.frame}</h3>
    <button disabled={!own.margin && !own.gutter} onclick={onframereset}>{s.frameReset}</button>
  </div>
  <FrameSliders {...frame} {own} oninput={onframe} onrelease={onframedone} />

  <h3>{edited ? s.whyEdited : s.why}</h3>
  <ul>
    {#each details.reasons as r, i (i)}
      {#if r.kind === 'hint'}
        <li>
          <span
            class="sign {r.followed}"
            role="img"
            aria-label={strings.report.followed[r.followed]}
            title={r.followed === 'unused'
              ? strings.report.hintUnusedNote
              : strings.report.followed[r.followed]}
          >
            {FOLLOWED[r.followed]}
          </span>
          <span>{r.text} <span class="muted"><q>{r.sentence}</q> {r.where}</span></span>
        </li>
      {:else}
        <li>
          <span class="sign" aria-hidden="true">{r.larger ? '▲' : '▼'}</span>
          <span>{r.text} <span class="muted">{r.source}</span></span>
        </li>
      {/if}
    {:else}
      <li class="muted">{s.noReasons}</li>
    {/each}
  </ul>
{/if}

{#if details.warnings.length}
  <h3>{s.warnings}</h3>
  <ul>
    {#each details.warnings as w, i (i)}
      <li><span class="sign partly" aria-hidden="true">⚠</span> <span>{w}</span></li>
    {/each}
  </ul>
{/if}

{#if details.notes.length}
  <h3>{s.notes}</h3>
  <ul>
    {#each details.notes as n, i (i)}
      <li class="note">
        <p>{n.text}</p>
        <span class="read" class:yes={n.read !== 'no'}>{s.noteRead[n.read]}</span>
      </li>
    {/each}
  </ul>
{/if}

{#if page.panels.length || page.orphanBalloons.length}
  <h3>{s.script}</h3>
{/if}
{#if page.orphanBalloons.length}
  <section>
    <h4>{s.outside}</h4>
    {#each page.orphanBalloons as b, i (i)}{@render balloon(b)}{/each}
  </section>
{/if}
{#each page.panels as panel, i (i)}
  <section class:selected={selected?.includes(i + 1)} bind:this={sections[i]}>
    <h4>
      {s.panel(i + 1)}
      {#if panel.shot}<span class="mark">{panel.shot}</span>{/if}
      {#if panel.number !== i + 1}<span class="muted">{s.writtenAs(panel.number)}</span>{/if}
    </h4>
    {#if panel.description}
      <p>{panel.description}</p>
    {:else}
      <p class="muted">{s.noDescription}</p>
    {/if}
    {#each panel.balloons as b, k (k)}{@render balloon(b)}{/each}
  </section>
{/each}

<style>
  .differs {
    margin-top: 6px;
    color: var(--muted);
    font-size: 13px;
  }

  .edited {
    color: var(--good);
  }

  .frame {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .frame button {
    padding: 2px 8px;
    font-size: 12px;
  }

  .proposal {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  /* Wide enough for "24 of 24", so the buttons stay under the pointer */
  .proposal b {
    min-width: 136px;
  }

  .proposal button {
    padding: 4px 10px;
  }

  h3 {
    margin: 20px 0 8px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
  }

  ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 14px;
  }

  li:not(.note) {
    display: flex;
    gap: 8px;
  }

  .sign {
    flex: none;
    width: 16px;
    color: var(--muted);
    text-align: center;
  }

  .sign.yes {
    color: var(--good);
  }

  .sign.partly {
    color: var(--accent);
  }

  .sign.no {
    color: #f08a8a;
  }

  .muted {
    color: var(--muted);
    font-weight: normal;
  }

  .read {
    color: var(--muted);
    font-size: 12px;
  }

  .read.yes {
    color: var(--good);
  }

  section {
    padding: 10px 0;
    border-top: 1px solid var(--line);
    font-size: 14px;
  }

  section.selected {
    box-shadow: inset 3px 0 var(--turn-in);
    padding-left: 10px;
    background: rgb(138 180 255 / 0.08);
  }

  h4 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 4px;
    font-size: 14px;
  }

  p {
    margin: 0;
    white-space: pre-line;
    overflow-wrap: anywhere;
    user-select: text;
  }

  .balloon {
    margin-top: 8px;
    padding-left: 10px;
    border-left: 2px solid var(--line);
  }

  .balloon.caption,
  .balloon.narration {
    border-color: var(--accent);
  }

  .balloon.sfx {
    border-color: #f08a8a;
  }

  .balloon.thought {
    border-left-style: dashed;
  }

  .speaker {
    color: var(--muted);
    font-size: 12px;
  }

  .bold {
    font-weight: 700;
  }

  .italic {
    font-style: italic;
  }

  .underline {
    text-decoration: underline;
  }
</style>
