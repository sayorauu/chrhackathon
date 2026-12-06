'use strict';
// Демо-режим: «Попробовать без регистрации».
// Создаёт гостя, готовую группу с участниками, вишлистами, проведённой
// жеребьёвкой, сообщением от Санты и складчиной. Гость — организатор группы.
// Все демо-аккаунты живут на домене demo.invalid и удаляются через сутки.

const crypto = require('node:crypto');
const { tx } = require('./db');

const DAY = 24 * 60 * 60 * 1000;
const DEMO_DOMAIN = '@demo.invalid';
const DEMO_TTL = DAY;
const NO_PASSWORD = '!demo'; // не bcrypt-хеш: войти по паролю в демо-аккаунты нельзя

const CONTENT = {
  ru: {
    me: 'Гость',
    group: 'Офис 2026 · демо',
    people: ['Айгерим', 'Данияр', 'Мадина', 'Арман', 'Жанна'],
    wishes: [
      [['Настольная игра «Каркассон»', 'Можно любое дополнение', 1], ['Тёплые носки с оленями', 'Размер 37–39']],
      [['Термокружка', 'Чтобы держала тепло в дороге', 1], ['Книга Харуки Мураками', 'Что-нибудь, кроме «Норвежского леса»']],
      [['Свеча с запахом хвои', ''], ['Пазл на 1000 деталей', 'Пейзажи или города', 1], ['Шоколад ручной работы', '']],
      [['Беспроводная мышка', 'Тихая, для работы'], ['Набор специй', 'Люблю готовить', 1]],
      [['Плед', 'Мягкий, серый или бежевый', 1], ['Ежедневник на 2027 год', '']],
    ],
    mine: [['Красивая кружка', 'Люблю большие, на 400 мл', 1], ['Что-нибудь к чаю', 'Сладости или хороший чай']],
    dontWant: 'Без косметики, пожалуйста',
    sizes: 'Одежда M, обувь 38',
    santaMsg: 'Привет! Я твой Тайный Санта 🎅 Подскажи: ты больше любишь сладкое или что-то полезное?',
    pool: () => 'Наушники для Мадины',
  },
  kk: {
    me: 'Қонақ',
    group: 'Кеңсе 2026 · демо',
    people: ['Айгерім', 'Данияр', 'Мадина', 'Арман', 'Жанна'],
    wishes: [
      [['«Каркассон» үстел ойыны', 'Кез келген толықтыру болады', 1], ['Бұғы суреті бар жылы шұлық', 'Өлшемі 37–39']],
      [['Термокружка', 'Жолда жылуды ұстау үшін', 1], ['Харуки Мураками кітабы', '']],
      [['Шырша иісті шам', ''], ['1000 бөлшектен тұратын пазл', 'Табиғат немесе қалалар', 1], ['Қолдан жасалған шоколад', '']],
      [['Сымсыз тінтуір', 'Жұмысқа арналған, тыныш'], ['Дәмдеуіштер жиынтығы', 'Тамақ пісіргенді жақсы көремін', 1]],
      [['Жұмсақ плед', 'Сұр немесе ақшыл', 1], ['2027 жылға арналған күнделік', '']],
    ],
    mine: [['Әдемі кружка', 'Үлкенін жақсы көремін', 1], ['Шайға бірдеңе', 'Тәттілер немесе жақсы шай']],
    dontWant: 'Косметика керек емес',
    sizes: 'Киім M, аяқ киім 38',
    santaMsg: 'Сәлем! Мен сенің Құпия Аяз Атаңмын 🎅 Айтшы: тәттіні жақсы көресің бе, әлде пайдалы бірдеңені ме?',
    pool: (name) => `${name} үшін құлаққап`,
  },
  en: {
    me: 'Guest',
    group: 'Office 2026 · demo',
    people: ['Aigerim', 'Daniyar', 'Madina', 'Arman', 'Zhanna'],
    wishes: [
      [['Carcassonne board game', 'Any expansion is fine too', 1], ['Warm socks with reindeer', 'Size 37–39']],
      [['Travel mug', 'One that keeps tea hot', 1], ['A Haruki Murakami novel', 'Anything but Norwegian Wood']],
      [['Pine-scented candle', ''], ['1000-piece jigsaw puzzle', 'Landscapes or cities', 1], ['Handmade chocolate', '']],
      [['Wireless mouse', 'A quiet one, for work'], ['Spice set', 'I love cooking', 1]],
      [['Soft blanket', 'Grey or beige', 1], ['2027 planner', '']],
    ],
    mine: [['A nice big mug', 'I like the 400 ml ones', 1], ['Something for tea time', 'Sweets or good tea']],
    dontWant: 'No cosmetics, please',
    sizes: 'Clothes M, shoes 38',
    santaMsg: 'Hi! I’m your Secret Santa 🎅 Quick question: are you more into sweets or something practical?',
    pool: (name) => `Headphones for ${name}`,
  },
};

const COLORS = ['#c0392b', '#1e8449', '#2471a3', '#b9770e', '#7d3c98', '#117a65'];
const AVATARS = ['🎅', '🤶', '🦌', '⛄', '🎄', '🎁'];

const isDemoEmail = (email) => typeof email === 'string' && email.endsWith(DEMO_DOMAIN);

/**
 * Создаёт демо-группу. runDraw и newInviteCode берутся из app.js, чтобы
 * жеребьёвка шла тем же кодом, что и у настоящих групп.
 * Возвращает { userId, groupId }.
 */
function createDemo(db, { lang = 'ru', runDraw, newInviteCode, notify }) {
  const c = CONTENT[lang] || CONTENT.ru;
  const now = Date.now();
  const tag = crypto.randomBytes(6).toString('hex');
  const addUser = (name, i) => Number(db.prepare(
    'INSERT INTO users (email, name, password_hash, avatar, color, lang, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(`demo-${tag}-${i}${DEMO_DOMAIN}`, name, NO_PASSWORD, AVATARS[i % AVATARS.length], COLORS[i % COLORS.length], lang, now).lastInsertRowid);

  const { userId, groupId, people } = tx(db, () => {
    const userId = addUser(c.me, 0);
    const people = c.people.map((name, i) => addUser(name, i + 1));
    const groupId = Number(db.prepare(`
      INSERT INTO groups (name, budget, budget_mode, currency, draw_at, exchange_at, organizer_id, invite_code, created_at)
      VALUES (?, ?, 'average', ?, ?, ?, ?, ?, ?)
    `).run(c.group, 10000, '₸', now - DAY, now + 10 * DAY, userId, newInviteCode(), now).lastInsertRowid);

    // бюджет «по среднему»: (10 000 + 8 000 + 12 000 + 10 000 + 15 000 + 5 000) / 6 = 10 000
    const WISHES = [10000, 8000, 12000, 10000, 15000, 5000];
    const addMember = db.prepare('INSERT INTO members (group_id, user_id, dont_want, sizes, budget_wish, joined_at) VALUES (?, ?, ?, ?, ?, ?)');
    const addWish = db.prepare('INSERT INTO wishlist_items (group_id, user_id, title, comment, priority) VALUES (?, ?, ?, ?, ?)');
    addMember.run(groupId, userId, c.dontWant, c.sizes, WISHES[0], now);
    for (const [title, comment, prio] of c.mine) addWish.run(groupId, userId, title, comment, prio ? 1 : 0);
    people.forEach((uid, i) => {
      addMember.run(groupId, uid, '', '', WISHES[i + 1], now);
      for (const [title, comment, prio] of c.wishes[i]) addWish.run(groupId, uid, title, comment, prio ? 1 : 0);
    });
    // Арман и Жанна — семья: не дарят друг другу
    db.prepare('INSERT INTO exclusions (group_id, a, b) VALUES (?, ?, ?)').run(groupId, people[3], people[4]);
    return { userId, groupId, people };
  });

  // жеребьёвка — тем же алгоритмом, что и у настоящих групп
  runDraw(db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId));

  tx(db, () => {
    // пара гостя: кто дарит гостю и кому дарит гость
    const santa = db.prepare('SELECT giver_id FROM assignments WHERE group_id = ? AND receiver_id = ?').get(groupId, userId).giver_id;
    db.prepare('INSERT INTO messages (group_id, giver_id, receiver_id, from_giver, body, created_at) VALUES (?, ?, ?, 1, ?, ?)')
      .run(groupId, santa, userId, c.santaMsg, now - 2 * 60 * 60 * 1000);
    // двое уже купили подарки — видно в общем прогрессе
    db.prepare('UPDATE assignments SET bought = 1, gift_price = 9500 WHERE group_id = ? AND giver_id = ?').run(groupId, people[0]);
    db.prepare('UPDATE assignments SET bought = 1, gift_price = 7800 WHERE group_id = ? AND giver_id = ?').run(groupId, people[2]);
    // складчина для участника, который не гость (гость её видит, получатель — нет)
    const forId = people[2];
    const forName = c.people[2];
    const poolId = Number(db.prepare(`
      INSERT INTO pools (group_id, creator_id, for_user_id, title, target, created_at) VALUES (?, ?, ?, ?, ?, ?)
    `).run(groupId, people[1], forId, c.pool(forName), 30000, now - DAY / 2).lastInsertRowid);
    const contrib = db.prepare('INSERT INTO pool_contributions (pool_id, user_id, amount, paid) VALUES (?, ?, ?, ?)');
    contrib.run(poolId, people[1], 10000, 1);
    contrib.run(poolId, people[3], 7000, 0);
  });
  notify(userId, groupId, 'message_from_santa', c.group);
  return { userId, groupId };
}

/** Удаляет демо-аккаунты и их группы старше суток. */
function cleanupDemos(db, now = Date.now()) {
  const old = db.prepare('SELECT id FROM users WHERE email LIKE ? AND created_at < ?')
    .all(`%${DEMO_DOMAIN}`, now - DEMO_TTL).map((r) => r.id);
  if (!old.length) return 0;
  tx(db, () => {
    const delGroups = db.prepare('DELETE FROM groups WHERE organizer_id = ?');
    const delUser = db.prepare('DELETE FROM users WHERE id = ?');
    for (const id of old) delGroups.run(id);
    for (const id of old) delUser.run(id);
  });
  return old.length;
}

module.exports = { createDemo, cleanupDemos, isDemoEmail };
