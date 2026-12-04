'use strict';
// Демо без регистрации: готовая группа, анонимность и очистка через сутки.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { cleanupDemos } = require('../src/demo');

function setup() {
  const db = openDb(':memory:');
  const notifier = { notify() {}, pollTelegram() {} };
  const { app, tick } = createApp(db, notifier, { secureCookie: false });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  function client() {
    let cookie = '';
    return async (method, path, body) => {
      const r = await fetch(base + path, {
        method, headers: { 'content-type': 'application/json', cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null, raw: text };
    };
  }
  return { db, server, client, tick };
}

test('демо: готовая группа после жеребьёвки, гость — организатор', async () => {
  const env = setup();
  try {
    const c = env.client();
    const r = await c('POST', '/api/demo', { lang: 'en' });
    assert.equal(r.status, 201, r.raw);
    const g = (await c('GET', `/api/groups/${r.body.groupId}`)).body;
    assert.equal(g.status, 'drawn');
    assert.equal(g.isOrganizer, true);
    assert.equal(g.members.length, 6);
    assert.ok(g.recipient && g.recipient.wishlist.items.length >= 2, 'гость видит получателя и его вишлист');
    assert.equal(JSON.stringify(g).includes('giver_id'), false, 'id дарителя не утекает');

    const chat = (await c('GET', `/api/groups/${g.id}/chat/santa`)).body;
    assert.equal(chat.length, 1);
    assert.equal(chat[0].mine, false);
    assert.equal(Object.keys(chat[0]).some((k) => /id$/.test(k) && k !== 'id'), false);

    const pools = (await c('GET', `/api/groups/${g.id}/pools`)).body;
    assert.equal(pools.length, 1);

    // пароля у демо-аккаунта нет — войти по почте нельзя
    const me = (await c('GET', '/api/me')).body;
    const login = await env.client()('POST', '/api/auth/login', { email: me.email, password: '!demo' });
    assert.equal(login.status, 401);
  } finally { env.server.close(); }
});

test('демо: ограничение частоты и очистка через сутки', async () => {
  const env = setup();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await env.client()('POST', '/api/demo', {})).status, 201);
    assert.equal((await env.client()('POST', '/api/demo', {})).status, 429);

    const users = () => env.db.prepare('SELECT COUNT(*) c FROM users').get().c;
    const groups = () => env.db.prepare('SELECT COUNT(*) c FROM groups').get().c;
    assert.equal(users(), 30);
    assert.equal(groups(), 5);
    assert.equal(cleanupDemos(env.db, Date.now()), 0, 'свежие демо не трогаем');
    assert.equal(cleanupDemos(env.db, Date.now() + 25 * 3600e3), 30);
    assert.equal(users(), 0);
    assert.equal(groups(), 0);
  } finally { env.server.close(); }
});
