<script lang="ts">
  // The selected panel and its tools. Every button keeps its place, whatever is selected: one that
  // can't apply is off and says why, so nothing moves under the pointer between two clicks.
  import type { Rect } from '../core/tree.ts'
  import { strings } from '../strings.ts'
  import type { Edit, Merge, PanelTools } from './tools.ts'

  let {
    tools,
    panels,
    size,
    onedit,
  }: {
    tools: PanelTools
    /** The script panels in the selected frame: none for an added one, `null` with none selected. */
    panels: number[] | null
    size: Rect | null
    onedit: (edit: Edit) => void
  } = $props()

  const s = strings.tools
  const merged = $derived((panels?.length ?? 0) > 1)
</script>

{#snippet tool(label: string, title: string, edit: Edit | null | undefined)}
  <button {title} disabled={!edit} onclick={() => edit && onedit(edit)}>{label}</button>
{/snippet}

{#snippet merge(side: 'before' | 'after', m: Merge | null)}
  {@render tool(
    m ? s.merge(m.towards, m.panels) : s.mergeNone[tools.group][side],
    !panels ? s.select : m ? s.mergeTitle(m.panels) : s.noNeighbour,
    m?.edit,
  )}
{/snippet}

<p class="selection" class:muted={!panels}>
  {panels && size ? s.selection(panels, size.w, size.h) : s.hint}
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

  button:nth-child(n + 4) {
    grid-column: span 3;
  }
</style>
