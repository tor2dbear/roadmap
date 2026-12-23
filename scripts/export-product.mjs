#!/usr/bin/env node
// Assemble the generic **Etapp** product tree from this instance repo: the
// reusable engine + UI + docs + templates, with personal config swapped for
// examples. This is the "generated mirror" — run it to create or refresh the
// product repo (tor2dbear/etapp) without maintaining two diverging codebases.
//
//   node scripts/export-product.mjs [outDir]      # default: ../etapp-export
//
// Then, in the product repo: copy outDir over it, commit, push.

import { writeFile, mkdir, cp, rm, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(import.meta.url), "../..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "..", "etapp-export"));

// Verbatim: the generic engine, UI, docs, templates. Nothing here is personal.
const COPY = [
  "scripts/harvest.mjs",
  "scripts/roadmap.mjs",
  // The bundle guard travels with the deploy it guards. Etapp users follow the
  // generated README straight to `wrangler deploy`, and without this they can publish
  // a stray root file exactly as this repo twice did. It is dependency-free for that
  // reason — the product ships no test runner and no browser.
  "scripts/check-bundle.mjs",
  "scripts/lib",
  "scripts/sources.schema.json",
  "index.html",
  "app.js",
  // How a puck's frontmatter is spelled. index.html loads it before app.js, and the
  // CLI and harvester import it through scripts/lib/frontmatter.mjs — a product
  // without it renders nothing and edits nothing.
  "format.js",
  "styles.css",
  "fonts",
  "CONVENTION.md",
  "AGENTS.md",
  "templates",
  ".assetsignore",
];

// ── generated files (personal → generic examples) ──
const PKG = {
  name: "etapp",
  version: "0.1.0",
  private: false,
  type: "module",
  description: "Roadmap-as-code — git-native, agent-readable roadmaps in one zero-backend board.",
  bin: { roadmap: "scripts/roadmap.mjs" },
  scripts: {
    harvest: "node scripts/harvest.mjs",
    "harvest:local": "ROADMAP_LOCAL_ROOT=../ node scripts/harvest.mjs",
    roadmap: "node scripts/roadmap.mjs",
    dev: "wrangler dev",
    predeploy: "node scripts/check-bundle.mjs",
    deploy: "wrangler deploy",
  },
  engines: { node: ">=20" },
  devDependencies: { wrangler: "^4.30.0" },
};

const WRANGLER = `{
  // Static-assets Worker — no build step: the board (index.html + format.js + app.js +
  // styles.css + generated data/) is served straight from the repo root, and
  // .assetsignore keeps the engine + config out of the served bundle.
  //
  // Set "name" to your Worker's name. For a custom domain, add a "routes" entry
  // with custom_domain:true (it claims the hostname + DNS on first deploy).
  "name": "my-etapp",
  "compatibility_date": "2026-08-15",
  "preview_urls": true,
  "assets": { "directory": "." }
  // "routes": [{ "pattern": "roadmap.example.com", "custom_domain": true }]
}
`;

// Must be valid JSON, not JSONC — the harvester and the sync workflow read it
// with strict JSON.parse/require(), which reject // comments. The $schema gives
// editors autocomplete; format guidance lives in README → "Deploy your own".
const SOURCES = `{
  "$schema": "./scripts/sources.schema.json",
  "defaultBranch": "main",
  "sources": []
}
`;

// The pull-request gate a fork gets. Before this the product had none of its own, and the
// check.yml its repo carried ran scripts that no longer existed: red on every push.
const CHECK_YML = `name: Check

# The gate for a pull request, and for a push to main: what a contributor would run before
# pushing. Node builtins only, nothing to install. Written by tor2dbear/roadmap's generator,
# like pages.yml; the mirror there warns when this copy drifts from it.

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Every script parses
        run: |
          set -euo pipefail
          # Tracked files only: not node_modules, .git, or sources cloned for a local harvest.
          git ls-files -z -- '*.js' '*.mjs' | xargs -0 -n1 node --check
      - name: Nothing unintended would be published
        run: node scripts/check-bundle.mjs
      - name: The roadmap CLI reads this repo's pucks
        run: node scripts/roadmap.mjs list
`;

// The default deploy: GitHub Pages — only GitHub required, no other account or
// secret. Cloudflare is an opt-in alternative (see README + wrangler.jsonc).
// NOTE: \${{ ... }} is escaped so it survives this template literal verbatim.
const PAGES_YML = `name: Build & deploy (GitHub Pages)

# Harvests every source repo's roadmap and publishes the board to GitHub Pages —
# only GitHub required, no other account or secret. Enable Pages once
# (Settings → Pages → Source: "GitHub Actions") and every push + hourly run
# redeploys. Custom domain (optional, free): add it under Settings → Pages.
#
# Prefer Cloudflare Workers? Deploy with 'npm run deploy' (wrangler.jsonc)
# and disable this workflow.

on:
  schedule:
    - cron: "17 * * * *"
  workflow_dispatch:
  push:
    branches: [main]
    paths:
      - "sources.json"
      - "board.config.json"
      - "roadmap/**"
      - "scripts/**"
      - "index.html"
      - "format.js"
      - "app.js"
      - "styles.css"
      - "fonts/**"
      - ".github/workflows/pages.yml"

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      # A private source needs SOURCES_TOKEN: a fine-grained token with Contents: read
      # (and Issues: read) on those repos. The built-in GITHUB_TOKEN reads only this repo.
      - name: Clone source repos (treeless, read-only)
        id: clone
        env:
          SOURCES_TOKEN: \${{ secrets.SOURCES_TOKEN }}
        run: |
          set -euo pipefail
          mkdir -p "$RUNNER_TEMP/sources"
          # The token goes in a header, never the URL (URLs end up in logs and in
          # .git/config). \`clone -c\` writes it into the clone's own config, so the blobs a
          # treeless clone fetches later are authenticated too.
          auth=()
          token=$(printf '%s' "\${SOURCES_TOKEN:-}" | tr -d '[:space:]')
          # Is the token still good? An expired one is refused even by public repos and
          # the issues API, so it is checked once and dropped with a warning, and the
          # harvest below falls back to GITHUB_TOKEN rather than erasing every issue state.
          if [ -n "$token" ]; then
            code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" https://api.github.com/rate_limit || true)
            if [ "$code" != "200" ]; then
              echo "::warning::SOURCES_TOKEN was refused (HTTP $code): expired or revoked? Cloning and reading issues without it."
              token=""
            fi
          fi
          echo "token_ok=$([ -n "$token" ] && echo true || echo false)" >> "$GITHUB_OUTPUT"
          if [ -n "$token" ]; then
            basic=$(printf 'x-access-token:%s' "$token" | base64 -w0)
            # Both forms: the encoded one is as good as the token to anyone who reads it.
            echo "::add-mask::$token"
            echo "::add-mask::$basic"
            auth=(-c "http.https://github.com/.extraheader=AUTHORIZATION: basic $basic")
          fi
          # The configured branch, then the default one. Treeless: full history (each
          # puck's creation date) with file contents fetched on demand.
          clone() {
            git clone "$@" --filter=blob:none --branch "$branch" "https://github.com/$repo" "$RUNNER_TEMP/sources/$repo" \\
              || git clone "$@" --filter=blob:none "https://github.com/$repo" "$RUNNER_TEMP/sources/$repo"
          }
          failed=()
          repos=$(node -e "for (const s of require('./sources.json').sources) console.log(s.repo, s.branch || require('./sources.json').defaultBranch || 'main')")
          while read -r repo branch; do
            [ -z "$repo" ] && continue
            echo "Cloning $repo@$branch"
            # With the token, then without: an expired token is refused even by a public
            # repo, and must not take the public sources down with it.
            clone "\${auth[@]}" || { [ \${#auth[@]} -gt 0 ] && clone; } || failed+=("$repo")
          done <<< "$repos"
          # Every source is tried, then a failure stops the run: the board keeps what it
          # last published rather than one with a project missing.
          if [ \${#failed[@]} -gt 0 ]; then
            for repo in "\${failed[@]}"; do
              echo "::error::Could not clone $repo. A private source needs a SOURCES_TOKEN secret with Contents: read on it, and a token that has not expired; otherwise it was renamed or deleted."
            done
            exit 1
          fi
      # Where the board is published, so the harvest can compare against what is live: a
      # source that had pucks there and returns none (a moved roadmap/, a renamed branch) is
      # flagged instead of quietly vanishing. Tolerated while Pages is still off.
      - name: Find the published board
        id: pages
        uses: actions/configure-pages@v5
        continue-on-error: true
      - name: Harvest
        env:
          ROADMAP_LOCAL_ROOT: \${{ runner.temp }}/sources
          ROADMAP_PREVIOUS_URL: \${{ steps.pages.outputs.base_url && format('{0}/data/roadmap.json', steps.pages.outputs.base_url) || '' }}
          # Linked-issue states: a private source's issues need SOURCES_TOKEN, used only
          # when the clone step found it good; either token lifts the rate limit.
          GITHUB_TOKEN: \${{ steps.clone.outputs.token_ok == 'true' && secrets.SOURCES_TOKEN || secrets.GITHUB_TOKEN }}
        run: node scripts/harvest.mjs
      - name: Assemble site (only the board ships)
        run: |
          set -euo pipefail
          mkdir -p _site
          cp index.html format.js app.js styles.css _site/
          [ -d fonts ] && cp -r fonts _site/fonts || true
          [ -f ROADMAP.md ] && cp ROADMAP.md _site/ || true
          cp -r data _site/data
      - uses: actions/upload-pages-artifact@v3
        with:
          path: _site

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
`;

const BOARD_CONFIG = {
  title: "Etapp",
  description: "Roadmap-as-code — one board across your repos, truth in git.",
  repoUrl: "https://github.com/your-org/etapp",
  // No `syncWorkflow` here on purpose. `sync now` dispatches `pages.yml` in a fork,
  // and that is now `syncWorkflow()`'s default rather than a value written here — the
  // mirror excludes `board.config.json` so a live instance keeps its own, which means
  // anything generated into this object is deleted on arrival and reaches nobody.
};

const EXAMPLE_PUCK = `---
title: Example puck — delete me
status: now
tags: [example]
updated: 2026-01-01
---

## Goal
One markdown file per roadmap item, under \`roadmap/\`. Edit the frontmatter with
the \`roadmap\` CLI (it bumps \`updated\` for you) or by hand. See CONVENTION.md.
`;

const CLAUDE_MD = `# CLAUDE.md

This is an **Etapp** board — a read-only aggregator. Roadmap truth lives in each
source repo as plain-markdown pucks (\`roadmap/*.md\`); this repo harvests them into
\`data/roadmap.json\` + \`ROADMAP.md\` and renders the board. **Generated files are
never hand-edited.**

Operating the roadmap as an agent: see [\`AGENTS.md\`](AGENTS.md) — the read/write
contract (find what's ready via \`blockedBy\`, update pucks via the \`roadmap\` CLI).
`;

const README = `# Etapp

**Roadmap-as-code.** Your roadmap lives in each repo as plain-markdown *pucks* that
both you and your AI agents read and write — aggregated into one **zero-backend
board**. No SaaS, no lock-in, no second source of truth.

> git-native · agent-readable · deploy-your-own

## Why not Linear / GitHub Projects?

They're team-PM tools; Etapp is a roadmap **layer in your code**. The difference
is structural, not featural:

| | Linear / Projects | **Etapp** |
|---|---|---|
| Truth lives | their cloud / GitHub | **in each repo, in git** |
| Format | proprietary / issues | **plain markdown** |
| Backend | SaaS | **none (static)** |
| Multi-repo | clunky | **core** |
| Agent read/write | via API + keys | **direct (md + JSON + CLI)** |
| Lock-in | yes | **none** |

Etapp deliberately **cedes** real-time co-editing, notifications, sprints, and a
comment feed — that's Linear's turf. Building them would need a second database and
make a worse Linear. The moat is being **git-native and agent-native**.

## How it works

\`\`\`
each repo (roadmap/*.md)  ──harvest──▶  data/roadmap.json · ROADMAP.md
                                              │
                                              ▼
                index.html + format.js + app.js + styles.css  → the board
\`\`\`

## Deploy your own — only GitHub needed

1. **Use this template** (or fork).
2. \`sources.json\` — list your repos.
3. \`board.config.json\` — title, description, source link.
4. **Settings → Pages → Source: "GitHub Actions".**

That's it. The included workflow harvests your repos hourly (and on every push) and
publishes to GitHub Pages — no other account, no secrets, nothing to run. A
**custom domain** (optional, free) goes under Settings → Pages.

**Private source repos** need one secret, \`SOURCES_TOKEN\`: a fine-grained token with
*Contents: read* (and *Issues: read*, for linked issues) on them. A fine-grained token
covers one owner; private sources under two (you and an organization) need a classic
token with \`repo\` scope. The built-in
\`GITHUB_TOKEN\` reads only this repo, so without it the run stops and names the source it
could not clone. The board is public: a private source's pucks are published on it.

**Prefer Cloudflare Workers?** Run \`npm run harvest\` first (the board's data is built, not
committed), then deploy with \`npm run deploy\` (\`wrangler.jsonc\`). Nothing refreshes it on a
schedule there: that is what the Pages workflow does. The npm script —
the npm script runs the bundle guard first, a bare \`wrangler deploy\` does not
and disable the Pages workflow — the board is the same static bundle either way.

## The convention & the agents

- [\`CONVENTION.md\`](CONVENTION.md) — the puck standard (one markdown file per item).
- [\`AGENTS.md\`](AGENTS.md) — how an agent reads and updates the roadmap (no backend,
  no keys): find what's ready (\`blockedBy\` empty), write via the \`roadmap\` CLI.

## Author pucks

\`\`\`bash
npm link                              # → global \`roadmap\` command
roadmap new "Title" --tags area       # new puck (inbox)
roadmap start|next|later|done <slug>  # move it
\`\`\`
`;

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  for (const rel of COPY) {
    const dest = path.join(OUT, rel);
    await mkdir(path.dirname(dest), { recursive: true });
    await cp(path.join(ROOT, rel), dest, { recursive: true });
  }

  const write = async (rel, content) => {
    const dest = path.join(OUT, rel);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, content);
  };

  await write("package.json", JSON.stringify(PKG, null, 2) + "\n");
  await write(".github/workflows/pages.yml", PAGES_YML);
  await write(".github/workflows/check.yml", CHECK_YML);
  await write("wrangler.jsonc", WRANGLER);
  await write("sources.json", SOURCES);
  await write("board.config.json", JSON.stringify(BOARD_CONFIG, null, 2) + "\n");
  await write("README.md", README);
  await write("CLAUDE.md", CLAUDE_MD);
  await write("roadmap/README.md", "<!-- This board's own roadmap. See ../CONVENTION.md. -->\n");
  await write("roadmap/example.md", EXAMPLE_PUCK);

  const files = (await readdir(OUT, { recursive: true })).filter((f) => !f.includes("/") || true).length;
  console.error(`✓ Etapp product tree → ${OUT} (${files} entries)`);
  console.error("  Next: copy it into an empty tor2dbear/etapp repo, commit, push.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
