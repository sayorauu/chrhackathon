'use strict';
// Точка входа для Vercel (serverless). Статику из public/ Vercel отдаёт сам,
// сюда приходят /api/*, /fonts/*, /vendor/*.
//
// Демо-режим: база живёт в /tmp и сбрасывается, когда Vercel перезапускает
// функцию. Для постоянного хранения используйте Railway (см. README).
process.env.NODE_ENV ||= 'production';
process.env.DATA_DIR ||= '/tmp/santa';

const { openDb } = require('../src/db');
const { makeNotifier } = require('../src/notify');
const { createApp } = require('../src/app');

const db = openDb();
const notifier = makeNotifier(db);
const { app, tick } = createApp(db, notifier);

// Фонового таймера на Vercel нет, поэтому планировщик (автожеребьёвка,
// напоминания) запускается на входящих запросах, не чаще раза в 30 секунд.
let lastTick = 0;
module.exports = (req, res) => {
  const now = Date.now();
  if (now - lastTick > 30_000) {
    lastTick = now;
    try { tick(now); } catch (e) { console.error('tick failed', e); }
  }
  return app(req, res);
};
