import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeUsername,
  isValidPassword,
  isAllowedImage,
  constantTimeEqual,
  isValidMediaId,
  createPasswordHash,
  verifyPassword,
  cookieValue,
  getSessionUser,
  matchesImageSignature,
} from '../src/worker.mjs';
import worker from '../src/worker.mjs';

test('normalizes valid usernames and rejects malformed ones', () => {
  assert.equal(normalizeUsername('  Omar_7  '), 'omar_7');
  assert.equal(normalizeUsername('ab'), null);
  assert.equal(normalizeUsername('name with spaces'), null);
  assert.equal(normalizeUsername('name@host'), null);
  assert.equal(normalizeUsername('a'.repeat(25)), null);
});

test('requires a password of at least ten characters', () => {
  assert.equal(isValidPassword('long-enough-pass'), true);
  assert.equal(isValidPassword('short'), false);
  assert.equal(isValidPassword('          '), false);
});

test('accepts only supported raster image types up to five MiB', () => {
  const fiveMiB = 5 * 1024 * 1024;
  assert.equal(isAllowedImage('image/jpeg', fiveMiB), true);
  assert.equal(isAllowedImage('image/png', 10), true);
  assert.equal(isAllowedImage('image/webp', 10), true);
  assert.equal(isAllowedImage('image/gif', 10), true);
  assert.equal(isAllowedImage('image/svg+xml', 10), false);
  assert.equal(isAllowedImage('text/html', 10), false);
  assert.equal(isAllowedImage('image/png', fiveMiB + 1), false);
  assert.equal(isAllowedImage('image/png', 0), false);
});

test('constant-time comparison returns correct equality result', () => {
  assert.equal(constantTimeEqual('same-value', 'same-value'), true);
  assert.equal(constantTimeEqual('same-value', 'other-value'), false);
  assert.equal(constantTimeEqual('', ''), true);
  assert.equal(constantTimeEqual('short', 'longer'), false);
});

test('media identifiers are UUID-shaped only', () => {
  assert.equal(isValidMediaId('123e4567-e89b-12d3-a456-426614174000'), true);
  assert.equal(isValidMediaId('../../private'), false);
  assert.equal(isValidMediaId('not-a-uuid'), false);
});


test('password hashes verify only the original password', async () => {
  const credentials = await createPasswordHash('correct horse battery staple');
  assert.equal(typeof credentials.salt, 'string');
  assert.equal(typeof credentials.hash, 'string');
  assert.notEqual(credentials.salt, credentials.hash);
  assert.equal(await verifyPassword('correct horse battery staple', credentials.salt, credentials.hash), true);
  assert.equal(await verifyPassword('wrong password', credentials.salt, credentials.hash), false);
});

test('reads a named cookie without matching cookie-name prefixes', () => {
  const request = new Request('https://chat.example.test/', {
    headers: { Cookie: 'other_cookie=abc; __Host-bayna_session=session-token; tail=value' },
  });
  assert.equal(cookieValue(request, '__Host-bayna_session'), 'session-token');
  assert.equal(cookieValue(request, '__Host-bayna'), null);
});


test('does not write a presence heartbeat on every authenticated request', async () => {
  let updates = 0;
  const recentSeenAt = Date.now() - 5_000;
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() {
                return {
                  id: 'user-1',
                  username: 'omar',
                  public_id: 'BY-123456',
                  created_at: 1,
                  last_seen_at: recentSeenAt,
                };
              },
              async run() {
                if (sql.startsWith('UPDATE users SET last_seen_at')) updates += 1;
                return { success: true };
              },
            };
          },
        };
      },
    },
  };
  const request = new Request('https://bayna.example/api/me', {
    headers: { Cookie: `__Host-bayna_session=${'a'.repeat(43)}` },
  });

  const user = await getSessionUser(request, env);

  assert.equal(user.id, 'user-1');
  assert.equal(updates, 0);
});

test('refreshes presence after the heartbeat interval has elapsed', async () => {
  let updates = 0;
  const oldSeenAt = Date.now() - 20_000;
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() {
                return {
                  id: 'user-1',
                  username: 'omar',
                  public_id: 'BY-123456',
                  created_at: 1,
                  last_seen_at: oldSeenAt,
                };
              },
              async run() {
                if (sql.startsWith('UPDATE users SET last_seen_at')) updates += 1;
                return { success: true };
              },
            };
          },
        };
      },
    },
  };
  const request = new Request('https://bayna.example/api/me', {
    headers: { Cookie: `__Host-bayna_session=${'b'.repeat(43)}` },
  });

  await getSessionUser(request, env);

  assert.equal(updates, 1);
});

test('hardens HTML assets with a strict script policy', async () => {
  const response = await worker.fetch(new Request('https://bayna.example/'), {
    ASSETS: {
      async fetch() {
        return new Response('<!doctype html><title>BAYNA</title>', {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          },
        });
      },
    },
  });

  const policy = response.headers.get('Content-Security-Policy') || '';
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
  assert.match(policy, /script-src 'self'/);
  assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('adds security headers without overriding static asset caching', async () => {
  const response = await worker.fetch(new Request('https://bayna.example/style.css'), {
    ASSETS: {
      async fetch() {
        return new Response('body { color: white; }', {
          headers: {
            'Content-Type': 'text/css; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
          },
        });
      },
    },
  });

  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
});

test('returns the read-through cursor with incremental messages', async () => {
  const queries = [];
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            queries.push({ sql, values });
            return {
              async first() {
                if (sql.includes('FROM sessions s JOIN users u')) {
                  return { id: 'user-1', username: 'omar', public_id: 'BY-123456', created_at: 1, last_seen_at: Date.now() };
                }
                if (sql.includes('FROM pairs')) {
                  return { id: 'main', user_a: 'user-1', user_b: 'user-2', created_at: 1 };
                }
                if (sql.includes('MAX(seq)')) return { read_through_seq: 8 };
                return null;
              },
              async all() {
                if (sql.includes('m.seq > ?')) {
                  return { results: [{ seq: 11, id: 'message-11', sender_id: 'user-2', sender_username: 'friend', kind: 'text', body: 'hello', created_at: 11, read_at: null }] };
                }
                return { results: [] };
              },
              async run() { return { success: true }; },
            };
          },
        };
      },
    },
  };
  const request = new Request('https://bayna.example/api/messages?after=10', {
    headers: { Cookie: `__Host-bayna_session=${'c'.repeat(43)}` },
  });

  const response = await worker.fetch(request, env);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.messages.length, 1);
  assert.equal(data.messages[0].seq, 11);
  assert.equal(data.readThroughSeq, 8);
  assert.ok(queries.some(({ sql, values }) => sql.includes('m.seq > ?') && values[0] === 10));
});

test('rejects image uploads whose file signature conflicts with the declared MIME type', async () => {
  let mediaWrites = 0;
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() {
                if (sql.includes('FROM sessions s JOIN users u')) {
                  return { id: 'user-1', username: 'omar', public_id: 'BY-123456', created_at: 1, last_seen_at: Date.now() };
                }
                if (sql.includes('FROM pairs')) return { id: 'main', user_a: 'user-1', user_b: 'user-2', created_at: 1 };
                return null;
              },
              async run() { return { success: true, meta: { changes: 1 } }; },
            };
          },
        };
      },
    },
    MEDIA: {
      async put() { mediaWrites += 1; },
    },
  };
  const form = new FormData();
  form.append('image', new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], 'fake.png', { type: 'image/png' }));
  const request = new Request('https://bayna.example/api/media', {
    method: 'POST',
    headers: {
      Cookie: `__Host-bayna_session=${'d'.repeat(43)}`,
      Origin: 'https://bayna.example',
    },
    body: form,
  });

  const response = await worker.fetch(request, env);

  assert.equal(response.status, 415);
  assert.equal(mediaWrites, 0);
});


test('recognizes the declared signatures of supported raster formats', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const gif = new TextEncoder().encode('GIF89a');

  assert.equal(matchesImageSignature('image/png', png), true);
  assert.equal(matchesImageSignature('image/jpeg', jpeg), true);
  assert.equal(matchesImageSignature('image/webp', webp), true);
  assert.equal(matchesImageSignature('image/gif', gif), true);
  assert.equal(matchesImageSignature('image/svg+xml', png), false);
  assert.equal(matchesImageSignature('image/png', jpeg), false);
  assert.equal(matchesImageSignature('image/webp', gif), false);
});
