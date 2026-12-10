<script lang="ts">
  // One page open on its own: the page with zoom, pan and the editing tools, and beside it (below,
  // in a narrow window) why it looks as it does and its script. There is no "edit" mode: a click
  // selects a panel, a border is dragged, and undo puts right what was not meant.
  import { moveBorder } from '../core/edit.ts'
  import { arrangement } from '../core/layout.ts'
  import type { OpenScript } from '../core/load.ts'
  import type { StoryboardContent } from '../core/storyboard.ts'
  import { borders, leafBoxes, type LayoutTree } from '../core/tree.ts'
  import {
    NEW_STATE,
    redo,
    setFrame,
    setLayout,
    shownLayout,
    undo,
    type PageState,
  } from '../core/work.ts'
  import { strings } from '../strings.ts'
  import { pageDetails } from './details.ts'
  import EditLayer from './EditLayer.svelte'
  import { inField } from './keys.ts'
  import PageDetails from './PageDetails.svelte'
  import PanelTools from './PanelTools.svelte'
  import type { Report } from './report.ts'
  import { changePage, session, stepProposal } from './session.svelte.ts'
  import { drawSheet, type Mark } from './sheets.ts'
  import { NO_TOOLS, panelTools, swapPanels, type Edit, type Reshaped } from './tools.ts'
  import ZoomPage, { type Grab } from './ZoomPage.svelte'

  let {
    script,
    report,
    mode,
    index,
    marks,
    onback,
    onpage,
  }: {
    script: OpenScript
    report: Report
    mode: StoryboardContent
    /** The page shown. */
    index: number
    marks: Mark[]
    onback: () => void
    onpage: (index: number) => void
  } = $props()

  const s = strings.pageView

  const page = $derived(script.chapter.pages[index]!)
  const last = $derived(script.chapter.pages.length - 1)
  const history = $derived(session.pages[index] ?? NEW_STATE)
  const work = $derived(history.work)
  const layout = $derived(shownLayout(script, index, work))

  /**
   * A border being dragged: only the page follows it. What is beside and above the page waits for
   * the end, because nothing may change size or place while the pointer is down.
   */
  let drag = $state.raw<{ border: number; tree: LayoutTree } | null>(null)
  const tree = $derived(drag?.tree ?? layout?.tree ?? null)
  const sheet = $derived(
    drawSheet(script, index, mode, drag ? { ...work, layout: drag.tree } : work),
  )
  const boxes = $derived(layout && tree ? leafBoxes(tree, layout.inner, layout.gutter) : [])
  const edges = $derived(layout && tree ? borders(tree, layout.inner, layout.gutter) : [])

  /** The selected panel, by its place in an arrangement: in another one it would be another panel. */
  type Chosen = {
    index: number
    arrangement: string
    leaf: number
    /** What was selected before the operation that gave this arrangement: undoing goes back to it. */
    from?: Chosen | null
    /** What the change of shape that gave it did to the other panels. */
    reshaped?: Reshaped
  }
  let chosen = $state.raw<Chosen | null>(null)
  const selected = $derived(
    chosen && tree && chosen.index === index && chosen.arrangement === arrangement(tree)
      ? (boxes[chosen.leaf] ?? null)
      : null,
  )

  // Not while dragging: the tools wait for the end like the rest of the side column
  const tools = $derived(
    layout && selected && chosen
      ? panelTools(layout.tree, chosen.leaf, layout.inner, layout.gutter)
      : NO_TOOLS,
  )

  /** The selection that waits for a panel to swap with: any other selection ends the wait. */
  let swapFrom = $state.raw<Chosen | null>(null)
  const swapping = $derived(!!selected && swapFrom === chosen)

  function apply({ tree, leaf, reshaped }: Edit) {
    if (!layout || drag) return
    const shown = layout.tree
    chosen = { index, arrangement: arrangement(tree), leaf, from: chosen, reshaped }
    changePage(index, (p) => setLayout(p, tree, shown))
  }

  function back() {
    changePage(index, undo)
    const from = chosen?.from
    if (from && layout && from.arrangement === arrangement(layout.tree)) chosen = from
  }

  function ontap(x: number, y: number) {
    const leaf = boxes.findIndex(
      ({ rect: r }) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h,
    )
    if (swapping) {
      const swapped = layout && swapPanels(layout.tree, chosen!.leaf, leaf)
      swapFrom = null
      // Outside the panels, or on the same one: given up, the selection stays
      if (swapped) apply(swapped)
      return
    }
    chosen = leaf < 0 || !tree ? null : { index, arrangement: arrangement(tree), leaf }
  }

  function grab(target: Element): Grab | null {
    const handle = target.closest<HTMLElement>('[data-border]')
    const from = layout
    if (!handle || !from) return null
    const border = Number(handle.dataset.border)
    const edge = edges[border]!
    const page = index
    const { dir, path, i } = edge
    // Always from the layout as it was when taken, so the border is where the pointer is
    const mine = { border, tree: from.tree }
    drag = mine
    let live: typeof drag = mine
    const held = () => drag !== null && drag === live
    return {
      cursor: dir === 'cols' ? 'col-resize' : 'row-resize',
      move(dx, dy, free) {
        if (!held()) return
        const by = dir === 'cols' ? dx : dy
        const tree = moveBorder(from.tree, path, i, by, from.inner, from.gutter, !free)
        drag = live = { border, tree }
      },
      end() {
        if (!held()) return
        const { tree } = drag!
        drag = null
        // The page has moved on from the change of shape
        if (chosen?.reshaped) chosen = { ...chosen, reshaped: undefined }
        changePage(page, (p) => setLayout(p, tree, from.tree))
      },
      cancel() {
        if (held()) drag = null
      },
    }
  }

  /**
   * A slider being moved shows on the page at every step, but is one change to undo: every step
   * starts again from the page as it was. `made` tells whether anything else changed it since.
   */
  let sliding: { from: PageState; made: PageState } | null = null

  function slide(change: { margin?: number; gutter?: number }) {
    const from = sliding?.made === history ? sliding.from : history
    const { options } = script
    // The settings' value is not one of the page's own: it follows them if they change
    const made = setFrame(from, {
      ...(change.margin !== undefined && {
        margin: change.margin === options.margin ? null : change.margin,
      }),
      ...(change.gutter !== undefined && {
        gutter: change.gutter === options.gutter ? null : change.gutter,
      }),
    })
    sliding = { from, made }
    changePage(index, () => made)
  }

  function step(by: number) {
    const to = index + by
    if (to >= 0 && to <= last) onpage(to)
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.altKey || e.metaKey || inField(e)) return
    const key = e.key.toLowerCase()
    if (drag) {
      // Only giving up the drag: anything else would change the page under the pointer
      if (key !== 'escape') return
      drag = null
    } else if (e.ctrlKey && (key === 'y' || (key === 'z' && e.shiftKey))) changePage(index, redo)
    else if (e.ctrlKey && key === 'z') back()
    else if (e.ctrlKey || e.shiftKey) return
    else if (key === 'arrowleft') step(-1)
    else if (key === 'arrowright') step(1)
    else if (key === 'delete' && tools.remove) apply(tools.remove)
    else if (key === 'escape') {
      if (swapping) swapFrom = null
      else if (selected) chosen = null
      else onback()
    } else return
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
      disabled={index === 0}
      onclick={() => step(-1)}
    >
      ◀
    </button>
    <button aria-label={s.next} title={s.next} disabled={index === last} onclick={() => step(1)}>
      ▶
    </button>
    <button aria-label={s.undo} title={s.undoTitle} disabled={!history.undo.length} onclick={back}>
      ↶
    </button>
    <button
      aria-label={s.redo}
      title={s.redoTitle}
      disabled={!history.redo.length}
      onclick={() => changePage(index, redo)}
    >
      ↷
    </button>
    <h2>{strings.chapter.page(sheet.label)}</h2>
    <span class="muted">{strings.chapter.panels(sheet.panels)}</span>
    <div class="marks">
      {#each marks as m, k (k)}
        <span class="mark {m.tone}" title={m.title || undefined}>{m.text}</span>
      {/each}
    </div>
  </div>

  <!-- Another page starts fitted, its text from the top; another proposal keeps both -->
  {#key index}
    <div class="columns">
      <div class="page">
        <ZoomPage {sheet} {grab} {ontap}>
          {#snippet overlay(scale)}
            <EditLayer
              w={sheet.w}
              h={sheet.h}
              {scale}
              borders={swapping ? [] : edges}
              selected={selected?.rect ?? null}
              active={drag?.border ?? null}
            />
          {/snippet}
        </ZoomPage>
      </div>
      <aside>
        {#if layout}
          <PanelTools
            {tools}
            panels={selected?.leaf.ids ?? null}
            size={selected?.rect ?? null}
            reshaped={chosen?.reshaped ?? null}
            {swapping}
            onedit={apply}
            onswap={() => (swapFrom = swapping ? null : chosen)}
          />
        {/if}
        <div class="details">
          <PageDetails
            {page}
            details={pageDetails(script, report, index, work.layout)}
            proposal={work.proposal}
            proposals={script.proposals[index]?.proposals.length ?? 0}
            edited={!!work.layout}
            selected={selected?.leaf.ids ?? null}
            frame={{
              margin: work.margin ?? script.options.margin,
              gutter: work.gutter ?? script.options.gutter,
            }}
            own={{ margin: work.margin !== null, gutter: work.gutter !== null }}
            onframe={slide}
            onframedone={() => (sliding = null)}
            onframereset={() =>
              changePage(index, (p) => setFrame(p, { margin: null, gutter: null }))}
            onproposal={(by) => stepProposal(index, by)}
            onreset={() => changePage(index, (p) => setLayout(p, null, p.work.layout))}
          />
        </div>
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

  /* Always one line: a mark more must not push the page and the tools down */
  .bar {
    display: flex;
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 12px;
  }

  .bar > :not(.marks) {
    flex: none;
  }

  .marks {
    display: flex;
    gap: 8px;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }

  .marks .mark {
    flex: none;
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

  /* The tools stay in sight while the script scrolls to the selected panel */
  aside {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .details {
    flex: 1;
    min-height: 0;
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

    .bar {
      flex-wrap: wrap;
    }

    aside {
      display: block;
    }

    .details {
      overflow: visible;
      padding: 0;
    }
  }
</style>
