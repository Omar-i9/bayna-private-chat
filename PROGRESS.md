# BAYNA build ledger

## Provisioning

- Created dedicated Cloudflare D1 `bayna_private_chat` (UUID `5f4f6a26-cdee-4fb0-a11f-cead394d473d`) in EEUR.
- Created private R2 bucket `bayna-chat-media` in EEUR.
- Applied initial schema to D1 and verified users, sessions, pairs, requests, messages, and login-attempt tables.
- Created Worker `bayna-private-chat` with ASSETS, DB, and MEDIA bindings.
- Connected Workers Builds to `Omar-i9/bayna-private-chat` on `main`; Cloudflare now runs `npm run verify` before `npx wrangler deploy`.
- Disabled branch Preview builds so previews cannot accidentally share production data.
- Added the `INVITE_CODE` value as a Worker Secret; only the secret name was checked afterward.
- Existing TAAMEN D1, R2, and Worker resources were not changed.

## Code hardening

- Added security headers to static assets while preserving their cache-control values; HTML documents are served with `no-store`.
- Removed `unsafe-inline` from the script-src Content Security Policy.
- Added image magic-byte checks for JPEG, PNG, WebP, and GIF before storing bytes in R2.
- Reduced presence heartbeat writes to at most once every 15 seconds per active session request stream.
- Added read-through sequence metadata to the messages API.
- Changed browser polling to fetch only messages after the last known sequence, apply read receipts, and avoid overlapping refreshes.
- Prepared Node-based CI checks through GitHub Actions without frontend dependencies; this workflow is not active in GitHub until the update bundle is pushed.

## Verification

- Initial baseline: 7/7 tests passed.
- New tests were observed failing before their corresponding fixes.
- Latest local verification: `npm run verify` — syntax checks passed and 14/14 tests passed (0 failures).
- Production health endpoint and two-browser user journey still require a live smoke test.

## Upload blocker

- GitHub connector write operations (branch, blob, and file update) were rejected with HTTP 403 `Resource not accessible by integration`.
- No GitHub files were changed and no updated Worker code was deployed.
- The enhanced project is packaged locally for upload; restore normal work by committing the package to `main`. Cloudflare Build previews remain disabled and production branch trigger remains `main`.

## Remaining operational work

- Make GitHub repository Private; the repository is currently Public.
- Replace shared-named Workers Build Token `taamen build token` with a dedicated BAYNA token after creating an appropriately scoped Cloudflare API token.
- Verify `/api/health` on the deployed workers.dev URL.
- Test signup/login/pairing/text/image/read receipts on two separate browsers before first use.

## Known MVP limitations

- Polling rather than WebSocket.
- No end-to-end encryption.
- No email/password recovery.
- No real production user accounts or test messages have been created.
