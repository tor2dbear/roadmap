# UI decisions

The board's interface decisions, each with the measurement or report that settled it. This is
reference, not instructions: `CLAUDE.md` keeps the rules an agent needs before touching the UI
and points here. Read the section for the area you are changing — the reasons are what stop a
fix from undoing an earlier one.

Sections are written as the code stood when they were added; when a later change makes one
untrue, the change fixes the section (`.shared/rules/review.md`, *the docs stay true*).

## UI: one overlay, two presentations

Every surface — pickers, the filter panel, the Display menu, the date picker, a
one-field prompt — goes through `openSurface()` in `app.js`. It takes the content
and decides the shell: an **anchored popover at ≥640px, a bottom sheet below it**.
The builder writes a list, a calendar or a form once and never learns which it got.
Adding a surface means calling it, never hand-rolling a ninth popover.

**A level inside a surface says two things — what it is called and how to leave — and where
those are drawn is the shell's business.** `surfaceLevel(body, title, onBack)` is the whole
API: a sheet has a head, so the name becomes its title and the way back becomes a chevron
beside it; a popover has none, so the same two facts stay a row at the top of the body.
Reported from a phone with the margins drawn on, and it was two faults in one: the way back
was a row *inside the body* labelled with the level you were standing in — which reads "you
are here", not "go back" — and its label could never line up with the rows beneath it,
because it sits one chevron in. Calling it is what a builder does after clearing the body;
omitting the title means level one, and the surface's own name comes back. And Escape takes
the same way back: a level with an `onBack` is one Escape from the level above it, and only
level one closes the surface. It closed the whole surface from level two once, so the key and
the chevron said different things (the filter-surface review, `tests/filterpanel.test.mjs`).

- **One text column through the whole surface.** Measured at 390px before: the picker's
  values at 22, the sort chain's field names at 37, the action rows' icons at 22 — three
  columns in one menu. `.sheet .dp-sort` now bleeds and re-insets exactly like `.sheet .row`
  (the box may reach the scroller's clip edge; the text belongs on the content line), and
  `.dp-sort-field` is pulled back by its own padding so the label, not the button, sits on
  that line.
- **The sheet is named by its heading, not by a copy of it.** `aria-label` was taken from
  `opts.title` once, and the heading is not: entering a level rewrote it to `Ordering` while
  a screen reader went on announcing the surface as `Display`. `aria-labelledby` points at
  the heading, so the accessible name *is* the visible one and there is no second writer to
  fall behind — which is how two writers for one fact always end.
- **The pointer capture follows purpose, not position.** `down()` captures when a drag starts
  on the sheet's chrome, and deliberately not from the list — because capture retargets the
  compatibility mouse events, so a tap would resolve its click against the sheet and the
  row's own handler would never run. The back chevron sits in the *head*: chrome by position,
  a button by purpose. Captured, it drew a way back that did nothing. Controls in the chrome
  are excluded now, which is the same rule the list already had.
- **The handle is a band; the pill is only its mark — because a margin belongs to no
  element.** `touch-action` is the only thing that keeps a gesture on our side of the line
  (`preventDefault` on a `pointermove` does not stop a pan), and `.sheet` itself has to stay
  `pan-y` or the list inside it could never scroll: the permitted behaviours are the
  *intersection* from the hit target up, so a `none` on the sheet would forbid `pan-y` on its
  own body. That leaves the chrome to cover its own pixels, and written the obvious way — a
  40×5 pill with `margin: 4px auto 14px` — it did not. Measured at 390px, the sheet's top
  30px: `.sheet` and `pan-y` for 0–9 and 16–29, the grip and `none` for **six**. Four fifths
  of the handle were the browser's, and where the browser takes a downward pan there is no
  scroller to give it to, so it goes to the page: reported from a phone as the whole page
  dragging down with iOS's own refresh spinner above it, and *"it works when I drag further
  down"* — which is `.sheet-head`, at 30px, and `none`. The band owns those pixels now (the
  sheet's 6px top padding and both margins are its padding), so the geometry is unchanged —
  pill 40×5, 11px down, head at 30 — and the target went from 40×5 to **374×29**. The pill is
  a `::before`, since a background on the band would paint the whole strip.
  The check walks the chrome pixel by pixel and asks the question *the browser* asks —
  intersecting from the hit target upwards — rather than reading one element's own value:
  `.sheet-title` computes `auto` and is perfectly safe under a head that says `none`, so the
  narrow reading would have cleared the pill and condemned the title, wrong on both counts.

Two rules the pucks paid for:

- **Search-and-create only where the value set is open** (labels, pucks). `status`
  and `priority` are closed interface fields: an invented value would commit fine
  and then be dropped by `normalize*()` at the next harvest — a write that looks
  like it worked and vanishes an hour later.
  Creating a *puck* from a picker costs one commit or two, and which one is not a
  choice: membership is authored on the child, so the relation fits in the new file
  only when the new puck is the child (`＋ Add puck` on a parent). From the `Parent`
  or `Blocked by` field the new puck is the other end, and the link is a second write
  to the puck you are standing in — create first, link only if the create committed,
  or a puck would point at a file that had just been rolled back.
- **The sheet doesn't resize for the keyboard.** It keeps its height and lets the
  keyboard cover the bottom (no reflow, no `visualViewport` listener). What makes
  that correct: the field stays pinned at the top, the first rows sit in the band
  above the keyboard, and the body gets bottom padding *while a text field is
  focused* so the last row can still be scrolled up. Only text fields — padding on
  any `focusin` grew the sheet mid-tap and moved the row out from under the finger.

`window.prompt` is not used anywhere: it hands the dialog to the OS, which on iOS
draws a system sheet in its own shape and colours.

The sheet is draggable — down to dismiss, up to snap to full height — and pins the
page behind it (`body.scroll-locked`, a fixed body at a negative offset, since
`overflow: hidden` doesn't hold on iOS). Two rules that gesture cost: a click that
*began* inside a surface is never an outside click, and the sheet's height is frozen
for the length of a touch, because letting it re-size mid-gesture moves the row out
from under the finger.

## UI: the toast was laid out in half the screen

`.toast` is `position: fixed; left: 50%` with `translateX(-50%)` to centre it. A fixed
box with `left` and no `right` takes its shrink-to-fit width from `left` to the
containing block's right edge — **half the viewport** — so `max-width: 90vw` never
decided anything, and any message longer than a few words wrapped inside a 50vw column.
On a 390px phone the sync and token errors measured 195px wide and five lines tall.

The transform is why it went unnoticed: the result was centred, so it read as clumsy
copy or a font problem rather than as a box that had been laid out in the right-hand
half. `width: max-content` lets `max-width` be the thing that decides, and the guard in
`tests/chrome.test.mjs` asserts the *width*, on a phone, because that is the number that
was wrong.

Two consequences settled with it: the radius is `--r-lg`, not `--r-pill` — a pill is a
shape for one line, and at four it draws a lozenge whose curve cuts into the first and
last rows — and `text-wrap: balance` evens a two-line message rather than leaving an
orphan.

It was also silent. The element was created at the first message, with no `role` and no
`aria-live`, and a screen reader announces a *change* to a region it already knows, not
an arrival — so "Synced" and every commit receipt reached nobody who could not see them.
The slot now exists from load as `role="status"`, `aria-live="polite"`, empty until
something is said (`tests/chrome.test.mjs`, which fails on the lazy version). Its bottom
adds `env(safe-area-inset-bottom)`, which is 0 until the page reaches under the home
indicator (`viewport-fit=cover`) and right once it does.

## UI: the list is a tree, and `groupsOf` already held it

Under `group=parent` the list nests. The flat `[{key,label,items}]` both renderers share
*is* the tree's edge list — one group per parent, holding that parent's **direct**
children — so `listTree()` re-arranges it and re-keys nothing; the board keeps the
buckets it was designed around, which is why the list could go first.

- **A group whose puck is drawn as a row nests under that row.** The mid puck used to be
  two things on one page: a row in its parent's group *and* a heading of its own further
  down. Now it is one row with its parts beneath it, and depth is unlimited.
- **A root parent is a heading, not a row in `No parent`** — which makes that group mean
  what it says: pucks in no tree at all.
- **A parent whose parts are missing says which hole it is.** The filter's is
  `No matching parts`; the archive's is `1 archived part 👁`, carrying the same
  `liftArchive()` repair as the tray and the heading's mark. Two causes, two sentences,
  two repairs — the rule the archive mark already follows.
- **The caret sits in the row's left gutter, not a grid track.** A track would have to
  exist on the leaves too, to keep the five columns in register, and a leaf reserving a
  control it never gets is a target that answers nothing.
- **In a group heading, only the name gives — and every box on the way down to it.** The
  first version of this rule named the `h2` and the name and stopped, so `.lh-stub` and
  `.lh-toggle`, which sit between them, were caught by the blanket `flex: none`. Rigid, they
  held their content width inside a shrunk parent and overflowed it: measured on live data
  at 390px, a stub 359px wide inside a 246px `h2`, its name running **89px** under the
  archive mark. A box may give only if the name is *inside* it, which is why
  `.lh-toggle--split` — the toggle of a heading whose name is its sibling — is excluded:
  letting that one shrink squeezed 39px of caret and swatch into 28px and pushed the swatch
  onto the title's first letter. The swatch, the count, the archive control
  and the rollup badge are fixed marks, but a flex item with a width is still shrinkable —
  so a long parent name pressed against the heading's `100cqw` cap squeezed them instead of
  ellipsising itself: measured at 393px on the live board, the squeeze is *gradual* — 10px
  where the name fits, then 9.3, 7.8, 7.0 and finally **0**. The eye reads that as one dot
  missing; four of the five were already shaved, which is why the guard asks every heading
  and not just the tightest. `flex: none` on the
  parts, named exceptions for the two boxes that may shrink (the `h2` holding the name, and
  the name itself), and the exceptions written more specifically than the blanket rule
  since that is the only thing deciding them.
- **On a phone `:hover` is a state you cannot leave, so the list's own controls stay behind
  the `(hover: hover)` guard.** No pointer ever leaves an element on touch: the style sticks
  after a tap and reads as a dark box drawn around whatever you just pressed — reported from
  a phone, one screenshot per control. The convention was already in the stylesheet eleven
  times; the fold toggle, the row's caret and the two archive controls had missed it.
  Deliberately not a sweep of all 48 unguarded `:hover` rules: most sit in surfaces the tap
  closes, or move only a text colour. What makes these four different is that they paint a
  background *and* stay under your finger. The guard is a sweep over the controls the list
  draws, and it asserts which ones it reached — a sweep is only as wide as what it was
  given to sweep, and a fixture that quietly stops drawing one would otherwise retire the
  rule with it. `isMobile`, not `hasTouch`, is what makes `(hover: hover)` answer false.
- **The row carries no count.** `progress` is already there and answers the steadier
  question — how many parts the puck *has* — where a count of the rows below would move
  with the filter and read as though parts had been lost.
- **Nesting is what `group=parent` means**, not a switch: a tree spans statuses, so
  there is no level to draw inside a status column.
- **The board does not group by parent at all.** `groupUsable` (what the renderer asks)
  and `groupOffered` (what the menus ask) differ on exactly this one grouping: the menus
  keep offering Parent and `setDisplay` switches the layout with it, visibly, because a
  row that vanishes with the layout teaches nothing. `effectiveParams` drops
  `group=parent` when the layout is board, so a link says what is drawn. Measured, on
  the real board: 19 of 173 pucks sit in a tree, so parent columns were 2 and 3 cards
  beside a `No parent` holding 28 — in a grid that gives every column equal width.
  Hierarchy is sparse by nature; that distribution is the normal case. What went with
  it: drag-to-reparent (`GROUPS.parent.write`, a *drop* writer with no columns to drop
  between — the rail's picker and `＋ Add puck` are the real paths), and the tray/column
  menu for parent columns. `is:` as a **column term** is therefore no longer observable
  anywhere: the branch in `termAboutGroup` stays because `columnExcluded` still asks it
  in the list, not because a test can still see it.

The width bug found with it is worth keeping: `.board` is a grid item, and a grid item's
automatic minimum is its *min-content* — 0 in the column layout only because
`overflow-x: auto` makes it a scroll container. The list turns that off, so the widest
unbreakable thing on the page started deciding the document's width: 652px on a 390px
phone, with the topbar and chip row (sized to the viewport) sitting in 60% of the page.
`min-width: 0` on `.board.as-list` is the fix — `min-width: 0` on the *label* lets it
shrink but does not lower what it contributes.

**The shell is a fixed-height column with one scrollport per layout, not a page that
scrolls** — `.work` in the list and on a puck page, `.port` in kanban; `scrollPort()` is
the one place that answers, and *UI: which box scrolls* is the section to read before touching
any of this*. Its rows say `grid-auto-rows: max-content`, and they have to say it out loud:
`#board` carries `overflow-x: auto`, which makes it a scroll container in both axes, and a
scroll container contributes almost nothing to its row's height — it can scroll, so it need
not be tall. Left `auto`, row one took only the leftover space (573px) while the board stood
at its own content height (3019px), and the difference painted straight over the footer
beneath it — reported from a phone as the footer's text sitting among the cards. It is the
one thing the fixed height cost: with no definite height there is no free space to
distribute, so the rows sized to their content by themselves. That is what makes the list's two axes possible at once: a box that scrolls
sideways is a scroll container in *both* axes, so before the change a group heading's
`top: sticky` resolved against a port with no vertical travel and stopped sticking (−575,
−521, −468 while scrolling down). Three consequences worth knowing before touching it:

- **Two sticky boxes, one axis each, nested.** A sticky box can only travel *inside* its
  containing block, so vertical needs an element shorter than its container (`.list-head`
  in the tall group) and horizontal one narrower (`.lh-inner` in the full-width heading).
  Either alone gets you half the behaviour and looks like a bug.
- **The heading outranks the frozen cells** (`z-index` 4 against 2): same level and later
  in the document meant a scrolled row's title painted over the pinned heading.
- **Only the group heading is pinned; the row scrolls whole, title included.** Freezing
  the glyph and the name was the first answer and the measurement retired it: on a 390px
  phone the frozen block was 288px flat and **368px** once the tree's indent was inside
  it, leaving 102 and *22* pixels of window onto the metadata the scroll exists to reach.
  A frozen column that leaves 6% of the screen to scroll in is not keeping your place, it
  is taking the screen. It leaked too, and structurally rather than for want of a
  background: two frozen cells with a grid gap between them are two opaque boxes and one
  14px slot belonging to neither, so priority bars and agent chips slid through it and sat
  beside the glyph. The heading stays pinned in both axes — it names the group you are
  inside, one line per group rather than one per row, and being one box it has no gap of
  its own. Its background still bleeds across the gutter to its left (`background:
  inherit`, so hover and selection have one place to change).
- **The chrome above the port is not a dead zone either.** The topbar, the view header and
  the chip row are siblings of `.work`, so with the document no longer scrolling a wheel
  over them moved nothing (measured: 300 notches over the topbar, `scrollTop` still 0);
  before the fixed height they scrolled the page, which was to scroll the board.
  `armChromeWheel` forwards from `.maincol` only — the sidebar is a region *beside* the
  board, and moving it from there would be a new behaviour rather than a restored one —
  and walks up from the target so a box that scrolls itself gets first refusal. It asks
  `overflow-y` before `scrollHeight`: the view-switch button measures 24 against 21 from
  line-height alone, and asking about overflow only let it swallow every wheel. First
  refusal is per axis, only where the event carries a delta, and it is a claim on *that
  axis alone*: the chip row cannot take a `deltaX` at all, so asking `deltaY < 0` about a
  purely sideways swipe (`deltaY === 0`) read it as "downwards" and swallowed it (measured:
  150px of sideways wheel moved nothing with 352px of list to the right), and a diagonal
  one then let the row keep the half it could use *and* the half it could not (chip row
  120, list 0). Each axis is followed separately; whatever nobody wanted is forwarded.
- **A popover fits downwards too, and that became a real question here.** `fitPop` used to
  answer only sideways; with the shell clipping and no page scroll left, a menu running
  past the bottom has rows that cannot be reached at all — measured at 1000×420 with the
  filter's Labels list open: 328px tall, 14 of them below the window. It now caps itself
  to the room below its trigger and scrolls, with no floor under the cap (a menu you can
  scroll beats one that looks comfortable and hides its last row). It also re-fits on
  content change: the filter panel swaps its list for a field's values in place, so a fit
  measured only at open is a fit for the smallest thing the surface will ever be — and
  each pass resets `transform` and `max-height` before measuring, or the corrections
  accumulate. **Which side is authored (`menu-right`); which end is measured.** A rail
  control near the bottom of a puck page has no room below it at any width, so capping
  downwards gives a 15px menu (measured: the status picker at y=247 in a 300px window) or,
  a row lower, a negative cap — invalid CSS, dropped, and the menu hangs off the bottom
  again. `fitPop` flips it above the trigger (`.pop-flip`) when that side is roomier, and
  reads the 5px gap off the stylesheet rather than restating it. **And it measures the box
  that actually cuts, not the window**: a rail popover lives inside `.work`, which clips at
  its own top edge — 52px down on a puck page — so a flip measured against the viewport put
  the menu's first rows behind the topbar with no scroll range above to bring them back
  (measured: top 8, port top 52, 44px gone). A test that asks `top >= 0` passes while that
  happens; ask the port. The box is every clipping ancestor *intersected, per axis* — the
  kanban board's `overflow-x: auto` makes its computed `overflow-y` `auto` too, so a
  first-match walk read a bottom wherever the tallest column ends (measured at 1000×240: a
  column menu ran to 245 with the port ending at 240, uncapped, because the board's bottom
  was 473). On a window resize it re-fits, and when the window shrank past the
  trigger itself it closes instead: a menu hanging off a control nobody can see any more is
  not a placement problem.
- **The port is a tab stop, because the page stopped being one.** With the document no
  longer scrolling, Page Down and Space from the topbar or the chip row had nothing to
  move, and `.work` was a plain `div`: Chrome puts scrollers in the tab order by itself,
  Safari does not. It carries `tabindex="0"` and `role="region"`, and its `aria-label`
  follows what it is holding — `Board`, or `Puck` while a puck page is open, written from
  the same two places that toggle `body.viewing-puck`. The focus ring is
  `:focus:not(:focus-visible)`-guarded, since a click on the empty space beside the columns
  now lands on it.
- **A puck page gives the board's place back.** `body.viewing-puck` hides `#board`, which
  takes the port's scroll range away and clamps both offsets to 0 — measured 150/250 →
  0/0, so returning landed on the top-left of the list. The board is hidden across
  arbitrarily many rendering opportunities, so the same-task argument above cannot help:
  `openDetail` saves the place on the way *in* (only from the board, so puck → puck keeps
  the first one, which is where Back actually returns) and `closeDetail` puts it back. The
  place belongs to *that* board, so `exitPuckView` — the sidebar or rail navigating to a
  different one — drops it instead: a four-row view opened at `scrollLeft: 150` with its
  titles off screen because a longer list had been read there. It resets the *live* port
  as well, because the offset standing in it by then is the puck's own: a view picked after
  reading 300px into a puck opened 186px down its own list.
- **Nothing may measure the board while it is empty.** `renderBoard` clears `#board` before
  it fills it, and emptying a scrollport's tall child clamps its offsets to the origin —
  but the clamp happens *at layout*, and nothing in between reads geometry, so the box is
  never measured while empty. That is the whole reason an async redraw (`loadWritableRepos`
  resolving under a scrolled list) does not throw the reader back to the top. Measured with
  a forced reflow inserted into that gap: 150/200 → 0/0. So no `getBoundingClientRect`,
  `offsetHeight` or `scrollHeight` between the clear and the appends; a test holds it.
- **A fold keeps its own control still.** `renderBoard` replaces the board, and a replaced
  board starts at the top — measured 262 → 0 — so the heading you had just tapped scrolled
  out from under your finger and the thing you folded finished off screen. `toggleGroup`
  reads the pressed control's distance from the port's top edge, renders, finds the
  control again by its `data-fold` key (the old node is detached and measures nothing) and
  puts that distance back. It clamps honestly: fold the last group and there may be no
  content left to hold the offset, and then the port does move.
- **A drag keeps to one axis, and the browser is told so before the gesture, not after.**
  The port scrolls both ways in the list and a phone drag is never straight, so a flick
  down it with a few degrees of drift moved the columns sideways too. The first fix read
  the scroll that had already happened and put the off-axis back; it passed a synthetic
  test and did nothing on a real phone, which is the lesson worth keeping: **an iOS touch
  scroll runs on the compositor, and writing `scrollTop` while the finger is down does not
  reach it** — a test that moves the offsets itself measures the arithmetic, not the
  mechanism. So the port carries `touch-action: pan-y pinch-zoom` (scoped by
  `.work:has(> .port > .board.as-list)`, since the kanban board is its own sideways scroller and
  `pan-y` on an ancestor would forbid it), and sideways is `armAxisLock`'s to drive: the
  first 8px pick the axis, and a sideways one refuses the browser's vertical pan and moves
  `scrollLeft` by the finger's delta — but only where there is room *in the direction being
  asked for*, since claiming x at an edge refused the vertical pan and then wrote a
  `scrollLeft` that clamped, so the gesture moved neither axis. Vertical keeps momentum and the rubber band; a
  sideways flick has none, because it is not the browser scrolling. Test it with real
  gestures through CDP — and pick the angle deliberately: Chromium locks the axis itself
  up to ~36°, so only a steeper diagonal (measured: 352px of drift at 42°) can tell the
  rule from its absence, and `preventDefault` is observable only as `defaultPrevented`,
  never as an offset, for the same reason. **And a gesture the browser already owns is not
  ours to take half of.** A touchmove is non-cancelable exactly when the browser has
  committed to a scroll — the reported case word for word: the list is still moving, a
  finger lands and drags again, and re-grabbing a moving list makes the first pixels erratic
  enough for the 8px threshold to read them as sideways. The old line asked `if
  (e.cancelable) preventDefault()` and then drove `scrollLeft` regardless, treating the flag
  as console hygiene rather than as the browser saying it already owns the gesture. Measured
  with a sideways drag whose only difference was the flag: cancelable → 10 of 10 refused and
  200px of x; non-cancelable → 0 refused and the same 200px, with the browser still panning
  y underneath. It hands over for the rest of the *gesture*, not the event — a later
  cancelable move must not take the axis back — and drops the velocity, so nothing flings
  out of a drag we stopped steering. It read as a property of `No parent` because that is
  the only group tall enough (142 rows against 8) to still be moving when you re-grab.
- **No rubber band sideways — the half of the browser's gesture we *can* reach.**
  `touch-action` stops it *starting* a horizontal pan; it does not re-decide a scroll
  already under way, which is why chaining a swipe down straight into a swipe right moves
  both axes on iOS. Measured on the device, and only there: 1 of 9 touchmoves cancelable,
  we refused none and wrote no `scrollLeft`, and x still travelled 138 with y 318. That
  half is the browser's. What is ours is the *edge*: with a bounce, that gesture drags the
  whole list past its own left edge — headings and rows some 180px right of where they
  belong, the sticky boxes riding along with the compositor while `scrollLeft` sits at 0
  and cannot report it. `overscroll-behavior-x: none`, scoped exactly like the lock. `-x`
  only, because the vertical rubber band is the one a long list is read with; `none` rather
  than `contain`, because `contain` stops the chaining and keeps the local bounce, which is
  the part being removed. The property is not new here — the sheet has used it since
  `overscroll-behavior: none` was what removed *its* bounce. What is left after it is
  directional, reported from the device: a diagonal up-left takes no sideways travel, one to
  the right does. The browser can only take sideways where there *is* sideways to take, so a
  gesture aimed at an edge comes out clean. That residue stands. The only thing left is
  structural — split the axes across two elements — and `position: sticky` resolves against
  the nearest scroll container, so the group heading would lose its vertical pin again: the
  exact bug the fixed-height shell was built to fix, traded for ten pixels of drift.
- **The driven axis needs its own fling, and the phone needs no indicators.** Giving the
  sideways pan to JS also gave away its momentum, and 1:1-then-dead-stop reads as a broken
  scroller next to every other one on the device — so `armAxisLock` keeps a smoothed
  velocity (one stuttered frame at the end of a swipe must not decide the glide) and
  decays it per *millisecond*, so a slow frame buys no extra travel; a finger that paused
  before lifting flings nothing, and a gesture the system *takes* — `touchcancel`: a call,
  an edge swipe, a scroll the browser decided to own — flings nothing either. That last one
  is a distinction the sheet does not make and must not: routed through the same `up()` as a
  lifted finger, the same swipe glided just as far as a completed one (measured, 100 → 174
  against 100 → 100), while the sheet's cancel has no inertia to launch and only an
  interrupted drag to settle. A frame gap over 100ms cancels rather than clamps —
  put the page aside and `requestAnimationFrame` stands still, so clamping would let the
  inertia survive the pause and roll on when you came back (measured over a 350ms block:
  100 → 174 with the clamp, 100 → 103 without). The sheet's inertia already had that rule;
  this is the same one, a floor up. **The glide belongs to its gesture, and three things end
  it**: a touch anywhere (the finger that opens Filter never reaches `.work`, so the port's
  own handler cannot see it — and that document-level listener, running in capture before
  the port's, is also the only place that can still tell whether there was a glide to
  interrupt, which is what decides the click — and the receipt it leaves is only good for a
  click that is *about* to arrive: move the finger, or lose the gesture to the system, and no
  click follows, so an uncleared flag eats the next real one instead. The touch checks cannot
  see that, because their next tap is a touch and its own `touchstart` clears the flag on the
  way in; a mouse on a hybrid device or a click from assistive technology arrives with no
  `touchstart` at all, and measured, the puck stopped opening), a scroll lock (`overflow: hidden` holds the
  *user's* scrolling, not our `scrollLeft` writes — measured, the board slid from 229 to
  352 under an open sheet), and a board that is replaced under it. And a two-axis port draws two native indicators badly:
  reported from a real device, the vertical bar paints *under* the sticky headings, travels
  with the sideways scroll rather than standing at the port's edge, and a flick down
  flashes the horizontal one — an indicator for an axis the browser is not scrolling at
  all. Hidden under `(pointer: coarse)` only: on a desktop that bar is how you learn the
  list scrolls sideways, and it is not transient there. Both rules are also scoped out of
  `body.viewing-puck`: a hidden `#board` keeps its `as-list` class, so a puck opened *from*
  the list carried the list's lock and its hidden indicators onto a page that is not a
  list — while the same puck reached from the board had neither.
- **A pinned box pins where it already sits, not at the port's edge.** `left: 0` is the
  obvious offset and the wrong one: the box slides to the edge *first* and freezes there,
  so the first stretch of every sideways drag moves everything on screen — measured, 26px
  for the heading (36 and 50 for the glyph and title, while those were pinned). With
  nothing standing still, a drag down with any sideways drift read as the page sliding in
  all directions at once. The heading's offset is its resting one, `--list-pad` +
  `--head-pad`, which makes the travel zero.
- **The scroll lock moved with the scroll.** `body { position: fixed }` held the page's
  offset; the page has none now, so `lockScroll` hides the port's overflow and restores its
  offset. Anything else that reaches for `window.scrollTo` is reaching for the wrong box —
  the puck page and the editor's `reveal()` both scroll the port.

- **The fixed height is on `body`, not on `.app`.** The shell is not always the only thing
  on the page: the config-driven ribbon (`CFG.ribbon`, and demo mode) is inserted as
  `.app`'s *sibling*. With the height on `.app` the document came out ribbon-tall plus a
  full viewport — measured 458px of content in a 420px window — which is an outer page
  scroll back again, `.work`'s bottom below the fold, and a page that can still move while
  a sheet locks only `.work`. `body` is the column; the ribbon takes what it needs and
  `flex: 1` gives the shell the rest, with no height to keep in sync.

`100dvh` rather than `100vh` on the shell, which also retires the ghost scroll: on iOS
`100vh` is the *large* viewport, so every page was taller than its own window by the
toolbar's height — a scrollable board with one card on it.

**And the row's columns are a `@container` query, not a media query**, because the row is
as wide as the *board* and the board is not the window: the sidebar takes 240px whenever
it is open, so a 900px viewport hands the list a 660px box that a `min-width: 640px`
media query still calls wide. Measured there: the four fixed tracks kept 410px between
them and the title was squeezed to 154px. Stopping the page from growing did not fix that
shortage, it changed which way it showed. The tiers state what a row is worth, in the
order the columns leave: **agent, then repo, never the title** (`.list-agent, .list-repo`
hidden by default, restored at container widths 560 and 720). They must stay *after*
`.list-cell { display: flex }` in the file — equal specificity, so source order is the
whole mechanism, and putting them beside `.list-row` cost a round of two-line rows with
the date wrapped under the title.

## UI: the footer was horizontal furniture in a vertical-scarce place

The board had a footer: `117 pucks · generated … UTC`, `sync now`, and three links to the
generated artifacts. It is now `.side-foot`, the last band in the sidebar, and the content
did not change — only where it stands.

- **The measurement is the argument.** On a 390×844 phone the row was **114px in three
  wrapped lines**, with an orphaned `·` on the last. A sidebar is a vertical column where
  that space is cheap, and on a phone it sits behind the menu button, where it costs
  nothing at all.
- **And the glance it was defending did not exist.** The case for a footer is that you
  happen to see the harvest time. Measured on the board as it stood: the footer sat at
  **y=1986** in an 844px window in kanban, and after 117 rows in the list. What the move
  trades away is the belief in a glance, not a glance — which is what makes it cheap.
- **Sticky against the bottom, which is `.side-brand`'s rule mirrored.** That band is
  `position: sticky; top: 0` because it sits *inside* the sidebar's own scroller, so
  "first" held only at offset 0. "Last" has the identical problem, so the foot is
  `bottom: 0` and `margin-top: auto` keeps it down while the sections are short. Two
  pinned bands, one at each end, and a check asserts both at once.
- **The sidebar's bottom padding had to go, and no sabotage could find that.** `.sidebar`
  carried `padding-bottom: 16px` so the last repo row was not flush; with a band down there
  it laid a 16px stripe *below* the thing claiming to be the bottom, and a `bottom: 0`
  sticky box that stops 16px short reads as stuck rather than pinned. The first check asked
  only that the band does not move during a scroll, which that defect passes. It asks the
  offset is **0** now — a pin has two properties and measuring one of them is how the other
  regresses quietly.
- **A date is one token however many hyphens it has.** A browser takes a hyphen as a break
  opportunity, so in a 240px column `2026-08-16` broke after the month and left
  `16 18:29 UTC` beginning the next line. `footmeta` writes two nodes rather than one string,
  and the stamp is `nowrap`.
- **Three premise rows went with the box rather than being patched**: the footer lived
  *inside* the port so it would travel with the cards; it was pinned sideways
  (`position: sticky; left: 0`) because the port scrolls horizontally and the row is only
  port-wide (measured `left: -800` before the pin); and a puck page removed it entirely.
  None of those questions survive a box that does not exist. The list's own footer had the
  same sideways fault — `left: -488`, true since the day the list was written, and left
  open as needing its own answer — and it is settled by the same removal: one repair for a
  defect that had two homes.
- **The puck page is where the move pays a second time.** The old footer stood in
  `body.viewing-puck`'s hide list, so opening a puck took the harvest time *and* `sync now`
  off the screen — `sync.test.mjs` documented that as the gap `.syncbar` had to cover. The
  sidebar is a different column and stays.
- **What was deliberately not done:** the content was moved, not redesigned. Whether the
  freshness should stop being a number and become a *signal* — silent while the data is
  fresh, speaking when it is not, which is the board's own idiom for "the declared state
  disagrees with reality" — is written down as an open question in
  `foten-flyttar-in-i-sidomenyn`, to be answered once the band has stood there a while.

## UI: which box scrolls

`scrollPort()` answers it, and that it exists is the whole of this change. The question was
asked in four places — the wheel forwarder, the scroll lock, the puck page's saved place and
the tab stop — and each of them answered `.work`, because until now that was true. Four
copies of one fact is how they come to disagree; the cure is the one the board already uses
for `liftArchive()` and `sortChain()`.

> **`.port` is the kanban scrollport. In the list it scrolls nothing. A puck page is
> neither — there `.work` holds the content.**

- **What was broken, and it was in the default layout.** `.col-head` has been
  `position: sticky` all along, with a comment beside it explaining that it pins against the
  board "since `overflow-x: auto` forces `overflow-y: auto` too". The board had no *height*
  to scroll within — `.work` did the scrolling and the board stood at its content height — so
  the heading pinned against nothing: measured at 390px, 133px above the port's top edge and
  climbing. The sideways scrollbar had the same cause from the other end, sitting at the
  bottom of 4700px of cards instead of at the bottom of the window. A rule that explains a
  behaviour the layout stopped delivering is worse than no rule: it reads as true.
- **The port is a box of its own, and the footer was why — then the footer left.** The
  obvious move is to make `#board` the scroller, and it was, for one commit. The board lays
  its children out `grid-auto-flow: column`, so a footer *inside* it is one more column; a
  footer *outside* it never scrolls away. Reported from the phone: 114px of permanent
  furniture on an 844px screen. `.port` wrapped both and scrolled both. The footer has since
  moved to the sidebar (see *the footer was horizontal furniture*), so the port holds only
  the board — **and the box stays**, for the reason below it rather than the one above: the
  board must not be the scroll container, or a sticky column head resolves against it.
- **So the board stops being a scroll container**, or a sticky column head resolves against
  *it* — a box with no height of its own to travel in — instead of the port. That is the
  list's arrangement exactly: `.board.as-list` has turned its own `overflow-x` off since the
  day the list was written. `min-width: 0` comes with it, because a grid item's automatic
  minimum is its min-content and it was only 0 here because `overflow-x: auto` made the box
  a scroll container (the 652px document on a 390px phone is what that costs).
- **Two CSS lines on top of that, and they are not the work.** `grid-auto-rows: auto` on
  `.work` plus `align-self: stretch; min-height: 0` on `.port` makes the row the port's
  height and the port fill it. The `max-content` those replace was right while `.work` was
  the only port (a content-tall board in a row sized to the leftover space painted over the
  footer); stretched, there is no leftover to get wrong. Both are scoped
  `body:not(.viewing-puck)`, the same guard three rules above them already carry, because a
  hidden `#board` keeps its layout class — without it a puck page sizes its only row to the
  port and clips its own content.
- **The list's rules had to follow the board down a level.** `touch-action: pan-y`, the
  sideways `overscroll-behavior` and the hidden indicators are all scoped
  `.work:has(> .board.as-list)` — a *direct* child selector, deliberately precise, and the
  board stopped being a direct child. Five checks fell at once: the axis lock, the rubber
  band and the fling, none of which the port change is otherwise about. They read
  `> .port > .board.as-list` now.
- **A sticky box pins against the scrollport's *content* box, so the port's own top padding
  is a band that belongs to nobody.** `#board` carried `padding: 18px …`, and the cards
  scrolled up through those 18 pixels with a strip of the one behind standing above the
  pinned heading — measured, `elementFromPoint` in that band answering `card` with the head
  sitting 18px below the port's edge. It is the list's leak (two frozen cells with a 14px
  grid gap between them) one layout over, and the same repair: the gutter moves to the box
  that travels, `.column`, where it scrolls away with the column's own first screen.
- **The tab stop is the fourth reader, and the easiest to forget.** "The port is a tab stop,
  because the page stopped being one" was written about `.work` and stamped into the markup;
  a port that scrolls while `.work` holds the `tabindex` gives Page Down nothing to move
  again. `markPort()` moves `tabindex`, `role="region"` and the label, called from
  `renderBoard` (the layout switches without a puck ever opening) and from both sides of the
  puck page. Both ports are plain `div`s and take the role; `#board` must never have it —
  it is a `<main>`, and `region` would replace a landmark with a weaker one.
- **`armAxisLock` still takes `.work`, and that is not an oversight.** The axis lock is the
  *list's* — `touch-action: pan-y` is scoped by `:has(> .port > .board.as-list)` — and in the list
  `.work` is the port. `armChromeWheel` also takes `.work`, for a different reason: it is the
  box the chrome sits *above*, not the box that moves. What it forwards to, it asks per
  event, because arming happens once and the layout changes many times after it.
- **Order matters at both ends of the puck page.** `openDetail` asks before adding
  `viewing-puck` (the answer is still the board's port) and `closeDetail` asks after removing
  it (so the place goes back into the box that holds it). `exitPuckView` zeroes *both* boxes:
  it runs after the class is off, so the port it is handed is the board's, while the offset
  the puck was read at is still standing in `.work`.
- **Settled since, and the settling is the point:** this section once ended with an open
  question — the list hides its native scroll indicators under `(pointer: coarse)` because a
  two-axis port draws them badly (the vertical bar painting under the sticky headings, a
  flick down flashing the horizontal one), and the kanban port had just become two-axis too.
  It is not any more. Every box on the board takes one axis (see *each column is its own
  scrollport*), so each draws one indicator on its own axis, which is the ordinary case. The
  question dissolved rather than being answered, and no device report was needed for a cause
  that is gone.

## UI: each column is its own scrollport

The board's vertical scroll lives in the columns, and the port scrolls only sideways. It is
Linear's shape, reported from there with a screenshot, and it dissolves three rules rather
than tuning them.

> **No box on the board scrolls two ways. The port takes sideways; a column takes
> downwards.**

- **What it fixes, and it was a regression this branch introduced.** Before the board had a
  port at all, the axes sat on two boxes — `.work` scrolled y, `#board` scrolled x — and the
  browser locked the axis by itself, because it picks *one* box to scroll. The port merged
  them and left nothing to pick between: measured with a 42° CDP drag, `left 299` **and**
  `top 337` from a gesture meant as a read downwards, against `board.left 299, work.top 0`
  on `main`. Per-column scroll puts the axes back on two boxes, one layer in.
- **The rule that holds it is the column, not the port.** `overflow-y: hidden` on `.port`
  looks like the fix and is not: sabotage puts `overflow: auto` back and the drift check
  stays green, because the gesture targets the innermost scroller. Take `overflow-y` off
  `.cards` and the drift returns at once (`portX: 514`). The port's line is a statement of
  intent, the same standing as the wheel forwarder's containment guard.
- **The column head is not pinned, and needs nothing to stand still.** It is `.cards`'
  *sibling*, so nothing scrolls under it. That retires `position: sticky`, the `top: 0`
  resolving against a port's content box, the `z-index` over the cards, and the opaque
  background bleeding 8px past the column to cover a card's `0 2px 8px` shadow — a real
  phone report ("a small edge/shadow behind the other titles") whose cause is now absent.
  The `HIDDEN` tray stops sliding out of view for the same reason (measured: head at −289
  while scrolled, 11 after).
- **`flex: 1; min-height: 0` on the board is the line everything rests on.** Without it the
  board stands at its tallest column's height (measured 1833px in a 731px port), no column
  has a definite height, `.cards` has nothing to overflow, and the rule below it does
  nothing at all — silently.
- **The lock had to follow the scroll, and it is a selector rather than a set of nodes.**
  `lockScroll` hid the port's overflow; with the vertical axis in the columns that stopped
  holding the thing that moves. `body.board-locked` plus a CSS rule covers whatever the
  board draws next — which matters because the sheet that locks (Display) is also the one
  that re-renders the board, so a remembered list of `.cards` would be detached exactly
  when it was needed. That is the failure `relockScroll` exists to paper over for the port,
  avoided rather than repeated. Two `:not(.x)` carry the rule's specificity past
  `body:not(.viewing-puck) … .board:not(.as-list) …`, and without them it computed
  `overflow-y: auto` and did nothing while the sheet's scrim made it look like it worked.
  **Sabotage cannot fell it** — the scrim swallows the wheel either way — so the check
  asserts the computed `overflow-y`, and this paragraph is the record that the scrim is
  what the reader actually feels.
- **The focus ring names all three ports, because "the scrollport" stopped being one box.**
  `.work:focus:not(:focus-visible)` was written when `.work` was the only one; in kanban it
  holds no `tabindex` at all, so a mouse click landed a ring on a box the rule did not name.
  `.work`, `.port` and `.cards` now, which is `scrollPort()`'s own list one file over. Its
  check measures **coverage, not the ring**, and sabotage is what decided that: Chromium's
  own stylesheet rings only on `:focus-visible`, so a mouse focus is ringless here by
  default and narrowing the rule back to `.work` felled no behavioural check at all. The
  rule is defence-in-depth for browsers that ring on a plain `:focus`; what is measurable,
  and what was actually wrong, is which boxes it names. The behavioural half is kept and
  labelled as such — otherwise the coverage would read as proof of a behaviour.
- **Each column's card list is a tab stop**, labelled by the column. The board had one stop
  while it had one scroller; with the vertical axis inside the columns, Page Down on the
  port moves nothing but sideways. Chrome puts overflowing boxes in the tab order by itself
  and Safari does not — the same asymmetry `markPort()` was written for.
- **And the port earns its own stop the same way.** It was unconditional, written when it
  was the board's only scroller: a kanban view that *fits* — Inbox, a board filtered to one
  column — has no travel at all, and measured at 1400×900 `#port` carried `tabindex="0"`
  with 0 on both axes and no column a stop either, so the keyboard stopped where nothing
  moves. Codex found it (#54). `markPort` now owns only the **name** (role and label) and
  `markStops` owns every `tabindex` — and the split is load-bearing rather than tidy:
  `markPort` runs from `renderBoard` *before* the board is filled, where every box measures
  0, and a stop is a question about size. The name stays either way, since landmarks are
  navigated by name rather than by Tab.
- **A stop goes stale when the box changes size without a render**, and this file used to
  say that gap was rare and acceptable. It is not: a window from 900 to 300 tall left two
  columns with 22 and 53 of range and no stop at all — a rotated tablet, a resized window,
  the sidebar opening. One `ResizeObserver` on `#board`, not one per column: the board is
  the box both the window and the sidebar move, and its children's heights follow it.
  `markStops` writes nothing but `tabindex`, so it cannot change layout and the observer
  cannot loop. **This was declined once**, in a PR thread, as more machinery than the gap
  was worth — a fair answer about *that* gap, and wrong about this one, because the
  intervening change made the port's stop conditional too and so doubled it. A refusal is
  true of the code it was given about.
- **The wheel over the chrome loses its vertical half, and that is the honest result.**
  "The chrome above the port is not a dead zone" was a rule about a scroll that existed.
  There is no board-level vertical scroll now, and the pointer over the topbar is above no
  column; choosing one — the leftmost, the widest — would be inventing a destination.
  Sideways is still forwarded. The rule is the list's now.
- **The scrollbar gets a lane, not the cards' right edge.** A scroller exactly as wide as its
  content leaves an overlay bar nowhere to go but on top of it — reported from a phone, with
  Linear beside it: the bar drawn across the right edge of every card in the column being
  read. Linear's scroller is simply wider than its cards. `.cards` borrows 8px of the 16px
  the board already keeps between columns, bleeding right by `--bar-lane` and insetting its
  content by the same number: measured, the column ends at 302, the card ends at 302 (in
  line with `.col-head`, which is a sibling and does not move), the scroller ends at 310,
  and the next column still starts at 318. The two declarations are one idea and each half
  fells its own check — drop the bleed and the cards shrink out of line with the head; drop
  the inset and the scroller no longer extends past them. The bar itself is an overlay the
  test browser does not draw, so the checks assert the lane and the device confirms the bar.
  **The bar in it is the sidebar's**, which has been this board's one self-effacing scrollbar
  since it was written: `scrollbar-width: thin`, a thumb in `--line`, no track, `--ink-3`
  under the pointer. Both themes come free because both tokens do. Deliberately *no*
  `::-webkit-scrollbar` rules, unlike the sidebar: a width there is what turns an overlay bar
  into a classic one, and a classic bar takes its width out of `clientWidth` — which would
  shrink the cards by 8px and walk them out of the very register the lane exists to keep
  (measured: `clientWidth` 288 and the card's right edge at the head's 302, both ways).
- **The card's shadow needs a lane of its own on the left, for the same reason and half the
  width.** A scrollport clips at its padding box, and with no left padding the card's left
  edge *was* the clip edge — measured, scroller and card both at 262 — so `0 2px 8px` fell
  softly into the lane on the right and was cut flat on the left. One card, two different
  edges. `--card-bleed: 4px` is the blur's own reach (half of 8), bled and re-inset exactly
  like the lane above it, so the card's box does not move. The gap arithmetic still works:
  16px between columns, 8 for the bar and 4 for the shadow, and the two never meet.
- **The drop line goes before `.col-add`, not last in the container.** `dropPointAt` reads
  `.card` and answers `null` for "after them all"; `showDropLine` appended, and the container
  stopped being only cards when the `+` moved inside the scroller — measured with three
  cards, the line at y=487 against a last card ending at 433, with the button's 443–474 in
  between. 54px below where the drop would actually write, which is the one thing a drop
  line exists to say. The same sentence has to be said in both places now.
- **The tray is a column, and the dashed border was the last thing pretending otherwise.**
  Removed at the user's request — and removing it was also the rest of the misalignment they
  had reported three times: the 1px border and 10px side padding put the tray's title 11px
  from its own left edge where a column's stands at 18, and its rows 11px in where the cards
  beside them start at 0. What is left is `align-self: start`; `.column`'s own `padding-top`
  and `border-radius` say the rest. The 18px is the swatch plus the head's gap, so the tray
  keeps the swatch's **slot** without its mark — four columns have no one colour — rather
  than restating those two numbers as a padding in the one place nothing would keep them in
  step.
- **The tray scrolls too, and it is the one box on the board that is not a grouping value.**
  Every offset snapshot asks `.cards[data-col]`, and `renderHiddenTray` set no key — so a
  redraw threw the reader back to the top of the one list whose entire point is the eyes
  further down it (measured: eleven archive-hidden repos in a 300px window give 469 against
  128, a real scroller). Codex found it (#54). `TRAY_KEY` is `NO_VALUE`'s trick one row over:
  a NUL-prefixed string no harvest can produce, so it cannot collide with a repo, a status,
  an agent or a tag. **It is still not a tab stop, and the reason is its rows rather than its
  key** — a column's cards are `div`s with nothing focusable inside, so the scroller is the
  only keyboard route to what is down there, while the tray's rows are `<button>`s that Tab
  already reaches and the browser scrolls into view. Chrome draws the same line by itself
  (measured in the tab order: a column's `.cards`, 0 focusable children, is in it; the
  tray's, 11, is not), so marking it would be a new stop rather than the Safari parity
  `markColumnStops` exists for. Two questions, two queries.
- **A column takes one axis, and CSS will not leave it alone.** `overflow-y: auto` beside an
  `overflow-x` of `visible` computes the *visible* one to `auto` — the same rule that forces
  `#board` not to be a scroll container, read from the other direction — so one unbreakable
  token in a card re-opened the second axis: measured with a URL in a title, 414px of
  horizontal scroll beside 1337 of vertical, in the very box this arrangement exists to keep
  to one axis. Two rules, and which does what is worth knowing: **`overflow-wrap: anywhere`
  on the card title is the fix** (it removes the overflow: 414 → 0), while `overflow-x: clip`
  on `.cards` is the **guarantee** for whatever overflows next. The guarantee has teeth —
  with overflow still present it hides the text rather than scrolling to it, which is worse
  for a reader than the bug — so the two belong together. `clip` buys nothing over `hidden`
  here and is kept for intent: when the other axis scrolls, `clip` is specified to compute to
  `hidden`, and measured it does, with `scrollLeft` writable under both. What either buys is
  the half that matters: neither can be *dragged*, so the gesture stays on one axis.
- **The reader's place in a column has to be carried across a redraw, and the carrying has
  its own trap.** `renderBoard` empties the board, which takes every `.cards` with it — so
  the promise one paragraph up ("nothing may measure the board while it is empty", written
  so `loadWritableRepos` resolving does not throw the reader to the top) stopped covering
  the axis that matters. The places are read out by column key before the clear and put back
  **in one pass over a finished board**: doing it per column inside the loop forces a layout
  of a half-built board, and the port — wider than two of four columns — clamps its own
  `scrollLeft` to 0 (measured: 90 → 0). That is the same rule in a new disguise. `colPlaces`
  is cleared in `exitPuckView` too, because the keys are the grouping's own values, so `now`
  is `now` in the next view and the old board's place would otherwise be inherited one box
  further in — the exact bug that function already exists to prevent. **And the stamp the
  restore is gated on says which *board* this is — view, filter and grouping — not just how
  it is grouped**: `NO_VALUE` is the empty bucket for four groupings, and `status` is the
  same grouping in All as in Ready, so either alone lets a destination open partway down
  (measured: Ready's `now` at 260px, read in All). A display toggle is the same board with
  more or less drawn, and returning to your place there is right.
  **Two more paths, and the third is the one that reads wrong until you see it.** A redraw in
  a *visible* board restores in one pass over a finished board — doing it per column inside
  the loop forces a layout of a half-built one and clamps the port's own `scrollLeft` to 0
  (90 → 0). A redraw *behind an open puck* cannot be restored at render time at all: a hidden
  scroller reports `scrollTop` as 0 and cannot be written to, so the capture reads nothing and
  the write goes nowhere. `openDetail` snapshots the columns into `boardAt.cols` while the
  board is still visible, and `closeDetail` puts them back.
- **The tab stop is the third face of that same rule, and it had no repair at all.** A hidden
  scroller cannot be *measured* either: behind an open puck every `.cards` answers
  `scrollHeight` 0 and `clientHeight` 0, so the pass at the end of `renderColumns` runs and
  decides no column is a stop — measured, a 15-card column `tabindex="0"` before, gone after
  a redraw behind the puck, and **still gone** once the puck closed and it was scrolling
  again. In Safari that column stops being keyboard-reachable, which is the one asymmetry the
  stop exists for. Codex found it (#54). The place had both its repairs by then; the stop had
  none, and the comment beside the pass claimed the opposite — *"the pass still runs, because
  it also decides the tab stops"* — which is true of the call and false of the answer.
  `markColumnStops()` is the one writer and `closeDetail` asks it again, unconditionally:
  a redraw takes the stops whether or not a place was snapshotted and whether or not the
  grouping still matches, so it cannot sit inside that gate. It **recomputes** rather than
  restoring — a column that stopped overflowing while the puck was open must not get a stop
  back.
- **The keyboard's place is the same question as the reader's, and it needed its own answer.**
  Restoring the *offset* is half of it: `renderBoard` replaces the node, so focus falls to the
  document and Page Down then moves nothing at all — measured, focus on `.cards[data-col=now]`
  with its place held at 120, and Page Down giving **120 → 120**. A regression from per-column
  scroll: while `.work` was the one port it was a stable target no redraw touched. Codex found
  it (#54). `colFocus` is captured before the clear and put back *after* the stops are set —
  the order is load-bearing, since a column must **be** a stop before it can be focused — and
  only for the same board, never behind an open puck, and **only if focus was inside the
  board**: a redraw while the reader is in the sidebar, a field or a surface must not pull
  focus onto a column. `preventScroll`, because focusing a box scrolls it into view and would
  undo the port's `scrollLeft` restored three lines above. Found by scanning rather than by an
  attribute selector — a key is a grouping's own value (a repo name with a slash, `NO_VALUE`'s
  NUL, `TRAY_KEY`), and none of those belong in one. Same idiom the board already uses twice:
  `segmented()` puts the pressed segment back after a rebuild, and `toggleGroup` finds its
  control again by `data-fold`.
- **`boardAt` remembers the box, not just the numbers.** `closeDetail` asked `scrollPort()`
  where the place should go back — but the layout can change *while the puck is open*: ⌘K
  still offers `Layout: list/board`, and `setDisplay` closes no puck. `scrollPort()` then
  answers with a different box on the way out than on the way in, and the kanban port's
  `scrollLeft` went straight into the list's `.work` — measured at 700px, the port read at
  200 and the list opened at **178**, its whole horizontal range. Codex found it (#54). The
  place is restored only when `scrollPort()` answers with the same node; a layout switched
  behind the puck drops it instead. Same shape and same cure as `lockedEl` in `lockScroll`,
  which this file already chose for the identical problem — *two functions that must agree
  about a moving answer is the shape this file cleans up.* Identity rather than the layout
  class, because the class is only a proxy for it, and `.work` and `#port` both outlive every
  redraw (`renderBoard` replaces the board's children, not its ancestors).
- **Two guards, and neither implies the other.** `el` answers *the same box*: the layout can
  change behind an open puck. The stamp answers *the same board*: a grouping change keeps the
  very same `.port`, so identity alone said yes to a board that no longer exists — measured,
  `all␀␀status` at 200 switched to `all␀␀repo` from ⌘K, and closing opened a three-column repo
  board 200px in with 202 of range. A layout switch keeps the stamp; a grouping switch keeps
  the box. **And the repair is not "don't restore" — it is to zero.** Hiding the board empties
  the port and clamps it, and *Chromium hands that offset back by itself when the content
  returns* — the behaviour `openDetail`'s comment notes, working against us. Measured with our
  restore deleted outright: the port still came back at 200. So the guards decide whether the
  place is *ours* to put back; when it is not, the browser's copy is what remains, and only a
  write of 0 removes it. Zeroing the box left *behind* by a layout switch was written and
  removed: nothing could fell it, because the browser's memory outlives a write made while the
  box had no range — and that memory is right, since it is the same board the reader scrolled.
- **A test may not wait on a proxy for the thing it measures.** The tab-stop check waited for
  a draggable card as a sign the redraw had happened, and failed 1 run in 5 with a column
  still carrying its old `tabindex`: a proxy answers when something *else* happens to become
  true. It marks the nodes first and waits for them to be replaced, and reads the hidden state
  and the stops in one `evaluate` so a visible board fells the line that names the cause
  rather than the one that measures the symptom. Same lesson the port's `overflow-y` taught:
  measure the mechanism, not what usually comes with it.
- **A closed puck's outcome is true of the commit that wrote it, not of the PR it sits in.**
  `bradans-egen-scrollruta` was corrected once for describing an intermediate design, and
  then went stale a second time — because *later steps in the same branch* changed what it
  describes (the footer left the port; the port lost an axis; the head stopped being
  pinned). Third occurrence of one mistake, so the rule is sharpened: **when a later step
  touches code a closed puck describes, re-read that puck's outcome before the PR moves on**
  — check the closed pucks in the branch's diff, not only the open ones. The repair is a
  `## Sedan dess` section rather than a rewrite: the narrative is the record, but no
  sentence may claim something about *today* that is no longer true.
- **Seven checks moved with the premises rather than being patched**, in one sitting: the
  head pins, the board overflows the port vertically, the port takes the wheel's `deltaY`,
  the saved place is the port's `scrollTop`, the lock restores it, a popover reads the
  board's bottom edge, and the spill to paint with is the port's. Every one of them was
  true of a two-axis port and is meaningless without one.

## UI: the grouping with no values

`group=none` is the list with no grouping at all: one bucket, no heading. It carries **no
`field`**, and that is the whole integration — `columnTerm`, `termAboutGroup` and
`groupConstrained` each open with `if (!g.field) return …`, and every optional member
(`cls`, `tint`, `headExtra`, `write`) was already guarded — so a fieldless grouping needed
no new branch in the query language, the tray or the chip row.

- **It is offered only in the list, and it leads that menu.** `Parent` names a thing to
  bucket by, so picking it from the board is a real request the layout switch honours —
  which is why the rule in *UI: the list is a tree* says a row that vanishes with the layout teaches
  nothing. `none` is the exception, because of what the row *names*: the absence of the
  board's own organising principle. A kanban with no grouping is not a board with a setting
  changed, it is a list, so the layout switch would be the whole effect of pressing it.
  `groupOffered` holds that, and both menus read it — the Display list and ⌘K walk the same
  filtered `Object.keys(GROUPS)`, so the palette needed no branch of its own. It sits
  **first** in that table for the same reason it is special: it is not a field among the
  fields.
- **Making `groupOffered` read `state.view` made the layout segment repaint the whole level.**
  It used to repaint only the wholesale toggles, which was right while the layout governed
  nothing else in that menu. The staleness is not where a reviewer looked for it: level 2
  calls `f.options()` on entry, so the *submenu* reads the layout you are standing in — but
  level 1's rows are drawn once and their value is `displayLabel(f)`. Measured: standing in
  the list under `group=none` and pressing Board left the row reading `Grouping · None` over
  a board drawing Now / Next / Later, which is the ordering menu's missing-`✕` failure one
  key over. Rebuilding costs the pressed segment its focus, so it is put back — found by
  `aria-pressed`, since `segmented()` sets no `data-value` and the first attempt reached for
  one that was not there.
- **`LIST_ONLY = { parent: 1, none: 1 }`** — the groupings that require the list, as a
  table rather than a second `=== "parent"` test. `parent` is a hierarchy and cannot be
  columns; `none` is the absence of columns, which is the same statement from the other
  end. `groupUsable` and `effectiveParams` both ask the table, so `group=none&layout=board`
  drops out of the link exactly as `group=parent` always has. A second hard-coded test is
  precisely how the first one came to be forgotten in `effectiveParams`.
- **The heading is drawn only when the archive has something to say, and then carries only
  the mark** (`headless`). A heading reading `All pucks` above the whole list is a label
  that repeats the page — but with no heading at all the archive falls silent, and that
  silence is the exact bug the mark was written for (see *one thing, one place*). So: no
  swatch (there is no column colour), no name, no fold control (there is no second group to
  fold this one away from). The same shape as the archive-only stub one branch down, minus
  the two parts that name a group.
- **`archivedMark(n, key, where)`** — the mark names the place the pucks are missing from.
  "in this column" pointed at something that is not drawn anywhere on the page here.
- **A grouping may propose an ordering, and this is the only one with an opinion.** `order:`
  is the puck's declared place *within its column*, so with the columns gone the default
  chain interleaves a `now` puck ranked 20 between two `done` ones ranked 10 and 30, by a
  number that never meant anything across that boundary. `GROUPS.none.sort` is
  `status,order` — the board's own reading order flattened — and `sortChain()` applies it
  **in the absence of a choice, never over one**, which is `autoDateField`'s rule one storey
  up. The proposal therefore rides in the link as `group=none` alone, since it follows from
  the grouping rather than from anything stored.
- **…and since the grouping-and-ordering review, every grouping but `status` proposes it.**
  `none` was alone on the reasoning that it is the one that takes the columns away, but an
  agent, repo, priority, target or parent column takes the *status* columns away just as much.
  Grouped by agent with the archive on, a `done` puck ranked 5 led the `design` queue above
  the work in progress. A parent's parts were also drawn in a different order in the tree
  than on the parent's own page, where `childItems` reads status first. So each of those
  groups carries `sort: STATUS_FIRST` — `status,order,updated`, keeping the newest-first
  default for the pucks nobody ranked, or the inbox (drawn as `repo`) turned alphabetical.
  Only `status` keeps `order,updated`, the one grouping where `order` sits inside the column
  it was written for. A proposal belongs to the grouping that is *drawn*, so both the URL
  reader and `effectiveParams` ask it after the view has settled the fallback. Nothing is lost by it:
  dragging to a rank needs `order` at the head of the chain *and* status columns, so it was
  never offered under these groupings, and an explicit chain still wins over the proposal.
- **The absence is `null`, not `DEFAULT_SORT`** — and getting that wrong is what a reviewer
  caught. `props` two keys up has drawn this distinction since it was written (`null` = no
  choice, an empty Set = the empty choice); `sort` spelled its absence as the default chain,
  which meant that under a grouping with a proposal the chain `order,updated` **could not be
  asked for at all**. Measured in the menu: building `[Manual]` and adding `Updated` handed
  back `[Status, Manual]` and dropped `sort` from the URL, and `?group=none&sort=order,updated`
  drew `status,order` — a control that silently undoes itself, and a link that does not say
  what it draws. A default that is also a legal choice cannot double as the absence of one.
- **What is written down is what the board would not have drawn by itself**, and that too is
  measured against the *grouping's* proposal rather than the constant. `effectiveParams`
  drops `sort` when it equals `proposedSort(o.group)` — the foreign object's grouping, not
  the one you happen to be standing in — and `viewParamObject` emits on the same test, so a
  saved view and the live board still agree about which strings are absent. Against the
  constant instead, three checks in `sort.test.mjs` fell: `?sort=default` and a
  flipped-and-unflipped direction both left the default chain sitting in the URL.
- **One function, not a branch per consumer, because the menu reads it too.** A menu showing
  a chain the board is not drawing is the failure the last key's missing `✕` exists to
  prevent, and a proposal the chooser could not see would be that same failure one storey
  up. `Reset ordering` asks the same question — is the drawn chain the proposal? — and resets
  to *no choice* rather than to a chain, since storing the proposal is exactly what would end
  it. Neither `!== DEFAULT_SORT` (a reset offered on an untouched board) nor `state.sort != null`
  (one offered for a chain deliberately re-picked to equal the proposal) says it.
- **`sortChosen()` is that question, and three surfaces ask it** — the URL writer, the
  Display dot and `Reset ordering`. The dot was the one asking something else, and it is the
  cost of the `null` above: `displayDirty` walks `DISPLAY_DEFAULTS` by identity, so the
  string `order,updated` read as changed against a `null` default *forever*. Measured on the
  default board — flip a direction and flip it back: URL `""`, `Reset ordering` gone, dot
  still lit. `props` is not in that table at all for the same reason; `sort` is skipped in
  the loop and asked properly after it.
- **A chain equal to the proposal is normalized to `null` the moment it is set**, and this
  is the one thing here that was argued the other way first and had to be reversed. The
  claim was that an explicit `order,updated` picked under `group=status` must survive a
  switch to `group=none` — automation never overriding a choice. It sounds right and it
  does not hold, because that state is not distinguishable from having chosen nothing:
  nothing on screen separates them, `sortChosen()` keeps it out of the link (the board's
  older rule that the default chain is never written down has three checks behind it), and a
  saved view normalizes it away. Kept anyway, it survived in memory and not through a
  reload — so the **same link and the same click gave two boards**:
  `?group=none&sort=status,order` then Grouping → Status gave `sort=status,order` live and
  `order,updated` after F5. That is precisely the failure `state`'s own comment at the top
  of `app.js` was written about — *"the same URL drew two different chromes depending on
  whether you clicked or reloaded"* — and it had already been ruled on there: stop keeping
  the state you cannot tell apart. A behaviour that only holds until a refresh is a race
  with the browser, not a behaviour.
- **`normalizeSort()` runs in two places, and the second one is easy to miss.**
  `applyParams` covers a link; `setDisplay` covers a *grouping* change, where the chain
  stands still and the proposal moves under it. Sabotaging the second changed nothing that
  any check could see, because `sortChosen()` keeps the link clean by itself at that step —
  the divergence appears one switch later, on the way back: without it, Status → None →
  Status gives `?sort=status,order` live against `?layout=list` reloaded. The check measures
  the round trip for that reason.
- **A fold under a headless grouping is a preference about nothing**, and the link could
  still carry one: `effectiveParams` passes `collapsed` through for any list layout, and this
  branch never reads `state.collapsed`. Measured,
  `?layout=list&group=none&collapsed=<NO_VALUE>` kept the key in the URL and lit the Display
  dot while all seven rows stood open — a fold nobody can see, undo, or have made.
  `headlessGroup()` is asked in two domains: `effectiveParams` drops the key from a foreign
  params object, and `applyParams` clears `state.collapsed` outright. The second is the gap
  this file already named — *"`setDisplay` already cleared the folds when the grouping
  changed; navigation had no equivalent"* — closed where it is worst, since a headless
  grouping has no control to undo the fold with.

## UI: the view chooses its properties

`props` is the ninth key in `VIEW_KEYS`, so a chosen set of properties rides in the URL,
in a shared link and in a saved view with no machinery of its own — which is what that
list was for. `PROPS` is the catalogue, and it drives the row, the card *and* the group
heading from one walk.

- **One list, or the two surfaces drift.** Every property was already its own guarded line
  (`if (item.priority)`, `if (item.agent)`, `if (item.progress)`), so the chooser is a
  question put to the renderers rather than a rewrite of them. Keeping the question in one
  place is the point: `VIEW_KEYS` itself was once three copies, and the copy nobody updated
  silently dropped a fold.
- **The row's tracks come from the same walk as its cells.** A property that is off takes
  its grid column with it; a track cannot outlive the cell that filled it, and a cell
  cannot appear without one. But *whether a cell exists* is a question about the view,
  never about the puck — emptiness is per-item, so skipping the date cell for a puck with
  no target would shift every cell after it one track left and break the register of the
  whole list.
- **The date track grows with what it holds.** Found by looking at a phone: with `Created`
  and `Updated` both ticked, a fixed 92px cell — sized for one bare date — is right-aligned,
  so it overflowed *leftwards* and printed both dates over the repo name (measured at 390px:
  the first date started at 320 with the repo cell ending at 450). Not `max-content`: each
  row is its own grid, so a content-sized track differs per row and the column stops being a
  column. A width per date instead.
- **Automation applies in the absence of a choice, never over one.** `autoDateField()` — show
  the date the ordering is about — is the default when `props` is missing. It is not an
  override: sorting by created while `Updated` is ticked shows the update date, because the
  tick is the answer to the question the rule was guessing at.
- **The chooser asks what is *drawn*, which is `propShown` and not `propOn`.** The dates are
  the whole difference: absent a choice they never reach `propOn` at all, so it answers "on"
  for all three while the row shows one. Seeding the first tick from it therefore copied
  `created`, `updated` and `target` into the set — unticking *Agent* on a default board turned
  one date into three, with the three boxes standing ticked over a row showing one. Every
  other property answers the same to both, which is exactly why this was invisible.
- **A card's dates get a box of their own as soon as there are two.** `.card-meta` is one
  non-wrapping flex row and every date is `nowrap`, so `props=created,updated,target` on a
  puck with a target ran the last one 68px past the card's right edge and into the next
  column (measured in a 280px column, the board's narrowest). The list had already answered
  this with a wider track; the card has no tracks, so the answer is a box that carries the
  auto margin and wraps inside itself. `min-width: 0` is what lets it be narrower than what
  it holds — a flex item's content width is how the row came to paint outside the card.
- **An empty track list is a value, not a missing one.** `setProperty(name, "")` *removes*
  the declaration, and a removed custom property is precisely what makes
  `var(--list-tracks, …)` reach for the four tracks the stylesheet ships — so `props=none`,
  the emptiest choice on the board, drew four phantom columns and reserved 392px for them.
  A space is an empty value; an empty value is not the guaranteed-invalid one, so it
  substitutes nothing and the fallback stays where it belongs.
- **`props` is canonicalized in `effectiveParams`, beside `canonicalQuery`.** The board
  renders from `parseProps`, which drops names it does not know, so a saved view carrying a
  typo — or a key from a newer board — drew `repo` and compared `repo,newField`, and read as
  *(edited)* the moment it opened. The same shape as the `etapps` rename, and the same cure:
  one normaliser, which both a saved view's parameters and the live board's pass through.
- **What the grouping already says, the row does not repeat** (`groupSays`) — the same rule
  one property over, and a *default* a tick beats. Under `group=repo` the repo cell goes and
  the status pill arrives; under `group=status` the reverse. `parent` used to do this as an
  override (`effectiveGroup() !== "parent"` inside its own guard), so the chip vanished
  whether you had ticked it or not — a control claiming a choice that never took effect.
  The dates are outside the rule *structurally*, not by judgment: they route through
  `dateFields()`/`autoDateField()` and never reach `propOn`. Which leaves the two
  automations disagreeing about `target`, and the older, narrower one wins — under the
  target grouping the row shows the target on purpose, because the column buckets by month
  ("Sep 2026") while the row says "in 5 days". The column is coarser than the row.
- **Sorting by status is the board's reading order, flattened.** `childItems()` has ordered
  a parent's parts by the status ladder, then manual rank, then title all along — "the order
  you'd work them" — and `sort=status,order` is that comparator one level up, so a list groups
  by anything and still reads each group the way the kanban board reads left to right. Manual
  rank rather than `updated` as the second key, because `order` is the puck's declared place
  *within* its column, which is what the board uses there. It is spelled as two keys since
  the ordering became a chain; it used to be the one word `status`, and writing it out is the
  whole migration. Inert under the status grouping,
  and offered there anyway (a menu row that vanishes under you teaches nothing) — where the
  two automations happen to agree, since `groupSays` hides the status property in exactly
  that case. `statusRank()` is the one writer: `DATA.statuses.indexOf` answers -1 for a
  status the payload does not name and -1 sorts *first*, ahead of `now` — this repo's own
  committed snapshot is five statuses to the live board's six, so a cancelled puck would
  have led the list.
- **`status` was the one property that was missing, not merely un-choosable.** Under every
  grouping but `status`, nothing on a card or a row said which state a puck was in: the
  glyph carries the repo colour and parent-ness, `SORTS` has no status mode, and the dimming
  for terminal pucks hangs on `.col-status-*`, a *column* class, so it only works where the
  column already answers. Measured under `group=repo` with the archive on: a `now` row and a
  `done` row identical in class, opacity and text — with 131 of 175 pucks done. The pill
  itself already existed (`.status-pill`, in the rail, the palette and the blockers list);
  it had simply never reached a card.
- **An empty choice is a choice**, serialized as `props=none`. An empty string cannot carry
  it: `viewsEqual` compares `(a[k] || "")`, so a missing key and an empty one are the same
  value to it, and a board with every property switched off would come back showing them all.
  A name the board does not know falls back to *no* choice rather than the empty one — a bare
  list is a worse answer to an unreadable link than the board's own default.
- **The heading shares the row's set, and `rollup` is why.** The badge beside a group's name
  and the badge on a row are the *same* property, so a heading with a set of its own would
  have named it twice and could then disagree with the rows beneath it. `count` is
  heading-only, and that is ordinary: `parent` says nothing under the parent grouping and
  `repo` says nothing under the repo grouping either. *Every* heading, the archive stub
  included — that branch returns early, so it was the one place where the tick governed
  nothing at all. The stub's number is the puck's own `progress`, over its children in the
  payload, which is why it stays true of a heading holding no rows.
- **What is not in `PROPS` is what a puck cannot be read without**: the title, the puck glyph
  and the heading's swatch (both carry the repo colour), the ⚠ badge, and the archive mark.
  The last two are the same rule from opposite ends — a drift signal you can hide is a
  problem you can hide, and the mark is the one click that gets the archived cards back.
- **The tags track was the only one that gave, and the only one with nothing to gain by
  giving.** It was `minmax(80px, 160px)`, and a `minmax` track reaches its ceiling only
  when the grid has free space — a row whose `min-width` is the sum of its own tracks never
  has any, so on every screen narrower than that sum the cell stood at its **floor** and the
  ceiling had never applied at all. Measured at 390px against the live board under
  `group=none`: **61 of 109 rows clipped**, the worst `#collab #permissions #supabase` at
  215px of content in an 80px cell, the last pill 135px past the edge, cut by
  `overflow: hidden` with nothing saying so. The squeeze bought nothing either: the row
  already scrolls sideways — that is what `min-width` is for — so a wider column costs
  scroll distance, not legibility, and every other track is a fixed pixel width. The
  distribution is the argument for the number: median 96, p90 142, p95 157, max 215; at 160
  the same data clips 5 rows instead of 61.
- **A width is a tuning, never a guarantee, so the cell says `+2`.** Five labels tomorrow
  clip again and *silently*, which was the actual complaint. `fitTagCells` is **one pass
  over a finished board, every read before every write**: per cell inside the render loop
  would force a layout of a half-built board (the trap `colPlaces` documents in
  *UI: each column is its own scrollport*), and interleaving a read and a write per row is that same layout 109 times. Two
  layouts for the whole list. The badge's width is **reserved** rather than measured, and
  that is not laziness — how wide `+N` renders depends on N, which depends on how many
  pills fit, which depends on the badge. **And the reservation is measured, not a constant** —
  the count is unbounded and the badge's width follows its digits: `+1` and `+9` sit at the
  30px floor, `+10` at 33, `+100` at 40, so a flat 30 kept a pill the real badge then pushed
  out (measured: `#backend #editing`, ending at 125, plus ten more labels put `+10` 2px past
  the 160px edge — this function's own failure one level up; Codex found it). The circle is
  cut by the *bound* rather than by a guess: N can never exceed the cell's own pill count, so
  the widest badge a cell could need is known before anything is hidden. One `.tag-probe` per
  distinct worst case, out of flow and `visibility: hidden` (a box that is not laid out
  cannot be measured), carrying the badge's own classes so what is measured is what the cell
  will get — and gone again before the writes. Measuring rather than deriving from a digit
  width is also what keeps the reservation true across the font swap above. Sabotaged back to
  the constant, the badge hangs 2px outside its cell; sabotaged by dropping the reservation
  entirely, 14px. It names what it holds back (`title` + `aria-label`), so
  the number is answerable — but it is a `<span>`, not a control: unlike the archive's eye
  there is nothing to toggle, the labels are on the puck page.
- **`font-display: swap` means the first render measures the wrong font.** `fitTagCells`
  answers a question about *text*, and text changes width without a render: measured with
  the woff2 held back, `document.fonts.check("11px Geist")` answers **false** while the
  board draws, and a `#supabase` pill stands at 69.8px against Geist's 71. Over 4 000 rows
  of 2–5 labels, **123 planned differently** across the swap — `#observability #supabase`
  fits in the fallback with no badge at all and overflows in Geist, so a cold load drew two
  pills and no number and then clipped the second one silently: this section's own bug,
  back through the door. `armFontRefit` re-fits on `document.fonts.ready`, which is why
  `fitTagCells` had to become **idempotent** — it resets (unhide, drop the badge) before it
  measures, or a second pass over its own output stacks a second badge and hides the
  survivor. 72 of the 123 cut in *both* states with a different count, and those are the
  only rows that fell the reset; with only the first row in the fixture, deleting it
  changed nothing.
- **A hidden board cannot be measured, and this is the fourth face of that rule** — the
  place in a column, the tab stop and the keyboard's focus each needed their own answer, and
  this one is the worst, because the pass does not merely fail to compute a plan: it
  *destroys* the one that is there. Behind an open puck `#board` is `display: none`, every
  rect reads 0, and `0 <= 0.5` says every cell fits — so the reset has already dropped the
  badges and unhidden the pills, and nothing puts them back. Measured with the fonts landing
  while a puck was open: closing it gave a row with no badge and **136px of clipped
  labels**, this function's own bug fully restored. Codex found it (#56). `fitTagCells`
  returns early on a board with no `offsetParent` — before the reset, or it wrecks the plan
  it cannot rebuild — and `closeDetail` re-fits unconditionally, beside `markStops`, for the
  identical reason. **Sabotage says which of the two carries it**: deleting the guard fells
  nothing, because every way out of a puck funnels through `closeDetail` (`exitPuckView`
  calls it too) and the damage is undone before a reader sees it; deleting the re-fit brings
  the whole 136px back. The guard stays at the standing `.port`'s `overflow-y: hidden` has —
  a statement of intent, written down as such.
- **The probe lied twice before it held, and both lies generalise.** It first answered
  *zero*: the font delay has to outlast the **render**, or the swap lands before the first
  measurement and the probe compares Geist with Geist — 8 000 rows against 1 500ms had
  `document.fonts.check` already `true` at reading one, a probe that never opened the
  window it existed for, and it nearly got a real finding written off. Then it answered the
  right *count* with the wrong *example*: it keyed on DOM order, and the list sorts, so cell
  `i` is not candidate `i`. Key on the row's `data-id`.
- **`FIELDS` was taken.** The query language's field table has owned that name since the
  filter was written, and the redeclaration blanked it: no term matched, twelve checks fell,
  and nothing threw. The properties are `PROPS` and the key is `props`, so "field" means one
  thing in the file.

## UI: an empty property draws a mark, and the mark is where you set it

A cell with no value drew nothing, and a column with holes in it does not read as a column.
An `empty` member beside `make` in `PROPS` is the whole drawing: what the cell holds when
`has` is false. Two things at once, and the **gate is the difference between them** — the
*mark* is readability and is for everyone, the *picker* is the write path and needs write
rights. Reported from Linear with a screenshot, where a tap on the placeholder opens
*Change priority…* in the row.

- **Without write rights it is text, not a disabled control**, and that is the one place the
  rail's answer could not be reused. `propPicker({ editable: false })` returns a
  `<button disabled>`, which is right in the rail — nothing there is listening above it —
  and wrong in a row, whose whole job is to open the puck: a disabled button swallows the
  click outright. Measured at 1200px with no token, clicking the first row's priority cell:
  with the disabled button `location.hash` stayed `""` and no puck opened; with a `<span>`
  it opened `#alpha/a-parent`, like every other pixel of the row.
- **`priority`, `agent`, `target` — the list is explicit, never "everything with a `has`".**
  Not `status`: its `has` always answers true, so it is never empty. Not `owner`: a
  frontmatter field with no `change*` behind it, and the rail already draws that conclusion
  by hiding the Assignee row entirely. Not `created`/`updated`/`repo`/`rollup`/`count`:
  derived at harvest. A mark you cannot fill is worse than a hole, because it claims to be
  a way in.
- **The mark is the ghost of the value, not one em dash for all of them.** The first
  version drew `\u2014` everywhere, and the board had chosen it already — `propPicker`'s
  placeholder and the rail's empty Target row both use it. Reported from a phone with the
  reference beside it, and the report is right: in the rail that dash sits beside a label
  saying *Priority*, and a row has no label, so three identical dashes said which cells
  were empty and nothing about which columns they were. Each field's own builder knows its
  empty form now — one writer per mark, never a second table: `priorityBadge(null)` is
  three bars with none lit (**free**, because the bars already sit at `opacity: .3` and
  `.on` is the only thing that raises them, so the empty form is what the component has
  always drawn and cannot drift from the filled one); `agentBadge(null)` is the glyph alone
  in `badge--dashed`, the stylesheet's own placeholder shape since `.adapted-badge` was
  written, because a handle is text and has no faint version of itself; `targetEl(null)` is
  the clock without a time. **The glyph had to be muted and that is the one new rule**: it
  is `--accent` wherever an agent *is* routed, which is the routing mark and meant to catch
  the eye, so measured on the dark theme the badge and its dashed border came out `--ink-3`
  and `--line` as intended while the robot inside stayed `#c17985` — the quietest cell in
  the row was the loudest thing in it.
- **The other half of that report is a different problem.** The reference names a column
  header too, and a header is not about empties: a *filled* priority cell is equally
  unnamed — three bars, an agent chip, an owner avatar say nothing about which column they
  are in. It is a question about the whole list, it costs a permanent line on a 390px
  phone, and it would have to pin sideways like the group heading and follow
  `--list-tracks`. Its own puck (`listan-behover-kolumnrubriker`), deliberately not smuggled
  in under this one.
- **The chip shows the mark, not the value's name.** `null` *is* a value for these fields,
  so the menu ticks `No priority` and is right to — the chip is a different question.
  Painted with the value's own label it wrapped to three lines: 58×47 inside a 44px cell,
  and the row went from 39px to 71. `blank` in `propPicker` is the whole difference: one
  value, two widths.
- **`.list-empty` was taken** — the `No matching parts` stub, carrying
  `display: flex; width: 100%; padding: 6px 6px 6px 12px`. Written as `.list-empty` first,
  the mark inherited all of it: the wrapper filled its 44px cell, stood 35px tall and the
  dash sat 12px right of where a value does. Same mistake as `FIELDS` one line up, same
  cure. It is `.prop-empty`, beside the `.prop-muted` and `.prop-pick` it is drawn out of.
- **A surface drawn inside something clickable had no rule at all.** An anchored popover
  mounts into its own `anchorWrap`, which until now always sat somewhere inert — the topbar,
  a column head, the rail. A picker in a list row put one inside the row's own click target
  and the menu's rows bubbled straight into it: measured, choosing `High` from a row's
  priority cell wrote the file **and** left the board on `#alpha/a-parent` with the puck
  page open. Stopped at `openSurface`'s root rather than in the picker, because the next
  surface anchored inside something clickable has the identical bug and no reason to
  remember this one. Bubble phase only: the outside-click detector listens on the document
  in *capture* and still decides for itself what counts as outside.
- **Row only, not the card** — and it is the one place the two surfaces part company. The
  list reserves the date track whatever the puck holds, so a mark there costs no layout; a
  card has no tracks at all, so every unset property would *add* something to the densest
  thing the board draws. `dateCells`' third argument is the whole of it. The card is its own
  question once the row has stood a while.
- **The row you wrote in does not stay put by itself.** The port keeps its place — the
  clear-and-refill never measures in between — but the row re-sorts, because a write bumps
  `updated` and `updated` is the second key of the default chain. Measured in a 40-row list
  at 1200×500 scrolled to 400: the port stayed at 400 and the row went from y=220 to
  **y=-241**, out of the window. Under `group=none` it holds still, but only because that
  grouping proposes `status,order`; that is a property of one grouping, not of the board.
  `rowPlace()` is the idiom this file already names three times — `toggleGroup` for a fold
  control, `segmented` for a pressed segment, `colFocus` for a focused column: read the
  distance from the port's top edge, let the render happen, find the node again by its
  durable key, put the distance back. With it, 400 → 0 and the row 220 → 159: a fresh
  `updated` sorts it to the head of the list and there is no offset left to hold. Following
  the row you touched is the answer; losing it off the top is not. Under an ordering the
  write does not disturb it is a no-op — `sort=title`, 400 → 400 and 220 → 220.
- **The mark is visible at rest; only the box waits for a pointer.** Linear reveals the whole
  placeholder on hover and the board cannot — `:hover` is a state you cannot leave on touch.
  `.pick-chip.editable:hover` is the rail's and was written unguarded, which was right while
  a chip only ever stood in a surface; in a row it paints a background and then stays under
  your finger. Neutralised and restored behind `(hover: hover)`. The sweep in
  `tree.test.mjs` gained a third board *with a token*, since those two controls are drawn
  only for someone who can write — and the sweep says what it saw, or a changed fixture
  narrows the rule away in silence.
- **The date mark's trigger had no rules outside `.prop`.** `datePicker`'s button is styled
  in the rail's scope, so in a row it got only the global button reset: measured with the
  rule deleted, 13px in a column of 11px dates, in a 12×20 box. It takes the chip's shape
  instead, and the two halves answer different things — the padding *is* the touch target
  (26×25) and the negative margin pays it back, so the dash still sits on the column's own
  line (text right edge 1369 against a real date's 1370).
- **What was deliberately not done:** a *filled* cell is still not pressable. The puck is
  about the mark for a missing value; making every filled cell a picker would change an
  existing interaction in passing — including where the row can still open the puck.

## UI: the ordering is a chain

`sort` is a list of keys — `sort=priority,target,updated` — walked in order until one
of them answers. **Manual rank is therefore a key among the others rather than a mode that
excludes them**, which is the whole complaint the puck opened with: `order:` felt clumsy not
because it is the wrong idea but because it was the default *and the only one*, so choosing
any real field threw the hand-placed positions away.

Nothing is scrapped. `order:` stays a valid convention in every source repo; it stops being
the thing you cannot combine with anything. And it fits the `sort` key the URL and saved
views already carry, because the query language spells alternatives with commas too.

- **A key answers about itself alone and returns 0 for a tie.** That is the one structural
  change: `byDate` used to close its own ties with `title`, and a key that settles ties
  privately can never be *first* in a chain — the keys behind it would never be reached.
  `title` closes every chain instead, whether or not it is in it, since two pucks equal on
  every chosen key still have to land somewhere stable.
- **`sort=default` is written out as `order,updated`.** It always *was* "order first, then
  updated"; saying so is what lets you move `order` down the chain or drop it.
- **`default` is the only word that expands, and round-tripping is why.** Three old modes
  were chains written as one word — `priority` was "priority then updated", `status` was
  "status then order" — but those two words are also *key names*. Expanding them means the
  chain `priority` can never be written down: the menu removes `updated`, serializes
  `priority`, and the next read puts it straight back. A control that silently undoes itself
  is worse than a tiebreak that moved, so those two are read as the keys they name and their
  old second key becomes `title`. `default` is the only one of the three that is not a key,
  so it is the only one that can expand without eating a spelling. The cost is real and
  visible in one place: `sort=status` used to mean the board's reading order flattened, and
  that is now spelled `sort=status,order` — which is the migration, not a loss.
- **The one real instance was in `localStorage`, and it is migrated rather than parsed.**
  `priority` and `status` were whole sort *values* in the released menu, so a returning
  browser can hold either in `roadmap-display` (or the legacy flat `roadmap-sort`) — written
  by the shipped UI on this very board. Two review rounds looked for a consumer in links and
  saved views and found none; the third found this one. `upgradeStoredSort` rewrites the two
  words to the chains they meant, **once**, stamped with `__v`. The compatibility belongs
  there and not in `parseSort`: a migration runs once and then the grammar is clean, whereas
  an expansion in the parser is forever and takes the one-key chain's spelling with it. The
  stamp is not bookkeeping — without it, deliberately narrowing the chain to just `priority`
  in the new menu would be rewritten back on the next load, which is the round-trip bug one
  storey up.
- **Placing that compatibility took three review rounds, and the placing is the lesson.**
  Codex read the re-pointing as a breaking change (PR #52, P1) and proposed keeping all three
  expansions plus an unambiguous spelling for the one-key chain — `priority,title`, since
  `title` closes every chain anyway. That was built, it worked, and it was reverted on the
  premise that the compatibility had no instance. **The premise was wrong.** Round two showed
  a doc did name the meaning (`vyn-valjer-sina-egenskaper`, corrected there); round three
  found the actual consumer, in the place nobody had looked — `roadmap-display` in the
  browser, written by the *released* menu, where `priority` and `status` were whole values.
  Neither a link nor a saved view, which is exactly why two rounds of searching the repo drew
  the wrong conclusion. So the compatibility exists, in `upgradeStoredSort` rather than in
  `parseSort`: a migration runs once and then the grammar is clean, while an expansion in the
  parser is forever and takes the one-key chain's spelling with it. **Before claiming nothing
  reads a value, searching the repo is not enough — ask what the running app writes.**
- **`autoDateField` takes the first date key in the chain**, not the first key. Which date a
  key is about is the field's own business (`SORT_FIELDS[…].date`), not a second table keyed
  by spelling — that table had a row per key *and direction*. Reading only
  `[0]` answers "updated" for the common `order,created-desc` — which is exactly the
  shuffled-looking column that rule exists to prevent.
- **An unknown key is dropped, and an empty chain is the default.** Same as `parseProps`, and
  `sort` is canonicalized in `effectiveParams` beside it, so a saved view carrying the old
  `default` compares against the board actually drawn instead of reading as *(edited)*.
- **But an unreadable value is not a choice**, and telling those apart needs two readers.
  `parseSort` must always hand back a chain — the comparator has to be given one — so on its
  own it turns `sort=futureField` into `order,updated`, which under a grouping with a
  proposal is a *different board* and gets written into the URL as though someone had asked
  for it. Measured: `?group=none&sort=futureField` drew manual rank across status
  boundaries, the exact ordering the proposal exists to prevent, while the same link with no
  `sort` drew the proposal. `parseSortKeys` is the half allowed to answer nothing, and the
  callers that decide whether a choice was *made* — `applyParams`, `effectiveParams` — ask
  that one. The rule was already written one key over, about `props`: a name the board does
  not know falls back to *no* choice rather than the empty one.
- **Direction is a property of the key, not part of its name.** The catalogue was nine
  entries: three date fields × two directions as separate keys (`Recently updated`, `Oldest
  updated`), and the direction baked into the label of the other four (`Priority (high→low)`,
  `Title A–Z`). So one question had two catalogue rows, and `Priority low→high`, `Title Z–A`,
  `Status done→now`, `Target latest→soonest` could not be asked at all. `SORT_FIELDS` is
  seven fields, each with a default direction and both labels; `sortCmp` puts a sign on the
  answer. **The labels are the values** (`high → low`, `newest → oldest`), not
  "ascending"/"descending" — that text was already in the old key names, and moving it from
  the name to a control is the whole change.
- **A key is `field`, or `field-asc`/`field-desc` when the direction is not the field's
  default.** The shortest spelling is the ordinary one, so `order`, `status`, `priority`,
  `target` and `title` are unchanged and `updated-desc`/`created-desc` shorten to
  `updated`/`created` — the same key by another name, since both parse to the same chain.
  `DEFAULT_SORT` is therefore spelled `order,updated`. And **one key per field**:
  `updated,updated-asc` is two answers to one question, and the second could never be reached.
- **`manualRank()` is a question about rank, not mode**: `order` *first* means the list is in
  the order you put it in, and dragging moves you within it. Further down the chain `order`
  still breaks ties, but the list is not manually ordered any more and a drop would land where
  the fields decide rather than where you let go. Cross-column dragging writes `status`, not
  rank, and is untouched. It also means `order` **forward**: reversed the list still reads by
  rank, but a drop would write a rank meaning the opposite of where the finger let go — and
  the canonical spelling makes that free, since a reversed key is `order-desc` and simply is
  not the string being compared.
- **The menu is one list, which is why it needs no sentence.** It was two — the chain, then
  the whole catalogue beneath it — distinguished only by a small ordinal and icons at the far
  edge. Nine near-identical rows on a phone, so the surface carried a note explaining which
  were which. **A note that says what the structure should have said is a diagnosis, not
  copy.** The catalogue moved behind `＋ Add a key`, one list was left, and the note had
  nothing to do. The ordinals went with it: with one list the position *is* readable from the
  stack, and a number was a second way of saying it.
- **A row, not a card, because the row survives both presentations.** Notion (the reference
  for this) gives the phone a three-row card per key and the desktop a single row; that split
  is available to us only by breaking `openSurface`'s promise that the builder never learns
  which shell it got. The row — `[↑] Field  direction  ✕` — is the shape that reads in an
  anchored popover *and* a bottom sheet. For the same reason reordering stays `↑` in both:
  drag would work in the popover, which is not draggable, and one mechanism that is
  second-best on the desktop costs less than the first crack in that rule.
- **A renderer anything can jump back into owns its surface**, and this one shipped broken
  twice for want of that rule. `renderSortChain` did not clear `pop`; it trusted
  `renderDisplayValues` to have done so. The first failure was `apply()` calling it directly —
  three clicks, seven rows — patched by routing `apply()` through the clearing caller, which
  held only while the function had *one* caller. Level 3 gave it three more (the picker's back
  row and its two ways of choosing a field), and the bug returned in the shape reported from a
  phone: `‹ Add a key` drew the chain *below* the picker, again per press, and `Add a key`
  then matched two elements so the control stopped answering at all. It clears and draws its
  own way back now, and `renderDisplayValues` delegates to it *before* clearing anything. A
  convention that has to be remembered at every call site is not a convention.
- **The field is swappable in place**, which is what makes `↑` a rarity rather than the main
  path. Before it, changing the *first* key meant removing it — leaving a chain one shorter —
  and adding it back, where it landed last. A swapped-in field takes its own default
  direction: `newest → oldest` is not a thing `priority` can be. Re-picking the field already
  there is a no-op on purpose, or a tap that looked like nothing would reset a direction you
  had flipped.
- **Direction is a toggle, not a picker.** Two options, so a chevron would promise a list with
  two rows in it and cost a second tap for the same answer.
- **`Manual` has no direction at all, and that is not about symmetry.** Reversing it would
  silently switch *dragging* off, since `manualRank()` asks for the exact key `order` at the
  head of the chain — a control whose only visible effect is to disable a different control.
  So `order` carries no direction labels, `reversible()` reads that as "cannot be turned", and
  the suffix is **ignored** rather than merely unused: `order-desc` parses back to `order`, so
  a hand-written link cannot ask for a board the menu has no control for. The ragged row it
  leaves is the honest shape — there is no question to answer there, and a disabled control or
  a dead label would both claim otherwise.
- **`arrow-up`, because a chevron is a direction and an arrow is a move.** The icon set had all
  four chevrons and no arrow at all, so "move this key up" was drawn with the glyph that
  everywhere else means "there is more above" — a fold, a caret, a menu. Same 15 grid, same
  1px stroke: the chevron's own head on a shaft that runs the full height.
- **`Reset ordering` is narrow on purpose.** Display's own "Reset to default" restores all
  seven display keys, so there was no way to drop an ordering without also dropping the
  grouping, the layout and the properties you had just set. It is drawn only when the chain
  is not the one the board would draw with no choice at all — which under a grouping that
  proposes its own ordering is not `DEFAULT_SORT`; see *the grouping with no values*.
- **The chain the board draws is `sortChain()`, and every consumer asks it** — the
  comparator, `autoDateField`, `manualRank` and the menu alike. A grouping may propose an
  ordering, and the proposal yields to any choice.
- **`state.sort` is `null` when nothing has been chosen**, the same distinction `props`
  draws. `DEFAULT_SORT` is a chain like any other and therefore a value someone can pick;
  using it as the absence made it unpickable wherever a grouping proposes something else.
  See *the grouping with no values* for the measurement.
- **Choosing a key appends it.** Adding a tiebreak is one tap — the thing that was impossible
  before — and narrowing to a single key costs a `✕` per key you drop. The last key keeps no
  `✕` at all, since `parseSort` answers with the default for an empty value and a menu must
  never show a chain the board is not drawing. The first row keeps no `↑`, and gets a spacer
  with **its own class**: sharing `.dp-sort-act` put a `<span>` into every set that asks a row
  what controls it has.

## UI: the display belongs to the view it was set in

The grouping, the ordering, the properties, the folds and the two whole-board toggles used
to belong to the *board*. Setting `All pucks` to group by repo regrouped Ready and Inbox
with it — and in Inbox the URL could not even say so, because `effectiveParams` drops a
`group` the view has already fixed (one status column, so `status` and `repo` draw the same
board). A setting invisible in the link and visible on the screen is the hardest kind to
find.

The rule was already written one storey down, in `goToView`, about the filter: *"Navigation
is a fresh start […] leaving one has to leave all of it, or the rows in the sidebar stop
meaning what they say."* The display was the half still riding along. And the strongest clue
was in the file too: a saved view carries all of `VIEW_KEYS` and `applySavedView` restores
every one of them, so half the views on the board could already do this. The question was
never whether display can be per view but why only the saved ones had it.

> **Three levels, and the order is the contract: the URL wins, then the view's memory, then
> the board's defaults.**

- **A link that names any display key owns the whole display** (decided 2026-12-22, after the
  view's-shape review). Per key, the reader's memory filled what the link left out, and the
  writer only spells non-defaults, so no link could say "archive off": `?group=repo` from a
  colleague opened with the reader's own archive and sort, which is different cards under a
  link that was meant as an answer. Now what a display link leaves out is the default. A link
  naming no display key (`?view=ready`, `?q=tag:ui`, a bookmark) is a place and gets the
  memory — the one gap left on purpose: a pure filter link shows the reader's archive state.
  The sender loses nothing, since the address bar already carries every non-default setting.
  Ownership is judged by what the link *changes*, with the dot's keys: `?sort=bogus` or
  `?group=status` change nothing and get the memory (or the reload of their rewritten address
  would draw a different board), and `?layout=list` is how to read a board, not which. A knob
  turned on a display link adopts the link's whole display as the view's memory — the
  reader's own archive under it is replaced, not merged, because what is stored is what is on
  screen. And the pressed sidebar row counts with the board in front of you (`viewCounts`); every
  other row, repos and agents included, counts where a click would take you — the memory.

- **What it settles.** "Display preferences persist (they're settings, not a transient
  filter)" stands — *narrowed*, not dropped. A setting still persists; what it persists to
  is the view. Nothing here is transient and nothing is nulled on navigation.
- **Seven keys: `VIEW_KEYS` minus the two that are not display.** `view` is the view's own
  identity — it is what the memory is keyed *by* — and `q` is the filter, which navigation
  clears rather than remembers. `layout` is in, though it is the one that reads as a
  preference about the *device*: leaving it out would have made the built-in views differ
  from the saved ones in exactly one key, and `setDisplay` moves the layout by itself when
  you pick the hierarchy anyway.
- **That concession has since been narrowed, and the dot is where it showed.** The layout is
  *remembered* per view and rides in the link and in a saved view — but it is not an
  arrangement of this board, it is a choice about how you read it, and the menu says so with
  its shape: a segmented control at the top, above and apart from the field rows. Reported
  from the board, board → list lit the Display dot. So `displayDirty` skips `view` and
  **"Reset to default" leaves it alone** — one decision, not two, because the invariant
  written beside the folds binds them: reset what the dot ignores and the press changes
  something the dot had just called default. `clearDisplay` still resets it, since applying
  a *saved view* runs through that same function and a view with no `layout` means the
  default one; the Reset handler restores it afterwards rather than exempting it there.
  What moved with the rule is one existing check: a reset view now reloads to
  `?layout=list`, not `""`, and it still proves the thing it was written for — a re-run
  migration would put `group=repo` back.
- **The dot now asks the URL's question outright.** `displayDirty` is "does `viewParamObject`
  write a display key (`group`, `sort`, `done`, `empty`, `collapsed`, `props`)?" Walking
  `DISPLAY_DEFAULTS` kept answering differently from the writer on boards where the writer
  drops a key the view cannot act on: `?view=ready&done=1`, `?view=inbox&group=repo`,
  `?layout=list&empty=0` and a `collapsed` naming no group all had an empty URL and a lit dot
  (the shell review, `tests/shell.test.mjs`). Folds are read against the grouping they arrive
  with: under `status` and `priority`, whose buckets are a closed set (`CLOSED_GROUPS`), a key
  outside it is dropped; under the open groupings it is a bucket empty for now and is kept,
  or a saved view folding it read as "(edited)" on opening. A grouping changed without a
  word about folds starts with none.
- **A view you have never set up opens at the defaults, not at the last view's.**
  Inheritance would be softer and still contagious, and worst on a first visit — the one
  time nothing on screen can correct you.
- **The store is shared by every tab, so a write reads it first.** Cached at load and written
  back whole, it let one tab erase what another had just stored for a different view.
  `rememberDisplay` re-reads before it writes, and a `storage` event drops the cache. Only the
  view being written is touched (`tests/memory.test.mjs`).
- **Leaving a saved view for the plain board lands in the built-in view's memory**, laid over
  the defaults the moment `fromView` is cleared. Otherwise the saved view's board stayed on
  screen and the next knob stored it as the built-in view's whole memory.
- **A link lands in a saved view only if it names every parameter of that view itself.**
  Matching the board after the memory was laid over it let your own Ready memory complete a
  saved view, so `?view=ready` landed you in it.
- **One store, `roadmap-display`, an object keyed by view.** One key per view *and* setting
  is a lot of keys; this is one thing to read and one to migrate. The old flat keys
  (`roadmap-group`, `roadmap-sort`, …) are read once into `all` — that is the view they
  were made in, since it is the board you land on — and removed as they are read. An empty
  object is written rather than nothing, so a present-but-empty store stops the migration
  running twice and handing back a memory you have since reset.
- **`rememberDisplay` stores what the board *is*, never the key that just moved.** The
  settings decide each other — picking the hierarchy picks the list layout, changing the
  grouping drops the folds — so a per-key write would store a board that never existed.
  `viewParamObject` has already dropped whatever this view cannot act on, so the memory
  only holds what the view can draw, and a view at the defaults holds no entry at all.
- **Which is also where the link rule gets its edge.** Loading `?group=agent` writes
  nothing — that is what keeps someone else's view from quietly becoming yours. Turning one
  knob on that board stores the grouping too, because the tuple is what is stored. **A link
  you only look at writes nothing; a knob you turn adopts the board you turned it on.**
- **Silent inside a saved view.** A saved view is its own record, in `board.config.json`,
  and the way to persist a change to it is `Update "<name>"`. A local memory laid over it
  would win on the way back in and the view would read as *(edited)* the moment it opened —
  the same shape as the `etapps` rename bug. Nor may it fall through to the built-in view
  underneath: tweaking a saved view whose scope is Ready is not a statement about Ready.
- **A place is not a view.** `goToPlace` sets `focus = "all"`, so a repo or an agent is the
  `all` view with a filter and restores `all`'s memory. A memory per repo is more than
  anyone asked for — and `state.focus` is the memory's key, so *anything* that moves it has
  to move the display with it. That is the half that is easy to miss, and `restoreDisplay`
  is why both navigations go through one function.
- **`collapsed` was the worst case, and it is why a navigation needed this at all.** The
  keys are the grouping's own values, so a fold made under one grouping carried into a view
  grouping by something else — where it matched nothing, or worse, matched that grouping's
  `NO_VALUE` bucket. `setDisplay` already cleared the folds when the *grouping* changed, for
  exactly that reason; navigation had no equivalent.
- **"Reset to default" forgets the view** rather than storing a copy of the defaults, since
  `rememberDisplay` deletes an entry with nothing non-default left in it.
- **The sidebar's counts had to follow, and that is the part a reviewer caught.** Both
  `viewCounts` and `placeCounts` state in their own comments that a row's number is what
  clicking it shows. That held for free while `showDone` was one value for the whole board:
  the current value *was* every destination's value. Per view it is not, so both now ask
  `willShowDone(focus)` — the destination's remembered `done` — instead of `state.showDone`.
  Measured on the fixture, standing in Ready with the archive remembered on in All pucks:
  the row advertised **7** where its own click gives **11**, and the repo chips `[5,2,0]`
  against `[7,3,1]`. `viewsShown` gates rows on these counts, so a view could also vanish
  while its own memory would have filled it. A place asks `all`'s memory, because that is
  where `goToPlace` lands it. It is the failure `goToPlace` already names one screen down —
  a number that is a promise the click immediately breaks.

## UI: one thing, one place

Cards leave the board three ways — the `Filter` panel, a column's `⋯`, and Display's
**Show done & cancelled** — and the board used to explain each differently: sometimes a
chip, sometimes the `HIDDEN` tray, sometimes both, and for the archive toggle *nothing at
all*. One rule settles it:

> **A whole column missing → the `HIDDEN` tray. Cards missing inside the columns → the
> chip row.**

- The tray answers for **both causes**. The archive toggle is not a query term — it lives
  in `viewTerms()` as `-is:done`, invisible to the chip row — so `hiddenColumns()` asks
  the board twice (`wouldShow(g, false)` and `wouldShow(g, true)`) to tell a column the
  query hid from one the toggle hid. Each row's eye then does the matching repair, and a
  column hidden by *both* comes back in one click.
- The counts follow the same split: a query-hidden column is counted with the archive as
  it stands, an archive-hidden one with it lifted. Otherwise hiding a repo while the
  archive is off would advertise its landed pucks as waiting.
- A chip stands down only for the **exact duplicate** — a term that is nothing but "hide
  these columns", in the polarity that hides (`columnTerm`'s `hideNeg`), whose columns
  are in the tray. Since `is:` terms gained alternatives, "nothing but" is a *length*
  test as well: `is:stale,member` hides the No parent column and also filters by
  staleness, and suppressing its chip left that half invisible on the board and
  unreachable from the one row that exists to remove it. A positive term (`Status: Now, Next, Later`) is the scope you chose,
  not a column you hid; it keeps its chip, and the tray saying what fell outside it is a
  different sentence.
- **The list layout has no tray**, so there everything is a chip. `trayColumns` is null
  whenever no tray was drawn, which is the whole mechanism.

The archive needed a third answer, because it fits neither half of the rule. It takes
whole columns under status grouping — the tray's case — but under any other grouping it
takes *cards from inside* the columns, and the chip row cannot speak for it either: the
switch lives in `viewTerms()` as `-is:done`, outside `state.query`. So `?group=repo` with
it off showed PIA's 6 open pucks and dropped 39 landed ones in silence.

> **The archive says what it is holding back, in the head of the column that is short of
> it** — `Alpha 5 · 2 archived 👁` — and pressing that is the same repair as the tray's
> eye. Not a fourth explanation: the same door, in a nearer wall.

- **No guard for status grouping, and none is needed.** An archived card is *by
  definition* in Done or Cancelled, and the toggle has already taken those columns off
  the board — so a column that still stands can never be holding one back, and no mark is
  drawn. A guard was written first and removed after sabotage could not break anything.
- **Under the parent grouping the heading *is* a puck, so the same rule has to be said out
  loud.** "Archived" is not a state of its own — `TERMINAL` is `done` or `cancelled`, which
  is exactly what the toggle's label spells out — so a heading whose puck is done was an
  archived puck drawn on a board that hides archived pucks. Measured on the live board:
  four of six headings, none of them counted in the view's own 32. A group leaves with the
  archive when it is archive *all the way up*: its own puck terminal **and** no live part
  left. A live parent whose parts the archive holds keeps its stub and its mark — that is
  what the mark is for — and a terminal parent with one open part keeps its heading too,
  since there is no way to draw the part without it. **The count keeps the puck the stub
  gave up**, deliberately: with no heading anywhere it is one of the ones `No parent` is
  short of, and it is the only thing that can draw a mark at all when a whole tree is
  archived and nothing else is — uncounted, that board would have no eye, which is the
  blank-board case `liftRoots`' `only` exists to prevent. It comes back as a heading rather
  than as a row (measured: `5 archived` gives four rows and one tree), so the number counts
  pucks held back, which is what the mark says it counts.
- **The list layout was worse, and this is where it was found.** It has no tray at all, so
  `?layout=list` with the archive off simply had no Done section — in the *default*
  grouping — with nothing anywhere saying so. It therefore makes no exemption: the mark
  goes on every head, and a group the archive emptied entirely comes back as a plain
  heading in its own place, carrying only the mark. That heading is a `<span>`, not a
  control: there is nothing under it to expand until the toggle lifts.
- **A grouping with no heading needs one drawn for it.** Under `group=none` there is no
  head to speak from, and the rule would simply stop applying — the silence it was written
  to end. The head is drawn when there is something to say and carries only the mark; see
  *the grouping with no values*.
- **The toggle is where "archived" is defined, because it is the only place that can be.**
  There is no `archived` status — `TERMINAL` is `done` or `cancelled` — so every mark on the
  board names a category the data does not have, and a reader who has never opened the
  Display menu has nothing to check it against. One definition, in the control that acts on
  it, lets each mark stay the short `137 archived 👁` and still be answerable — and it sits
  on a **line of its own** beneath the name: `Show archived`, then *"Done and cancelled
  pucks."* Spelling the statuses out inline read as a parenthesis explaining a word the
  interface had just chosen; putting them in a `title` reached nobody who needed them, which
  a reviewer caught and is the sharper objection — hover is not a thing on a phone, and the
  bottom sheet *is* the phone, so the definition would have been missing exactly where the
  marks are hardest to look up from. Length decided none of this: putting the statuses on
  the marks themselves fits too, 148px against 92px with 41px spare in the tightest column
  head at 390px. What is left is that a name and its definition are two things, and the row
  holds both without the first swallowing the second.
- **Named by the name, described by the hint — wired explicitly.** A `<label>` that wraps
  its control hands over *all* of its text, so left implicit the checkbox's accessible name
  becomes "Show archived Done and cancelled pucks." — the parenthesis back again, read aloud
  every time. `aria-labelledby` narrows the name to the name and `aria-describedby` makes
  the second line a description rather than more of the first.
- **`liftArchive()` is the one writer**, shared with the tray's eye. Two callers writing
  `roadmap-done` differently is how the Display menu and the sidebar counts would come to
  disagree with the board they describe.
- **Many doors, one room — so every door carries the same sign.** That is the half of the
  rule above that was stated and not carried out. The tray's rows are per-column repairs
  when a *term* hid the column: `unhideColumn` mends that term and nothing else, so
  `Show Later again` is a promise the eye keeps exactly. The archive has no per-column
  lever at all, and the row over its eye borrowed the query row's sentence anyway.
  Reported from the board: the tray offered `Done 142` and `Cancelled 2`, and pressing
  Done put both on it. The report's second half is the proof rather than a second fault —
  `⋯ → Hide column` on Cancelled writes `-status:cancelled` and hides only that, so the
  column menu keeps its word while the eye beside it does not. Not status-only either:
  two repos entirely in the archive give `Beta 3` and `Landed 1`, the eye on Beta brings
  both, **and** the column already standing grows 5 → 7, because that is what the switch
  does. Counted on the live board under `group=repo`, **seven** controls press it — one
  tray row and six column marks.
  **The lever is right and the sign was wrong.** `board.test.mjs` has asserted since it
  was written that the eye *"lifts the switch, not just its own column"*, so the
  behaviour was known, deliberate and tested; nothing on screen said so. The archive's
  rows now say `Done 142 archived`, in `archivedMark`'s own words — *"Word included, not
  a bare number"*, which that mark has carried since it was written and the tray was the
  one place not speaking it — and their tooltip promises the category (`Show archived
  pucks`) where a query row promises its column. A second spelling would be the same door
  growing a second sign, so a check asks the tray and the head for their word and
  compares them; sabotaging *either* side fells it.
  **What was deliberately not done:** making the eye write `-status:cancelled` for you.
  It was measured and it does not hold — the column already standing still grows, the
  query gains a term nobody asked for, and under `group=target` there is no term to write
  at all (`columnTerm` answers null for a month). A repair that keeps a promise in one
  grouping and cannot be expressed in another is not the promise being kept.

## UI: or within a facet, and between them

Ticking two values in one facet is a **union**; ticking values in two facets is an
**intersection**. Every field followed that rule except `is:`, which wrote one term per
value — and since `runQuery` ANDs terms, `is:parent` + `is:standalone` asked for "is an
parent *and* stands outside every parent" and emptied the board. (The two are not the whole
board — a puck with a parent is in neither — but they are 29 of the 33 it was showing.)
`is:` terms now carry alternatives (`is:a,b`, matched with `.some()`), which is what the
rule needs to be expressible at all.

That alone would have been the wrong fix. **`State` was never one facet** — it held three
independent questions in one list, and across them the intersection is the useful reading:
`is:ready is:member` means "ready, *and* inside a parent", a question a flat OR would have
thrown away to rescue the first one. So the list is three: **Readiness**
(`ready`/`blocked`/`blocking`), **Membership** (`parent`/`member`/`standalone`), **Flags**
(`flagged`/`stale`/`adapted`). Split, the ordinary rule is exactly right with no special
case for `is:` anywhere — and the grouping stops being invisible, since two ticks behave
differently depending on which rows they are.

Two consequences worth knowing before touching this:

- **A section's key is not its query field.** Three sections write `is:`, so anything
  reading *this section's* part of the query must ask the section (`sectionValues`,
  `termInSection`), never the field. `countFor` in particular lifts out only its own
  section's terms — dropping every `is:` term would count a Membership row against a
  board that had forgotten the Readiness ticks still on screen.
- **The number beside a value says how many cards carry it**, given every *other*
  section's filters — one sentence, and the same one whether the row is ticked or not.
  It used to model the click instead ("how many you would get if you pressed this"),
  which on a ticked row meant "if you unticked it": two sentences on rows that look
  identical, and ticking `Is a parent` sent its own number from 1 to the whole board,
  where it read as a claim about how many parents there are. The cost of the change is
  that the numbers no longer predict a click exactly when values overlap (a puck can be
  `blocked` and `blocking`, so 2 + 2 ticks to 3) — true of facet counts everywhere, and
  not what they are for.
- **Union is the convention, not a claim about the values.** A section's values are not
  mutually exclusive — a puck can be `blocked` and `blocking`, and a nested parent is
  `parent` and `member` both. `tags` has always OR'd values that co-occur, and two ticked
  labels have never meant "carries both"; the sections follow that. The reading it costs
  is "blocked *and* blocking at once", which the panel could not express before either.
- **Nothing may read `values[0]` for an `is:` term.** That assumption sat in five places,
  and the last one found — `termAboutGroup`, which decides whether a term speaks about the
  column grouping — answered yes for `is:member` and no for `is:stale,member`, which is a
  tray offering an eye that redraws nothing. `tests/facets.test.mjs` holds that case.

## UI: the sidebar's own state

Two things live in the sidebar that are neither data nor a view:

- **Folded sections.** Each heading (`Views`, `Signals`, `Saved`, `Agents`, `Repos`) *is*
  its own fold control — the heading already names exactly what folds, so a separate
  chevron button would add a target that could say nothing the first one doesn't. State
  in `localStorage` under `roadmap-sidefold`, never in the URL and never in `VIEW_KEYS`:
  `collapsed` there already means *which groups are folded in the list layout*, and a
  shared link must not rearrange the recipient's furniture. Folding sets `hidden` on the
  body rather than a class of its own — `[hidden] { display: none !important }` already
  exists for exactly this, and a `.side-folded` class loses the specificity fight with
  `.side-views .focusseg`.
- **The theme is not here.** It has three states (light / dark / auto, where auto is the
  *absence* of a stored choice), and it lives in Settings as one segment and in ⌘K as the
  same three by name. The sidebar used to carry a fourth entry point — a permanent `◐`
  that only flipped light⇄dark, so it could not reach the third state at all and sat in
  the floor forever to offer something Settings already offered completely. `setTheme` is
  the one writer both surfaces call.
