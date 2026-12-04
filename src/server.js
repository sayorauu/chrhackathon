'use strict';
// На Vercel (если он распознал проект как Express и взял этот файл входом)
// отдаём serverless-обработчик: без listen, таймеров и опроса Telegram.
if (process.env.VERCEL) {
  module.exports = require('../api/index.js');
} else {
  const { openDb } = require('./db');
  const { makeNotifier } = require('./notify');
  const { createApp } = require('./app');

  const db = openDb();
  const notifier = makeNotifier(db);
  const { app, tick } = createApp(db, notifier);

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`🎅 Secret Santa on http://localhost:${port}`));

  setInterval(() => {
    try { tick(); } catch (e) { console.error('tick failed', e); }
  }, 30_000);
  tick();
  notifier.pollTelegram();
}
