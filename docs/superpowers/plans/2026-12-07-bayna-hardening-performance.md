# BAYNA Security and Polling Hardening Plan

> **For agentic workers:** Execute the tasks in order. Keep the production D1 and R2 bindings unchanged.

**Goal:** Harden public asset delivery and image uploads while reducing message polling and D1 presence writes.

**Architecture:** Keep the existing vanilla JavaScript client and Cloudflare Worker API. Add security headers at the asset boundary, verify raster signatures before R2 storage, and use the existing message sequence cursor for incremental delivery and read receipts.

**Tech Stack:** Cloudflare Workers, D1, R2, HTML/CSS/JavaScript, Node.js built-in test runner, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-07-bayna-private-chat-design.md`

## Global Constraints

- Keep the two-account product model and existing API routes.
- Do not change the D1 schema or re-run the production migration.
- Do not change D1 ID, R2 bucket, Worker name, or their bindings.
- Do not expose `INVITE_CODE` or any Cloudflare token in GitHub.
- Preserve the public/private distinction: messages are HTTPS-protected but not E2EE.
- Do not enable branch Preview deployments against production resources.

## Review Focus

- HTML security headers must not break the external browser script or image preview.
- Cache headers on JS/CSS/assets must remain under asset-cache control.
- Image formats must be checked against file signatures, not only the client-provided MIME.
- Incremental sync must not skip messages if more than one poll interval elapses.
- Read receipts must update for existing message nodes even when no new message arrives.

---

### Task 1: Worker boundary and upload hardening

- [x] Test and apply security headers to static responses.
- [x] Remove `unsafe-inline` from `script-src` while retaining the required style policy.
- [x] Throttle `last_seen_at` heartbeat writes to 15 seconds.
- [x] Verify MIME type against JPEG/PNG/WebP/GIF magic bytes before storing in R2.
- [x] Add tests for spoofed image payloads and header behavior.

### Task 2: Incremental message synchronization

- [x] Return `readThroughSeq` with authenticated message history responses.
- [x] Fetch messages after the last seen sequence in the browser.
- [x] Update existing message read receipts from `readThroughSeq`.
- [x] Prevent overlapping message loads and state refreshes.
- [x] Keep bounded server response batches (100 new messages per request).

### Task 3: Repeatable verification and operational docs

- [x] Add `npm run verify` using only Node built-ins.
- [x] Add GitHub Actions checks for `main` and pull requests.
- [x] Correct deployment docs so they do not instruct operators to reapply the existing production migration.
- [x] Document actual Cloudflare bindings, secret, build settings, and known limitations.
- [ ] Run post-upload CI and Cloudflare production build, then inspect the deployed health endpoint.
