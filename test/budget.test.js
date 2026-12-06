'use strict';
// Бюджет «по среднему»: каждый пишет, сколько готов потратить, бюджет группы = среднее.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

function setup() {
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
  return { server, client };
}

test('бюджет по среднему: пересчёт при вступлении, изменении и уходе; после жеребьёвки — застывает', async () => {
  const { server, client } = setup();
  try {
    const u = [];
    for (let i = 0; i < 4; i++) {
      const c = client();
      await c('POST', '/api/auth/register', { email: `b${i}@t.kz`, name: `B${i}`, password: 'secret123' });
      c.id = (await c('GET', '/api/me')).body.id;
      u.push(c);
    }
    const day = 864e5;
    const g = (await u[0]('POST', '/api/groups', { name: 'Семья', budget: 10000, budget_mode: 'average', draw_at: Date.now() + day, exchange_at: Date.now() + 5 * day })).body.id;
    let view = (await u[0]('GET', `/api/groups/${g}`)).body;
    assert.equal(view.budgetMode, 'average');
    assert.equal(view.myBudgetWish, 10000);
    assert.equal(view.budget, 10000);
    const code = view.inviteCode;

    // без своей суммы в такую группу не вступить
    const noWish = await u[1]('POST', `/api/invite/${code}/join`, {});
    assert.equal(noWish.status, 400);
    assert.equal(noWish.body.error.code, 'BUDGET_WISH_REQUIRED');
    assert.equal((await u[1]('POST', `/api/invite/${code}/join`, { budget_wish: -5 })).status, 400);

    await u[1]('POST', `/api/invite/${code}/join`, { budget_wish: 5000 });   // (10000 + 5000) / 2 = 7500
    assert.equal((await u[1]('GET', `/api/groups/${g}`)).body.budget, 7500);
    await u[2]('POST', `/api/invite/${code}/join`, { budget_wish: 12000 });  // 27000 / 3 = 9000
    await u[3]('POST', `/api/invite/${code}/join`, { budget_wish: 4000 });   // 31000 / 4 = 7750 → 7800
    view = (await u[3]('GET', `/api/groups/${g}`)).body;
    assert.equal(view.budget, 7800);
    assert.equal(view.budgetWishes, 4);
    // чужие суммы не отдаются никому
    assert.ok(!JSON.stringify(view).includes('12000'));
    assert.ok(!JSON.stringify(view).includes('5000'));

    // передумал — пересчёт
    const changed = await u[1]('POST', `/api/groups/${g}/budget-wish`, { value: 9000 }); // 35000 / 4 = 8750 → 8800
    assert.equal(changed.body.budget, 8800);

    // ушёл участник — пересчёт без него: (10000 + 9000 + 12000) / 3 = 10333 → 10300
    await u[0]('DELETE', `/api/groups/${g}/members/${u[3].id}`);
    assert.equal((await u[0]('GET', `/api/groups/${g}`)).body.budget, 10300);
    await u[3]('POST', `/api/invite/${code}/join`, { budget_wish: 4000 });   // снова 8800

    // жеребьёвка: бюджет застывает, сумму менять уже нельзя
    assert.equal((await u[0]('POST', `/api/groups/${g}/draw`)).status, 200);
    assert.equal((await u[2]('POST', `/api/groups/${g}/budget-wish`, { value: 50000 })).body.error.code, 'ALREADY_DRAWN');
    view = (await u[2]('GET', `/api/groups/${g}`)).body;
    assert.equal(view.budget, 8800);

    // лимит для цены подарка — это среднее
    const over = await u[2]('POST', `/api/groups/${g}/price`, { price: 9000 });
    assert.equal(over.body.error.code, 'OVER_BUDGET');
    assert.equal((await u[2]('POST', `/api/groups/${g}/price`, { price: 8800 })).status, 200);
  } finally {
    server.close();
  }
});

test('фиксированный бюджет: сумму задаёт организатор, вступление без суммы', async () => {
  const { server, client } = setup();
  try {
    const a = client(); const b = client();
    await a('POST', '/api/auth/register', { email: 'f1@t.kz', name: 'F1', password: 'secret123' });
    await b('POST', '/api/auth/register', { email: 'f2@t.kz', name: 'F2', password: 'secret123' });
    const g = (await a('POST', '/api/groups', { name: 'Офис', budget: 5000, draw_at: Date.now() + 864e5, exchange_at: Date.now() + 2 * 864e5 })).body.id;
    const code = (await a('GET', `/api/groups/${g}`)).body.inviteCode;
    assert.equal((await b('POST', `/api/invite/${code}/join`, {})).status, 200);
    const v = (await b('GET', `/api/groups/${g}`)).body;
    assert.equal(v.budgetMode, 'fixed');
    assert.equal(v.budget, 5000);
    assert.equal((await b('POST', `/api/groups/${g}/budget-wish`, { value: 1000 })).body.error.code, 'BUDGET_FIXED');
  } finally {
    server.close();
  }
});
