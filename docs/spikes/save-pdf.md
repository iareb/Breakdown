# Spike `save-pdf` — Saving and sharing the storyboard PDF

**Question:** can a PDF made by the app be saved or shared, on Windows and on Android?

**Answer: yes, on both.** The prototype's PDF writer runs as it is in the app's webview and writes a 63-page chapter (one A3 spread included) in 5 ms on the computer and 10 ms on the phone. On Windows the system's "Save as" dialog asks where, and Rust writes the bytes in under a millisecond. On Android two ways work: "Save to…" (the system asks where, Google Drive included) and "Share" (the system's share sheet, to Drive, chats, mail). The author opened the files on both: they open, the text is selectable, accents, «», curly quotes and dashes are right, and the spread is one A3 landscape sheet.

Date: 2026-12-07 · Code: branch `spike/save-pdf`, from `spike/android-docx` (never merged): `src/spike/pdf.ts`, `src/Spike.svelte`, two more commands in `src-tauri/plugins/documents`, `write_file` in `src-tauri/src/lib.rs`

## Setup

| | |
| --- | --- |
| Computer | Windows 11 Pro, `pnpm tauri dev` |
| Phone | Motorola edge 60, Android 17, debug APK |
| PDF | a made-up chapter from the prototype's writer, ported to TypeScript as it is: Helvetica with WinAnsi encoding, A4 pages with four to six panels and text with Italian punctuation, pages 6–7 as one A3 landscape sheet. 1 page: 2 KB; 63 pages: 96 KB |

**Windows:** the dialog plugin's save dialog (`tauri-plugin-dialog`, called with `invoke('plugin:dialog|save')`, no JS package), then a Rust command, `write_file`, that takes the PDF as the request's raw body and the path in a header: no JSON array, no base64.

**Android:** two commands added to the `documents` plugin. The bytes travel in base64, since a plugin's arguments are JSON.

- `save_as`: `ACTION_CREATE_DOCUMENT` with the PDF type and the suggested name; the bytes are written to the address the system gives back.
- `share`: the file is written to the app's cache (`cache/share/`, only the last one kept) and offered with `ACTION_SEND` through the `FileProvider` that the generated Android project already declares.

## Results

| | Windows | Android, "Save to…" Google Drive | Android, "Share" |
| --- | --- | --- | --- |
| Writing the 63-page PDF in the webview | 5.4 ms | 10.3 ms | 10.3 ms |
| Getting the bytes to the native side | raw body, 4.3 ms round trip | base64: 8.9 ms to encode, 2.5 ms to decode | the same |
| Writing the file | 0.5 ms | 135 ms (through Drive's provider) | to the cache, then the share sheet |
| Opened by the author | yes | yes | yes |

Two things to know:

- **Drive reports a size of 0** for the file just written (the `sizeAfter` the spike asks for right after writing): its provider uploads later. The app must not check the save by asking for the size.
- **The share sheet's answer says nothing:** it came back "cancelled" (`resultCode` 0) after the file was really sent. The app cannot know whether, or where, the file went, and should not say "shared".

## What was not tried

- Saving to the phone's own storage (`Download`) and to other providers.
- Opening the PDF directly in a viewer (`ACTION_VIEW`) and printing, on either platform.
- PDFs much larger than 100 KB: an embedded font (a comic font is planned) adds tens or hundreds of KB, and base64 grows the bytes by a third. At these speeds that is still well under a second.

## Decision

1. **The PDF is written by our own TypeScript writer, in the webview**, as in the prototype: fast enough on a phone, and the same bytes on every platform. It is ported with tests in M1.
2. **Windows (and the other computers):** the dialog plugin's save dialog, then a Rust command that writes the raw bytes. The suggested name is the prototype's: `<chapter>_storyboard_<content>.pdf`.
3. **Android:** two buttons, **"Save to…"** and **"Share"**, through the `documents` plugin (`save_as`, `share`), which moves to `main` with the archive (M4). The bytes cross in base64.
4. **After saving, the app says where** (the name the system gave back), without checking the size. **After sharing, it says nothing**, because Android does not tell.

## To repeat it

Check out `spike/save-pdf`. On the computer, `pnpm tauri dev`, then "Save as…". On the phone, build and install the debug APK, then "Save to…" and "Share". From DevTools:

```js
spike.make(63) // or 1: the test chapter
await spike.saveDesktop() // Windows
await spike.saveAndroid() // Android, "Save to…"
await spike.share() // Android, the share sheet
```
