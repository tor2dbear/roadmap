---
title: "Toasten hörs inte i skärmläsare och ignorerar hemindikatorn"
status: next
updated: 2026-12-15
tags: [a11y, ui]
---

Toasten skapas lat utan `role="status"` / `aria-live` (`app.js:10968`), så en skärmläsare
hör aldrig "Synced" eller kvittot på en sparad ändring. Den sitter också `bottom: 22px`
utan `env(safe-area-inset-bottom)` (`styles.css:1415`), så på en iPhone utan hemknapp kan
den hamna under hemindikatorn.

Löses lokalt nu (slot som finns från start med `role=status`, safe-area i botten), eller
genom att gå över till den delade toasten i tor2dbear/ui (`roadmap/toast.md` där) när den
finns.
