// 第四关《司南》逻辑自检（2026-12-21 重做）。跑：node --no-warnings docs/levels/L4/logic.check.mjs
import assert from 'node:assert/strict';
import * as D from '../../../src/game/level4/logic.ts';

let n = 0;
const check = (what, f) => {
  f();
  n++;
  console.log('✓', what);
};
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const deg = (r) => (r * 180) / Math.PI;

// ---------------------------------------------------------------- 齿轮
const all = [];
{
  const pool = [...D.GEARS, null];
  const seen = new Set();
  for (const f of pool)
    for (const a of pool)
      for (const b of pool) {
        const used = [a, b, f].filter(Boolean);
        if (new Set(used).size !== used.length) continue;
        // 两只 36 齿一样；中间两根轴谁先谁后也一样
        const t = (g) => (g ? D.TEETH[g] : 0);
        const key = `${t(f)}|${[t(a), t(b)].sort((x, y) => x - y)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        all.push([a, b, f]);
      }
}
check('25 种装法，2 种对：木人轴上 24 齿，中间只有一只（12 或 36）', () => {
  assert.equal(all.length, 25);
  const good = all.filter(D.steady).map((s) => `${D.TEETH[s[2]]}/${s[0] || s[1] ? D.TEETH[s[0] ?? s[1]] : ''}`);
  assert.deepEqual(good.sort(), ['24/12', '24/36']);
  assert.ok(!D.steady(D.slotsOf(D.START)));
});
check('错的 23 种：车转 90° 时手偏的角度只有 6 种，最小也有 30°，看得出来', () => {
  const by = new Map();
  for (const s of all) if (!D.steady(s)) by.set(Math.round(90 * D.drift(s)), (by.get(Math.round(90 * D.drift(s))) ?? 0) + 1);
  assert.deepEqual([...by.keys()].sort((a, b) => a - b), [-90, 30, 90, 150, 180, 270]);
  assert.ok([...by.keys()].every((d) => Math.abs(d) >= 30));
  for (const s of all) assert.equal(D.fault(s) === '', D.steady(s));
});
check('修错了放车，到窗下手都不会碰巧指对', () => {
  const turned = D.routeAt(D.ROUTE_LEN).ang - D.routeAt(0).ang;
  near(deg(turned), 90);
  for (const s of all) {
    const off = Math.cos(D.handAt(s, turned) - Math.PI);
    assert.equal(off > 0.999, D.steady(s), JSON.stringify(s));
  }
});
check('齿轮板：25 种装法都摆得下、咬得上、互不压着，空轴露在外面', () => {
  const r = (g) => D.pitch(D.TEETH[g]);
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const rs = D.pitch(D.DRIVE);
  assert.ok(dist(D.DRIVE_AT, D.MAN_AT) > rs + r('chi36a') + 0.03, '中间没有齿轮时，主轮够不着木人的齿轮');
  for (const s of all) {
    const { mid } = D.layout(s);
    const parts = [[D.DRIVE_AT, rs], [D.MAN_AT, s[2] ? r(s[2]) : 0.05]];
    const one = !!s[0] !== !!s[1];
    for (const i of [0, 1]) {
      if (!s[i]) continue;
      if (one) {
        near(dist(mid[i], D.DRIVE_AT), rs + r(s[i]));
        if (s[2]) near(dist(mid[i], D.MAN_AT), r(s[2]) + r(s[i]));
      }
      parts.push([mid[i], r(s[i])]);
    }
    if (s[0] && s[1]) {
      near(dist(mid[0], D.DRIVE_AT), rs + r(s[0]));
      near(dist(mid[0], mid[1]), r(s[0]) + r(s[1]));
      if (s[2]) near(dist(mid[1], D.MAN_AT), r(s[2]) + r(s[1]));
    }
    for (const i of [0, 1]) if (!s[i]) parts.push([mid[i], 0.04]);
    for (let i = 0; i < parts.length; i++) {
      const [p, q] = parts[i];
      assert.ok(p[0] - q > D.BOARD.x0 - 0.03 && p[0] + q < D.BOARD.x1 + 0.03 && p[1] - q > D.BOARD.y0 - 0.03 && p[1] + q < D.BOARD.y1 + 0.03, `出板 ${s} ${i} ${p} ${q}`);
      for (let j = i + 1; j < parts.length; j++) assert.ok(dist(p, parts[j][0]) - q - parts[j][1] > -0.03, `压着 ${s} ${i}-${j}`);
    }
  }
});
check('齿轮转得对：木人轴的转角和 drift 一致，每一处咬合都是齿对谷', () => {
  for (const s of all) {
    const a = D.spin(s, 0), b = D.spin(s, 0.3);
    if (D.linked(s)) near((b[2] - a[2]) / 0.3, 1 - D.drift(s), 1e-6);
    else assert.equal(b[2], a[2]);
  }
  // 齿 24 的尖朝 phi 时，对面那只 12 齿在这一处正好是谷
  const phi = 0.4, a2 = D.mesh(24, phi, 12, phi);
  const phase = (((phi + Math.PI - a2) * 12) / (2 * Math.PI)) % 1;
  near(Math.abs(phase % 1), 0.5);
});

// ---------------------------------------------------------------- 整局
const key = (s) => JSON.stringify([D.GEARS.map((g) => s.gear[g]), s.wedge, s.hitched, s.wound, s.left, s.right]);
const acts = (s) => {
  const out = [{ do: 'pull' }, { do: 'wedge', at: 'car' }, { do: 'wedge', at: 'drum' }, { do: 'turn', side: 'L' }, { do: 'turn', side: 'R' }, { do: 'hitch' }, { do: 'unhitch' }, { do: 'wind' }];
  for (const gear of D.GEARS) {
    out.push({ do: 'take', gear });
    for (const slot of [0, 1, 2]) out.push({ do: 'put', gear, slot });
  }
  return out;
};
/** 一步：动作；抽楔放车修对了就到终局，没修对就退回棚里 */
const step = (s, a) => {
  const r = D.act(s, a);
  if (r.then === 'go') return D.steady(D.slotsOf(r.s)) ? { win: true, s: r.s } : { win: false, s: D.returned(r.s) };
  return { win: false, s: r.s };
};
const states = new Map([[key(D.START), { s: D.START, d: 0, path: [] }]]);
const wins = [];
const back = new Map();
for (const q = [D.START]; q.length; ) {
  const s = q.shift();
  const at = states.get(key(s));
  for (const a of acts(s)) {
    const r = step(s, a);
    if (r.win) {
      wins.push({ from: key(s), d: at.d + 1, path: [...at.path, a] });
      continue;
    }
    const k = key(r.s);
    if (k === key(s)) continue;
    if (!back.has(k)) back.set(k, new Set());
    back.get(k).add(key(s));
    if (!states.has(k)) {
      states.set(k, { s: r.s, d: at.d + 1, path: [...at.path, a] });
      q.push(r.s);
    }
  }
}
check(`${states.size} 种状态全都走得到终局，没有死局`, () => {
  const ok = new Set(wins.map((w) => w.from));
  for (const q = [...ok]; q.length; ) for (const p of back.get(q.shift()) ?? []) if (!ok.has(p)) ok.add(p), q.push(p);
  assert.equal(ok.size, states.size);
});
check('木楔：塞着转不动车，不塞摇不上锤，挂好车、上好劲以后抽掉它车就走', () => {
  const best = wins.reduce((a, b) => (b.d < a.d ? b : a));
  const seq = best.path.map((a) => a.do);
  console.log('   最短走法：', best.path.map((a) => a.do + (a.gear ? ' ' + D.TEETH[a.gear] + (a.slot !== undefined ? '→' + '甲乙人'[a.slot] : '') : '') + (a.at ? ' ' + a.at : '')).join('，'));
  // 没转过车也能放车（试车就是答案），所以最短走法可以不试转
  assert.ok(seq.indexOf('wind') > seq.lastIndexOf('hitch') && seq.at(-1) === 'pull');
  // 楔在车轮下转不动；不塞楔摇不上去；塞在鼓车轮下挂不了
  assert.equal(D.act(D.START, { do: 'turn', side: 'L' }).why, 'wedged');
  const free = D.act(D.START, { do: 'pull' }).s;
  assert.equal(D.act(free, { do: 'wind' }).why, 'loose');
  assert.equal(D.act(D.act(free, { do: 'wedge', at: 'drum' }).s, { do: 'hitch' }).why, 'drumWedged');
  const hitched = D.act(free, { do: 'hitch' }).s;
  assert.equal(D.act(hitched, { do: 'wind' }).why, 'loose');
  for (const at of ['car', 'drum']) {
    const up = D.act(D.act(hitched, { do: 'wedge', at }).s, { do: 'wind' });
    assert.ok(up.s.wound);
    assert.equal(D.act(up.s, { do: 'pull' }).then, 'go');
  }
  // 没挂车就摇好、抽掉：锤落下来，什么也没坏
  const alone = D.act(D.act(D.act(free, { do: 'wedge', at: 'drum' }).s, { do: 'wind' }).s, { do: 'pull' });
  assert.equal(alone.then, 'fall');
  assert.ok(!alone.s.wound && alone.s.wedge === 'hand');
});
check('主谜解开的条件：手不动、左右都转过；换了齿轮要重新转', () => {
  let s = D.act(D.START, { do: 'pull' }).s;
  s = D.act(s, { do: 'put', gear: 'chi24', slot: 2 }).s; // 从中间直接挪到木人轴：原来那只换到手里
  assert.equal(s.gear.chi12, 'hand');
  s = D.act(s, { do: 'put', gear: 'chi12', slot: 0 }).s;
  assert.ok(D.steady(D.slotsOf(s)) && !D.repaired(s));
  s = D.act(s, { do: 'turn', side: 'L' }).s;
  assert.ok(!D.repaired(s));
  s = D.act(s, { do: 'turn', side: 'R' }).s;
  assert.ok(D.repaired(s));
  const t = D.act(s, { do: 'take', gear: 'chi12' }).s;
  assert.ok(!t.left && !t.right);
});
check('存档：每种状态写下去读回来都一样；坏档从头开始', () => {
  for (const { s } of states.values()) assert.equal(key(D.readState(JSON.parse(JSON.stringify(s)))), key(s));
  for (const bad of [null, 3, {}, { gear: {} }, { ...D.START, gear: { ...D.START.gear, chi12: 0 } }, { ...D.START, wedge: 'x' }]) assert.equal(key(D.readState(bad)), key(D.START));
});

// ---------------------------------------------------------------- 路
check('路：从石盘出发，直行、左弯、缓弯、右弯，停在 (5, 9) 朝南；一路顺，没有折角', () => {
  const a = D.routeAt(0), z = D.routeAt(D.ROUTE_LEN);
  near(a.x, D.DISC[0]), near(a.y, D.DISC[1]), near(deg(a.ang), 90);
  near(z.x, D.DOCK_GOAL[0]), near(z.y, D.DOCK_GOAL[1]), near(deg(z.ang), 180);
  let left = 0, right = 0;
  for (let d = 0.02; d <= D.ROUTE_LEN; d += 0.02) {
    const p = D.routeAt(d - 0.02), q = D.routeAt(d);
    near(Math.hypot(q.x - p.x, q.y - p.y), 0.02, 2e-5);
    const t = q.ang - p.ang;
    assert.ok(Math.abs(t) < 0.0101);
    if (t < 0) left -= t;
    else right += t;
  }
  assert.ok(deg(left) > 140 && deg(right) > 230);
});
check('鼓车一路挂得住：辕杆够着挂钩，压着同一道辙，车身不打横', () => {
  let last = null, worst = 0;
  for (let d = 0; d <= D.ROUTE_LEN; d += 0.05) {
    const c = D.routeAt(d), f = D.followAt(d), h = D.hookAt(c);
    near(f.x + Math.sin(f.ang) * D.TOW, h[0], 1e-3);
    near(f.y + Math.cos(f.ang) * D.TOW, h[1], 1e-3);
    if (last) assert.ok(Math.hypot(f.x - last.x, f.y - last.y) < 0.09, `跳 ${d}`);
    const bend = Math.abs(Math.atan2(Math.sin(c.ang - f.ang), Math.cos(c.ang - f.ang)));
    worst = Math.max(worst, bend);
    last = f;
  }
  assert.ok(deg(worst) < 66, `折角 ${deg(worst)}`);
});
check('提示：每种状态都有三档，结局以后没有', () => {
  for (const { s } of states.values()) {
    const h = D.hintsL4(s, () => false);
    assert.ok(h.length === 3 && h.every((t) => t && !/辕(?!左|（|，)|轫|辖|折/.test(t.replace(/车辕/g, ''))), h.join());
  }
  assert.deepEqual(D.hintsL4(D.START, () => true), []);
});
console.log(`L4 逻辑 ${n}/${n}`);
