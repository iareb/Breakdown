<script lang="ts">
  import { strings } from './strings.ts'
  import AskDialog from './ui/AskDialog.svelte'
  import ChapterView from './ui/ChapterView.svelte'
  import { saveAgain, session } from './ui/session.svelte.ts'
  import Start from './ui/Start.svelte'
  import type { Notice } from './ui/storyboards.ts'

  const n = strings.notices

  function words(notice: Notice): string {
    switch (notice.kind) {
      case 'put':
        return (notice.pages.length > 1 ? n.putMany : n.put)(n.pages(notice.pages))
      case 'back':
        return n.back(n.pages(notice.pages))
      case 'copy':
        return n.copy(notice.address)
      default:
        return n[notice.kind]
    }
  }

  const dismiss = (notice: Notice) =>
    (session.notices = session.notices.filter((x) => x !== notice))
</script>

<div class="app">
  {#if session.error}
    <div class="error" role="alert">
      <p>
        <strong>{strings.openError.title(session.error.name)}</strong>
        {strings.openError[session.error.code]}
      </p>
      <button class="close" aria-label={strings.dismiss} onclick={() => (session.error = null)}>
        ×
      </button>
    </div>
  {/if}
  {#if session.saved === 'failed'}
    <div class="error" role="alert">
      <p>{strings.saving.failed}</p>
      <button onclick={saveAgain}>{strings.saving.again}</button>
    </div>
  {/if}
  {#each session.notices as notice (notice)}
    <div class="error notice" role="status">
      <p>{words(notice)}</p>
      <button class="close" aria-label={strings.dismiss} onclick={() => dismiss(notice)}>×</button>
    </div>
  {/each}
  <div class="screen">
    {#if session.script}
      <ChapterView script={session.script} />
    {:else}
      <Start />
    {/if}
  </div>
  {#if session.losing}
    <AskDialog
      title={strings.saving.losingTitle}
      text={strings.saving.losing}
      yes={strings.saving.leave}
      no={strings.saving.stay}
      onanswer={session.losing}
    />
  {/if}
</div>

<style>
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .screen {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .error {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 10px 12px 10px 20px;
    background: #3a1d1d;
    border-bottom: 1px solid #6b2f2f;
  }

  .error p {
    flex: 1;
    margin: 0;
  }

  .notice {
    background: var(--card);
    border-color: var(--line);
  }

  .close {
    padding: 0 8px;
    border: none;
    background: none;
    color: var(--ink);
    font-size: 20px;
    line-height: 1;
  }
</style>
