'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { tx } = require('./db');
const { draw, DrawError } = require('./draw');
const { giftIdeas } = require('./ideas');
const { linkPreview } = require('./linkPreview');
const { createDemo, cleanupDemos } = require('./demo');

const DAY = 24 * 60 * 60 * 1000;
const AVATARS = ['🎅', '🤶', '🦌', '⛄', '🎄', '🎁', '❄️', '🌟', '🍪', '🧦', '🔔', '🐧'];
const COLORS = ['#c0392b', '#1e8449', '#2471a3', '#b9770e', '#7d3c98', '#117a65', '#a04000', '#2e4053'];

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
const bad = (code, msg, details) => new HttpError(400, code, msg, details);
const forbidden = (msg = 'Нет доступа') => new HttpError(403, 'FORBIDDEN', msg);
const notFound = (msg = 'Не найдено') => new HttpError(404, 'NOT_FOUND', msg);

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function str(v, { max = 200, min = 0, field = 'поле' } = {}) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) throw bad('VALIDATION', `Заполните ${field}`);
  if (s.length > max) throw bad('VALIDATION', `Слишком длинное ${field} (максимум ${max})`);
  return s;
}
function url(v) {
  const s = str(v, { max: 1000, field: 'ссылку' });
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) throw bad('VALIDATION', 'Ссылка должна начинаться с http:// или https://');
  return s;
}
function ts(v, field) {
  const t = typeof v === 'number' ? v : Date.parse(v);
  if (!Number.isFinite(t)) throw bad('VALIDATION', `Укажите ${field}`);
  return t;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function createApp(db, notifier, opts = {}) {
  const app = express();
  const secureCookie = opts.secureCookie ?? process.env.NODE_ENV === 'production';
  // Telegram доступен, только если заданы и имя бота, и токен (без токена бот не получит /start)
  const botUsername = opts.botUsername ?? (process.env.TELEGRAM_BOT_TOKEN ? process.env.TELEGRAM_BOT_USERNAME : undefined);
  const notify = notifier.notify;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '600kb' }));
  const ideasFn = opts.giftIdeas || giftIdeas;
  const previewFn = opts.linkPreview || linkPreview;
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });

  // ---------- сессии ----------
  function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)')
      .run(sha256(token), userId, Date.now());
    res.cookie('sid', token, {
      httpOnly: true, sameSite: 'lax', secure: secureCookie, maxAge: 60 * DAY, path: '/',
    });
  }

  function auth(req, res, next) {
    const token = parseCookies(req.headers.cookie).sid ||
      (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return next(new HttpError(401, 'UNAUTHORIZED', 'Войдите в аккаунт'));
    const row = db.prepare(
      'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
    ).get(sha256(token));
    if (!row) return next(new HttpError(401, 'UNAUTHORIZED', 'Сессия истекла, войдите снова'));
    req.user = row;
    req.tokenHash = sha256(token);
    next();
  }

  const publicUser = (u) => ({ id: u.id, name: u.name, avatar: u.avatar, color: u.color });

  // ---------- авторизация ----------
  app.post('/api/auth/register', (req, res) => {
    const email = str(req.body.email, { max: 200, min: 3, field: 'почту' }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('VALIDATION', 'Некорректная почта');
    const name = str(req.body.name, { max: 50, min: 1, field: 'имя' });
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (password.length < 6) throw bad('WEAK_PASSWORD', 'Пароль должен быть не короче 6 символов');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      throw bad('EMAIL_TAKEN', 'Эта почта уже зарегистрирована');
    }
    const lang = ['ru', 'kk', 'en'].includes(req.body.lang) ? req.body.lang : 'ru';
    const avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO users (email, name, password_hash, avatar, color, lang, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(email, name, bcrypt.hashSync(password, 10), avatar, color, lang, Date.now());
    startSession(res, Number(lastInsertRowid));
    res.status(201).json({ ok: true });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
      throw new HttpError(401, 'BAD_CREDENTIALS', 'Неверная почта или пароль');
    }
    startSession(res, user.id);
    res.json({ ok: true });
  });

  app.post('/api/auth/logout', auth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
    res.clearCookie('sid', { path: '/' });
    res.json({ ok: true });
  });

  // ---------- демо без регистрации ----------
  const demoHits = new Map(); // ip -> [время запросов] — не больше 5 демо в минуту с одного адреса
  app.post('/api/demo', (req, res) => {
    const now = Date.now();
    const hits = (demoHits.get(req.ip) || []).filter((t) => now - t < 60_000);
    if (hits.length >= 5) throw new HttpError(429, 'TOO_MANY', 'Слишком много демо подряд, подождите минуту');
    hits.push(now); demoHits.set(req.ip, hits);
    if (demoHits.size > 5000) demoHits.clear();
    const lang = ['ru', 'kk', 'en'].includes(req.body?.lang) ? req.body.lang : 'ru';
    const { userId, groupId } = createDemo(db, { lang, runDraw, newInviteCode, notify });
    startSession(res, userId);
    res.status(201).json({ groupId });
  });

  // ---------- профиль ----------
  app.get('/api/me', auth, (req, res) => {
    const u = req.user;
    const unread = db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read = 0').get(u.id).c;
    res.json({
      ...publicUser(u), email: u.email, lang: u.lang, unread,
      telegram: { available: Boolean(botUsername), linked: Boolean(u.tg_chat_id) },
      avatars: AVATARS, colors: COLORS,
    });
  });

  app.patch('/api/me', auth, (req, res) => {
    const u = req.user;
    const name = req.body.name !== undefined ? str(req.body.name, { max: 50, min: 1, field: 'имя' }) : u.name;
    const avatar = AVATARS.includes(req.body.avatar) ? req.body.avatar : u.avatar;
    const color = COLORS.includes(req.body.color) ? req.body.color : u.color;
    const lang = ['ru', 'kk', 'en'].includes(req.body.lang) ? req.body.lang : u.lang;
    db.prepare('UPDATE users SET name = ?, avatar = ?, color = ?, lang = ? WHERE id = ?')
      .run(name, avatar, color, lang, u.id);
    res.json({ ok: true });
  });

  app.post('/api/me/telegram-link', auth, (req, res) => {
    if (!botUsername) throw bad('TG_UNAVAILABLE', 'Telegram-бот не настроен');
    const code = crypto.randomBytes(12).toString('hex');
    db.prepare('UPDATE users SET tg_link_code = ? WHERE id = ?').run(code, req.user.id);
    res.json({ url: `https://t.me/${botUsername}?start=${code}` });
  });

  // Удаление аккаунта: если жеребьёвка уже прошла, «сшиваем» цепочку
  // (даритель удалённого начинает дарить его получателю), чтобы никто не остался без подарка.
  app.delete('/api/me', auth, (req, res) => {
    const u = req.user;
    if (!bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) {
      throw new HttpError(401, 'BAD_CREDENTIALS', 'Неверный пароль');
    }
    const toNotify = [];
    tx(db, () => {
      const groups = db.prepare(
        'SELECT g.* FROM groups g JOIN members m ON m.group_id = g.id WHERE m.user_id = ?'
      ).all(u.id);
      for (const g of groups) {
        if (g.status === 'drawn') {
          const toMe = db.prepare('SELECT giver_id FROM assignments WHERE group_id = ? AND receiver_id = ?').get(g.id, u.id);
          const mine = db.prepare('SELECT receiver_id FROM assignments WHERE group_id = ? AND giver_id = ?').get(g.id, u.id);
          db.prepare('DELETE FROM assignments WHERE group_id = ? AND (giver_id = ? OR receiver_id = ?)').run(g.id, u.id, u.id);
          if (toMe && mine && toMe.giver_id !== mine.receiver_id) {
            db.prepare('INSERT INTO assignments (group_id, giver_id, receiver_id) VALUES (?, ?, ?)')
              .run(g.id, toMe.giver_id, mine.receiver_id);
            toNotify.push([toMe.giver_id, g.id, g.name]);
          }
        }
        if (g.organizer_id === u.id) {
          const next = db.prepare(
            'SELECT user_id FROM members WHERE group_id = ? AND user_id != ? ORDER BY joined_at LIMIT 1'
          ).get(g.id, u.id);
          if (next) db.prepare('UPDATE groups SET organizer_id = ? WHERE id = ?').run(next.user_id, g.id);
          else db.prepare('DELETE FROM groups WHERE id = ?').run(g.id);
        }
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
      for (const g of groups) syncBudget(g.id);
    });
    for (const [uid, gid, gname] of toNotify) notify(uid, gid, 'recipient_changed', gname);
    res.clearCookie('sid', { path: '/' });
    res.json({ ok: true });
  });

  // ---------- уведомления ----------
  app.get('/api/notifications', auth, (req, res) => {
    res.json(db.prepare(
      'SELECT id, group_id AS groupId, kind, text, read, created_at AS at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50'
    ).all(req.user.id));
  });
  app.post('/api/notifications/read', auth, (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
    res.json({ ok: true });
  });

  // ---------- группы ----------
  function loadGroup(req) {
    const id = Number(req.params.id);
    const g = db.prepare('SELECT * FROM groups WHERE id = ?').get(id);
    // Не раскрываем существование чужих групп: и «нет группы», и «не участник» → 404
    if (!g || !db.prepare('SELECT 1 FROM members WHERE group_id = ? AND user_id = ?').get(id, req.user.id)) {
      throw notFound('Группа не найдена');
    }
    return g;
  }
  // Ошибка прошлой жеребьёвки сбрасывается при любом изменении состава — тогда автожеребьёвка попробует снова.
  const clearDrawError = (gid) => db.prepare('UPDATE groups SET draw_error = NULL WHERE id = ?').run(gid);
  function requireOrganizer(g, user) {
    if (g.organizer_id !== user.id) throw forbidden('Только организатор может это сделать');
  }
  function requireOpen(g) {
    if (g.status !== 'open') throw bad('ALREADY_DRAWN', 'Жеребьёвка уже прошла — это больше нельзя изменить');
  }

  function newInviteCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
      let code = '';
      const bytes = crypto.randomBytes(6);
      for (const b of bytes) code += alphabet[b % alphabet.length];
      if (!db.prepare('SELECT 1 FROM groups WHERE invite_code = ?').get(code)) return code;
    }
  }

  function readGroupInput(body, current = {}) {
    const name = body.name !== undefined ? str(body.name, { max: 80, min: 1, field: 'название' }) : current.name;
    const budget = body.budget !== undefined ? Math.round(Number(body.budget)) : current.budget;
    if (!Number.isFinite(budget) || budget <= 0 || budget > 100_000_000) throw bad('VALIDATION', 'Укажите бюджет больше нуля');
    const currency = body.currency !== undefined ? str(body.currency, { max: 5, min: 1, field: 'валюту' }) : (current.currency || '₸');
    const drawAt = body.draw_at !== undefined ? ts(body.draw_at, 'дату жеребьёвки') : current.draw_at;
    const exchangeAt = body.exchange_at !== undefined ? ts(body.exchange_at, 'дату вручения') : current.exchange_at;
    if (exchangeAt < drawAt) throw bad('VALIDATION', 'Дата вручения должна быть позже даты жеребьёвки');
    const budgetMode = body.budget_mode !== undefined ? (body.budget_mode === 'average' ? 'average' : 'fixed') : (current.budget_mode || 'fixed');
    return { name, budget, currency, drawAt, exchangeAt, budgetMode };
  }

  // ---------- бюджет «по среднему» и цена подарка ----------
  const fmtMoney = (n, cur) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${cur}`;
  function readAmount(v, what) {
    const n = Math.round(Number(v));
    if (v === '' || v === null || v === undefined || !Number.isFinite(n) || n <= 0 || n > 100_000_000) {
      throw bad('VALIDATION', `Укажите ${what} больше нуля`);
    }
    return n;
  }
  // Круглое среднее: 7 333 → 7 300, 450 → 450, 27 → 27
  const niceRound = (x) => (x >= 1000 ? Math.round(x / 100) * 100 : x >= 100 ? Math.round(x / 10) * 10 : Math.max(1, Math.round(x)));
  // Пока жеребьёвки не было, бюджет группы в режиме «по среднему» = среднее пожеланий участников.
  // После жеребьёвки бюджет застывает.
  function syncBudget(gid) {
    const g = db.prepare('SELECT budget_mode, status FROM groups WHERE id = ?').get(gid);
    if (!g || g.budget_mode !== 'average' || g.status !== 'open') return;
    const r = db.prepare('SELECT AVG(budget_wish) a FROM members WHERE group_id = ? AND budget_wish IS NOT NULL').get(gid);
    if (r.a === null || r.a === undefined) return;
    db.prepare('UPDATE groups SET budget = ? WHERE id = ?').run(niceRound(r.a), gid);
  }

  app.get('/api/groups', auth, (req, res) => {
    res.json(db.prepare(`
      SELECT g.id, g.name, g.status, g.budget, g.currency, g.draw_at, g.exchange_at,
             g.organizer_id = ? AS isOrganizer,
             (SELECT COUNT(*) FROM members m2 WHERE m2.group_id = g.id) AS memberCount
      FROM groups g JOIN members m ON m.group_id = g.id
      WHERE m.user_id = ? ORDER BY g.exchange_at
    `).all(req.user.id, req.user.id).map((g) => ({ ...g, isOrganizer: Boolean(g.isOrganizer) })));
  });

  app.post('/api/groups', auth, (req, res) => {
    const g = readGroupInput(req.body);
    const id = tx(db, () => {
      const { lastInsertRowid } = db.prepare(`
        INSERT INTO groups (name, budget, budget_mode, currency, draw_at, exchange_at, organizer_id, invite_code, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(g.name, g.budget, g.budgetMode, g.currency, g.drawAt, g.exchangeAt, req.user.id, newInviteCode(), Date.now());
      db.prepare('INSERT INTO members (group_id, user_id, budget_wish, joined_at) VALUES (?, ?, ?, ?)')
        .run(lastInsertRowid, req.user.id, g.budgetMode === 'average' ? g.budget : null, Date.now());
      return Number(lastInsertRowid);
    });
    res.status(201).json({ id });
  });

  app.get('/api/invite/:code', auth, (req, res) => {
    const g = db.prepare(`
      SELECT g.id, g.name, g.budget, g.budget_mode AS budgetMode, g.currency, g.status, g.exchange_at, u.name AS organizer,
             (SELECT COUNT(*) FROM members m WHERE m.group_id = g.id) AS memberCount,
             EXISTS (SELECT 1 FROM members m WHERE m.group_id = g.id AND m.user_id = ?) AS isMember
      FROM groups g JOIN users u ON u.id = g.organizer_id WHERE g.invite_code = ?
    `).get(req.user.id, String(req.params.code).toUpperCase());
    if (!g) throw notFound('Приглашение не найдено — проверьте код');
    res.json({ ...g, isMember: Boolean(g.isMember) });
  });

  app.post('/api/invite/:code/join', auth, (req, res) => {
    const g = db.prepare('SELECT * FROM groups WHERE invite_code = ?').get(String(req.params.code).toUpperCase());
    if (!g) throw notFound('Приглашение не найдено — проверьте код');
    if (!db.prepare('SELECT 1 FROM members WHERE group_id = ? AND user_id = ?').get(g.id, req.user.id)) {
      if (g.status !== 'open') throw bad('ALREADY_DRAWN', 'В этой группе жеребьёвка уже прошла, вступить нельзя');
      const count = db.prepare('SELECT COUNT(*) c FROM members WHERE group_id = ?').get(g.id).c;
      if (count >= 500) throw bad('GROUP_FULL', 'В группе максимум 500 участников');
      const wish = req.body?.budget_wish !== undefined && req.body?.budget_wish !== null && req.body?.budget_wish !== ''
        ? readAmount(req.body.budget_wish, 'сумму, которую готовы потратить на подарок')
        : null;
      if (g.budget_mode === 'average' && wish === null) {
        throw bad('BUDGET_WISH_REQUIRED', 'Напишите, сколько вы готовы потратить на подарок — из этого посчитается общий бюджет');
      }
      db.prepare('INSERT INTO members (group_id, user_id, budget_wish, joined_at) VALUES (?, ?, ?, ?)').run(g.id, req.user.id, wish, Date.now());
      syncBudget(g.id);
      clearDrawError(g.id);
    }
    res.json({ id: g.id });
  });

  function wishlistOf(groupId, userId) {
    const m = db.prepare('SELECT dont_want, sizes FROM members WHERE group_id = ? AND user_id = ?').get(groupId, userId);
    const items = db.prepare('SELECT id, title, comment, url, image, price, priority FROM wishlist_items WHERE group_id = ? AND user_id = ? ORDER BY priority DESC, id')
      .all(groupId, userId);
    return { dontWant: m?.dont_want || '', sizes: m?.sizes || '', items };
  }

  function revealState(g) {
    const total = db.prepare('SELECT COUNT(*) c FROM members WHERE group_id = ?').get(g.id).c;
    const votes = db.prepare('SELECT COUNT(*) c FROM members WHERE group_id = ? AND reveal_vote = 1').get(g.id).c;
    const dateReached = Date.now() >= g.exchange_at;
    const needed = Math.floor(total / 2) + 1;
    return { votes, needed, total, dateReached, revealed: g.status === 'drawn' && dateReached && votes >= needed };
  }

  app.get('/api/groups/:id', auth, (req, res) => {
    const g = loadGroup(req);
    const me = req.user.id;
    const isOrganizer = g.organizer_id === me;
    const members = db.prepare(`
      SELECT u.id, u.name, u.avatar, u.color,
             EXISTS (SELECT 1 FROM wishlist_items w WHERE w.group_id = m.group_id AND w.user_id = u.id) AS hasWishlist
      FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY m.joined_at
    `).all(g.id).map((m) => ({ ...m, hasWishlist: Boolean(m.hasWishlist), isOrganizer: m.id === g.organizer_id }));

    const out = {
      id: g.id, name: g.name, budget: g.budget, currency: g.currency,
      draw_at: g.draw_at, exchange_at: g.exchange_at, status: g.status,
      inviteCode: g.invite_code, isOrganizer, members,
      budgetMode: g.budget_mode,
      myBudgetWish: db.prepare('SELECT budget_wish w FROM members WHERE group_id = ? AND user_id = ?').get(g.id, me).w,
      // только количество — чужие суммы никому не показываем
      budgetWishes: db.prepare('SELECT COUNT(budget_wish) c FROM members WHERE group_id = ?').get(g.id).c,
      myWishlist: wishlistOf(g.id, me),
      myRevealVote: Boolean(db.prepare('SELECT reveal_vote v FROM members WHERE group_id = ? AND user_id = ?').get(g.id, me).v),
      reveal: revealState(g),
    };
    if (isOrganizer) {
      out.drawError = g.draw_error;
      out.exclusions = db.prepare(`
        SELECT e.id, e.a, e.b FROM exclusions e WHERE e.group_id = ? ORDER BY e.id
      `).all(g.id);
    }
    if (g.status === 'drawn') {
      // Прогресс — только агрегаты, без имён.
      const p = db.prepare(
        'SELECT COUNT(*) total, COALESCE(SUM(bought),0) bought, COALESCE(SUM(received),0) received FROM assignments WHERE group_id = ?'
      ).get(g.id);
      out.progress = { total: p.total, bought: p.bought, received: p.received };

      const mine = db.prepare('SELECT * FROM assignments WHERE group_id = ? AND giver_id = ?').get(g.id, me);
      if (mine) {
        const r = db.prepare('SELECT * FROM users WHERE id = ?').get(mine.receiver_id);
        out.recipient = { ...publicUser(r), wishlist: wishlistOf(g.id, r.id), bought: Boolean(mine.bought), received: Boolean(mine.received), giftPrice: mine.gift_price };
      }
      const toMe = db.prepare('SELECT bought, received, thanks, thanks_photo FROM assignments WHERE group_id = ? AND receiver_id = ?').get(g.id, me);
      if (toMe) out.fromSanta = { bought: Boolean(toMe.bought), received: Boolean(toMe.received), thanks: toMe.thanks, thanksPhoto: toMe.thanks_photo };
    }
    res.json(out);
  });

  app.patch('/api/groups/:id', auth, (req, res) => {
    const g = loadGroup(req);
    requireOrganizer(g, req.user);
    requireOpen(g);
    const v = readGroupInput(req.body, g);
    db.prepare('UPDATE groups SET name = ?, budget = ?, budget_mode = ?, currency = ?, draw_at = ?, exchange_at = ?, draw_error = NULL WHERE id = ?')
      .run(v.name, v.budget, v.budgetMode, v.currency, v.drawAt, v.exchangeAt, g.id);
    if (v.budgetMode === 'average') {
      // включили «по среднему»: сумма организатора — его пожелание, если своего он ещё не писал
      db.prepare('UPDATE members SET budget_wish = COALESCE(budget_wish, ?) WHERE group_id = ? AND user_id = ?').run(v.budget, g.id, req.user.id);
      syncBudget(g.id);
    }
    res.json({ ok: true });
  });

  // Своё пожелание по бюджету (до жеребьёвки, в режиме «по среднему»)
  app.post('/api/groups/:id/budget-wish', auth, (req, res) => {
    const g = loadGroup(req);
    requireOpen(g);
    if (g.budget_mode !== 'average') throw bad('BUDGET_FIXED', 'В этой группе бюджет задаёт организатор');
    const wish = readAmount(req.body.value, 'сумму, которую готовы потратить на подарок');
    db.prepare('UPDATE members SET budget_wish = ? WHERE group_id = ? AND user_id = ?').run(wish, g.id, req.user.id);
    syncBudget(g.id);
    res.json({ ok: true, budget: db.prepare('SELECT budget FROM groups WHERE id = ?').get(g.id).budget });
  });

  // Сколько стоит мой подарок. Дороже бюджета группы — нельзя.
  app.post('/api/groups/:id/price', auth, (req, res) => {
    const g = loadGroup(req);
    if (g.status !== 'drawn') throw bad('NOT_DRAWN', 'Жеребьёвка ещё не прошла');
    const price = readAmount(req.body.price, 'цену подарка');
    if (price > g.budget) {
      throw bad('OVER_BUDGET', `Упс! Превышен лимит: бюджет группы ${fmtMoney(g.budget, g.currency)}, а подарок стоит ${fmtMoney(price, g.currency)}. Выберите подарок подешевле или поменяйте сумму.`,
        { budget: g.budget, price, over: price - g.budget });
    }
    const r = db.prepare('UPDATE assignments SET gift_price = ? WHERE group_id = ? AND giver_id = ?').run(price, g.id, req.user.id);
    if (!r.changes) throw notFound();
    res.json({ ok: true });
  });

  app.delete('/api/groups/:id/members/:uid', auth, (req, res) => {
    const g = loadGroup(req);
    const uid = Number(req.params.uid);
    if (uid !== req.user.id) requireOrganizer(g, req.user);
    requireOpen(g);
    if (uid === g.organizer_id) throw bad('ORGANIZER_LEAVE', 'Организатор не может покинуть группу');
    db.prepare('DELETE FROM members WHERE group_id = ? AND user_id = ?').run(g.id, uid);
    db.prepare('DELETE FROM exclusions WHERE group_id = ? AND (a = ? OR b = ?)').run(g.id, uid, uid);
    syncBudget(g.id);
    clearDrawError(g.id);
    res.json({ ok: true });
  });

  // ---------- вишлист ----------
  app.put('/api/groups/:id/wishlist', auth, (req, res) => {
    const g = loadGroup(req);
    db.prepare('UPDATE members SET dont_want = ?, sizes = ? WHERE group_id = ? AND user_id = ?').run(
      str(req.body.dontWant, { max: 1000, field: '«что не дарить»' }),
      str(req.body.sizes, { max: 300, field: 'размеры' }), g.id, req.user.id);
    res.json({ ok: true });
  });

  app.post('/api/groups/:id/wishlist/items', auth, (req, res) => {
    const g = loadGroup(req);
    const count = db.prepare('SELECT COUNT(*) c FROM wishlist_items WHERE group_id = ? AND user_id = ?').get(g.id, req.user.id).c;
    if (count >= 30) throw bad('VALIDATION', 'Максимум 30 позиций в вишлисте');
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO wishlist_items (group_id, user_id, title, comment, url, image, price) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(g.id, req.user.id, str(req.body.title, { max: 150, min: 1, field: 'название' }),
      str(req.body.comment, { max: 500, field: 'комментарий' }), url(req.body.url),
      /^https:\/\/[^\s"'<>]+$/.test(req.body.image || '') ? String(req.body.image).slice(0, 1000) : '',
      str(req.body.price, { max: 30, field: 'цену' }));
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  app.patch('/api/groups/:id/wishlist/items/:itemId', auth, (req, res) => {
    const g = loadGroup(req);
    const r = db.prepare('UPDATE wishlist_items SET priority = ? WHERE id = ? AND group_id = ? AND user_id = ?')
      .run(req.body.priority ? 1 : 0, Number(req.params.itemId), g.id, req.user.id);
    if (!r.changes) throw notFound();
    res.json({ ok: true });
  });

  app.delete('/api/groups/:id/wishlist/items/:itemId', auth, (req, res) => {
    const g = loadGroup(req);
    const r = db.prepare('DELETE FROM wishlist_items WHERE id = ? AND group_id = ? AND user_id = ?')
      .run(Number(req.params.itemId), g.id, req.user.id);
    if (!r.changes) throw notFound();
    res.json({ ok: true });
  });

  // ---------- исключения и жеребьёвка ----------
  app.post('/api/groups/:id/exclusions', auth, (req, res) => {
    const g = loadGroup(req);
    requireOrganizer(g, req.user);
    requireOpen(g);
    let [a, b] = [Number(req.body.a), Number(req.body.b)];
    if (a === b) throw bad('VALIDATION', 'Выберите двух разных участников');
    const isMember = db.prepare('SELECT 1 FROM members WHERE group_id = ? AND user_id = ?');
    if (!isMember.get(g.id, a) || !isMember.get(g.id, b)) throw bad('VALIDATION', 'Оба должны быть участниками группы');
    if (a > b) [a, b] = [b, a];
    db.prepare('INSERT OR IGNORE INTO exclusions (group_id, a, b) VALUES (?, ?, ?)').run(g.id, a, b);
    clearDrawError(g.id);
    res.status(201).json({ ok: true });
  });

  app.delete('/api/groups/:id/exclusions/:exId', auth, (req, res) => {
    const g = loadGroup(req);
    requireOrganizer(g, req.user);
    requireOpen(g);
    db.prepare('DELETE FROM exclusions WHERE id = ? AND group_id = ?').run(Number(req.params.exId), g.id);
    clearDrawError(g.id);
    res.json({ ok: true });
  });

  function runDraw(g) {
    const ids = db.prepare('SELECT user_id FROM members WHERE group_id = ?').all(g.id).map((r) => r.user_id);
    const ex = db.prepare('SELECT a, b FROM exclusions WHERE group_id = ?').all(g.id).map((r) => [r.a, r.b]);
    const names = new Map(db.prepare(
      'SELECT u.id, u.name FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?'
    ).all(g.id).map((r) => [r.id, r.name]));
    let result;
    try {
      result = draw(ids, ex);
    } catch (e) {
      if (!(e instanceof DrawError)) throw e;
      let msg = e.message;
      if (e.code === 'NO_OPTIONS') msg += `: ${e.details.givers.map((i) => names.get(i)).join(', ')}`;
      if (e.code === 'IMPOSSIBLE') {
        msg = `Жеребьёвка невозможна: ${e.details.givers.map((i) => names.get(i)).join(', ')} ` +
          `могут дарить только ${e.details.receivers.map((i) => names.get(i)).join(', ')} — ` +
          `получателей меньше, чем дарителей. Уберите часть исключений или пригласите ещё участников.`;
      }
      if (e.code === 'TOO_FEW') msg = 'Для жеребьёвки нужно минимум 3 участника';
      db.prepare('UPDATE groups SET draw_error = ? WHERE id = ?').run(msg, g.id);
      throw bad('DRAW_' + e.code, msg);
    }
    tx(db, () => {
      const fresh = db.prepare('SELECT status FROM groups WHERE id = ?').get(g.id);
      if (fresh.status !== 'open') throw bad('ALREADY_DRAWN', 'Жеребьёвка уже прошла');
      const ins = db.prepare('INSERT INTO assignments (group_id, giver_id, receiver_id) VALUES (?, ?, ?)');
      for (const [giver, receiver] of result) ins.run(g.id, giver, receiver);
      db.prepare("UPDATE groups SET status = 'drawn', draw_error = NULL WHERE id = ?").run(g.id);
    });
    for (const uid of ids) notify(uid, g.id, 'drawn', g.name);
  }

  app.post('/api/groups/:id/draw', auth, (req, res) => {
    const g = loadGroup(req);
    requireOrganizer(g, req.user);
    requireOpen(g);
    const count = db.prepare('SELECT COUNT(*) c FROM members WHERE group_id = ?').get(g.id).c;
    if (count < 3) throw bad('DRAW_TOO_FEW', 'Для жеребьёвки нужно минимум 3 участника');
    runDraw(g);
    res.json({ ok: true });
  });

  // ---------- анонимный чат ----------
  // role = 'recipient' — я даритель, пишу своему получателю (я знаю, кто он)
  // role = 'santa'     — я получатель, пишу своему Санте (я НЕ знаю, кто он)
  // В ответах нет ни одного id пользователя — только «моё / не моё».
  function pairFor(g, me, role) {
    if (g.status !== 'drawn') throw bad('NOT_DRAWN', 'Чат откроется после жеребьёвки');
    const a = role === 'recipient'
      ? db.prepare('SELECT giver_id, receiver_id FROM assignments WHERE group_id = ? AND giver_id = ?').get(g.id, me)
      : role === 'santa'
        ? db.prepare('SELECT giver_id, receiver_id FROM assignments WHERE group_id = ? AND receiver_id = ?').get(g.id, me)
        : null;
    if (!a) throw notFound('Чат не найден');
    return a;
  }

  app.get('/api/groups/:id/chat/:role', auth, (req, res) => {
    const g = loadGroup(req);
    const a = pairFor(g, req.user.id, req.params.role);
    const iAmGiver = req.params.role === 'recipient';
    const after = Number(req.query.after) || 0;
    const rows = db.prepare(
      'SELECT id, from_giver, body, created_at FROM messages WHERE group_id = ? AND giver_id = ? AND receiver_id = ? AND id > ? ORDER BY id LIMIT 500'
    ).all(g.id, a.giver_id, a.receiver_id, after);
    res.json(rows.map((m) => ({ id: m.id, mine: Boolean(m.from_giver) === iAmGiver, body: m.body, at: m.created_at })));
  });

  app.post('/api/groups/:id/chat/:role', auth, (req, res) => {
    const g = loadGroup(req);
    const a = pairFor(g, req.user.id, req.params.role);
    const iAmGiver = req.params.role === 'recipient';
    const body = str(req.body.body, { max: 2000, min: 1, field: 'сообщение' });
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO messages (group_id, giver_id, receiver_id, from_giver, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(g.id, a.giver_id, a.receiver_id, iAmGiver ? 1 : 0, body, Date.now());
    if (iAmGiver) notify(a.receiver_id, g.id, 'message_from_santa', g.name);
    else notify(a.giver_id, g.id, 'message_from_recipient', g.name);
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  // ---------- статусы ----------
  app.post('/api/groups/:id/bought', auth, (req, res) => {
    const g = loadGroup(req);
    if (g.status !== 'drawn') throw bad('NOT_DRAWN', 'Жеребьёвка ещё не прошла');
    const mine = db.prepare('SELECT gift_price FROM assignments WHERE group_id = ? AND giver_id = ?').get(g.id, req.user.id);
    if (!mine) throw notFound();
    if (req.body.value !== false) {
      if (mine.gift_price === null || mine.gift_price === undefined) throw bad('PRICE_REQUIRED', 'Сначала напишите, сколько стоит подарок');
      if (mine.gift_price > g.budget) throw bad('OVER_BUDGET', `Упс! Превышен лимит: бюджет группы ${fmtMoney(g.budget, g.currency)}. Поменяйте подарок.`);
    }
    db.prepare('UPDATE assignments SET bought = ? WHERE group_id = ? AND giver_id = ?')
      .run(req.body.value === false ? 0 : 1, g.id, req.user.id);
    res.json({ ok: true });
  });

  app.post('/api/groups/:id/received', auth, (req, res) => {
    const g = loadGroup(req);
    if (g.status !== 'drawn') throw bad('NOT_DRAWN', 'Жеребьёвка ещё не прошла');
    const thanks = req.body.thanks !== undefined ? str(req.body.thanks, { max: 500, field: 'благодарность' }) : null;
    let photo = null;
    if (req.body.photo !== undefined) {
      photo = String(req.body.photo || '');
      if (photo && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > 550_000)) {
        throw bad('VALIDATION', 'Фото должно быть картинкой до 400 КБ');
      }
    }
    const r = db.prepare(
      'UPDATE assignments SET received = ?, bought = MAX(bought, ?), thanks = COALESCE(?, thanks), thanks_photo = COALESCE(?, thanks_photo) WHERE group_id = ? AND receiver_id = ?'
    ).run(req.body.value === false ? 0 : 1, req.body.value === false ? 0 : 1, thanks, photo, g.id, req.user.id);
    if (!r.changes) throw notFound();
    res.json({ ok: true });
  });

  // ---------- раскрытие ----------
  app.post('/api/groups/:id/reveal-vote', auth, (req, res) => {
    const g = loadGroup(req);
    if (g.status !== 'drawn') throw bad('NOT_DRAWN', 'Жеребьёвка ещё не прошла');
    const before = revealState(g).revealed;
    if (before) throw bad('ALREADY_REVEALED', 'Уже раскрыто');
    db.prepare('UPDATE members SET reveal_vote = ? WHERE group_id = ? AND user_id = ?')
      .run(req.body.value === false ? 0 : 1, g.id, req.user.id);
    const after = revealState(g);
    if (!before && after.revealed) {
      for (const m of db.prepare('SELECT user_id FROM members WHERE group_id = ?').all(g.id)) {
        notify(m.user_id, g.id, 'revealed', g.name);
      }
    }
    res.json(after);
  });

  app.get('/api/groups/:id/reveal', auth, (req, res) => {
    const g = loadGroup(req);
    const st = revealState(g);
    if (!st.revealed) throw forbidden('Пары раскрываются только в день вручения и по согласию большинства группы');
    const rows = db.prepare(`
      SELECT gu.id gid, gu.name gname, gu.avatar gavatar, gu.color gcolor,
             ru.id rid, ru.name rname, ru.avatar ravatar, ru.color rcolor, a.thanks, a.thanks_photo, a.received
      FROM assignments a JOIN users gu ON gu.id = a.giver_id JOIN users ru ON ru.id = a.receiver_id
      WHERE a.group_id = ?
    `).all(g.id);
    res.json(rows.map((r) => ({
      giver: { id: r.gid, name: r.gname, avatar: r.gavatar, color: r.gcolor },
      receiver: { id: r.rid, name: r.rname, avatar: r.ravatar, color: r.rcolor },
      thanks: r.thanks, thanksPhoto: r.thanks_photo, received: Boolean(r.received),
    })));
  });

  // ---------- бонусы: превью ссылок, идеи подарков, напоминание ----------
  const previewHits = new Map();
  app.post('/api/link-preview', auth, async (req, res, next) => {
    try {
      const u = url(req.body.url);
      if (!u) throw bad('VALIDATION', 'Вставьте ссылку');
      const k = req.user.id, now = Date.now();
      const hits = (previewHits.get(k) || []).filter((t) => now - t < 60_000);
      if (hits.length >= 20) throw new HttpError(429, 'RATE_LIMIT', 'Слишком много запросов, подождите минуту');
      previewHits.set(k, [...hits, now]);
      res.json(await previewFn(u));
    } catch (e) { next(e); }
  });

  app.post('/api/groups/:id/ideas', auth, async (req, res, next) => {
    try {
      const g = loadGroup(req);
      if (g.status !== 'drawn') throw bad('NOT_DRAWN', 'Подсказки появятся после жеребьёвки');
      const a = db.prepare('SELECT receiver_id FROM assignments WHERE group_id = ? AND giver_id = ?').get(g.id, req.user.id);
      if (!a) throw notFound();
      const r = db.prepare('SELECT name FROM users WHERE id = ?').get(a.receiver_id);
      res.json(await ideasFn({
        budget: g.budget, currency: g.currency, wishlist: wishlistOf(g.id, a.receiver_id), lang: req.user.lang, name: r.name,
      }));
    } catch (e) { next(e); }
  });

  app.post('/api/groups/:id/nudge', auth, (req, res) => {
    const g = loadGroup(req);
    requireOrganizer(g, req.user);
    if (Date.now() - g.nudged_at < 10 * 60_000) throw bad('TOO_SOON', 'Напоминание уже отправлено, повторить можно через 10 минут');
    const lazy = db.prepare(`
      SELECT m.user_id FROM members m WHERE m.group_id = ? AND m.user_id != ?
        AND NOT EXISTS (SELECT 1 FROM wishlist_items w WHERE w.group_id = m.group_id AND w.user_id = m.user_id)
    `).all(g.id, req.user.id);
    db.prepare('UPDATE groups SET nudged_at = ? WHERE id = ?').run(Date.now(), g.id);
    for (const m of lazy) notify(m.user_id, g.id, 'nudge', g.name);
    res.json({ sent: lazy.length });
  });

  // ---------- складчина ----------
  // Сбор не виден тому, для кого он (for_user_id). Денег сервис не принимает — только суммы и отметки.
  function loadPool(g, req) {
    const p = db.prepare('SELECT * FROM pools WHERE id = ? AND group_id = ?').get(Number(req.params.poolId), g.id);
    if (!p || p.for_user_id === req.user.id) throw notFound('Сбор не найден');
    return p;
  }

  app.get('/api/groups/:id/pools', auth, (req, res) => {
    const g = loadGroup(req);
    const me = req.user.id;
    const pools = db.prepare(`
      SELECT p.*, cu.name AS creator_name, fu.name AS for_name FROM pools p
      JOIN users cu ON cu.id = p.creator_id LEFT JOIN users fu ON fu.id = p.for_user_id
      WHERE p.group_id = ? AND (p.for_user_id IS NULL OR p.for_user_id != ?) ORDER BY p.id DESC
    `).all(g.id, me);
    res.json(pools.map((p) => {
      const cs = db.prepare(`
        SELECT c.user_id, c.amount, c.paid, u.name, u.color FROM pool_contributions c JOIN users u ON u.id = c.user_id
        WHERE c.pool_id = ? ORDER BY c.amount DESC
      `).all(p.id);
      return {
        id: p.id, title: p.title, target: p.target, url: p.url, status: p.status,
        forName: p.for_name || p.for_label || '', creatorName: p.creator_name, isCreator: p.creator_id === me,
        pledged: cs.reduce((a, c) => a + c.amount, 0), paid: cs.filter((c) => c.paid).reduce((a, c) => a + c.amount, 0),
        contributions: cs.map((c) => ({ name: c.name, color: c.color, amount: c.amount, paid: Boolean(c.paid), mine: c.user_id === me })),
      };
    }));
  });

  app.post('/api/groups/:id/pools', auth, (req, res) => {
    const g = loadGroup(req);
    const title = str(req.body.title, { max: 120, min: 1, field: 'название подарка' });
    const target = Math.round(Number(req.body.target));
    if (!Number.isFinite(target) || target <= 0 || target > 100_000_000) throw bad('VALIDATION', 'Укажите сумму сбора больше нуля');
    let forUser = req.body.forUserId ? Number(req.body.forUserId) : null;
    if (forUser) {
      if (forUser === req.user.id) throw bad('VALIDATION', 'Нельзя собирать на подарок самому себе');
      if (!db.prepare('SELECT 1 FROM members WHERE group_id = ? AND user_id = ?').get(g.id, forUser)) throw bad('VALIDATION', 'Получатель должен быть в группе');
    }
    const count = db.prepare('SELECT COUNT(*) c FROM pools WHERE group_id = ?').get(g.id).c;
    if (count >= 50) throw bad('VALIDATION', 'В группе максимум 50 сборов');
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO pools (group_id, creator_id, for_user_id, for_label, title, target, url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(g.id, req.user.id, forUser, forUser ? '' : str(req.body.forLabel, { max: 60, field: 'для кого' }), title, target, url(req.body.url), Date.now());
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  app.post('/api/groups/:id/pools/:poolId/contribute', auth, (req, res) => {
    const g = loadGroup(req);
    const p = loadPool(g, req);
    if (p.status !== 'open') throw bad('POOL_CLOSED', 'Подарок уже куплен — сбор закрыт');
    const amount = Math.round(Number(req.body.amount));
    if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) throw bad('VALIDATION', 'Укажите сумму');
    if (amount === 0) db.prepare('DELETE FROM pool_contributions WHERE pool_id = ? AND user_id = ?').run(p.id, req.user.id);
    else db.prepare('INSERT INTO pool_contributions (pool_id, user_id, amount) VALUES (?, ?, ?) ON CONFLICT (pool_id, user_id) DO UPDATE SET amount = excluded.amount').run(p.id, req.user.id, amount);
    res.json({ ok: true });
  });

  app.post('/api/groups/:id/pools/:poolId/paid', auth, (req, res) => {
    const g = loadGroup(req);
    const p = loadPool(g, req);
    const r = db.prepare('UPDATE pool_contributions SET paid = ? WHERE pool_id = ? AND user_id = ?').run(req.body.value === false ? 0 : 1, p.id, req.user.id);
    if (!r.changes) throw bad('VALIDATION', 'Сначала укажите свою сумму');
    res.json({ ok: true });
  });

  app.post('/api/groups/:id/pools/:poolId/status', auth, (req, res) => {
    const g = loadGroup(req);
    const p = loadPool(g, req);
    if (p.creator_id !== req.user.id) throw forbidden('Статус меняет тот, кто создал сбор');
    db.prepare('UPDATE pools SET status = ? WHERE id = ?').run(req.body.status === 'bought' ? 'bought' : 'open', p.id);
    res.json({ ok: true });
  });

  app.delete('/api/groups/:id/pools/:poolId', auth, (req, res) => {
    const g = loadGroup(req);
    const p = loadPool(g, req);
    if (p.creator_id !== req.user.id) throw forbidden('Удалить сбор может только тот, кто его создал');
    db.prepare('DELETE FROM pools WHERE id = ?').run(p.id);
    res.json({ ok: true });
  });

  // ---------- статика и ошибки ----------
  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Нет такого метода' } }));
  const pub = path.join(__dirname, '..', 'public');
  const fonts = path.join(__dirname, '..', 'node_modules', '@fontsource');
  app.use('/fonts/manrope', express.static(path.join(fonts, 'manrope'), { maxAge: '30d' }));
  app.use('/fonts/unbounded', express.static(path.join(fonts, 'unbounded'), { maxAge: '30d' }));
  app.use('/fonts/onest', express.static(path.join(fonts, 'onest'), { maxAge: '30d' }));
  app.use('/fonts/montserrat', express.static(path.join(fonts, 'montserrat'), { maxAge: '30d' }));
  app.get('/vendor/qrcode.js', (req, res) => res.sendFile(path.join(__dirname, '..', 'node_modules', 'qrcode-generator', 'dist', 'qrcode.js')));
  app.use(express.static(pub, { index: 'index.html', maxAge: 0 })); // всегда сверяться с сервером — после деплоя у всех сразу новая версия
  app.get('*', (req, res) => res.sendFile(path.join(pub, 'index.html')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Слишком большой файл' } });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Некорректный запрос' } });
    }
    console.error(err);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Ошибка сервера, попробуйте ещё раз' } });
  });

  // ---------- планировщик (автожеребьёвка и напоминания) ----------
  function tick(now = Date.now()) {
    cleanupDemos(db, now);
    const due = db.prepare("SELECT * FROM groups WHERE status = 'open' AND draw_at <= ? AND draw_error IS NULL").all(now);
    for (const g of due) {
      try {
        runDraw(g);
      } catch (e) {
        const msg = e.message;
        db.prepare('UPDATE groups SET draw_error = ? WHERE id = ?').run(msg, g.id);
        notify(g.organizer_id, g.id, 'draw_failed', g.name, msg);
      }
    }
    const soon = db.prepare(
      "SELECT * FROM groups WHERE status = 'drawn' AND reminded = 0 AND exchange_at - ? <= ? AND exchange_at > ?"
    ).all(now, 2 * DAY, now);
    for (const g of soon) {
      db.prepare('UPDATE groups SET reminded = 1 WHERE id = ?').run(g.id);
      const days = Math.max(1, Math.ceil((g.exchange_at - now) / DAY));
      for (const m of db.prepare('SELECT m.user_id, u.lang FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?').all(g.id)) {
        const label = m.lang === 'en' ? `${days} day(s)` : m.lang === 'kk' ? `${days} күн` : `${days} дн.`;
        notify(m.user_id, g.id, 'reminder', g.name, label);
      }
    }
  }

  return { app, tick };
}

module.exports = { createApp };
