---
title: Review search, command palette and keyboard
status: done
tags: [review, ui]
updated: 2026-12-22
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 100
---

## Goal

**app.js 8008–8509 — 502 lines.**

- 8008–8222 `search + title suggestions`
- 8223–8267 `⌘K command palette (holds the search input)`
- 8268–8374 `keyboard shortcuts (Linear-inspired)`
- 8375–8509 `shortcut help overlay ("?")`

**Done looks like:** the shortcut table and the help overlay agree, and free-text
search behaves the same whether it arrives from the palette or from a `?q=` link.

## Research

⌘K's tag counts were one of the three reachable crashes #9 found — `tag: toString`
died there the same way the sidebar did. The tables are fixed; what this slice
reads is the surface above them.

The help overlay and the shortcut handler are two lists that must agree with
nothing enforcing it — the same shape as the judge tags / expect strings problem
called out in #7, and a candidate for a gate rather than a reading.

## Open questions

- Is the shortcut list derivable from the handler, so the overlay cannot drift?

## Outcome

**2026-12-22.** Two cold reads were made: one of search and the palette, one of the
keyboard and its help. Each finding was reproduced in Chromium before it was fixed, and
each fix has a check in `tests/palette.test.mjs` that fails on the old code. No P1: the
typing guard holds, and titles holding HTML render as text.

- **Opening and closing ⌘K deleted a link's free text.** `?q=ui`, ⌘K, Escape gave the
  whole board. Closing now restores the text that was there when the palette opened.
- **Typing in ⌘K removed negated text** (`-ship`). Negated text is now a predicate under the
  typing, as field terms are.
- **Enter with no row** left the overlay up with focus on `<body>`. It now commits: the
  palette closes over the filtered board, and the typed text stays.
- **Quick capture lowercased the title.** It now takes the title as typed.
- **Two words gave cards and no suggestions.** The titles are matched word by word, as the
  board matches them.
- **Escape during an IME composition** closed the palette, a picker, a panel or the drawer.
  Every key handler now asks `composing(e)` first.
- **The help and the handler drifted.** `G S` worked and was never listed, and `C` and
  S/P/A/L were listed for a reader without a token. The help is now built from the
  handler's own jump table (`G_JUMPS`) and gates, and the modifier is spelled for the
  platform (⌘ or Ctrl), in the help and on the palette's hint.
- **Smaller fixes:**
  - Closing the help, or the palette, returns focus to where it was.
  - The help's list can be scrolled by keyboard.
  - A keydown with no `key` no longer throws.
  - A non-Latin layout reaches the shortcuts through the physical key.
  - A key after `G` that is not a jump no longer runs as its own command.

Left as they are:

- **A link's free text reopens lowercased** (`?q=Ship` shows `ship`). The query is
  canonicalised as it is read, and keeping the original case would mean a second spelling
  of the query. What is typed keeps its case, which is what capture needs.
- **Shift with a letter fires the same shortcut.** It is harmless, and it is how a
  keyboard with Caps Lock behaves anyway.

The open question: yes, the shortcut list is now derived from what the handler acts on, as
far as the view jumps and the token gates go. A full keymap that both read is the next step
if the list grows. Today the remaining rows are fixed keys that the test pins.

