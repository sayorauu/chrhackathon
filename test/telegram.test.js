'use strict';
// Бот: привязка по /start <код>, подсказка на /start без кода и на старый код.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { makeNotifier } = require('../src/notify');

test('бот привязывает по коду и отвечает на любой /start', async () => {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO users (email, name, password_hash, lang, tg_link_code, created_at) VALUES ('a@t.kz', 'Асель', 'x', 'ru', 'abc123', 0)").run();
  const updates = [
    { update_id: 1, message: { chat: { id: 111 }, from: { language_code: 'ru' }, text: '/start abc123' } },
    { update_id: 2, message: { chat: { id: 222 }, from: { language_code: 'en' }, text: '/start' } },
    { update_id: 3, message: { chat: { id: 333 }, from: { language_code: 'kk' }, text: '/start oldcode' } },
  ];
  const sent = [];
  let notifier;
  const fetchImpl = async (url, opts) => {
    if (url.includes('/sendMessage')) { sent.push(JSON.parse(opts.body)); return { ok: true }; }
    const batch = updates.splice(0);
    if (!batch.length) notifier.stop();
    return { json: async () => ({ ok: true, result: batch }) };
  };
  notifier = makeNotifier(db, { botToken: 'test', fetchImpl });
  await notifier.pollTelegram();

  assert.equal(db.prepare('SELECT tg_chat_id FROM users').get().tg_chat_id, '111');
  assert.match(sent.find((m) => m.chat_id === 111).text, /Асель, уведомления Тайного Санты подключены/);
  assert.match(sent.find((m) => m.chat_id === 222).text, /Connect Telegram/);
  assert.match(sent.find((m) => m.chat_id === 333).text, /ескірген/);
});
