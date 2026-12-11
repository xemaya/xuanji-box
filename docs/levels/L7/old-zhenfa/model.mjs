// 第七关针法（已撤，2026-12-09 用户定「别扎针了，用机关人吧」）的机关模型，原在 tools/solver/mechs.mjs「第七关《流注》」一节，挪到这里归档。
// 只供本目录的 sketch-check.mjs 复算用；求解器不再读它。
export const MECHS = {};

// ------------------------------------------------------------------ 第七关《流注》（G1，2026-12-09；G2 改成从 src/game/level7/logic.ts import）
// 偃师式机关人，借天圣针灸铜人的形：错金经脉是线路，穴是阀，关节是「枢机」拨扣。设计见 docs/levels/L7/DESIGN.md「机关清单」。
// 扎一针，气从针下顺经脉走向（《灵枢·逆顺肥瘦》）一路跑到这条线的尽头，经过的每个关节「咔」地翻一下（二态：屈伸、正侧……）。
// 毫针一束 8 支，扎下去不拔（留针）；按头顶百会，这一拍扎的针一齐退出来、关节复位。顺序无关，只看扎了哪几处。
// 两拍（《列子》「领其颅则歌，捧其手则舞」）：
//   领颅：只有胃经的穴，摆头、颈、腰；摆对了铜人「歌」，这两针定住不再退，臂上的玉钮才一粒粒顶出来。
//   捧手：臂上的穴加上胃经剩下的两穴，摆两臂，头颈不能乱；摆对了铜人「舞」。
// G1 第二轮 spec 复核后改成每条线只留两穴（原来每处关节前都有一穴，跟着亮走就通，判 sweep）：
// 想单动一处，要在同一条线上扎两针，只翻两针之间那一段（「夹段」）。

/** 能动的关节（二态，0 = 站定时的样子）。下身是一口铜袍，没有腿部关节 */
export const L7_JOINTS = ['头', '颈', '腰', '左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指'];
const l7Bits = (names) => names.reduce((a, n) => a | (1 << L7_JOINTS.indexOf(n)), 0);

/**
 * 针位：[穴名, 经, 气从这里往下游经过的关节（顺走向）, 哪一拍能扎]。
 * 手太阴肺：从胸走手（肩 → 肘 → 腕 → 指），留侠白、孔最；手阳明大肠：从手走头（指 → 腕 → 肘 → 肩 → 颈 → 头），留商阳、合谷；
 * 足阳明胃：从头走足（头 → 颈 → 腰，再往下是铜袍，不进谜），留颊车、天枢。左右各一条，胃经同名穴效果一样。
 */
export const L7_POINTS = [];
for (const s of ['左', '右']) {
  L7_POINTS.push(
    [`${s}侠白`, '手太阴肺', [`${s}肘`, `${s}腕`, `${s}指`], '捧手'],
    [`${s}孔最`, '手太阴肺', [`${s}腕`, `${s}指`], '捧手'],
    [`${s}商阳`, '手阳明大肠', [`${s}指`, `${s}腕`, `${s}肘`, `${s}肩`, '颈', '头'], '捧手'],
    [`${s}合谷`, '手阳明大肠', [`${s}腕`, `${s}肘`, `${s}肩`, '颈', '头'], '捧手'],
    [`${s}颊车`, '足阳明胃', ['头', '颈', '腰'], '领颅'],
    [`${s}天枢`, '足阳明胃', ['腰'], '领颅'],
  );
}
export const L7_FLIP = L7_POINTS.map((p) => l7Bits(p[2]));
export const l7Idx = (name) => L7_POINTS.findIndex((p) => p[0] === name);

/** 屏上先亮的上半段：侧首、颈伸，腰正 */
export const L7_GE = ['头', '颈'];
/**
 * 整副舞姿：上半段不变，双臂高举；左臂伸直、提腕张指，右臂屈肘、张指（腕平）。
 * G1 第三轮 spec 复核：右手原来是合着的，解里是同名的「两商阳」，先对称抬双臂再跟着亮走一轮约一半摆对；右指改张以后解是「右合谷 + 右孔最」，对称的路堵上。
 */
export const L7_WU = ['头', '颈', '左肩', '左腕', '左指', '右肩', '右肘', '右指'];
/** 九针匣里一束毫针的支数。领颅正好用 2 支（只能是一颊车一天枢），捧手剩 6 支，最少 5 针 */
export const L7_NEEDLES = 8;

/** 扎了哪几处（位掩码）→ 姿态（位掩码） */
export const l7Pose = (used) => L7_FLIP.reduce((x, m, i) => ((used >> i) & 1 ? x ^ m : x), 0);
export const l7Count = (x) => { let c = 0; while (x) { c += x & 1; x >>>= 1; } return c; };
const L7_GE_GOAL = l7Bits(L7_GE);
const L7_WU_GOAL = l7Bits(L7_WU);
/** 领颅做完的样子。领颅的解只有「一颊车一天枢」，左右同名穴效果一样，模型里取左边那一对 */
export const L7_GE_DONE = (1 << l7Idx('左颊车')) | (1 << l7Idx('左天枢'));

/** 两拍各自的规则：起点（百会复位回到这里）、能扎的穴、目标 */
export const L7_BEATS = {
  领颅: { start: 0, can: (i) => L7_POINTS[i][3] === '领颅', goal: L7_GE_GOAL },
  捧手: { start: L7_GE_DONE, can: () => true, goal: L7_WU_GOAL },
};
const l7Mech = (name, beat) => {
  const B = L7_BEATS[beat];
  return {
    name,
    family: 'chain-toggle',
    start: B.start,
    key: (s) => String(s),
    moves: (used) => {
      const out = [];
      if (l7Count(used) < L7_NEEDLES) L7_POINTS.forEach((p, i) => { if (B.can(i) && !((used >> i) & 1)) out.push([`针${p[0]}`, used | (1 << i)]); });
      if (used !== B.start) out.push(['百会', B.start]);
      return out;
    },
    goal: (used) => l7Pose(used) === B.goal,
  };
};
const ge7 = l7Mech('l7.ge', '领颅');
const wu7 = l7Mech('l7.wu', '捧手');
Object.assign(MECHS, { ge7, wu7 });

/**
 * 第三档提示：照这一拍当前扎过的针，给下一针（或「百会」）。
 * 在还没扎、这一拍能扎的穴里找最少几针补得到目标；装得下剩下的针，就给其中扎下去亮得最多的那一针；装不下就复位。
 */
export function l7NextNeedle(beat, used) {
  const B = L7_BEATS[beat];
  const want = l7Pose(used) ^ B.goal;
  if (!want) return null;
  const left = L7_NEEDLES - l7Count(used);
  const free = L7_POINTS.map((_, i) => i).filter((i) => B.can(i) && !((used >> i) & 1));
  let best = null;
  for (let m = 1; m < 1 << free.length; m++) {
    const c = l7Count(m);
    if (c > left || (best !== null && c >= l7Count(best))) continue;
    let x = 0;
    free.forEach((i, k) => { if ((m >> k) & 1) x ^= L7_FLIP[i]; });
    if (x === want) best = m;
  }
  if (best === null) return '百会';
  const pick = free.filter((_, k) => (best >> k) & 1);
  const dark = (i) => l7Count(l7Pose(used | (1 << i)) ^ B.goal);
  pick.sort((a, b) => dark(a) - dark(b) || a - b);
  return L7_POINTS[pick[0]][0];
}
