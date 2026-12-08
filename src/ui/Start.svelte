<script lang="ts">
  import { strings } from '../strings.ts'
  import OpenButton from './OpenButton.svelte'
  import { session } from './session.svelte.ts'
</script>

<main>
  <svg class="mark" viewBox="0 0 64 88" aria-hidden="true">
    <rect x="1" y="1" width="62" height="86" rx="2" />
    <path d="M8 8h48v26H8zM8 40h22v40H8zM36 40h20v18H36zM36 62h20v18H36z" />
  </svg>
  <h1>{strings.appName}</h1>
  <p class="tagline">{strings.tagline}</p>
  <div class="open">
    <OpenButton
      label={session.opening !== null ? strings.start.opening : strings.start.open}
      primary
    />
  </div>
  <p class="muted">{strings.start.hint}</p>
</main>

<style>
  main {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 16px;
    text-align: center;
    box-sizing: border-box;
  }

  .mark {
    width: 64px;
    margin-bottom: 12px;
  }

  .mark rect {
    fill: var(--paper);
  }

  .mark path {
    fill: none;
    stroke: var(--bg);
    stroke-width: 2.5;
  }

  h1 {
    margin: 0;
    font-size: 28px;
    letter-spacing: 0.02em;
  }

  .tagline {
    margin: 0;
    color: var(--accent);
  }

  .open {
    margin-top: 24px;
  }

  .muted {
    max-width: 32em;
    margin: 12px 0 0;
    color: var(--muted);
    font-size: 13px;
  }
</style>
