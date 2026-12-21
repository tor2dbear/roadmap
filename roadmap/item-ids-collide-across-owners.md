---
title: Item ids collide across owners
status: later
updated: 2026-12-21
created: 2026-12-21
tags: [product, harvest]
---

## Goal

Two sources whose repos share a name under different owners, such as two forks `alice/web`
and `bob/web`, must not give two pucks one id.

## Research

Found by the grouping-and-ordering review. An item id is `<repo name>/<slug>`
(`scripts/harvest.mjs`, the `short` name). `alice/web#roadmap` and `bob/web#roadmap` are
therefore both `web/roadmap`:

- the harvester resolves both sets of children to that one `parentRef`, and grouping by
  parent puts them under one heading named after whichever puck `itemById` finds first;
- `liftRoots` keys roots by id, so one of the two parents is on no row and no heading at all;
- `createPuck` in `bob/web` refuses the slug `roadmap` as already taken, though that repo has
  no such file.

It cannot happen on this instance, where every repo name is unique. It is plausible for the
product, which is meant to be forked.

## Open questions

- The id appears in links (`#web/roadmap`), saved views and `depends`/`parent` resolution.
  Should the id become `owner/repo/slug` only where two sources collide, keeping today's
  links, or everywhere, with a one-time migration for stored links?

