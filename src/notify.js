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

function makeNotifier(db, { botToken = process.env.TELEGRAM_BOT_TOKEN, fetchImpl = globalThis.fetch } = {}) {
  const insert = db.prepare(
    'INSERT INTO notifications (user_id, group_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const getUser = db.prepare('SELECT lang, tg_chat_id FROM users WHERE id = ?');

  async function sendTelegram(chatId, text) {
    if (!botToken || !chatId) return;
    try {
      await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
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
          const m = msg?.text?.match(/^\/start\s+(\w+)/);
          if (!m) continue;
          const user = db.prepare('SELECT id, name FROM users WHERE tg_link_code = ?').get(m[1]);
          if (user) {
            db.prepare('UPDATE users SET tg_chat_id = ?, tg_link_code = NULL WHERE id = ?')
              .run(String(msg.chat.id), user.id);
            sendTelegram(msg.chat.id, `${user.name}, уведомления Тайного Санты подключены!`);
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
