/* Тайный Санта — клиент (без сборки). */
(() => {
  'use strict';

  // ---------- утилиты ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = $('#app');

  const S = {
    me: null,
    lang: localStorage.getItem('lang') || 'ru',
    timers: [],
  };
  if (!['ru', 'kk', 'en'].includes(S.lang)) S.lang = 'ru';

  const t = (key, vars = {}) => {
    const d = window.I18N[S.lang] || window.I18N.ru;
    let s = d[key] ?? window.I18N.ru[key] ?? key;
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
    return s;
  };
  const locale = () => ({ ru: 'ru-RU', kk: 'kk-KZ', en: 'en-GB' }[S.lang]);
  const fmtDate = (ms, withTime = false) => new Intl.DateTimeFormat(locale(), withTime
    ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms)).replace(/ (\d{4}) г\.$/, '\u00a0$1\u00a0г.');
  const fmtTime = (ms) => new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(ms));
  const money = (n, cur) => `${new Intl.NumberFormat(locale()).format(n)} ${esc(cur)}`;
  function until(ms) {
    const diff = ms - Date.now();
    if (diff <= 0) return t('now');
    const d = Math.floor(diff / 864e5), h = Math.floor((diff % 864e5) / 36e5), m = Math.floor((diff % 36e5) / 6e4);
    if (d > 0) return t('in_dh', { d, h });
    if (h > 0) return t('in_hm', { h, m });
    return t('in_m', { m: Math.max(1, m) });
  }
  const toLocalInput = (ms) => {
    const d = new Date(ms - new Date(ms).getTimezoneOffset() * 6e4);
    return d.toISOString().slice(0, 16);
  };

  // ---------- декор ----------
  const STAR = '<svg viewBox="0 0 100 100" aria-hidden="true"><g stroke="currentColor" stroke-width="9" stroke-linecap="butt"><path d="M50 4v92M4 50h92M17.5 17.5l65 65M82.5 17.5l-65 65"/></g></svg>';
  const star = (cls = '') => `<span class="star ${cls}">${STAR}</span>`;
  function fillStars(root = document) { $$('[data-star]', root).forEach((el) => { el.innerHTML = STAR; el.removeAttribute('data-star'); }); }

  function pineSVG(seed, cls) {
    let x = seed;
    const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
    let paths = '';
    const branch = (sx, sy, ang, len, depth, w) => {
      const ex = sx + Math.cos(ang) * len, ey = sy + Math.sin(ang) * len;
      const cx = (sx + ex) / 2 + Math.cos(ang + 1.57) * len * 0.08, cy = (sy + ey) / 2 + Math.sin(ang + 1.57) * len * 0.08;
      paths += `<path d="M${sx.toFixed(1)} ${sy.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="#2f2418" stroke-width="${w}" fill="none"/>`;
      const steps = Math.floor(len / 6);
      for (let i = 1; i < steps; i++) {
        const k = i / steps;
        const px = sx + (ex - sx) * k, py = sy + (ey - sy) * k;
        const nl = 22 * (1 - k * 0.55) * (0.8 + rnd() * 0.4);
        for (const side of [-1, 1]) {
          const a = ang + side * (0.75 + rnd() * 0.25);
          const g = 30 + Math.floor(rnd() * 30);
          paths += `<path d="M${px.toFixed(1)} ${py.toFixed(1)}l${(Math.cos(a) * nl).toFixed(1)} ${(Math.sin(a) * nl).toFixed(1)}" stroke="rgb(${18 + g / 3},${g + 20},${g / 2 + 14})" stroke-width="1.6"/>`;
        }
      }
      if (depth > 0) {
        for (let i = 0; i < 3; i++) {
          const k = 0.25 + rnd() * 0.55;
          branch(sx + (ex - sx) * k, sy + (ey - sy) * k, ang + (rnd() > 0.5 ? 1 : -1) * (0.5 + rnd() * 0.5), len * (0.35 + rnd() * 0.2), depth - 1, w * 0.6);
        }
      }
    };
    branch(0, 40, 0.55, 520, 2, 5);
    branch(0, 260, 0.2, 440, 2, 4);
    let bulbs = '';
    for (let i = 0; i < 14; i++) bulbs += `<circle cx="${(60 + rnd() * 420).toFixed(0)}" cy="${(60 + rnd() * 380).toFixed(0)}" r="2.4" fill="#ffd99a" opacity="${(0.5 + rnd() * 0.5).toFixed(2)}"/>`;
    return `<svg class="pine ${cls}" viewBox="0 0 560 560" stroke-linecap="round">${paths}${bulbs}</svg>`;
  }

  function hangLights() {
    let box = document.querySelector('.tb-lights');
    if (!box) {
      box = document.createElement('div');
      box.className = 'tb-lights';
      box.setAttribute('aria-hidden', 'true');
      document.querySelector('.topbar')?.appendChild(box);
    }
    const n = Math.max(8, Math.round(innerWidth / 46));
    const cols = ['#f2545b', '#ffc74f', '#4db6ec', '#2fa36b', '#ff8a3d'];
    box.innerHTML = Array.from({ length: n }, (_, i) =>
      `<span class="tb-bulb" style="--c:${cols[i % cols.length]};--len:${[6, 12, 8, 14, 7][i % 5]}px;--d:${((i * 37) % 23) / 10}s"></span>`).join('');
  }
  // гирлянда видна наверху страницы и прячется при прокрутке, чтобы не закрывать текст
  addEventListener('scroll', () => { document.documentElement.classList.toggle('scrolled', scrollY > 30); }, { passive: true });
  // гирлянда висит под самой нижней полосой шапки: под полосой демо, если она видна
  function placeLights() {
    let box = document.querySelector('.tb-lights');
    if (!box) { hangLights(); box = document.querySelector('.tb-lights'); if (!box) return; }
    const bar = document.querySelector('#demoBar');
    const host = bar && !bar.classList.contains('hidden') ? bar : document.querySelector('.topbar');
    if (host && box.parentElement !== host) host.appendChild(box);
  }
  let lightsT;
  addEventListener('resize', () => { clearTimeout(lightsT); lightsT = setTimeout(hangLights, 200); });

  function decorate() {
    hangLights();
    $('.bg').insertAdjacentHTML('beforeend', pineSVG(11, 'left') + pineSVG(57, 'right'));
    const lights = $('.lights');
    for (let i = 0; i < 9; i++) {
      const el = document.createElement('i');
      el.style.left = `${Math.random() * 100}%`;
      el.style.top = `${Math.random() * 100}%`;
      el.style.animationDelay = `${Math.random() * 4}s`;
      el.style.transform = `scale(${0.6 + Math.random()})`;
      lights.appendChild(el);
    }
    // снег
    const c = $('#snow'), ctx = c.getContext('2d');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let W, H, flakes;
    const resize = () => {
      W = c.width = innerWidth * devicePixelRatio; H = c.height = innerHeight * devicePixelRatio;
      flakes = Array.from({ length: Math.min(70, Math.floor(innerWidth / 20)) }, () => ({
        x: Math.random() * W, y: Math.random() * H, r: (0.6 + Math.random() * 1.8) * devicePixelRatio,
        s: (0.25 + Math.random() * 0.6) * devicePixelRatio, d: Math.random() * 6.28, star: Math.random() < 0.06,
      }));
    };
    resize(); addEventListener('resize', resize);
    (function frame() {
      ctx.clearRect(0, 0, W, H);
      const mx = (S.mouse?.x ?? -999) * devicePixelRatio, my = (S.mouse?.y ?? -999) * devicePixelRatio;
      for (const f of flakes) {
        f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.35;
        const dx = f.x - mx, dy = f.y - my, dist = Math.hypot(dx, dy), R = 140 * devicePixelRatio;
        if (dist < R) { const k = (1 - dist / R) * 6; f.x += (dx / dist) * k; f.y += (dy / dist) * k * 0.6; }
        if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; }
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = ctx.fillStyle = document.documentElement.dataset.theme === 'dark' ? '#e6eef9' : '#8fb2d4';
        if (f.star) {
          const r = f.r * 2.6; ctx.lineWidth = f.r * 0.6; ctx.beginPath();
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4 + f.d * 0.2; ctx.moveTo(f.x - Math.cos(a) * r, f.y - Math.sin(a) * r); ctx.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r); }
          ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.28); ctx.fill(); }
      }
      requestAnimationFrame(frame);
    })();
  }

  const GARLAND = `<svg class="garland" viewBox="0 0 600 46" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 6 Q75 40 150 10 T300 10 T450 10 T600 6" stroke="rgba(243,234,219,.35)" stroke-width="1.2" fill="none"/>
    ${[40, 95, 150, 205, 260, 315, 370, 425, 480, 535].map((x, i) => `<circle cx="${x}" cy="${[22, 30, 11, 22, 18, 22, 11, 22, 30, 15][i]}" r="3.2" fill="${i % 3 ? '#ffd99a' : '#e3c48e'}" opacity=".9"><animate attributeName="opacity" values=".35;1;.35" dur="${2 + (i % 4) * 0.6}s" repeatCount="indefinite"/></circle>`).join('')}
  </svg>`;
  const bauble = (right, len, color = '#e3c48e', delay = 0) => `<svg class="bauble" style="right:${right}px;animation-delay:${delay}s" viewBox="0 0 40 ${len + 40}" width="34" aria-hidden="true">
      <line x1="20" y1="0" x2="20" y2="${len}" stroke="rgba(243,234,219,.5)" stroke-width="1"/>
      <rect x="15" y="${len - 2}" width="10" height="7" rx="1.5" fill="#b8925a"/>
      <circle cx="20" cy="${len + 19}" r="15" fill="${color}"/>
      <circle cx="14" cy="${len + 13}" r="4.5" fill="#fff" opacity=".45"/>
    </svg>`;

  // ёлка — линейный рисунок из ярусов
  function treeSVG(cls = '') {
    const outline = 'M100 26 L126 70 L112 70 L142 112 L124 112 L160 158 L138 158 L178 206 L22 206 L62 158 L40 158 L76 112 L58 112 L88 70 L74 70 Z';
    const balls = [[92, 62, '#f2b634'], [116, 96, '#d7352b'], [84, 104, '#fff8ec'], [126, 140, '#f2b634'], [70, 146, '#d7352b'], [104, 150, '#fff8ec'], [148, 190, '#d7352b'], [52, 192, '#f2b634'], [100, 186, '#fff8ec']];
    return `<svg class="tree ${cls}" viewBox="0 0 200 240" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">
      <path d="${outline}"/>
      <path d="M92 206h16v18H92z"/>
      <path d="M80 78 Q100 90 120 76 M66 122 Q100 138 134 118 M50 168 Q100 186 150 164" stroke="#f2b634" stroke-width="1.6" stroke-dasharray="1.5 5"/>
      <path d="M100 6 l3.5 8.5 9 .8-6.9 5.9 2.1 8.8-7.7-4.7-7.7 4.7 2.1-8.8-6.9-5.9 9-.8z" fill="#f2b634" stroke="none"/>
      ${balls.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="4.2" fill="${c}" stroke="none"/>`).join('')}
    </svg>`;
  }

  const STEP_ART = [
    '<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><circle cx="12" cy="6.5" r="3.5"/><path d="M1.5 19c0-3.3 2.5-6 5.5-6 1.2 0 2.3.4 3.2 1.1A7 7 0 0 0 7 19.5z"/><path d="M22.5 19c0-3.3-2.5-6-5.5-6-1.2 0-2.3.4-3.2 1.1A7 7 0 0 1 17 19.5z"/><path d="M5.5 21c0-3.9 2.9-7 6.5-7s6.5 3.1 6.5 7z"/>',
    '<path d="M5 2h10l4 4v16H5z"/><path class="cut" d="M8.5 9.5h7M8.5 13h7M8.5 16.5h4"/>',
    '<path d="M3 15.5C3.5 9 7.5 5 12.5 5c3 0 5.2 1.3 6.5 3.4l.5 7.1z"/><circle cx="19.5" cy="5" r="3"/><rect x="2" y="15" width="19" height="5" rx="2.5"/>',
    '<path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 4.5V17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path class="cut" d="M9.8 8a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.4v.5M12 14.2v.1"/>',
  ];
  const stepArt = (i) => `<span class="ico step-art"><svg viewBox="0 0 24 24" aria-hidden="true">${STEP_ART[i]}</svg></span>`;

  // салют из звёздочек
  function confetti(x = innerWidth / 2, y = innerHeight / 2.4, n = 90) {
    SFX.play('magic');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = document.createElement('canvas');
    c.className = 'confetti';
    c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
    document.body.appendChild(c);
    const ctx = c.getContext('2d'); ctx.scale(devicePixelRatio, devicePixelRatio);
    const cols = ['#f3eadb', '#e3c48e', '#c9a46a', '#ffd99a', '#9fcf9a', '#e08a7a'];
    const ps = Array.from({ length: n }, () => {
      const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
      return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, r: 3 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: cols[Math.floor(Math.random() * cols.length)], star: Math.random() < 0.55, life: 1 };
    });
    let frame = 0;
    (function tick() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of ps) {
        p.vy += 0.22; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= 0.009;
        ctx.save(); ctx.globalAlpha = Math.max(0, p.life); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.strokeStyle = ctx.fillStyle = p.c;
        if (p.star) { ctx.lineWidth = p.r / 3.2; ctx.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; ctx.moveTo(-Math.cos(a) * p.r, -Math.sin(a) * p.r); ctx.lineTo(Math.cos(a) * p.r, Math.sin(a) * p.r); } ctx.stroke(); }
        else { ctx.beginPath(); ctx.arc(0, 0, p.r / 2.4, 0, 6.28); ctx.fill(); }
        ctx.restore();
      }
      if (++frame < 170) requestAnimationFrame(tick); else c.remove();
    })();
  }
  const burstAt = (el) => { const r = el.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top + r.height / 2, 60); };

  // сжатие фото перед отправкой
  function shrinkImage(file, max = 900) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(img.src);
        let q = 0.82, out = cv.toDataURL('image/jpeg', q);
        while (out.length > 520_000 && q > 0.4) { q -= 0.1; out = cv.toDataURL('image/jpeg', q); }
        resolve(out);
      };
      img.onerror = () => reject(new Error(t('photo_bad')));
      img.src = URL.createObjectURL(file);
    });
  }

  const initials = (name) => esc(String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  const ava = (u, size = '') => `<span class="avatar ${size}" style="--c:${esc(u.color)}">${initials(u.name)}</span>`;

  // ---------- API ----------
  async function api(method, path, body) {
    const r = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    const data = text ? JSON.parse(text) : null;
    if (!r.ok) {
      const e = new Error(data?.error?.message || t('err_generic'));
      e.code = data?.error?.code; e.status = r.status;
      throw e;
    }
    return data;
  }
  // ---------- звуки: синтезируются в браузере (без файлов), тихие и короткие ----------
  const SFX = (() => {
    let ctx = null;
    let on = true;
    try { on = localStorage.getItem('sfx') !== 'off'; } catch {}
    const ac = () => {
      if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    };
    function tone(freq, at, dur, { type = 'sine', gain = 0.06, to } = {}) {
      const c = ac(); if (!c) return;
      const t0 = c.currentTime + at;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t0);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    // колокольчик: основной тон + два обертона
    const bell = (f, at, gain = 0.05) => { tone(f, at, 0.7, { gain }); tone(f * 2.76, at, 0.4, { gain: gain * 0.35 }); tone(f * 5.4, at, 0.22, { gain: gain * 0.15 }); };
    const SOUNDS = {
      click: () => tone(620, 0, 0.07, { type: 'triangle', gain: 0.045, to: 860 }),
      tab: () => tone(500, 0, 0.06, { type: 'triangle', gain: 0.035, to: 640 }),
      success: () => { bell(1046.5, 0); bell(1318.5, 0.09); bell(1568, 0.18); },               // до-ми-соль
      error: () => { tone(240, 0, 0.16, { type: 'square', gain: 0.03, to: 170 }); tone(200, 0.15, 0.24, { type: 'square', gain: 0.028, to: 130 }); },
      magic: () => { [784, 988, 1175, 1568, 1976, 2349].forEach((f, i) => bell(f, i * 0.07, 0.038)); },
      pop: () => tone(380, 0, 0.12, { gain: 0.06, to: 980 }),
      jingle: () => { [1318.5, 1568, 1318.5, 1760, 1568].forEach((f, i) => bell(f, i * 0.11, 0.032)); }, // бубенцы
    };
    return {
      play(name) { if (!on) return; try { SOUNDS[name]?.(); } catch {} },
      get on() { return on; },
      set(v) { on = v; try { localStorage.setItem('sfx', v ? 'on' : 'off'); } catch {} },
    };
  })();
  // щелчок на любой кнопке, вкладке и переключателе
  document.addEventListener('click', (e) => {
    const el = e.target.closest('button, .btn, [role="button"], input[type="checkbox"], input[type="radio"]');
    if (!el || el.disabled || el.id === 'sfxBtn') return;
    SFX.play(el.classList.contains('tab') || el.closest('.lang, .switch') ? 'tab' : 'click');
  }, true);

  function toast(msg, err = false) {
    $$('.toast').forEach((x) => x.remove());
    const el = document.createElement('div');
    el.className = 'toast' + (err ? ' err' : '');
    el.textContent = msg;
    document.body.appendChild(el);
    SFX.play(err ? 'error' : 'success');
    setTimeout(() => el.remove(), 3600);
  }
  const fail = (e) => toast(e.message || t('err_generic'), true);
  const formData = (form) => Object.fromEntries(new FormData(form).entries());

  // ---------- шапка ----------
  function renderChrome() {
    document.documentElement.lang = S.lang;
    document.title = t('brand');
    $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $('#lang').innerHTML = ['kk', 'ru', 'en'].map((l) => `<button class="${l === S.lang ? 'on' : ''}" data-l="${l}">${l.toUpperCase()}</button>`).join('');
    const bell = $('#bell'), prof = $('#profileLink');
    bell.classList.toggle('hidden', !S.me);
    prof.classList.toggle('hidden', !S.me);
    bell.setAttribute('aria-label', t('notifications'));
    $('#themeBtn')?.setAttribute('aria-label', document.documentElement.getAttribute('data-theme') === 'dark' ? t('theme_light') : t('theme_dark'));
    syncSfxBtn();
    let bar = $('#demoBar');
    const demo = Boolean(S.me && String(S.me.email || '').endsWith('@demo.invalid'));
    if (demo && !bar) {
      bar = document.createElement('div'); bar.id = 'demoBar'; bar.className = 'demo-bar';
      $('.topbar').after(bar);
      bar.addEventListener('click', async (e) => {
        if (!e.target.closest('[data-signup]')) return;
        await api('POST', '/api/auth/logout').catch(() => {});
        S.me = null; renderChrome(); location.hash = '#/'; render();
        setTimeout(() => $('#auth')?.scrollIntoView({ behavior: 'smooth' }), 400);
      });
    }
    if (bar) {
      bar.classList.toggle('hidden', !demo);
      setTimeout(placeLights);
      bar.innerHTML = `<div class="wrap"><span>${t('demo_banner')}</span><button class="btn sm" data-signup>${t('demo_signup')}</button></div>`;
      placeLights();
    } else placeLights();
    if (S.me) {
      prof.innerHTML = avatarHTML(S.me, 'sm');
      prof.title = S.me.name;
      const b = $('#badge');
      b.textContent = S.me.unread; b.classList.toggle('hidden', !S.me.unread);
      if (typeof ringBell === 'function') setTimeout(ringBell);
    }
  }
  // шапка Санты для аватара
  const SANTA_HAT = '<svg viewBox="0 0 64 48" aria-hidden="true"><g stroke="#141414" stroke-width="3" stroke-linejoin="round"><path d="M8 36 C10 16 26 4 44 8 C52 10 56 18 56 26 L48 34 Z" fill="#f2545b"/><circle cx="56" cy="26" r="6" fill="#fffaf0"/><rect x="4" y="32" width="48" height="12" rx="6" fill="#fffaf0"/></g></svg>';
  const avatarHTML = (u, cls = 'sm') => `<span class="av-wrap av-${cls}"><span class="avatar ${cls}" style="--c:${esc(u.color)}">${initials(u.name)}</span><span class="av-hat">${SANTA_HAT}</span></span>`;
  // значок уведомления по типу
  const NOTE_ICON = {
    gift: '<path d="M3 9h18v4H3z"/><path d="M4.5 13h15v8h-15z"/><path d="M12 8.5C10 4 6.5 4 6.5 6.3 6.5 8 9 8.5 12 8.5zM12 8.5c2-4.5 5.5-4.5 5.5-2.2 0 1.7-2.5 2.2-5.5 2.2z"/>',
    chat: '<path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 4.5V17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path class="cut" d="M12 6.5V12l3.5 2.5"/>',
    reveal: '<rect x="2" y="4.5" width="20" height="15" rx="2.5"/><path class="cut" d="M3.5 6.5 12 12.8l8.5-6.3"/>',
    warn: '<path d="M12 2 23 21H1z"/><path class="cut" d="M12 9v5M12 17.2v.1"/>',
    list: '<path d="M5 2h10l4 4v16H5z"/><path class="cut" d="M8.5 9.5h7M8.5 13h7M8.5 16.5h4"/>',
  };
  const NOTE_KIND = { drawn: 'gift', message_from_santa: 'chat', message_from_recipient: 'chat', reminder: 'clock', revealed: 'reveal', draw_failed: 'warn', recipient_changed: 'gift', nudge: 'list' };
  const noteIcon = (kind) => `<span class="ico note-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${NOTE_ICON[NOTE_KIND[kind] || 'gift']}</svg></span>`;

  // ---------- новогодняя загрузка ----------
  const LOADER = document.createElement('div');
  LOADER.className = 'xl-ov';
  LOADER.setAttribute('role', 'status');
  LOADER.setAttribute('aria-live', 'polite');
  const BULB_COLORS = ['#f2545b', '#ffc74f', '#4db6ec', '#2fa36b', '#ff8a3d', '#f2545b', '#ffc74f'];
  LOADER.innerHTML = `
    <div class="xl-snow">${Array.from({ length: 18 }, (_, i) => `<i style="--x:${(i * 53) % 100};--d:${(i % 6) * 0.35};--s:${0.6 + (i % 4) * 0.25}"></i>`).join('')}</div>
    <div class="xl-card">
      <svg class="xl-garland" viewBox="0 0 320 64" aria-hidden="true">
        <path d="M4 10 Q80 46 160 18 T316 10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
        ${BULB_COLORS.map((c, i) => { const x = 22 + i * 46; const y = [22, 33, 26, 18, 21, 25, 16][i]; return `<g class="xl-bulb" style="--i:${i};--c:${c}"><rect x="${x - 4}" y="${y - 2}" width="8" height="7" rx="1.5" fill="currentColor"/><ellipse cx="${x}" cy="${y + 15}" rx="8" ry="11" fill="${c}" stroke="currentColor" stroke-width="2.5"/></g>`; }).join('')}
      </svg>
      <svg class="xl-gift" viewBox="0 0 160 160" aria-hidden="true">
        <g class="xl-sparks" fill="#ffc74f" stroke="#141414" stroke-width="2.5" stroke-linejoin="round">
          <path class="sp sp1" d="M38 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/>
          <path class="sp sp2" d="M80 14l4 10 10 4-10 4-4 10-4-10-10-4 10-4z"/>
          <path class="sp sp3" d="M122 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/>
        </g>
        <g stroke="#141414" stroke-width="4" stroke-linejoin="round">
          <ellipse class="xl-shadow" cx="80" cy="152" rx="52" ry="5" fill="rgba(0,0,0,.18)" stroke="none"/>
          <rect x="26" y="82" width="108" height="66" rx="10" fill="#f2545b"/>
          <rect x="72" y="82" width="16" height="66" fill="#ffc74f"/>
          <g class="xl-lid">
            <rect x="16" y="62" width="128" height="24" rx="8" fill="#f2545b"/>
            <rect x="72" y="62" width="16" height="24" fill="#ffc74f"/>
            <path d="M80 62 C70 40 46 36 46 50 C46 60 62 63 80 62 Z" fill="#ffc74f"/>
            <path d="M80 62 C90 40 114 36 114 50 C114 60 98 63 80 62 Z" fill="#ffc74f"/>
            <circle cx="80" cy="60" r="7" fill="#ffc74f"/>
          </g>
        </g>
      </svg>
      <div class="xl-text-row"><span class="xl-text"></span><span class="xl-dots"><i>.</i><i>.</i><i>.</i></span></div>
    </div>`;
  document.body.appendChild(LOADER);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let loaderShownAt = 0;
  function showLoader(text) {
    $('.xl-text', LOADER).textContent = text;
    if (!LOADER.classList.contains('on')) { LOADER.classList.add('on'); loaderShownAt = performance.now(); }
  }
  async function hideLoader(minMs = 700) {
    const left = minMs - (performance.now() - loaderShownAt);
    if (left > 0) await sleep(left);
    LOADER.classList.remove('on');
  }
  // праздничная пауза на 2 секунды: смена происходит под заставкой
  async function festive(text, action, ms = 2000) {
    SFX.play('jingle');
    if (reducedMotion) ms = 500;
    showLoader(text);
    S.festive = true;
    await sleep(ms * 0.45);
    await action();
    await sleep(ms * 0.55);
    S.festive = false;
    LOADER.classList.remove('on');
  }

  // светлая / тёмная тема (выбор запоминается; по умолчанию — как в системе)
  function applyTheme(th, save) {
    document.documentElement.setAttribute('data-theme', th);
    if (save) { try { localStorage.setItem('theme', th); } catch {} }
    const b = $('#themeBtn');
    if (b) b.setAttribute('aria-label', th === 'dark' ? t('theme_light') : t('theme_dark'));
    $('meta[name=theme-color]')?.setAttribute('content', th === 'dark' ? '#16130f' : '#f3ead8');
  }
  const syncSfxBtn = () => {
    const b = $('#sfxBtn'); if (!b) return;
    b.classList.toggle('off', !SFX.on);
    b.setAttribute('aria-pressed', String(SFX.on));
    b.setAttribute('aria-label', SFX.on ? t('sound_off') : t('sound_on'));
    b.title = b.getAttribute('aria-label');
  };
  $('#sfxBtn')?.addEventListener('click', () => { SFX.set(!SFX.on); syncSfxBtn(); SFX.play('success'); });
  $('#themeBtn')?.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    festive(t(next === 'dark' ? 'loading_dark' : 'loading_light'), () => applyTheme(next, true));
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', (e) => {
    let saved = null; try { saved = localStorage.getItem('theme'); } catch {}
    if (!saved) applyTheme(e.matches ? 'dark' : 'light', false);
  });
  $('#lang').addEventListener('click', async (e) => {
    const l = e.target.dataset.l; if (!l || l === S.lang) return;
    const label = (window.I18N[l] || window.I18N.ru).loading_lang;
    festive(label, async () => {
      S.lang = l; localStorage.setItem('lang', l);
      if (S.me) api('PATCH', '/api/me', { lang: l }).catch(() => {});
      renderChrome(); await render();
    });
  });

  async function refreshMe() {
    try { S.me = await api('GET', '/api/me'); } catch { S.me = null; }
    if (S.me && !localStorage.getItem('lang')) S.lang = S.me.lang;
    renderChrome();
  }

  // привязка Telegram — из профиля, кабинета и колокольчика
  const TG_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4L3 11l6 2 2 6 3-4 5 4z"/><path d="M9 13l12-9"/></svg>';
  const tgNeeded = () => Boolean(S.me?.telegram?.available && !S.me.telegram.linked);
  async function connectTelegram() {
    const w = window.open('', '_blank');
    try {
      const { url } = await api('POST', '/api/me/telegram-link');
      if (w) w.location.href = url; else location.href = url;
      toast(t('tg_after'));
    } catch (err) { if (w) w.close(); fail(err); }
  }

  // уведомления
  $('#bell').addEventListener('click', async (e) => {
    e.stopPropagation();
    const d = $('#drawer');
    if (!d.classList.contains('hidden')) { d.classList.add('hidden'); return; }
    const list = await api('GET', '/api/notifications').catch(() => []);
    const unread = list.filter((n) => !n.read).length;
    d.innerHTML = `<div class="dr-head"><b>${t('notifications')}</b>${unread ? `<span class="dr-count">${unread}</span>` : ''}</div>`
      + (tgNeeded() ? `<button class="note tg-note" data-tg>${TG_ICON}<span>${t('tg_link')}</span></button>` : '')
      + (list.length
        ? `<div class="dr-list">${list.map((n, i) => `<button type="button" class="note ${n.read ? '' : 'unread'}" style="--i:${Math.min(i, 8)}" data-g="${n.groupId || ''}">${noteIcon(n.kind)}<span class="note-body"><span class="note-text">${esc(n.text)}</span><time>${fmtTime(n.at)}</time></span>${n.read ? '' : '<i class="note-dot"></i>'}</button>`).join('')}</div>`
        : `<div class="dr-empty"><span class="ico">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>'}</span><p>${t('no_notifications')}</p></div>`);
    d.classList.remove('hidden');
    await api('POST', '/api/notifications/read').catch(() => {});
    if (S.me) { S.me.unread = 0; renderChrome(); }
  });
  $('#drawer').addEventListener('click', (e) => {
    if (e.target.closest('[data-tg]')) { $('#drawer').classList.add('hidden'); connectTelegram(); return; }
    const n = e.target.closest('.note'); if (!n) return;
    $('#drawer').classList.add('hidden');
    if (n.dataset.g) location.hash = `#/g/${n.dataset.g}`;
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#drawer')) $('#drawer').classList.add('hidden'); });
  setInterval(async () => {
    if (!S.me || document.hidden) return;
    try { const me = await api('GET', '/api/me'); if (me.unread !== S.me.unread) { S.me = me; renderChrome(); } } catch {}
  }, 15000);

  // ---------- роутер ----------
  function clearTimers() { S.timers.forEach(clearInterval); S.timers = []; }
  async function render() {
    const slow = setTimeout(() => showLoader(t('loading')), 450);
    try { return await renderInner(); } finally { clearTimeout(slow); if (LOADER.classList.contains('on') && !S.festive) hideLoader(); }
  }
  async function renderInner() {
    clearTimers();
    window.scrollTo({ top: 0 });
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    const [r, a, b] = parts;
    try {
      if (r === 'join' && a) {
        if (!S.me) { sessionStorage.setItem('pendingInvite', a); return viewLanding(t('login_to_join')); }
        return await viewJoin(a);
      }
      if (!S.me) return viewLanding();
      const pending = sessionStorage.getItem('pendingInvite');
      if (pending) { sessionStorage.removeItem('pendingInvite'); location.hash = `#/join/${pending}`; return; }
      if (r === 'new') return viewCreate();
      if (r === 'g' && a) return await viewGroup(Number(a), b || 'overview');
      if (r === 'profile') return viewProfile();
      return await viewDashboard();
    } catch (e) {
      if (e.status === 401) { S.me = null; renderChrome(); return viewLanding(); }
      app.innerHTML = `<div class="slide ink center rise"><h2 class="section">${t('oops')}</h2><p class="muted">${esc(e.message)}</p><a class="btn ghost mt" href="#/">${t('to_home')}</a></div>`;
    }
  }
  addEventListener('hashchange', render);

  // ---------- лендинг + вход ----------
  const FEATS = [
    ['f1', '<path d="M12 1.5c.9 5.6 4.9 9.6 10.5 10.5-5.6.9-9.6 4.9-10.5 10.5C11.1 16.9 7.1 12.9 1.5 12 7.1 11.1 11.1 7.1 12 1.5z"/><path d="M20 1.5c.3 1.9 1.6 3.2 3.5 3.5-1.9.3-3.2 1.6-3.5 3.5-.3-1.9-1.6-3.2-3.5-3.5 1.9-.3 3.2-1.6 3.5-3.5z"/>'],
    ['f2', '<g transform="rotate(-45 12 12)"><rect class="ln" x="2.5" y="8.5" width="11" height="7" rx="3.5"/><rect class="ln" x="10.5" y="8.5" width="11" height="7" rx="3.5"/></g>'],
    ['f3', '<ellipse cx="12" cy="6" rx="8" ry="3.5"/><path d="M4 8.5c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5V12c0 2-3.6 3.5-8 3.5S4 14 4 12z"/><path d="M4 15.5c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5V18c0 2-3.6 3.5-8 3.5S4 20 4 18z"/>'],
    ['f4', '<path d="M22 2.5 1.8 10.4c-.9.4-.9 1.6 0 1.9l5.2 1.8 2 6.2c.3.9 1.4 1.1 2 .4l2.8-3.1 5 3.7c.7.5 1.7.1 1.9-.8z"/><path class="cut" d="M7.5 14 19 5.5"/>'],
    ['f5', '<rect x="2" y="4.5" width="20" height="15" rx="2.5"/><path class="cut" d="M3.5 6.5 12 12.8l8.5-6.3"/>'],
    ['f6', '<circle cx="12" cy="12" r="10"/><path class="cut" d="M2.5 12h19M12 2.2c2.8 2.8 2.8 16.8 0 19.6M12 2.2c-2.8 2.8-2.8 16.8 0 19.6"/>'],
  ];
  // ---------- иллюстрации в стиле видео с подарком: толстый контур, плоские цвета, лёгкая анимация ----------
  const K = 'stroke="#141414" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"';
  const spark = (x, y, s, c, d) => `<g class="a-spark" style="--d:${d}s"><path d="M${x} ${y - s}l${s * 0.35} ${s * 0.65} ${s * 0.65} ${s * 0.35} -${s * 0.65} ${s * 0.35} -${s * 0.35} ${s * 0.65} -${s * 0.35} -${s * 0.65} -${s * 0.65} -${s * 0.35} ${s * 0.65} -${s * 0.35}z" fill="${c}" stroke="#141414" stroke-width="3" stroke-linejoin="round"/></g>`;
  const ART_LETTER = `<svg class="art" viewBox="0 0 320 300" aria-hidden="true">
    <circle cx="160" cy="160" r="128" fill="#d5e3f9"/>
    <g class="a-bob">
      <path d="M62 140 L160 70 L258 140 Z" fill="#7f58d6" ${K}/>
      <rect x="62" y="138" width="196" height="122" rx="12" fill="#7f58d6" ${K}/>
      <g class="a-letter">
        <rect x="94" y="78" width="132" height="140" rx="8" fill="#fffaf0" ${K}/>
        <path d="M114 104H206M114 124H190M114 144H200" ${K} stroke-width="3.5"/>
        <path class="a-heart" d="M160 198C140 184 131 173 135 164C139 155 152 155 160 166C168 155 181 155 185 164C189 173 180 184 160 198Z" fill="#f584a0" ${K} stroke-width="3.5"/>
      </g>
      <path d="M62 148L160 214L258 148V248A12 12 0 0 1 246 260H74A12 12 0 0 1 62 248Z" fill="#9a6ee6" ${K}/>
      <path d="M66 255L134 198M254 255L186 198" ${K}/>
      <circle cx="160" cy="224" r="20" fill="#c6f432" ${K}/>
      <path d="M160 213l3.2 6.6 7.2 1-5.2 5 1.3 7.2-6.5-3.4-6.5 3.4 1.3-7.2-5.2-5 7.2-1z" fill="#141414"/>
    </g>
    ${spark(48, 96, 18, '#f3c35a', 0)}${spark(276, 74, 13, '#c6f432', -0.8)}${spark(284, 214, 11, '#f584a0', -1.6)}
  </svg>`;
  const flakes = [[92, 0, 4.2], [118, -1.4, 3.6], [140, -2.6, 4.6], [166, -0.7, 3.9], [190, -3.1, 4.4], [214, -1.9, 3.7], [236, -0.3, 4.8], [104, -3.5, 5], [178, -2.2, 4.1], [226, -4, 3.5], [130, -4.4, 4.3], [200, -0.9, 5.2]]
    .map(([x, d, tt]) => `<circle class="flake" cx="${x}" cy="${120 + (x % 30)}" r="4" fill="#fff" stroke="#141414" stroke-width="1.6" style="--d:${d}s;--t:${tt}s"/>`).join('');
  const ART_GLOBE = `<svg class="art" viewBox="0 0 320 300" aria-hidden="true">
    <circle cx="160" cy="158" r="128" fill="#fde2c4"/>
    <defs><clipPath id="artGlobeClip"><circle cx="160" cy="128" r="88"/></clipPath></defs>
    <g class="a-tilt">
      <circle cx="160" cy="128" r="92" fill="#e3f1fc" ${K}/>
      <g clip-path="url(#artGlobeClip)">
        <path d="M60 192Q160 162 260 192V250H60Z" fill="#ffffff" ${K}/>
        <rect x="128" y="168" width="12" height="18" fill="#8a5a2b" ${K} stroke-width="3"/>
        <path d="M108 172L134 126L160 172Z" fill="#2fa36b" ${K}/>
        <path d="M114 148L134 104L154 148Z" fill="#2fa36b" ${K}/>
        <rect x="170" y="150" width="46" height="34" rx="4" fill="#9a6ee6" ${K}/>
        <rect x="188" y="150" width="10" height="34" fill="#c6f432" ${K} stroke-width="3"/>
        <path d="M193 150C182 136 172 142 180 150ZM193 150C204 136 214 142 206 150Z" fill="#f584a0" ${K} stroke-width="3"/>
        ${flakes}
      </g>
      <path d="M100 86A72 72 0 0 1 146 56" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/>
      <path d="M92 206H228L246 266A8 8 0 0 1 238 276H82A8 8 0 0 1 74 266Z" fill="#f584a0" ${K}/>
      <path d="M86 228H234L239 246H81Z" fill="#c6f432" ${K}/>
    </g>
    ${spark(44, 70, 14, '#f3c35a', -0.4)}${spark(282, 120, 16, '#9a6ee6', -1.2)}
  </svg>`;
  const slip = (x, y, r, c, d) => `<g class="a-slip" style="--d:${d}s"><g transform="rotate(${r} ${x + 20} ${y + 28})"><rect x="${x}" y="${y}" width="40" height="56" rx="4" fill="${c}" ${K} stroke-width="3.5"/><path d="M${x + 9} ${y + 16}h22M${x + 9} ${y + 28}h16" ${K} stroke-width="3"/></g></g>`;
  const ART_HAT = `<svg class="art" viewBox="0 0 260 240" aria-hidden="true">
    <circle cx="130" cy="130" r="104" fill="#fde2c4"/>
    ${slip(72, 60, -16, '#fffaf0', 0)}${slip(110, 46, 4, '#c6f432', -0.5)}${slip(148, 60, 18, '#f584a0', -1)}
    <path d="M46 118Q52 216 130 220Q208 216 214 118Z" fill="#e8413c" ${K}/>
    <path d="M186 132Q192 200 150 214Q204 208 208 132Z" fill="#141414"/>
    <rect x="34" y="100" width="192" height="36" rx="18" fill="#fffaf0" ${K}/>
    <path d="M70 112q6 6 0 12M110 110q6 7 0 14M150 110q6 7 0 14M190 112q6 6 0 12" fill="none" ${K} stroke-width="3"/>
    ${spark(36, 64, 13, '#f3c35a', -0.3)}${spark(226, 52, 15, '#9a6ee6', -1.1)}
  </svg>`;

  function viewLanding(notice) {
    app.innerHTML = `
      <section class="bento">
        <div class="tile t-main">
          <div class="baubles" aria-hidden="true">
            <span class="bb" style="--len:20px;--c:#f2545b;--d:0s;--sz:26px"><i></i></span>
            <span class="bb" style="--len:40px;--c:#4db6ec;--d:-1.2s;--sz:32px"><i></i></span>
            <span class="bb" style="--len:10px;--c:#2fa36b;--d:-0.6s;--sz:22px"><i></i></span>
          </div>
          <span class="chip">${t('hero_label')}</span>
          <h1 class="display hero-display">${t('hero_t1')} ${t('hero_t2')}</h1>
          <p class="lead">${t('hero_lead')}</p>
          <div class="cta">
            <a class="btn" href="#auth" data-scroll>${t('start')} <span class="arr">↗</span></a>
            <a class="btn ghost" href="#auth" data-scroll data-mode="login">${t('have_account')}</a>
          </div>
        </div>
        <div class="tile t-video">
          <video class="hero-video" src="/media/present.mp4" poster="/media/present-poster.png" autoplay muted loop playsinline preload="auto" aria-hidden="true"></video>
          <span class="chip ny-chip">${t('ny_until')}: <b>${Math.max(0, Math.ceil((new Date(new Date().getFullYear() + 1, 0, 1) - Date.now()) / 864e5))}</b> ${t('u_days')}</span>
          <div class="t-video-text">
            <span class="chip">${t('hb_chip')}</span>
            <p>${t('hb_text')}</p>
          </div>
        </div>
        <div class="tile t-demo">
          <span class="ico ico-lg"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.9 5.6 4.9 9.6 10.5 10.5-5.6.9-9.6 4.9-10.5 10.5C11.1 16.9 7.1 12.9 1.5 12 7.1 11.1 11.1 7.1 12 1.5z"/></svg></span>
          <div>
            <h3>${t('try_demo')}</h3>
            <p>${t('demo_hint')}</p>
            <button class="btn" type="button" id="demoBtn">${t('try_demo')} <span class="arr">↗</span></button>
          </div>
        </div>
        <div class="tile t-num">
          <div class="big">500</div>
          <p>${t('hb_num')}</p>
          <span class="chip">Қаз · Рус · Eng</span>
        </div>
      </section>

      <section class="pv">
        <div class="pv-text">
          <div class="eyebrow">${t('pv_eyebrow')}</div>
          <h2 class="section mt-s">${t('pv_title')}</h2>
          <p class="muted pv-lead">${t('pv_lead')}</p>
          <ul class="pv-points">
            ${['pv_p1', 'pv_p2', 'pv_p3'].map((k) => `<li>${star()}<span>${t(k)}</span></li>`).join('')}
          </ul>
        </div>
        <div class="pv-stage" aria-hidden="true">
          <div class="pv-card pv-tag">
            <span class="pv-hole"></span>
            <div class="pv-eyebrow">${t('pv_tag')}</div>
            <div class="pv-who"><span class="avatar" style="--c:#117a65">${esc(t('pv_name')[0])}</span><b>${t('pv_name')}</b></div>
            <ol class="pv-wl">
              <li><i>1</i><span>${t('pv_w1')}</span><em>★</em></li>
              <li><i>2</i><span>${t('pv_w2')}</span></li>
              <li><i>3</i><span>${t('pv_w3')}</span></li>
            </ol>
            <div class="pv-foot">${t('pv_dont')}</div>
          </div>
          <div class="pv-card pv-chat">
            <div class="pv-chat-h"><span class="avatar sm mystery">?</span>${t('pv_santa')}</div>
            <div class="msg them">${t('pv_m1')}</div>
            <div class="msg me">${t('pv_m2')}</div>
          </div>
          <div class="pv-card pv-prog">
            <div class="between"><span>${t('pv_prog')}</span><b>4 / 6</b></div>
            <div class="bar"><i style="width:66%"></i></div>
          </div>
        </div>
      </section>

      <section class="howto">
        <h2 class="section">${t('how_title')}</h2>
        <ol>
          ${['s1', 's2', 's3', 's4'].map((k, i) => `
            <li class="rise d${i + 1}"><div class="step-top">${stepArt(i)}<span class="n">${i + 1}</span></div><div><h3>${t(k + '_t')}</h3><p class="muted">${t(k + '_d')}</p></div></li>`).join('')}
        </ol>
      </section>

      <section class="feats">
        <div class="center"><div class="eyebrow">${t('f_eyebrow')}</div><h2 class="section mt-s">${t('f_title')}</h2></div>
        <div class="feat-grid">
          ${FEATS.map(([k, icon]) => `<div class="feat"><span class="ico"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></span><h3>${t(k + '_t')}</h3><p class="muted">${t(k + '_d')}</p></div>`).join('')}
        </div>
      </section>

      <section id="auth" class="auth-grid" style="margin-top:60px">
        <div class="auth-side l">${ART_LETTER}</div>
        <div class="slide wine auth">
          
          <div class="frame" style="margin-top:18px">
            <div class="eyebrow center">${t('welcome')}</div>
            <h2 class="section center mt-s mb" id="authTitle">${t('register')}</h2>
            ${notice ? `<div class="alert info mb">${esc(notice)}</div>` : ''}
            <div class="switch"><button data-m="register" class="on">${t('register')}</button><button data-m="login">${t('login')}</button></div>
            <form id="authForm" autocomplete="on">
              <label class="field" data-reg><span>${t('name')}</span><input class="input" name="name" maxlength="50" autocomplete="nickname" placeholder="${t('name_ph')}"></label>
              <label class="field"><span>${t('email')}</span><input class="input" name="email" type="email" required autocomplete="email" placeholder="you@mail.kz"></label>
              <label class="field"><span>${t('password')}</span><input class="input" name="password" type="password" required minlength="6" autocomplete="new-password" placeholder="${t('password_ph')}"></label>
              <button class="btn block mt" type="submit" id="authBtn">${t('create_account')}</button>
              <p class="faint small center mt-s" data-reg>${t('privacy_note')}</p>
            </form>
          </div>
        </div>
        <div class="auth-side r">${ART_GLOBE}</div>
      </section>`;
    let mode = 'register';
    const setMode = (m) => {
      mode = m;
      $$('.switch button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
      $$('[data-reg]').forEach((el) => el.classList.toggle('hidden', m !== 'register'));
      $('#authTitle').textContent = t(m);
      $('#authBtn').textContent = m === 'register' ? t('create_account') : t('login');
      $('[name=password]').autocomplete = m === 'register' ? 'new-password' : 'current-password';
    };
    $('.switch').addEventListener('click', (e) => e.target.dataset.m && setMode(e.target.dataset.m));
    $$('[data-scroll]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault(); if (a.dataset.mode) setMode(a.dataset.mode);
      $('#auth').scrollIntoView({ behavior: 'smooth' });
    }));
    $('#authForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(e.target);
      const btn = $('#authBtn'); btn.disabled = true;
      try {
        if (mode === 'register') await api('POST', '/api/auth/register', { ...f, lang: S.lang });
        else await api('POST', '/api/auth/login', f);
        await refreshMe();
        if (!location.hash.startsWith('#/join')) location.hash = '#/';
        render();
      } catch (err) { fail(err); } finally { btn.disabled = false; }
    });
    $('#demoBtn').addEventListener('click', async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const { groupId } = await api('POST', '/api/demo', { lang: S.lang });
        await refreshMe();
        location.hash = `#/g/${groupId}`;
      } catch (err) { fail(err); btn.disabled = false; }
    });
    if (notice) setTimeout(() => $('#auth').scrollIntoView({ behavior: 'smooth' }), 300);
  }

  // ---------- мои группы ----------
  async function viewDashboard() {
    const groups = await api('GET', '/api/groups');
    const tone = ['ink'];
    const ny = new Date(new Date().getFullYear() + (new Date().getMonth() === 0 && new Date().getDate() < 2 ? 0 : 1), 0, 1).getTime();
    app.innerHTML = `
      <section class="slide forest ny rise">
        
        <div class="ny-text">
          <div class="eyebrow">${t('hello', { name: esc(S.me.name) })}</div>
          <h2 class="section mt-s">${t('ny_until')}</h2>
          <div class="clock" id="nyClock"></div>
        </div>
        <img class="ny-peng" src="/media/penguins.png" alt="" width="495" height="586" decoding="async">
      </section>
      ${tgNeeded() ? `<div class="tg-cta rise d1">${TG_ICON}<span>${t('tg_cta')}</span><button class="btn sm" type="button" id="tgCta">${t('tg_link')}</button></div>` : ''}
      <div class="between rise mt" style="margin-top:44px">
        <div><div class="eyebrow">${t('groups_eyebrow')}</div><h2 class="section mt-s">${t('my_groups')}</h2></div>
        <form class="flex" id="codeForm"><input class="input" name="code" placeholder="${t('invite_code_ph')}" style="width:190px;text-transform:uppercase" maxlength="12"><button class="btn ghost sm" type="submit">${t('join')}</button></form>
      </div>
      <div class="grid cards mt">
        ${groups.map((g, i) => `
          <a class="slide ${tone[i % 3]} gcard rise d${(i % 4) + 1}" href="#/g/${g.id}">
            
            <div>${statusPill(g)}</div>
            <h3>${esc(g.name)}</h3>
            <div class="meta"><span>${money(g.budget, g.currency)}</span><span>${t('members')}: ${g.memberCount}</span></div>
            <div class="slide-foot"><span>${g.status === 'open' ? t('draw') + ' ' + fmtDate(g.draw_at, true) : t('exchange') + ' ' + fmtDate(g.exchange_at)}</span><span class="line"></span>${g.isOrganizer ? `<span>${t('organizer')}</span>` : ''}</div>
          </a>`).join('')}
        <a class="slide gcard add rise" href="#/new"><div><span class="ico ico-lg add-art"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3h3v7.5H21v3h-7.5V21h-3v-7.5H3v-3h7.5z"/></svg></span><h3>${t('create_group')}</h3><p class="muted small">${t('create_group_d')}</p></div></a>
      </div>`;
    $('#tgCta')?.addEventListener('click', connectTelegram);
    $('.gcard.add')?.addEventListener('pointerdown', (e) => {
      const card = e.currentTarget, r = card.getBoundingClientRect();
      for (let i = 0; i < 10; i++) {
        const sp = document.createElement('i');
        sp.className = 'add-spark';
        const a = (i / 10) * Math.PI * 2;
        sp.style.left = `${e.clientX - r.left}px`; sp.style.top = `${e.clientY - r.top}px`;
        sp.style.setProperty('--dx', `${Math.cos(a) * 70}px`); sp.style.setProperty('--dy', `${Math.sin(a) * 70}px`);
        sp.style.background = ['#f2545b', '#ffc74f', '#4db6ec', '#2fa36b'][i % 4];
        card.appendChild(sp);
        setTimeout(() => sp.remove(), 700);
      }
    });
    const tickNY = () => {
      const el = $('#nyClock'); if (!el) return;
      const d = Math.max(0, ny - Date.now());
      const parts = [[Math.floor(d / 864e5), t('u_days')], [Math.floor(d / 36e5) % 24, t('u_hours')], [Math.floor(d / 6e4) % 60, t('u_min')], [Math.floor(d / 1e3) % 60, t('u_sec')]];
      if (!el.children.length) el.innerHTML = parts.map(([, l]) => `<div><b></b><span>${l}</span></div>`).join('<i>✱</i>');
      $$('b', el).forEach((b, k) => {
        const v = String(parts[k][0]).padStart(2, '0');
        if (b.textContent !== v) { b.textContent = v; b.classList.remove('tick'); void b.offsetWidth; b.classList.add('tick'); }
      });
    };
    tickNY(); S.timers.push(setInterval(tickNY, 1000));
    $('#codeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = formData(e.target).code.trim().toUpperCase();
      if (code) location.hash = `#/join/${code}`;
    });
  }
  const statusPill = (g) => g.status === 'open'
    ? `<span class="pill">${t('status_open')}</span>`
    : Date.now() >= g.exchange_at ? `<span class="pill ok">${t('status_exchange')}</span>` : `<span class="pill gold">${t('status_drawn')}</span>`;

  // ---------- создание группы ----------
  function groupForm(g = {}) {
    const now = new Date();
    const drawDefault = g.draw_at || new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 12, 0).getTime();
    const exDefault = g.exchange_at || Math.max(new Date(now.getFullYear(), 11, 27, 18, 0).getTime(), drawDefault + 7 * 864e5);
    return `
      <label class="field"><span>${t('group_name')}</span><input class="input" name="name" required maxlength="80" value="${esc(g.name || '')}" placeholder="${t('group_name_ph')}"></label>
      <div class="field"><span>${t('budget_mode')}</span>
        <div class="bmode">
          <label class="bm-opt"><input type="radio" name="budget_mode" value="average" ${(g.budgetMode || 'average') === 'average' ? 'checked' : ''}><span><b>${t('bm_average')}</b><small>${t('bm_average_d')}</small></span></label>
          <label class="bm-opt"><input type="radio" name="budget_mode" value="fixed" ${g.budgetMode === 'fixed' ? 'checked' : ''}><span><b>${t('bm_fixed')}</b></span></label>
        </div>
      </div>
      <div class="row3">
        <label class="field"><span id="budgetLabel">${(g.budgetMode || 'average') === 'average' ? t('my_budget_wish') : t('budget')}</span><input class="input" name="budget" type="number" min="1" step="1" required value="${esc((g.budgetMode === 'average' ? g.myBudgetWish : null) || g.budget || 10000)}"></label>
        <label class="field"><span>${t('currency')}</span><select class="input" name="currency">${['₸', '₽', '$', '€', 'сом'].map((c) => `<option ${c === (g.currency || '₸') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      </div>
      <div class="row">
        <label class="field"><span>${t('draw_date')}</span><input class="input" name="draw_at" type="datetime-local" required value="${toLocalInput(drawDefault)}"></label>
        <label class="field"><span>${t('exchange_date')}</span><input class="input" name="exchange_at" type="datetime-local" required value="${toLocalInput(exDefault)}"></label>
      </div>
      <p class="faint small">${t('auto_draw_note')}</p>`;
  }
  const readGroupForm = (form) => {
    const f = formData(form);
    return { name: f.name, budget: Number(f.budget), budget_mode: f.budget_mode || 'fixed', currency: f.currency, draw_at: new Date(f.draw_at).getTime(), exchange_at: new Date(f.exchange_at).getTime() };
  };
  // подпись поля суммы меняется вместе со способом бюджета
  document.addEventListener('change', (e) => {
    if (e.target.name !== 'budget_mode') return;
    const lbl = $('#budgetLabel'); if (lbl) lbl.textContent = e.target.value === 'average' ? t('my_budget_wish') : t('budget');
  });

  function viewCreate() {
    app.innerHTML = `
      <div class="slide forest rise" style="max-width:720px;margin:0 auto">
        
        <div class="frame" style="margin-top:18px">
          <div class="eyebrow">${t('new_group')}</div>
          <h2 class="section mt-s mb">${t('create_group')}</h2>
          <form id="gform">${groupForm()}<div class="flex mt"><button class="btn" type="submit">${t('create')}</button><a class="btn ghost" href="#/">${t('cancel')}</a></div></form>
        </div>
      </div>`;
    $('#gform').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { const { id } = await api('POST', '/api/groups', readGroupForm(e.target)); toast(t('group_created')); location.hash = `#/g/${id}`; } catch (err) { fail(err); }
    });
  }

  // ---------- вступление ----------
  async function viewJoin(code) {
    const g = await api('GET', `/api/invite/${encodeURIComponent(code)}`);
    if (g.isMember) { location.hash = `#/g/${g.id}`; return; }
    app.innerHTML = `
      <div class="slide wine center rise" style="max-width:640px;margin:0 auto">
        
        <div class="frame">
          <div class="eyebrow">${t('invitation')}</div>
          <div style="width:56px;height:56px;margin:22px auto 6px">${star()}</div>
          <h2 class="section mt-s">${esc(g.name)}</h2>
          <p class="muted">${t('invited_by', { name: esc(g.organizer) })}</p>
          <dl class="kv" style="justify-content:center;margin:22px auto;width:max-content;text-align:left">
            <dt>${g.budgetMode === 'average' ? t('avg_now') : t('budget')}</dt><dd>${money(g.budget, g.currency)}</dd>
            <dt>${t('members')}</dt><dd>${g.memberCount}</dd>
            <dt>${t('exchange')}</dt><dd>${fmtDate(g.exchange_at)}</dd>
          </dl>
          ${g.status === 'open' && g.budgetMode === 'average' ? `
            <form id="joinForm" class="join-wish">
              <label class="field"><span>${t('join_wish')}</span>
                <div class="money-in"><input class="input" name="budget_wish" type="number" min="1" step="1" required placeholder="${esc(g.budget)}"><b>${esc(g.currency)}</b></div>
              </label>
              <p class="faint small">${t('join_wish_d')} ${t('avg_now')}: <b>${money(g.budget, g.currency)}</b></p>
              <button class="btn mt" type="submit">${t('join_group')}</button>
            </form>` : g.status === 'open' ? `<button class="btn" id="joinBtn">${t('join_group')}</button>` : `<div class="alert">${t('already_drawn_join')}</div>`}
        </div>
      </div>`;
    $('#joinBtn')?.addEventListener('click', async () => {
      try { const { id } = await api('POST', `/api/invite/${encodeURIComponent(code)}/join`); toast(t('joined')); location.hash = `#/g/${id}/wishlist`; } catch (err) { fail(err); }
    });
    $('#joinForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const { id } = await api('POST', `/api/invite/${encodeURIComponent(code)}/join`, { budget_wish: Number(formData(e.target).budget_wish) });
        toast(t('joined')); location.hash = `#/g/${id}/wishlist`;
      } catch (err) { fail(err); }
    });
  }

  // ---------- группа ----------
  async function viewGroup(id, tab) {
    const g = await api('GET', `/api/groups/${id}`);
    const drawn = g.status === 'drawn';
    const tabs = [['overview', t('tab_overview')], ['wishlist', t('tab_wishlist')]];
    if (drawn) tabs.push(['recipient', t('tab_recipient')], ['santa', t('tab_santa')], ['reveal', t('tab_reveal')]);
    tabs.push(['pool', t('tab_pool')]);
    if (g.isOrganizer && !drawn) tabs.push(['settings', t('tab_settings')]);
    if (!tabs.some(([k]) => k === tab)) tab = 'overview';
    const needWish = !g.myWishlist.items.length;

    app.innerHTML = `
      <section class="slide forest rise">
        ${bauble(40, 30)}${bauble(84, 58, '#f3eadb', 0.8)}
        <div style="padding-top:24px">
          <div class="flex"><span class="eyebrow">${t('group')}</span>${statusPill(g)}${g.isOrganizer ? `<span class="pill">${t('you_organizer')}</span>` : ''}</div>
          <h1 class="display mt-s" style="font-size:clamp(44px,8vw,96px)">${esc(g.name)}</h1>
          <div class="gmeta mt">
            <span><b>${money(g.budget, g.currency)}</b>${g.budgetMode === 'average' ? ` <em>${t('budget_avg_tag')}</em>` : ''}</span>
            <span><em>${t('draw')}</em> ${fmtDate(g.draw_at, true)}</span>
            <span><em>${t('exchange')}</em> ${fmtDate(g.exchange_at, true)}</span>
          </div>
        </div>
      </section>
      <nav class="tabs">${tabs.map(([k, label]) => `<button class="tab ${k === tab ? 'on' : ''}" data-tab="${k}">${label}${k === 'wishlist' && needWish ? '<span class="dot"></span>' : ''}</button>`).join('')}</nav>
      <section id="tabBody"></section>`;
    $('.tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]'); if (b) location.hash = `#/g/${id}/${b.dataset.tab}`;
    });
    const body = $('#tabBody');
    const reload = () => render();
    ({ overview: tabOverview, wishlist: tabWishlist, recipient: tabRecipient, santa: tabSanta, reveal: tabReveal, pool: tabPool, settings: tabSettings })[tab](g, body, reload);
  }

  function tabOverview(g, body, reload) {
    const drawn = g.status === 'drawn';
    const link = `${location.origin}/#/join/${g.inviteCode}`;
    const name = (uid) => esc(g.members.find((m) => m.id === uid)?.name || '?');
    const p = g.progress || { total: 0, bought: 0, received: 0 };
    const pct = (n) => (p.total ? Math.round((n / p.total) * 100) : 0);

    body.innerHTML = `
      <div class="grid two">
        <div class="stack">
          <div class="slide ink rise">
            <div class="slide-head"><h3>${t('members')} · ${g.members.length}</h3></div>
            <div class="people">
              ${g.members.map((m) => `
                <div class="person">
                  ${ava(m, 'sm')}
                  <span class="name">${esc(m.name)}${m.id === S.me.id ? ` <span class="faint">(${t('you')})</span>` : ''}</span>
                  ${m.isOrganizer ? `<span class="pill gold">${t('organizer')}</span>` : ''}
                  ${m.hasWishlist ? `<span class="pill check" title="${t('has_wishlist')}">✓ ${t('wishlist_short')}</span>` : ''}
                  ${g.isOrganizer && !drawn && !m.isOrganizer ? `<button class="btn ghost sm" data-kick="${m.id}" title="${t('remove')}">✕</button>` : ''}
                </div>`).join('')}
            </div>
            ${!drawn ? `
              <div class="mt">
                <div class="eyebrow mb" style="margin-bottom:10px">${t('invite_friends')}</div>
                <div class="invite"><code>${esc(g.inviteCode)}</code><button class="btn sm" id="copyLink">${t('copy_link')}</button></div>
                <div class="flex mt-s">
                  <button class="btn ghost sm" id="qrBtn">${t('qr_btn')}</button>
                  ${navigator.share ? `<button class="btn ghost sm" id="shareLink">${t('share')}</button>` : ''}
                  ${g.isOrganizer && g.members.some((m) => !m.hasWishlist && m.id !== S.me.id) ? `<button class="btn ghost sm" id="nudgeBtn">${t('nudge_btn')}</button>` : ''}
                </div>
              </div>` : ''}
          </div>
          ${!drawn && g.budgetMode === 'average' ? `
            <div class="slide ink rise d1 budget-card">
              <div class="slide-head"><h3>${t('group_budget')}</h3><span class="pill gold">${t('budget_avg_tag')}</span></div>
              <div class="bignum mt-s" style="font-size:46px">${money(g.budget, g.currency)}</div>
              <p class="muted small">${t('avg_of', { n: g.budgetWishes, m: g.members.length })}. ${t('avg_freeze')}.</p>
              ${g.myBudgetWish ? '' : `<div class="alert mt-s">${t('wish_missing')}</div>`}
              <form id="wishForm" class="mt">
                <label class="field"><span>${t('my_budget_wish')}</span>
                  <div class="money-in"><input class="input" name="value" type="number" min="1" step="1" required value="${esc(g.myBudgetWish ?? '')}" placeholder="${esc(g.budget)}"><b>${esc(g.currency)}</b><button class="btn sm" type="submit">${t('save_wish')}</button></div>
                </label>
                <p class="faint small">${t('join_wish_d')}</p>
              </form>
            </div>` : ''}
        </div>

        <div class="stack">
          ${drawn ? `
            <div class="slide ink rise d1">
              
              <div class="slide-head"><h3>${t('progress')}</h3></div>
              <div class="progress">
                <div><div class="stat"><span>${t('bought')}</span><span><b data-count="${p.bought}">0</b> / ${p.total}</span></div><div class="bar"><i style="width:0" data-w="${pct(p.bought)}%"></i></div></div>
                <div><div class="stat"><span>${t('received')}</span><span><b data-count="${p.received}">0</b> / ${p.total}</span></div><div class="bar"><i style="width:0" data-w="${pct(p.received)}%"></i></div></div>
              </div>
              <p class="faint small mt">${t('progress_note')}</p>
              <div class="flex mt">
                <a class="btn sm" href="#/g/${g.id}/recipient">${t('who_i_gift')}</a>
                <a class="btn ghost sm" href="#/g/${g.id}/santa">${t('write_santa')}</a>
              </div>
            </div>
            <div class="slide ink rise d2 center">
              <div class="eyebrow">${t('until_exchange')}</div>
              <div class="bignum mt-s">${until(g.exchange_at)}</div>
            </div>` : `
            <div class="slide ink rise d1">
              <div class="draw-art">${ART_HAT}</div>
              <div class="slide-head"><h3>${t('draw')}</h3></div>
              <div class="eyebrow">${t('auto_draw_in')}</div>
              <div class="bignum mt-s" style="font-size:46px">${until(g.draw_at)}</div>
              <p class="muted small">${fmtDate(g.draw_at, true)}</p>
              ${g.drawError ? `<div class="alert mt">${esc(g.drawError)}</div>` : ''}
              ${g.isOrganizer ? `
                 <button class="btn gold block mt magnet" id="drawBtn" ${g.members.length < 3 ? 'disabled' : ''}>${star()} ${t('draw_now')}</button>
                ${g.members.length < 3 ? `<p class="faint small mt-s">${t('need_3')}</p>` : ''}` : `<p class="faint small mt">${t('wait_draw')}</p>`}
            </div>
            ${g.isOrganizer ? `
              <div class="slide ink rise d2">
                <div class="slide-head"><h3>${t('exclusions')}</h3></div>
                <p class="muted small">${t('exclusions_d')}</p>
                <div class="people mt-s">
                  ${(g.exclusions || []).map((x) => `<div class="person"><span class="name">${name(x.a)} <span class="faint">✕</span> ${name(x.b)}</span><button class="btn ghost sm" data-unex="${x.id}">${t('remove')}</button></div>`).join('') || `<p class="faint small">${t('no_exclusions')}</p>`}
                </div>
                ${g.members.length >= 2 ? `
                  <form id="exForm" class="row mt" style="align-items:end">
                    <select class="input" name="a">${g.members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
                    <select class="input" name="b">${g.members.map((m, i) => `<option value="${m.id}" ${i === 1 ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
                    <button class="btn ghost sm" type="submit" style="grid-column:1/-1">${t('add_exclusion')}</button>
                  </form>` : ''}
              </div>` : ''}
            `}
        </div>
      </div>`;

    $('#wishForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('POST', `/api/groups/${g.id}/budget-wish`, { value: Number(formData(e.target).value) }); toast(t('wish_saved')); reload(); } catch (err) { fail(err); }
    });
    $('#copyLink')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(link); toast(t('link_copied')); } catch { prompt(t('copy_link'), link); }
    });
    $('#qrBtn')?.addEventListener('click', () => {
      if (typeof window.qrcode !== 'function') { toast(t('err_generic'), true); return; }
      const qr = window.qrcode(0, 'M'); qr.addData(link); qr.make();
      const ov = document.createElement('div');
      ov.className = 'qr-ov';
      ov.innerHTML = `<div class="qr-card"><div class="eyebrow">${esc(g.name)}</div><div class="qr-img">${qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true })}</div>
        <div class="invite-code">${esc(g.inviteCode)}</div><p class="small">${t('qr_hint')}</p><button class="btn ghost sm" type="button">${t('close')}</button></div>`;
      document.body.appendChild(ov);
      const close = () => { ov.classList.add('bye'); setTimeout(() => ov.remove(), 250); };
      ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('button')) close(); });
    });
    $('#shareLink')?.addEventListener('click', () => navigator.share({ title: g.name, text: t('share_text', { name: g.name }), url: link }).catch(() => {}));
    $('#nudgeBtn')?.addEventListener('click', async (e) => {
      try { const r = await api('POST', `/api/groups/${g.id}/nudge`); toast(t('nudge_sent', { n: r.sent })); e.target.disabled = true; } catch (err) { fail(err); }
    });
    $('#drawBtn')?.addEventListener('click', async (e) => {
      if (!confirm(t('draw_confirm'))) return;
      e.target.disabled = true;
      try { await api('POST', `/api/groups/${g.id}/draw`); confetti(); toast(t('draw_done')); setTimeout(() => { location.hash = `#/g/${g.id}/recipient`; }, 700); } catch (err) { fail(err); reload(); }
    });
    $('#exForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('POST', `/api/groups/${g.id}/exclusions`, formData(e.target)); reload(); } catch (err) { fail(err); }
    });
    $$('[data-unex]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('DELETE', `/api/groups/${g.id}/exclusions/${b.dataset.unex}`); reload(); } catch (err) { fail(err); }
    }));
    $$('[data-kick]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm(t('remove_confirm'))) return;
      try { await api('DELETE', `/api/groups/${g.id}/members/${b.dataset.kick}`); reload(); } catch (err) { fail(err); }
    }));
  }

  function wishlistView(w, own) {
    return `
      ${w.items.length ? w.items.map((it, i) => `
        <div class="wish">
          ${it.image ? `<img class="thumb" src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'n',textContent:'${String(i + 1).padStart(2, '0')}'}))">` : `<span class="n">${String(i + 1).padStart(2, '0')}</span>`}
          <div style="min-width:0">
            <div class="t">${esc(it.title)}${it.price ? ` <span class="pill gold price">${esc(it.price)}</span>` : ''}${it.priority ? ` <span class="pill want">★ ${t('very_want')}</span>` : ''}</div>
            ${it.comment ? `<div class="muted small">${esc(it.comment)}</div>` : ''}
            ${it.url ? `<a class="small" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(new URL(it.url).hostname.replace(/^www\./, ''))} ↗</a>` : ''}
          </div>
          ${own ? `<div class="x flex" style="gap:6px;flex-wrap:nowrap"><button class="btn ghost sm star-btn ${it.priority ? 'on' : ''}" data-prio="${it.id}" data-v="${it.priority ? 0 : 1}" title="${t('very_want')}">${it.priority ? '★' : '☆'}</button><button class="btn ghost sm" data-del="${it.id}">✕</button></div>` : ''}
        </div>`).join('') : `<p class="faint">${own ? t('wishlist_empty_own') : t('wishlist_empty')}</p>`}
      ${!own && (w.dontWant || w.sizes) ? `
        <dl class="kv mt">
          ${w.dontWant ? `<dt>${t('dont_want')}</dt><dd>${esc(w.dontWant)}</dd>` : ''}
          ${w.sizes ? `<dt>${t('sizes')}</dt><dd>${esc(w.sizes)}</dd>` : ''}
        </dl>` : ''}`;
  }

  function tabWishlist(g, body, reload) {
    const w = g.myWishlist;
    body.innerHTML = `
      <div class="grid two">
        <div class="slide ink rise">
          <div class="slide-head"><h3>${t('my_wishlist')}</h3><span class="faint small">${w.items.length}/30</span></div>
          ${wishlistView(w, true)}
          <form id="itemForm" class="mt">
            <label class="field"><span>${t('wish_link')}</span><input class="input" name="url" type="url" maxlength="1000" placeholder="https://kaspi.kz/…"><small class="faint">${t('link_hint')}</small></label>
            <div id="linkCard" class="linkcard hidden"></div>
            <input type="hidden" name="image"><input type="hidden" name="price">
            <label class="field"><span>${t('wish_title')}</span><input class="input" name="title" required maxlength="150" placeholder="${t('wish_title_ph')}"></label>
            <label class="field"><span>${t('wish_comment')}</span><input class="input" name="comment" maxlength="500" placeholder="${t('wish_comment_ph')}"></label>
            <button class="btn" type="submit">+ ${t('add')}</button>
          </form>
        </div>
        <div class="slide ink rise d1">
          
          <div class="slide-head"><h3>${t('preferences')}</h3></div>
          <form id="prefForm">
            <label class="field"><span>${t('dont_want')}</span><textarea class="input" name="dontWant" maxlength="1000" placeholder="${t('dont_want_ph')}">${esc(w.dontWant)}</textarea></label>
            <label class="field"><span>${t('sizes')}</span><input class="input" name="sizes" maxlength="300" value="${esc(w.sizes)}" placeholder="${t('sizes_ph')}"></label>
            <button class="btn ghost" type="submit">${t('save')}</button>
          </form>
          <p class="faint small mt">${t('wishlist_note')}</p>
        </div>
      </div>`;
    const form = $('#itemForm');
    let lastUrl = '';
    const fetchPreview = async () => {
      const u = form.url.value.trim();
      if (!/^https?:\/\//i.test(u) || u === lastUrl) return;
      lastUrl = u;
      const card = $('#linkCard');
      card.classList.remove('hidden');
      card.innerHTML = `<span class="star spin">${STAR}</span><span class="muted small">${t('link_loading')}</span>`;
      try {
        const p = await api('POST', '/api/link-preview', { url: u });
        if (!p || (!p.title && !p.image)) { card.classList.add('hidden'); return; }
        if (!form.title.value.trim() && p.title) form.title.value = p.title;
        form.image.value = p.image || ''; form.price.value = p.price || '';
        card.innerHTML = `${p.image ? `<img src="${esc(p.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : `<span class="star">${STAR}</span>`}
          <div style="min-width:0"><div class="t">${esc(p.title || p.site)}</div><div class="faint small">${esc(p.site)}${p.price ? ' · ' + esc(p.price) : ''}</div></div>
          <span class="pill ok">✓ ${t('link_found')}</span>`;
      } catch { card.classList.add('hidden'); }
    };
    form.url.addEventListener('change', fetchPreview);
    form.url.addEventListener('paste', () => setTimeout(fetchPreview, 30));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('POST', `/api/groups/${g.id}/wishlist/items`, formData(e.target)); toast(t('added')); reload(); } catch (err) { fail(err); }
    });
    $('#prefForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('PUT', `/api/groups/${g.id}/wishlist`, formData(e.target)); toast(t('saved')); } catch (err) { fail(err); }
    });
    $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('DELETE', `/api/groups/${g.id}/wishlist/items/${b.dataset.del}`); reload(); } catch (err) { fail(err); }
    }));
    $$('[data-prio]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('PATCH', `/api/groups/${g.id}/wishlist/items/${b.dataset.prio}`, { priority: b.dataset.v === '1' }); if (b.dataset.v === '1') burstAt(b); setTimeout(reload, 250); } catch (err) { fail(err); }
    }));
  }

  function chatBox(g, role, emptyText) {
    const html = `
      <div class="chat">
        <div class="msgs" id="msgs"><div class="empty">${emptyText}</div></div>
        <div class="chips">${(role === 'recipient' ? ['q1', 'q2', 'q3', 'q4'] : ['r1', 'r2', 'r3', 'r4']).map((k) => `<button type="button" class="chip">${t(k)}</button>`).join('')}</div>
        <form id="chatForm"><input class="input" name="body" maxlength="2000" autocomplete="off" placeholder="${t('message_ph')}" required><button class="btn send" type="submit" aria-label="Отправить"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg></button></form>
      </div>`;
    const mount = () => {
      const box = $('#msgs');
      let last = 0;
      const add = (list) => {
        if (!list.length) return;
        if (!last) box.innerHTML = '';
        const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
        for (const m of list) {
          last = Math.max(last, m.id);
          box.insertAdjacentHTML('beforeend', `<div class="msg ${m.mine ? 'me' : 'them'}">${esc(m.body)}<time>${fmtTime(m.at)}</time></div>`);
        }
        if (atBottom || list.some((m) => m.mine)) box.scrollTop = box.scrollHeight;
      };
      const poll = async () => { try { add(await api('GET', `/api/groups/${g.id}/chat/${role}?after=${last}`)); } catch {} };
      poll();
      S.timers.push(setInterval(() => !document.hidden && poll(), 4000));
      $$('.chip').forEach((c) => c.addEventListener('click', () => { const i = $('#chatForm').body; i.value = c.textContent; i.focus(); }));
      $('#chatForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = e.target.body; const text = input.value.trim(); if (!text) return;
        input.value = '';
        try { await api('POST', `/api/groups/${g.id}/chat/${role}`, { body: text }); SFX.play('pop'); await poll(); } catch (err) { input.value = text; fail(err); }
      });
    };
    return { html, mount };
  }

  function tabRecipient(g, body, reload) {
    const r = g.recipient;
    if (!r) { body.innerHTML = `<div class="slide ink">${t('no_recipient')}</div>`; return; }
    const chat = chatBox(g, 'recipient', t('chat_empty_giver', { name: esc(r.name) }));
    body.innerHTML = `
      <div class="grid two">
        <div class="tag rise">
          <span class="tag-hole"></span>
          <div>
            <div class="eyebrow">${t('you_gift_to')}</div>
            <div class="flex mt">
              ${ava(r, 'lg')}
              <h2 class="section">${esc(r.name)}</h2>
            </div>
            <div class="flex mt-s"><span class="pill gold">${money(g.budget, g.currency)}</span>${r.received ? `<span class="pill ok">✓ ${t('received')}</span>` : ''}</div>
            <div class="mt">${wishlistView(r.wishlist, false)}</div>
            <form id="priceForm" class="price-form mt" novalidate>
              <label class="field"><span>${t('gift_price')}</span>
                <div class="money-in"><input class="input" name="price" type="number" min="1" step="1" value="${esc(r.giftPrice ?? '')}" placeholder="${t('gift_price_ph')}"><b>${esc(g.currency)}</b><button class="btn sm" type="submit">${t('save')}</button></div>
              </label>
              <p class="faint small">${t('limit_hint', { sum: money(g.budget, g.currency) })}</p>
              <div id="priceMsg" aria-live="polite">${r.giftPrice ? `<span class="pill ok">✓ ${t('price_ok')}</span>` : ''}</div>
            </form>
            <label class="flex mt" style="cursor:pointer">
              <input type="checkbox" id="boughtBox" ${r.bought ? 'checked' : ''} ${r.giftPrice || r.bought ? '' : 'disabled'} style="width:20px;height:20px;accent-color:#c9a46a">
              <span>${t('mark_bought')}</span><span class="faint small" id="boughtHint">${r.giftPrice || r.bought ? '' : `· ${t('price_first')}`}</span>
            </label>
          </div>
        </div>
        <div class="slide ink rise d1">
          <div class="slide-head"><h3>${t('chat_with', { name: esc(r.name) })}</h3><span class="pill">${t('you_anonymous')}</span></div>
          ${chat.html}
        </div>
      </div>
      <div class="slide ink rise d2 mt" style="margin-top:20px">
        
        <div class="between">
          <div><div class="eyebrow">${t('ideas_eyebrow')}</div><h3 class="mt-s">${t('ideas_title', { name: esc(r.name) })}</h3></div>
          <button class="btn gold magnet" id="ideasBtn">${t('ideas_btn')}</button>
        </div>
        <div id="ideas" class="ideas"></div>
      </div>`;
    chat.mount();
    $('#ideasBtn').addEventListener('click', async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      const box = $('#ideas');
      box.innerHTML = `<div class="flex muted mt"><span class="star spin">${STAR}</span>${t('ideas_loading')}</div>`;
      try {
        const res = await api('POST', `/api/groups/${g.id}/ideas`);
        box.innerHTML = res.ideas.map((x, i) => `
          <div class="idea rise d${(i % 4) + 1}">
            <span class="num">${String(i + 1).padStart(2, '0')}</span>
            <div><div class="t">${esc(x.title)}</div><div class="muted small">${esc(x.why)}</div></div>
            ${x.fromWishlist ? `<span class="pill gold">${t('from_wishlist')}</span>` : ''}
          </div>`).join('') + `<p class="faint small mt">${res.source === 'ai' ? t('ideas_ai') : t('ideas_builtin')}</p>`;
        btn.textContent = '↻ ' + t('ideas_more');
      } catch (err) { box.innerHTML = ''; fail(err); } finally { btn.disabled = false; }
    });
    showEnvelope(g, r);
    const priceMsg = $('#priceMsg');
    const overHTML = (price) => `<div class="alert over-budget"><b>${t('over_budget_t')}</b><br>${t('over_budget', { over: money(price - g.budget, g.currency), budget: money(g.budget, g.currency), price: money(price, g.currency) })}</div>`;
    const priceInput = $('#priceForm [name=price]');
    priceInput.addEventListener('input', () => {
      const v = Math.round(Number(priceInput.value));
      const over = v > g.budget;
      if (over && !priceInput.classList.contains('bad')) SFX.play('error');
      priceInput.classList.toggle('bad', over);
      priceMsg.innerHTML = over ? overHTML(v) : '';
    });
    $('#priceForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = Math.round(Number(priceInput.value));
      if (!v || v <= 0) { priceInput.focus(); return; }
      if (v > g.budget) { priceMsg.innerHTML = overHTML(v); priceInput.classList.add('bad'); priceInput.focus(); SFX.play('error'); return; }
      try {
        await api('POST', `/api/groups/${g.id}/price`, { price: v });
        r.giftPrice = v;
        priceMsg.innerHTML = `<span class="pill ok">✓ ${t('price_ok')}</span>`;
        $('#boughtBox').disabled = false; $('#boughtHint').textContent = '';
        toast(t('price_saved'));
      } catch (err) {
        if (err.code === 'OVER_BUDGET') { priceMsg.innerHTML = overHTML(v); priceInput.classList.add('bad'); } else fail(err);
      }
    });
    $('#boughtBox').addEventListener('change', async (e) => {
      try { await api('POST', `/api/groups/${g.id}/bought`, { value: e.target.checked }); toast(e.target.checked ? t('bought_ok') : t('saved')); if (e.target.checked) burstAt(e.target); } catch (err) { e.target.checked = !e.target.checked; fail(err); }
    });
  }

  function showEnvelope(g, r) {
    const key = `env-${S.me.id}-${g.id}`;
    try { if (localStorage.getItem(key)) return; } catch { return; }
    const ov = document.createElement('div');
    ov.className = 'envelope-ov';
    ov.innerHTML = `
      <div class="env-wrap">
        <div class="env-head"><div class="eyebrow center">${esc(g.name)}</div>
        <h2 class="section center mt-s">${t('env_title')}</h2></div>
        <button class="envelope" aria-label="${t('env_tap')}">
          <div class="env-card">
            <div class="eyebrow">${t('you_gift_to')}</div>
            ${ava(r, 'lg')}
            <div class="env-name">${esc(r.name)}</div>
            <div class="faint small">${money(g.budget, g.currency)}</div>
          </div>
          <div class="env-back"></div>
          <div class="env-front"></div>
          <div class="env-flap"></div>
          <div class="env-seal">${STAR}</div>
        </button>
        <p class="center muted env-hint">${t('env_tap')}</p>
        <div class="center"><button class="btn hidden" id="envOk">${t('env_ok')}</button></div>
      </div>`;
    document.body.appendChild(ov);
    const env = $('.envelope', ov);
    env.addEventListener('click', () => {
      if (env.classList.contains('open')) return;
      env.classList.add('open');
      $('.env-wrap', ov).classList.add('opened');
      $('.env-hint', ov).classList.add('hidden');
      setTimeout(() => { confetti(innerWidth / 2, innerHeight / 2.2, 120); $('#envOk').classList.remove('hidden'); }, 900);
    });
    $('#envOk').addEventListener('click', () => {
      try { localStorage.setItem(key, '1'); } catch {}
      ov.classList.add('bye'); setTimeout(() => ov.remove(), 400);
    });
  }

  function tabSanta(g, body) {
    const s = g.fromSanta;
    if (!s) { body.innerHTML = `<div class="slide ink">${t('no_santa')}</div>`; return; }
    const chat = chatBox(g, 'santa', t('chat_empty_receiver'));
    body.innerHTML = `
      <div class="grid two">
        <div class="slide forest rise">
          
          <div class="frame">
            <div class="eyebrow">${t('your_santa')}</div>
            <div class="flex mt">
              <span class="avatar lg mystery">?</span>
              <h2 class="section">${t('secret_santa')}</h2>
            </div>
            <p class="muted mt">${t('santa_anon_d')}</p>
            <div class="flex mt-s">${s.bought ? `<span class="pill gold">${t('santa_bought')}</span>` : `<span class="pill">${t('santa_choosing')}</span>`}</div>
            <form id="recvForm" class="mt">
              <label class="flex" style="cursor:pointer;margin-bottom:14px">
                <input type="checkbox" name="received" ${s.received ? 'checked' : ''} style="width:20px;height:20px;accent-color:#c9a46a">
                <span>${t('mark_received')}</span>
              </label>
              <label class="field"><span>${t('thanks')}</span><textarea class="input" name="thanks" maxlength="500" placeholder="${t('thanks_ph')}">${esc(s.thanks)}</textarea></label>
              <div class="field"><span>${t('gift_photo')}</span>
                <div class="photo-drop" id="photoDrop">
                  ${s.thanksPhoto ? `<img src="${esc(s.thanksPhoto)}" alt="">` : `<div class="faint small">${t('photo_add')}</div>`}
                  <input type="file" accept="image/*" id="photoInput">
                </div>
                ${s.thanksPhoto ? `<button type="button" class="btn ghost sm" id="photoDel" style="justify-self:start">✕ ${t('photo_remove')}</button>` : ''}
              </div>
              <button class="btn ghost" type="submit">${t('save')}</button>
            </form>
          </div>
        </div>
        <div class="slide ink rise d1">
          <div class="slide-head"><h3>${t('chat_santa')}</h3><span class="pill">${t('santa_hidden')}</span></div>
          ${chat.html}
        </div>
      </div>`;
    chat.mount();
    let photo;
    $('#photoInput').addEventListener('change', async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        photo = await shrinkImage(file);
        $('#photoDrop').querySelector('img, div')?.remove();
        $('#photoDrop').insertAdjacentHTML('afterbegin', `<img src="${photo}" alt="">`);
      } catch (err) { fail(err); }
    });
    $('#photoDel')?.addEventListener('click', (e) => { photo = ''; e.target.remove(); $('#photoDrop img')?.remove(); $('#photoDrop').insertAdjacentHTML('afterbegin', `<div class="faint small">${t('photo_add')}</div>`); });
    $('#recvForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const wasReceived = s.received;
      try {
        await api('POST', `/api/groups/${g.id}/received`, { value: f.received.checked, thanks: f.thanks.value, ...(photo !== undefined ? { photo } : {}) });
        toast(t('saved'));
        if (f.received.checked && !wasReceived) { s.received = true; burstAt(f.querySelector('button[type=submit]')); }
      } catch (err) { fail(err); }
    });
  }

  async function tabReveal(g, body, reload) {
    const st = g.reveal;
    if (st.revealed) {
      const pairs = await api('GET', `/api/groups/${g.id}/reveal`);
      body.innerHTML = `
        <div class="center mb rise"><div class="eyebrow">${t('reveal_eyebrow')}</div><h2 class="section mt-s">${t('who_gifted_whom')}</h2><p class="muted">${t('tap_to_flip')}</p></div>
        <div class="reveal-grid">
          ${pairs.map((p, i) => `
            <div class="flip" data-i="${i}">
              <div class="front"><div>${star()}<div class="eyebrow mt">${t('santa_n', { n: i + 1 })}</div></div></div>
              <div class="back"><div>
                <div class="pair">
                  ${ava(p.giver, '')}
                  <span class="arrow">→</span>
                  ${ava(p.receiver, '')}
                </div>
                <div class="mt-s"><b>${esc(p.giver.name)}</b> <span class="muted">${t('gifted')}</span> <b>${esc(p.receiver.name)}</b></div>
                ${p.thanksPhoto ? `<img class="gift-photo" src="${esc(p.thanksPhoto)}" alt="">` : ''}
                ${p.thanks ? `<div class="thanks">«${esc(p.thanks)}»</div>` : ''}
              </div></div>
            </div>`).join('')}
        </div>
        <div class="center mt"><button class="btn ghost" id="flipAll">${t('reveal_all')}</button></div>`;
      $$('.flip').forEach((f) => f.addEventListener('click', () => f.classList.toggle('on')));
      $$('.flip').forEach((f, i) => { f.style.setProperty('--d', `${i * 90}ms`); f.classList.add('deal'); });
      $('#flipAll').addEventListener('click', () => { confetti(); $$('.flip').forEach((f, i) => setTimeout(() => f.classList.add('on'), i * 280)); });
      return;
    }
    body.innerHTML = `
      <div class="slide wine center rise" style="max-width:720px;margin:0 auto">
        
        <div class="frame" style="margin-top:18px">
          <div style="width:60px;height:60px;margin:6px auto 16px">${star()}</div>
          <h2 class="section">${t('reveal_title')}</h2>
          <p class="muted">${t('reveal_d')}</p>
          <div class="bignum mt"><span data-count="${st.votes}">0</span><span class="faint" style="font-size:.5em"> / ${st.needed}</span></div>
          <div class="eyebrow mt-s">${t('votes_needed')}</div>
          ${!st.dateReached ? `<div class="alert info mt">${t('reveal_date', { date: fmtDate(g.exchange_at, true) })}</div>` : ''}
          <button class="btn ${g.myRevealVote ? 'ghost' : 'gold'} mt magnet" id="voteBtn">${g.myRevealVote ? t('unvote') : t('vote_reveal')}</button>
        </div>
      </div>`;
    $('#voteBtn').addEventListener('click', async () => {
      try {
        const r = await api('POST', `/api/groups/${g.id}/reveal-vote`, { value: !g.myRevealVote });
        if (r.revealed) { toast(t('revealed_now')); confetti(); }
        reload();
      } catch (err) { fail(err); }
    });
  }

  async function tabPool(g, body, reload) {
    const pools = await api('GET', `/api/groups/${g.id}/pools`);
    const others = g.members.filter((m) => m.id !== S.me.id);
    const cur = (n) => money(n, g.currency);
    body.innerHTML = `
      <div class="grid two">
        <div class="stack">
          ${pools.length ? pools.map((p) => {
            const mine = p.contributions.find((c) => c.mine);
            const pct = Math.min(100, Math.round((p.pledged / p.target) * 100));
            const paidPct = Math.min(100, Math.round((p.paid / p.target) * 100));
            return `
            <div class="slide ink pool ${p.status === 'bought' ? 'done' : ''}" data-pool="${p.id}">
              <div class="between">
                <div>
                  <div class="eyebrow">${p.forName ? t('pool_for_x', { name: esc(p.forName) }) : t('pool_common')}</div>
                  <h3 class="mt-s">${esc(p.title)}</h3>
                </div>
                ${p.status === 'bought' ? `<span class="pill ok">${t('pool_bought')}</span>` : `<span class="pill gold">${pct}%</span>`}
              </div>
              <div class="pool-bar mt"><i class="paid" style="width:0" data-w="${paidPct}%"></i><i class="pledged" style="width:0" data-w="${pct}%"></i></div>
              <div class="between small mt-s"><span><b>${cur(p.pledged)}</b> <span class="muted">${t('pool_of')} ${cur(p.target)}</span></span><span class="muted">${t('pool_paid_sum', { sum: cur(p.paid) })}</span></div>
              ${p.url ? `<a class="small" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(new URL(p.url).hostname.replace(/^www\./, ''))} ↗</a>` : ''}
              <div class="people mt">
                ${p.contributions.map((c) => `
                  <div class="person">${ava(c, 'sm')}<span class="name">${esc(c.name)}${c.mine ? ` <span class="faint">(${t('you')})</span>` : ''}</span>
                    <span class="small">${cur(c.amount)}</span>${c.paid ? `<span class="pill ok">${t('pool_paid_yes')}</span>` : `<span class="pill">${t('pool_promised')}</span>`}</div>`).join('') || `<p class="faint small">${t('pool_nobody')}</p>`}
              </div>
              ${p.status === 'open' ? `
                <form class="pool-form flex mt" data-act="contribute">
                  <input class="input" name="amount" type="number" min="0" step="100" placeholder="${t('pool_amount')}" value="${mine ? mine.amount : ''}" style="flex:1;min-width:140px">
                  <button class="btn sm" type="submit">${mine ? t('pool_update') : t('pool_join')}</button>
                  ${mine ? `<button class="btn ghost sm" type="button" data-act="paid" data-v="${!mine.paid}">${mine.paid ? t('pool_unpaid') : t('pool_mark_paid')}</button>` : ''}
                </form>` : ''}
              <div class="flex mt small muted">
                <span>${t('pool_by', { name: esc(p.creatorName) })}</span>
                ${p.isCreator ? `<span class="spacer"></span>
                  <button class="btn ghost sm" type="button" data-act="status" data-v="${p.status === 'open' ? 'bought' : 'open'}">${p.status === 'open' ? t('pool_mark_bought') : t('pool_reopen')}</button>
                  <button class="btn danger sm" type="button" data-act="delete">${t('remove')}</button>` : ''}
              </div>
            </div>`;
          }).join('') : `<div class="slide ink"><h3>${t('pool_empty_t')}</h3><p class="muted">${t('pool_empty_d')}</p></div>`}
        </div>
        <div class="slide ink">
          <h3>${t('pool_new')}</h3>
          <p class="muted small">${t('pool_d')}</p>
          <form id="poolForm" class="mt">
            <label class="field"><span>${t('pool_gift')}</span><input class="input" name="title" required maxlength="120" placeholder="${t('pool_gift_ph')}"></label>
            <label class="field"><span>${t('pool_target')}, ${esc(g.currency)}</span><input class="input" name="target" type="number" min="1" step="100" required placeholder="60000"></label>
            <label class="field"><span>${t('pool_for')}</span>
              <select class="input" name="forUserId">
                <option value="">${t('pool_for_other')}</option>
                ${others.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}
              </select>
            </label>
            <label class="field" id="forLabelField"><span>${t('pool_for_label')}</span><input class="input" name="forLabel" maxlength="60" placeholder="${t('pool_for_label_ph')}"></label>
            <label class="field"><span>${t('wish_link')}</span><input class="input" name="url" type="url" maxlength="1000" placeholder="https://kaspi.kz/…"></label>
            <button class="btn" type="submit">${t('pool_create')}</button>
          </form>
          <p class="faint small mt">${t('pool_note')}</p>
        </div>
      </div>`;
    const form = $('#poolForm');
    form.forUserId.addEventListener('change', () => $('#forLabelField').classList.toggle('hidden', !!form.forUserId.value));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(form);
      try { await api('POST', `/api/groups/${g.id}/pools`, { ...f, target: Number(f.target), forUserId: f.forUserId ? Number(f.forUserId) : null }); toast(t('pool_created')); reload(); } catch (err) { fail(err); }
    });
    $$('.pool').forEach((card) => {
      const pid = card.dataset.pool;
      card.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await api('POST', `/api/groups/${g.id}/pools/${pid}/contribute`, { amount: Number(e.target.amount.value || 0) }); toast(t('saved')); reload(); } catch (err) { fail(err); }
      });
      card.addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-act]'); if (!b || b.type === 'submit') return;
        try {
          if (b.dataset.act === 'paid') { await api('POST', `/api/groups/${g.id}/pools/${pid}/paid`, { value: b.dataset.v === 'true' }); if (b.dataset.v === 'true') burstAt(b); }
          if (b.dataset.act === 'status') { await api('POST', `/api/groups/${g.id}/pools/${pid}/status`, { status: b.dataset.v }); if (b.dataset.v === 'bought') confetti(); }
          if (b.dataset.act === 'delete') { if (!confirm(t('pool_delete_confirm'))) return; await api('DELETE', `/api/groups/${g.id}/pools/${pid}`); }
          setTimeout(reload, b.dataset.v === 'bought' ? 600 : 0);
        } catch (err) { fail(err); }
      });
    });
  }

  function tabSettings(g, body, reload) {
    body.innerHTML = `
      <div class="slide ink rise" style="max-width:720px">
        <div class="slide-head"><h3>${t('edit_group')}</h3></div>
        <form id="gform">${groupForm(g)}<button class="btn mt" type="submit">${t('save')}</button></form>
      </div>`;
    $('#gform').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('PATCH', `/api/groups/${g.id}`, readGroupForm(e.target)); toast(t('saved')); reload(); } catch (err) { fail(err); }
    });
  }

  // ---------- профиль ----------
  function viewProfile() {
    const me = S.me;
    app.innerHTML = `
      <section class="prof">
        <div class="tile prof-hero">
          <div class="prof-av" id="avPreview" style="--c:${esc(me.color)}">${avatarHTML(me, 'xl')}</div>
          <div class="prof-id">
            <span class="chip">${t('profile')}</span>
            <h1 class="display">${esc(me.name)}</h1>
            <p class="prof-mail">${String(me.email).endsWith('@demo.invalid') ? t('demo_banner') : esc(me.email)}</p>
            <div class="prof-chips">
              <span class="chip" id="profGroups">…</span>
              <span class="chip">${me.telegram.linked ? '✓ ' + t('tg_linked') : 'Telegram —'}</span>
              <span class="chip">${S.lang.toUpperCase()}</span>
            </div>
          </div>
        </div>
        <div class="prof-grid">
          <div class="slide ink">
            <div class="slide-head"><h3>${t('profile')}</h3></div>
            <form id="profForm">
              <label class="field"><span>${t('name')}</span><input class="input" name="name" id="profName" maxlength="50" required value="${esc(me.name)}"></label>
              <div class="field"><span>${t('color')}</span><div class="choices">${me.colors.map((c) => `<button type="button" class="swatch ${c === me.color ? 'on' : ''}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div></div>
              <button class="btn" type="submit">${t('save')}</button>
            </form>
          </div>
          <div class="stack">
            <div class="slide ink">
              <div class="slide-head"><h3>${t('notifications')}</h3></div>
              <p class="muted small">${t('notif_d')}</p>
              ${me.telegram.available
                ? (me.telegram.linked ? `<span class="pill ok">✓ ${t('tg_linked')}</span>` : `<button class="btn" id="tgBtn">${TG_ICON}${t('tg_link')}</button>`)
                : `<p class="faint small">${t('tg_unavailable')}</p>`}
            </div>
            <div class="slide ink">
              <div class="slide-head"><h3>${t('account')}</h3></div>
              <button class="btn ghost" id="logoutBtn">${t('logout')}</button>
              <details class="mt">
                <summary class="small" style="cursor:pointer;color:var(--danger)">${t('delete_account')}</summary>
                <p class="muted small mt-s">${t('delete_d')}</p>
                <form id="delForm" class="flex">
                  <input class="input" type="password" name="password" required placeholder="${t('password')}" style="flex:1;min-width:180px" autocomplete="current-password">
                  <button class="btn danger" type="submit">${t('delete_forever')}</button>
                </form>
              </details>
            </div>
          </div>
        </div>
      </section>`;
    api('GET', '/api/groups').then((g) => { const el = $('#profGroups'); if (el) el.textContent = `${t('my_groups')}: ${g.length}`; }).catch(() => {});
    $('#profName').addEventListener('input', (e) => { const h = $('.prof-id h1'); if (h) h.textContent = e.target.value || me.name; });
    const sel = { avatar: me.avatar, color: me.color };
    $$('[data-av]').forEach((b) => b.addEventListener('click', () => {
      sel.avatar = b.dataset.av; $$('[data-av]').forEach((x) => x.classList.toggle('on', x === b)); $('#avPreview').textContent = sel.avatar;
    }));
    $$('[data-color]').forEach((b) => b.addEventListener('click', () => {
      sel.color = b.dataset.color; $$('[data-color]').forEach((x) => x.classList.toggle('on', x === b)); $('#avPreview .avatar')?.style.setProperty('--c', sel.color);
    }));
    $('#profForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('PATCH', '/api/me', { name: e.target.name.value, ...sel }); await refreshMe(); toast(t('saved')); viewProfile(); } catch (err) { fail(err); }
    });
    $('#tgBtn')?.addEventListener('click', connectTelegram);
    $('#logoutBtn').addEventListener('click', async () => {
      await api('POST', '/api/auth/logout').catch(() => {});
      S.me = null; renderChrome(); location.hash = '#/'; render();
    });
    $('#delForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!confirm(t('delete_confirm'))) return;
      try { await api('DELETE', '/api/me', { password: e.target.password.value }); S.me = null; renderChrome(); toast(t('deleted')); location.hash = '#/'; render(); } catch (err) { fail(err); }
    });
  }

  // ---------- анимации ----------
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SR = ['.slide', '.person', '.wish', '.idea', '.howto li', '.gcard', '.tag', '.kv', '.invite', '.people > p', '.note'].map((x) => `${x}:not(.rise)`).join(', ');
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px 12% 0px', threshold: 0 }) : null;

  // слова заголовка поднимаются из-под «маски»
  function splitWords(el) {
    if (el.dataset.split || el.children.length) return;
    el.dataset.split = '1';
    const words = el.textContent.split(/(\s+)/);
    let i = 0;
    el.innerHTML = words.map((w) => (/^\s+$/.test(w) ? w : `<span class="w"><span style="--i:${i++}">${esc(w)}</span></span>`)).join('');
  }
  // буквы большого заголовка
  function splitChars(el, start = 0) {
    let i = start;
    el.innerHTML = el.innerHTML.split(/(<br>)/).map((part) => part === '<br>' ? part
      : [...part].map((ch) => (ch === ' ' ? ' ' : `<span class="ch" style="--i:${i++}">${ch}</span>`)).join('')).join('');
    return i;
  }

  function animateIn(root) {
    if (reduced || !root.querySelectorAll) return;
    $$('h2.section, h1.display:not(.hero-display), .gcard h3, .env-name', root).forEach(splitWords);
    const groups = new Map();
    const nodes = root.matches?.(SR) ? [root] : [];
    nodes.push(...$$(SR, root));
    for (const el of nodes) {
      if (el.classList.contains('sr')) continue;
      el.classList.add('sr');
      const parent = el.parentElement;
      const n = groups.get(parent) || 0;
      groups.set(parent, n + 1);
      el.style.setProperty('--d', `${Math.min(n, 10) * 55}ms`);
      if (io) io.observe(el); else el.classList.add('in');
    }
    // полосы прогресса и счётчики
    $$('i[data-w]', root).forEach((b) => requestAnimationFrame(() => requestAnimationFrame(() => { b.style.width = b.dataset.w; })));
    $$('[data-count]', root).forEach((el) => {
      const to = Number(el.dataset.count), t0 = performance.now(), dur = 900;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
        el.textContent = Math.round(to * e);
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    // скользящая линия под вкладками
    const tabs = $('.tabs', root);
    if (tabs && !$('.ink', tabs)) {
      const ink = document.createElement('i');
      ink.className = 'ink';
      tabs.appendChild(ink);
      const on = $('.tab.on', tabs);
      const place = (el, instant) => {
        if (!el) return;
        ink.style.transition = instant ? 'none' : '';
        ink.style.width = `${el.offsetWidth}px`;
        ink.style.transform = `translateX(${el.offsetLeft - tabs.scrollLeft}px)`;
      };
      if (S.lastInk) { ink.style.transition = 'none'; ink.style.width = `${S.lastInk.w}px`; ink.style.transform = `translateX(${S.lastInk.x}px)`; }
      requestAnimationFrame(() => requestAnimationFrame(() => place(on)));
      if (on) S.lastInk = { w: on.offsetWidth, x: on.offsetLeft };
      tabs.addEventListener('pointerdown', (e) => { const b = e.target.closest('.tab'); if (b) { place(b); S.lastInk = { w: b.offsetWidth, x: b.offsetLeft }; } });
      tabs.addEventListener('scroll', () => place($('.tab.on', tabs), true));
    }
  }

  // каждая смена экрана — мягкое появление
  // инициалы на аватаре: тёмные на светлом цвете, белые на тёмном — чтобы всегда читались
  function fixAvatarText(root = document) {
    $$('.avatar', root).forEach((a) => {
      const m = getComputedStyle(a).backgroundColor.match(/[\d.]+/g);
      if (!m || (m[3] !== undefined && Number(m[3]) < 0.5) || a.classList.contains('mystery')) return;
      const [r, g, b] = m.slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      a.style.color = (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.057) ? '#ffffff' : '#141414';
    });
  }
  new MutationObserver((muts) => {
    fixAvatarText(document);
    for (const m of muts) {
      for (const n of m.addedNodes) if (n.nodeType === 1) animateIn(n);
    }
    if (muts.some((m) => m.target === app && m.addedNodes.length)) {
      app.classList.remove('view-in'); void app.offsetWidth; app.classList.add('view-in');
      if (!$('.tabs', app)) S.lastInk = null;
    }
  }).observe(app, { childList: true, subtree: true });

  // колокольчик качается, когда появились новые уведомления
  let lastUnread = 0;
  const ringBell = () => {
    if (!S.me) return;
    if (S.me.unread > lastUnread) { const b = $('#bell'); b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
    lastUnread = S.me.unread;
  };

  // ---------- эффекты, которые цепляют ----------
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  S.mouse = null;

  // заставка: звезда рисуется линией, занавес расходится
  function intro() {
    if (reduced) return;
    try { if (sessionStorage.getItem('intro')) return; sessionStorage.setItem('intro', '1'); } catch {}
    document.documentElement.classList.add('intro-on');
    const ov = document.createElement('div');
    ov.className = 'intro';
    ov.innerHTML = `<div class="curtain top"></div><div class="curtain bottom"></div>
      <svg class="intro-star" viewBox="0 0 100 100"><g stroke="#e3c48e" stroke-width="3" fill="none" stroke-linecap="round">
        <path d="M50 6v88"/><path d="M6 50h88"/><path d="M19 19l62 62"/><path d="M81 19L19 81"/></g></svg>
      <div class="intro-word">${esc(t('brand'))}</div>`;
    document.body.appendChild(ov);
    setTimeout(() => ov.classList.add('open'), 900);
    setTimeout(() => ov.remove(), 2000);
  }

  if (fine && !reduced) {
    // слои глубины от курсора
    let raf = 0;
    addEventListener('pointermove', (e) => {
      S.mouse = { x: e.clientX, y: e.clientY };
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const nx = e.clientX / innerWidth - 0.5, ny = e.clientY / innerHeight - 0.5;
        document.documentElement.style.setProperty('--mx', nx.toFixed(3));
        document.documentElement.style.setProperty('--my', ny.toFixed(3));
      });
    }, { passive: true });
    addEventListener('pointerleave', () => { S.mouse = null; });

    // объёмный наклон карточек
    const TILT = '.gcard, .tag, .tilt';
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest(TILT);
      if (!el || el.closest('.envelope-ov')) return;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      el.style.setProperty('--rx', `${((0.5 - py) * 7).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${((px - 0.5) * 9).toFixed(2)}deg`);
      el.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      el.classList.add('tilting');
    }, { passive: true });
    document.addEventListener('pointerout', (e) => {
      const el = e.target.closest?.(TILT);
      if (el && !el.contains(e.relatedTarget)) { el.classList.remove('tilting'); el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); }
    });

    // магнитные кнопки
    document.addEventListener('pointermove', (e) => {
      const b = e.target.closest('.btn.magnet');
      if (!b) return;
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${((e.clientX - r.left - r.width / 2) * 0.25).toFixed(1)}px, ${((e.clientY - r.top - r.height / 2) * 0.35).toFixed(1)}px)`;
    }, { passive: true });
    document.addEventListener('pointerout', (e) => {
      const b = e.target.closest?.('.btn.magnet');
      if (b && !b.contains(e.relatedTarget)) b.style.transform = '';
    });
  }

  // параллакс при прокрутке
  if (!reduced) {
    let sraf = 0;
    addEventListener('scroll', () => {
      if (sraf) return;
      sraf = requestAnimationFrame(() => { sraf = 0; document.documentElement.style.setProperty('--sy', String(Math.round(scrollY))); });
    }, { passive: true });
  }


  // ---------- старт ----------
  decorate();
  fillStars();
  if (!location.hash || location.hash === '#/' ) intro();
  { const boot = setTimeout(() => showLoader(t('loading')), 300); refreshMe().then(render).finally(() => clearTimeout(boot)); }
})();
