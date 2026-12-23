---
title: etapp saknar pages.yml som README och sync now räknar med
status: inbox
tags: [product, ops]
updated: 2026-12-23
created: 2026-12-23
---

## Goal

Decide how tor2dbear/etapp deploys, then make its README, its workflows and the `sync now`
button agree with that.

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
