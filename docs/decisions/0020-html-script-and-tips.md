# 0020: The drawing code once per page (html_script), and tips that show at once

- Status: **implemented**, 1 November 2026 (branch `page-script`).
- Changes: `page.py` (`html_script`, `fragment(script=)`, `_guarded`), `plot.py`
  (`to_html(script=)`), `__init__.py`; `js/src/core/tips.ts` (new), `toolbar.ts` (`data-tip`,
  reasons on grayed buttons), `view.ts`, `widget.css`; `tests/test_html.py`,
  `html_display.spec.ts`, `tips.spec.ts` (also Firefox and WebKit), `make_scenes.py`
  (`script_once`). Stage 3 of the export report (1 November 2026).

## Context

- Every `to_html(full_html=False)` element carries `standalone.js` and the CSS (~250 KB). A
  report or site with twenty plots carries them twenty times, though the page runs them
  once (0007's version hash).
- Toolbar tips were the browser's `title`: about a second's wait, none on keyboard focus,
  and grayed buttons said nothing of why.

## Decision

- **`anytimeline.html_script()`** returns `<style>` and the guarded `<script>` once for a
  page, under the same version hash (`window.anytimelineEmbeds`) as the fragments: a page
  with both runs the code once. In `<head>` the code waits for the page to be read
  (`standalone.ts` already did), then starts every `.anytimeline-embed`; with the code
  already run, it asks it to look for plots not started (`add()` with no host).
- **`to_html(full_html=False, script=False)`**: the element alone, its data and a note
  ("put anytimeline.html_script() in the page once…") for when nothing draws it.
  `script=False` with a whole page is an error. A module function, not a method: the code is
  the same for every plot.
- **Plots put in a page later** (an app's own script) start with
  `window.anytimelineEmbed.add()`.
- **Tips** (`tips.ts`): a button's `data-tip` shows 0.15 s after the pointer comes to it
  (at once when moving from button to button) and on keyboard focus (`:focus-visible`),
  under the button, with `aria-describedby` while shown. The pointer is hit-tested by
  position, so grayed (disabled) buttons have tips too: Back "none yet: zoom or pan first",
  Home "shown already", Time and Order why they are off. No `title` is left on the
  toolbar's buttons (it would show a second tooltip). Touch shows none.

### Not done

- The script as a file to serve (`<script src>`), cached across pages: it needs a URL only
  the app knows; the app can serve `html_script()`'s text as it likes.
- Tips beyond the header (lane names, the summary panel keep `title`).

## Consequences

- A page of twenty plots made with `script=False` is about 5 MB smaller.
- `tips.spec.ts` runs in Chromium, Firefox and WebKit.
