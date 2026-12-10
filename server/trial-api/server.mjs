import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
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

async function adminOverview(request) {
  requireAdmin(request);
  const [[orders], [accounts]] = await Promise.all([
    query(db, `SELECT COUNT(*) AS total, SUM(status = 'complete') AS completed,
      SUM(priority = 'critical') AS critical,
      SUM(status <> 'complete' AND created_at < UTC_TIMESTAMP(6) - INTERVAL 24 HOUR) AS overdue
      FROM work_orders`),
    query(db, `SELECT COUNT(*) AS total,
      SUM(trial.paused_at IS NULL AND trial.expires_at > UTC_TIMESTAMP(6)) AS active
      FROM organizations org LEFT JOIN trial_keys trial ON trial.current_organization_id = org.id`),
  ]);
  return { status: 200, body: {
    total: Number(orders.total), completed: Number(orders.completed),
    critical: Number(orders.critical), overdue: Number(orders.overdue),
    accounts: Number(accounts.total), active: Number(accounts.active),
  } };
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
  const [orders, keys] = await Promise.all([
    query(db, `SELECT ev.id, ev.actor, ev.event_type, ev.changes, ev.created_at, work.request_id, org.name
      FROM work_order_events AS ev
      JOIN work_orders AS work ON work.id = ev.work_order_id
      JOIN organizations AS org ON org.id = work.organization_id
      ORDER BY ev.created_at DESC, ev.id DESC LIMIT 200`),
    query(db, `SELECT ev.id, ev.actor, ev.event_type, ev.created_at, org.name
      FROM trial_events AS ev
      JOIN trial_keys AS trial ON trial.id = ev.trial_key_id
      JOIN organizations AS org ON org.id = trial.organization_id
      ORDER BY ev.created_at DESC, ev.id DESC LIMIT 200`),
  ]);
  return { status: 200, body: {
    work: orders.map((row) => ({ ...row, id: String(row.id) })),
    keys: keys.map((row) => ({ ...row, id: String(row.id) })),
  } };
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
const trialTechnician = 'TECH001';

// A superadmin works inside one organization at a time and may do anything there.
function requireRole(active, roles = trialRoles) {
  if (active.role !== 'superadmin' && !roles.includes(active.role)) throw new ApiError(403, 'role_not_allowed');
}

const databaseId = /^[1-9][0-9]{0,19}$/;

// The admin names an organization by header, or by query string for image URLs.
function requestedOrganization(request, url) {
  return request.headers['x-organization-id'] ?? url?.searchParams.get('org') ?? null;
}

async function adminOrganization(connection, request, wanted, lock = '') {
  requireAdmin(request);
  if (!databaseId.test(wanted)) throw new ApiError(400, 'invalid_organization_id');
  const [org] = await query(connection, 'SELECT id, email FROM organizations WHERE id = ?' + lock, [wanted]);
  if (!org) throw new ApiError(404, 'organization_not_found');
  return org;
}

async function readScope(request, url, connection = db) {
  const wanted = requestedOrganization(request, url);
  if (wanted !== null) {
    const org = await adminOrganization(connection, request, wanted);
    return { organizationId: org.id, role: 'superadmin' };
  }
  const [row] = await query(connection,
    `SELECT trial.organization_id, session.role ${trialSessionJoin} ${activeSessionFilter}`,
    [requireSessionHash(request)]);
  if (!row) throw new ApiError(401, 'session_unavailable');
  return { organizationId: row.organization_id, role: row.role };
}

const workColumns = `work.request_id, work.asset_name, work.asset_location, work.issue_summary,
  work.category, work.priority, work.status, work.assigned_to, work.sub_status, work.reported_by,
  work.created_at AS reported_time, work.request_details`;
const requestIdPattern = /^[A-Za-z0-9_-]{1,64}$/;
const priorities = new Set(['critical', 'high', 'medium', 'low']);
const categories = new Set(['electrical-control', 'mechanical', 'pneumatic-hydraulic', 'lubrication-fluid',
  'other', 'electrical', 'facility', 'plumbing', 'it']);
const validAssignee = /^TECH(?:00[1-9]|01[0-9]|02[0-4])$/;
const subStatusByStatus = new Map([
  ['open', 'reported'], ['assess', 'assessing'], ['waiting', 'waiting-parts'],
  ['doing', 'in-progress'], ['done', 'closed'], ['qc1', 'qc-round1'],
  ['qc2', 'qc-round2'], ['complete', 'finished'],
]);

async function session(request) {
  const [row] = await query(db,
    `SELECT org.name, org.email, trial.expires_at, session.role
     ${trialSessionJoin}
     JOIN organizations AS org ON org.id = trial.organization_id
     ${activeSessionFilter}`,
    [requireSessionHash(request)]);
  if (!row) throw new ApiError(401, 'session_unavailable');
  return { status: 200, body: {
    ...row, allowed_roles: trialRoles, technician_id: row.role === 'technician' ? trialTechnician : null,
  } };
}

async function selectRole(request) {
  return mutateWorkOrder(request, async (connection, org, body, active) => {
    const { role } = body;
    if (!trialRoles.includes(role)) throw new ApiError(403, 'role_not_allowed');
    if (active.role !== role) {
      await query(connection, 'UPDATE trial_sessions SET role = ? WHERE id = ?', [role, active.id]);
    }
    return { status: 200, body: { role } };
  });
}

async function withTimeline(orders) {
  if (!orders.length) return [];
  const events = await query(db,
    `SELECT id, work_order_id, actor, event_type, changes, created_at FROM work_order_events
     WHERE work_order_id IN (${orders.map(() => '?').join(',')}) AND event_type IN ('created', 'status_changed')
     ORDER BY created_at, id`, orders.map((order) => order.internal_id));
  return orders.map(({ internal_id: internalId, ...order }) => ({
    ...order,
    status_timeline: events
      .filter((event) => String(event.work_order_id) === String(internalId))
      .map((event) => ({
        event_id: String(event.id),
        status: event.event_type === 'created' ? 'open' : event.changes?.to,
        updated_by: event.actor,
        updated_by_role: 'system',
        updated_at: event.created_at,
        note: event.changes?.note,
      })),
  }));
}

const orderColumns = `work.id AS internal_id, ${workColumns}, work.assessment_report`;

async function workOrder(request, url) {
  const scope = await readScope(request, url);
  const id = workOrderId(url.searchParams.get('request_id'));
  const rows = await query(db,
    `SELECT ${orderColumns} FROM work_orders AS work WHERE work.organization_id = ? AND work.request_id = ?`,
    [scope.organizationId, id]);
  if (!rows.length) throw new ApiError(404, 'work_order_not_found');
  const [order] = await withTimeline(rows);
  return { status: 200, body: { work_order: order } };
}

async function workOrders(request, url) {
  const scope = await readScope(request, url);
  requireRole(scope);
  const rows = await query(db,
    `SELECT ${orderColumns} FROM work_orders AS work WHERE work.organization_id = ?
     ORDER BY work.created_at DESC, work.id DESC`, [scope.organizationId]);
  return { status: 200, body: { work_orders: await withTimeline(rows) } };
}

async function mutateWorkOrder(request, mutate, maxSize) {
  const wanted = requestedOrganization(request);
  if (wanted !== null) {
    requireAdmin(request);
    const body = await jsonBody(request, maxSize);
    return transaction(async (connection) => {
      const org = await adminOrganization(connection, request, wanted, ' FOR UPDATE');
      return mutate(connection, { id: org.id, email: 'superadmin@fixflow.demo' }, body,
        { id: null, role: 'superadmin', trial_key_id: null });
    });
  }
  const tokenHash = requireSessionHash(request);
  const body = await jsonBody(request, maxSize);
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
    return await mutateWorkOrder(request, async (connection, org, body, active) => {
      await query(connection, 'UPDATE trial_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE id = ?', [active.id]);
      await event(connection, active.trial_key_id, 'signed_out', org.email);
      return result;
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return result;
    throw error;
  }
}

async function workOrderEvent(connection, id, actor, type, changes = null) {
  await query(connection,
    'INSERT INTO work_order_events (work_order_id, actor, event_type, changes) VALUES (?, ?, ?, ?)',
    [id, actor, type, changes === null ? null : JSON.stringify(changes)]);
}

function workOrderId(value) {
  if (typeof value !== 'string' || !requestIdPattern.test(value)) {
    throw new ApiError(400, 'invalid_request_id');
  }
  return value;
}

async function lockTechnicianWorkOrder(connection, org, active, id) {
  requireRole(active, ['technician', 'admin']);
  const [work] = await query(connection,
    `SELECT id, assigned_to, status, assessment_report FROM work_orders
     WHERE organization_id = ? AND request_id = ? FOR UPDATE`, [org.id, workOrderId(id)]);
  if (!work) throw new ApiError(404, 'work_order_not_found');
  return work;
}

async function acceptWorkOrder(request) {
  return mutateWorkOrder(request, async (connection, org, body, active) => {
    const work = await lockTechnicianWorkOrder(connection, org, active, body.request_id);
    if (work.status === 'assess' && work.assigned_to === trialTechnician) {
      return { status: 200, body: { request_id: body.request_id, status: 'assess' } };
    }
    if (work.status !== 'open' || (work.assigned_to && work.assigned_to !== trialTechnician)) {
      throw new ApiError(409, 'work_order_not_available');
    }

    await query(connection,
      `UPDATE work_orders SET assigned_to = ?, status = 'assess', sub_status = 'assessing',
       updated_at = UTC_TIMESTAMP(6) WHERE organization_id = ? AND id = ?`, [trialTechnician, org.id, work.id]);
    if (work.assigned_to !== trialTechnician) {
      await workOrderEvent(connection, work.id, org.email, 'assigned', { from: work.assigned_to, to: trialTechnician });
    }
    await workOrderEvent(connection, work.id, org.email, 'status_changed', { from: work.status, to: 'assess', note: 'รับงานและเริ่มประเมิน' });
    return { status: 200, body: { request_id: body.request_id, status: 'assess' } };
  });
}

function assessmentReport(input) {
  function date(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ApiError(400, 'invalid_assessment');
    }
    const parsed = new Date(value + 'T00:00:00Z');
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      throw new ApiError(400, 'invalid_assessment');
    }
    return value;
  }

  function choice(value, options) {
    if (!options.includes(value)) throw new ApiError(400, 'invalid_assessment');
    return value;
  }

  function note(value, required = false) {
    if (typeof value !== 'string' || value.length > 4000 || (required && !value.trim())) {
      throw new ApiError(400, 'invalid_assessment');
    }
    return value.trim();
  }

  const start = date(input?.repair_date_range?.start);
  const end = date(input.repair_date_range.end);
  if (end < start || ![input.estimated_cost, input.labor_hours].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new ApiError(400, 'invalid_assessment');
  }

  return {
    visit_date: date(input.visit_date),
    priority_level: choice(input.priority_level, ['critical', 'hot', 'warm', 'cold']),
    work_status: choice(input.work_status, ['waiting-parts', 'repairable']),
    repair_date_range: { start, end },
    impact_while_waiting: choice(input.impact_while_waiting, ['no-impact', 'partial-impact', 'full-impact']),
    machine_status_while_waiting: choice(input.machine_status_while_waiting, ['temporary-operable', 'stopped', 'limited-condition']),
    result_text: note(input.result_text, true),
    temp_measure: note(input.temp_measure),
    communication_log: note(input.communication_log),
    internal_note: note(input.internal_note),
    estimated_cost: input.estimated_cost,
    labor_hours: input.labor_hours,
    assessment_attachments: [],
  };
}

async function getAssessment(request, url) {
  const scope = await readScope(request, url);
  requireRole(scope, ['technician', 'admin']);
  const id = workOrderId(url.searchParams.get('request_id'));
  const [work] = await query(db,
    `SELECT work.id AS internal_id, ${workColumns}, work.assessment_report FROM work_orders AS work
     WHERE work.organization_id = ? AND work.request_id = ?`, [scope.organizationId, id]);
  if (!work) throw new ApiError(404, 'work_order_not_found');
  if (scope.role === 'technician' && work.assigned_to && work.assigned_to !== trialTechnician) {
    throw new ApiError(409, 'assessment_unavailable');
  }

  const events = await query(db,
    `SELECT id AS event_id, actor AS updated_by, created_at AS updated_at, changes FROM work_order_events
     WHERE work_order_id = ? AND event_type = 'status_changed'`, [work.internal_id]);
  const timeline = events.filter(({ changes }) => subStatusByStatus.has(changes?.to)).map(({ changes, ...event }) => ({
    ...event, event_id: String(event.event_id), status: changes.to, note: changes.note, updated_by_role: 'system',
  }));
  const { internal_id: internalId, ...order } = work;
  const organizationId = scope.organizationId;
  const orgQuery = scope.role === 'superadmin' ? { org: String(organizationId) } : {};
  const [parts, issued, photos] = await Promise.all([
    readPartStock(db, organizationId),
    query(db, `SELECT line.part_id, part.name, line.quantity FROM trial_work_order_parts AS line
      JOIN trial_part_catalog AS part ON part.part_id = line.part_id WHERE line.work_order_id = ? ORDER BY part.name`, [internalId]),
    query(db, `SELECT photo_id AS attachment_id, name, mime_type, uploaded_at FROM trial_assessment_photos
      WHERE work_order_id = ? ORDER BY uploaded_at, photo_id`, [internalId]),
  ]);
  return { status: 200, body: {
    work_order: order, status_timeline: timeline, available_parts: parts, issued_parts: issued,
    photos: photos.map((photo) => ({
      ...photo,
      url: '/api/work-order/assessment/photo?' + new URLSearchParams({ request_id: id, photo_id: photo.attachment_id, ...orgQuery }),
    })),
  } };
}

async function readPartStock(connection, organizationId) {
  const parts = await query(connection,
    `SELECT part.part_id, part.name, part.unit, COALESCE(stock.stock, part.starting_stock) AS stock
     FROM trial_part_catalog AS part LEFT JOIN trial_part_stock AS stock
       ON stock.part_id = part.part_id AND stock.organization_id = ?
     ORDER BY part.name`, [organizationId]);
  return parts.map((part) => ({ ...part, stock: Number(part.stock) }));
}

async function stockInventory(request, url) {
  return transaction(async (connection) => {
    const scope = await readScope(request, url, connection);
    requireRole(scope, ['admin', 'executive']);
    const active = { organization_id: scope.organizationId };

    const parts = await readPartStock(connection, active.organization_id);
    const partNames = new Map(parts.map(({ part_id, name }) => [part_id, name]));
    const events = await query(connection,
      `SELECT event.id, event.actor, event.created_at, work.request_id,
              JSON_EXTRACT(event.changes, '$.part_changes') AS part_changes
       FROM work_order_events AS event JOIN work_orders AS work ON work.id = event.work_order_id
       WHERE work.organization_id = ? AND event.event_type = 'edited'
         AND JSON_LENGTH(event.changes, '$.part_changes') > 0
       ORDER BY event.created_at DESC, event.id DESC`, [active.organization_id]);
    const assessmentTransactions = events.flatMap((event) => event.part_changes.map(({ part_id, from, to }) => ({
      tx_id: `assessment:${event.id}:${part_id}`,
      part_id,
      part_name: partNames.get(part_id) ?? part_id,
      type: to > from ? 'issue' : 'receive',
      source: 'assessment',
      quantity: Math.abs(to - from),
      note: to > from ? 'เบิกอะไหล่จากใบประเมิน' : 'คืนอะไหล่จากใบประเมิน',
      related_request_id: event.request_id,
      performed_by: event.actor,
      timestamp: event.created_at,
    })));
    const manualTransactions = await query(connection,
      `SELECT CONCAT('warehouse:', movement.id) AS tx_id, movement.part_id, part.name AS part_name,
         movement.movement_type AS type, 'warehouse' AS source, movement.quantity, movement.note,
         work.request_id AS related_request_id, movement.actor AS performed_by, movement.created_at AS timestamp
       FROM trial_warehouse_transactions AS movement
       JOIN trial_part_catalog AS part ON part.part_id = movement.part_id
       LEFT JOIN work_orders AS work ON work.id = movement.work_order_id AND work.organization_id = movement.organization_id
       WHERE movement.organization_id = ? ORDER BY movement.created_at DESC, movement.id DESC`, [active.organization_id]);
    const transactions = [...assessmentTransactions, ...manualTransactions].sort((a, b) => b.timestamp - a.timestamp);
    return { status: 200, body: { parts, transactions, manual_movements: true } };
  });
}

const partIdPattern = /^[A-Za-z0-9_-]{1,32}$/;
const maxStock = 4_294_967_295;

async function adjustPartStock(connection, orgId, partId, change) {
  const [part] = await query(connection,
    `SELECT COALESCE(stock.stock, part.starting_stock) AS available
     FROM trial_part_catalog AS part LEFT JOIN trial_part_stock AS stock
       ON stock.part_id = part.part_id AND stock.organization_id = ?
     WHERE part.part_id = ?`, [orgId, partId]);
  if (!part) throw new ApiError(400, 'invalid_parts');
  // The caller holds the same organization lock used by assessment saves.
  const remaining = Number(part.available) + change;
  if (remaining < 0) throw new ApiError(409, 'insufficient_part_stock');
  if (remaining > maxStock) throw new ApiError(409, 'stock_limit_exceeded');
  await query(connection, `INSERT INTO trial_part_stock (organization_id, part_id, stock)
    VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE stock = ?`, [orgId, partId, remaining, remaining]);
}

async function moveWarehouseStock(request) {
  return mutateWorkOrder(request, async (connection, org, body, active) => {
    requireRole(active, ['admin']);
    const { part_id: partId, type, quantity, note: inputNote, request_id: requestId, idempotency_key: key } = body;
    if (typeof partId !== 'string' || !partIdPattern.test(partId)
      || !['issue', 'receive'].includes(type) || !Number.isInteger(quantity) || quantity < 1 || quantity > maxStock
      || typeof key !== 'string' || !requestIdPattern.test(key)
      || (inputNote !== undefined && (typeof inputNote !== 'string' || inputNote.length > 500))) {
      throw new ApiError(400, 'invalid_stock_movement');
    }
    const note = inputNote?.trim() || (type === 'issue' ? 'เบิกจากหน้าคลัง' : 'รับเข้าจากหน้าคลัง');
    let orderId = null;
    if (requestId !== undefined && requestId !== '') {
      if (type !== 'issue') throw new ApiError(400, 'invalid_stock_movement');
      const [work] = await query(connection,
        'SELECT id FROM work_orders WHERE organization_id = ? AND request_id = ?', [org.id, workOrderId(requestId)]);
      if (!work) throw new ApiError(404, 'work_order_not_found');
      orderId = work.id;
    }

    const [previous] = await query(connection,
      `SELECT part_id, movement_type, quantity, note, work_order_id
       FROM trial_warehouse_transactions WHERE organization_id = ? AND idempotency_key = ?`, [org.id, key]);
    if (previous) {
      if (previous.part_id !== partId || previous.movement_type !== type || Number(previous.quantity) !== quantity
        || previous.note !== note || previous.work_order_id !== orderId) throw new ApiError(409, 'request_already_used');
      return { status: 200, body: { saved: true } };
    }
    await adjustPartStock(connection, org.id, partId, type === 'issue' ? -quantity : quantity);
    await query(connection,
      `INSERT INTO trial_warehouse_transactions
       (organization_id, part_id, movement_type, quantity, note, work_order_id, actor, idempotency_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [org.id, partId, type, quantity, note, orderId, org.email, key]);
    return { status: 201, body: { saved: true } };
  });
}

const photoIdPattern = /^[0-9a-f]{32}$/;
const maxPhotoSize = 1_048_576;
const photoSignatures = {
  'image/jpeg': (bytes) => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  'image/png': (bytes) => bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (bytes) => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
};

function decodePhoto(entry) {
  const match = typeof entry.data_url === 'string'
    && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(entry.data_url);
  if (!match || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 255) {
    throw new ApiError(400, 'invalid_assessment_photo');
  }
  const [, mimeType, encoded] = match;
  const content = Buffer.from(encoded, 'base64');
  if (content.length > maxPhotoSize || content.toString('base64') !== encoded || !photoSignatures[mimeType](content)) {
    throw new ApiError(400, 'invalid_assessment_photo');
  }
  return { mimeType, content, digest: hash(content), name: entry.name.trim() };
}

async function syncAssessmentPhotos(connection, id, photos) {
  if (photos === undefined) return false;
  if (!Array.isArray(photos) || photos.length > 4) throw new ApiError(400, 'invalid_assessment_photo');

  const saved = await query(connection, 'SELECT photo_id, content_sha256 FROM trial_assessment_photos WHERE work_order_id = ?', [id]);
  const byId = new Map(saved.map((row) => [row.photo_id, row.content_sha256]));
  const keep = new Set();
  let changed = false;
  for (const entry of photos) {
    if (typeof entry?.id !== 'string' || !photoIdPattern.test(entry.id) || keep.has(entry.id)) {
      throw new ApiError(400, 'invalid_assessment_photo');
    }
    keep.add(entry.id);
    if (byId.has(entry.id)) {
      if (entry.data_url !== undefined && !byId.get(entry.id).equals(decodePhoto(entry).digest)) {
        throw new ApiError(409, 'invalid_assessment_photo');
      }
      continue;
    }
    const photo = decodePhoto(entry);
    await query(connection,
      `INSERT INTO trial_assessment_photos (work_order_id, photo_id, name, mime_type, content_sha256, content)
       VALUES (?, ?, ?, ?, ?, ?)`, [id, entry.id, photo.name, photo.mimeType, photo.digest, photo.content]);
    changed = true;
  }
  for (const photoId of byId.keys()) {
    if (!keep.has(photoId)) {
      await query(connection, 'DELETE FROM trial_assessment_photos WHERE work_order_id = ? AND photo_id = ?', [id, photoId]);
      changed = true;
    }
  }
  return changed;
}

async function assessmentPhoto(request, url) {
  const scope = await readScope(request, url);
  requireRole(scope, ['technician', 'admin']);
  const requestId = workOrderId(url.searchParams.get('request_id'));
  const photoId = url.searchParams.get('photo_id');
  if (!photoId || !photoIdPattern.test(photoId)) throw new ApiError(404, 'not_found');
  const [row] = await query(db,
    `SELECT photo.content, photo.mime_type FROM work_orders AS work
     JOIN trial_assessment_photos AS photo ON photo.work_order_id = work.id AND photo.photo_id = ?
     WHERE work.organization_id = ? AND work.request_id = ?`, [photoId, scope.organizationId, requestId]);
  if (!row) throw new ApiError(404, 'not_found');
  return { status: 200, headers: { 'Content-Type': row.mime_type, 'X-Content-Type-Options': 'nosniff' }, body: row.content };
}

async function syncIssuedParts(connection, orgId, orderId, parts) {
  if (parts === undefined) return [];
  if (!Array.isArray(parts) || parts.length > 50) throw new ApiError(400, 'invalid_parts');
  const desired = new Map();
  for (const part of parts) {
    if (typeof part?.part_id !== 'string' || !partIdPattern.test(part.part_id)
      || !Number.isSafeInteger(part.quantity) || part.quantity < 1 || part.quantity > 10_000 || desired.has(part.part_id)) {
      throw new ApiError(400, 'invalid_parts');
    }
    desired.set(part.part_id, part.quantity);
  }
  const issued = await query(connection, 'SELECT part_id, quantity FROM trial_work_order_parts WHERE work_order_id = ?', [orderId]);
  const previous = new Map(issued.map((row) => [row.part_id, Number(row.quantity)]));
  const changes = [];
  for (const partId of new Set([...previous.keys(), ...desired.keys()])) {
    const from = previous.get(partId) ?? 0;
    const to = desired.get(partId) ?? 0;
    if (from === to) continue;
    await adjustPartStock(connection, orgId, partId, from - to);
    if (to === 0) {
      await query(connection, 'DELETE FROM trial_work_order_parts WHERE work_order_id = ? AND part_id = ?', [orderId, partId]);
    } else {
      await query(connection, `INSERT INTO trial_work_order_parts (work_order_id, part_id, quantity)
        VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity = ?`, [orderId, partId, to, to]);
    }
    changes.push({ part_id: partId, from, to });
  }
  return changes;
}

async function saveAssessment(request) {
  return mutateWorkOrder(request, async (connection, org, body, active) => {
    const work = await lockTechnicianWorkOrder(connection, org, active, body.request_id);
    if (active.role === 'technician' && work.assigned_to && work.assigned_to !== trialTechnician) {
      throw new ApiError(409, 'assessment_unavailable');
    }
    const report = assessmentReport(body.report);
    const status = report.work_status === 'waiting-parts' ? 'waiting' : 'doing';
    const partChanges = await syncIssuedParts(connection, org.id, work.id, body.parts);
    const photosChanged = await syncAssessmentPhotos(connection, work.id, body.photos);
    if (!isDeepStrictEqual(work.assessment_report, report) || work.status !== status || partChanges.length || photosChanged) {
      await query(connection,
        `UPDATE work_orders SET assessment_report = ?, status = ?, sub_status = ?, assigned_to = COALESCE(assigned_to, ?),
         updated_at = UTC_TIMESTAMP(6) WHERE organization_id = ? AND id = ?`,
        [JSON.stringify(report), status, subStatusByStatus.get(status), trialTechnician, org.id, work.id]);
      await workOrderEvent(connection, work.id, org.email, 'edited', {
        assessment_saved: true, part_changes: partChanges, photos_changed: photosChanged,
      });
      if (work.status !== status) {
        await workOrderEvent(connection, work.id, org.email, 'status_changed',
          { from: work.status, to: status, note: 'บันทึกผลการประเมินหน้างาน' });
      }
    }
    return { status: 200, body: { request_id: body.request_id, status } };
  }, 6 * 1_048_576);
}

function orderText(value, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > maxLength) throw new ApiError(400, 'invalid_work_order');
  return text;
}

function requestDetails(value, email) {
  if (value === undefined) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.values(value).some((field) => typeof field !== 'string' && typeof field !== 'boolean')) {
    throw new ApiError(400, 'invalid_work_order');
  }
  return { ...value, reporter_name: email, reporter_emp_id: '', reporter_department: '' };
}

async function createWorkOrder(request) {
  return mutateWorkOrder(request, async (connection, org, body, active) => {
    requireRole(active);
    const idempotencyKey = body.idempotency_key;
    if (typeof idempotencyKey !== 'string' || !requestIdPattern.test(idempotencyKey)
      || !priorities.has(body.priority) || !categories.has(body.category)) {
      throw new ApiError(400, 'invalid_work_order');
    }
    const fields = {
      asset_name: orderText(body.asset_name, 255),
      asset_location: orderText(body.asset_location, 255),
      issue_summary: orderText(body.issue_summary, 4000),
      priority: body.priority,
      category: body.category,
    };
    const details = requestDetails(body.request_details, org.email);
    const [existing] = await query(connection,
      `SELECT ${workColumns} FROM work_orders AS work
       WHERE work.organization_id = ? AND work.idempotency_key = ?`,
      [org.id, idempotencyKey]);
    if (existing) {
      if (Object.keys(fields).some((name) => existing[name] !== fields[name])) {
        throw new ApiError(409, 'request_already_used');
      }
      return { status: 200, body: { work_order: existing } };
    }

    const requestId = 'REQ-' + randomBytes(12).toString('hex').toUpperCase();
    const result = await query(connection,
      `INSERT INTO work_orders (organization_id, request_id, idempotency_key, asset_name, asset_location,
        issue_summary, priority, category, reported_by, request_details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [org.id, requestId, idempotencyKey, fields.asset_name, fields.asset_location,
        fields.issue_summary, fields.priority, fields.category, org.email, details === null ? null : JSON.stringify(details)]);
    await workOrderEvent(connection, result.insertId, org.email, 'created');
    return { status: 201, body: {
      work_order: {
        request_id: requestId, ...fields, status: 'open', assigned_to: null, reported_by: org.email,
        sub_status: 'reported', reported_time: new Date().toISOString(), request_details: details,
      },
    } };
  }, 32_768);
}

async function updateWorkOrder(request) {
  return mutateWorkOrder(request, async (connection, org, body, active) => {
    requireRole(active, ['admin', 'technician']);
    const { request_id: id, assigned_to: assignee, status, priority, note } = body;
    if (typeof id !== 'string' || !requestIdPattern.test(id)
      || (assignee !== undefined && assignee !== null && (typeof assignee !== 'string' || !validAssignee.test(assignee)))
      || (status !== undefined && !subStatusByStatus.has(status))
      || (priority !== undefined && !priorities.has(priority))
      || (note !== undefined && (typeof note !== 'string' || note.length > 500))
      || (assignee === undefined && status === undefined && priority === undefined)) {
      throw new ApiError(400, 'invalid_work_order_update');
    }
    const [work] = await query(connection,
      `SELECT work.id, ${workColumns} FROM work_orders AS work
       WHERE work.organization_id = ? AND work.request_id = ? FOR UPDATE`, [org.id, id]);
    if (!work) throw new ApiError(404, 'work_order_not_found');

    const nextAssignee = assignee === undefined ? work.assigned_to : assignee;
    const nextStatus = status ?? work.status;
    const nextPriority = priority ?? work.priority;
    const nextSubStatus = nextStatus === work.status ? work.sub_status : subStatusByStatus.get(nextStatus);
    if (nextAssignee !== work.assigned_to || nextStatus !== work.status || nextPriority !== work.priority) {
      await query(connection,
        `UPDATE work_orders SET assigned_to = ?, status = ?, sub_status = ?, priority = ?, updated_at = UTC_TIMESTAMP(6)
         WHERE organization_id = ? AND id = ?`, [nextAssignee, nextStatus, nextSubStatus, nextPriority, org.id, work.id]);
      if (nextAssignee !== work.assigned_to) {
        await workOrderEvent(connection, work.id, org.email, 'assigned', { from: work.assigned_to, to: nextAssignee });
      }
      if (nextStatus !== work.status) {
        await workOrderEvent(connection, work.id, org.email, 'status_changed', { from: work.status, to: nextStatus, note });
      }
      if (nextPriority !== work.priority) {
        await workOrderEvent(connection, work.id, org.email, 'edited', { priority: { from: work.priority, to: nextPriority } });
      }
    }
    const { id: internalId, ...publicWork } = work;
    return { status: 200, body: { work_order: {
      ...publicWork, assigned_to: nextAssignee, status: nextStatus, sub_status: nextSubStatus, priority: nextPriority,
    } } };
  });
}

const routes = new Map([
  ['/api/admin/overview', ['GET', adminOverview]],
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
  ['/api/work-order', ['GET', workOrder]],
  ['/api/work-orders', ['GET', workOrders]],
  ['/api/work-order/create', ['POST', createWorkOrder]],
  ['/api/work-order/update', ['POST', updateWorkOrder]],
  ['/api/work-order/accept', ['POST', acceptWorkOrder]],
  ['/api/work-order/assessment', ['GET', getAssessment]],
  ['/api/work-order/assessment/photo', ['GET', assessmentPhoto]],
  ['/api/work-order/assessment/save', ['POST', saveAssessment]],
  ['/api/spare-parts', ['GET', stockInventory]],
  ['/api/spare-parts/movement', ['POST', moveWarehouseStock]],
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
