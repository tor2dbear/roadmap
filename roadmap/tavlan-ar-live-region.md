---
title: "Hela tavlan är en live-region"
status: inbox
updated: 2026-12-15
tags: [a11y]
---

`<main id="board" aria-live="polite">` (`index.html:172`) gör hela tavlan till en
live-region, så varje omritning kan läsas upp av en skärmläsare. Ej provat med VoiceOver:
undersök först, och låt i så fall bara det som faktiskt ska meddelas (en toast, en
statusrad) vara live.
