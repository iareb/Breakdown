<script lang="ts">
  // Over the page: the selected panel, and the borders where they can be taken. It only draws and
  // marks the places; the gestures are ZoomPage's, and what they do is PageScreen's.
  import type { Border, Rect } from '../core/tree.ts'

  let {
    w,
    h,
    scale,
    borders,
    selected,
    active,
  }: {
    /** The sheet, mm. */
    w: number
    h: number
    /** Pixels per millimetre. */
    scale: number
    borders: Border[]
    selected: Rect | null
    /** The border being dragged, by index. */
    active: number | null
  } = $props()

  /** How thick a border is under the pointer, px, whatever the zoom. */
  const GRAB = 14

  const place = (r: Rect) =>
    `left:${(r.x / w) * 100}%;top:${(r.y / h) * 100}%;` +
    `width:${(r.w / w) * 100}%;height:${(r.h / h) * 100}%`

  /** Wider than the gutter, but never over more than a third of the panels beside it. */
  function grabArea({ rect: r, dir, before, after }: Border): Rect {
    const gutter = dir === 'cols' ? r.w : r.h
    const want = Math.max(0, (GRAB / scale - gutter) / 2)
    const a = Math.min(want, before / 3)
    const b = Math.min(want, after / 3)
    return dir === 'cols'
      ? { ...r, x: r.x - a, w: r.w + a + b }
      : { ...r, y: r.y - a, h: r.h + a + b }
  }
</script>

{#if selected}
  <div class="selected" style={place(selected)}></div>
{/if}
{#each borders as b, i (i)}
  <div
    class="border {b.dir}"
    class:active={active === i}
    data-border={i}
    style={place(grabArea(b))}
  >
    <span></span>
  </div>
{/each}

<style>
  .selected {
    position: absolute;
    box-sizing: border-box;
    outline: 2px solid var(--turn-in);
    background: rgb(138 180 255 / 0.12);
    pointer-events: none;
  }

  .border {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: col-resize;
  }

  .border.rows {
    cursor: row-resize;
  }

  .border span {
    width: 4px;
    height: 100%;
    border-radius: 2px;
  }

  .border.rows span {
    width: 100%;
    height: 4px;
  }

  .border:hover span,
  .border.active span {
    background: var(--accent);
  }
</style>
