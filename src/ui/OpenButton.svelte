<script lang="ts">
  import { fromInput, hasDialog, pickScript } from './files.ts'
  import { open, session } from './session.svelte.ts'

  let { label, primary = false }: { label: string; primary?: boolean } = $props()

  function chosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    // Cleared, so choosing the same file again opens it again
    input.value = ''
    if (file) open(async () => fromInput(file))
  }
</script>

{#if hasDialog}
  <button class:primary disabled={session.opening !== null} onclick={() => open(pickScript)}>
    {label}
  </button>
{:else}
  <!-- A plain browser (`pnpm dev`) has no system dialog: a file input stands in for it -->
  <label class="button" class:primary class:disabled={session.opening !== null}>
    {label}
    <input
      type="file"
      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      disabled={session.opening !== null}
      onchange={chosen}
    />
  </label>
{/if}

<style>
  input {
    display: none;
  }
</style>
