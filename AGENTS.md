# AGENTS.md

Instructions for coding agents working on Breakdown. Read this first, then [docs/design.md](docs/design.md) for the full rationale.

## Project

Breakdown reads the script of a comic chapter (DOCX), works out its pages, panels and balloons, and lays every page out on A4 sheets as an editable storyboard: the "breakdowns" a comic is planned with before pencils. It proposes a layout from what the script says, explains why, and lets the user change it freely. It runs on Windows and Android first, from a single codebase.

It is built for one author's scripts, in Italian, in one Word format (styles *Comics Panel*, *Comics Dialogue*, *Comics Description*, Heading 1 for pages). Not in scope: drawing, editing the script, scripts by other authors, language models.

## Stack

| Layer | Technology |
| --- | --- |
| App shell | Tauri 2 |
| UI | Svelte 5 + TypeScript, built with Vite |
| Core | Plain TypeScript in `src/core/`: DOCX reading, parser, layout hints, layout engine, editing operations, reload diff, lettering, PDF writer |
| Drawing pages | SVG in the webview |
| Native side | Rust (Tauri commands): files, watching the script for changes, later the archive |
| Tests | Vitest, on generated scripts that copy the real format's quirks |

## Architecture

Three layers, each depending only on the one below:

1. **UI (Svelte):** archive, chapter grid, page editor. No business logic.
2. **Core (TypeScript):** everything that understands scripts and layouts. Must not import from the UI, from Tauri or from the DOM, so it runs in Vitest on its own and could run on the web one day.
3. **Native (Rust):** opening and watching files, storage; on Android, files through `content://` addresses.

A script flows: DOCX bytes → paragraphs with style and emphasis → classification → chapter (pages, panels, balloons) → layout hints → checks and import report → proposed layout per page → the user's edits. **Content and layout are separate:** the script gives content, the project file holds layout and lettering, so a script can be reloaded without losing the user's work.

A page layout is a **tree of rows and columns**; each leaf is a panel and holds the ids of the script panels it shows (`[2]` normal, `[2,3]` merged, `[]` added). Reading order is the order of the leaves.

## Hard rules

These come from the project's goals. Do not break them without updating the design doc in the same change.

- **The script is read-only.** Never write to the script file, never offer to.
- **Never lose text.** Anything the parser does not understand stays visible as a page or panel note, and the import report lists it.
- **The user's layout is theirs.** Once a page is edited by hand, no proposal, setting change or reload rewrites it without asking.
- **Script panels are never deleted.** They can be merged; only added (empty) panels can be removed.
- **Deterministic proposals.** The same script and settings always give the same layout. No randomness, no dependence on time or iteration order of unordered structures.
- **Explain every proposal.** Each proposed layout carries the reasons it was chosen (hint from the script, shot weight), shown to the user.
- **Shot weights are a weak preference.** An explicit hint in the script and any edit by the user always win. Weights live in an editable table, not in code.
- **Real scripts never enter the repo.** The author's scripts are unpublished work: they stay in `fixtures/local/` (ignored by git), and their text is never quoted in code, tests, docs or commit messages. Tests use generated scripts; tests on local scripts skip when the folder is missing.
- **Italian vocabulary is data.** Words the parser recognizes ("primo", "il più grande", "CAMPO LUNGO") live in vocabulary tables, not scattered through the code, so a new dialect can be added without rewriting the parser.
- **All interface text in one place** (`src/strings.ts`), never inline in components: an Italian interface comes later.
- **Nothing paid at runtime.** No online services and no language models.

## Commands

Package manager is pnpm. Run everything from the repo root. Installing the toolchain (Rust, Node, WebKitGTK, Android SDK) is covered in [docs/setup.md](docs/setup.md).

| Task | Command |
| --- | --- |
| Install dependencies | `pnpm install` |
| Run the app in development | `pnpm tauri dev` |
| All checks: types, lint, formatting, clippy | `pnpm check` |
| Only the web side / only Rust | `pnpm check:web` / `pnpm check:rust` |
| Format everything (Prettier + rustfmt) | `pnpm format` |
| All tests (Vitest + `cargo test`) | `pnpm test` |
| Generate the test scripts in `fixtures/generated/` | `pnpm fixtures` |
| Make the app icons from `app-icon.svg` | `pnpm tauri icon app-icon.svg` |
| Run the app on an Android phone | `pnpm tauri android dev` |
| Build desktop app and installers | `pnpm tauri build` |

Run `pnpm format`, `pnpm check` and `pnpm test` before handing over a change: CI runs the same checks. Clippy runs with `-D warnings`, so any warning fails.

Tooling: ESLint (flat config in `eslint.config.js`) and Prettier (`.prettierrc.json`: no semicolons, single quotes, 100 columns) for TypeScript and Svelte; rustfmt and clippy with defaults for Rust. Frontend tests are `*.test.ts` next to the code they test; Rust tests are `#[cfg(test)]` modules in the same file.

## Layout

| Path | Content |
| --- | --- |
| `src/` | Frontend: Svelte UI, `strings.ts` with all interface text; `src/core/` holds the TypeScript core |
| `src-tauri/` | Native side: Rust crate, Tauri config, icons, capabilities |
| `scripts/` | Development scripts in TypeScript, run directly by Node: `make-fixtures.ts` and the DOCX writer it uses, `docx.ts` |
| `fixtures/` | Test scripts: `generated/` from `pnpm fixtures`, `local/` for the author's real scripts; both ignored by git, see `fixtures/README.md` |
| `docs/` | Design document, roadmap, setup guide; spike reports and milestone checklists as they come |
| `app-icon.svg` | Source of the app icons |
| `.github/workflows/ci.yml` | CI: `pnpm check`, `pnpm test` and a release build on Ubuntu and Windows |
| `.github/ISSUE_TEMPLATE/` | Bug report form: steps to reproduce, expected and actual result, platform, version |

The frontend is plain Svelte + Vite, not SvelteKit: the app has a few screens and needs no router or server rendering.

The HTML prototype that came before this repo (one file, with the real scripts embedded) is not here and must never be added. Its DOM-free core is ported module by module, with tests, into `src/core/`.

## Workflow

Single maintainer, no pull requests: work lands directly on `main`. The plan, step by step, is in [docs/roadmap.md](docs/roadmap.md).

- **Never commit or push.** Make the change, then hand the maintainer a commit message, **what changes for the user** and **how to try it in under 5 minutes**. They commit and push.
- Small steps, one feature each.
- CI runs on every push to `main`, on Ubuntu and Windows: `pnpm check`, `pnpm test`, then `pnpm tauri build --no-bundle`. A red CI is fixed before anything else.
- The maintainer validates behavior, not code. Prefer evidence they can check without reading code: test results with expected numbers (pages, panels, balloons, hints), before/after screenshots, a preview page of proposed layouts.
- A reported bug in parsing or layout becomes a test: a generated script that reproduces it, with the expected result.
- When a decision in the design doc turns out wrong, update `docs/design.md` in the same change and explain why in plain language.
- Update this file in the same change that alters architecture, commands or rules.

## Conventions

- English for code, comments, commits and docs. The scripts, and so the parser's vocabulary and the test scripts, are in Italian.
- LF line endings (enforced by `.gitattributes`), formatting per `.editorconfig`.
