<script lang="ts">
  // The selected panel and its tools. Every button keeps its place, whatever is selected: one that
  // can't apply is off and says why, so nothing moves under the pointer between two clicks.
  import type { Rect } from '../core/tree.ts'
  import { strings } from '../strings.ts'
  import type { Edit, Merge, PanelTools, Reshaped, ShapeTool } from './tools.ts'

  let {
    tools,
    panels,
    size,
    reshaped,
    swapping,
    onedit,
    onswap,
  }: {
    tools: PanelTools
    /** The script panels in the selected frame: none for an added one, `null` with none selected. */
    panels: number[] | null
    size: Rect | null
    /** What the last change of shape did to the other panels, right after it. */
    reshaped: Reshaped | null
    /** Waiting for a click on the panel to swap with. */
    swapping: boolean
    onedit: (edit: Edit) => void
    /** Starts the swap, or gives it up. */
    onswap: () => void
  } = $props()

  const s = strings.tools
  const merged = $derived((panels?.length ?? 0) > 1)
</script>

{#snippet tool(label: string, title: string, edit: Edit | null | undefined)}
  <button {title} disabled={!edit} onclick={() => edit && onedit(edit)}>{label}</button>
{/snippet}

{#snippet shape(label: string, already: string, t: ShapeTool)}
  {@render tool(
    label,
    !panels
      ? s.select
      : t.kind === 'unchanged'
        ? already
        : t.edit?.reshaped
          ? s.shapeTitle(t.edit.reshaped)
          : s.shapeImpossible,
    t.edit,
  )}
{/snippet}

{#snippet group(dir: 'rows' | 'cols', edit: Edit | null)}
  {@render tool(
    s.group[dir],
    !panels
      ? s.select
      : !tools.before && !tools.after
        ? s.groupAlone
        : edit
          ? s.groupTitle[dir](tools.siblings)
          : tools.group === dir
            ? s.groupAlready
            : s.tooSmall,
    edit,
  )}
{/snippet}

{#snippet merge(side: 'before' | 'after', m: Merge | null)}
  {@render tool(
    m ? s.merge(m.towards, m.panels) : s.mergeNone[tools.group][side],
    !panels ? s.select : m ? s.mergeTitle(m.panels) : s.noNeighbour,
    m?.edit,
  )}
{/snippet}

<p class="selection" class:muted={!panels}>
  {#if panels && size}
    {s.selection(panels, size.w, size.h)}
    {#if swapping}
      <br /><b>{s.swapping}</b>
    {:else if reshaped}
      <br /><b>{s.reshaped(reshaped)}</b>
    {/if}
  {:else}
    {s.hint}
  {/if}
</p>
<div class="tools" role="group" aria-label={s.title}>
  {@render tool(
    merged ? s.separateCols : s.splitCols,
    !panels ? s.select : !tools.cols ? s.tooSmall : merged ? s.separateTitle : s.splitColsTitle,
    tools.cols,
  )}
  {@render tool(
    merged ? s.separateRows : s.splitRows,
    !panels ? s.select : !tools.rows ? s.tooSmall : merged ? s.separateTitle : s.splitRowsTitle,
    tools.rows,
  )}
  {@render tool(
    s.remove,
    !panels ? s.select : panels.length ? s.removeScript : tools.remove ? s.removeTitle : s.tooSmall,
    tools.remove,
  )}
  {@render merge('before', tools.before)}
  {@render merge('after', tools.after)}
  {@render shape(s.horizontal, s.alreadyHorizontal, tools.horizontal)}
  {@render shape(s.vertical, s.alreadyVertical, tools.vertical)}
  <button
    title={!panels ? s.select : tools.swap ? s.swapTitle : s.groupAlone}
    disabled={!tools.swap}
    aria-pressed={swapping}
    class:on={swapping}
    onclick={onswap}
  >
    {s.swap}
  </button>
  {@render group('cols', tools.groupCols)}
  {@render group('rows', tools.groupRows)}
</div>

<style>
  /* Two lines kept, so selecting a panel moves nothing below */
  .selection {
    min-height: 2.9em;
    margin: 0 0 8px;
    font-size: 13px;
  }

  .muted {
    color: var(--muted);
  }

  .tools {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 6px;
    padding-bottom: 12px;
  }

  button {
    grid-column: span 2;
    padding: 5px 4px;
    overflow: hidden;
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Three to a row, then two, and again */
  button:nth-child(5n + 4),
  button:nth-child(5n + 5) {
    grid-column: span 3;
  }

  button.on {
    border-color: var(--accent);
    color: var(--accent);
  }

  b {
    color: var(--accent);
    font-weight: 600;
  }
</style>
