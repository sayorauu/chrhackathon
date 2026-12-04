'use strict';
// Точка входа для Vercel (serverless). Статику из public/ Vercel отдаёт сам,
// сюда приходят /api/*, /fonts/*, /vendor/*.
//
// Демо-режим: база живёт в /tmp и сбрасывается, когда Vercel перезапускает
// функцию. Для постоянного хранения используйте Railway (см. README).
process.env.NODE_ENV ||= 'production';
process.env.DATA_DIR ||= '/tmp/santa';

let app, tick, initError;
try {
  const { openDb } = require('../src/db');
  const { makeNotifier } = require('../src/notify');
  const { createApp } = require('../src/app');
  const db = openDb();
  const notifier = makeNotifier(db);
  ({ app, tick } = createApp(db, notifier));
} catch (e) {
  initError = e;
  console.error('init failed', e);
}

// Фонового таймера на Vercel нет, поэтому планировщик (автожеребьёвка,
// напоминания) запускается на входящих запросах, не чаще раза в 30 секунд.
let lastTick = 0;
module.exports = (req, res) => {
  if (initError) {
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'init failed', message: String(initError.message), node: process.version }));
  }
  const now = Date.now();
  if (now - lastTick > 30_000) {
    lastTick = now;
    try { tick(now); } catch (e) { console.error('tick failed', e); }
  }
  return app(req, res);
};
