#!/usr/bin/env node
/**
 * 第八关（终章）G0 的验算（2026-12-10）：三个候选的核心机关先用 analyze 穷举，再用几种「不动脑」的打法各打 3000 遍，
 * 看能不能不想就过。打法照第七关四轮复核找到的那几类改写成本关的样子：乱拨、跟着亮走（这里叫「追月」）、
 * 逐处摆、灌满再等（这里叫「放好等一夜」）、好奇试探、见亮就收、看差多少再改。预算 B = max(12, 3×最少步数)，也看 2B。
 *
 *   node docs/levels/L8/sketch-g0.mjs
 *
 * 这里的光路、时辰是 G0 的示意，不是定稿的几何；G1 写 spec 时按真房间重算。
 */
import { analyze } from '../../../tools/solver/mech.mjs';

let seed = 20261210; // mulberry32，和 mech.mjs 同一种
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

function shortest(m) {
  const seen = new Map([[m.key(m.start), null]]); let q = [m.start];
  while (q.length) { const nq = []; for (const s of q) for (const [l, n] of m.moves(s)) { const k = m.key(n); if (seen.has(k)) continue;
    seen.set(k, [m.key(s), l]); if (m.goal(n)) { const p = []; let c = k; while (seen.get(c)) { p.unshift(seen.get(c)[1]); c = seen.get(c)[0]; } return p; } nq.push(n); } q = nq; }
  return null;
}
function report(title, m, plays) {
  const a = analyze(m); const B = Math.max(12, 3 * a.minMoves); const r1 = [], r2 = [];
  for (const [k, f] of Object.entries(plays)) {
    let o1 = 0, o2 = 0; for (let q = 0; q < 3000; q++) { o1 += f(m, B); o2 += f(m, 2 * B); }
    r1.push(`${k} ${(o1 / 30).toFixed(0)}%`); r2.push(`${k} ${(o2 / 30).toFixed(0)}%`);
  }
  console.log(`\n${title}`);
  console.log(`  态 ${a.states}  最少 ${a.minMoves} 下  解 ${a.goals} 个、最短 ${a.shortest} 条：${shortest(m).join(' ')}`);
  console.log(`  乱拨精算 ${(a.fiddle * 100).toFixed(1)}%（${a.fiddleBy}）  死局 ${a.dead}`);
  console.log(`  ${B} 下以内：${r1.join('，')}`);
  console.log(`  ${2 * B} 下以内：${r2.join('，')}`);
  return a;
}
/** 按标签走一步；走不了返回 null */
const go = (m, s, lab) => { const mv = m.moves(s).find(([l]) => l === lab); return mv ? mv[1] : null; };
/** 照一串标签走，边走边看做没做对；返回 [做对没有, 用了几下, 走到的状态] */
function run(m, s, labs, k, B) {
  for (const lab of labs) { if (k >= B) return [0, k, s]; const n = go(m, s, lab); if (!n) continue; s = n; k++; if (m.goal(s)) return [1, k, s]; }
  return [0, k, s];
}

// ================================================================== 甲 以镜照之
// 镜子放哪：手（拿着当透镜看）、匣（平放匣顶）、车（指南车木人手里）、仪（浑仪窥管托）、台（小样顶层空台）、人（铜人右手）
// 时辰由小样拨：酉 戌 亥 子 丑 寅；「复」= 小样退水回到酉，这一夜重来（不是坏卡）
// 铜人：木心安回去才动得了；面朝 北东南西（开局西，第七关结局），右臂 垂平抬（开局平，第七关结局）
const HOLD = ['手', '匣', '车', '仪', '台', '人'];
const HOUR = ['酉', '戌', '亥', '子', '丑', '寅'];
const FACE = ['北', '东', '南', '西'];
const ARM = ['垂', '平', '抬'];
/** 月光落在镜上时，镜子把透光的星纹投到哪；null = 镜上没有月光。f 用四向（北东南西）算，-1 = 斜向（八方里的东北、东南……） */
function cast({ m, h, f, a }) {
  if (m === 2 && h === 1) return '南壁';       // 戌：月低，从东南窗斜进来，正落在榻上的指南车；木人手指南，镜面朝南
  if (m === 3 && h === 2) return '北壁';       // 亥：月高一些，照上东侧高几的浑仪
  if (m === 1 && h === 2) return '西北壁';     // 亥：东南窗的月光够到书案；镜平放在匣上，星纹斜铺到对面墙上，匣子自己没被照着
  if (m === 4 && h === 4) return '东壁';       // 丑：月过中天往西，从西窗照上条案的小样
  if (m === 5) {
    if (f === 3 && a === 1 && h === 5) return '窗外';     // 寅：落月从西窗平照铜人平伸的手，星纹打回窗外（第七关结局的姿势，不用安心也会碰上）
    if (f === 3 && a === 2 && h === 4) return '东壁高处'; // 丑：举起来，接住偏西的高月
    if (f === 2 && a === 1 && h === 3) return '南窗下地上';
    if (f === 2 && a === 2 && h === 3) return '匣';       // 子正：月轮当空，从南窗直落；铜人面南举镜迎月，星纹落回书案上的匣子——以镜照之
  }
  return null;
}
/** NF = 铜人座下转盘分几格（4 = 四正，8 = 八方）；开局面西 */
const jia = (NF) => {
  const q = NF / 4; const four = (f) => (f % q ? -1 : f / q);
  const c = (s) => cast({ ...s, f: four(s.f) });
  return {
    name: 'l8.jia' + NF, NF, cast: c, start: { m: 0, h: 0, x: 0, f: 3 * q, a: 1 },
    key: (s) => `${s.m}${s.h}${s.x}${s.f}${s.a}`,
    goal: (s) => c(s) === '匣',
    moves: (s) => {
      const o = []; const w = (lab, d) => o.push([lab, { ...s, ...d }]);
      if (s.m === 0) for (let i = 1; i < HOLD.length; i++) { if (i === 5 && s.a === 0) continue; w('放' + HOLD[i], { m: i }); }
      else w('取镜', { m: 0 });
      if (s.h < 5) w('进', { h: s.h + 1 }); if (s.h > 0) w('复', { h: 0 });
      w(s.x ? '取心' : '安心', { x: 1 - s.x });
      if (s.x) {
        w('左转', { f: (s.f + NF - 1) % NF }); w('右转', { f: (s.f + 1) % NF });
        if (s.a < 2) w('抬', { a: s.a + 1 }); if (s.a > 0) w('压', { a: s.a - 1 });
      }
      return o;
    },
  };
};
const lit = (m, s) => m.cast(s) !== null;
/** 追月：镜上没月光，就把镜挪到这个时辰有月光的托上；有了或挪不了就拨小样往下走，走到头退回酉。fidget = 每走一个时辰随手动铜人的机会 */
const chase = (heart, fidget) => (m, B) => {
  let s = m.start, k = 0; if (heart) [, k, s] = run(m, s, ['安心'], k, B);
  while (k < B) {
    if (!lit(m, s)) {
      const to = shuffle([1, 2, 3, 4, 5]).find((i) => lit(m, { ...s, m: i }) && (i !== 5 || s.a > 0));
      if (to !== undefined) { const r = run(m, s, s.m ? ['取镜', '放' + HOLD[to]] : ['放' + HOLD[to]], k, B); if (r[0]) return 1; [, k, s] = r; continue; }
    }
    const labs = [s.h < 5 ? '进' : '复']; if (rnd() < fidget) labs.unshift(pick(['左转', '右转', '抬', '压']));
    const r = run(m, s, labs, k, B); if (r[0]) return 1; [, k, s] = r;
  }
  return 0;
};
const P甲 = {
  乱拨: (m, B) => { let s = m.start; for (let k = 0; k < B; k++) { s = pick(m.moves(s))[1]; if (m.goal(s)) return 1; } return 0; },
  好奇试探: (m, B) => { // 先把木心安回铜人（最顺手的一下），然后乱拨
    let s = go(m, m.start, '安心'); for (let k = 1; k < B; k++) { s = pick(m.moves(s))[1]; if (m.goal(s)) return 1; } return 0; },
  追月: chase(false, 0),
  追月又安心: chase(true, 0.5),
  放好等一夜: (m, B) => { // 灌满再等：一个托一个托地放，每放一处就把一夜拨到头看，不行退回酉换下一处（安不安心随手）
    let s = m.start, k = 0; if (rnd() < 0.5) [, k, s] = run(m, s, ['安心'], k, B);
    for (const i of shuffle([1, 2, 3, 4, 5])) {
      const r = run(m, s, [...(s.m ? ['取镜'] : []), '放' + HOLD[i], '进', '进', '进', '进', '进', '复'], k, B); if (r[0]) return 1; [, k, s] = r; if (k >= B) return 0;
    }
    return 0; },
  姿势全扫: (m, B) => { // 认准了铜人：镜放铜人手里、安心，然后把面向×（平、抬）挨个摆好、各拨一夜看（顺序随机）
    let [ok, k, s] = run(m, m.start, ['放人', '安心'], 0, B); if (ok) return 1;
    for (const [f, a] of shuffle([...Array(m.NF)].flatMap((_, f) => [[f, 1], [f, 2]]))) {
      const labs = []; let ff = s.f, aa = s.a;
      while (ff !== f) { labs.push('右转'); ff = (ff + 1) % m.NF; } while (aa < a) { labs.push('抬'); aa++; } while (aa > a) { labs.push('压'); aa--; }
      const r = run(m, s, [...labs, ...(s.h ? ['复'] : []), '进', '进', '进', '进', '进'], k, B); if (r[0]) return 1; [, k, s] = r; if (k >= B) return 0;
    }
    return 0; },
};

// ================================================================== 乙 一轮动万机（倒推对时）
// 小样一转（「进」）推一个时辰，挂在天柱上的器物跟着走一格；离合（「合」「离」）挂上、摘下；摘下的才能用手拨。
// 子正那一刻要：浑仪窥管指着客星（G 格）、钟架报时指针指黄钟（0 格），而且两样都挂在天柱上随天转。
const G = 9;
const yiB = (onlyAtDusk) => ({
  name: onlyAtDusk ? 'l8.yi.dusk' : 'l8.yi', start: [0, 5, 7, 0, 0], key: (s) => s.join(','),
  goal: ([h, g, b, eg, eb]) => h === 3 && g === G && b === 0 && eg && eb,
  moves: ([h, g, b, eg, eb]) => {
    const o = [];
    if (h < 3) o.push(['进', [h + 1, eg ? (g + 1) % 12 : g, eb ? (b + 1) % 12 : b, eg, eb]]);
    if (h > 0) o.push(['复', [0, g, b, eg, eb]]);
    if (!eg) { o.push(['仪+', [h, (g + 1) % 12, b, eg, eb]], ['仪-', [h, (g + 11) % 12, b, eg, eb]]); }
    if (!eb) { o.push(['钟+', [h, g, (b + 1) % 12, eg, eb]], ['钟-', [h, g, (b + 11) % 12, eg, eb]]); }
    if (!onlyAtDusk || h === 0) { if (!eg) o.push(['仪合', [h, g, b, 1, eb]]); if (!eb) o.push(['钟合', [h, g, b, eg, 1]]); }
    if (eg) o.push(['仪离', [h, g, b, 0, eb]]); if (eb) o.push(['钟离', [h, g, b, eg, 0]]);
    return o;
  },
});
/** 拨到差 d 格：走近的那一边 */
const turn = (dev, from, to) => { const d = (to - from + 12) % 12; return d <= 6 ? Array(d).fill(dev + '+') : Array(12 - d).fill(dev + '-'); };
const P乙 = {
  乱拨: P甲.乱拨,
  到子时再拨: (m, B) => { // 先把小样拨到子，再把两样各拨到位、挂上
    let s = m.start; const [, g, b] = s;
    return run(m, s, ['进', '进', '进', ...turn('仪', g, G), ...turn('钟', b, 0), '仪合', '钟合'], 0, B)[0]; },
  看差多少再改: (m, B) => { // 先照「现在就该指着」摆好、挂上、跑到子，看差几格，退回去照差数改起点，再跑
    let s = m.start, k = 0, r;
    let g0 = G, b0 = 0; // 这一趟开走时的起点
    r = run(m, s, [...turn('仪', s[1], g0), ...turn('钟', s[2], b0), '仪合', '钟合', '进', '进', '进'], k, B); if (r[0]) return 1; [, k, s] = r;
    for (let t = 0; t < 3 && k < B; t++) {
      const dg = (s[1] - G + 12) % 12, db = (s[2] + 12) % 12; g0 = (g0 - dg + 12) % 12; b0 = (b0 - db + 12) % 12;
      r = run(m, s, ['复', '仪离', '钟离', ...turn('仪', s[1], g0), ...turn('钟', s[2], b0), '仪合', '钟合', '进', '进', '进'], k, B);
      if (r[0]) return 1; [, k, s] = r;
    }
    return 0; },
};

// ================================================================== 丙 解连环（木心作柄）
// 九连环的规矩：第一环随时上下；第 k 环只有在第 k-1 环在柄上、更前面的全下来时才能上下。开局全在柄上，全取下来锁才开。
const ring = (n) => ({
  name: 'l8.bing' + n, start: Array(n).fill(1), key: (s) => s.join(''), goal: (s) => s.every((v) => !v),
  moves: (s) => {
    const o = [['环1', s.map((v, i) => (i ? v : 1 - v))]];
    const k = s.findIndex((v) => v); if (k >= 0 && k + 1 < s.length) o.push([`环${k + 2}`, s.map((v, i) => (i === k + 1 ? 1 - v : v))]);
    return o;
  },
});
const off = (s) => s.filter((v) => !v).length;
const P丙 = {
  乱拨: P甲.乱拨,
  贪多下: (m, B) => { // 挑做完取下得最多的；没有更好的就随便动一下（不原路退回）
    let s = m.start, prev = '';
    for (let k = 0; k < B; k++) {
      let mv = m.moves(s).filter(([, n]) => n.join() !== prev); if (!mv.length) mv = m.moves(s);
      const sc = mv.map(([, n]) => off(n)); const b = Math.max(...sc);
      prev = s.join(); s = pick(b > off(s) ? mv.filter((_, i) => sc[i] === b) : mv)[1]; if (m.goal(s)) return 1;
    } return 0; },
  见下就收: (m, B) => { // 只做「多取下一环、不把取下的放回」的；没有就乱拨
    let s = m.start;
    for (let k = 0; k < B; k++) {
      const mv = m.moves(s).filter(([, n]) => off(n) > off(s));
      s = pick(mv.length ? mv : m.moves(s))[1]; if (m.goal(s)) return 1;
    } return 0; },
};

// ================================================================== 跑
console.log('1. 甲 以镜照之（推荐）：铜人安心、面南、举镜迎子正的月，把透光的星纹照回匣上');
report('甲 · 镜六处可放 × 小样六个时辰 × 铜人（心、四正四个面向、三档手臂）', jia(4), P甲);
report('甲′ · 同上，铜人座下转盘分八方（指南车的木人告诉你哪边是南）', jia(8), P甲);
console.log('  （「追月」「放好等一夜」不碰铜人的姿势，碰到的只有南壁、北壁、西北壁、东壁、窗外这几处假落点）');
{ const m = jia(8); const frozen = { ...m, name: 'l8.jia.frozen', moves: (s) => m.moves(s).filter(([l]) => !['安心', '取心'].includes(l)) };
  const a = analyze(frozen, { fiddle: false }); console.log(`  不安木心：态 ${a.states}、最少 ${a.minMoves} 下（-1 = 做不对：不把心还给铜人，过不去）`); }

console.log('\n2. 乙 一轮动万机：小样经天柱带浑仪、钟架同转，子正那一刻两样都要到位');
report('乙 · 随时能挂上天柱', yiB(false), P乙);
report('乙′ · 只有酉时（小样上水开走之前）挂得上', yiB(true), P乙);

console.log('\n3. 丙 解连环：匣心的锁是一副铜连环，木心作柄');
report('丙 · 四环', ring(4), P丙);
report('丙 · 五环', ring(5), P丙);
