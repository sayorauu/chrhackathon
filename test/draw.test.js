'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { draw, DrawError } = require('../src/draw');

function check(ids, exclusions, result) {
  assert.equal(result.size, ids.length, 'каждый дарит');
  const receivers = new Set(result.values());
  assert.equal(receivers.size, ids.length, 'каждый получает ровно от одного');
  const banned = new Set(exclusions.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
  for (const [g, r] of result) {
    assert.notEqual(g, r, 'никто не дарит себе');
    assert.ok(ids.includes(r));
    assert.ok(!banned.has(`${g}|${r}`), `исключение нарушено: ${g}→${r}`);
  }
}

const range = (n) => Array.from({ length: n }, (_, i) => `u${i}`);

test('2 участника дарят друг другу', () => {
  const r = draw(['a', 'b']);
  assert.equal(r.get('a'), 'b');
  assert.equal(r.get('b'), 'a');
});

test('1 участник — понятная ошибка', () => {
  assert.throws(() => draw(['a']), (e) => e instanceof DrawError && e.code === 'TOO_FEW');
});

test('0 участников — ошибка', () => {
  assert.throws(() => draw([]), { code: 'TOO_FEW' });
});

test('дубликаты отклоняются', () => {
  assert.throws(() => draw(['a', 'a', 'b']), { code: 'DUPLICATE' });
});

test('3–6 участников без исключений, много прогонов', () => {
  for (let n = 3; n <= 6; n++) {
    for (let k = 0; k < 200; k++) check(range(n), [], draw(range(n)));
  }
});

test('пары-исключения соблюдаются', () => {
  const ids = range(6);
  const ex = [['u0', 'u1'], ['u2', 'u3'], ['u4', 'u5']];
  for (let k = 0; k < 300; k++) check(ids, ex, draw(ids, ex));
});

test('семья из 3 человек не дарит друг другу', () => {
  const ids = range(6);
  const ex = [['u0', 'u1'], ['u0', 'u2'], ['u1', 'u2']];
  for (let k = 0; k < 300; k++) check(ids, ex, draw(ids, ex));
});

test('2 участника с исключением — невозможно', () => {
  assert.throws(() => draw(['a', 'b'], [['a', 'b']]), { code: 'NO_OPTIONS' });
});

test('участник исключён со всеми — NO_OPTIONS и его имя в деталях', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const ex = [['a', 'b'], ['a', 'c'], ['a', 'd']];
  assert.throws(() => draw(ids, ex), (e) => e.code === 'NO_OPTIONS' && e.details.givers.includes('a'));
});

test('нарушение условия Холла: семья из 3 из 4 участников', () => {
  // a,b,c исключены друг с другом → всем троим можно дарить только d
  const ids = ['a', 'b', 'c', 'd'];
  const ex = [['a', 'b'], ['a', 'c'], ['b', 'c']];
  assert.throws(
    () => draw(ids, ex),
    (e) => e.code === 'IMPOSSIBLE' && e.details.givers.length > e.details.receivers.length
  );
});

test('семья из 3 в группе из 5 — невозможно: троим доступны только 2 получателя', () => {
  const ids = range(5);
  const ex = [['u0', 'u1'], ['u0', 'u2'], ['u1', 'u2']];
  assert.throws(() => draw(ids, ex), (e) =>
    e.code === 'IMPOSSIBLE' && e.details.givers.length === 3 && e.details.receivers.length === 2);
});

test('две семьи по 3 в группе из 6 — возможно', () => {
  const ids = range(6);
  const ex = [['u0', 'u1'], ['u0', 'u2'], ['u1', 'u2'], ['u3', 'u4'], ['u3', 'u5'], ['u4', 'u5']];
  for (let k = 0; k < 300; k++) check(ids, ex, draw(ids, ex));
});

test('100 участников с плотными исключениями', () => {
  const ids = range(100);
  const ex = [];
  for (let i = 0; i < 100; i += 4) {
    for (let a = i; a < i + 4; a++) for (let b = a + 1; b < i + 4; b++) ex.push([`u${a}`, `u${b}`]);
  }
  for (let k = 0; k < 20; k++) check(ids, ex, draw(ids, ex));
});

test('результат случайный (не всегда одинаковый)', () => {
  const ids = range(5);
  const seen = new Set();
  for (let k = 0; k < 100; k++) seen.add(JSON.stringify([...draw(ids)].sort()));
  assert.ok(seen.size > 5, `слишком мало вариантов: ${seen.size}`);
});

test('исключения с неизвестными участниками игнорируются', () => {
  check(['a', 'b', 'c'], [], draw(['a', 'b', 'c'], [['a', 'zzz']]));
});
