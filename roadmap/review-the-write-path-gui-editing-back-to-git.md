---
title: "Review the write path: GUI editing back to git"
status: done
tags: [review, ui]
updated: 2026-12-21
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 30
---

## Goal

**app.js 9608–11793 — 2 186 lines.** The only place in the board where the browser
writes. Everything else reads.

- 9608–9960 `GUI editing: write pucks back to git from the browser`
- 9961–10355 `manual rank`
- 10356–10495 `date picker`
- 10496–10579 `parent`
- 10580–11793 `dependencies` — the largest single block

A defect in the scrollport gives an ugly view. A defect here writes the wrong
thing into somebody's repository, through a path the board's own convention says
must stay thin: a write is a commit, and there is to be no second source of truth.

**Done looks like:** every write this surface can make has been traced from the
control to the commit, against a real payload; each one either lands what it says
it lands or is reported.

## Research

The dependencies block is not the editor it sounds like — it is
`recomputeDeps()`, a **client-side re-derivation** of `blockedBy` / `blocks` /
`missingDepends`, so that an optimistic edit does not leave the two directions
disagreeing before the next harvest.

That makes it a second implementation of what `harvest.mjs` derives, which is
exactly the item PR #8 left open ("the derivation is still two implementations").
The two are the same finding seen from two ends, and this puck is where they
meet. Any divergence between them is a board that shows one thing and a harvest
that produces another.

Worth reading with the AGENTS.md invariants open: the hierarchy points up only,
`blocks` is derived and never authored, an unresolved reference keeps blocking.
Those are the claims the re-derivation has to honour.

## Open questions

- Is the client re-derivation testable against the harvest one directly — same
  fixture into both, compare — rather than by reading both and reasoning?
- Optimistic edits: what does the board show between the write and the next
  harvest if the write fails?

## Progress

**2026-12-16 — read, and the first slice fixed.** A cold break-mode read of the whole surface
found thirteen defects. The first PR takes the ones where a write lands the wrong thing in
somebody's repo:

- Edits were computed from the harvest, not the file: a label or blocker committed since the
  harvest was deleted by the next board edit of that list, and a body edit overwrote text an
  agent had written since. Lists now apply the change to the file's own list; a body is only
  replaced if the file still holds the body the editor opened with.
- The read before each write was served from the browser's cache for up to a minute, so a
  second edit could carry a stale sha. Reads are `no-store`, and writes to one puck queue.
- A failed write rolled back past a later edit to the same field.
- A 404 on the read said "No write access" and locked the whole repo; it is a moved file.
- A failed body save threw the text away and pulled the reader back to the puck.
- Saving a view or the workspace settings over a `board.config.json` that does not parse
  replaced it with only the keys the save knew about.

**Second slice — creating a puck.** The harvester now carries each source's `path` and
`branch` in `sources[]` (`path` only for a pucks source — for the others it is a file), and the
board creates a puck there instead of guessing from the repo's
first puck (a folder puck first sent new files into its own directory, where nothing reads
them). `branchOf` reads a branch with a slash whole, from the puck's own URL first, since one repo can be
listed twice on two branches. A new puck no longer shows a phantom
`order: 0` until the harvest, and a 422 on create says what GitHub said rather than "already
exists" for every refusal.

**Third slice — what an edit derives.** Every edit and every rollback now re-derives what the
harvester would: `blockedBy`/`blocks`, the rollup, and the flags that follow from the puck's
own fields. A blocker marked done releases what it blocked. A target moved into the future,
or an unlinked issue, loses its flag. A cleared parent loses `parent-missing`. Deleting a puck
unlinks its children, which then show `parent-missing`. Pucks that depended on it now show it
as a missing reference, and the total no longer counts it.

Codex's review of that slice also found the edges of a delete that promotes a duplicate slug's
folder file. That file is now read-only until the next harvest rather than read by the board,
because reading it would be a second copy of the harvester's parser. Queued edits and a second
confirmation can no longer reach the surviving file.

**Fourth slice — the rest of the read.**
- A pasted issue URL from another repo is refused and names that repo. `issue:` is a number in
  the puck's own repo, so it used to be linked to the issue with the same number there.
- A new rank is taken against every rank in the status column, the ones a filter hides
  included, so it no longer lands on a hidden card's rank. Two cards on one rank, an unranked
  neighbour and an exhausted gap each get their own message.
- An issue created but not linked is named in the error, so it can be linked by hand or
  closed instead of left behind unseen.
- The New puck panel offers only repos with a pucks source.

Every finding of the read is handled; the write path is done.

**The open questions, answered.** (1) `scripts/dep-probe.mjs` tests the client re-derivation
against the harvester's directly — but nothing checks that every edit *calls* it, which is one of
the open defects above. (2) Between a failed write and the next harvest the board rolls the edit
back and says why; between a *successful* write and the next harvest, the edit lives only in that
tab, and a reload shows the harvest — which is why a write must start from the file.
