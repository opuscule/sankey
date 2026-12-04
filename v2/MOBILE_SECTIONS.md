# Mobile Sections — integration guide

Full-screen, swipe-driven sections for the mobile view: any mix of **`.outer-swiper`** and
**`.split-section`** blocks, in any order, with ordinary scrolling content (e.g. the
conclusion/legal block) allowed between or after them.

**In `v2/` the "mobile" view runs at every width (2026-11-25).** Desktop gets the same
carousel, laid out for wide screens. The old scroll-scrubbed desktop build is still in the file
and loads only with `?view=desktop` (and only above 900px); it is kept for comparison and will be
deleted later. See "Wide screens" below.

Proven out in [`mobile-ui/index.html`](mobile-ui/index.html), which now runs on the packaged files
below and serves as the working reference. This fits Phase 3 of
[`MOBILE_OVERHAUL.md`](MOBILE_OVERHAUL.md); read that first. Its decisions still hold: one DOM,
`<template data-view-variant>` for mobile-only markup, all text through `copy.js`.

---

## Files

| File | What |
|---|---|
| `mobile-sections.js` | The behaviour. Defines `window.MobileSections`. No dependencies but Swiper. |
| `mobile-sections.css` | Structural layout only (section sizes, split halves, pagination placement). |
| `mobile-ui/index.html` | Reference demo: two outer sections, one split section, shape morph driven by swiper progress. |

Swiper is pinned to **11.2.10**, the version everything was tested on. Don't float it to `@11`.

---

## How it works (the one idea)

Each section is a vertical Swiper. **Moving the page between sections is done by
`mobile-sections.js`, never by native scrolling.** When you swipe or scroll past a section's
first or last slide, the script smooth-scrolls the page exactly onto the neighbouring section.

The obvious approach (Swiper's `releaseOnEdges` / `touchReleaseOnEdges` plus CSS
`scroll-snap`) was tried first and fails. Midway through the native scroll, the next swiper lands
under the cursor or finger, takes over the input, and leaves the page parked between two sections.

What the script also handles:

- **Trackpad momentum.** A macOS flick sends scroll events for 1–2s after the fingers lift. After
  every slide change or page move, scroll input is ignored until it has been quiet for 150ms, so
  one flick moves one step. The lock also lasts at least one slide transition.
- **Desktop wheel (wider than 900px only; phones unchanged).** macOS momentum keeps sending
  1px events for 1–2s after the page looks still. On its own, the quiet-gap rule would throw away
  a new swipe made in that tail, so it took several swipes to advance one screen. On desktop, a new
  swipe is recognised by its deltas climbing to `wheelPushRatio` × (default 2), and at least
  `wheelPushPx` (default 6) above, the low point the tail decayed to. That swipe takes the next
  step. One swipe, however hard or long, is still one step. The end of a page move also skips the
  one-transition minimum on desktop, because the move already took that long. Without that, a
  mouse-wheel click right after a section change was swallowed. Clicks that land mid-transition are
  still dropped.
- **Keyboard.** Arrow Up/Down, Page Up/Down and Space / Shift+Space step one slide, handing off
  to the neighbouring section at an edge, like a wheel flick. Home resets every section to its first
  slide and jumps to the top; End jumps to the bottom. In free content the keys scroll natively.
  Keys are ignored while locked, in form fields, and (Space only) on a focused button or link.
- **Mouse.** With a fine pointer, Swiper's `simulateTouch` is off, so click-dragging doesn't
  swipe. It would otherwise fight text selection, chart clicks and drawer scrolling. Real touch
  still swipes.
- **Free-scrolling content.** Outside the sections, the page scrolls natively. When a section
  comes into view in the direction you're scrolling, the page lands on it.
- **Touch fling momentum.** A smooth `scrollTo` doesn't cancel a finger fling (seen in Chrome), so
  momentum can keep pushing after the page has snapped. For 1.5s after the finger lifts, momentum
  can't carry the page off the section it just landed on.
- **Half-visible sections.** A swiper only accepts input while its section fills the screen.
  Otherwise its touch handling is switched off so the page can be panned over it.
- **Resize** (including iOS's toolbar showing and hiding): the page is re-pinned to the section it
  was resting on.

---

## Integrating into `index.html`

**As built (2026-10-20):** the whole mobile page is a carousel of these sections, in
`<template data-view-variant="mobile">` in `index.html`, with the visuals in `mobile.css` and the
behaviour in `mobile.js` (`MobileSite.init`). The steps below describe how that is wired.

### 1. Load order

The inline script in `<head>` sets `html[data-view]` and, **only in the mobile view**, injects the
mobile dependencies in order (`async = false`), exposing `window.mobileDepsReady`:

```
swiper-bundle.min.css (11.2.10) → mobile-sections.css → mobile.css      (after styles.css)
swiper-bundle.min.js  (11.2.10) → mobile-sections.js  → mobile.js
```

Only the `?view=desktop` comparison build skips Swiper. `mobile-sections.js` only defines
`MobileSections`; nothing runs until `init()` is called.

### 2. Initialise from `loadAndRender()`

**Only call `init()` in the mobile view** (now every width, except `?view=desktop`). It installs
window-level wheel and keydown listeners that would take over the old desktop build's scrolling. `loadAndRender()` in `main.js` loads the data, then on mobile awaits
`window.mobileDepsReady` and calls `MobileSite.init(ctx)` instead of building any desktop section.
`mobile.js` calls `MobileSections.init()`.

It must run **after** `view.js` has cloned the `<template data-view-variant="mobile">` markup.
That's already true for anything called from `loadAndRender()`.

The mobile chapter bar does not wait for this data-dependent initialization to fill
the viewport: `mobile.css` expands and shows the intro label whenever no chapter
has `.is-active`. Initial segment sizing is unanimated; normal chapter transitions
start once `setupChapterBar()` selects the chapter on screen. Mobile label colors
change immediately (without the desktop fade), so collapsed chapter labels stay
hidden from first paint. The intro title uses balanced text wrapping.

### 3. Markup

All text goes through `data-copy` slots. The keys below are examples: add real ones to `copy.js`.

**`.outer-swiper`**: one vertical slide per screen. A slide can hold an optional horizontal
`.inner-swiper`.

```html
<div class="swiper outer-swiper">
	<div class="swiper-wrapper">
		<div class="swiper-slide">
			<p data-copy="mobile.intro.lead"></p>
		</div>
		<div class="swiper-slide">
			<!-- optional horizontal swiper inside a vertical slide -->
			<div class="swiper inner-swiper">
				<div class="swiper-wrapper">
					<div class="swiper-slide">…</div>
					<div class="swiper-slide">…</div>
				</div>
				<div class="swiper-pagination inner-pagination"></div>
			</div>
		</div>
	</div>
	<!-- optional: <div class="swiper-pagination outer-pagination"></div> -->
</div>
```

**`.split-section`**: a fixed top half over a vertical swiper whose slides use only their bottom
half.

```html
<div class="split-section">
	<div class="split-top">
		<!-- fixed content: chart, shape, image… -->
	</div>
	<div class="swiper split-swiper">
		<div class="swiper-wrapper">
			<div class="swiper-slide">
				<div class="split-slide-spacer"></div>
				<div class="split-slide-content">
					<p data-copy="mobile.split1.beat1"></p>
				</div>
			</div>
			<!-- …more slides… -->
		</div>
		<div class="swiper-pagination split-pagination"></div>
	</div>
</div>
```

**Free content**: any ordinary element between or after sections, at any height. No special
class needed.

### 4. Section-specific behaviour

Chapter 1's story slide (`data-active-slide="3"`, page 10) rests at timeline
progress `0.52`, the end of collapse and start of unstack. All seven intro bars
overlap there, with stage 7 on top and stages 6 through 1 behind it in order.
The next slide plays the existing peel into the Sankey. This endpoint is mobile-only;
desktop's scroll choreography is unchanged.

Chapter 2's finale (`data-active-slide="5"`) starts with every node gray
(`#808080`) at `0.6` opacity. Its existing company-chain timeline blends affected
nodes into their stage colors; selected company nodes retain full opacity.
Unactivated nodes remain gray and visible throughout. This treatment is mobile-only;
desktop retains its original node-opacity animation.

`swiperOptions` is merged into every vertical swiper's config, so Swiper's own events drive
per-section effects. To find the section from a handler, use `s.el.closest(".split-section")`.
For example, the demo's shape morph, driven by how far through its slides the swiper is:

```js
MobileSections.init({
	swiperOptions: {
		on: {
			init(s)     { const shape = shapeFor(s); if (shape) updateShape(shape, s.progress); },
			progress(s) { const shape = shapeFor(s); if (shape) updateShape(shape, s.progress); },
		},
	},
});
```

### 5. Chapter links

For a link that targets a section, use `mobileSections.scrollToSection(index)`. Index is the
section's position in page order, counting `.outer-swiper` and `.split-section` blocks only.
Plain anchor jumps also work, but the page won't be marked as resting on that section until the
next scroll settles.

---

## API

```js
const mobileSections = MobileSections.init(options);
mobileSections.sections;                     // [{ el, swiper }] in page order
mobileSections.scrollToSection(i, { smooth = true });
mobileSections.setLocked(true | false);      // freeze all page/slide movement (drawers)
mobileSections.isLocked();
```

**Locking.** While an overlay such as explore mode's node list or details drawer is open, call
`setLocked(true)`: every swiper stops taking touch, wheel input is swallowed, and
`html.sections-locked` stops the page itself scrolling. Wheel scrolling still reaches anything
inside an element marked `data-sections-lock-scroll` (give it `overscroll-behavior: contain`).
`setLocked(false)` when it closes. Anything that moves the page (a chapter link) should close the
overlay first.

Both mobile explore bars include an About drawer with static estimate-disclaimer copy from
`copy.js` (`impacts.aboutEstimates`), also used by the desktop impacts notice, which reveals with
the "Select any company" prompt. It shares the other drawers' exclusive open/close state, scroll
locking, and close button behavior; the About toggle stays white regardless of the selected stage.

| Option | Default | |
|---|---|---|
| `root` | `document` | Where to look for sections |
| `sectionSelector` | `".outer-swiper, .split-section"` | |
| `wheelQuietMs` | `150` | Quiet time that ends the trackpad momentum lock. If flicks still skip, raise to 200–250. If quick second flicks get ignored, lower to ~100 |
| `touchHandoffPx` | `40` | How far a finger must drag past an edge to move to the next section |
| `scrollFallbackMs` | `1000` | Safari has no `scrollend` event. After this long, a page move counts as finished |
| `speed` | `500` | Slide transition speed (ms) |
| `desktopQuery` | `"(min-width: 901px)"` | Where the desktop wheel rules apply |
| `wheelPushRatio` / `wheelPushPx` | `2` / `6` | Desktop: how sharply a swipe must climb out of a momentum tail to count as a new step. Lower = more responsive, but a jittery tail could double-step |
| `swiperOptions` | `{}` | Merged into every vertical swiper |
| `innerSwiperOptions` | `{}` | Merged into every `.inner-swiper` |

---

## Rules

- **Sections are `100dvh`** (set by `mobile-sections.css`). The page-move maths assumes a section
  fills the screen.
- **No ScrollTrigger pins on these sections.** This script owns scrolling inside them. Window-level
  ScrollTriggers that only watch scroll position (the bottom-nav scroll-spy) are fine: the page
  still scrolls the window.
- **No CSS `scroll-snap`.** A mandatory snap would also trap the free-scrolling content.
- **No `display: none` on a section.** Same reason as MOBILE_OVERHAUL.md: Swiper measures 0×0.
  Mobile-only markup goes in `<template data-view-variant="mobile">`.
- Keep `history.scrollRestoration = "manual"` (already in `index.html`). A restored mid-page offset
  would leave the page between sections.

---

## Wide screens

On a landscape screen wider than 900px (`(min-width: 901px) and (min-aspect-ratio: 1/1)`, the same
query in `mobile-sections.css` and `mobile.css`), the following changes. Portrait tablets keep the
phone layout.

- **Split sections run side by side (copy left, visual right).** `.split-slide-content` fills
  the left column (`36%`) and `.split-top` becomes a right column (`--split-right: 64%`, full
  height), matching root desktop's layout. The swiper stays vertical and still takes input across
  the whole screen. Split-section charts switch to desktop layout density (`compact: false`) and
  desktop intro SVGs (`{slug}.svg`), restoring full stage headers and node labels.
- **Hero & Intro match root desktop.** Wide screens show the horizon-cropped globe (`98vw`),
  `200px` logo, horizontal 3-line headline (`Real World / Climate Impact / At Scale`), the
  branded `SCROLL` cue with Capricorn's downward-pointing "A", and root desktop's `615px` intro
  measure and `800px` 3-column chapter cards with white blurbs and italic note.
- **Chapter 1 Node Explorer matches root desktop.** On wide landscape screens,
  `[data-m-explore="nodes"]` uses a 2-column grid (left detail column / right full 7-stage Sankey):
  the left column shows the click prompt until a node is selected, then switches to the selected
  node's stage/name title, description, bordered Gt throughput callout, and stage share; the right
  column fits all 7 lenses of the interactive Sankey with desktop node widths and centered stage
  headers. Phones keep the panned chart, bottom info bar, and drawers.
- **Chapter 2 Themes matches root desktop.** On wide landscape screens, `.m-themes-desktop` shows
  the persistent left column (`.themes-lead`, active theme blurb / `.themes-finale-lead`, and
  3-column `.themes-roster`) while the live Themes Sankey stays visible on the right across every
  slide — lighting each theme's nodes at full opacity (unlit nodes at `0.25`) before running the
  full-chain finale animation in sync with the 3-column roster. Phones keep the stacked chip list
  and gray-to-color finale.
- **Chapter 3 Company Explorer matches root desktop (with stacked accordion).** On wide landscape
  screens, `[data-m-explore="companies"]` uses a 2-column grid (`36%` sidebar / `64%` chart): the
  left column shows the live tabbed company card (`avoided emissions`, `analysis details`,
  `company overview`) above a stacked expand/collapse accordion of business groups (`<details
  name="impacts-theme-group">`) pre-opened on Fervo Energy's group with Fervo pre-selected; the
  right column fits all 7 lenses of the carved Impacts Sankey above the estimate disclaimer notice,
  and `.tech_impacts_tooltip` appears bottom-left throughout Chapter 3's walk and explorer. Phones
  keep the panned chart and bottom drawers.
- **Type scales up** from the phone sizes with `clamp()`. Running text keeps a readable measure.
- **Explore drawers open as a right-hand panel**, `min(440px, 40%)` wide. The chart stays
  visible beside it, and locking works as on the phone.
- **The explore charts show more lenses at once.** `exploreColumns()` in `main.js` fits as many
  as stay at least 190px wide: 3 on a phone, 5 at 1024px, all 7 from about 1350px. With all 7 on
  screen the pan arrows hide. Both explore renderers return `lensesOnScreen`, and `setupPan` and
  the lens-nav frame use it.

- **The chapter bar doesn't collapse (wider than 900px).** It is desktop's bar from `styles.css`:
  the site title at its natural width, then four equal chapter segments with every title showing.
  The active chapter's title is heavier. On narrower desktops a title that doesn't fit ends in an
  ellipsis rather than widening its segment. The phone's collapsing bar is limited to
  `max-width: 900px` in `mobile.css`.

Resizing needs no reload. The layout flips with the media query, the charts rebuild (`onResize`
in `mobile.js`), and the page re-pins to its section.

## Verification

Serve locally (`python3 -m http.server`) and check in **both** input modes:

1. **Trackpad / wheel**, in a narrow desktop window in mobile view. One flick moves exactly one
   slide or one section, never two.
2. **Touch**, on a real iPhone (same Wi-Fi: `http://<mac-ip>:<port>/`). Swipe through every
   section and back. The page must always end flush on a section's top, never showing part of two.
3. **Free content.** Scroll through any free block in both directions. It must scroll freely, and
   a hard fling toward a section must land on it rather than skip past it.
4. **End of page.** The last free block (legal text) must be reachable and scroll to the bottom.

Tested in headless Chrome only: an emulated iPhone 13 with real touch events, and simulated
trackpad flicks that fade out like real momentum. Real iOS Safari fling behaviour is the thing
still worth checking on a device.
