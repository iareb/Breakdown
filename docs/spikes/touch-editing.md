# Spike `touch-editing` — Borders and balloons under a finger

**Question:** does dragging panel borders and balloons with a finger, next to pinch zoom, stay precise?

**Answer: yes.** On the phone, through Android's own touch input, every border and balloon dragged ended exactly where the finger lifted (error 0.001 mm), on the fitted page and at 3× zoom, slow or in a 120 ms flick. The page draws at 90 frames a second while dragging. A pinch zooms to the expected factor around the fingers (the page point under them moves by at most 1 CSS pixel) and moves no border. A second finger on a border drag cancels it, puts the border back exactly, and turns the gesture into a zoom. One finger on a zoomed page moves the page and nothing else. Gutter's view module (`src/core/view.ts`) did the zoom and pan as it is.

The one problem found was the test page's own: in portrait its top bar grew when a gesture started, so the page moved 36 pixels under the finger. The rule it teaches is below (decision 4).

Date: 2026-12-07 · Code: branch `spike/touch-editing` (never merged): `src/Spike.svelte`, `src/spike/view.ts` (Gutter's, as it is), `scripts/spike-touch.mjs` (the automated checks)

## Setup

| | |
| --- | --- |
| Phone | Motorola edge 60, Android 17, 1220×2712 at 450 dpi: 434×880 CSS pixels for the page area in portrait, one CSS pixel is 0.16 mm on the glass |
| Build | debug APK |
| Page | A4 with five panels in a layout tree (three rows, two of them split in two columns), four borders, two balloons; 1.99 CSS pixels per page millimetre when the page fits the screen |
| Gestures | One finger on a border drags it (its panels keep at least 15 mm); one finger on a balloon drags it; one finger elsewhere pans a zoomed page, or selects a panel with a tap; two fingers zoom around their midpoint and pan with it |
| Driving | All automated (`scripts/spike-touch.mjs`). One finger through Android's input (`adb shell input swipe`), calibrated against a real tap; two fingers, which adb cannot make, through DevTools (`Input.dispatchTouchEvent`). Screen rotation locked in portrait for the run and restored after |

## Results

**Borders**, with the error between where the finger lifted and where the border ended:

| Border | Drag | Fitted page | 3× zoom |
| --- | --- | --- | --- |
| Under panel 1 (vertical drag) | +40 px | 20.185 mm, error 0 | 6.728 mm, error 0 |
| Between panels 2 and 3 (horizontal drag) | −30 px | −15.005 mm, error 0 | −5.002 mm, error 0 |
| Under panels 2 and 3 (vertical) | +25 px | 12.504 mm, error 0 | 4.168 mm, error 0 |
| Between panels 4 and 5 (horizontal) | −20 px | −10.003 mm, error 0 | −3.334 mm, error 0 |
| Under panel 1, a 120 ms flick | +60 px | 30.188 mm, error 0 | |

A balloon dragged by (35, 50) px moved by (17.506, 25.187) mm, as expected. While dragging, a frame every 11.2 ms (the first gesture after the app opened had one of 24.6 ms) and 23–45 ms from a move of the finger to the frame that shows it.

What this means for a real finger: the app adds no error of its own, so precision is the finger's. On the fitted page one CSS pixel of finger movement is 0.5 mm of page; at 3× zoom, 0.17 mm. Zooming in is how to place a border finely.

**Where a border takes the finger.** Swipes started at growing distances across the border under panel 1:

| Touch area | On the glass | Takes the finger up to |
| --- | --- | --- |
| 24 px | 3.8 mm | 10 px from the border |
| 32 px | 5.1 mm | 14 px |
| 48 px | 7.6 mm | 22 px |

The area works as written. With 48 px one swipe out of seven recorded no gesture at all; not seen again.

**Two fingers and other gestures:**

| Check | Result |
| --- | --- |
| Pinch from 80 to 200 px apart, at the page's centre | zoom exactly 2.5; the page point under the fingers moved (0, 1.1) px; no border moved |
| A finger dragging a border, then a second finger | the drag is cancelled ("second finger"), the border back at 92.7 mm exactly, then a pinch (zoom 1.667) |
| One finger on a 2× page, (−60, −40) px | the view moves (60.1, 39.8) px, three times out of three; no border moved |
| A long press on a border (1.2 s, no movement) | nothing moves, no text selected, no menu |
| A swipe from the screen's left edge (3 and 60 device pixels in) | the app stays open, the swipe pans |

**The 36 pixels.** In portrait, borders and balloons dragged up or down first ended 36.13 px short, always the same amount, sideways drags exact. The test page's top bar showed the gesture's name; when "idle" became "divider" the narrow bar wrapped to a second line, 36 px taller, and the page under the finger moved down by as much: every later position of the finger was read against a page that had moved. With the bar at a fixed height the error is zero. The very first run also logged one `pointercancel` on a vertical drag; with or without cancelling `touchstart` (Gutter's `keepTouches`) it was not seen again.

## What was not tried

- **A real finger.** Injected touches are exact; a finger wobbles by a pixel or two (0.5–1 mm of page at fit). The numbers above say what the app does with the finger, not how steady the author's finger is.
- **The back gesture with a real finger:** an injected swipe from the edge did not trigger it, but Android may treat a real one differently. If it does, the editor asks Android to leave the page area to the app (`systemGestureExclusionRects`).
- Snapping to halves and thirds, a balloon on top of a border, the bottom sheet, a long editing session.
- One screenshot (after the pinch) shows the phone in landscape although rotation was locked: the last checks may have run in landscape. Every check passed in both orientations.

## Decision

1. **Editing by touch works as in the prototype, with direct dragging.** A border or balloon follows the finger from where it was taken (no jump), and its final place is where the finger lifts.
2. **Gutter's `view.ts` is reused for the editor's zoom and pan**, as it is; it moves to `src/core/` with its tests in M2.
3. **Gestures:** one finger on a border or a balloon drags it; one finger elsewhere pans a zoomed page and a tap selects a panel; two fingers zoom, and a second finger always cancels a drag and puts it back. As in Gutter, the page area cancels `touchstart` so the webview starts no gestures of its own.
4. **Nothing on screen may change size or place while a gesture runs:** bars have a fixed height. A layout shift under the finger turns into an error on every position after it.
5. **Borders take the finger 48 CSS pixels wide (7.6 mm on the glass, Android's minimum touch target)**, whatever the zoom, but never more than a third of a panel on each side, so a small panel can still be tapped. To be confirmed by the author's finger in M7.

## To repeat it

Check out `spike/touch-editing`, build and install the debug APK, leave the phone on the home screen, then:

```sh
node scripts/spike-touch.mjs <folder for the screenshots>
```

It opens the app, calibrates with one tap, runs every check above and prints one JSON line per check. Lock the rotation first (`adb shell settings put system accelerometer_rotation 0`) and restore it after.
