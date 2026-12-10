# Breakdown — Design document

Started on 5 December 2026. This file is the source of the design; an Italian guide kept in step with it lives outside the repo.

> **Status (9 December 2026):** design settled and validated by a single-file HTML prototype; this repository was created, M0 (the skeleton), M0.5 (the risk spikes), M1 (the core, with tests) and M2 (opening a script and seeing its proposed pages, on desktop) are done. Decided: the name, the MIT license, the tree model for layouts, the automatic proposal (explicit constraints from the script plus a weak preference from shot types), automatic reload (with its cost measured), lettering as a feature to try, English in the repo, Tauri 2 + Svelte 5 + TypeScript for desktop and mobile. Everything else is a hypothesis until a test or a measurement confirms it.

**Glossary:**

- **breakdown (or "breakdowns"):** in comics jargon, the first rough layout of a page, worked out from the script before pencils. Exactly what this program produces.
- **page (Italian *tavola*):** one page of a comic.
- **panel:** a frame on a page.
- **gutter:** the white space between panels.
- **splash page:** a page with a single full-page panel. **Double splash:** one panel across two facing pages.
- **shot:** the camera framing the script asks for (close-up, long shot, establishing shot…). The scripts name it in Italian: PRIMO PIANO, CAMPO LUNGO, TOTALE…
- **lettering:** placing the text in the panels (balloons, captions, sound effects). Here it is a way of seeing the text in the panels to plan space, not graphic production.
- **balloon:** here it covers every piece of "written" text in or next to a panel: speech, thought, caption, narration, sound effect (SFX).
- **layout hint:** a sentence in the script that says how a panel or a page should look ("the first panel is the largest").
- **parser:** the part of the program that reads the script's text and works out its structure.
- **archive:** the screen the app opens on, with every storyboard; the equivalent of Gutter's library. A storyboard is a script plus the layout and lettering made on it.
- **spike:** a throwaway experiment that answers a yes/no question before building for real.
- **fixture:** a test file the automated tests check behavior on.

## Overview and goals

A program that reads the script of a comic chapter (DOCX), works out its pages and panels, and shows them on pages that simulate A4 sheets, to get a storyboard-level idea of how the chapter will look. The proposed panel structure can be changed at will with editing tools.

**What it is not.** It does not draw, does not produce the finished comic, and is not a script editor. The script belongs to its author, in their editor (Word); the program only reads it.

Guiding principles:

- **The script is the source.** The program never changes the original file. When the script changes, it is reloaded and the program shows what changed.
- **Propose, don't impose.** When the script doesn't say how to lay out a page, the program makes a reasonable proposal, which the user changes in a few gestures. What the user fixed by hand is never silently overwritten.
- **Never lose text.** Any sentence the program doesn't understand stays visible (as a page or panel note); it never disappears.
- **Explainable.** The user sees what the program understood, what it ignored and why it proposed that layout.
- **Many clues, one verdict.** Every interpretation uses all the available signals. A double page is recognized both from the heading `PAGINA 18 & 19` and from the line `DOPPIA SPLASH PAGE`; if they agree there is nothing to say, if they disagree the program chooses and says so.
- **Start from the structure as it is now.** A script may be unfinished (pages without a panel count, panels still to write): the program doesn't require it to be complete, shows what is there and updates when it changes.
- **Shots influence, they don't command.** Shot types push panel size in the automatic proposal, but only as a weak preference: when the script says explicitly how a panel should be, the script wins, and the user can change everything. No other authorial conventions are invented.
- **Local and free.** No paid service in normal operation. Language models are not part of the project.

## What the scripts look like

Analysis of 5 December 2026 on the author's three chapter scripts (DOCX, kept outside the repo). A throwaway Python prototype, then the HTML prototype, read them as follows:

| Measure | Result |
| --- | --- |
| Pages | 63 (30 + 19 + 14; the third chapter is still being written) |
| Panels | 263 |
| Balloons (speech, captions, SFX…) | 217 |
| Pages that declare their panel count in the heading ("quattro pannelli") | most; none in the unfinished part of chapter 3 |
| …where the declared count differs from the panels found | 0 |

**What makes the format easy to read**

- The files use **dedicated Word styles**: *Comics Panel*, *Comics Dialogue*, *Comics Description*, and Heading 1 for pages. The paragraph's style says what it is, without guessing from the text.
- Pages are headed `PAGINA N (quattro pannelli)`, panels start with a bold `Pannello N:`, dialogue follows `CHARACTER (modifier):text`.
- The count declared in the heading always matches the real one: a free check (if one day it doesn't, the program warns).

**What makes it less obvious** (handled by the parser)

- The bold of "Pannello 2:" is split into several runs (`Pannello `, `2`, `: `), and the colon is sometimes outside the bold or before the number: runs are joined before the text is recognized.
- Not every page declares its panel count. **This is not an anomaly:** those scripts are not finished and the count may still change. The program works from the structure present at that moment; the declared count, when there is one, is only a check.
- A double page has **two independent signals**: the heading `PAGINA 18 & 19` and the line `DOPPIA SPLASH PAGE`. 18–19 (even then odd) is also a real printed spread. The same goes for `SPLASH PAGE`, which appears either as its own line or inside panel 1's text.
- Dialogue has variants: `SFX`, `SFX (modifier)`, `DIDASCALIA` (caption), `NARRAZIONE DI <name>`, `NARRATORE`, `VOCE (OFF)`, `<NAME> (pensa)` (thought), `<NAME> (OFF)`. Bold inside dialogue is **emphasis** (the reader must see it in the balloon, so it is kept).
- There are empty lines and placeholder panels without text: import tolerates them and reports them.
- Before the panels of some pages there is a **page note** in the Comics Panel or Comics Description style, without "Pannello N:". Sometimes it describes the layout ("the first panel is the largest; horizontal, it takes 2/3 of the page; panels 2 and 3 are vertical, one under the other"), sometimes it doesn't (story notes, references to another page).
- The shot is at the start of the panel, in capitals: PRIMO PIANO, CAMPO LUNGO, CAMPO LUNGHISSIMO, TOTALE, PARTICOLARE, DALL'ALTO, CONTROCAMPO, Transizione, SPLASH PAGE, DOPPIA SPLASH PAGE.
- Pages refer to each other ("same framing as page 12 panel 3").
- An abandoned Markdown draft of one chapter uses a different format. The first version doesn't read it, but the parser is written so that a "dialect" can be added without rewriting it.

**How the scripts describe panel shape and size** (translated from real sentences):

| Sentence | What it means for the layout |
| --- | --- |
| "The first panel is the largest on the page." | Panel 1 has the largest area |
| "The first panel is the largest; it is horizontal and takes 2/3 of the page. Panels 2 and 3 are vertical, one under the other." | A tall row (2/3) with panel 1; below, panels 2 and 3 vertical |
| "Five vertical panels. The third is the largest. The fourth and fifth are one under the other." | Five columns, the third widest; the fourth and fifth share a column |
| "The first three panels are in a horizontal grid." | The first three in a row |
| "Horizontal panels. The first three grow in size; the fourth is smaller." | Four rows; growing heights for the first three |
| "Vertical panel, about a third of the page." | Tall and narrow, about 1/3 |
| "Small panel." / "The largest panel on the page." | Relative size |
| "SPLASH PAGE." / "DOPPIA SPLASH PAGE." | A single panel, on one page or across two |
| "…a slanted border leaves a corner uncovered." (in a panel's description) | Maybe a slanted border: a weak clue, not an instruction |

The vocabulary is small and repetitive: ordinals (primo, terzo, "i primi tre", "il quarto e il quinto"), relative sizes (più grande, piccolo), fractions (2/3, un terzo, metà), orientation (orizzontale, verticale), arrangement (uno sotto l'altro, griglia, in fila). It is a good fit for **rule-based** recognition, without language models.

## Requirements

### First useful version

1. Open a chapter from DOCX (the project's Comics format) and see its pages as A4 sheets.
2. For each page, a **proposed layout** built from the panel count and the layout hints found in the script.
3. Each panel shows its number and text (shot and description, plus dialogue); three display modes: structure, text and, to try, **lettering** (see [Lettering](#lettering-balloons-and-sfx)).
4. **Layout editing:** drag borders, split and merge panels, move a panel to another page, pick another template, change margins and gutter, undo and redo.
5. **Import report:** what was understood, warnings (pages without a count, empty panels, unrecognized sentences).
6. **Saving** layouts and the user's choices, separately from the script.
7. **Detecting changes** to the script file automatically and **reloading** it, with a summary of changed pages and layouts kept where possible (see [Reloading the script](#reloading-the-script)).
8. **Export** to PDF (a readable storyboard).

### Later

- **Spread view** (pages as in the printed comic: page 1 alone on the right, then 2–3, 4–5…; decided), with page turns marked.
- **Blank pages to draw on** (only the panel borders, to print or use on a tablet).
- Page sizes other than A4 (US comic 6.625 × 10.25 in, manga B5…).
- A layout sentence generated by the program to paste into the script ("The first panel is horizontal and takes 2/3 of the page…"), closing the loop between script and storyboard.

**Out of scope for now** (decided on 5 December 2026): scripts by other authors, so no format profiles or guided import; help from language models; sketches imported into panels (a panel shows only number, text and lettering). Other input formats (Markdown, ODT, PDF) only if they turn out to be needed: the scripts are DOCX, and the PDFs are exports of the same files.

## Technology stack

Decided on 5 December 2026: **Tauri 2 + Svelte 5 + TypeScript**, an app for **desktop and mobile** like Gutter: one codebase for Windows and Android to start with, then the other platforms. The experience and configuration from Gutter are reused. Technical choices remain hypotheses until spikes confirm them.

| Layer | Choice | Why |
| --- | --- | --- |
| App shell | Tauri 2 | As in Gutter; opens and saves files, can tell when the DOCX changes on disk |
| Interface | Svelte 5 + Vite | As in Gutter; reactivity suits an editor |
| Reading DOCX | TypeScript (ZIP + XML) | A DOCX is a ZIP archive with an XML file; reading each paragraph's style and text is simple. No libraries: `DecompressionStream` for the ZIP and a small XML reader of our own instead of the prototype's `DOMParser`, so the core runs without a DOM (in tests, in Node) |
| Detecting file changes | Desktop: polling the file's date and size every second, in Rust. Android: one check when a storyboard opens | Measured in the [`follow-file`](spikes/follow-file.md) and [`android-docx`](spikes/android-docx.md) spikes: on the desktop polling sees Word-style saves and changes from the cloud at no measurable cost; on a phone it costs about 8% of a core for the app and 3% for Drive |
| Parser and layout engine | Plain TypeScript, **independent of the UI and of Tauri** | Tested on its own, and could run in a web version one day |
| Drawing pages | SVG in the webview | Unlike Gutter (huge images on canvas), this needs vector shapes, text and interaction on borders; pages are few and simple |
| PDF export | A small PDF writer of our own (from the prototype), in the webview | Vector, A4 and A3, selectable text, no libraries; 63 pages in 5 ms on the computer, 10 ms on the phone ([`save-pdf` spike](spikes/save-pdf.md)) |
| Storage | One JSON file per storyboard, written by Rust | The archive; see [The archive](#the-archive) |
| Tests | Vitest, on generated scripts that copy the real format | Expected numbers (pages, panels, balloons) checkable without reading code |

**What mobile adds** (to verify on a real phone, not on paper):

- **Opening and following the DOCX on Android:** no ordinary paths, but `content://` addresses (Gutter solved this with a native plugin that keeps the permission). The [`android-docx` spike](spikes/android-docx.md) confirmed it for a script on Google Drive: picked, kept, read again after the app was closed. There is no polling on a phone: one check when a storyboard opens, and the phone shows the script as Drive has it there.
- **Saving the PDF:** there is no browser "download" in the app; the system's save or share is needed. The [`save-pdf` spike](spikes/save-pdf.md) confirmed both: "Save to…" (the system asks where, Google Drive included) and "Share" (the share sheet), through the `documents` plugin.
- **Touch interface:** the prototype is built for a mouse (three columns, small handles). A phone needs a single column, editing panels in a bottom sheet and larger handles; dragging borders and balloons has to be tried with touch, next to pinch zoom. The [`touch-editing` spike](spikes/touch-editing.md) did: borders and balloons end exactly where the finger lifts, on the fitted page and zoomed, at 90 frames a second; a second finger cancels a drag and zooms. Borders take the finger 48 CSS pixels wide (7.6 mm on the glass), and nothing on screen may change size while a gesture runs.
- **Realistic use on a phone:** looking through the storyboard, flipping through spreads, exporting. Writing and editing the script stays on the computer. How much editing on a phone is really useful is decided by trying it.

### What can be reused from Gutter

| Gutter piece | Use here |
| --- | --- |
| Tauri 2 + Svelte + Vite + TypeScript skeleton, build configuration, CI | High: reused in M0 |
| Rules for working with agents (`AGENTS.md`, `CLAUDE.md`, milestone checklists, small commits) | High: same method |
| The `documents` plugin for Android files and folders | High in M7 |
| Zoom and pan engine (`src/core/`) | High for `view.ts`: the [`touch-editing` spike](spikes/touch-editing.md) used it as it is for the editor's zoom and pan; its gesture engine is built for reading and is not reused |
| Image rendering pipeline, archive reading in Rust | Low |

## Architecture

```mermaid
flowchart TB
  subgraph Sources["Sources (read-only)"]
    DOCX["Script DOCX"]
    Other["Other formats (later)"]
  end
  subgraph Core["Core · plain TypeScript"]
    Reader["File reading → paragraphs with style and emphasis"]
    Parser["Parser → chapter, pages, panels, balloons"]
    Hint["Layout hint recognition"]
    Check["Checks and import report"]
    Gen["Layout generator (templates + score)"]
    Ed["Layout model and editing (undo/redo)"]
    Sync["Reload: diff against the previous version"]
  end
  subgraph UI["Interface · Svelte"]
    View["A4 pages (SVG)"]
    Tools["Editing tools"]
    Report["Import report"]
  end
  subgraph Out["Outputs"]
    Proj["Saved work (layout, lettering)"]
    PDF["PDF / blank pages"]
  end
  DOCX --> Reader --> Parser --> Hint --> Check --> Gen --> Ed
  Other --> Reader
  Ed --> View
  Tools --> Ed
  Check --> Report
  Ed --> Proj
  Ed --> PDF
  Proj --> Sync
  Parser --> Sync
```

### Data model

**Content** (what the script says) and **layout** (how it is put on the page) are separate, so either can change without touching the other, and the script can be reloaded without losing the layout.

- **Project:** page size, reading direction, chapters, a reference to the source file (address and fingerprint of the content).
- **Chapter:** title, author, pages.
- **Page:** number, declared count (if any), page notes, panels, layout hints, layout. A page can be "double" (one page across two facing pages, like `PAGINA 18 & 19`): the program recognizes it from **all** the signals (heading with two numbers, `DOPPIA SPLASH PAGE` line, and whether the two numbers are an even page followed by an odd one, that is a real printed spread) and reports when they disagree. Its choice is always shown and can be corrected.
- **Panel:** number, shot, description (full text), balloons, recognized hints.
- **Balloon:** type (speech, thought, caption, narration, SFX), speaker, modifiers (OFF…), text with the emphasized parts. Its **position and size in the panel** (lettering) are part of the layout, not of the content: they are saved with the layout and linked back to the balloon by identity, so they survive a reload.
- **Layout hint:** scope (page or panel), recognized meaning (e.g. "panel 1 largest"), original sentence, and whether it was applied.
- **Layout:** a tree of splits (see below), plus free panels later.

## The layout engine

### How a page is represented: a tree of splits

The most important choice in the project. A page is described as a **tree**: the page is split into rows or columns, and each row or column can in turn be split the other way. Each leaf of the tree is a panel. Example, "the first panel takes 2/3, below it panels 2 and 3 side by side":

```
page
├── row (height 2/3) → panel 1
└── row (height 1/3)
    ├── column (width 1/2) → panel 2
    └── column (width 1/2) → panel 3
```

**Why this model:**

- Almost every comic page can be described this way (nested rows and columns).
- **Dragging a border** means changing one ratio: a single operation, easy to undo.
- **Splitting** a panel replaces a leaf with a split; **merging** is the opposite.
- The gutter is always even, with no computation.
- **Reading order is the order of the leaves**, so panel numbering always stays consistent with the script (left to right, top to bottom; reversible for manga).

**What the model doesn't cover on its own** (extensions, not first round): **slanted** borders (a tilt on a border), **overlapping or inset** panels (a layer of free panels above the tree), **borderless** panels or panels that bleed past the margin, and "pinwheel" pages (not representable as rows and columns).

**Rule for edited layouts** (decided in the prototype). A page edited by hand is "yours" and is no longer recomputed. A leaf of the tree shows the script panels listed in its `ids`: `[2]` normal, `[2,3]` merged (two texts in one frame), `[]` added (no text). Splitting a single panel creates an added panel; splitting a merged one separates it; merging a panel with an added one absorbs it. Script panels are never deleted: they are merged. The page always shows how it differs from the script (added, merged, reading order changed). A saved layout is linked back to the page with the same number only if every script panel appears in it exactly once; otherwise it is set aside and reported (the basis for reloading).

### Automatic proposal

When the script doesn't specify the layout, the program builds candidate trees for the page's panel count (the prototype explores a few thousand structures) and tries to respect:

1. the **explicit constraints** found in the text ("the third is the largest", "2/3 of the page", "one under the other", splash);
2. a **weak preference** from the shot: each shot type has a weight that moves the panel's area a little;
3. a **variety** criterion, so the same grid isn't proposed every time.

**Implicit rules** (decided 5 December 2026): **shot types influence panel size, but don't bind the user.** In practice:

- each shot type has a **weight** that moves the panel's area a little relative to the others on the page;
- the weight is **weak**: it counts less than any explicit hint in the script ("the third is the largest", "small panel") and any edit by the user;
- weights live in an **editable table**, not in code, so they can be tuned on real pages;
- the program always says when a weight counted ("panel 3 a bit larger: CAMPO LUNGO");
- the user can switch the preference off for a panel, a page or the whole project.

Starting table, **to be tuned** on the real pages (the sign gives the direction, the number the strength):

| Shot | Weight | Note |
| --- | --- | --- |
| CAMPO LUNGHISSIMO (extreme long shot) | +2 | More space |
| CAMPO LUNGO, TOTALE (long shot, establishing) | +1 | A bit more space |
| CAMPO MEDIO (medium shot) | 0 | Neutral |
| PRIMO PIANO, PRIMISSIMO PIANO, PARTICOLARE (close-up, extreme close-up, detail) | −1 | A bit less space |
| DALL'ALTO, DAL BASSO, CONTROCAMPO (high angle, low angle, reverse shot) | 0 | They give the angle, not the scale |
| Transizione (transition) | 0 | Marks a change of scene, not a scale |
| SPLASH PAGE, DOPPIA SPLASH PAGE | — | Not a weight: an explicit instruction |

If the script says nothing and no shot has a weight, the proposal is neutral. More preferences are added only if the author asks, after real use.

Each candidate gets a score against these criteria (explicit constraints weigh far more than preferences) and the best is proposed; "another proposal" moves to the next, always a different arrangement. The program must say, in one line, why it chose that arrangement ("panel 1 largest: asked by the script; panel 3 a bit larger: CAMPO LUNGO"). The procedure is deterministic: same data, same proposal.

**Locked pages.** As soon as the user edits a page, that layout is theirs: "another proposal" and reloading the script don't touch it without asking.

### Editing tools

- Drag a border, snapping to common ratios (1/6, 1/4, 1/3, 1/2, 2/3, 3/4, 5/6; Alt moves freely), with a minimum panel size (14 mm). The minimum holds for every operation: none makes a panel smaller than 14 mm (or, on a page that already has a smaller one, smaller than that). An operation that would is not applied, and a dragged border stops at the last point that keeps it.
- Split a panel in two, side by side or stacked; merge it with what is before or after it in its group: a panel, or a whole group when that is what stands beside it. Two panels that only happen to line up, in different groups, can't be merged.
- **Panel shape:** make a panel horizontal or vertical. The program first tries changing only ratios, then rotating the group, and picks the way that changes the page least; it says what it did and which other panels changed, or that it isn't possible without upsetting the page.
- **Group arrangement:** the sibling panels of the selected one side by side or stacked.
- Swap two panels; move a panel to another page (later: every page holds exactly its own script panels).
- Pick another template; "another proposal".
- Margin and gutter, for every page in the settings and for one page beside it. A page's own don't make its layout the user's: it can still show a proposal. Page size and a full-page panel (splash) over an existing layout: later.
- Undo and redo, everywhere.
- For special panels: tilt a border, add an inset panel (later).

## Importing the script

The path is always the same: **file → paragraphs with style and emphasis → classification → structure → hints → checks**.

1. **Reading.** For DOCX: each paragraph's style, its text with the bold, italic and underlined parts, joined so that split bold is overcome.
2. **Classification.** The Word style of each paragraph (*Comics Panel*, *Comics Dialogue*…) and, where the style isn't enough, the text (`PAGINA \d+`, `Pannello \d+:`, `NAME:text`). Recognition is a separate module, so another format can be added one day without touching the rest.
3. **Structure.** Title, pages, panels, page notes, balloons. A balloon belongs to the panel before it. The structure present in the file at that moment is used: empty paragraphs are ignored, pages without a count are not a problem.
4. **Layout and format hints.** Vocabulary and sentences recognized by rules; what isn't recognized stays as a note. For double pages and splashes all signals are combined (heading, dedicated line, even–odd pair).
5. **Checks.** Light warnings only, never blocking: declared count different from the panels found (when declared), numbering that skips, a balloon before the first panel, pages without panels, disagreeing signals on a double page.

## Lettering: balloons and SFX

**A feature to try**, not a must for the first version. Inside each panel, besides the number and text, the balloons, captions, narration and sound effects the script calls for can be placed, to see whether there is room and in what order they read. The program doesn't draw: it shows text boxes with simple shapes.

**What it does**

- **Automatic placement**: a panel's balloons are laid out in script order, left to right and top to bottom, sized from the length of their text; captions at the top or bottom, SFX free. When they don't fit, the text gets smaller, down to 2 mm; past that the balloons leave the panel and the space check says so (the prototype went down to 1.5 mm, smaller than the balloons then set their text, which then overflowed).
- **Types**: speech, thought, caption, narration, off-panel voice (OFF), SFX (large text that can be tilted).
- **Editing**: drag and resize a balloon, change its type, move the tail to a point the user picks (without drawing characters), lock its position.
- **Emphasis**: words in bold in the script stay bold in the balloon.
- **Checks useful for a storyboard**:
  - *space*: a warning when a panel's balloons fill it too much (text too long for the panel);
  - *reading order*: a warning when balloon positions don't follow the script's order;
  - *overlaps* between balloons and with the panel border.
- **Fonts**: a comic lettering font with a free license, to pick and check later. Until then the same Helvetica metrics as the PDF (Adobe's widths, in the core, not the browser's), so lines match.

**Main risk:** good automatic balloon placement is harder than panel layout, because it depends on a drawing that isn't there. If automatic placement proves of little use, lettering stays manual (positions chosen by the user) and the program only checks space and order. The prototype's placement passes the technical checks on all 217 real balloons; whether it is *useful* is still to be judged.

## Reloading the script

Scripts change often. The program must **reload the file** without destroying the layout work:

- every panel has a stable identity (page, number, fingerprint of the text); the new chapter is compared with the saved one;
- page **unchanged** → layout kept;
- page with **changed text** but the same panels → layout kept, text updated, marked "text changed";
- page with **panels added or removed** → the program adapts the user's layout (extra panels removed, new ones added below the last) and marks it "to review";
- **new** page → automatic proposal; **removed** page → reported, nothing deleted silently.

A summary shows how many pages are unchanged, changed, to review. Marks stay until "Mark as reviewed", across several reloads. This feature is probably what makes the program useful every day, so it is designed into the data model from the start, even if it is built later.

### Noticing that the file changed

**Decided:** the program notices the change by itself and says so (a notice "The script changed" with the summary and a click to reload). **Measured on 6 December 2026** in the [`follow-file` spike](spikes/follow-file.md): polling every second, no change of strategy needed.

- **Cost of reading the file again:** negligible. The DOCX files are 27–37 KB and are read in a fraction of a second.
- **Cost of noticing the change:** two strategies. (A) *OS notifications*: no cost at rest, but their reliability has to be checked on a Google Drive virtual disk and with the way Word saves (temporary `~$…` and `~WRL….tmp` files, then a replace). (B) *Polling* the file's date and size every 1–2 seconds: one metadata read, very cheap, works on any disk. **Result:** both saw every change, on `C:` and on the Drive disk, with a Word-style save and with a version uploaded from the web; (A) also gave a false alarm on the Drive disk and does not exist on Android. One check costs 2 ms on the Drive disk, and the app's CPU use with polling every second cannot be told from the app at rest. **Chosen: (B) alone, every second, also with the window in the background,** on the Rust side.
- **On Android** (the [`android-docx` spike](spikes/android-docx.md)): checking every second through Drive's provider cost about 8% of a core for the app and 3% for Drive, and Drive kept giving the old version for 8 minutes after a change on the computer. **Decided with the author:** no polling on a phone, one check when a storyboard opens; the author rarely edits scripts from the phone.
- **Careful:** Word may save while the user is still typing (autosave), and intermediate states can be seen. The file is reloaded only once it has stopped changing (the same in two checks in a row), and the notice appears only if its fingerprint differs from the last version read. A failed read (Drive offline) keeps the last good version and is reported once.

**When to change strategy:** if noticeable CPU use, or lost or doubled changes on the Drive disk, ever show up, reloading becomes a manual button with an optional notice when the window comes back to the front. The spike measured neither; the manual button stays as a fallback.

The prototype polls (every 1, 2, 5 or 10 seconds, paused while the tab is hidden) and keeps statistics (checks, mean duration, errors, delay from save to detection). The author tried it with real Word saves: it works.

## Export

The best format for a storyboard is **PDF**: it prints, shares, opens everywhere and stays vector. One PDF page per comic page (A4); double pages become a double sheet (A3 landscape). Four contents: *structure* (numbers and shots), *text* (description and dialogue in each panel), *lettering* (balloons and SFX as placed) and *blank pages* (only the borders, to print and draw on). The PDF is written by the program itself, without libraries, with the standard Helvetica font; a free comic font can be embedded later. Each page has the footer "chapter · p. N".

**Saving** (the [`save-pdf` spike](spikes/save-pdf.md), 7 December 2026): on a computer, the system's save dialog, with the name `<chapter>_storyboard_<content>.pdf`, and Rust writes the bytes. On Android, two buttons: **"Save to…"** (the system asks where, Google Drive included) and **"Share"** (the share sheet). After saving, the app says the name the system gave back; after sharing it says nothing, because Android does not tell whether the file was sent.

## The archive

As in Gutter, **the app opens on the archive**: the grid of the storyboards made so far. A tap or click opens a storyboard where it was left; a "‹ Archive" button in the editor bar and Android's back gesture go back to the archive. The same rules as Gutter's library apply for adding, removing and finding again, adapted to one difference: an archive item is not a file to read, it is **a script plus the work done on it** (layout and lettering).

**What an item is.** One storyboard = one chapter = one DOCX script + its layout, lettering and working state.

**How it looks**

- A grid of covers: **page 1 drawn with the current layout**, 400 pixels wide, made the first time and redone when the layout changes, kept in the cache. Below: title, page count, how many edited, any "to review", and ● if the file is followed. Two columns on a phone, as many as fit on a computer.
- A "Continue working" section at the top: the last three storyboards opened, each at its page.
- Most recent first.

**Adding** (as in Gutter)

- Add menu: "Script (DOCX)…" and "A folder…"; on a computer, files and folders dropped on the window too. On an empty archive, the same two buttons.
- Several files at once: the DOCX files of a folder and its subfolders, in natural order. A file already present at the same address is counted without reading it again. The archive says in one line what happened and lists every file that didn't make it, with the reason.
- First the **address** is looked up (a path on a computer, a `content://` address on Android): if it is there, the storyboard is that one, even if the file changed in place, and it keeps its work (through [reloading](#reloading-the-script)). Otherwise the **fingerprint** is looked up at another address: if the old address no longer opens, the file was moved or renamed and the storyboard takes the new address with its work; if it still opens, the new file is a copy and nothing is added.
- The **fingerprint** is not Gutter's. A DOCX changes bytes at every save even when the text doesn't, so a fingerprint of the bytes would be useless: it is a hash (64-bit FNV-1a, which never changes between versions) of the **script as parsed** (pages, panels, balloons). A file both moved and edited is not recognized by itself: there is "Find again".

**Removing**

- As in Gutter, removing asks for confirmation (long press or right click) and **the script file is never touched**.
- **Unlike Gutter:** removing a storyboard also deletes its layout and lettering, which are real work. The confirmation says so clearly and offers to save the work to a file first. Whether a trash with restore is needed is an open question.

**Missing storyboards** (file deleted, moved outside the app, permission lost): every time the archive is shown each file is opened; those that don't open show greyed out. A tap says where the file was and offers **Find again** (pick a file: it is recognized by fingerprint or, if the script changed, confirmation is asked; the storyboard keeps its work) or **Remove**.

**Folders on Android:** remembered and looked through again every time the archive opens, as in Gutter; anything new is added. On a computer a folder is added once; watching it comes later. On Android files and folders are picked with Gutter's `documents` plugin, which keeps the permission.

**Where the data lives** (decided 9 December 2026): one JSON file per storyboard in the app's data folder, with a format version (an older one is brought up to date when read, a newer one is refused and left alone), written whole to a temporary file and then renamed, so a crash never leaves half a file. It holds the storyboard's identity (address, name, title, fingerprint), the work (layout, chosen proposal, own margin and gutter per page; lettering from M6), the layouts set aside because their page's panels changed and, from M4, the working state (page, view, mode). A chosen proposal is written as its arrangement, not its place in the list, which changes with the settings. The file's name the script was first opened with is kept too: proposals vary on it, so without it renaming the script would change every page not edited. A script only looked at gets no file. SQLite, used by Gutter for hundreds of comics, is not needed for tens of storyboards, and a file each is easy to copy and to recover. The prototype's project file (JSON) can be imported into the archive, so nothing made with the prototype is lost.

## Interface

- **Questions and notices** appear inside the app, never in the system's message windows, which come with an alert sound. Only choosing a file uses a system window.
- **Archive:** the opening screen with every storyboard (see [The archive](#the-archive)); from there into the editor and back with "‹ Archive".
- **Chapter view:** every page as a thumbnail in a grid, to judge the chapter's rhythm; or as printed **spreads**, page 1 alone on the right, with page turns marked (↻ on the last panel before turning, ▶ on the first after). A click opens a page.
- **Page view:** the A4 page with zoom and pan; panels with number and a summary of their text; the editing tools, always at hand (no "edit" mode); the script's full text for the page, read-only; the reasons for the proposal.
- **Import report:** numbers, warnings and hints read, each linked to its page.
- **Settings:** shot weights, margins, gutter, change detection statistics; in a panel beside the pages, so a change shows on them at once.
- Dark theme by default, as in Gutter.

Panel display modes: **structure** (numbers and shots), **text** (description and dialogue) and **lettering** (balloons and SFX placed in the panel).

**Interface language.** First version in English, with every interface sentence collected in one place (`src/strings.ts`) and never written inside components, so Italian can be added later without rewriting anything.

## Developing with agents, and validation

The same rules as Gutter: the code is written by Claude Code; the maintainer doesn't know the stack and validates **behavior**, so every technical choice is a hypothesis until a test or a measurement confirms it. One developer, small commits; Claude prepares the commit message and the file list, the maintainer commits.

Everything in the repo (code, comments, docs, commit messages, interface) is in **English**; the scripts, and so the parser's vocabulary and the test scripts, are in Italian.

**Test scripts.** The repo is public and the author's scripts are unpublished work, so they never enter it. Tests run on **generated scripts**: DOCX files built by a script in `scripts/`, made up but with every quirk of the real format (Word styles, split bold runs, `PAGINA 18 & 19`, pages without a count, placeholder panels, every dialogue variant, layout notes from the vocabulary). The real scripts can sit in `fixtures/local/` (ignored by git): tests on them check the prototype's numbers (63 pages, 263 panels, 217 balloons) and skip when the folder is missing.

**How to validate without reading code**

| What | Tool | What the person validating looks at |
| --- | --- | --- |
| The parser reads the scripts | Automated tests on generated scripts, and on the real ones when present | Expected numbers (pages, panels, balloons) in green |
| Hint recognition | A list of sentences with their expected meaning | Share recognized, unrecognized sentences listed one by one |
| Double pages and splashes | Tests on real cases and on built cases with disagreeing signals | The program chooses and reports |
| Layout proposal | Proposed pages for a whole chapter on one preview page | "How many layouts would you change?" on a sample |
| Editing | Random operations on every page, checked for valid trees; a manual checklist per milestone | No invalid structure, no panel outside the page; pass/fail |
| Lettering | A preview page with balloons placed in every panel | How many balloons would you move? Are the space and order warnings right? |
| Change detection | CPU and event measurements on the Drive disk, with Word-style saves and a change from the cloud (done: [`follow-file`](spikes/follow-file.md)) | Numbers against thresholds: lost/doubled events, CPU at rest |
| Reload | Tests with a script edited by hand | The summary tells the truth |
| Export | The PDF opened in a viewer | A4 pages, readable text, right order |

## The prototype

Before this repo, a single HTML file answered the risk questions visually. It reads the DOCX files in the browser, proposes and explains layouts, edits them, follows the file and reloads it, places balloons and writes PDFs. It embeds the real scripts, so it is **not** in this repo and never will be. Its DOM-free core (about 700 lines: DOCX reading, parser, hints, tree engine with proposal, editing operations, spreads, diff and adaptation for reload, lettering, PDF writer) is ported here module by module, rewritten with types and tests; its interface (HTML strings over a global state) is rebuilt as components.

**Outcome (validated by the author on 5 December 2026):**

| Question | Answer |
| --- | --- |
| Does the parser read the three scripts? | **Yes:** 63 pages, 263 panels, 217 balloons; double pages recognized from several signals; 27 layout hints read, 24 satisfied by the proposal, 2 in part, 1 not |
| How many real layout sentences are recognized? | All those in the current vocabulary (2 notes not read are story notes, not layout) |
| Is the border editor smooth? | **Yes**, in the browser, with snapping to common ratios; 2,520 random edits on all 63 pages without an invalid structure |
| Is the PDF a correct A4, with selectable text? | **Yes** (A4, A3 for double pages, vector); confirmed by the author |
| Can the program tell when the DOCX changes? | **Yes**, tried by the author; the cost numbers are in the prototype's settings, to be reported |
| Is automatic balloon placement useful? | Not judged yet: the technical checks pass on all 217 real balloons |

## Open questions

- **An ambiguous layout note.** One page asks for a 2/3-of-the-page "horizontal" panel 1 with two "vertical" panels stacked under it: on A4, a full-width panel taking 2/3 of the page is nearly square, and two panels stacked in the remaining third are not vertical. The prototype picks a compromise and says so; "another proposal" shows the other reading. The author decides what is meant in such cases.
- **Shot weights:** the starting signs are to be confirmed, especially the negative weight of close-ups and details.
- **Trash for removed storyboards:** needed or not (M4).
- **Physical format of the final comic:** A4 is the default working sheet and a project parameter (the tree's ratios are relative, so changing format is easy); printed western comics have other proportions (US about 1:1.55, Franco-Belgian and Italian about 1:1.3–1.4, manga about 1:1.4–1.5; A4 is 1:1.41).
- **Settled:** name (Breakdown; *Thumbnail*, *Tavola* and *Roughs* discarded), license (MIT), A4 portrait as default, page 1 alone on the right in spreads, panel contents (number and text, lettering to try, no sketches), implicit rules (shots as a weak, editable preference), reload (automatic: polling every second on the desktop, one check when a storyboard opens on Android), repo language (English), other authors (not a goal).
