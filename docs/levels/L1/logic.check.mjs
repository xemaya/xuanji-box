import assert from 'node:assert/strict';
import * as L from '../../../src/game/puzzles/logic.ts';
import * as D from '../../../src/game/puzzles/dipper.ts';
const step = (name, run) => {
  run();
  console.log('✓', name);
};
step('四字轮中「斗转星移」唯一且每个目标可达', () => {
  const target = '斗转星移';
  L.LOCK_RINGS.forEach(({ chars, start, target: t }, i) => {
    assert.equal(chars[t], target[i]);
    assert.equal(chars.filter((x) => x === target[i]).length, 1);
    assert.notEqual(start, t);
  });
});
step('轮系有一条可走的换桩路线，过早填上闲桩可以复位', () => {
  let s = { ...L.GEAR_START };
  assert.equal(L.solveTrain(s).reaches, false);
  assert.equal(L.trainSolvable(s), true);
  assert.equal(L.trainSolvable({ ...s, S: 'P' }), false);
  for (const [wheel, peg] of [
    ['M', 'P'],
    ['L', 'A'],
    ['M', 'C'],
    ['S', 'B'],
  ]) {
    assert.ok(L.fits(wheel, peg, { ...s, [wheel]: null }));
    s[wheel] = peg;
  }
  assert.ok(L.solveTrain(s).reaches);
});
step('玄武起始未接通，选关夹具里的七片连到蛇睛', () => {
  assert.equal(L.trace(L.TILES.map((t) => t.start)).done, false);
  assert.ok(L.trace([3, 4, 5, 5, 4, 5, 1]).done);
});
step('星钥长短各用一档，三环点转归零都不超过六下', () => {
  assert.deepEqual([...L.KEY_TARGET].sort(), [0, 1, 2, 3]);
  for (const start of L.RING_START) assert.ok(start > 0 && start <= 6 && Number.isInteger(start));
});
step('三环：两头各有一颗不动的星，内环一颗、中环四颗、外环一颗', () => {
  assert.deepEqual(D.DIPPER.map((d) => D.ringOf(d.p)), [0, 1, 1, 1, 1, 2, 3]);
});
step('接上就亮：内环、外环各管各的，中环要邻环先亮；开局一环都不亮', () => {
  assert.deepEqual(L.ringsLit(L.RING_START), [false, false, false]);
  assert.deepEqual(L.ringsLit([0, 3, 5]), [true, false, false]);
  assert.deepEqual(L.ringsLit([4, 3, 0]), [false, false, true]);
  assert.deepEqual(L.ringsLit([4, 0, 5]), [false, false, false]);
  assert.deepEqual(L.ringsLit([0, 0, 5]), [true, true, false]);
  assert.deepEqual(L.ringsLit([0, 12, 0]), [true, true, true]);
});
step('线头碰上却没连到不动的星，认得出来；开局不碰', () => {
  assert.equal(L.ringsFloat(L.RING_START), false);
  assert.equal(L.ringsFloat([4, 4, 5]), true);
  assert.equal(L.ringsFloat([0, 5, 5]), true);
  assert.equal(L.ringsFloat([0, 0, 5]), false);
});
step('转错一格，没有线头会碰巧接上（隔开至少 5°）', () => {
  for (const r of [D.RING_R[0][0], 0.67, 0.93, D.RING_R[2][1]]) {
    const at = D.crossings(r);
    assert.ok(at.length);
    for (let k = 1; k < 12; k++) {
      for (const a of at) for (const b of at) {
        const d = Math.abs(((a + k * 30 - b + 540) % 360) - 180);
        assert.ok(d >= 5, `r=${r} 错 ${k} 格时只差 ${d.toFixed(1)}°`);
      }
    }
  }
});
