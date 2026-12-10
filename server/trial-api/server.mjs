import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import mysql from 'mysql2/promise';

const apiPort = Number(process.env.MAINTENANCE_API_PORT || 8088);
const browserOrigin = process.env.MAINTENANCE_TRIAL_WEB_ORIGIN || 'http://127.0.0.1:5173';
const cookieFlags = '; Path=/api/; HttpOnly; SameSite=Strict' + (browserOrigin.startsWith('https://') ? '; Secure' : '');
const password = process.env.MAINTENANCE_DB_PASSWORD;
const adminToken = process.env.MAINTENANCE_TRIAL_ADMIN_TOKEN;
if (!password || !adminToken || adminToken.length < 32) {
  throw new Error('Set MAINTENANCE_DB_PASSWORD and MAINTENANCE_TRIAL_ADMIN_TOKEN (at least 32 characters).');
}
// Optional password the owner chose for the superadmin sign-in page.
const adminPassword = process.env.MAINTENANCE_SUPERADMIN_PASSWORD || '';
if (adminPassword && adminPassword.length < 12) {
  throw new Error('MAINTENANCE_SUPERADMIN_PASSWORD needs at least 12 characters.');
}

const db = mysql.createPool({
  host: '127.0.0.1',
  port: Number(process.env.MAINTENANCE_DB_PORT || 3306),
  database: 'maintenance_trial_dev',
  user: 'maintenance_app_dev',
  password,
  // The development database connection is restricted to loopback.
  allowPublicKeyRetrieval: true,
  charset: 'utf8mb4',
  timezone: 'Z',
  supportBigNumbers: true,
  bigNumberStrings: true,
  connectionLimit: 5,
});

const cookieName = 'maintenance_trial_session';
const hexToken = /^[0-9a-f]{64}$/;
const hash = (value) => createHash('sha256').update(value).digest();
const newToken = () => randomBytes(32).toString('hex');

class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

async function query(connection, sql, values = []) {
  const [result] = await connection.execute(sql, values);
  return result;
}

async function transaction(callback) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      connection.destroy();
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function jsonBody(request, maxSize = 4096) {
  const type = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new ApiError(415, 'json_required');
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxSize) {
      request.resume();
      throw new ApiError(413, 'body_too_large');
    }
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'invalid_json');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'invalid_json');
  }
  return body;
}

function sessionHash(request) {
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + '='));
  const token = cookie?.slice(cookieName.length + 1);
  return token && hexToken.test(token) ? hash(token) : null;
}

function trialExpiration(now) {
  const bangkokOffset = 7 * 60 * 60 * 1000;
  const day = new Date(now.getTime() + bangkokOffset);
  for (let weekdays = 0; weekdays < 7;) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) weekdays++;
  }
  return new Date(day.getTime() - bangkokOffset);
}

async function event(connection, keyId, type, actor) {
  await query(connection, 'INSERT INTO trial_events (trial_key_id, event_type, actor) VALUES (?, ?, ?)',
    [keyId, type, actor]);
}

const adminCookie = 'maintenance_trial_admin';
const adminSessionMs = 8 * 60 * 60 * 1000;
// Token hash -> expiry. Held in memory, so restarting the API signs the admin out.
const adminSessions = new Map();

function adminSessionKey(request) {
  const token = request.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(adminCookie + '='))?.slice(adminCookie.length + 1);
  return token && hexToken.test(token) ? hash(token).toString('hex') : null;
}

function requireAdmin(request) {
  const actual = hash(request.headers.authorization ?? '');
  const key = adminSessionKey(request);
  if (!timingSafeEqual(actual, hash('Bearer ' + adminToken))
    && !(key && adminSessions.get(key) > Date.now())) {
    throw new ApiError(401, 'admin_authorization_required');
  }
}

// A short password can be guessed, so wrong tries are limited. One counter: every caller is this machine.
const ADMIN_MAX_FAILURES = 5;
const ADMIN_LOCK_MS = 5 * 60 * 1000;
let adminFailures = 0;
let adminLockedUntil = 0;

async function adminLogin(request) {
  const { email, password } = await jsonBody(request);
  if (Date.now() < adminLockedUntil) throw new ApiError(429, 'too_many_attempts');
  const matches = email === 'superadmin@fixflow.demo' && typeof password === 'string'
    && [adminPassword, adminToken].some((secret) => secret && timingSafeEqual(hash(password), hash(secret)));
  if (!matches) {
    adminFailures += 1;
    if (adminFailures >= ADMIN_MAX_FAILURES) {
      adminFailures = 0;
      adminLockedUntil = Date.now() + ADMIN_LOCK_MS;
    }
    throw new ApiError(401, 'invalid_admin_credentials');
  }
  adminFailures = 0;
  for (const [key, expires] of adminSessions) {
    if (expires <= Date.now()) adminSessions.delete(key);
  }
  const token = newToken();
  adminSessions.set(hash(token).toString('hex'), Date.now() + adminSessionMs);
  return {
    status: 200,
    headers: { 'Set-Cookie': adminCookie + '=' + token + cookieFlags + '; Max-Age=' + adminSessionMs / 1000 },
    body: { email },
  };
}

async function adminSession(request) {
  requireAdmin(request);
  return { status: 200, body: { email: 'superadmin@fixflow.demo' } };
}

async function adminLogout(request) {
  await jsonBody(request);
  adminSessions.delete(adminSessionKey(request));
  return {
    status: 200,
    headers: { 'Set-Cookie': adminCookie + '=' + cookieFlags + '; Max-Age=0' },
    body: {},
  };
}

async function organizations(request) {
  requireAdmin(request);
  const rows = await query(db,
    `SELECT org.id, org.name, org.email, trial.id IS NOT NULL AS has_key,
       trial.issued_at, trial.activated_at, trial.expires_at, trial.paused_at
     FROM organizations AS org
     LEFT JOIN trial_keys AS trial ON trial.current_organization_id = org.id
     ORDER BY org.name, org.id`);
  const organizations = rows.map((row) => ({
    ...row,
    id: String(row.id),
    has_key: Number(row.has_key) !== 0,
  }));
  return { status: 200, body: { organizations } };
}

async function adminUsers(request) {
  requireAdmin(request);
  const accounts = await query(db, `SELECT org.id, org.name, org.email,
      CASE WHEN trial.paused_at IS NOT NULL THEN 'suspended'
        WHEN trial.expires_at > UTC_TIMESTAMP(6) THEN 'active' ELSE 'inactive' END AS status,
      IF(trial.paused_at IS NULL AND trial.expires_at > UTC_TIMESTAMP(6), live.role, NULL) AS role,
      (SELECT MAX(ev.created_at) FROM trial_keys history
        JOIN trial_events ev ON ev.trial_key_id = history.id
        WHERE history.organization_id = org.id AND ev.event_type IN ('signed_in', 'transferred')) AS lastLogin
    FROM organizations org LEFT JOIN trial_keys trial ON trial.current_organization_id = org.id
    LEFT JOIN trial_sessions live ON live.current_trial_key_id = trial.id ORDER BY org.id DESC`);
  return { status: 200, body: { accounts } };
}

function addWeekdays(from, days) {
  const bangkokOffset = 7 * 60 * 60 * 1000;
  const day = new Date(from.getTime() + bangkokOffset);
  for (let added = 0; added < days;) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) added++;
  }
  return new Date(day.getTime() - bangkokOffset);
}

const keyActions = { pause: 'paused', resume: 'resumed', extend: 'renewed', end: 'renewed', revoke: 'revoked', reissue: 'issued' };

async function changeAdminUserStatus(request) {
  requireAdmin(request);
  const { id, action, days } = await jsonBody(request);
  if (typeof id !== 'string' || !databaseId.test(id) || !Object.hasOwn(keyActions, action)
    || (action === 'extend' && (!Number.isInteger(days) || days < 1 || days > 365))) {
    throw new ApiError(400, 'invalid_trial_account_change');
  }
  const body = await transaction(async (connection) => {
    const [org] = await query(connection, 'SELECT id FROM organizations WHERE id = ? FOR UPDATE', [id]);
    if (!org) throw new ApiError(404, 'trial_account_not_found');
    const [trial] = await query(connection,
      'SELECT id, activated_at, expires_at, paused_at FROM trial_keys WHERE current_organization_id = ? FOR UPDATE', [id]);
    if (!trial) throw new ApiError(409, 'trial_account_status_conflict');
    let changed;
    let key;
    if (action === 'reissue') {
      // Only the hash is stored, so a lost key is replaced; the trial dates stay as they are.
      key = newToken();
      changed = await query(connection, 'UPDATE trial_keys SET key_hash = ? WHERE id = ? AND revoked_at IS NULL',
        [hash(key), trial.id]);
    } else if (action === 'pause') {
      changed = await query(connection, `UPDATE trial_keys SET paused_at = UTC_TIMESTAMP(6),
        paused_remaining_ms = GREATEST(1, TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(6), expires_at) DIV 1000)
        WHERE id = ? AND paused_at IS NULL AND expires_at > UTC_TIMESTAMP(6)`, [trial.id]);
    } else if (action === 'resume') {
      changed = await query(connection, `UPDATE trial_keys
        SET expires_at = TIMESTAMPADD(MICROSECOND, paused_remaining_ms * 1000, UTC_TIMESTAMP(6)),
            paused_at = NULL, paused_remaining_ms = NULL
        WHERE id = ? AND paused_at IS NOT NULL AND paused_remaining_ms > 0`, [trial.id]);
    } else if (action === 'revoke') {
      changed = await query(connection, 'UPDATE trial_keys SET revoked_at = UTC_TIMESTAMP(6) WHERE id = ?', [trial.id]);
    } else {
      // A key that was never used has no expiry to move.
      if (!trial.activated_at || trial.paused_at) throw new ApiError(409, 'trial_account_status_conflict');
      const now = new Date();
      const expires = action === 'end' ? now : addWeekdays(trial.expires_at > now ? trial.expires_at : now, days);
      changed = await query(connection, 'UPDATE trial_keys SET expires_at = ? WHERE id = ?', [expires, trial.id]);
    }
    if (!changed.affectedRows) throw new ApiError(409, 'trial_account_status_conflict');
    if (['pause', 'end', 'revoke', 'reissue'].includes(action)) {
      await query(connection, 'UPDATE trial_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE current_trial_key_id = ?', [trial.id]);
    }
    await event(connection, trial.id, keyActions[action], 'local-admin');
    return key ? { key } : {};
  });
  return { status: 200, body };
}

async function adminAudit(request) {
  requireAdmin(request);
  const keys = await query(db, `SELECT ev.id, ev.actor, ev.event_type, ev.created_at, org.name
      FROM trial_events AS ev
      JOIN trial_keys AS trial ON trial.id = ev.trial_key_id
      JOIN organizations AS org ON org.id = trial.organization_id
      ORDER BY ev.created_at DESC, ev.id DESC LIMIT 200`);
  return { status: 200, body: { keys: keys.map((row) => ({ ...row, id: String(row.id) })) } };
}

async function issueKey(request) {
  requireAdmin(request);
  const { organization_id: id, email: rawEmail, company } = await jsonBody(request);
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  if (rawEmail !== undefined) {
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || (company !== undefined && (typeof company !== 'string' || company.trim().length > 200))) {
      throw new ApiError(400, 'invalid_organization_email');
    }
  } else if (!Number.isSafeInteger(id) || id < 1) {
    throw new ApiError(400, 'invalid_organization_id');
  }

  const body = await transaction(async (connection) => {
    if (email) {
      await query(connection,
        'INSERT INTO organizations (email, name) VALUES (?, ?) ON DUPLICATE KEY UPDATE id = organizations.id',
        [email, company?.trim() || email.slice(0, 200)]);
    }
    const [org] = email
      ? await query(connection, 'SELECT id, email FROM organizations WHERE email = ? FOR UPDATE', [email])
      : await query(connection, 'SELECT id, email FROM organizations WHERE id = ? FOR UPDATE', [id]);
    if (!org) throw new ApiError(404, 'organization_not_found');
    const [existing] = await query(connection, 'SELECT id FROM trial_keys WHERE current_organization_id = ?', [org.id]);
    if (existing) throw new ApiError(409, 'organization_already_has_key');

    const key = newToken();
    const result = await query(connection, 'INSERT INTO trial_keys (organization_id, key_hash) VALUES (?, ?)',
      [org.id, hash(key)]);
    await event(connection, result.insertId, 'issued', 'local-admin');
    return { email: org.email, key };
  });
  return { status: 201, body };
}

async function login(request) {
  const { email, key: rawKey, transfer = false } = await jsonBody(request);
  const key = typeof rawKey === 'string' ? rawKey.trim().toLowerCase() : rawKey;
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    || typeof key !== 'string' || !hexToken.test(key) || typeof transfer !== 'boolean') {
    throw new ApiError(400, 'invalid_login_request');
  }

  const keyHash = hash(key);
  const [candidate] = await query(db, 'SELECT organization_id FROM trial_keys WHERE key_hash = ?', [keyHash]);
  if (!candidate) throw new ApiError(401, 'invalid_credentials');

  const result = await transaction(async (connection) => {
    const [org] = await query(connection, 'SELECT id, email FROM organizations WHERE id = ? AND email = ? FOR UPDATE',
      [candidate.organization_id, email.trim()]);
    if (!org) throw new ApiError(401, 'invalid_credentials');

    const [trial] = await query(connection,
      'SELECT id, activated_at, expires_at, paused_at, revoked_at FROM trial_keys WHERE organization_id = ? AND key_hash = ?',
      [org.id, keyHash]);
    if (!trial || trial.revoked_at || trial.paused_at) throw new ApiError(401, 'trial_unavailable');

    const now = new Date();
    const expires = trial.expires_at ?? trialExpiration(now);
    if (expires <= now) throw new ApiError(401, 'trial_expired');

    const [active] = await query(connection, 'SELECT id, token_hash, role FROM trial_sessions WHERE current_trial_key_id = ?',
      [trial.id]);
    if (active && !transfer) {
      const currentHash = sessionHash(request);
      if (currentHash && timingSafeEqual(active.token_hash, currentHash)) return { expires };
      throw new ApiError(409, 'transfer_required');
    }

    if (!trial.activated_at) {
      await query(connection, 'UPDATE trial_keys SET activated_at = ?, expires_at = ? WHERE id = ?', [now, expires, trial.id]);
      await event(connection, trial.id, 'activated', org.email);
    }
    if (active) {
      await query(connection, 'UPDATE trial_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE id = ?', [active.id]);
    }
    const token = newToken();
    await query(connection, 'INSERT INTO trial_sessions (trial_key_id, token_hash, role) VALUES (?, ?, ?)',
      [trial.id, hash(token), active?.role ?? null]);
    await event(connection, trial.id, active ? 'transferred' : 'signed_in', org.email);
    return { expires, token };
  });

  const headers = result.token ? {
    'Set-Cookie': cookieName + '=' + result.token + cookieFlags + '; Expires=' + result.expires.toUTCString(),
  } : {};
  return { status: 200, headers, body: { expires_at: result.expires.toISOString() } };
}

function requireSessionHash(request) {
  const tokenHash = sessionHash(request);
  if (!tokenHash) throw new ApiError(401, 'session_required');
  return tokenHash;
}

const trialSessionJoin = `FROM trial_sessions AS session
  JOIN trial_keys AS trial ON trial.id = session.trial_key_id`;
const activeSessionFilter = `WHERE session.token_hash = ? AND session.revoked_at IS NULL
  AND trial.revoked_at IS NULL AND trial.paused_at IS NULL AND trial.expires_at > UTC_TIMESTAMP(6)`;
const trialRoles = ['requester', 'technician', 'admin', 'pm', 'executive'];

const databaseId = /^[1-9][0-9]{0,19}$/;

async function session(request) {
  const [row] = await query(db,
    `SELECT org.name, org.email, trial.expires_at, session.role
     ${trialSessionJoin}
     JOIN organizations AS org ON org.id = trial.organization_id
     ${activeSessionFilter}`,
    [requireSessionHash(request)]);
  if (!row) throw new ApiError(401, 'session_unavailable');
  return { status: 200, body: { ...row, allowed_roles: trialRoles } };
}

async function selectRole(request) {
  return mutateSession(request, async (connection, org, body, active) => {
    const { role } = body;
    if (!trialRoles.includes(role)) throw new ApiError(403, 'role_not_allowed');
    if (active.role !== role) {
      await query(connection, 'UPDATE trial_sessions SET role = ? WHERE id = ?', [role, active.id]);
    }
    return { status: 200, body: { role } };
  });
}

// Runs a change under the signed-in trial session, locked against a sign-in from elsewhere.
async function mutateSession(request, mutate) {
  const tokenHash = requireSessionHash(request);
  const body = await jsonBody(request);
  const [candidate] = await query(db,
    `SELECT trial.organization_id ${trialSessionJoin} ${activeSessionFilter}`, [tokenHash]);
  if (!candidate) throw new ApiError(401, 'session_unavailable');

  return transaction(async (connection) => {
    // Login transfers take this same lock before replacing the active session.
    const [org] = await query(connection, 'SELECT id, email FROM organizations WHERE id = ? FOR UPDATE',
      [candidate.organization_id]);
    if (!org) throw new ApiError(401, 'session_unavailable');
    const [active] = await query(connection,
      `SELECT session.id, session.role, trial.id AS trial_key_id ${trialSessionJoin} ${activeSessionFilter}
       AND trial.organization_id = ? FOR UPDATE`, [tokenHash, org.id]);
    if (!active) throw new ApiError(401, 'session_unavailable');
    return mutate(connection, org, body, active);
  });
}

async function logout(request) {
  const result = {
    status: 200,
    headers: { 'Set-Cookie': cookieName + '=' + cookieFlags + '; Max-Age=0' },
    body: {},
  };
  try {
    return await mutateSession(request, async (connection, org, body, active) => {
      await query(connection, 'UPDATE trial_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE id = ?', [active.id]);
      await event(connection, active.trial_key_id, 'signed_out', org.email);
      return result;
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return result;
    throw error;
  }
}

const routes = new Map([
  ['/api/admin/users', ['GET', adminUsers]],
  ['/api/admin/users/status', ['POST', changeAdminUserStatus]],
  ['/api/admin/audit', ['GET', adminAudit]],
  ['/api/admin-login', ['POST', adminLogin]],
  ['/api/admin-session', ['GET', adminSession]],
  ['/api/admin-logout', ['POST', adminLogout]],
  ['/api/organizations', ['GET', organizations]],
  ['/api/issue-key', ['POST', issueKey]],
  ['/api/login', ['POST', login]],
  ['/api/logout', ['POST', logout]],
  ['/api/session', ['GET', session]],
  ['/api/session/role', ['POST', selectRole]],
]);

const server = createServer(async (request, response) => {
  function send(status, body, headers = {}) {
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    });
    response.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
  }

  try {
    const origin = 'http://127.0.0.1:' + apiPort;
    if (request.headers.host !== '127.0.0.1:' + apiPort
      || (request.headers.origin && ![origin, browserOrigin].includes(request.headers.origin))) {
      throw new ApiError(403, 'local_origin_required');
    }
    const url = new URL(request.url, origin);
    const route = routes.get(url.pathname.replace(/\.php$/, ''));
    if (!route) throw new ApiError(404, 'not_found');
    const [method, handler] = route;
    if (request.method !== method) {
      send(405, { error: 'method_not_allowed' }, { Allow: method });
      return;
    }

    const result = await handler(request, url);
    send(result.status, result.body, result.headers);
  } catch (error) {
    if (error instanceof ApiError) {
      send(error.status, { error: error.message });
      return;
    }
    console.error('Maintenance trial API failure:', error.code ?? error.name);
    send(503, { error: 'database_unavailable' });
  }
});

server.listen(apiPort, '127.0.0.1', () => {
  console.log('Maintenance trial API listening on http://127.0.0.1:' + apiPort);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => void db.end()));
}
