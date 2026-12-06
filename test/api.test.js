'use strict';
// Интеграционные тесты API: полный сценарий + проверка, что пары не утекают.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

function setup() {
  const db = openDb(':memory:');
  const sent = [];
  const notifier = { notify: (uid, gid, kind) => sent.push({ uid, gid, kind }), pollTelegram() {} };
  const { app, tick } = createApp(db, notifier, { secureCookie: false });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;

  function client() {
    let cookie = '';
    async function call(method, path, body) {
      const r = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json', cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null, raw: text };
    }
    return {
      get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}),
      put: (p, b) => call('PUT', p, b), patch: (p, b) => call('PATCH', p, b), del: (p, b) => call('DELETE', p, b ?? {}),
    };
  }
  return { db, server, client, tick, sent };
}

async function register(env, name) {
  const c = env.client();
  const r = await c.post('/api/auth/register', { email: `${name}@test.kz`, name, password: 'secret123' });
  assert.equal(r.status, 201, r.raw);
  c.me = (await c.get('/api/me')).body;
  return c;
}

const future = (days) => new Date(Date.now() + days * 864e5).toISOString();

async function groupWith(env, n) {
  const users = [];
  for (let i = 0; i < n; i++) users.push(await register(env, `user${i}`));
  const org = users[0];
  const g = await org.post('/api/groups', { name: 'Офис', budget: 10000, draw_at: future(1), exchange_at: future(5) });
  assert.equal(g.status, 201, g.raw);
  const detail = (await org.get(`/api/groups/${g.body.id}`)).body;
  for (const u of users.slice(1)) {
    const j = await u.post(`/api/invite/${detail.inviteCode}/join`);
    assert.equal(j.status, 200, j.raw);
  }
  return { users, org, gid: g.body.id, code: detail.inviteCode };
}

test('пароль хешируется, повторная почта отклоняется, неверный пароль', async () => {
  const env = setup();
  try {
    await register(env, 'ann');
    const row = env.db.prepare('SELECT password_hash FROM users').get();
    assert.ok(row.password_hash.startsWith('$2'), 'bcrypt');
    assert.ok(!row.password_hash.includes('secret123'));
    const c = env.client();
    assert.equal((await c.post('/api/auth/register', { email: 'ann@test.kz', name: 'x', password: 'secret123' })).status, 400);
    assert.equal((await c.post('/api/auth/login', { email: 'ann@test.kz', password: 'wrong' })).status, 401);
    assert.equal((await c.post('/api/auth/login', { email: 'ANN@test.kz', password: 'secret123' })).status, 200);
    assert.equal((await env.client().get('/api/groups')).status, 401);
  } finally { env.server.close(); }
});

test('полный сценарий: группа → вишлист → жеребьёвка → чат → статусы → раскрытие', async () => {
  const env = setup();
  try {
    const { users, org, gid } = await groupWith(env, 4);
    const [u0, u1, u2, u3] = users;

    // вишлист
    assert.equal((await u1.post(`/api/groups/${gid}/wishlist/items`, { title: 'Книга', url: 'https://kaspi.kz/x' })).status, 201);
    assert.equal((await u1.post(`/api/groups/${gid}/wishlist/items`, { title: 'X', url: 'javascript:alert(1)' })).status, 400);
    assert.equal((await u1.put(`/api/groups/${gid}/wishlist`, { dontWant: 'Носки', sizes: 'M' })).status, 200);

    // только организатор запускает жеребьёвку
    assert.equal((await u1.post(`/api/groups/${gid}/draw`)).status, 403);
    // исключение u0–u1
    assert.equal((await org.post(`/api/groups/${gid}/exclusions`, { a: u0.me.id, b: u1.me.id })).status, 201);
    const d = await org.post(`/api/groups/${gid}/draw`);
    assert.equal(d.status, 200, d.raw);
    assert.equal((await org.post(`/api/groups/${gid}/draw`)).status, 400, 'повторно нельзя');
    assert.equal(env.sent.filter((s) => s.kind === 'drawn').length, 4);

    // каждый видит ровно своего получателя
    const views = {};
    for (const u of users) views[u.me.id] = (await u.get(`/api/groups/${gid}`)).body;
    const pairs = new Map(users.map((u) => [u.me.id, views[u.me.id].recipient.id]));
    assert.equal(new Set(pairs.values()).size, 4);
    for (const [g, r] of pairs) assert.notEqual(g, r);
    assert.notEqual(pairs.get(u0.me.id), u1.me.id);
    assert.notEqual(pairs.get(u1.me.id), u0.me.id);

    // вишлист получателя виден дарителю
    const santaOfU1 = users.find((u) => pairs.get(u.me.id) === u1.me.id);
    const rec = views[santaOfU1.me.id].recipient;
    assert.equal(rec.wishlist.items[0].title, 'Книга');
    assert.equal(rec.wishlist.dontWant, 'Носки');

    // в ответе группы нет чужих пар: ни у организатора, ни у участников
    for (const u of users) {
      const v = views[u.me.id];
      const others = JSON.stringify({ ...v, recipient: undefined });
      assert.ok(!('assignments' in v));
      assert.ok(!others.includes('giver'), 'нет полей дарителя');
      assert.ok(!JSON.stringify(v.fromSanta || {}).match(/id/), 'нет id Санты');
    }
    assert.deepEqual(views[org.me.id].progress, { total: 4, bought: 0, received: 0 });

    // чат: даритель → получатель, ответ получателя; получатель не видит id
    assert.equal((await santaOfU1.post(`/api/groups/${gid}/chat/recipient`, { body: 'Привет! Какой цвет любишь?' })).status, 201);
    const inbox = await u1.get(`/api/groups/${gid}/chat/santa`);
    assert.equal(inbox.body.length, 1);
    assert.deepEqual(Object.keys(inbox.body[0]).sort(), ['at', 'body', 'id', 'mine']);
    assert.equal(inbox.body[0].mine, false);
    assert.ok(!inbox.raw.includes(String(santaOfU1.me.id) + ',') && !inbox.raw.includes('name'));
    assert.equal((await u1.post(`/api/groups/${gid}/chat/santa`, { body: 'Зелёный!' })).status, 201);
    const outbox = await santaOfU1.get(`/api/groups/${gid}/chat/recipient`);
    assert.deepEqual(outbox.body.map((m) => m.mine), [true, false]);
    assert.ok(env.sent.some((s) => s.kind === 'message_from_santa' && s.uid === u1.me.id));
    assert.ok(env.sent.some((s) => s.kind === 'message_from_recipient' && s.uid === santaOfU1.me.id));

    // третий человек не может читать чужой чат: его собственные чаты — другие пары
    const outsider = users.find((u) => u !== santaOfU1 && u !== u1);
    const theirs = await outsider.get(`/api/groups/${gid}/chat/recipient`);
    assert.ok(!theirs.raw.includes('Какой цвет'));

    // статусы и прогресс: «куплен» — только после цены, и цена не выше бюджета (10 000)
    assert.equal((await santaOfU1.post(`/api/groups/${gid}/bought`)).body.error.code, 'PRICE_REQUIRED');
    const over = await santaOfU1.post(`/api/groups/${gid}/price`, { price: 12500 });
    assert.equal(over.status, 400);
    assert.equal(over.body.error.code, 'OVER_BUDGET');
    assert.match(over.body.error.message, /Упс! Превышен лимит/);
    assert.equal((await santaOfU1.post(`/api/groups/${gid}/price`, { price: 9800 })).status, 200);
    assert.equal((await santaOfU1.get(`/api/groups/${gid}`)).body.recipient.giftPrice, 9800);
    assert.equal((await santaOfU1.post(`/api/groups/${gid}/bought`)).status, 200);
    assert.equal((await u1.post(`/api/groups/${gid}/received`, { thanks: 'Спасибо!' })).status, 200);
    const prog = (await org.get(`/api/groups/${gid}`)).body.progress;
    assert.deepEqual(prog, { total: 4, bought: 1, received: 1 });

    // раскрытие закрыто до даты вручения
    assert.equal((await org.get(`/api/groups/${gid}/reveal`)).status, 403);
    env.db.prepare('UPDATE groups SET exchange_at = ? WHERE id = ?').run(Date.now() - 1000, gid);
    await u0.post(`/api/groups/${gid}/reveal-vote`);
    await u1.post(`/api/groups/${gid}/reveal-vote`);
    assert.equal((await org.get(`/api/groups/${gid}/reveal`)).status, 403, '2 из 4 — не большинство');
    const v3 = await u2.post(`/api/groups/${gid}/reveal-vote`);
    assert.equal(v3.body.revealed, true);
    const rev = await u3.get(`/api/groups/${gid}/reveal`);
    assert.equal(rev.status, 200);
    assert.equal(rev.body.length, 4);
    assert.ok(rev.body.some((p) => p.thanks === 'Спасибо!'));
  } finally { env.server.close(); }
});

test('чужая группа недоступна (404), вступить после жеребьёвки нельзя', async () => {
  const env = setup();
  try {
    const { org, gid, code } = await groupWith(env, 3);
    const stranger = await register(env, 'stranger');
    for (const p of [`/api/groups/${gid}`, `/api/groups/${gid}/chat/santa`, `/api/groups/${gid}/chat/recipient`, `/api/groups/${gid}/reveal`]) {
      assert.equal((await stranger.get(p)).status, 404, p);
    }
    await org.post(`/api/groups/${gid}/draw`);
    assert.equal((await stranger.post(`/api/invite/${code}/join`)).status, 400);
  } finally { env.server.close(); }
});

test('невозможная жеребьёвка — понятное сообщение с именами', async () => {
  const env = setup();
  try {
    const { users, org, gid } = await groupWith(env, 4);
    const [a, b, c] = users.map((u) => u.me.id);
    for (const [x, y] of [[a, b], [a, c], [b, c]]) await org.post(`/api/groups/${gid}/exclusions`, { a: x, b: y });
    const r = await org.post(`/api/groups/${gid}/draw`);
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'DRAW_IMPOSSIBLE');
    assert.match(r.body.error.message, /могут дарить только user3/);
  } finally { env.server.close(); }
});

test('минимум 3 участника для жеребьёвки', async () => {
  const env = setup();
  try {
    const { org, gid } = await groupWith(env, 2);
    const r = await org.post(`/api/groups/${gid}/draw`);
    assert.equal(r.body.error.code, 'DRAW_TOO_FEW');
  } finally { env.server.close(); }
});

test('автожеребьёвка по дате и напоминание о вручении', async () => {
  const env = setup();
  try {
    const { gid } = await groupWith(env, 3);
    env.tick(Date.now());
    assert.equal(env.db.prepare('SELECT status FROM groups WHERE id = ?').get(gid).status, 'open');
    env.tick(Date.now() + 2 * 864e5);
    assert.equal(env.db.prepare('SELECT status FROM groups WHERE id = ?').get(gid).status, 'drawn');
    env.tick(Date.now() + 4 * 864e5);
    assert.equal(env.sent.filter((s) => s.kind === 'reminder').length, 3);
    env.tick(Date.now() + 4.5 * 864e5);
    assert.equal(env.sent.filter((s) => s.kind === 'reminder').length, 3, 'напоминание один раз');
  } finally { env.server.close(); }
});

test('удаление аккаунта после жеребьёвки — цепочка сшивается', async () => {
  const env = setup();
  try {
    const { users, org, gid } = await groupWith(env, 4);
    await org.post(`/api/groups/${gid}/draw`);
    const victim = users[2];
    assert.equal((await victim.del('/api/me', { password: 'wrong' })).status, 401);
    assert.equal((await victim.del('/api/me', { password: 'secret123' })).status, 200);
    assert.equal(env.db.prepare('SELECT COUNT(*) c FROM users WHERE id = ?').get(victim.me.id).c, 0);
    const rows = env.db.prepare('SELECT giver_id, receiver_id FROM assignments WHERE group_id = ?').all(gid);
    for (const r of rows) {
      assert.notEqual(r.giver_id, victim.me.id);
      assert.notEqual(r.receiver_id, victim.me.id);
      assert.notEqual(r.giver_id, r.receiver_id);
    }
    assert.ok(rows.length >= 2);
    assert.equal((await victim.get('/api/me')).status, 401);
  } finally { env.server.close(); }
});

test('удаление организатора передаёт группу следующему участнику', async () => {
  const env = setup();
  try {
    const { users, org, gid } = await groupWith(env, 3);
    await org.del('/api/me', { password: 'secret123' });
    const g = (await users[1].get(`/api/groups/${gid}`)).body;
    assert.equal(g.isOrganizer, true);
    assert.equal(g.members.length, 2);
  } finally { env.server.close(); }
});
