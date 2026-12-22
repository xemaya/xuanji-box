import assert from 'node:assert/strict';
import * as L from '../../../src/game/puzzles/logic.ts';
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
step('星钥长短各用一档，三环均能点转归零', () => {
  assert.deepEqual([...L.KEY_TARGET].sort(), [0, 1, 2, 3]);
  for (const start of L.RING_START) assert.ok(start > 0 && start < 12 && Number.isInteger(start));
});
