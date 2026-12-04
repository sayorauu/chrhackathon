'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { fallbackIdeas, giftIdeas } = require('../src/ideas');
const { titleFromUrl } = require('../src/linkPreview');

test('встроенные идеи: по интересам из вишлиста, но не сам вишлист; уважают «что не дарить» и бюджет', () => {
  const r = fallbackIdeas({ budget: 5000, currency: '₸', lang: 'ru', wishlist: { items: [{ title: 'Книга «Атомные привычки»' }], dontWant: 'Свечи и носки', sizes: '' } });
  assert.ok(!r.some((i) => /атомные привычки/i.test(i.title)), 'не повторяем вишлист');
  assert.ok(/книж|закладк|книг/i.test(r[0].title), 'первая идея связана с книгами: ' + r[0].title);
  assert.match(r[0].why, /Атомные привычки/);
  assert.ok(!r.some((i) => /свеч|носк/i.test(i.title)));
  assert.ok(!r.some((i) => /наушник|колонк/i.test(i.title)), 'дорогое не предлагаем при бюджете 5000');
  assert.ok(r.length >= 3);
});

test('идеи на казахском и английском', () => {
  const kk = fallbackIdeas({ budget: 20000, currency: '₸', lang: 'kk', wishlist: { items: [], dontWant: '' } });
  assert.ok(kk.length > 0 && /[әғқңөұүһі]/i.test(kk.map((i) => i.title).join(' ')));
  const en = fallbackIdeas({ budget: 50, currency: '$', lang: 'en', wishlist: { items: [], dontWant: '' } });
  assert.ok(en.every((i) => /^[\x20-\x7E’]+$/.test(i.title)));
});

test('ИИ-подсказки: Gemini, Groq, Claude и откат на встроенный подбор', async () => {
  const input = { budget: 10000, currency: '₸', lang: 'ru', name: 'Аня', wishlist: { items: [{ title: 'Книга' }], dontWant: '' } };
  const fail = await giftIdeas(input, { keys: { gemini: 'x' }, fetchImpl: async () => ({ ok: false, status: 429 }) });
  assert.equal(fail.source, 'builtin');

  let url = '';
  const gem = await giftIdeas(input, { keys: { gemini: 'k' }, fetchImpl: async (u, o) => { url = u; assert.equal(o.headers['x-goog-api-key'], 'k');
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '[{"title":"Лампа для чтения","why":"Любит книги"}]' }] } }] }) }; } });
  assert.equal(gem.provider, 'gemini');
  assert.match(url, /generativelanguage\.googleapis\.com/);
  assert.equal(gem.ideas[0].title, 'Лампа для чтения');

  const groq = await giftIdeas(input, { keys: { groq: 'g' }, fetchImpl: async (u, o) => { assert.match(u, /api\.groq\.com/); assert.equal(o.headers.authorization, 'Bearer g');
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'Вот: [{"title":"Закладка","why":"Книги"}]' } }] }) }; } });
  assert.equal(groq.provider, 'groq');
  assert.equal(groq.ideas[0].title, 'Закладка');

  // если первый провайдер упал — пробуем следующий
  const chain = await giftIdeas(input, { keys: { gemini: 'k', groq: 'g' }, fetchImpl: async (u) => u.includes('googleapis')
    ? { ok: false, status: 500 } : { ok: true, json: async () => ({ choices: [{ message: { content: '[{"title":"Плед","why":"Уют"}]' } }] }) } });
  assert.equal(chain.provider, 'groq');

  const claude = await giftIdeas(input, { keys: { claude: 'x' }, fetchImpl: async () => ({ ok: true, json: async () => ({ content: [{ text: '[{"title":"Плед","why":"Уютно"}]' }] }) }) });
  assert.equal(claude.provider, 'claude');
});

test('название товара из адреса ссылки', () => {
  assert.equal(titleFromUrl(new URL('https://kaspi.kz/shop/p/nastolnaya-igra-karkasson-100500123/')), 'Nastolnaya igra karkasson');
});

test('API: превью ссылки, идеи, фото благодарности, напоминание', async () => {
  const db = openDb(':memory:');
  const sent = [];
  const { app } = createApp(db, { notify: (uid, gid, kind) => sent.push({ uid, kind }) }, {
    secureCookie: false,
    linkPreview: async (u) => ({ url: u, site: 'kaspi.kz', title: 'Термокружка', image: 'https://img/x.jpg', price: '5990 ₸' }),
    giftIdeas: async (input) => ({ source: 'builtin', ideas: [{ title: 'Плед', why: input.name }] }),
  });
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
    const us = [];
    for (let i = 0; i < 3; i++) {
      const c = client();
      await c('POST', '/api/auth/register', { email: `b${i}@t.kz`, name: `B${i}`, password: 'secret123' });
      us.push(c);
    }
    const g = (await us[0]('POST', '/api/groups', { name: 'G', budget: 9000, draw_at: Date.now() + 864e5, exchange_at: Date.now() + 5 * 864e5 })).body.id;
    const code = (await us[0]('GET', `/api/groups/${g}`)).body.inviteCode;
    for (const c of us.slice(1)) await c('POST', `/api/invite/${code}/join`);

    const pv = await us[1]('POST', '/api/link-preview', { url: 'https://kaspi.kz/shop/p/x' });
    assert.equal(pv.body.title, 'Термокружка');
    assert.equal((await us[1]('POST', '/api/link-preview', { url: 'file:///etc/passwd' })).status, 400);
    assert.equal((await us[1]('POST', `/api/groups/${g}/wishlist/items`, { title: 'Кружка', url: 'https://kaspi.kz/x', image: 'https://img/x.jpg', price: '5990 ₸' })).status, 201);
    assert.equal((await us[1]('POST', `/api/groups/${g}/wishlist/items`, { title: 'X', image: 'javascript:alert(1)' })).status, 201);
    const items = (await us[1]('GET', `/api/groups/${g}`)).body.myWishlist.items;
    assert.equal(items[0].image, 'https://img/x.jpg');
    assert.equal(items[1].image, '', 'небезопасная картинка отброшена');

    // напоминание: только организатор, только тем, у кого пустой вишлист
    assert.equal((await us[1]('POST', `/api/groups/${g}/nudge`)).status, 403);
    const n = await us[0]('POST', `/api/groups/${g}/nudge`);
    assert.equal(n.body.sent, 1);
    assert.equal(sent.filter((s) => s.kind === 'nudge').length, 1);
    assert.equal((await us[0]('POST', `/api/groups/${g}/nudge`)).status, 400, 'не чаще раза в 10 минут');

    assert.equal((await us[0]('POST', `/api/groups/${g}/ideas`)).status, 400, 'до жеребьёвки нельзя');
    await us[0]('POST', `/api/groups/${g}/draw`);
    const ideas = await us[0]('POST', `/api/groups/${g}/ideas`);
    assert.equal(ideas.status, 200);
    assert.ok(['B1', 'B2'].includes(ideas.body.ideas[0].why), 'идеи для своего получателя');

    const png = 'data:image/png;base64,iVBORw0KGgo=';
    assert.equal((await us[1]('POST', `/api/groups/${g}/received`, { thanks: 'Спасибо', photo: png })).status, 200);
    assert.equal((await us[1]('POST', `/api/groups/${g}/received`, { photo: 'data:text/html;base64,PHNjcmlwdD4=' })).status, 400);
    assert.equal((await us[1]('GET', `/api/groups/${g}`)).body.fromSanta.thanksPhoto, png);
  } finally { server.close(); }
});
