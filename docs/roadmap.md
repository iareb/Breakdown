# Roadmap

How we get from an empty repo to a first usable version. The reasons behind each milestone are in the [design document](design.md); this file breaks them into concrete steps.

## Workflow

Breakdown has a single maintainer, so there are no pull requests: work lands directly on `main`.

1. The agent makes the change in the working tree and runs it locally.
2. The agent hands over a commit message and a short manual checklist (how to try it in under 5 minutes).
3. The maintainer runs the checklist, commits and pushes.
4. CI runs on every push to `main`. A red CI is fixed before anything else.

Spikes (M0.5) live on throwaway branches named `spike/<name>` that are never merged; only their write-up in `docs/spikes/` lands on `main`.

## Status

| Milestone | State |
| --- | --- |
| Prototype (single HTML file, outside the repo) | **Done** (Dec 5, 2026): validated by the author, see the [design document](design.md#the-prototype) |
| M0 — Skeleton | **Done** (Dec 6, 2026): `pnpm check` and `pnpm test` pass, the app opens on Windows, CI green on Ubuntu and Windows |
| M0.5 — Risk check | **Done** (Dec 7, 2026): four spikes, see below; on a phone the script is checked once when a storyboard opens |
| M1 — Core | **Done** (Dec 8, 2026): the prototype's core in `src/core/`, module by module with tests; on the real scripts the same results as the prototype |
| M2 — View and proposal | **Done** (Dec 9, 2026): a script opens on Windows with its report, grid, spreads, pages and settings |
| M3 — Editing and saving | **Done** (Dec 10, 2026): every page can be edited, with undo, and the work is saved by itself |

The prototype already showed, in throwaway form, what M2 to M6 will do: the milestones below rebuild it with clean code, tests and mobile. No time estimates yet: they come after the M0.5 spikes, as for Gutter.

## M0 — Skeleton

| Step | Content | How to try it |
| --- | --- | --- |
| 0.1 Scaffold | Tauri 2 + Svelte 5 + TypeScript + Vite with pnpm, configuration from Gutter; a dark window with the app's name; icons from `app-icon.svg` | `pnpm tauri dev` opens the window |
| 0.2 Tooling | ESLint, Prettier, `svelte-check`, Vitest, clippy, rustfmt; a first core module with its test (the 64-bit FNV-1a fingerprint the archive will use) | `pnpm check` and `pnpm test` pass |
| 0.3 CI | GitHub Actions on every push: checks, tests, build on Windows and Ubuntu | Green check next to the commit on GitHub |
| 0.4 Docs | `AGENTS.md`, `CLAUDE.md`, README, design document, this roadmap, setup guide, `fixtures/README.md` | Read on GitHub |
| 0.5 Issue templates | Bug report form with steps to reproduce | Opening a new issue on GitHub shows the form |

## M0.5 — Risk check on mobile and desktop

Each spike answers one yes/no question. Results go to `docs/spikes/<name>.md` with numbers and screenshots; every "no" updates `design.md` before M1 starts.

| Spike | Question |
| --- | --- |
| `android-docx` **(done)** | Does a DOCX picked with Android's system picker open, and open again after the app was closed? (as Gutter's `android-library` spike) Do its date and size change when Google Drive brings a version edited elsewhere? **Yes from Google Drive, and again after the app was closed; following it costs too much on a phone and Drive gave the old version: one check when a storyboard opens** ([report](spikes/android-docx.md)) |
| `follow-file` **(done)** | Can the app follow the file's changes (polling or OS notifications)? At what cost, on the Google Drive disk and with Word's saves? **Yes on the computer, by polling every second; no measurable cost** ([report](spikes/follow-file.md)). On Android, see `android-docx` |
| `save-pdf` **(done)** | Can a PDF made by the app be saved or shared on Android and on Windows? **Yes: the save dialog on Windows; "Save to…" and "Share" on Android** ([report](spikes/save-pdf.md)) |
| `touch-editing` **(done)** | Does dragging borders and balloons with a finger, next to pinch zoom, stay precise? **Yes: borders and balloons end where the finger lifts, at 90 frames a second; a pinch zooms around the fingers and moves nothing; Gutter's view module reused as it is** ([report](spikes/touch-editing.md)) |

## M1 — Core in TypeScript, with tests

The prototype's DOM-free core, ported module by module into `src/core/` and rewritten with types. Each module lands with its tests.

| Step | Content | How to try it |
| --- | --- | --- |
| 1.1 Test scripts **(done)** | `pnpm fixtures` generates four made-up DOCX scripts in `fixtures/generated/` with every quirk of the real format, each with its expected result (see [fixtures/README.md](../fixtures/README.md)). Checked against the prototype's parser: same pages, panels, balloons, hints and warnings | The files open in Word with the Comics styles |
| 1.2 Reading DOCX **(done)** | `src/core/docx.ts`: ZIP and XML read without a DOM (`zip.ts`, `xml.ts`), into paragraphs with style id and name, runs of bold, italic and underline, split runs joined; tables kept as text; deleted text left out. A broken file gives a coded error (not a ZIP, old `.doc` or password, not a document, damaged) | Every paragraph of the four generated scripts read back as written, plus tests on odd documents (revisions, text boxes, content controls, character styles, Strict namespace) |
| 1.3 Parser **(done)** | `src/core/classify.ts` says what each paragraph is in the Comics format (by Word style, or by text); `src/core/parse.ts` builds chapter, pages, panels, page notes and balloons (`script.ts`), settles double pages and splashes from all signals and gives the import report's warnings, with their details | Every generated script gives exactly its expected file. On the real scripts, as the prototype reads them, the same result page by page: 63 / 263 / 217, same notes, balloon types and speakers |
| 1.4 Layout hints **(done)** | `src/core/hints.ts`: subjects (which panels) and predicates (largest, small, fraction of the page, horizontal, vertical, stacked, in a row, growing) as tables of rules; a sentence without a subject takes the previous one's; each page gets its hints and the note sentences that give none | Every sentence of the generated scripts recognized with its expected meaning, the two non-layout notes listed. On the real scripts the same 27 hints and 4 unrecognized sentences as the prototype |
| 1.5 Layout engine **(done)** | `src/core/tree.ts`: the tree of rows and columns, its rectangles and a validity check. `src/core/layout.ts`: every structure up to 4 bands, 3 cells and 3 in a stack, scored on hints, target areas (hints, then shot weights from an editable table), shapes and variety; the best 24 per page are the proposals ("another proposal" moves along them), each with how well it follows each hint, and the page with the shots that weighed. Panels now carry their shot (`classify.ts`) | Valid, deterministic proposals inside the margins; on the generated scripts every hint about size, place and order followed. On the real scripts the same 24 proposals as the prototype on all 63 pages, same scores; hints 24 satisfied, 2 in part, 1 not |
| 1.6 Editing operations **(done)** | `src/core/edit.ts`, pure functions on the tree: split, merge, delete added panels, swap, group arrangement, panel shape (proportions first, then turning the group, saying which other panels changed), moving a border with snaps, minimum size kept by every operation; `scriptDiff` says how a layout differs from the script (added, merged, order) | Over 4,000 random operations on every generated page: always a valid tree, never a panel under the minimum, every kind of operation applied hundreds of times |
| 1.7 Spreads, diff and adaptation **(done)** | `src/core/spreads.ts`: printed spreads, page 1 alone on the right, a double page starting on an odd page on a spread of its own. `src/core/reload.ts`: comparing two versions page by page (same, text, panels, added, removed), adapting a user's layout to a new panel count, and carrying the work over on reload with marks that stay until "Mark as reviewed"; removed pages with a user's layout reported. The chapter fingerprint of the archive | Tests on the basic script edited by hand (a balloon rewritten, a panel added and one removed, a page removed and one added, a page made double, the count written in digits). On the real scripts the same spreads as the prototype |
| 1.8 Lettering and PDF writer **(done)** | `src/core/metrics.ts`: Helvetica's widths, so text is measured as the PDF sets it. `src/core/lettering.ts`: words with their bold, lines, text that shrinks to fit (down to 2 mm), automatic placement in script order (speakers alternating left and right, captions on the left, sound effects in the middle), the user's edits over it, and the checks (text that doesn't fit, balloons outside the panel, crowded panel, overlaps, reading order). `src/core/pdf.ts`: the PDF writer. `src/core/storyboard.ts`: a page drawn in its four contents (structure, text, lettering, blank) and the chapter's storyboard as a PDF | On every proposal of the generated scripts and on 4,000 random panels, no balloon its text overflows and no two that overlap; where the text is too much, the balloons leave the panel and the check says so. The PDFs open with the expected pages and sizes (A4, double pages twice as wide), read back by the tests and by MuPDF. On the real scripts the same 217 balloons and the same PDF pages as the prototype |

## M2 — View and proposal (desktop)

Importing a script, the import report, the chapter grid, the page view with the proposal and its reasons, spreads. Nothing is saved yet (M3): the app shows one script at a time, until it closes.

| Step | Content | How to try it |
| --- | --- | --- |
| 2.1 Opening a script **(done)** | "Open script…" on the opening screen (the archive replaces it in M4): the system's open dialog (Tauri's dialog plugin, as in Gutter), Rust reads the bytes, the core parses them and proposes every page. A file that can't be read says why in words (not a ZIP, old `.doc` or password, not a document, damaged). In a plain browser (`pnpm dev`) a file input stands in for the dialog | Each generated script opens and shows its title and its numbers of pages, panels and balloons; a renamed text file and a damaged DOCX each give their message (a DOCX cut short is now "damaged", no longer "not a Word document") |
| 2.2 Import report **(done)** | The numbers, every warning in words with its page, the layout hints read with how the shown proposal follows each, double pages and splashes, the note sentences that give none. The sentences live in `src/strings.ts` (hint meanings too, no longer in the core), the formatting is a tested module (`src/ui/report.ts`). Pages become links once there is a page to open (2.4, 2.5) | Each generated script's report lists exactly its expected warnings and hints |
| 2.3 Drawing a page **(done)** | A page is drawn once, on a canvas (`src/core/canvas.ts`): the PDF writer, or a recorder whose shapes the screen shows as SVG (`PageSvg.svelte`), so the screen shows exactly what the PDF prints. Double pages twice as wide; three modes: structure (numbers and shots), text (description and dialogue, flowing as in the PDF), lettering (balloons placed by the core). Each text is stretched to its Helvetica width, so lines end as in the PDF (the system's Arial differs by 0.3% on average). A "Pages" tab shows every page of the chapter with its first proposal | Every page of the generated scripts, in every mode, draws the same shapes as its PDF page (tested); the PDF still the prototype's, byte for byte |
| 2.4 Chapter grid and spreads **(done)** | Every page as a thumbnail in a grid, with marks for double pages, splashes, warnings and hints not followed (taken from the report, so the two agree), and a size slider; or as printed spreads, page 1 alone on the right, page turns marked (↻ on the last panel before turning, ▶ on the first after; `pageTurns` in the core), empty sides named (inside cover, missing page, empty before a double page that can't start there). A click, on a thumbnail, a spread or a page in the report, opens the page large; back returns to the tab where it was left | The generated scripts in both views; the double page on its spread, the misaligned one on its own |
| 2.5 Page view **(done)** | The page with zoom and pan (Gutter's `view.ts`, as in the `touch-editing` spike, now in `src/core/`: Ctrl+wheel or pinch, drag, double click, + − 0), previous and next page (also ← →), the three modes; the page's script text, read-only; the reasons for the proposal (each hint and how well it is followed, the shots that weighed); "another proposal" moves along the proposals, at most 24, and the grid, spreads and report follow the one shown. Two structures that give the same arrangement now count as one proposal: before, "another proposal" could show the same page again | On `hints.docx` every page shows its hints and reasons; "another proposal" goes through all the proposals, each different, and back |
| 2.6 Settings **(done)** | Shot weights in an editable table, shots on or off, margins and gutter, in a panel beside the pages; proposals recomputed at once, and a page where another proposal was chosen keeps that arrangement. Kept in the webview's storage until M4 settles where settings live: only what differs from the defaults (`src/core/settings.ts`), so a default tuned later reaches whoever never changed it | Changing a weight or the margin changes the proposals at once, and stays after closing the app |

## M3 — Editing and saving

The operations are in the core since M1 (`src/core/edit.ts`); this milestone gives them an interface, a history and a place to be saved. Decided on December 9, 2026: the tools are always at hand in the page view, with no "edit" mode to switch on; the work is saved in one JSON file per storyboard; moving a panel to another page is left for later, because every page holds exactly its own script panels.

| Step | Content | How to try it |
| --- | --- | --- |
| 3.1 Borders, undo and redo **(done)** | A click selects a panel, a border is dragged with snaps (Alt moves freely). The first change makes the page the user's: no proposal or setting recomputes it. Undo and redo per page, "Back to the proposal", a mark on edited pages; hints are judged on the layout shown | Every border of the generated scripts ends where the pointer lifts, or at a snap or the minimum; undo goes back to the proposal |
| 3.2 Saving **(done)** | The layouts and the chosen proposals saved at every change, one JSON file per storyboard in the app's data folder (`src/core/saved.ts`, `src-tauri/src/storyboards.rs`), found again when the script is opened, also if it was moved or renamed; a copy shares the original's storyboard. If the script changed meanwhile, a layout that no longer holds its page's panels is set aside and reported, never deleted, and comes back if the panels do (the real comparison is M5). A file that is damaged or from a newer version is left alone; a save that fails is said, and tried again | In the app: edit and close at once, or kill it 150 ms after an edit, and everything is there; a page that loses a panel and gets it back; the script renamed and copied, every page drawn the same; a refused write, a damaged file, a newer one |
| 3.3 Split, merge, delete **(done)** | Tools for the selected panel, always in sight beside the page: split it side by side or stacked, merge it with what is before or after it in its group (the button names the panels), separate a merged one, delete an added one (also Del). Each tool is worked out beforehand (`src/ui/tools.ts`), so one that can't apply is off and says why. The page says how it differs from the script, and so does a mark in the grid; undo also gives the selection back | Every tool on every panel of two generated scripts (194 operations), each changing the page and undone to the same drawing, in a large and in a small window; a merged page closed and reopened |
| 3.4 Shape, group, swap **(done)** | More tools for the selected panel: make it horizontal or vertical, saying before (on the button) and after which other panels change shape; its group side by side or stacked; "Swap with…", then a click on the other panel: the two change places, the frames stay (Esc gives up) | Every tool on every panel of two generated scripts (195 operations), in a large and in a small window, each undone to the same drawing and selection |
| 3.5 A page's own margins, and closing **(done)** | Margin and gutter for one page, beside it: the layout or the proposal stays, hints are judged in the new frame. A slider's whole movement is one change to undo; the settings' value is not the page's own, so it follows them. A mark in the grid. The storyboard's file goes to format 2; format 1 is still read | A nine-page chapter edited page by page with a mix of all the tools, closed and reopened: same work, same drawings |

## M4 — Archive

The opening screen, like Gutter's library: covers, "Continue working", adding files and folders (several at once), removing with confirmation, missing storyboards and "Find again", importing the prototype's project file. It reads the JSON files of M3. It comes after editing because work has to be saved per storyboard, and before reloading because reloading needs a storyboard's identity.

## M5 — Follow the file and reload

With the summary of changed pages, layouts kept or adapted, "to review" marks.

## M6 — Lettering and PDF export

## M7 — Mobile

One-column interface, touch, saving and sharing the PDF, opening files and folders on Android (archive in two columns, long press for the menu).

## Later

Moving a panel to another page, an embedded comic lettering font, page sizes other than A4, slanted and inset panels, the other platforms.
