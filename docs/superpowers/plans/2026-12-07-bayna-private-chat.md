# BAYNA Private Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a deployed, independent two-person chat with username/password login, ID-based pairing, text messages, and private image sharing.

**Architecture:** One Cloudflare Worker serves an inline HTML/CSS/vanilla-JS application and same-origin API routes. D1 stores accounts, sessions, pair requests, and message metadata; R2 stores private image bytes.

**Tech Stack:** HTML, CSS, vanilla JavaScript, Cloudflare Workers, D1, R2, Web Crypto API, Node's built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-07-bayna-private-chat-design.md`

## Global Constraints
- No React, Vite, npm dependencies, or frontend build step.
- New resource names only: Worker `bayna-private-chat`, D1 `bayna_private_chat`, R2 `bayna-chat-media`.
- Registration capped at two users and protected by a Worker secret invite code.
- Passwords PBKDF2-SHA-256; sessions opaque, hashed at rest, and delivered in HttpOnly/Secure/SameSite cookies.
- Only the active pair can access chat messages and media.

## Review Focus
- Repeated/parallel registration must never create a third account — test SQL guard and check the D1 write result.
- Username collisions and malformed inputs must not leak account existence — test normalization and validation.
- Invalid/expired sessions must not access message or image endpoints — smoke-test unauthenticated endpoints.
- Non-image, SVG, and oversized upload payloads must be rejected — test MIME and size validators.
- Untrusted message text must remain text, not HTML — test client escaping/rendering strategy.

---

### Task 1: Schema and pure security helpers

**Files:**
- Create: `migrations/0001_initial.sql`
- Create: `src/worker.mjs`
- Test: `tests/worker.test.mjs`

**Interfaces:**
- Export `normalizeUsername(value)`, `isAllowedImage(type, size)`, `isValidPassword(value)`, `constantTimeEqual(a, b)` for deterministic validation tests.

- [ ] Write tests for accepted/rejected usernames, password minimum, supported image MIME and 5 MiB size boundary, and constant-time comparison outcomes.
- [ ] Run `node --test tests/worker.test.mjs` and confirm the expected missing-module/exports failure.
- [ ] Implement helpers and D1 schema with foreign keys, uniqueness constraints, and indexes.
- [ ] Run the test file and confirm all tests pass.

### Task 2: Worker authentication and private pairing API

**Files:**
- Modify: `src/worker.mjs`
- Test: `tests/worker.test.mjs`

**Interfaces:**
- `fetch(request, env)` routes `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/me`, `/api/pair/status`, `/api/pair/request`, and `/api/pair/respond`.
- Helpers create PBKDF2 hashes, opaque hashed sessions, and secure cookies.

- [ ] Add tests for password hashing/verification and cookie parsing.
- [ ] Run tests to verify failures before implementing the new helpers.
- [ ] Implement registration cap, invite-code check, login lockout, logout, session validation, and pair approval.
- [ ] Run the complete Node test suite.

### Task 3: Chat messages and private image storage

**Files:**
- Modify: `src/worker.mjs`
- Test: `tests/worker.test.mjs`

- [ ] Add tests for upload MIME/size validation and media-key validation.
- [ ] Run tests to confirm the new cases fail before implementation.
- [ ] Implement polling message history, text send, read receipts, R2 upload, and authenticated image retrieval.
- [ ] Run the complete Node test suite.

### Task 4: Arabic-first browser interface

**Files:**
- Create: `src/page.mjs`
- Modify: `src/worker.mjs`

- [ ] Implement login/register, account ID display, connection request/approval, responsive chat, image preview/upload, and logout UI.
- [ ] Ensure user-generated strings are inserted with `textContent` and images load only through authenticated same-origin URLs.
- [ ] Run Node syntax checks and browser-facing static checks.

### Task 5: Provision, migrate, deploy, and smoke-test

**Files:**
- Modify: `migrations/0001_initial.sql`
- Create: `README.md`
- Create: `docs/DEPLOYMENT.md`

- [ ] Apply schema to the new D1 database only.
- [ ] Deploy Worker with only the new D1, R2, and invite-code bindings.
- [ ] Enable the Worker workers.dev subdomain.
- [ ] Smoke-test `/`, `/api/health`, and rejection of unauthenticated `/api/me` and chat endpoints.
- [ ] Verify no TAAMEN resources were modified.
