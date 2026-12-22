import * as Water from '../../src/game/level3/logic.ts';
import assert from 'node:assert/strict';
import { CHAPTERS, chapterOf, complete, recordOf } from '../../src/game/chapters.ts';
import { State, SAVE_KEY, SAVE_VERSION } from '../../src/game/ctx.ts';
import * as D from '../../src/game/level4/logic.ts';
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
    after.set('l3_pots');
    assert.ok(after.has('l3_pots') && after.saveFailed);
  } finally {
    delete globalThis.localStorage;
  }
});

check('入台各步都能续走，偏离示范路径后提示仍指向可走的路', () => {
  const run = (p, dock) => {
    const field = dock ? D.L4_DOCK : D.L4_YARD_HITCHED;
    const path = D.routeFrom(p, dock);
    assert.ok(path);
    for (const m of path) {
      assert.deepEqual(D.savedPose(p, field), p);
      const r = D.tryMove(field, p, m);
      assert.ok(r.ok);
      p = r.to;
    }
    assert.ok(dock ? D.dockSolved(p) : D.plateOpens(p));
  };
  run([...D.XIAONAN, 0], false);
  run(D.DOCK_START, true);
  run([4, 4, 2, 0], true);
  for (const bad of [[], null, [3, 9, 2, 0], [7, 1, 6, 0], ['7', 1, 0, 0]]) assert.equal(D.savedPose(bad, D.L4_DOCK), null);
});

check('合影 343 种位置、一个解、无死局，三钮同动只改大小', () => {
  const a = analyze(MECHS.focus5);
  assert.deepEqual([a.states, a.minMoves, a.goals, a.dead], [343, 3, 1, 0]);
  assert.equal(F.focused(F.FOCUS_START), false);
  assert.ok(F.focused(F.FOCUS_TRUE));
  const offset = F.imageShift(F.FOCUS_TRUE.map((v) => v + 1));
  assert.ok(Math.hypot(offset.x, offset.y) < 1e-10 && offset.scale > 1);
  assert.equal(F.readFocus([3, 0, 7]), F.FOCUS_START);
  assert.equal(F.readFocus([2.5, 0, 1]), F.FOCUS_START);
  assert.equal(F.readFocus(null), F.FOCUS_START);
  assert.deepEqual(F.adjustFocus([4, 1, 2], 2, 4.7), F.FOCUS_TRUE);
});
check('律吕半句续奏，不能混用两段，旧档通关后磬归架', () => {
  const scene = B.sceneFromFlags((k) => k === 'l6_start');
  const original = { phase: 'shu', slots: B.SHU_TARGET.slice(0, 3) };
  assert.deepEqual(B.resumePhrase(scene, original), original);
  for (const invalid of [null, {}, { ...original, phase: 'sheng' }, { ...original, slots: [12] }, { ...original, slots: B.SHU_TARGET }])
    assert.equal(B.resumePhrase(scene, invalid).slots.length, 0);
  const done = B.sceneFromFlags((k) => ['l6_start', 'l6_shu', 'l6_qing_got', 'l6_sheng'].includes(k));
  assert.ok(done.qingHung && !done.qingInHand && !done.listening);
});
check('镜影待辨、已辨、已接镜不混用。旧星、误位、空尺均不算客星', () => {
  const read = (keys) =>
    C.restoreL8(
      (k) => keys.includes(k),
      (_, v) => v,
    );
  assert.deepEqual(read(['l8_plate']), [C.L8_HOLD.indexOf('人'), 1, C.AIM.f, C.AIM.a, 0]);
  assert.equal(read(['l8_zhao', 'l8_di'])[4], 1);
  assert.equal(C.measureMap(0, null), 'empty');
  assert.equal(C.measureMap(0, { guest: false }), 'charted');
  assert.equal(C.measureMap(1, { guest: true }), 'skew');
  assert.equal(C.measureMap(-12, { guest: true }), 'guest');
  assert.equal(C.mapAngle(NaN), C.PLATE8.initial);
});

check('水路提示覆盖 210 种合法水量，对时方案覆盖 1,728 种轮位和离合状态', () => {
  for (let a = 0; a <= 6; a++)
    for (let b = 0; b <= 5; b++)
      for (let c = 0; c <= 4; c++) {
        let s = [a, b, c];
        for (const move of Water.waterPath(s)) {
          if (move === '摇升水轮') s = Water.resetPots();
          else if (move === '泄星壶') s = Water.drainStar(s);
          else {
            const [i, j] = move.split('接').map((k) => Water.POT_NAME.indexOf(k));
            s = Water.siphon(s, i, j);
          }
          assert.ok(s);
        }
        assert.ok(Water.potsSolved(s));
      }
  for (let k = 0; k < 36; k++)
    for (let c = 0; c < 12; c++)
      for (let shaft = 0; shaft <= 1; shaft++)
        for (let weight = 0; weight <= 1; weight++) {
          let s = [k, c, shaft, weight];
          const { plan } = Water.syncPlan(s);
          for (const step of plan) {
            if (step === '挂上枢权') s = Water.toggleWeight(s);
            else if (step === '挂回天梯') s = Water.toggleLadder(s);
            else {
              const together = step.startsWith('天梯挂着');
              if (!!s[2] !== together) s = Water.toggleLadder(s);
              for (let i = 0; i < Number(step.match(/\d+/)[0]); i++) s = Water.releaseOne(s);
            }
          }
          assert.ok(Water.syncSolved(s));
        }
});
