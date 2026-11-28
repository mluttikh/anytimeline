# 0038: Jumps of the view glide

- Status: **implemented**, 28 November 2026 (branch `motion`). R6 of the experience report
  (stage 1), its first part: the camera. The Time ↔ Order switch and folding, where the marks
  themselves move, follow on their own.
- Changes: `motion.ts` (new: `GLIDE_MS`, `glidePath`), `view.ts` (`glide`, `finishGlide`,
  `setAnimate`; zoomTo, resetView, previousView, zoomToLane, setFocus, focusLane),
  `input.ts` (the Zoom tool's click, box zoom, + and −; a wheel, a pointerdown or a key stops
  a glide), `drawing.ts` (a cluster's badge), `plot.py` (`animate`), `widget.py`,
  `widget.ts`, `page.py`, `standalone.ts`, `scripts/make_scenes.py`; tests in
  `motion.test.ts`, `interaction.spec.ts`; `playwright.config.ts` (`reducedMotion`);
  `explore.md`.

## Decision

- **One way to glide**: `view.glide(change)` runs the jump (any code that moves the camera or
  scrolls), notes where it ends, puts the view back, and glides there in 200 ms with a cubic
  ease-out, then reports the view as before (`afterMove`). So every jump glides the same way
  without each knowing how.
- **A zoom reads as a zoom**: the span changes evenly on a log scale, and when one point of
  time is at the same place on screen in both views (zooming into a range in sight, or out of
  one) it stays there all the way. Otherwise (a jump to a place out of sight) the middle
  moves evenly. Rejected: van Wijk and Nuij's zoom-out-then-in path, which pays for long
  flights and is too much for 200 ms.
- **The reader keeps control**: the wheel, drags, pinches and arrow keys never glide. A wheel
  or a pointerdown during a glide stops it where it is; a key finishes it first (so + twice
  zooms 4×, and an arrow pans from where the glide was going).
- **Off when asked**: `Timeline(animate=False)` (synced, in pages too), a reader's
  `prefers-reduced-motion: reduce` (whatever `animate` says), and a hidden page.
- **Linked plots** follow at the end of a glide (they get the final range, as before).
- **Tests**: the browser tests run with reduced motion (`playwright.config.ts`), so a jump
  is where it goes at once; motion's own test asks for motion and checks the glide, its end,
  the wheel stopping it, `animate=False` and reduced motion.
