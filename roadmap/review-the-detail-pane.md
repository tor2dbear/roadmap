---
title: Review the detail pane
status: done
tags: [review, ui]
updated: 2026-12-21
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 70
---

## Goal

**app.js 2391–2519 and 4446–5164 — 848 lines.** What opens when a puck is opened.

- 2391–2429 `deep links: #<item.id> opens that puck's modal`
- 2430–2456 `detail modal`
- 2457–2519 `detail: a side pane on desktop, a modal overlay on mobile`
- 4446–4492 `tabs: Overview · Activity · Discussion`
- 4493–4649 `Overview: properties rail, in sections`
- 4650–5164 `Contains: the parent's members, as rows`

**Done looks like:** every field the pane displays is traced from the puck to the
pixel, including the derived ones (`children`, `progress`, `blockedBy`,
`signals`), and the deep-link path is exercised with references that resolve to
nothing.

## Research

`Contains: the parent's members, as rows` (515 lines) renders derived data —
`children[]` and `progress` are computed at harvest from the children's `parent:`
lines, never stored. A parent whose `parent:` closes a loop is flagged
`parent-cycle` and ignored, never repaired. What the pane does with a flagged or
unresolved parent is the interesting question.

The deep-link path (`#<repo>/<slug>`) takes a string straight out of the URL —
the same class of input that produced #9's bug on `?sort=` and `?view=`.

## Open questions

- Does the Activity tab reach git history from the browser, and if so through
  what? A read of someone else's repository is a different exposure than a read
  of the harvested payload.

## Outcome

**2026-12-21.** Two cold reads: one of the deep link, the pane and its tabs, and one of the
rail, Contains and the body renderer. Each finding was reproduced in Chromium through the
test fixture before it was fixed, and each fix has a check in `tests/pane.test.mjs` or
`tests/markdown.test.mjs` that fails on the old code.

- **P1: Escape in the body editor closed the puck and lost the text.** The pane's Escape now
  leaves an open editor alone. Leaving a puck any other way while the editor is open (Back,
  the breadcrumb, the sidebar, a link to another puck) keeps the text the same way a failed
  save does, and the editor brings it back.
- **A refresh of the open puck reset the reader.** This happened after every edit and
  rollback, and when the permissions probe answered at boot. A reader 900px down went back to
  the top, and Activity or Discussion went back to Overview. A refresh now keeps both.
- **"Back to the board" went to the previous puck** after one puck was opened from another,
  and so did the phone's top-left button. Each puck entry now records its depth, and both
  go to the board.
- **Comments that could not be read showed "No comments yet."** They now say they could
  not be loaded. A full page of 50 also says the rest are on GitHub.
- **A failed Activity or Discussion load was never retried.** It is retried the next time
  the tab is picked.
- **`parent-cycle` stayed after the loop was repaired on the board.** A parent picked in
  Part of has already passed `wouldLoop`, so once it resolves the flag is cleared.
- **An unbreakable title, flag or rail value pushed the page 160–220px sideways on a phone.**
  An unresolved `owner/repo#slug` is exactly the case that shows the raw text.
- **The body renderer.**
  - An unclosed `[` rescanned to the end of the paragraph, so a 200 KB body took 8 s and
    1 MB took 40 s. Issue bodies and comments go through the same renderer.
  - A code span inside a URL put `<code>` into the href.
  - Both are bounded now. Neither was exploitable: 35 injection payloads stayed inert.

Left as it is: a checklist or prose item still offers ＋ Add puck. The part's `parent:`
then names a slug made from bullet text, which breaks if the bullet is reworded. This was
decided earlier, and `create.test.mjs` holds it. It is now written down in CONVENTION.md,
where the harvest's `parent-missing` covers the breakage.

Left as it is, too: focus is not returned to the card when a puck closes, because cards are not
tab stops. That is a question for the board's keyboard model, not for the pane.

The open question: yes, Activity reads git history from the browser. It calls GitHub's
REST API (`/repos/<repo>/commits?path=…`), with the board's token when one is set and
unauthenticated otherwise. The answer is built with `textContent`, and the token only ever
goes to api.github.com. Discussion reads `/issues/<n>` and its comments the same way and
renders them through `renderMd`, which escapes first.

