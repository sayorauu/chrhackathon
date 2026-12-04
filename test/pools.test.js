'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

test('складчина и «очень хочу»', async () => {
  const db = openDb(':memory:');
  const { app } = createApp(db, { notify() {} }, { secureCookie: false });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (method, path, body) => {
      const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
      const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0];
      const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
    };
  };
  try {
    const u = [];
    for (let i = 0; i < 4; i++) { const c = client(); c.id = (await c('POST', '/api/auth/register', { email: `p${i}@t.kz`, name: `P${i}`, password: 'secret123' }), (await c('GET', '/api/me')).body.id); u.push(c); }
    const g = (await u[0]('POST', '/api/groups', { name: 'G', budget: 5000, draw_at: Date.now() + 864e5, exchange_at: Date.now() + 5 * 864e5 })).body.id;
    const code = (await u[0]('GET', `/api/groups/${g}`)).body.inviteCode;
    for (const c of u.slice(1)) await c('POST', `/api/invite/${code}/join`);

    // сбор для P3: P3 его не видит
    assert.equal((await u[0]('POST', `/api/groups/${g}/pools`, { title: 'Кофемашина', target: 60000, forUserId: u[0].id })).status, 400, 'не себе');
    const pool = (await u[0]('POST', `/api/groups/${g}/pools`, { title: 'Кофемашина', target: 60000, forUserId: u[3].id })).body.id;
    assert.equal((await u[3]('GET', `/api/groups/${g}/pools`)).body.length, 0, 'получатель не видит сбор');
    assert.equal((await u[3]('POST', `/api/groups/${g}/pools/${pool}/contribute`, { amount: 100 })).status, 404);

    await u[1]('POST', `/api/groups/${g}/pools/${pool}/contribute`, { amount: 20000 });
    await u[2]('POST', `/api/groups/${g}/pools/${pool}/contribute`, { amount: 15000 });
    assert.equal((await u[0]('POST', `/api/groups/${g}/pools/${pool}/paid`)).status, 400, 'нельзя отметить оплату без суммы');
    await u[1]('POST', `/api/groups/${g}/pools/${pool}/paid`);
    let list = (await u[0]('GET', `/api/groups/${g}/pools`)).body;
    assert.equal(list[0].pledged, 35000);
    assert.equal(list[0].paid, 20000);
    assert.equal(list[0].forName, 'P3');
    assert.equal(list[0].contributions.length, 2);

    assert.equal((await u[1]('POST', `/api/groups/${g}/pools/${pool}/status`, { status: 'bought' })).status, 403);
    await u[0]('POST', `/api/groups/${g}/pools/${pool}/status`, { status: 'bought' });
    assert.equal((await u[2]('POST', `/api/groups/${g}/pools/${pool}/contribute`, { amount: 1 })).status, 400, 'сбор закрыт');
    assert.equal((await u[1]('DELETE', `/api/groups/${g}/pools/${pool}`)).status, 403);
    assert.equal((await u[0]('DELETE', `/api/groups/${g}/pools/${pool}`)).status, 200);

    // общий сбор (для учителя, не участника)
    const p2 = await u[1]('POST', `/api/groups/${g}/pools`, { title: 'Цветы', target: 10000, forLabel: 'Классному руководителю' });
    assert.equal(p2.status, 201);
    assert.equal((await u[3]('GET', `/api/groups/${g}/pools`)).body[0].forName, 'Классному руководителю');

    // чужая группа
    const stranger = client(); await stranger('POST', '/api/auth/register', { email: 'x@t.kz', name: 'X', password: 'secret123' });
    assert.equal((await stranger('GET', `/api/groups/${g}/pools`)).status, 404);

    // «очень хочу» поднимает позицию наверх
    await u[1]('POST', `/api/groups/${g}/wishlist/items`, { title: 'A' });
    const b = (await u[1]('POST', `/api/groups/${g}/wishlist/items`, { title: 'B' })).body.id;
    assert.equal((await u[2]('PATCH', `/api/groups/${g}/wishlist/items/${b}`, { priority: true })).status, 404, 'чужую позицию нельзя');
    await u[1]('PATCH', `/api/groups/${g}/wishlist/items/${b}`, { priority: true });
    const items = (await u[1]('GET', `/api/groups/${g}`)).body.myWishlist.items;
    assert.equal(items[0].title, 'B');
    assert.equal(items[0].priority, 1);
  } finally { server.close(); }
});
