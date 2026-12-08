/**
 * Every sentence the interface shows, in one place. Components import from here and never
 * write user-facing text inline, so an Italian version can be added later without touching
 * them (docs/design.md, "Interface language").
 */
export const strings = {
  appName: 'Breakdown',
  tagline: 'From comic script to page breakdowns.',
  emptyArchive: 'Nothing here yet. Opening scripts comes in a later milestone.',
  /** Printed in the storyboard PDF. */
  storyboard: {
    added: 'added',
    addedPanel: 'Added panel, no text',
    footer: (title: string, page: string) => `${title} · p. ${page}`,
  },
} as const
