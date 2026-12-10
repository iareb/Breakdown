<script lang="ts">
  // Margin and gutter as two sliders: for every page in the settings, for one page beside it.
  import { GUTTER, MARGIN } from '../core/settings.ts'
  import { strings } from '../strings.ts'

  type Frame = { margin: number; gutter: number }

  let {
    margin,
    gutter,
    own = {},
    oninput,
    onrelease,
  }: Frame & {
    /** Which of the two to point out, as the page's own. */
    own?: { margin?: boolean; gutter?: boolean }
    /** At every step of a slider. */
    oninput: (change: Partial<Frame>) => void
    /** When a slider is let go. */
    onrelease?: () => void
  } = $props()

  const s = strings.settings
</script>

<label>
  <span>{s.margin}</span>
  <input
    type="range"
    {...MARGIN}
    value={margin}
    oninput={(e) => oninput({ margin: e.currentTarget.valueAsNumber })}
    onchange={onrelease}
  />
  <output class:own={own.margin}>{s.mm(margin)}</output>
</label>
<label>
  <span>{s.gutter}</span>
  <input
    type="range"
    {...GUTTER}
    value={gutter}
    oninput={(e) => oninput({ gutter: e.currentTarget.valueAsNumber })}
    onchange={onrelease}
  />
  <output class:own={own.gutter}>{s.mm(gutter)}</output>
</label>

<style>
  label {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) 52px;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
    font-size: 14px;
  }

  input {
    width: 100%;
    margin: 0;
  }

  output {
    text-align: right;
  }

  .own {
    color: var(--good);
    font-weight: 600;
  }
</style>
