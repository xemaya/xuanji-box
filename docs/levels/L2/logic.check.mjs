// 第二关纯逻辑自检（G2）。仓库没有测试框架，直接跑：node docs/levels/L2/logic.check.mjs
import assert from 'node:assert/strict';
const L = await import('../../../src/game/level2/logic.ts');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };

t('螺柱：开局不平、拧到头返回 null', () => {
  assert.equal(L.isLevel(L.SCREW_START), false);
  assert.equal(L.twistScrew([6,0,0,0], 0, 1), null);
  assert.deepEqual(L.twistScrew(L.SCREW_START, 0, -1), [4,2,2,4]);
});
t('洛书：开局亮四条过中宫的线；八个解都认', () => {
  assert.equal(L.litLines(L.LUOSHU_START).length, 4);
  let sols = 0;
  const perm = (a, k = 0) => { if (k === 9) { if (L.luoshuSolved(a)) sols++; return; } for (let i = k; i < 9; i++) { [a[k], a[i]] = [a[i], a[k]]; perm(a, k + 1); [a[k], a[i]] = [a[i], a[k]]; } };
  perm(L.LUOSHU_START.slice());
  assert.equal(sols, 8);
  assert.ok(L.luoshuSolved([4,9,2,3,5,7,8,1,6]));
});
t('洛书：任何一次交换都不会让开局的亮线变多（复核说的平台）', () => {
  const base = L.litLines(L.LUOSHU_START).length;
  for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) assert.ok(L.litLines(L.swapTiles(L.LUOSHU_START, i, j)).length <= base);
});
t('三环：开局摆法合法、光一道也没穿过；动外环之前里面不动', () => {
  assert.ok(L.ringsValid(L.RING_START));
  assert.equal(L.lightThrough(L.RING_START), 0);
  assert.deepEqual(L.turnRings(L.RING_START, 1).slice(1), L.RING_START.slice(1));
});
t('三环：设计里的三笔解得开（顺 14、逆 13、顺 3），先往另一边也行', () => {
  const play = (ds) => ds.reduce((s, d) => L.turnRings(s, d), L.RING_START);
  assert.deepEqual(play([-14, 13, -3]).map(L.ringOff), [0, 0, 0]);
  assert.equal(L.lightThrough(play([26, -11, 5])), 3);
});
t('三环：先对外环、再往里带，外环的缺口就走开了（顺手的做法走不通）', () => {
  let s = L.turnRings(L.RING_START, -L.RING_START[0]);
  assert.equal(L.lightThrough(s), 1);
  for (const d of [1, -1]) { let t = s; do t = L.turnRings(t, d); while (L.ringOff(t[1])); assert.notEqual(L.ringOff(t[0]), 0); }
});
t('三环：没有坏档——任何停法三笔以内都解得开，两笔以内解不开开局', () => {
  const key = (s) => [((s[0] % 24) + 24) % 24, s[1] - s[0], s[2] - s[1]].join();
  const strokes = (s) => { const o = []; for (const g of [1, -1]) { let t = s; for (let i = 0; i < 48; i++) { t = L.turnRings(t, g); o.push(t); } } return o; };
  const reach = (s, n) => { let edge = [s]; const seen = new Set([key(s)]); if (L.lightThrough(s) === 3) return 0; for (let k = 1; k <= n; k++) { const next = []; for (const e of edge) for (const t of strokes(e)) { if (L.lightThrough(t) === 3) return k; if (!seen.has(key(t))) { seen.add(key(t)); next.push(t); } } edge = next; } return 99; };
  assert.equal(reach(L.RING_START, 3), 3);
  let worst = 0;
  for (let o = 0; o < 24; o += 5) for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) { const m = o + L.RING_LO[0] + a; worst = Math.max(worst, reach([o, m, m + L.RING_LO[1] + b], 4)); }
  assert.ok(worst <= 3, `最多 ${worst} 笔`);
});
t('三环：红齿不会碰到挡条里头（齿的位置和空程是同一套数）', () => {
  for (const k of [0, 1]) {
    const [a, b] = L.stopArc(k);
    const lo = L.FINGER_AT - (L.RING_LO[k] + L.RING_FREE[k]) - L.FINGER_HALF, hi = L.FINGER_AT - L.RING_LO[k] + L.FINGER_HALF;
    assert.equal(hi, a); assert.equal(lo + 24, b);
    assert.ok(a > 0.6 && b < 23.4, '挡条不能盖住缺口');
  }
});
t('三环：存坏了的摆法不认', () => {
  for (const bad of [[0, 9, 9], [0, 0], [0, 0, 0.5], [0, -4, -4]]) assert.equal(L.ringsValid(bad), false);
});
t('读档：旧存档取过玉衡就当屉已开', () => {
  const has = (f) => ['got_yuheng', 'l2_level', 'l2_water'].includes(f);
  const sc = L.sceneFromFlags(has);
  assert.ok(sc.drawerOpen && sc.level && !sc.coreIn);
});
t('提示：每一处三档，顺序对', () => {
  const run = (flags, screws) => L.hintsL2((f) => flags.includes(f), screws);
  assert.equal(run([]).length, 3);
  assert.match(run(['l2_water'], L.SCREW_START)[2], /刻着「子」的那一头高了 3 格/);
  assert.match(run(['l2_water', 'l2_level'])[0], /纵横十五/);
  const F = ['l2_water','l2_level','l2_luoshu','got_yuheng','got_page','l2_core','l2_tube'];
  const at = (rings) => L.hintsL2((f) => F.includes(f), undefined, '', rings);
  assert.match(at(L.RING_START)[1], /倒过来/);
  assert.match(at(L.RING_START)[2], /先管最里面/);
  assert.match(at([-10, -5, 0])[2], /反着转外环/);
  assert.match(at([3, 0, 0])[2], /再反过来/);
  assert.deepEqual(run(['l2_rings']), []);
  assert.deepEqual(run(['l2_finale']), []);
});
console.log(`${n} 组全过`);
