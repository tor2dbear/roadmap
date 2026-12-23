---
title: etapps arbetsflöden har glidit från produkten
status: inbox
tags: [product, ops]
updated: 2026-12-23
created: 2026-12-23
---

## Goal

Bring tor2dbear/etapp's workflows back in line with the product. The mirror never carries
`.github/workflows`, so they have drifted in two ways. First, decide how etapp deploys, then
make its README, its workflows and the `sync now` button agree with that. Second, give etapp a
gate that runs.

## Research

Found while fixing private sources (`privata-kallrepon-klonas-inte-i-produktens-deploy`):

- The generator writes **`.github/workflows/pages.yml`**, and the product README's "Deploy
  your own — only GitHub needed" describes it.
- The mirror never carries workflows (`SYNC_TOKEN` has no `workflow` scope), so **etapp has
  no `pages.yml`**. It runs its own `sync.yml`, which commits the harvested data back. Cloudflare
  Workers Builds deploys on that commit.
- **`sync now`** dispatches `pages.yml` by default (`syncWorkflow` in `board.config.json`), and
  etapp's own `board.config.json` does not override it. On etapp's own board the button
  dispatches a workflow that does not exist.

A fork of etapp gets `sync.yml` and a README telling it to enable Pages.

## Options

- **Keep Cloudflare for etapp.** Set `syncWorkflow: "sync.yml"` in etapp's `board.config.json`,
  and rewrite the README to describe what a fork actually gets. Pages would then exist only in
  a fresh export.
- **Give etapp `pages.yml`** by a PR there, and retire its `sync.yml` plus the Workers Builds
  connection. Pages has to be enabled in etapp's settings. The README becomes true as written.

## And its gate has been red since September

`check.yml` runs five scripts: `check-syntax.mjs`, `check-query.mjs`, `check-markdown.py`,
`check-dependencies.py` and `check-checks.mjs`. The September review added them to etapp
directly, and the next mirror run deleted them (they came back here as #66–#73). The mirror did
not touch `check.yml`, so it still points at them, and every push to etapp's `main` fails its
`check` job. Seen on tor2dbear/etapp#10, where it is red for that reason alone.

What a fork should get instead is a decision of its own. One option is the checks the export
already runs (`check-export.mjs` covers syntax, JSON, harvest, CLI and bundle guard), run as
etapp's gate. Another is no gate workflow at all, if the product's gate lives only here.

