# Breakdown

Turns a comic script into page breakdowns you can edit: every page of a chapter laid out on A4 sheets, panel by panel, before the first pencil line.

> **Status:** early. On Windows the app opens a script, proposes a layout for every page, and lets you edit it; your work is saved by itself. You can't export yet, and scripts are opened one at a time (an archive of storyboards comes next). There is no release: to try it, build it from source. An earlier single-file prototype answered the main design questions. Progress is tracked in the [roadmap](docs/roadmap.md).

## Why

In comics, *breakdowns* are the first rough layout of a page, worked out from the script. Doing them by hand for a whole chapter is slow, and redoing them every time the script changes is slower. Breakdown reads the script and does the first pass:

- **The script is the source.** Breakdown reads the Word file and never changes it. When the script changes, it notices and shows which pages changed.
- **Propose, don't impose.** When the script says how a page is laid out ("the first panel is the largest, two thirds of the page"), the proposal follows it; when it doesn't, Breakdown proposes something sensible and says why. You change it in a few gestures, and what you changed by hand stays yours.
- **No text is lost.** Anything Breakdown doesn't understand stays visible as a note.
- **Local and free.** No online services, no language models.

## What works today

- Open a chapter script (DOCX) and see every page as an A4 sheet, in a grid or as printed spreads with the page turns marked
- A proposed layout for every page, built from the panel count, the layout notes in the script and the shot types, with the reasons shown and other proposals to choose from
- Editing: drag panel borders, split and merge panels, change a panel's shape, turn a group, swap panels, give a page its own margins; undo and redo on every page
- Your work saved at every change and found again when you open the script, even if the file was moved or renamed
- Each page with zoom and its script beside it, showing the structure, the text or the lettering
- An import report: what was read, what looks odd, which layout notes the proposals follow
- Settings for margins, gutter and how much each shot type weighs

Scripts are read in the Italian format the app was made for (pages starting with "PAGINA 1", shots such as "PRIMO PIANO").

## Planned features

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
