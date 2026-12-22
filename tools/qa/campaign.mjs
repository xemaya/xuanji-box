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
    after.set('l3_water');
    assert.ok(after.has('l3_water') && after.saveFailed);
  } finally {
    delete globalThis.localStorage;
  }
});

check('司南每一步存下来再读，接着走都到得了终局；旧版存档和坏档从头开局', () => {
  let s = D.START;
  const steps = [
    { do: 'pull' },
    { do: 'put', gear: 'chi24', slot: D.MAN },
    { do: 'put', gear: 'chi12', slot: 0 },
    { do: 'turn', side: 'L' },
    { do: 'turn', side: 'R' },
    { do: 'hitch' },
    { do: 'wedge', at: 'drum' },
    { do: 'wind' },
  ];
  for (const a of steps) {
    const r = D.act(s, a);
    assert.equal(r.why, undefined, JSON.stringify(a));
    s = D.readState(JSON.parse(JSON.stringify(r.s)));
    assert.deepEqual(s, r.s);
  }
  assert.ok(D.repaired(s));
  assert.equal(D.act(s, { do: 'pull' }).then, 'go');
  // 没修好就放车：退回棚里，齿轮不动，照样修得好
  const bad = D.returned({ ...D.START, wedge: 'drum', hitched: true, wound: true });
  assert.deepEqual([bad.hitched, bad.wound, bad.wedge, bad.gear], [false, false, 'hand', D.START.gear]);
  for (const v of [undefined, null, [], {}, { gear: { chi12: 0, chi24: 0 } }, [4, 4, 2, 0]]) assert.deepEqual(D.readState(v), D.START);
});

check('合影一枚玉钮七档、一个解、无死局，越近越小越正越清楚，旧档的三个数从头转', () => {
  const a = analyze(MECHS.focus5);
  assert.deepEqual([a.states, a.minMoves, a.goals, a.dead], [7, 1, 1, 0]);
  assert.equal(F.focused(F.FOCUS_START), false);
  assert.ok(F.focused(F.FOCUS_TRUE));
  assert.deepEqual(Object.values(F.focusImage(F.FOCUS_TRUE)).map((v) => v + 0), [1, 0, 0]);
  // 从开头转过去，三样一路往准里走，没有假的「快对了」
  for (let k = F.FOCUS_START; k < F.FOCUS_TRUE; k++) {
    const [p, q] = [F.focusImage(k), F.focusImage(k + 1)];
    assert.ok(p.scale > q.scale && p.turn > q.turn && p.blur >= q.blur && q.scale >= 1);
  }
  for (const old of [[4, 1, 5], [1, 4, 2], [2.5, 0, 1], null, undefined, 7, -1, 2.5, 'x']) assert.equal(F.readFocus(old), F.FOCUS_START);
  assert.equal(F.readFocus(3), 3);
  assert.equal(F.adjustFocus(4.4), F.FOCUS_TRUE);
  assert.equal(F.adjustFocus(9), F.FOCUS_MAX);
});
check('律吕填到一半、画到一半都接得上，旧档通关后磬归架', () => {
  const at = (...f) => B.sceneFromFlags((k) => f.includes(k));
  const pu = at('l6_start');
  const star = at('l6_start', 'l6_shu', 'l6_qing_got', 'l6_qing');
  assert.equal(B.resumeTune(pu, { phase: 'pu', got: 4, laid: [] }).got, 4);
  assert.deepEqual(B.resumeTune(star, { phase: 'star', got: 6, laid: [6, 1] }).laid, [6, 1]);
  // 旧版的半句（l6_phrase 的样子）、坏档：从头来，不越过判定
  for (const invalid of [null, {}, { phase: 'shu', slots: [4, 7, 9] }, { phase: 'star', laid: B.REST }, { phase: 'star', laid: [12] }]) {
    assert.equal(B.resumeTune(pu, invalid).got, 0);
    assert.equal(B.resumeTune(star, invalid).laid.length, 0);
  }
  const done = at('l6_start', 'l6_shu', 'l6_qing_got', 'l6_sheng');
  assert.ok(done.qingHung && !done.qingInHand && !done.listening && !done.drawer);
});
check('镜影待辨、已辨、已接镜不混用。旧档的盘角照样读，九度以内吸住', () => {
  const read = (keys) =>
    C.restoreL8(
      (k) => keys.includes(k),
      (_, v) => v,
    );
  assert.deepEqual(read(['l8_plate']), [C.L8_HOLD.indexOf('人'), 1, C.AIM.f, C.AIM.a, 0]);
  assert.equal(read(['l8_zhao', 'l8_di'])[4], 1);
  assert.ok(C.mapHit(0) && C.mapHit(-12) && C.mapHit(0.3) && !C.mapHit(1) && !C.mapHit(C.PLATE8.initial));
  assert.equal(C.mapAngle(11), -1);
  assert.equal(C.mapAngle(NaN), C.PLATE8.initial);
});

check('第三关提示从眼下走得通：闸杆 32 种摆法、210 种水量、864 种轮位和链子', () => {
  // 闸：从开局够得着的每一种摆法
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
  for (let a = 0; a <= 6; a++)
    for (let b = 0; b <= 5; b++)
      for (let c = 0; c <= 4; c++) {
        let s = [a, b, c];
        for (const move of Water.waterPath(s)) {
          if (move.startsWith('摇')) s = Water.resetPots();
          else if (move.startsWith('放')) s = Water.drainStar(s);
          else {
            const [i, j] = move.split('接').map((k) => Water.POT_NAME.indexOf(k));
            s = Water.siphon(s, i, j);
          }
          assert.ok(s);
        }
        assert.ok(Water.potsSolved(s));
      }
  // 对时：按住到「红的到针下」为止，扳一下就挂上或摘开
  for (let k = 0; k < 36; k++)
    for (let c = 0; c < 12; c++)
      for (let hung = 0; hung <= 1; hung++) {
        let s = [k, c, hung];
        for (const step of Water.syncPlan(s)) {
          if (step.includes('按住')) {
            const at = step.includes('红框的画') ? 1 : 0;
            do s = Water.releaseOne(s);
            while (s[at] !== 0);
          } else {
            assert.equal(s[2], step.includes('摘开') ? 1 : 0, step);
            s = Water.toggleLadder(s);
          }
        }
        assert.ok(Water.syncSolved(s), `${[k, c, hung]} → ${s}`);
      }
});
