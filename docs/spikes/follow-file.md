# Spike `follow-file` — Noticing that the script changed

**Question:** can the app follow a DOCX while the author works on it, on the Google Drive disk and with the way Word saves? With the operating system's notifications or by polling the file's date and size, and at what cost?

**Answer: yes on the computer, by polling once a second.** Polling saw every change, made in the Word way on the computer or from Google Drive on the web after an upload. It notices a change at the next check and gives the file as stable one check later, so the script can be reloaded 1–2 seconds after a save. One check costs 2 ms on the Drive disk and 0.4 ms on `C:`. The app's CPU use with polling cannot be told apart from the app with nothing to follow. Notifications saw every change too, a fraction of a second sooner, but they also gave a false alarm on the Drive disk, and they do not exist for the addresses Android gives. So polling is the one strategy, on every platform. Android is checked in the `android-docx` spike.

Date: 2026-12-06 · Code: branch `spike/follow-file` (never merged): `src-tauri/src/spike.rs` and `src/Spike.svelte`

## Setup

| | |
| --- | --- |
| Computer | Windows 11 Pro, the app in development mode (`pnpm tauri dev`) |
| Disks | `C:` (local SSD) and `G:`, the Google Drive for desktop disk, in a folder synced to the cloud |
| File | `basic.docx` from `pnpm fixtures` (4.6 KB) |
| Word | Not installed on this computer: Word's saves were imitated by a script, step by step (below). The author's own tests of the prototype, which polls, were made with Word's real saves |
| Driving | The app's commands called through the webview's DevTools; the cloud change made by the author on drive.google.com |

The spike follows one file in two ways at once and logs both, with times, to the window and to a JSON lines file:

- **Notifications:** the `notify` crate (ReadDirectoryChangesW on Windows) on the file's folder, not on the file, because Word replaces the file rather than writing into it. Every event is logged with the names it concerns.
- **Polling:** the file's date and size every 0.5, 1, 2 or 5 seconds. A difference is a "change"; when the next check finds the same date and size, the change is "ready" and the file is read whole, to time the read.

**Word's save, imitated** (the sequence the design expects from Word: a lock file, temporary `~WRL….tmp` files, then a replace): the lock file `~$sic.docx` is created; the new content is written to `~WRL0001.tmp`; the original is renamed to `~WRL0002.tmp`; the temporary file is renamed to `basic.docx`; `~WRL0002.tmp` and the lock file are deleted.

## Results

**A Word-style save**, on each disk:

| | `C:`, polling every 0.5 s | `G:`, polling every 1 s (two saves) |
| --- | --- | --- |
| Notifications | the whole sequence; the file's two renames, ~2 ms after the temporary file is written | the whole sequence, the same events |
| Polling: change seen | at the next check | at the next check (0.1 and 0.7 s after the file was replaced) |
| Polling: ready | one check later | one check later (1.0 s after the change) |
| Reading the whole file | 10–12 ms | 11–13 ms |

On the Drive disk, about 6 seconds after the second save, one more notification arrived for `basic.docx` (`Modify(Any)`) while its date and size stayed the same: most likely Google Drive marking the file after uploading it. Polling ignored it, as it should.

**A change from the cloud.** With the app following the file on `G:`, the author uploaded another version of `basic.docx` on drive.google.com ("Manage versions → Upload new version"), the case of a script edited on another device:

| | |
| --- | --- |
| From the upload to the file changing on `G:` | ~10 s (the file's new date is the upload time) |
| Notifications | a single `Modify(Any)` on the file: Drive writes in place, no temporary files |
| Polling: change seen | 0.9 s after the notification |
| Polling: ready | 1.7 s after the notification |
| Reading the whole file | **667 ms** the first time: Drive fetches the new content from the cloud when it is first read |

Nothing was lost and nothing was seen twice in any test.

**Cost.** CPU time of the app's process over 60 seconds, after a 20-second pause. The spike's window asks the app for its statistics every second, which is most of the cost in every line:

| What the app is doing | CPU over 60 s | One check |
| --- | --- | --- |
| Following nothing | 0.55% | |
| Polling `G:` every 1 s | 0.78% and 0.96% (two runs) | 2.0 ms mean, 10.6 ms max |
| Polling `G:` every 5 s | 0.94% | 2.1 ms mean |
| Polling `C:` every 1 s | 0.89% | 0.4 ms mean, 1.1 ms max |

The differences are inside the noise: polling every second costs nothing measurable. Over two minutes at rest on `G:`, 119 checks, no errors, no notifications.

## What was not tried

- **Word itself**, here and on the author's other computer. The sequence was imitated; real Word saves were seen only through the prototype's polling, which works. If Word on the other computer saves to a local folder that Drive then uploads, this computer sees what the cloud test saw.
- **Drive offline, or a file not yet downloaded:** reading may fail or take longer than 667 ms. Polling reports the error and tries again at the next check.
- **A real chapter's size** (27–37 KB): the read would take longer than for 4.6 KB, a few tens of milliseconds locally.
- **Android:** the addresses Android gives (`content://`) have no notifications and no path; whether their date and size change when Drive brings a new version is a question for the `android-docx` spike.
- macOS and Linux.

## Decision

1. **The app follows a script by polling its date and size every second**, on every platform, without notifications. Notifications would save under a second, need a second mechanism that Android does not have, and still need polling behind them to tell real changes from Drive's touches. The `notify` crate is not added.
2. **A change counts only when the file has stopped changing:** two checks in a row with the same date and size. Then the file is read and its **fingerprint** compared with the last one read; only a different fingerprint gives the notice "The script changed". This also filters a date that changes with the same content.
3. **Polling goes on while the window is in the background**, unlike the prototype's (which pauses in a hidden tab): the author writes in Word with Breakdown beside it, and that is when the notice matters. The cost allows it.
4. **Checks and reads run on the Rust side, off the interface:** a read from the Drive disk can take most of a second when Drive fetches the file from the cloud.
5. **A failed check or read never touches what the app has:** the last good version stays, the error is shown once (for example "Can't read the script: is Google Drive offline?") and polling goes on.
6. **The "change strategy" threshold in the design is not reached:** no lost or doubled changes, no CPU worth measuring. The manual reload button stays as a fallback anyway.

## To repeat it

Check out `spike/follow-file`, run `pnpm tauri dev`, paste the full path of a DOCX, choose the interval and press Start. To drive it from outside, start the app with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` and call, from DevTools:

```js
const call = window.__TAURI_INTERNALS__.invoke
await call('spike_start', { path: String.raw`G:\…\basic.docx`, intervalMs: 1000 }) // returns the log's path
await call('spike_status') // seconds, CPU since the start, poll statistics
await call('spike_cpu_ms') // the process's CPU so far, with or without a session
await call('spike_stop')
```

The log is `%APPDATA%\io.github.iareb.breakdown\spike-follow-file.jsonl`, one line per event: `t` (ms since the start), `source` (`notify`, `poll`, `session`), `kind`, `detail`.
