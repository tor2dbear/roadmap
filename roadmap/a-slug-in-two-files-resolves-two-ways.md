---
title: A slug in two files resolves two ways
status: done
tags: [harvest]
created: 2026-12-15
updated: 2026-12-16
---

## Goal

`roadmap/foo.md` and `roadmap/foo/README.md` are both legal and both give the slug `foo`.
With both present, the harvester resolves a reference to whichever its directory listing
returns first, and the board — after an optimistic edit — to whichever sorts first. A
puck depending on `foo` can then read as ready on one render and blocked on the next.

Found by review on #72 (pre-existing, not changed there). One deterministic rule on both
sides — or, simpler and better, a harvest-time flag: two files claiming one slug is an
authoring mistake, and the board should say so rather than pick.

## Delivered

2026-12-16. One rule, the same on every listing: the flat file is the puck and the folder is
set aside. The kept puck carries `slug-duplicate`, and `shadowed[]` names the file that was
ignored, so the board and the digest both say "rename or remove one". The board's own
re-derivation after an edit reads the same payload, so the two sides can no longer disagree.
