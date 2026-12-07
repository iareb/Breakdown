# Test scripts

Scripts to develop and test Breakdown with. The author's scripts are unpublished work and never go in the repo, so this folder holds only this file: everything else is generated or local, and ignored by git (so is every `.docx` anywhere in the repo).

| Folder | Content |
| --- | --- |
| `generated/` | Made-up scripts in the real format, made by `pnpm fixtures` (source: [scripts/fixtures.ts](../scripts/fixtures.ts)) |
| `local/` | The author's real scripts. Never committed: tests that use them skip when the folder is missing |

## Generated scripts

Run `pnpm fixtures` from the repo root. The output is the same bytes on every run. The stories are invented, but the files are in exactly the author's Word format, with every quirk the parser has to handle:

- the Word styles *Comics Panel*, *Comics Dialogue*, *Comics Description*, and Heading 1 for pages;
- page headings with and without a declared panel count (`PAGINA 3 (quattro pannelli)`, `PAGINA 4`);
- the bold `Pannello N:` split into several runs, with the colon inside or outside the bold;
- a double page with both signals (`PAGINA 18 & 19` and `DOPPIA SPLASH PAGE`), and built cases where the signals disagree;
- splash pages, as their own line and inside panel 1;
- every dialogue variant: speech, `(pensa)`, `(OFF)`, `DIDASCALIA`, `NARRATORE`, `NARRAZIONE DI …`, `SFX`, with bold emphasis;
- page notes that describe the layout, and notes that don't;
- empty paragraphs and placeholder panels;
- the tab Word puts after `NAME:` (once or twice), line breaks inside a balloon, descriptions stored in several runs, the page break marks at the start of headings, `FINE` at the end.

| File | What it contains | What it tests |
| --- | --- | --- |
| `basic.docx` | A finished chapter: 9 pages (one is the double page 6–7), 27 panels, 28 balloons, layout notes on 4 pages and in 2 panels | Everyday reading: every dialogue variant, the three ways `Pannello N:` is stored, a splash page, a double page, emphasis, shots at the start of panels |
| `unfinished.docx` | A chapter being written: 5 pages, only the first with a declared count | Placeholder panel, empty paragraphs, a line of dialogue without a speaker, a page with no panels yet |
| `conflicts.docx` | 10 pages built to disagree with themselves | Every warning of the import report: declared count different from the panels, a gap in panel numbers, a balloon before the first panel, a double page starting on an odd page, `DOPPIA SPLASH PAGE` under a single page number, a double heading without the line, a splash page with two panels; plus `SPLASH PAGE` inside panel 1 and a double heading written `12 – 13` |
| `hints.docx` | 10 pages, one per kind of layout sentence | Hint recognition: 15 sentences with 18 meanings (largest, small, fraction of the page, horizontal or vertical, stacked, in a row, growing), and two notes about a panel that are not about layout |

Next to each script, `<name>.expected.json` says what a correct import finds in it: every page with its numbers (declared and found panels, balloons, double, splash), totals and balloons by type, orphan and unlabeled balloons, empty paragraphs, the layout sentences with their meanings, and the warnings by page. The tests build the same scripts in memory (so they don't need `pnpm fixtures`) and compare what the core reads with what was written and expected. They were checked against the prototype's parser, which finds the same pages, panels, balloons, hints and warnings; the one difference is on purpose: the prototype counts a balloon before the first panel without warning about it.

## Local scripts

Put the real chapter scripts in `fixtures/local/` with their original names. Tests on them check the numbers measured with the prototype.
