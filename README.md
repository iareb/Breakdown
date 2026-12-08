# Breakdown

Turns a comic script into page breakdowns you can edit: every page of a chapter laid out on A4 sheets, panel by panel, before the first pencil line.

> **Status:** early. The core (reading the script, proposing layouts, editing them, reloading, lettering and the PDF) is written and tested, but there is no interface yet: nothing to use. An earlier single-file prototype answered the main design questions. Progress is tracked in the [roadmap](docs/roadmap.md).

## Why

In comics, *breakdowns* are the first rough layout of a page, worked out from the script. Doing them by hand for a whole chapter is slow, and redoing them every time the script changes is slower. Breakdown reads the script and does the first pass:

- **The script is the source.** Breakdown reads the Word file and never changes it. When the script changes, it notices and shows which pages changed.
- **Propose, don't impose.** When the script says how a page is laid out ("the first panel is the largest, two thirds of the page"), the proposal follows it; when it doesn't, Breakdown proposes something sensible and says why. You change it in a few gestures, and what you changed by hand stays yours.
- **No text is lost.** Anything Breakdown doesn't understand stays visible as a note.
- **Local and free.** No online services, no language models.

## Planned features

- Open a chapter script (DOCX) and see every page as an A4 sheet, in a grid or as printed spreads
- A proposed layout for every page, built from the panel count, the layout notes in the script and the shot types, with the reasons shown
- Editing: drag panel borders, split and merge panels, change a panel's shape, swap panels, undo and redo
- An archive of storyboards that opens with the app
- Follow the script file and reload it, keeping your layouts
- Lettering: balloons, captions and sound effects placed in the panels, with checks for space and reading order
- Export to PDF: structure, text, lettering, or blank panel borders to draw on
- Windows and Android first, from one codebase

Built with [Tauri 2](https://tauri.app), [Svelte 5](https://svelte.dev), TypeScript and Rust. See the [design document](docs/design.md) for the full plan.

## Development

See [docs/setup.md](docs/setup.md) to set up Windows, Linux or Android and run the app.

## License

[MIT](LICENSE)
