// Saves one storyboard each time its text changes, one write at a time, so an older text can't
// land after a newer one. A text that comes while another is being written waits, and only the
// latest is written.

export type SaveState = 'idle' | 'saved' | 'failed'

export class Saver {
  /** What the file holds, or what is not worth a file. */
  private stored: string
  private wanted: string
  private writing: Promise<void> | null = null
  private readonly write: (text: string) => Promise<void>
  private readonly onstate: (state: SaveState) => void

  constructor(
    stored: string,
    write: (text: string) => Promise<void>,
    onstate: (state: SaveState) => void,
  ) {
    this.stored = this.wanted = stored
    this.write = write
    this.onstate = onstate
  }

  save(text: string) {
    this.wanted = text
    void this.flush()
  }

  /** Writes what is waiting, also after a failure; `false` when it can't be written. */
  async flush(): Promise<boolean> {
    this.writing ??= this.run().finally(() => (this.writing = null))
    await this.writing
    return this.wanted === this.stored
  }

  private async run() {
    while (this.wanted !== this.stored) {
      const text = this.wanted
      try {
        await this.write(text)
      } catch {
        this.onstate('failed')
        return
      }
      this.stored = text
      this.onstate('saved')
    }
  }
}
