# BAYNA — Private Two-Person Chat Design

## Intent
Build a small, private, Arabic-first web chat for exactly two people. Each person creates an account with a username and password, receives a shareable public ID, requests a connection using the other person's ID, and the recipient approves before the private conversation opens.

## Goals
- Static browser UI built with HTML, CSS, and vanilla JavaScript; no npm, framework, or client build step.
- Username/password registration and login, with a private invite code for the first two accounts only.
- Unique public ID per account, ID-based pairing requests, and recipient approval.
- Text messages, image uploads, persisted conversation history, timestamps, delivery/read state, and online presence.
- Keep all resources separate from TAAMEN.
- Deploy on a dedicated Cloudflare Worker URL; serve the UI and API from the same origin.

## Non-goals for the first version
- Public sign-up beyond the two reserved accounts.
- Group chats, voice/video calls, email recovery, or multi-device encryption.
- End-to-end encryption in this first release. Transport uses HTTPS and passwords are hashed server-side; this is not equivalent to E2EE.

## Approaches considered
1. Static GitHub Pages + hosted Firebase: simplest static hosting, but username-only authentication and same-origin session handling add complexity, and would introduce another provider.
2. Cloudflare Worker + D1 + R2: selected. It keeps the app and its data in one Cloudflare account, supports username/password in a small Worker, and avoids a client build pipeline.
3. Worker + D1 + R2 + Durable Objects: supports native WebSocket fan-out but adds lifecycle/configuration complexity for a two-person first release. Use short-interval polling initially; revisit Durable Objects if the app expands.

## Selected architecture
- Cloudflare Worker `bayna-private-chat` serves the UI and `/api/*` endpoints.
- D1 database `bayna_private_chat` stores users, sessions, pair requests, the one private pair, and message metadata.
- R2 bucket `bayna-chat-media` stores image bytes. Objects remain private and are delivered only through an authenticated Worker endpoint.
- Passwords use PBKDF2-SHA-256 with per-user random salts. Sessions use opaque random tokens stored as SHA-256 hashes in D1 and an HttpOnly, Secure, SameSite cookie.
- Registration requires a secret invite code and is atomically capped at two users. Public IDs identify accounts but do not authenticate them.
- The second person connects using the first person's public ID; the receiver must accept the request.
- Chat updates use authenticated polling in the first version. Read receipts and online status are derived from persisted timestamps.

## Security and privacy constraints
- No credentials or invite secrets are embedded in browser JavaScript.
- Mutating requests reject cross-origin browser requests.
- Message text is rendered as text, never inserted as trusted HTML.
- Image upload is restricted to raster image MIME types and a 5 MiB maximum.
- Image retrieval requires a valid session, an active pair, and a matching message reference.
- The API never exposes raw password hashes, salts, session tokens, or R2 object paths.
- The public ID is not a password or a bearer token.

## Acceptance criteria
- A visitor can register only with the correct invite code and only while fewer than two accounts exist.
- An account can log in/out using username and password.
- Each account receives a unique public ID.
- A user can send a connection request by public ID; only its recipient can accept or reject it.
- Only the two accepted pair members can read/send chat messages or retrieve images.
- Text and image messages persist and appear after reload.
- Unauthenticated API requests are rejected; private image paths are not publicly readable.
- The UI works on desktop and mobile and is Arabic-first RTL.
