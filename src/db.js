'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

function openDb(file = process.env.DB_FILE || path.join(process.env.DATA_DIR || './data', 'santa.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      name          TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar        TEXT NOT NULL DEFAULT '🎅',
      color         TEXT NOT NULL DEFAULT '#c0392b',
      lang          TEXT NOT NULL DEFAULT 'ru',
      tg_chat_id    TEXT,
      tg_link_code  TEXT UNIQUE,
      created_at    INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS groups (
      id           INTEGER PRIMARY KEY,
      name         TEXT NOT NULL,
      budget       INTEGER NOT NULL,
      currency     TEXT NOT NULL DEFAULT '₸',
      draw_at      INTEGER NOT NULL,
      exchange_at  INTEGER NOT NULL,
      organizer_id INTEGER NOT NULL REFERENCES users(id),
      invite_code  TEXT NOT NULL UNIQUE,
      status       TEXT NOT NULL DEFAULT 'open',   -- open | drawn
      draw_error   TEXT,
      reminded     INTEGER NOT NULL DEFAULT 0,
      nudged_at    INTEGER NOT NULL DEFAULT 0,
      created_at   INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS members (
      group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      dont_want   TEXT NOT NULL DEFAULT '',
      sizes       TEXT NOT NULL DEFAULT '',
      reveal_vote INTEGER NOT NULL DEFAULT 0,
      joined_at   INTEGER NOT NULL,
      PRIMARY KEY (group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS wishlist_items (
      id       INTEGER PRIMARY KEY,
      group_id INTEGER NOT NULL,
      user_id  INTEGER NOT NULL,
      title    TEXT NOT NULL,
      comment  TEXT NOT NULL DEFAULT '',
      url      TEXT NOT NULL DEFAULT '',
      image    TEXT NOT NULL DEFAULT '',
      price    TEXT NOT NULL DEFAULT '',
      priority INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (group_id, user_id) REFERENCES members(group_id, user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS exclusions (
      id       INTEGER PRIMARY KEY,
      group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      a        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      b        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (group_id, a, b)
    );

    -- Результат жеребьёвки. Читается ТОЛЬКО по giver_id = текущий пользователь
    -- (или receiver_id = текущий пользователь без выдачи giver_id наружу).
    CREATE TABLE IF NOT EXISTS assignments (
      group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      giver_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      bought      INTEGER NOT NULL DEFAULT 0,
      received    INTEGER NOT NULL DEFAULT 0,
      thanks      TEXT NOT NULL DEFAULT '',
      thanks_photo TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (group_id, giver_id),
      UNIQUE (group_id, receiver_id)
    );

    -- Сообщение принадлежит паре (group, giver, receiver). from_giver = кто написал.
    CREATE TABLE IF NOT EXISTS messages (
      id          INTEGER PRIMARY KEY,
      group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      giver_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_giver  INTEGER NOT NULL,
      body        TEXT NOT NULL,
      created_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id         INTEGER PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      group_id   INTEGER REFERENCES groups(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL,
      text       TEXT NOT NULL,
      read       INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    -- Складчина: сбор на крупный подарок (без реальных платежей — только учёт)
    CREATE TABLE IF NOT EXISTS pools (
      id          INTEGER PRIMARY KEY,
      group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      creator_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      for_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      for_label   TEXT NOT NULL DEFAULT '',
      title       TEXT NOT NULL,
      target      INTEGER NOT NULL,
      url         TEXT NOT NULL DEFAULT '',
      status      TEXT NOT NULL DEFAULT 'open',   -- open | bought
      created_at  INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pool_contributions (
      pool_id INTEGER NOT NULL REFERENCES pools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount  INTEGER NOT NULL,
      paid    INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (pool_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_msg_pair ON messages(group_id, giver_id, receiver_id);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read);
  `);
  // миграции для баз, созданных до добавления колонок
  for (const sql of [
    "ALTER TABLE wishlist_items ADD COLUMN image TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE wishlist_items ADD COLUMN price TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE assignments ADD COLUMN thanks_photo TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE groups ADD COLUMN nudged_at INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE wishlist_items ADD COLUMN priority INTEGER NOT NULL DEFAULT 0',
    // бюджет «по среднему»: каждый пишет, сколько готов потратить, бюджет группы = среднее
    "ALTER TABLE groups ADD COLUMN budget_mode TEXT NOT NULL DEFAULT 'fixed'",
    'ALTER TABLE members ADD COLUMN budget_wish INTEGER',
    // сколько на самом деле стоит подарок дарителя — не больше бюджета группы
    'ALTER TABLE assignments ADD COLUMN gift_price INTEGER',
  ]) { try { db.exec(sql); } catch { /* колонка уже есть */ } }
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { openDb, tx };
