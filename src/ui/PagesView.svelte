<script lang="ts">
  import type { OpenScript } from '../core/load.ts'
  import { pageLabel, pageShapes, sheetSize, type StoryboardContent } from '../core/storyboard.ts'
  import { strings } from '../strings.ts'
  import PageSvg from './PageSvg.svelte'

  let { script, mode }: { script: OpenScript; mode: StoryboardContent } = $props()

  // Each page with its first proposal, drawn as its PDF page would be
  const sheets = $derived(
    script.chapter.pages.map((page, i) => {
      const first = script.proposals[i]?.proposals[0]
      const { w, h } = sheetSize(page)
      const label = pageLabel(page)
      const shapes = first
        ? pageShapes(
            {
              page,
              tree: first.tree,
              margin: script.options.margin,
              gutter: script.options.gutter,
              letters: {},
            },
            mode,
            strings.storyboard,
          )
        : null
      return { label, w, h, shapes, double: page.double }
    }),
  )
</script>

<ul class="pages">
  {#each sheets as sheet, i (i)}
    <li class:double={sheet.double}>
      <figure>
        {#if sheet.shapes}
          <PageSvg
            shapes={sheet.shapes}
            width={sheet.w}
            height={sheet.h}
            label={strings.chapter.page(sheet.label)}
          />
        {:else}
          <div class="empty" style:aspect-ratio="{sheet.w} / {sheet.h}">
            {strings.chapter.noPanels}
          </div>
        {/if}
        <figcaption>{strings.chapter.page(sheet.label)}</figcaption>
      </figure>
    </li>
  {/each}
</ul>

<style>
  .pages {
    --page: 300px;

    display: flex;
    flex-wrap: wrap;
    gap: 24px 20px;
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

  figure {
    margin: 0;
  }

  figure :global(svg) {
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.5);
  }

  .empty {
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--paper);
    color: #777;
    font-size: 13px;
  }

  figcaption {
    margin-top: 6px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }
</style>
