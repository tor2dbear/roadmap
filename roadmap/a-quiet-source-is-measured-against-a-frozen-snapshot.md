---
title: A quiet source is measured against a frozen snapshot
status: done
tags: [harvest, ci]
created: 2026-12-15
updated: 2026-12-16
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

## Delivered

2026-12-16. Both workflows set `ROADMAP_PREVIOUS_URL` to the deployed `roadmap.json`, and the
quiet-source check reads that, so the four sources added since August are covered. A fetch
that fails falls back to the committed file with a warning, and never stops the harvest.

**Answered: the URL, not an artifact.** One request, and it is what visitors actually see.

**Answered the other way: `generatedAt` keeps reading the file.** Pointing it at the live
payload would have kept the old timestamp on an unchanged harvest, so the board's "data from"
would stop moving every hour. That changes what the board shows, and nobody asked for it here.
