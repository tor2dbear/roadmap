---
title: etapps arbetsflöden har glidit från produkten
status: done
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

## Outcome

**2026-12-23.** Torbjörn chose GitHub Pages. tor2dbear/etapp deployed nowhere: Pages was off,
the repo had no Cloudflare build connected, and its `sync.yml` committed harvested data hourly
to a repo nothing published. So there was no deploy to keep, only the question of what a fork
should get.

- **The generator writes both workflows**:
  - `pages.yml`, the deploy, as before;
  - `check.yml`, new: every script parses, the bundle guard passes, and the CLI reads the pucks.
    All of it is Node builtins and checks only files the export ships.
- **etapp got them by a pull request**, which also:
  - removed `sync.yml`, along with the data and `ROADMAP.md` it committed;
  - renamed the Worker in `wrangler.jsonc` from `etapp` to `my-etapp`.
- **The README, `sync now` and the workflows now agree.** The README describes `pages.yml`,
  `sync now` dispatches it, and it exists.
- **Why the Worker was renamed:** etapp-site's Worker is also called `etapp`, so a
  `npm run deploy` from a clone of the product, on that account, would have replaced the site.
- **`check-workflow-drift.mjs` compares whole files now**, comments aside, for both workflows.
  It names the first step that differs. A step-scoped comparison could never have seen the old
  `check.yml`.

**Found in review, and fixed in the same change:**

- **The quiet-source check had nothing to compare against.** With the committed data gone, a
  source that returned no pucks would have vanished from a fork's board without a flag.
  `pages.yml` now reads the published board (`configure-pages`' `base_url` +
  `/data/roadmap.json`) as `ROADMAP_PREVIOUS_URL`. That step is tolerated while Pages is still
  off.
- **The README's Cloudflare route now says to run `npm run harvest` first**, and that nothing
  refreshes the board on a schedule there.
- **The gate parses tracked files only** (`git ls-files`). It no longer reads `.git`,
  `node_modules` or the sources a local harvest cloned.
- **The drift check counts indentation**, since in YAML it decides what a line belongs to.

**Not done:** a `.gitignore` for the harvest output. The bundle guard requires every gitignored
path to be excluded from the bundle, and `data/` is the bundle.

**For etapp's own board to go live,** Pages has to be switched on once, under Settings → Pages →
Source: "GitHub Actions". Until then `pages.yml` builds and its deploy job fails.

