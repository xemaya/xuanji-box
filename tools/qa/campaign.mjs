import * as Water from '../../src/game/level3/logic.ts';
import assert from 'node:assert/strict';
import { CHAPTERS, chapterOf, complete, recordOf } from '../../src/game/chapters.ts';
import { State, SAVE_KEY, SAVE_VERSION } from '../../src/game/ctx.ts';
import * as D from '../../src/game/level4/logic.ts';
import * as Yard from '../../docs/levels/L4/play.mjs';
import * as F from '../../src/game/level5/logic.ts';
import * as B from '../../src/game/level6/logic.ts';
import * as C from '../../src/game/level8/logic.ts';
import { analyze } from '../solver/mech.mjs';
import { MECHS } from '../solver/mechs.mjs';

function check(description, test) {
  test();
  console.log('✓', description);
}

check('八景名称、次序、通关边界和未解锁线索', () => {
  const s = new State();
  assert.equal(CHAPTERS.map((c) => c.name).join(' '), '启椟 玉衡 天枢 司南 昭明 律吕 机心 尘封');
  for (const c of CHAPTERS) {
    if (c.n > 1) s.flags[`l${c.n}_start`] = true;
    assert.equal(chapterOf(s), c);
    assert.equal(complete(s, c.n), false);
    assert.deepEqual(recordOf(s, c), [c.opening]);
    s.flags[c.n === 1 ? 'finale' : `l${c.n}_finale`] = true;
    assert.equal(complete(s, c.n), true);
    assert.equal(recordOf(s, c).at(-1), c.closing.join(''));
  }
});

check('载入、迁移、批量保存和存储不可用时的内存进度', () => {
  const saved = new Map();
  let writes = 0;
  globalThis.localStorage = {
    getItem: (k) => saved.get(k),
    setItem: (k, v) => {
      saved.set(k, v);
      writes++;
    },
    removeItem: (k) => saved.delete(k),
  };
  try {
    const s = new State();
    saved.set(SAVE_KEY, '{');
    assert.equal(s.load(), false);
    saved.set(SAVE_KEY, JSON.stringify({ v: 1, flags: { got_dropper: true, finale: true, l2_start: true }, items: ['lens', 'dropper'] }));
    assert.ok(s.load());
    assert.ok(s.has('got_ewer') && !s.has('got_dropper'));
    assert.deepEqual(s.items, ['lens', 'ewer']);
    writes = 0;
    s.batch(() => {
      s.set('l2_finale');
      s.set('l3_start');
      s.items = ['lens'];
    });
    assert.equal(writes, 1);
    assert.equal(JSON.parse(saved.get(SAVE_KEY)).v, SAVE_VERSION);
    const after = new State();
    assert.ok(after.load());
    assert.equal(chapterOf(after).n, 3);
    assert.deepEqual(after.items, ['lens']);
    globalThis.localStorage.setItem = () => {
      throw Error('满');
    };
    after.set('l3_water');
    assert.ok(after.has('l3_water') && after.saveFailed);
  } finally {
    delete globalThis.localStorage;
  }
});

check('司南一路走到车自己上路，每一步存下来再读都接得上；旧版存档从头开局，通了关的补齐', () => {
  const K = D.L4_SAVE;
  let s = Yard.start();
  const seen = new Map([[Yard.keyOf(s), null]]);
  const queue = [s];
  while (queue.length && !Yard.done(s)) {
    s = queue.shift();
    // 存下来再读：零件记号、齿轮、木楔、铜锤、车头朝向、鼓车停在哪、右轮和车辖装到哪一步，一样不差
    const saved = JSON.parse(JSON.stringify({ [K.chi]: s.now.mid, [K.xie]: s.now.wedge, [K.lift]: s.now.lift, [K.turn]: s.now.turn, [K.gun]: s.now.s, [K.lunzi]: s.now.lunzi, [K.kou]: s.now.kou, ...Object.fromEntries([D.L4_FLAG.wei, D.L4_FLAG.gua].filter((k) => s.f.includes(k)).map((k) => [k, true])) }));
    assert.deepEqual(D.readNow((k) => saved[k] ?? null), s.now);
    for (const [name, to] of Yard.moves(s)) {
      const k = Yard.keyOf(to);
      if (!seen.has(k)) seen.set(k, name) && queue.push(to);
    }
  }
  assert.ok(Yard.done(s));
  // 坏的存值回到开局；没有楔顶着，锤待不住
  for (const v of [undefined, null, [], 'x', { xiao4: 1, da4: 1 }]) assert.deepEqual(D.readNow(() => v), D.NOW0);
  assert.equal(D.readNow((k) => ({ [K.lift]: 1, [K.xie]: 'hand' })[k]).lift, 0);
  // 旧版做到一半：旧记号清掉，镜子还在；通了关：这一关的记录全部补齐
  const half = D.migrateL4({ l3_finale: true, l4_start: true, l4_state: { hitched: true }, l4_tow: true, l4_ren: true }, ['lens', 'muxie']);
  assert.deepEqual(half, { flags: { l3_finale: true, l4_start: true }, items: ['lens'] });
  const done = D.migrateL4({ l4_finale: true, l4_state: {}, l5_start: true }, ['lens']);
  assert.ok(Object.keys(D.L4_ALL).every((k) => k in done.flags) && done.flags.l5_start && !('l4_state' in done.flags));
  assert.equal(D.migrateL4(done.flags, done.items), null);
});

check('镜奁的珠道一条主道走得通、无死局，坏档接得住，旧档换成新的零件', () => {
  const a = analyze(MECHS.zhu5);
  assert.equal(a.dead, 0);
  assert.ok(a.goals >= 1);
  // 珠子每过一处，闩就缩一截；到头四截全缩
  assert.deepEqual(F.BOLT_MARKS.map((m) => F.boltIn(F.MAIN[m])), [1, 2, 3, 4]);
  for (const bad of [null, undefined, 7, 'x', [], [9, 9], [NaN, 0]]) {
    assert.deepEqual(F.readBead(bad, false), F.BEAD_START);
    assert.deepEqual(F.readBead(bad, true), F.BEAD_END);
  }
  for (const bad of [null, -1, 2.5, 99, 'x']) assert.equal(F.readStep(bad, F.TURN_N), 0);
  const old = F.migrateL5({ l5_start: true, l5_finale: true, l5_bi: true, l6_start: true }, ['lens', 'l5_zhaoming']);
  assert.ok(F.PARTS.every((k) => old.flags[F.fixed(k)]) && old.flags.l6_start);
  assert.deepEqual(old.items, ['lens']);
  assert.equal(F.migrateL5(old.flags, old.items), null);
});
check('律吕每一步存下来再读都接得上：绳、鼓身、响过的钟、小铜架；旧档从头修，通了关的补齐', () => {
  const has = (...f) => (k) => f.includes(k);
  assert.deepEqual(B.readHooks([0, 1, 3, 5, 4, 2, 6]), [0, 1, 3, 5, 4, 2, 6]);
  for (const bad of [null, {}, [0, 1, 2], [0, 0, 1, 5, 4, 2, 6], [1, 0, 2, 3, 4, 5, 6]]) assert.deepEqual(B.readHooks(bad), [...B.HOOKS_START]);
  // 叶轮没修好，鼓身总在开局的角度；绳没理顺，停不到钉子顶死以外的地方；理顺了哪儿都停得住
  assert.equal(B.readTurn(120, false, B.HOOKS_DONE), 0);
  const { lo, hi } = B.freeRange(B.HOOKS_START);
  for (const t of [170, -170, 40]) assert.ok(B.readTurn(t, true, B.HOOKS_START) >= lo && B.readTurn(t, true, B.HOOKS_START) <= hi);
  assert.equal(B.readTurn(170, true, B.HOOKS_DONE), 170);
  for (const bad of [null, 'x', NaN]) assert.equal(B.readTurn(bad, true, B.HOOKS_DONE), 0);
  assert.deepEqual([B.readRang(127), B.readRang(128), B.readRang(-1), B.readRang('7')], [127, 0, 0, 0]);
  assert.deepEqual([B.readStand(0.4), B.readStand(1.4), B.readStand(null)], [0.4, 0, 0]);
  // 开局响得了的只有几口；都装齐、理顺，七口都响
  assert.ok(B.reachable(has(), B.HOOKS_START).length < B.ROWS);
  assert.equal(B.reachable(has(...B.PARTS.map(B.fixed)), B.HOOKS_DONE).length, B.ROWS);
  // 旧档：做到一半的回到开头，磬收掉；通了关的补齐全部记录，手里的零件收掉
  const half = B.migrateL6({ l6_start: true, l6_shu: true, l6_tune: { got: 4 } }, ['lens', 'qing']);
  assert.deepEqual(half, { flags: { l6_start: true }, items: ['lens'] });
  const done = B.migrateL6({ l6_start: true, l6_shu: true, l6_finale: true }, ['lens', 'ye6']);
  assert.deepEqual(done, { flags: { l6_start: true, l6_finale: true, ...B.L6_ALL }, items: ['lens'] });
  assert.equal(B.migrateL6(done.flags, done.items), null);
});
check('第八关的六件信物、四样要转的和旧档：开局敞三座，存坏的角度退回起点，旧进度从头、通关仍算通关', () => {
  const has = (...f) => (k) => f.includes(k);
  const open = (...f) => C.PARTS.filter((p) => C.seatOpen(p, has(C.L8_FLAG.key, ...f)));
  assert.deepEqual(open(), ['zhu8', 'chi8', 'yue8']);
  assert.deepEqual(open(C.fixed('zhu8'), C.L8_FLAG.gear, C.L8_FLAG.moon), [...C.PARTS]);
  const read = (v, ...f) => C.readNow(has(...f), (k, d) => (k in v ? v[k] : d));
  for (const bad of [null, 'x', NaN, 999, -999]) {
    const n = read({ l8_gear_at: bad, l8_moon_at: bad, l8_lock_at: bad, l8_sky_at: bad }, ...C.PARTS.map(C.fixed));
    assert.deepEqual(n, { gear: 0, moon: C.MOON_START, lock: C.LOCK_START, sky: C.SKY_START });
  }
  // 转到头的照记号摆，不看存的角度；没转到头的，刷新以后不会自己变成转到头
  assert.deepEqual(read({ l8_gear_at: 0.2, l8_moon_at: 90, l8_lock_at: 90, l8_sky_at: 20 }, C.L8_FLAG.gear, C.L8_FLAG.moon, C.L8_FLAG.lock, C.L8_FLAG.star), { gear: C.GEAR_TURNS, moon: 0, lock: 0, sky: 0 });
  assert.ok(read({ l8_gear_at: C.GEAR_TURNS }, C.fixed('chi8')).gear < C.GEAR_TURNS);
  const half = C.migrateL8({ l7_finale: true, l8_start: true, l8_xin: true, l8_pose: [6, 6, 1], l8_map_angle: 40 }, []);
  assert.deepEqual(half, { flags: { l7_finale: true, l8_start: true }, items: ['lens', 'muxin'] });
  const done = C.migrateL8({ l8_start: true, l8_zhao: true, l8_di: true, l8_feng: true, l8_finale: true }, ['lens']);
  assert.deepEqual(done, { flags: { ...C.L8_ALL }, items: [] });
  assert.equal(C.migrateL8(done.flags, done.items), null);
});

check('第三关从眼下走得通：门闩 32 种摆法、水和弯管每一种停法、432 种轮位', () => {
  // 侧门：从开局够得着的每一种摆法
  const seen = new Map([[Water.BARS_START.join(), Water.BARS_START]]);
  for (const b of seen.values())
    for (let i = 0; i < 4; i++)
      for (const d of [1, -1]) {
        const { to } = Water.slideBar(b, i, d);
        if (to && !seen.has(to.join())) seen.set(to.join(), to);
      }
  assert.equal(seen.size, 32);
  for (let b of seen.values()) {
    for (const [i, at] of Water.gatePath(b)) {
      const { lo, hi } = Water.barRange(b, i);
      assert.ok(at >= lo && at <= hi);
      b = b.map((v, k) => (k === i ? at : v));
    }
    assert.ok(Water.gateOpen(b));
  }
  // 三只壶：弯管搬到哪儿都行，怎么停都灌得满低壶
  const pots = new Map([[`${Water.POT_START}|-1`, [Water.POT_START, -1]]]);
  for (const [s, at] of pots.values()) {
    for (const k of [0, 1]) {
      const to = k === at ? s : (Water.siphon(s, k) ?? s);
      if (!pots.has(`${to}|${k}`)) pots.set(`${to}|${k}`, [to, k]);
    }
    const path = Water.pipePath(s, at);
    assert.ok(path, `${s} 弯管在 ${at}`);
    let t = s;
    for (const k of path) t = Water.siphon(t, k) ?? t;
    assert.ok(Water.floatUp(t));
  }
  // 两只轮子：连上以后，从哪儿都转得到「窟窿在底下」和「日出对着针」
  for (let w = 0; w < Water.WHEEL_N; w++)
    for (let c = 0; c < Water.PICS; c++) {
      const spots = Array.from({ length: Water.PICS }, (_, d) => Water.turnBy([w, c], d, true));
      assert.ok(spots.some(Water.holeLow) && spots.some(Water.dawnUp));
    }
});
