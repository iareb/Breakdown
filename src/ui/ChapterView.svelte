<script lang="ts">
  import { chapterCounts, type OpenScript } from '../core/load.ts'
  import { strings } from '../strings.ts'
  import OpenButton from './OpenButton.svelte'
  import { session } from './session.svelte.ts'

  let { script }: { script: OpenScript } = $props()

  const counts = $derived(chapterCounts(script.chapter))
</script>

<header>
  <div class="title">
    <h1>{script.chapter.title || strings.chapter.untitled}</h1>
    <p class="muted">{[script.chapter.author, script.name].filter(Boolean).join(' · ')}</p>
  </div>
  <OpenButton
    label={session.opening !== null ? strings.start.opening : strings.chapter.openAnother}
  />
</header>

<main>
  <ul class="counts">
    <li>{strings.chapter.pages(counts.pages)}</li>
    <li>{strings.chapter.panels(counts.panels)}</li>
    <li>{strings.chapter.balloons(counts.balloons)}</li>
    <li class:warn={counts.warnings > 0}>{strings.chapter.warnings(counts.warnings)}</li>
  </ul>
</main>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 20px;
    border-bottom: 1px solid var(--line);
  }

  .title {
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: 18px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .muted {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }

  main {
    padding: 20px;
  }

  .counts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .counts li {
    padding: 4px 12px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--card);
    font-size: 13px;
  }

  .counts .warn {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
