# Spike `android-docx` — A script from Google Drive on Android

**Question:** does a DOCX picked with Android's system picker, from Google Drive, open, and open again after the app was closed? Do its date and size change when Drive brings a version edited elsewhere, and what does following it cost?

**Answer: yes for opening, no for following.** Picked from Google Drive with Gutter's `documents` plugin, the script keeps its permission and reads again, whole and identical, after the app is closed. Following it the way the desktop does is not worth it on a phone: one check every second costs the app about 8% of a core and Drive another 3%, and in the one test made, Drive's provider kept giving the old version, date, size and content, for 8 minutes after the file changed on the computer. **Decided with the author:** on a phone there is no polling. The script is checked once, when a storyboard is opened, and the phone shows the script as Drive has it. The author writes on the computer and rarely edits from the phone.

Date: 2026-12-06 · Code: branch `spike/android-docx` (never merged): `src-tauri/plugins/documents` (Gutter's plugin with two more commands, `stat` and `read`) and `src/Spike.svelte`

## Setup

| | |
| --- | --- |
| Phone | Motorola edge 60, Android 17, Google Drive app installed and signed in |
| Build | debug APK (`pnpm tauri android build --debug --apk --target aarch64`), 36 MB |
| File | `basic.docx` from `pnpm fixtures` (4,654 bytes), in a folder of the author's Drive that the computer syncs to `G:` |
| Driving | the app through its DevTools (`adb forward tcp:9334 localabstract:webview_devtools_remote_<pid>`); the picker by the author's hand |

The plugin is Gutter's (see its [`android-library`](https://github.com/iareb/gutter/blob/main/docs/spikes/android-library.md) spike), under Breakdown's package name, with:

- `pick_files` taking a `mime` list, so the picker offers only DOCX files;
- `stat`: size and last change as the provider reports them (`COLUMN_SIZE`, `COLUMN_LAST_MODIFIED`), and how long asking took;
- `read`: the whole file, its length and its 64-bit FNV-1a fingerprint, and how long it took.

## Results

**Picking.** "Pick DOCX", then Drive in the picker's menu, the folder, the file. The address belongs to Drive's provider (`content://com.google.android.apps.docs.storage/document/acc%3D…%3Bdoc%3Dencoded%3D…`); the picker offers a lasting permission and the app keeps it. Name and size arrive with it.

**Reading.**

| | |
| --- | --- |
| First read | 4,654 bytes in 45–50 ms, the same fingerprint as the file on the computer |
| After the app was closed (`am force-stop`) and opened again | the permission is still in the kept list; the file reads, same fingerprint, 50 ms |
| `stat` | 10 ms alone; 29 ms mean (max 39 ms) when asked every second |

**Following**, every second for 60 seconds, CPU time from `/proc/<pid>/stat`:

| | The app | Google Drive |
| --- | --- | --- |
| Not following | 170 ms (0.3%) | 250 ms (0.4%) |
| One `stat` a second | 4,730 ms (7.9%) | 2,040 ms (3.4%) |

A debug build makes the app's share bigger than it will be, but each check crosses from the page to Rust, to Kotlin and to the Drive app, and the Drive app's own share does not depend on our build.

**A change made on the computer.** With the phone following, the file on `G:` was rewritten with another script (2,992 bytes). Eight minutes later, `stat` on the phone still gave the old date and size, and `read` the old content (4,654 bytes, the old fingerprint, 246 ms). Whether the computer had already sent the new version to the cloud was not checked, and neither was whether opening the Drive app or refreshing its list would bring it: the test stopped there, since the decision no longer depended on it.

## What was not tried

- The phone restarted (the Gutter spike showed that kept permissions survive it, for files on the phone).
- What makes Drive's provider bring a new version: time, opening the Drive app, refreshing its list, opening the file there.
- Files on the phone's own storage, and other providers.
- A release build.

## Decision

1. **On Android a script is picked with `ACTION_OPEN_DOCUMENT`, DOCX only, and its permission kept**, through the `documents` plugin taken from Gutter. It moves to `main` when the archive does (M4).
2. **No polling on a phone.** The script is checked once, with `stat`, when its storyboard is opened; if the date or size changed, it is read and its fingerprint compared, as on the desktop, and a different fingerprint goes through the usual reload.
3. **The phone shows the script as Google Drive has it on the phone**, which may be behind the computer. The app does not try to make Drive fetch a newer version.
4. **On the desktop nothing changes:** polling every second, as decided in the [`follow-file`](follow-file.md) spike.

## To repeat it

Check out `spike/android-docx`, build and install the APK, open the app and press "Pick DOCX". From DevTools:

```js
await spike.describe() // name, size, readable
await spike.stat() // size, date, µs
await spike.read() // bytes, fingerprint, ms
await spike.held() // the kept permissions
spike.start() // follow with the interval chosen on the page; spike.stop() to end
```

CPU, from a computer: `adb shell cat /proc/$(adb shell pidof io.github.iareb.breakdown)/stat`, fields 14 and 15 (hundredths of a second).
