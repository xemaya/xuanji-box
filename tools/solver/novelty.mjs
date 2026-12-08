/**
 * 跨关检查：这一关和前面几关「有关联、又不雷同」吗？（METHOD 第六节）
 *
 * 比的是四样东西，每样都是「这一关用到的」和「前面几关用过的」取交集：
 *   操作   steps[].act，去掉 GENERIC 里那些每关都有的通用动作（拿、用、点、看……）
 *   推理   思考步（aha / deduce）上标的 pattern，用 METHOD 四·4 模式库里的名字
 *   知识   spec.systems：解法依赖的知识体系（北斗、节气、十二律……）
 *   机关   mech 模型的 family（tools/solver/mechs.mjs 里每个模型标了一类）
 *
 * 关联：spec.links，写明这一关接上了前面哪一关的什么（器物当工具、跨关知识、贯穿工具的新用法、悬念）。
 *
 * 「前面几关」= docs/levels 下编号比它小、状态不是 cut 的关卡的 spec.mjs。
 */
import { MECHS } from './mechs.mjs';

/** 每一关都少不了的通用动作，不算「操作类型」 */
export const GENERIC = new Set(['take', 'use', 'place', 'look', 'read', 'tap', 'click', 'combine']);

export const levelNo = (spec) => {
  const m = /L(\d+)/.exec(spec.id ?? '');
  return m ? Number(m[1]) : Infinity;
};

const actsOf = (spec) => new Set(spec.steps.map((s) => s.act).filter((a) => a && !GENERIC.has(a)));
const familiesOf = (spec) => new Set(spec.steps.map((s) => s.mech && MECHS[s.mech]?.family).filter(Boolean));
/**
 * 知识体系的规范名（METHOD 第六节）。同一个体系换个写法，跨关检查要认得出来；表里没有的名字原样用。
 * 新体系先在 METHOD 的表里加一行，再在这里加别名。
 */
export const SYSTEM_ALIAS = {
  斗柄: '北斗', 斗口: '北斗', 斗建: '北斗',
  宿度: '二十八宿', 宿环: '二十八宿', 日躔: '二十八宿', 中星: '二十八宿', 四仲中星: '二十八宿', 宿: '二十八宿',
  北极: '极星', 北辰: '极星', 天极: '极星',
  十二时辰: '时辰', 百刻: '时辰', 更点: '时辰', 时辰别名: '时辰', 刻漏: '时辰',
  消息卦: '易卦', 六爻: '易卦', 八卦: '易卦',
  洛书: '洛书九宫', 九宫: '洛书九宫', 河图: '洛书九宫',
  律吕: '十二律', 三分损益: '十二律',
  月相: '朔望',
};
export const canonSystem = (n) => SYSTEM_ALIAS[n] ?? n;
const systemsOf = (spec) => new Set((spec.systems ?? []).map(canonSystem));
/** 只看思考步上的 pattern；cls 来自 analyzeLevel 的 detail */
const patternsOf = (spec, detail) => {
  const think = new Set(detail.filter((d) => d.cls === 'aha' || d.cls === 'deduce').map((d) => d.id));
  // 只认主模式：pattern 写成数组时取第一个（METHOD 四·4）
  return new Set(spec.steps.filter((s) => think.has(s.id) && s.pattern).map((s) => [].concat(s.pattern)[0]));
};

const share = (mine, before) => (mine.size ? [...mine].filter((x) => before.has(x)).length / mine.size : 0);
const fresh = (mine, before) => [...mine].filter((x) => !before.has(x));
const seen = (mine, before) => [...mine].filter((x) => before.has(x));

/**
 * @param spec    本关 spec
 * @param detail  analyzeLevel(spec).detail
 * @param prior   [{ spec, detail }]，前面几关
 */
export function novelty(spec, detail, prior) {
  const warn = [];
  if (!prior.length) return { first: true, warn };
  const union = (f) => prior.reduce((acc, p) => new Set([...acc, ...f(p.spec, p.detail)]), new Set());

  const acts = actsOf(spec);
  const patterns = patternsOf(spec, detail);
  const systems = systemsOf(spec);
  const families = familiesOf(spec);
  const before = { acts: union(actsOf), patterns: union(patternsOf), systems: union(systemsOf), families: union(familiesOf) };

  if (!spec.systems) warn.push('spec 没写 systems（解法依赖的知识体系），知识的新旧比不了');
  const thinkCount = detail.filter((d) => d.cls === 'aha' || d.cls === 'deduce').length;
  if (thinkCount && !patterns.size) warn.push('思考步都没标 pattern（METHOD 四·4 的模式名），推理的新旧比不了');
  for (const p of prior) {
    if (!p.spec.systems) warn.push(`前面的 ${p.spec.id} 没写 systems`);
  }

  const r = {
    first: false,
    against: prior.map((p) => p.spec.id),
    acts: { mine: [...acts], fresh: fresh(acts, before.acts), seen: seen(acts, before.acts), overlap: +share(acts, before.acts).toFixed(2) },
    patterns: { mine: [...patterns], fresh: fresh(patterns, before.patterns), seen: seen(patterns, before.patterns), overlap: +share(patterns, before.patterns).toFixed(2) },
    systems: { mine: [...systems], fresh: fresh(systems, before.systems), seen: seen(systems, before.systems), overlap: +share(systems, before.systems).toFixed(2) },
    families: { mine: [...families], fresh: fresh(families, before.families), seen: seen(families, before.families), overlap: +share(families, before.families).toFixed(2) },
    links: spec.links ?? [],
    warn,
  };
  // 总重合度：四样的平均（没有内容的那样不计）
  const parts = [r.acts, r.patterns, r.systems, r.families].filter((x) => x.mine.length);
  r.overlap = parts.length ? +(parts.reduce((n, x) => n + x.overlap, 0) / parts.length).toFixed(2) : 0;
  return r;
}
