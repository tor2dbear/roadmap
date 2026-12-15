---
title: A quiet source is measured against a frozen snapshot
status: later
tags: [harvest, ci]
created: 2026-12-15
updated: 2026-12-15
---

## Goal

The harvester flags a source that had pucks in the previous payload and returns none
(#66). In this instance "the previous payload" is the committed `data/roadmap.json`, which
`sync.yml` never writes back — it is a snapshot from August. So the check covers the six
sources in it and not the four added since (etapp-site, margin, frames, bombjakten).

Compare against the payload that is actually live instead: fetch the deployed
`roadmap.json` in `sync.yml` before the harvest and hand it to the harvester.

## Open questions

- Fetch it from the board's own URL, or keep the last run's payload as a CI artifact? The
  URL is one curl; the artifact survives a failed deploy.
- The same file also decides whether `generatedAt` is kept for an unchanged payload —
  pointing it at the live one would make that work here for the first time.
