'use strict';
// Жеребьёвка «Тайного Санты» как поиск совершенного паросочетания
// в двудольном графе «даритель → получатель» (алгоритм Куна).
// Каждый дарит ровно одному, получает ровно от одного, никто не дарит себе,
// исключённые пары (симметрично) друг другу не дарят.

class DrawError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * @param {Array<string|number>} participants  id участников
 * @param {Array<[any, any]>} exclusions        пары, которые не дарят друг другу
 * @param {() => number} rng                   генератор случайных чисел [0,1)
 * @returns {Map<any, any>}                    даритель → получатель
 */
function draw(participants, exclusions = [], rng = Math.random) {
  const ids = [...new Set(participants)];
  if (ids.length !== participants.length) {
    throw new DrawError('DUPLICATE', 'Участник указан дважды');
  }
  if (ids.length < 2) {
    throw new DrawError('TOO_FEW', 'Для жеребьёвки нужно минимум 2 участника');
  }
  const index = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const banned = Array.from({ length: n }, (_, i) => new Set([i]));
  for (const [a, b] of exclusions) {
    if (!index.has(a) || !index.has(b)) continue; // исключение с ушедшим участником
    banned[index.get(a)].add(index.get(b));
    banned[index.get(b)].add(index.get(a));
  }

  const adj = Array.from({ length: n }, (_, i) =>
    shuffle([...Array(n).keys()].filter((j) => !banned[i].has(j)), rng)
  );

  const noOptions = ids.filter((_, i) => adj[i].length === 0);
  if (noOptions.length) {
    throw new DrawError(
      'NO_OPTIONS',
      'Некоторым участникам некому дарить: они исключены со всеми остальными',
      { givers: noOptions }
    );
  }

  const matchR = new Array(n).fill(-1); // получатель → даритель
  function tryKuhn(v, used) {
    for (const u of adj[v]) {
      if (used[u]) continue;
      used[u] = true;
      if (matchR[u] === -1 || tryKuhn(matchR[u], used)) {
        matchR[u] = v;
        return true;
      }
    }
    return false;
  }

  for (const v of shuffle([...Array(n).keys()], rng)) {
    const used = new Array(n).fill(false);
    if (!tryKuhn(v, used)) {
      // Множество дарителей S, достижимых по чередующимся путям из v,
      // нарушает условие Холла: |N(S)| < |S|. Это и объясняем пользователю.
      const S = new Set([v]);
      const NS = new Set();
      const stack = [v];
      while (stack.length) {
        const x = stack.pop();
        for (const u of adj[x]) {
          if (NS.has(u)) continue;
          NS.add(u);
          const w = matchR[u];
          if (w !== -1 && !S.has(w)) { S.add(w); stack.push(w); }
        }
      }
      throw new DrawError(
        'IMPOSSIBLE',
        `Жеребьёвка невозможна: ${S.size} участникам можно дарить только ${NS.size} людям из-за исключений`,
        { givers: [...S].map((i) => ids[i]), receivers: [...NS].map((i) => ids[i]) }
      );
    }
  }

  const result = new Map();
  matchR.forEach((giver, receiver) => result.set(ids[giver], ids[receiver]));
  return result;
}

module.exports = { draw, DrawError };
