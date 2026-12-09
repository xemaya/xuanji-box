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
t('定时：只有黄钟·子推得拢；开局不在黄钟也不在子', () => {
  assert.ok(L.clockCloses(0, 0));
  assert.equal(L.clockCloses(0, 5), false);
  assert.notEqual(L.CLOCK_START[0], 0); assert.notEqual(L.CLOCK_START[1], 0);
  assert.equal(L.clockReading(0, 0), '黄钟 · 子');
  assert.deepEqual(L.LV_SHORT, ['黄','大','太','夹','姑','仲','蕤','林','夷','南','无','应']);
});
t('正极：北辰摇一格还在视野里，离极 > 4° 的星一格就出视野（H4）', () => {
  const bc = [L.BEICHEN_OFFSET, 0];
  assert.ok(L.inView(L.afterCrank(bc, 1), bc));
  assert.equal(L.inView(L.afterCrank([4, 0], 1), [4, 0]), false);
  // 临界：一格弦长 2·d·sin(22.5°) 等于视野半径
  const crit = L.VIEW_RADIUS / (2 * Math.sin(L.CRANK_STEP / 2));
  assert.ok(crit > 3.8 && crit < 4.0, `临界 ${crit}`);
});
t('正极：对准北辰按定极不对；三个印子的圆心就是天极', () => {
  const bc = [L.BEICHEN_OFFSET * Math.cos(1), L.BEICHEN_OFFSET * Math.sin(1)];
  assert.equal(L.poleSet(bc), false);
  const c = L.circumcentre(bc, L.afterCrank(bc, 1), L.afterCrank(bc, 2));
  assert.ok(L.poleSet(c));
  // 印子是星的真实位置（自动留印），不带手误；手误在「目测把准星拖到圆心」——容差 POLE_TOL 内都算对
  assert.ok(L.poleSet([0.4, -0.4]));
  assert.equal(L.poleSet([0.5, 0.5]), false);
  assert.equal(L.circumcentre([0,0],[1,1],[2,2]), null);
});
t('量星：始针在角上、度数对才是客星；否则按准星里有没有星回话', () => {
  assert.equal(L.measureResult(true, 3, 101, true), 'guest');
  assert.equal(L.measureResult(false, 3, 101, false), 'empty');
  assert.equal(L.measureResult(true, 3, 91, true), 'charted');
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
  assert.match(run(F)[0], /先正其极/);
  assert.match(run([...F, 'l2_pole'])[2], /黄钟/);
  assert.match(run([...F, 'l2_pole', 'l2_time'])[2], /百一度/);
  assert.deepEqual(run(['l2_found']), []);
});
console.log(`${n} 组全过`);
