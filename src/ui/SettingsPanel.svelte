<script lang="ts">
  // The layout settings, beside the pages so a change shows at once on them.
  import { DEFAULT_LAYOUT_OPTIONS } from '../core/layout.ts'
  import { GUTTER, isDefault, MARGIN, SHOT_WEIGHT, SHOTS } from '../core/settings.ts'
  import type { Shot } from '../core/script.ts'
  import { strings } from '../strings.ts'
  import { changeOptions, session } from './session.svelte.ts'

  let { onclose }: { onclose: () => void } = $props()

  const s = strings.settings
  const options = $derived(session.options)

  const weigh = (shot: Shot, by: number) =>
    changeOptions({
      shotWeights: { ...options.shotWeights, [shot]: options.shotWeights[shot] + by },
    })
</script>

<aside aria-label={s.title}>
  <div class="head">
    <h2>{s.title}</h2>
    <button class="close" aria-label={s.close} onclick={onclose}>×</button>
  </div>

  <h3>{s.page}</h3>
  <label>
    <span>{s.margin}</span>
    <input
      type="range"
      {...MARGIN}
      value={options.margin}
      oninput={(e) => changeOptions({ margin: e.currentTarget.valueAsNumber })}
    />
    <output>{s.mm(options.margin)}</output>
  </label>
  <label>
    <span>{s.gutter}</span>
    <input
      type="range"
      {...GUTTER}
      value={options.gutter}
      oninput={(e) => changeOptions({ gutter: e.currentTarget.valueAsNumber })}
    />
    <output>{s.mm(options.gutter)}</output>
  </label>

  <h3>{s.shots}</h3>
  <label class="check">
    <input
      type="checkbox"
      checked={options.useShots}
      onchange={(e) => changeOptions({ useShots: e.currentTarget.checked })}
    />
    <span>{s.useShots}</span>
  </label>
  <p class="muted">{s.shotsNote}</p>
  <ul class:off={!options.useShots}>
    {#each SHOTS as shot (shot)}
      {@const weight = options.shotWeights[shot]}
      <li>
        <span>{shot}</span>
        <button
          aria-label={s.less(shot)}
          disabled={!options.useShots || weight <= SHOT_WEIGHT.min}
          onclick={() => weigh(shot, -SHOT_WEIGHT.step)}
        >
          −
        </button>
        <output class:changed={weight !== DEFAULT_LAYOUT_OPTIONS.shotWeights[shot]}>
          {s.weight(weight)}
        </output>
        <button
          aria-label={s.more(shot)}
          disabled={!options.useShots || weight >= SHOT_WEIGHT.max}
          onclick={() => weigh(shot, SHOT_WEIGHT.step)}
        >
          +
        </button>
      </li>
    {/each}
  </ul>

  <button disabled={isDefault(options)} onclick={() => changeOptions(DEFAULT_LAYOUT_OPTIONS)}>
    {s.reset}
  </button>
</aside>

<style>
  aside {
    flex: none;
    box-sizing: border-box;
    width: 300px;
    overflow: auto;
    padding: 12px 20px 20px;
    border-left: 1px solid var(--line);
    background: var(--card);
    font-size: 14px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  h3 {
    margin: 18px 0 8px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
  }

  .close {
    padding: 0 8px;
    border: none;
    background: none;
    font-size: 20px;
    line-height: 1.4;
  }

  label {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) 52px;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }

  label input[type='range'] {
    width: 100%;
    margin: 0;
  }

  output {
    text-align: right;
  }

  .check {
    grid-template-columns: auto 1fr;
  }

  .muted {
    margin: 0 0 10px;
    color: var(--muted);
    font-size: 13px;
  }

  ul {
    margin: 0 0 16px;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 28px auto;
    align-items: center;
    gap: 4px;
    padding: 3px 0;
    font-size: 13px;
  }

  li button {
    padding: 1px 9px;
  }

  li output {
    text-align: center;
  }

  .changed {
    color: var(--accent);
    font-weight: 600;
  }

  ul.off {
    opacity: 0.5;
  }

  /* No room beside the pages: over them */
  @media (max-width: 760px) {
    aside {
      position: absolute;
      inset: 0 0 0 auto;
      width: min(300px, 100%);
      box-shadow: -8px 0 24px rgb(0 0 0 / 0.5);
    }
  }
</style>
