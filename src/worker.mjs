const SESSION_COOKIE = '__Host-bayna_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const PASSWORD_ITERATIONS = 310_000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,23}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeUsername(value) {
  if (typeof value !== 'string') return null;
  const username = value.trim().toLowerCase();
  return USERNAME_PATTERN.test(username) ? username : null;
}

export function isValidPassword(value) {
  return typeof value === 'string' && value.length >= 10 && value.length <= 128 && value.trim().length > 0;
}

export function isAllowedImage(type, size) {
  return ALLOWED_IMAGE_TYPES.has(String(type || '').toLowerCase())
    && Number.isInteger(size)
    && size > 0
    && size <= MAX_IMAGE_BYTES;
}

export function matchesImageSignature(type, input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || []);
  const mime = String(type || '').toLowerCase();
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/png') {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return signature.every((byte, index) => bytes[index] === byte);
  }
  if (mime === 'image/webp') {
    return bytes.length >= 12
      && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF'
      && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP';
  }
  if (mime === 'image/gif') {
    const signature = String.fromCharCode(...bytes.subarray(0, 6));
    return signature === 'GIF87a' || signature === 'GIF89a';
  }
  return false;
}

export function constantTimeEqual(a, b) {
  const left = new TextEncoder().encode(String(a ?? ''));
  const right = new TextEncoder().encode(String(b ?? ''));
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    difference |= (left[i] || 0) ^ (right[i] || 0);
  }
  return difference === 0;
}

export function isValidMediaId(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value) {
  const normalized = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const result = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) result[i] = binary.charCodeAt(i);
  return result;
}

function randomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

function randomId() {
  return crypto.randomUUID();
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return bytesToBase64Url(new Uint8Array(digest));
}

async function createPasswordHash(password) {
  const salt = randomBytes(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' }, key, 256);
  return { salt: bytesToBase64Url(salt), hash: bytesToBase64Url(new Uint8Array(bits)) };
}

async function verifyPassword(password, saltValue, expectedHash) {
  const salt = base64UrlToBytes(saltValue);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' }, key, 256);
  return constantTimeEqual(bytesToBase64Url(new Uint8Array(bits)), expectedHash);
}

function cookieValue(request, name) {
  const cookieHeader = request.headers.get('Cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

function securityHeaders() {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}

function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    ...securityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

function secureAssetResponse(response) {
  const headers = new Headers(response.headers);
  const defaults = securityHeaders();
  for (const [name, value] of Object.entries(defaults)) {
    if (name !== 'Cache-Control') headers.set(name, value);
  }
  const contentType = headers.get('Content-Type') || '';
  if (contentType.toLowerCase().includes('text/html')) headers.set('Cache-Control', 'no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function setSessionCookie(response, token) {
  const headers = new Headers(response.headers);
  headers.append('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; Secure; HttpOnly; SameSite=Lax`);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function clearSessionCookie(response) {
  const headers = new Headers(response.headers);
  headers.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function isSameOriginMutation(request) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (origin && origin !== url.origin) return false;
  if (fetchSite === 'cross-site') return false;
  return true;
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function createSession(env, userId) {
  const token = bytesToBase64Url(randomBytes(32));
  const tokenHash = await sha256(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_SECONDS * 1000;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, userId, now, expiresAt).run();
  return token;
}

async function getSessionUser(request, env) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token || token.length < 30) return null;
  const tokenHash = await sha256(token);
  const now = Date.now();
  const row = await env.DB.prepare(`
    SELECT u.id, u.username, u.public_id, u.created_at, u.last_seen_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
    LIMIT 1
  `).bind(tokenHash, now).first();
  if (!row) return null;
  if (now - Number(row.last_seen_at || 0) >= 15_000) {
    await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, row.id).run();
  }
  return row;
}

async function accountCount(env) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first();
  return Number(row?.total || 0);
}

async function makeUniquePublicId(env) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const random = new Uint32Array(1);
    crypto.getRandomValues(random);
    const digits = String(random[0] % 1_000_000).padStart(6, '0');
    const id = `BY-${digits}`;
    const exists = await env.DB.prepare('SELECT id FROM users WHERE public_id = ?').bind(id).first();
    if (!exists) return id;
  }
  throw new Error('Could not allocate public account ID');
}

async function handleRegister(request, env) {
  if (!isSameOriginMutation(request)) return json({ error: 'الطلب غير مسموح.' }, 403);
  const body = await readJson(request);
  if (!body) return json({ error: 'بيانات التسجيل غير صالحة.' }, 400);
  const username = normalizeUsername(body.username);
  const password = body.password;
  const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
  if (!username) return json({ error: 'اسم المستخدم لازم يكون 3–24 حرفًا إنجليزيًا أو رقمًا، ومسموح . _ -' }, 400);
  if (!isValidPassword(password)) return json({ error: 'كلمة المرور لازم تكون 10 أحرف على الأقل.' }, 400);
  if (!env.INVITE_CODE || !constantTimeEqual(inviteCode, env.INVITE_CODE)) return json({ error: 'كود الدعوة غير صحيح.' }, 403);

  const existing = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
  if (existing) return json({ error: 'اسم المستخدم مستخدم بالفعل.' }, 409);
  const passwordData = await createPasswordHash(password);
  const id = randomId();
  const publicId = await makeUniquePublicId(env);
  const now = Date.now();
  const inserted = await env.DB.prepare(`
    INSERT INTO users (id, username, public_id, password_hash, password_salt, created_at, last_seen_at)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM users) < 2
  `).bind(id, username, publicId, passwordData.hash, passwordData.salt, now, now).run();
  if (Number(inserted?.meta?.changes || 0) !== 1) {
    const count = await accountCount(env);
    return json({ error: count >= 2 ? 'اكتمل عدد الحسابات المسموح به. هذه المساحة مخصصة لشخصين فقط.' : 'تعذر إنشاء الحساب. جرّب اسم مستخدم آخر.' }, 409);
  }
  const token = await createSession(env, id);
  const response = json({ ok: true, user: { id, username, publicId, createdAt: now } }, 201);
  return setSessionCookie(response, token);
}

async function recordLoginFailure(env, username) {
  const now = Date.now();
  await env.DB.prepare(`
    INSERT INTO login_attempts (username, attempts, window_started_at, locked_until)
    VALUES (?, 1, ?, 0)
    ON CONFLICT(username) DO UPDATE SET
      attempts = CASE WHEN ? - window_started_at > 900000 THEN 1 ELSE attempts + 1 END,
      window_started_at = CASE WHEN ? - window_started_at > 900000 THEN ? ELSE window_started_at END,
      locked_until = CASE
        WHEN (CASE WHEN ? - window_started_at > 900000 THEN 1 ELSE attempts + 1 END) >= 6 THEN ? + 900000
        ELSE locked_until
      END
  `).bind(username, now, now, now, now, now, now).run();
}

async function handleLogin(request, env) {
  if (!isSameOriginMutation(request)) return json({ error: 'الطلب غير مسموح.' }, 403);
  const body = await readJson(request);
  if (!body) return json({ error: 'بيانات الدخول غير صالحة.' }, 400);
  const username = normalizeUsername(body.username);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || password.length > 128 || !password) return json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' }, 400);

  const now = Date.now();
  const attempt = await env.DB.prepare('SELECT locked_until FROM login_attempts WHERE username = ?').bind(username).first();
  if (Number(attempt?.locked_until || 0) > now) return json({ error: 'تم إيقاف المحاولات مؤقتًا. جرّب بعد 15 دقيقة.' }, 429);

  const user = await env.DB.prepare('SELECT id, username, public_id, password_hash, password_salt, created_at FROM users WHERE username = ?').bind(username).first();
  let valid = false;
  if (user) {
    valid = await verifyPassword(password, user.password_salt, user.password_hash);
  } else {
    await verifyPassword(password, 'AAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  }
  if (!valid) {
    await recordLoginFailure(env, username);
    return json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' }, 401);
  }
  await env.DB.prepare('DELETE FROM login_attempts WHERE username = ?').bind(username).run();
  await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, user.id).run();
  const token = await createSession(env, user.id);
  const response = json({ ok: true, user: { id: user.id, username: user.username, publicId: user.public_id, createdAt: user.created_at } });
  return setSessionCookie(response, token);
}

async function handleLogout(request, env) {
  if (!isSameOriginMutation(request)) return json({ error: 'الطلب غير مسموح.' }, 403);
  const token = cookieValue(request, SESSION_COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return clearSessionCookie(json({ ok: true }));
}

async function getActivePair(env, userId) {
  return env.DB.prepare(`
    SELECT id, user_a, user_b, created_at FROM pairs
    WHERE id = 'main' AND status = 'active' AND (user_a = ? OR user_b = ?)
    LIMIT 1
  `).bind(userId, userId).first();
}

async function handlePairStatus(env, user) {
  const pair = await getActivePair(env, user.id);
  if (pair) {
    const partnerId = pair.user_a === user.id ? pair.user_b : pair.user_a;
    const partner = await env.DB.prepare('SELECT id, username, public_id, last_seen_at FROM users WHERE id = ?').bind(partnerId).first();
    return json({
      paired: true,
      pair: { id: pair.id, createdAt: pair.created_at },
      partner: partner ? {
        username: partner.username,
        publicId: partner.public_id,
        online: Number(partner.last_seen_at || 0) > Date.now() - 45_000,
        lastSeenAt: partner.last_seen_at,
      } : null,
      incoming: [],
      outgoing: [],
    });
  }
  const incoming = await env.DB.prepare(`
    SELECT r.id, r.created_at, u.username, u.public_id
    FROM pair_requests r JOIN users u ON u.id = r.from_user_id
    WHERE r.to_user_id = ? AND r.status = 'pending' ORDER BY r.created_at DESC LIMIT 10
  `).bind(user.id).all();
  const outgoing = await env.DB.prepare(`
    SELECT r.id, r.created_at, u.username, u.public_id
    FROM pair_requests r JOIN users u ON u.id = r.to_user_id
    WHERE r.from_user_id = ? AND r.status = 'pending' ORDER BY r.created_at DESC LIMIT 10
  `).bind(user.id).all();
  return json({ paired: false, partner: null, incoming: incoming.results || [], outgoing: outgoing.results || [] });
}

async function handlePairRequest(request, env, user) {
  if (!isSameOriginMutation(request)) return json({ error: 'الطلب غير مسموح.' }, 403);
  const body = await readJson(request);
  const targetId = typeof body?.friendId === 'string' ? body.friendId.trim().toUpperCase() : '';
  if (!/^BY-\d{6}$/.test(targetId)) return json({ error: 'اكتب معرّف الصديق بالشكل الصحيح.' }, 400);
  if (await getActivePair(env, user.id)) return json({ error: 'أنت مرتبط بمحادثة بالفعل.' }, 409);
  const other = await env.DB.prepare('SELECT id, public_id FROM users WHERE public_id = ?').bind(targetId).first();
  if (!other) return json({ error: 'لم نعثر على حساب بهذا المعرّف.' }, 404);
  if (other.id === user.id) return json({ error: 'ما بتقدر ترسل طلب لنفسك.' }, 400);
  if (await accountCount(env) !== 2) return json({ error: 'لازم يتم إنشاء الحسابين أولاً قبل الربط.' }, 409);
  const existingPair = await env.DB.prepare("SELECT id FROM pairs WHERE id = 'main' AND status = 'active'").first();
  if (existingPair) return json({ error: 'المحادثة الخاصة مرتبطة بالفعل.' }, 409);
  const now = Date.now();
  const requestId = randomId();
  await env.DB.prepare(`
    INSERT INTO pair_requests (id, from_user_id, to_user_id, status, created_at, updated_at)
    VALUES (?, ?, ?, 'pending', ?, ?)
    ON CONFLICT(from_user_id, to_user_id) DO UPDATE SET
      id = excluded.id, status = 'pending', created_at = excluded.created_at, updated_at = excluded.updated_at
  `).bind(requestId, user.id, other.id, now, now).run();
  return json({ ok: true, message: 'تم إرسال طلب الارتباط.' }, 201);
}

async function handlePairRespond(request, env, user) {
  if (!isSameOriginMutation(request)) return json({ error: 'الطلب غير مسموح.' }, 403);
  const body = await readJson(request);
  const requestId = typeof body?.requestId === 'string' ? body.requestId : '';
  const action = body?.action;
  if (!isValidMediaId(requestId) || !['accept', 'reject'].includes(action)) return json({ error: 'طلب غير صالح.' }, 400);
  const invite = await env.DB.prepare(`
    SELECT id, from_user_id, to_user_id FROM pair_requests
    WHERE id = ? AND to_user_id = ? AND status = 'pending' LIMIT 1
  `).bind(requestId, user.id).first();
  if (!invite) return json({ error: 'طلب الارتباط غير موجود أو تمت معالجته.' }, 404);
  const now = Date.now();
  if (action === 'reject') {
    await env.DB.prepare("UPDATE pair_requests SET status = 'rejected', updated_at = ? WHERE id = ?").bind(now, requestId).run();
    return json({ ok: true, status: 'rejected' });
  }
  if (await accountCount(env) !== 2) return json({ error: 'لا يمكن فتح المحادثة قبل اكتمال الحسابين.' }, 409);
  const active = await env.DB.prepare("SELECT id FROM pairs WHERE id = 'main' AND status = 'active'").first();
  if (active) return json({ error: 'تم إنشاء المحادثة بالفعل.' }, 409);
  await env.DB.prepare("INSERT OR IGNORE INTO pairs (id, user_a, user_b, status, created_at) VALUES ('main', ?, ?, 'active', ?)")
    .bind(invite.from_user_id, invite.to_user_id, now).run();
  await env.DB.prepare("UPDATE pair_requests SET status = 'accepted', updated_at = ? WHERE id = ?").bind(now, requestId).run();
  return json({ ok: true, status: 'accepted' });
}

function serializeMessage(row) {
  return {
    seq: row.seq,
    id: row.id,
    senderId: row.sender_id,
    senderUsername: row.sender_username,
    kind: row.kind,
    body: row.body,
    mediaId: row.media_key,
    mediaType: row.media_type,
    mediaSize: row.media_size,
    createdAt: row.created_at,
    readAt: row.read_at,
  };
}

async function handleMessages(request, env, user) {
  const pair = await getActivePair(env, user.id);
  if (!pair) return json({ error: 'المحادثة غير متاحة قبل قبول طلب الارتباط.' }, 403);
  const url = new URL(request.url);
  const hasCursor = url.searchParams.has('after');
  const rawCursor = url.searchParams.get('after');
  const parsedCursor = rawCursor === null ? 0 : Number(rawCursor);
  const after = Number.isSafeInteger(parsedCursor) && parsedCursor >= 0 ? parsedCursor : 0;
  let rows;
  if (hasCursor) {
    const result = await env.DB.prepare(`
      SELECT m.*, u.username AS sender_username FROM messages m
      JOIN users u ON u.id = m.sender_id
      WHERE m.pair_id = 'main' AND m.seq > ? ORDER BY m.seq ASC LIMIT 100
    `).bind(after).all();
    rows = result.results || [];
  } else {
    const result = await env.DB.prepare(`
      SELECT * FROM (
        SELECT m.*, u.username AS sender_username FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.pair_id = 'main' ORDER BY m.seq DESC LIMIT 50
      ) ORDER BY seq ASC
    `).all();
    rows = result.results || [];
  }
  await env.DB.prepare("UPDATE messages SET read_at = ? WHERE pair_id = 'main' AND sender_id <> ? AND read_at IS NULL")
    .bind(Date.now(), user.id).run();
  const receipt = await env.DB.prepare(`
    SELECT COALESCE(MAX(seq), 0) AS read_through_seq
    FROM messages
    WHERE pair_id = 'main' AND sender_id = ? AND read_at IS NOT NULL
  `).bind(user.id).first();
  return json({
    messages: rows.map(serializeMessage),
    readThroughSeq: Number(receipt?.read_through_seq || 0),
  });
}

async function handleSendText(request, env, user) {
  if (!isSameOriginMutation(request)) return json({ error: 'الطلب غير مسموح.' }, 403);
  const pair = await getActivePair(env, user.id);
  if (!pair) return json({ error: 'المحادثة غير متاحة.' }, 403);
  const body = await readJson(request);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return json({ error: 'اكتب رسالة أولاً.' }, 400);
  if (text.length > 4000) return json({ error: 'الرسالة أطول من الحد المسموح (4000 حرف).' }, 413);
  const now = Date.now();
  const recent = await env.DB.prepare('SELECT created_at FROM messages WHERE sender_id = ? ORDER BY seq DESC LIMIT 1').bind(user.id).first();
  if (recent && now - Number(recent.created_at) < 250) return json({ error: 'استنى لحظة قبل إرسال رسالة ثانية.' }, 429);
  const id = randomId();
  await env.DB.prepare(`
    INSERT INTO messages (id, pair_id, sender_id, kind, body, created_at)
    VALUES (?, 'main', ?, 'text', ?, ?)
  `).bind(id, user.id, text, now).run();
  return json({ ok: true, id, createdAt: now }, 201);
}

async function handleUploadImage(request, env, user) {
  if (!isSameOriginMutation(request)) return json({ error: 'الطلب غير مسموح.' }, 403);
  const pair = await getActivePair(env, user.id);
  if (!pair) return json({ error: 'المحادثة غير متاحة.' }, 403);
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > MAX_IMAGE_BYTES + 64 * 1024) return json({ error: 'حجم الصورة أكبر من 5 ميغابايت.' }, 413);
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: 'تعذر قراءة ملف الصورة.' }, 400);
  }
  const file = form.get('image');
  if (!file || typeof file.arrayBuffer !== 'function') return json({ error: 'ما وصلنا ملف صورة.' }, 400);
  if (!isAllowedImage(file.type, file.size)) return json({ error: 'الصيغة غير مدعومة أو حجم الصورة أكبر من 5 ميغابايت.' }, 415);
  const imageBytes = new Uint8Array(await file.arrayBuffer());
  if (!matchesImageSignature(file.type, imageBytes)) return json({ error: 'محتوى الصورة لا يطابق نوع الملف المعلن.' }, 415);
  const mediaId = randomId();
  const objectKey = `media/${mediaId}`;
  await env.MEDIA.put(objectKey, imageBytes, {
    httpMetadata: { contentType: file.type, cacheControl: 'private, no-store' },
    customMetadata: { pairId: 'main', ownerId: user.id },
  });
  const now = Date.now();
  try {
    await env.DB.prepare(`
      INSERT INTO messages (id, pair_id, sender_id, kind, media_key, media_type, media_size, created_at)
      VALUES (?, 'main', ?, 'image', ?, ?, ?, ?)
    `).bind(randomId(), user.id, mediaId, file.type, file.size, now).run();
  } catch (error) {
    await env.MEDIA.delete(objectKey);
    throw error;
  }
  return json({ ok: true, mediaId, createdAt: now }, 201);
}

async function handleGetMedia(request, env, user, mediaId) {
  if (!isValidMediaId(mediaId)) return new Response('Not found', { status: 404, headers: securityHeaders() });
  const pair = await getActivePair(env, user.id);
  if (!pair) return new Response('Not found', { status: 404, headers: securityHeaders() });
  const referenced = await env.DB.prepare("SELECT 1 AS found FROM messages WHERE pair_id = 'main' AND media_key = ? AND kind = 'image' LIMIT 1")
    .bind(mediaId).first();
  if (!referenced) return new Response('Not found', { status: 404, headers: securityHeaders() });
  const object = await env.MEDIA.get(`media/${mediaId}`);
  if (!object) return new Response('Not found', { status: 404, headers: securityHeaders() });
  const headers = new Headers(securityHeaders());
  headers.set('Content-Type', object.httpMetadata?.contentType || 'application/octet-stream');
  headers.set('Content-Length', String(object.size));
  headers.set('Cache-Control', 'private, no-store');
  return new Response(object.body, { headers });
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/api/health' && request.method === 'GET') {
    const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first();
    return json({ ok: true, service: 'bayna-private-chat', database: 'connected', accounts: Number(row?.total || 0), media: Boolean(env.MEDIA) });
  }
  if (url.pathname === '/api/auth/register' && request.method === 'POST') return handleRegister(request, env);
  if (url.pathname === '/api/auth/login' && request.method === 'POST') return handleLogin(request, env);
  if (url.pathname === '/api/auth/logout' && request.method === 'POST') return handleLogout(request, env);

  const user = await getSessionUser(request, env);
  if (!user) return json({ error: 'انتهت الجلسة أو لم تسجّل الدخول.' }, 401);

  if (url.pathname === '/api/me' && request.method === 'GET') {
    return json({ user: { id: user.id, username: user.username, publicId: user.public_id, createdAt: user.created_at } });
  }
  if (url.pathname === '/api/pair/status' && request.method === 'GET') return handlePairStatus(env, user);
  if (url.pathname === '/api/pair/request' && request.method === 'POST') return handlePairRequest(request, env, user);
  if (url.pathname === '/api/pair/respond' && request.method === 'POST') return handlePairRespond(request, env, user);
  if (url.pathname === '/api/messages' && request.method === 'GET') return handleMessages(request, env, user);
  if (url.pathname === '/api/messages' && request.method === 'POST') return handleSendText(request, env, user);
  if (url.pathname === '/api/media' && request.method === 'POST') return handleUploadImage(request, env, user);
  if (url.pathname.startsWith('/api/media/') && request.method === 'GET') {
    const mediaId = decodeURIComponent(url.pathname.slice('/api/media/'.length));
    return handleGetMedia(request, env, user, mediaId);
  }
  return json({ error: 'المسار غير موجود.' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env);
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: securityHeaders() });
      const assetResponse = await env.ASSETS.fetch(request);
      return secureAssetResponse(assetResponse);
    } catch (error) {
      console.error('BAYNA request failed:', error instanceof Error ? error.message : 'unknown error');
      if (url.pathname.startsWith('/api/')) return json({ error: 'صار خطأ داخلي. جرّب مرة ثانية.' }, 500);
      return new Response('Service unavailable', { status: 500, headers: securityHeaders() });
    }
  },
};

export { createPasswordHash, verifyPassword, cookieValue, getSessionUser };
