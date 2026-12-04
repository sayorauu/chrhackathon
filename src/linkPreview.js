'use strict';
// Превью товара по ссылке: название, фото и цена из Open Graph / schema.org.
// Маркетплейсы иногда блокируют запросы — тогда возвращаем то, что удалось достать из адреса.

const dns = require('node:dns').promises;
const net = require('node:net');

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) return ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80') || ip.startsWith('::ffff:127.');
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

function decode(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).trim();
}

function meta(html, keys) {
  for (const k of keys) {
    const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k}["'][^>]*>`, 'i');
    const tag = html.match(re)?.[0];
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    if (content) return decode(content);
  }
  return '';
}

function titleFromUrl(u) {
  const slug = decodeURIComponent(u.pathname).split('/').filter(Boolean)
    .find((p) => /[a-zа-яё]{3,}/i.test(p) && p.length > 6 && !/^(shop|product|catalog|item|p|dp)$/i.test(p));
  if (!slug) return '';
  const t = slug.replace(/\.(html?|php)$/i, '').replace(/[-_]+/g, ' ').replace(/\b\d{5,}\b/g, '').trim();
  return t ? t[0].toUpperCase() + t.slice(1, 120) : '';
}

async function linkPreview(rawUrl, { fetchImpl = globalThis.fetch } = {}) {
  let u;
  try { u = new URL(rawUrl); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const base = { url: u.href, site: u.hostname.replace(/^www\./, ''), title: titleFromUrl(u), image: '', price: '' };
  try {
    // защита от SSRF: не ходим во внутреннюю сеть
    const { address } = await dns.lookup(u.hostname);
    if (isPrivateIp(address)) return base;
    const r = await fetchImpl(u.href, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; SecretSantaBot/1.0)', accept: 'text/html', 'accept-language': 'ru,en;q=0.8' },
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('html')) return base;
    const html = (await r.text()).slice(0, 600_000);
    const title = meta(html, ['og:title', 'twitter:title']) || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '');
    let image = meta(html, ['og:image', 'og:image:url', 'twitter:image']);
    if (image) { try { image = new URL(image, u).href; } catch { image = ''; } }
    if (image && !/^https:\/\//.test(image)) image = '';
    let price = meta(html, ['product:price:amount', 'og:price:amount', 'price']);
    const cur = meta(html, ['product:price:currency', 'og:price:currency', 'priceCurrency']);
    if (!price) price = html.match(/"price"\s*:\s*"?(\d[\d\s.,]*)"?/)?.[1]?.trim() || '';
    if (price) price = `${price} ${cur === 'KZT' ? '₸' : cur === 'RUB' ? '₽' : cur === 'USD' ? '$' : cur}`.trim();
    return { ...base, title: (title || base.title).slice(0, 150), image: image.slice(0, 1000), price: price.slice(0, 30) };
  } catch {
    return base;
  }
}

module.exports = { linkPreview, titleFromUrl };
