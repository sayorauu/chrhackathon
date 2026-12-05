'use strict';
// Уведомления: всегда в приложении + в Telegram, если пользователь привязал бота
// и задан TELEGRAM_BOT_TOKEN.

const TEXTS = {
  drawn: {
    ru: (g) => `В группе «${g}» прошла жеребьёвка! Откройте приложение, чтобы узнать, кому вы дарите.`,
    kk: (g) => `«${g}» тобында жеребе тартылды! Кімге сыйлық беретініңізді білу үшін қолданбаны ашыңыз.`,
    en: (g) => `The draw in “${g}” is done! Open the app to see who you are gifting.`,
  },
  draw_failed: {
    ru: (g, e) => `Автоматическая жеребьёвка в «${g}» не прошла: ${e}`,
    kk: (g, e) => `«${g}» тобындағы автоматты жеребе өтпеді: ${e}`,
    en: (g, e) => `Automatic draw in “${g}” failed: ${e}`,
  },
  message_from_santa: {
    ru: (g) => `Тайный Санта написал вам в группе «${g}»`,
    kk: (g) => `«${g}» тобында Құпия Аяз Ата сізге хат жазды`,
    en: (g) => `Your Secret Santa sent you a message in “${g}”`,
  },
  message_from_recipient: {
    ru: (g) => `Ваш получатель ответил в группе «${g}»`,
    kk: (g) => `«${g}» тобында сыйлық алушы жауап берді`,
    en: (g) => `Your giftee replied in “${g}”`,
  },
  reminder: {
    ru: (g, d) => `До вручения подарков в «${g}» осталось ${d}. Не забудьте подарок!`,
    kk: (g, d) => `«${g}» тобында сыйлық тапсыруға ${d} қалды. Сыйлықты ұмытпаңыз!`,
    en: (g, d) => `${d} left until the gift exchange in “${g}”. Don’t forget your gift!`,
  },
  recipient_changed: {
    ru: (g) => `В группе «${g}» участник удалил аккаунт — у вас новый получатель.`,
    kk: (g) => `«${g}» тобында қатысушы аккаунтын жойды — сізде жаңа сыйлық алушы.`,
    en: (g) => `A member of “${g}” deleted their account — you have a new giftee.`,
  },
  nudge: {
    ru: (g) => `Организатор «${g}» просит заполнить вишлист — так Санте будет проще выбрать подарок.`,
    kk: (g) => `«${g}» ұйымдастырушысы тілектер тізімін толтыруды сұрайды — Аяз Атаға сыйлық таңдау оңай болады.`,
    en: (g) => `The organizer of “${g}” asks you to fill in your wishlist — it helps your Santa choose.`,
  },
  revealed: {
    ru: (g) => `В группе «${g}» раскрыли, кто кому дарил!`,
    kk: (g) => `«${g}» тобында кім кімге сыйлық бергені ашылды!`,
    en: (g) => `“${g}” has revealed who gifted whom!`,
  },
};

const BOT_TEXTS = {
  linked: {
    ru: (n) => `${n}, уведомления Тайного Санты подключены! 🎅 Сюда придут новости о жеребьёвке, сообщения от Санты и напоминание о вручении.`,
    kk: (n) => `${n}, Құпия Аяз Ата хабарламалары қосылды! 🎅 Мұнда жеребе, Аяз Атаның хаттары және сыйлық тапсыру туралы ескертулер келеді.`,
    en: (n) => `${n}, Secret Santa notifications are on! 🎅 You’ll get news about the draw, messages from your Santa and an exchange reminder here.`,
  },
  howto: {
    ru: 'Привет! Чтобы получать уведомления, откройте сайт Тайного Санты → профиль (кружок справа вверху) → «Подключить Telegram» и нажмите Start в открывшемся окне.',
    kk: 'Сәлем! Хабарламалар алу үшін Құпия Аяз Ата сайтын ашыңыз → профиль (жоғарғы оң жақтағы дөңгелек) → «Telegram қосу», содан кейін Start басыңыз.',
    en: 'Hi! To get notifications, open the Secret Santa site → profile (circle in the top right) → “Connect Telegram” and press Start in the window that opens.',
  },
  expired: {
    ru: 'Эта ссылка устарела. Нажмите «Подключить Telegram» в профиле на сайте ещё раз — придёт новая.',
    kk: 'Бұл сілтеме ескірген. Сайттағы профильде «Telegram қосу» батырмасын қайта басыңыз.',
    en: 'This link has expired. Press “Connect Telegram” in your profile on the site again to get a new one.',
  },
};

function makeNotifier(db, { botToken = process.env.TELEGRAM_BOT_TOKEN, fetchImpl = globalThis.fetch } = {}) {
  const insert = db.prepare(
    'INSERT INTO notifications (user_id, group_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const getUser = db.prepare('SELECT lang, tg_chat_id FROM users WHERE id = ?');

  async function sendTelegram(chatId, text) {
    if (!botToken || !chatId) return;
    try {
      const r = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      if (r && r.ok === false) console.error('telegram send failed: HTTP', r.status, await r.text().catch(() => ''));
    } catch (e) {
      console.error('telegram send failed:', e.message);
    }
  }

  function notify(userId, groupId, kind, ...args) {
    const user = getUser.get(userId);
    if (!user) return;
    const tpl = TEXTS[kind];
    const text = tpl ? (tpl[user.lang] || tpl.ru)(...args) : String(args[0] ?? kind);
    insert.run(userId, groupId, kind, text, Date.now());
    sendTelegram(user.tg_chat_id, text);
  }

  // Привязка Telegram: пользователь открывает t.me/<bot>?start=<код>, бот получает /start <код>.
  let offset = 0;
  let stopped = false;
  async function pollTelegram() {
    if (!botToken) return;
    while (!stopped) {
      try {
        const r = await fetchImpl(
          `https://api.telegram.org/bot${botToken}/getUpdates?timeout=25&offset=${offset}`
        );
        const data = await r.json();
        for (const u of data.result || []) {
          offset = u.update_id + 1;
          const msg = u.message;
          if (!msg?.text || !msg.chat) continue;
          const lang = /^kk/.test(msg.from?.language_code || '') ? 'kk' : /^en/.test(msg.from?.language_code || '') ? 'en' : 'ru';
          const m = msg.text.match(/^\/start(?:@\w+)?\s+(\w+)/);
          const user = m && db.prepare('SELECT id, name, lang FROM users WHERE tg_link_code = ?').get(m[1]);
          if (user) {
            db.prepare('UPDATE users SET tg_chat_id = ?, tg_link_code = NULL WHERE id = ?')
              .run(String(msg.chat.id), user.id);
            sendTelegram(msg.chat.id, BOT_TEXTS.linked[user.lang] ? BOT_TEXTS.linked[user.lang](user.name) : BOT_TEXTS.linked.ru(user.name));
          } else {
            // без кода или со старым кодом — подсказываем, как привязать
            sendTelegram(msg.chat.id, BOT_TEXTS[m ? 'expired' : 'howto'][lang]);
          }
        }
      } catch (e) {
        console.error('telegram poll failed:', e.message);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  }

  return { notify, pollTelegram, stop: () => { stopped = true; } };
}

module.exports = { makeNotifier };
