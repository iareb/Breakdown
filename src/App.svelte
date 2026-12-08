<script lang="ts">
  import { strings } from './strings.ts'
  import ChapterView from './ui/ChapterView.svelte'
  import { session } from './ui/session.svelte.ts'
  import Start from './ui/Start.svelte'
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
  <div class="screen">
    {#if session.script}
      <ChapterView script={session.script} />
    {:else}
      <Start />
    {/if}
  </div>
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

  .close {
    padding: 0 8px;
    border: none;
    background: none;
    color: var(--ink);
    font-size: 20px;
    line-height: 1;
  }
</style>
