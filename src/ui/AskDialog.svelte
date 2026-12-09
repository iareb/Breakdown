<script lang="ts">
  // A question over the whole window, in place of the system's: that one comes with its alert
  // sound. Esc answers no, and so does Enter, since "no" has the focus: nothing is lost by haste.
  let {
    title,
    text,
    yes,
    no,
    onanswer,
  }: {
    title: string
    text: string
    yes: string
    no: string
    onanswer: (answer: boolean) => void
  } = $props()

  const show = (dialog: HTMLDialogElement) => dialog.showModal()
</script>

<dialog {@attach show} aria-labelledby="ask-title" onclose={() => onanswer(false)}>
  <h2 id="ask-title">{title}</h2>
  <p>{text}</p>
  <div>
    <button onclick={() => onanswer(true)}>{yes}</button>
    <!-- svelte-ignore a11y_autofocus (a dialog should say where its focus starts) -->
    <button class="primary" autofocus onclick={() => onanswer(false)}>{no}</button>
  </div>
</dialog>

<style>
  dialog {
    max-width: 420px;
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    color: var(--ink);
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 0.6);
  }

  h2 {
    margin: 0 0 8px;
    font-size: 17px;
  }

  p {
    margin: 0 0 20px;
  }

  div {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
