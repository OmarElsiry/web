const { createHmac, randomUUID } = require('node:crypto');
const { createServer, request } = require('node:http');
const { spawn } = require('node:child_process');
const { cp } = require('node:fs/promises');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const offset = Number(process.env.ZONE_QA_PORT_OFFSET || 0);
assert.ok(Number.isInteger(offset) && offset >= 0 && offset <= 1000, 'Invalid local test port offset');
const dsn = 'postgresql://fixture:local-fixture-only@127.0.0.1:' + (54472 + offset) + '/zone_erp_prototype';
const origin = port => 'http://127.0.0.1:' + (port + offset);
const origins = { website: origin(4472), mobile: origin(4471) };
const authOrigin = origin(4473);
const roles = ['ROOT', 'ADMIN', 'ACCOUNTANT', 'SALESPERSON', 'READ_ONLY', 'SCOPED'];
const users = roles.map((role, i) => ({
  id: '00000000-0000-4000-8000-00000000000' + (i + 1),
  email: role.toLowerCase() + '@fixture.example.test',
  role,
}));
const password = 'prototype-local-only';
const key = 'zone-responsive-prototype-local-key-only-4474';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const expiry = () => Math.floor(Date.now() / 1000) + 7200;
function sign(payload) {
  const body = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode(payload);
  return body + '.' + createHmac('sha256', key).update(body).digest('base64url');
}
function path(app, screen, locale = 'en') {
  return origins[app] + '/' + locale + (app === 'mobile' ? '/m' : '') + screen;
}

async function start() {
  const db = new Client({ connectionString: dsn });
  await db.connect();
  const target = await db.query('SELECT current_database() AS db, current_user AS actor');
  assert.deepEqual(target.rows, [{ db: 'zone_erp_prototype', actor: 'fixture' }]);

  const sessions = new Map();
  const transport = new Map();
  const proxyErrors = new Map();
  const service = sign({ role: 'service_role', exp: expiry() });
  function issue(profile) {
    const user = { id: profile.id, email: profile.email, role: 'authenticated', aud: 'authenticated',
      user_metadata: {}, app_metadata: {}, email_confirmed_at: new Date().toISOString() };
    const access_token = sign({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: expiry(), nonce: randomUUID() });
    const session = { user, access_token, refresh_token: randomUUID(), expires_at: expiry(), expires_in: 7200, token_type: 'bearer' };
    sessions.set(access_token, session);
    return session;
  }
  const auth = createServer(async (incoming, response) => {
    const url = new URL(incoming.url, authOrigin);
    const token = incoming.headers.authorization?.slice('Bearer '.length);
    const session = sessions.get(token);
    function json(status, value) {
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const outgoing = request({
        hostname: '127.0.0.1', port: 4474 + offset, method: incoming.method,
        path: url.pathname.slice('/rest/v1'.length) + url.search,
        headers: { ...incoming.headers, host: '127.0.0.1:' + (4474 + offset) },
      }, rest => {
        const entry = incoming.method + ' ' + url.pathname + ' ' + rest.statusCode;
        transport.set(entry, (transport.get(entry) ?? 0) + 1);
        response.writeHead(rest.statusCode, rest.headers);
        rest.pipe(response);
      });
      outgoing.on('error', () => json(502, { message: 'Local PostgREST unavailable' }));
      incoming.pipe(outgoing);
      return;
    }
    if (url.pathname === '/auth/v1/user') {
      return session ? json(200, session.user) : json(401, { message: 'No test session', code: 'session_not_found' });
    }
    if (url.pathname === '/auth/v1/token' && incoming.method === 'POST') {
      let raw = '';
      for await (const part of incoming) raw += part;
      const data = JSON.parse(raw);
      const profile = users.find(candidate => candidate.email === data.email && data.password === password);
      return profile ? json(200, issue(profile)) : json(400, { message: 'Invalid test credentials', code: 'invalid_credentials' });
    }
    if (url.pathname === '/auth/v1/logout') {
      sessions.delete(token);
      return response.writeHead(204).end();
    }
    return json(404, { message: 'Unknown test endpoint' });
  });
  const children = [];
  async function close() {
    for (const child of children) child.kill();
    await new Promise(resolve => auth.close(resolve));
    await db.end();
  }
  try {
    await new Promise((resolve, reject) => auth.once('error', reject).listen(4473 + offset, '127.0.0.1', resolve));
    for (const [app, origin] of Object.entries(origins)) {
      const directory = app + '/.next/standalone/' + app;
      await cp(app + '/.next/static', directory + '/.next/static', { recursive: true });
      await cp(app + '/public', directory + '/public', { recursive: true });
      const child = spawn(process.execPath, [directory + '/server.js'], {
        env: {
          PATH: process.env.PATH, PORT: new URL(origin).port, HOSTNAME: '127.0.0.1',
          TZ: 'UTC', NEXT_PUBLIC_SUPABASE_URL: authOrigin, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
          SUPABASE_SERVICE_ROLE_KEY: service, DATABASE_URL: dsn,
          USE_SUPABASE_REST: app === 'mobile' ? 'true' : 'false', NEXT_TELEMETRY_DISABLED: '1',
        },
        stdio: ['ignore', 2, 'pipe'],
      });
      children.push(child);
      createInterface({ input: child.stderr }).on('line', line => {
        if (line.startsWith('Failed to proxy')) {
          const error = `${app}: ${line}`;
          proxyErrors.set(error, (proxyErrors.get(error) ?? 0) + 1);
        }
        console.error(line);
      });
      for (let attempt = 0; ; attempt++) {
        if (await fetch(path(app, '/login')).then(r => r.ok).catch(() => false)) break;
        assert.ok(attempt < 30, app + ' failed to start locally');
        await delay(250);
      }
    }
    for (const profile of users) {
      const { role, email, id } = profile;
      await db.query(`INSERT INTO "User"(id,username,name,password,role,permissions,"updatedAt")
        VALUES ($1,$2,$3,'fixture',$4,$5,now()) ON CONFLICT (id) DO NOTHING`,
      [id, email, 'Fixture ' + role, role === 'SCOPED' ? 'ADMIN' : role, role === 'SCOPED' ? ['dashboard', 'invoices'] : []]);
    }
    return {
      db, close, transport, proxyErrors,
      cookie(app, role) {
        return { name: 'sb-127-auth-token', value: 'base64-' + encode(issue(users.find(user => user.role === role))), url: origins[app] };
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}

module.exports = { start, path, origins, users, password };
