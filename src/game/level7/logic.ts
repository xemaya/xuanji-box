/**
 * 第七关《机心》纯逻辑：没有 three、没有 DOM，场景（level7.ts 和各机关模块）、求解器（tools/solver/mechs.mjs）、
 * 自检（docs/levels/L7/logic.check.mjs）都从这里取数。设计见 docs/levels/L7/DESIGN.md「2026-12-24 修好它」。
 *
 * 一具散了的铜人，五脏和一扇一翅都藏在它自己身上。装回一件，它多一样本事，那样本事够得到下一件：
 *   腰前玉环 → 裙门 → 肾 → 脚抬起来 → 扇 → 右手
 *   左臂六片甲 → 脾 → 手活了 →（后腰松了）反手开背板 → 肺 → 护心镜 → 心
 *   后腰的铜条 = 帽翅 → 幞头 → 肝 → 眼睛亮
 * 七样齐了，它自己舞一段，停在差一臂的地方；那一臂由人举上去，影子才和屏上的描线合住。
 */

// =====================================================================
//  一、左臂的护臂：六片互相压着的甲片
// =====================================================================

/** 从最上面那片数起，第几片压着第几片：第 k 片只被第 k-1 片压着 */
export const JIA_N = 6;
/** 掀第 i 片：正好轮到它给 ok；早就掀开了给 done；还被压着，给压着它的那一片 */
export function liftJia(up: number, i: number): 'ok' | 'done' | { by: number } {
  if (i < up) return 'done';
  return i === up ? 'ok' : { by: i - 1 };
}
/** 掀四下就全开：头两片一片一片来，后两下各带着边上那片一起翻开 */
export const JIA_STOPS = [1, 2, 4, JIA_N] as const;
/** 眼下掀开了 up 片，再掀一下，开到几片 */
export const nextJia = (up: number): number => JIA_STOPS.find((n) => n > up) ?? JIA_N;

// =====================================================================
//  二、护心镜：两圈花纹接成一条龙
// =====================================================================

/** 一圈分几格 */
export const JING_N = 12;
/** [外圈, 里圈] 各离对准差几格；[0, 0] 就是一条整龙 */
export type Jing = readonly [number, number];
export const JING_START: Jing = [4, 9];
export const mod = (a: number, n: number) => ((a % n) + n) % n;
/** 转一圈 d 格（正数顺着钟表）。外圈底下连着里圈：转外圈，里圈跟着走；转里圈，外圈不动 */
export function turnJing(j: Jing, ring: 0 | 1, d: number): Jing {
  return ring === 0 ? [mod(j[0] + d, JING_N), mod(j[1] + d, JING_N)] : [j[0], mod(j[1] + d, JING_N)];
}
export const jingDone = (j: Jing) => j[0] === 0 && j[1] === 0;
/** 往近的那头转几格才对准（带正负，正数顺着钟表） */
export const jingOff = (v: number) => mod(-v + JING_N / 2, JING_N) - JING_N / 2;

// =====================================================================
//  三、舞：影子对上屏上的四片银
// =====================================================================

/** 姿态 [头, 左臂, 右臂, 扇]：头 0 歪向左 1 正 2 歪向右；臂 0 垂 1 平 2 举；扇 0 合 1 半开 2 全开 */
export type Pose = readonly [number, number, number, number];
/** 漆屏上的舞姿「侧首望扇」：头歪向右、左臂垂、右臂举、扇半开 */
export const POSE_TARGET: Pose = [2, 0, 2, 1];
export const POSE_REST: Pose = [1, 0, 0, 0];
/** 它自己舞到这一拍停住：头、左臂、扇都摆好了，只有拿扇的右臂垂着 */
export const POSE_WAIT: Pose = [2, 0, 0, 1];
/** 舞里的一拍：落在哪个姿态上；有的不是直着过去，先做一段身段（finale7）：扇掩面、转一圈、侧身探扇 */
export interface Beat {
  pose: Pose;
  by?: 'veil' | 'whirl' | 'reach';
}
/** 舞：一拍一个姿态，影子一处一处合上。拿扇的胳膊只到得了平；最后一拍它自己举不上去，要人来举 */
export const DANCE: readonly Beat[] = [
  { pose: [0, 1, 1, 0] },
  { pose: [1, 2, 0, 0] },
  { pose: [0, 2, 1, 2], by: 'veil' },
  { pose: [2, 1, 1, 2], by: 'whirl' },
  { pose: [2, 0, 1, 2], by: 'reach' },
  { pose: POSE_WAIT },
  { pose: POSE_TARGET },
];
/** 四处影子各合上没有。扇长在右臂上，臂不到位，扇张得再对也落不进那一片 */
export const lit = (p: readonly number[]): boolean[] => POSE_TARGET.map((v, i) => p[i] === v && (i !== 3 || p[2] === POSE_TARGET[2]));

/** 右臂从垂着（0）到对上（1），再往上还能过头一截 */
export const JU_MAX = 1.2;
/** 松手时差这么多以内就算对上 */
export const JU_NEAR = 0.13;
export const juDone = (v: number) => Math.abs(v - 1) <= JU_NEAR;

// =====================================================================
//  零件、存档
// =====================================================================

/** 五脏，和胸腹里的槽一一对应 */
export const ORGANS = ['肝', '心', '脾', '肺', '肾'] as const;
export type Organ = (typeof ORGANS)[number];

/** 七样零件，也是物品栏里的名字 */
export const PARTS = ['shen7', 'chi7', 'gan7', 'pi7', 'shan7', 'fei7', 'xin7'] as const;
export type Part = (typeof PARTS)[number];
export const got = (p: Part) => `got_${p}`;
export const fixed = (p: Part) => `l7_on_${p}`;
export const ORGAN_PART: Record<Organ, Part> = { 肾: 'shen7', 肝: 'gan7', 脾: 'pi7', 肺: 'fei7', 心: 'xin7' };

/** 空位看上去怎样 */
export const GAP_NAME: Record<Part, string> = {
  shen7: '一对并排的小圆槽',
  chi7: '帽子右边的插孔',
  gan7: '一头圆一头尖的槽',
  pi7: '弯月样的槽',
  shan7: '空着的右手',
  fei7: '两瓣的槽',
  xin7: '正中的八角槽',
};

/** l7_start、l7_xin、l7_finale 沿用旧名（main.ts、第六关结局、第八关都认）；其余是「修好它」这一版的新名 */
export const L7_FLAG = {
  start: 'l7_start',
  qun: 'l7_qun', // 腰前玉环拉过，正面的裙甲开了
  feng: 'l7_feng', // 它反手拉过背板，被腰带勒住，只开一条缝
  bei: 'l7_bei', // 背板拉开了，它的右手在背后替你拽着
  mao: 'l7_mao', // 幞头盖掀开了
  he: 'l7_he', // 护心镜的盒盖弹开了
  wu: 'l7_wu', // 舞过了，最后一臂也举上去了，胸扇又开着，等着取心
  xin: 'l7_xin', // 取出木心
  finale: 'l7_finale', // 朝西窗伸出手，日落
} as const;

export const L7_SAVE = {
  jia: 'l7_jia', // 掀开了几片甲：0，或者 JIA_STOPS 里的一个
  jing: 'l7_jing', // Jing：护心镜的两圈
  ju: 'l7_ju', // 最后那一臂举到几成 0 … JU_MAX
} as const;

/** 出去时手里的那颗木心（第八关、信物都认它） */
export const L7_ITEM = { xin: 'muxin' } as const;

/** 通关以后这一关的全部记录 */
export const L7_ALL: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.values(L7_FLAG).map((f) => [f, true])),
  ...Object.fromEntries(PARTS.flatMap((p) => [[got(p), true], [fixed(p), true]])),
  [L7_SAVE.jia]: JIA_N,
  [L7_SAVE.jing]: [0, 0],
  [L7_SAVE.ju]: 1,
};

type Has = (flag: string) => boolean;

/** 存值读进来先验一遍：坏的就回到开局 */
export function readJia(v: unknown, has: Has): number {
  if (has(got('pi7'))) return JIA_N;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > JIA_N) return 0;
  // 上一版一片一片掀，存过 3、5：带着的那片也算开了
  return v && nextJia(v - 1);
}
export function readJing(v: unknown, has: Has): Jing {
  if (has(L7_FLAG.he)) return [0, 0];
  const ok = Array.isArray(v) && v.length === 2 && v.every((x) => Number.isInteger(x) && x >= 0 && x < JING_N);
  // 对准了却没立「盒开」：弹开那一下没演完就关掉了，也从开局的样子转起（不能停在一条整龙上打不开）
  return ok && !jingDone(v as unknown as Jing) ? [(v as number[])[0], (v as number[])[1]] : JING_START;
}

export function readJu(v: unknown, has: Has): number {
  if (has(L7_FLAG.wu)) return 1;
  // 对上了却没立「舞过」：那一下没演完就关掉了，从垂着重新举
  return typeof v === 'number' && v >= 0 && v <= JU_MAX && !juDone(v) ? v : 0;
}

/** 以前几版第七关的 flag、存值（领头学舞那一版） */
const OLD_KEYS = ['l7_hehui', 'l7_liu', 'l7_organs', 'l7_pose'];

/**
 * 旧档落到新关里：旧版的机关这一版都没有了。取出过木心的算通关，补齐全部记录，后面的关照旧；
 * 做到一半的从这一关开头做起。没有旧东西就返回 null。
 */
export function migrateL7(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  const done = !!flags[L7_FLAG.finale] || !!flags[L7_FLAG.xin];
  const late = done && Object.keys(L7_ALL).some((k) => !(k in flags));
  if (!late && !OLD_KEYS.some((k) => k in flags)) return null;
  const f: Record<string, unknown> = { ...flags };
  for (const k of OLD_KEYS) delete f[k];
  if (done) Object.assign(f, L7_ALL);
  else delete f[L7_FLAG.wu];
  return { flags: f, items: items.filter((i) => !(PARTS as readonly string[]).includes(i) && (done || i !== L7_ITEM.xin)) };
}

/** 五脏齐了、扇也在手：它自己舞 */
export const whole = (has: Has) => PARTS.every((p) => has(fixed(p)));
/** 舞到差一臂的地方停着，等人来举 */
export const waiting = (has: Has) => whole(has) && !has(L7_FLAG.wu);
/** 它的右手在背后勾着背板（扇先插在领口）：脾一装上就去勾，肺拿走了才放 */
export const holding = (has: Has) => has(fixed('pi7')) && !has(got('fei7'));
/** 读档停在哪个机位（main.ts 也用） */
export const homeL7 = (has: Has) => (has(L7_FLAG.wu) ? 'kou7' : waiting(has) ? 'wu7' : 'hall7');
/** 右脚抬着（肾装上了，脚下的扇还没拿走） */
export const footUp = (has: Has) => has(fixed('shen7')) && !has(got('shan7'));

// =====================================================================
//  眼下能动手的地方，和每一处的三档提示
// =====================================================================

export interface L7Now {
  jia: number;
  jing: Jing;
}

export interface Task {
  id: string;
  /** 在哪个机位做。空着手看提示，按玩家正看着的地方给 */
  at: string[];
  hint: [string, string, string];
}

const way = (d: number) => `${d > 0 ? '顺着' : '逆着'}钟表的方向转 ${Math.abs(d)} 格`;

/** 眼下做得了的事，照顺手的次序排。logic.check 拿它数「任何时候至少两处能动手」 */
export function openTasks(has: Has, now: L7Now): Task[] {
  const out: Task[] = [];
  const add = (id: string, at: string[], ...hint: [string, string, string]) => out.push({ id, at, hint });
  if (!has(L7_FLAG.start) || has(L7_FLAG.finale)) return out;
  const on = (p: Part) => has(fixed(p));
  const have = (p: Part) => has(got(p)) && !on(p);
  const F = L7_FLAG;

  if (has(F.wu)) {
    add('heart', ['kou7'], '舞停了，胸口又开着。正中的木心亮着，歌还没停。', '管它唱歌的，就是那颗心。', '点胸口正中亮着的木心，把它取出来。');
    return out;
  }
  if (waiting(has)) {
    add('ju', ['wu7'], '它舞到一半停住了，歌也断了。屏上的描线，还有一处没亮。', '影子别处都合上了，只差拿扇的那条胳膊。', '捏住它拿扇的那只手，往上举，举到影子和描线合在一起。');
    return out;
  }

  // ---- 裙、脚、扇
  if (!has(F.qun)) add('qun', ['yao7'], '腰前垂着一枚青玉环，系着红穗。', '玉环上头连着裙甲的搭扣。', '捏住腰前的玉环，往下拉。');
  else if (!has(got('shen7'))) add('take-shen', ['yao7'], '裙甲像门一样开了，里头挂着东西。', '两条腿中间挂着一对木腰子。', '点裙门里挂着的木肾，拿下来。');
  if (have('shen7')) add('fix-shen', ['xiong7'], '木肾是一对连着的圆，胸腹里有个槽和它一个形状。', '最下面那一排，正中的槽。', '选中木肾，点胸腹最下面那个槽。');
  if (footUp(has)) add('take-shan', ['jiao7'], '它的右脚抬起来了，脚底下原来压着东西。', '脚下的浅槽里躺着一把合起来的折扇。', '点右脚底下的折扇，拿出来。');
  if (have('shan7'))
    add('fix-shan', ['shou7'], '它的右手半握着，像是一直捏着什么。', '左手有一支笛，右手该有一把扇。', holding(has) ? '选中折扇，点它背在后头的右手。它腾不出手，扇子会先插在领口。' : '选中折扇，点它空着的右手。');

  // ---- 后腰、帽翅、幞头、肝
  if (!has(got('chi7'))) add('take-chi', ['houyao7'], '绕到它背后看。后腰的带扣上横插着一根细长的铜条。', '帽子只剩左边一只翅。这根铜条和那只翅一个样子。', '捏住后腰那根铜条，顺着它的长往旁边抽。');
  if (have('chi7')) add('fix-chi', ['tou7'], '帽子左边伸着一只长翅，右边只剩一个插孔。', '后腰抽下来的铜条，就是右边那只翅。', '选中铜条，点帽子右边的插孔。');
  if (on('chi7') && !has(F.mao)) add('mao', ['tou7'], '两只帽翅齐了，像一根扁担，两头都有了着力的地方。', '捏住翅尖，帽盖能扳起来。', '捏住帽翅的翅尖，往上扳。');
  if (has(F.mao) && !has(got('gan7'))) add('take-gan', ['tou7', 'ding7'], '帽盖掀开了，头顶上是一只小铜碗。', '木肝就搁在碗里。', '点头顶碗里的木肝，拿起来。');
  if (have('gan7')) add('fix-gan', ['xiong7'], '木肝一头圆大，一头收尖，胸腹里有个槽和它一个形状。', '中间那一排，看过去靠左的槽。', '选中木肝，点中间一排左边那个槽。');

  // ---- 护臂、脾、背板、肺、护心镜、心
  if (now.jia < JIA_N)
    add('jia', ['bi7'],
      '它的左前臂裹着六片甲，一片压着一片。',
      '被压着的掀不动。掀不动的时候，压着它的那片会自己抖一下，亮一道边。',
      now.jia ? `已经掀开 ${now.jia} 片。下一片转到你面前了，梢头微微翘着，掀它。` : '梢头微微翘着、四边都露在外头的那一片，先掀它。掀开一片，下一片会自己转过来。',
    );
  else if (!has(got('pi7'))) add('take-pi', ['bi7'], '六片甲都立起来了，里头嵌着东西。', '最后那片甲底下，嵌着一弯木脾。', '点左臂里嵌着的木脾，拿下来。');
  if (have('pi7')) add('fix-pi', ['xiong7'], '木脾是弯的，像一弯月牙，胸腹里有个槽和它一个形状。', '中间那一排，看过去靠右的槽。', '选中木脾，点中间一排右边那个槽。');
  if (on('pi7') && !has(F.bei)) {
    const loose = has(got('chi7'));
    // 腰带还勒着的时候，敲过一回就只剩后腰那件事
    if (loose || !has(F.feng))
      add('bei', ['bei7'],
        '它的手活了，反到背后勾着背板的边，停在那里等。',
        loose ? '腰带松了，背板没东西勒着了。帮它一把。' : '背板的下沿让腰带勒着。先帮它拽一下看看。',
        loose ? '转到背后，点背板，或者拖它那只手。' : '转到背后，点一下背板，看它怎么开。再看后腰是什么把腰带别紧了。',
      );
  }
  if (has(F.bei) && !has(got('fei7'))) add('take-fei', ['bei7'], '它反着手，替你把背板拽开了。', '木肺挂在背板后头。', '点背板里的木肺，拿出来。');
  if (have('fei7')) add('fix-fei', ['xiong7'], '木肺是两瓣连在一起的，胸腹里有个槽和它一个形状。', '最上面那一排的槽。', '选中木肺，点胸腹最上面那个槽。');
  if (on('fei7') && !has(F.he)) {
    const [o, i] = now.jing;
    const a = jingOff(o);
    const b = jingOff(mod(i + a, JING_N));
    add('jing', ['jing7'],
      '护心镜跟着它的气一鼓一收，镜面上的两圈松开了，转得动。',
      '镜面是一条龙，让两圈转岔了。转外圈，里圈会跟着走；转里圈，外圈不动。',
      [a ? `外圈${way(a)}` : '', b ? `里圈${way(b)}` : ''].filter(Boolean).join('，再把') + '，龙就接上了。',
    );
  }
  if (has(F.he) && !has(got('xin7'))) add('take-xin', ['jing7'], '护心镜像一扇小门，弹开了。', '护心镜护着的，就是心。', '点护心镜里头的木心，拿出来。');
  if (have('xin7')) add('fix-xin', ['xiong7'], '木心是一盏八角小灯笼，胸腹正中有个八角的槽。', '五个槽里只有正中那个是八角的。', '选中木心，点胸腹正中的八角槽。');
  return out;
}

/** 提示：正看着的地方有事做，先说那一处；没有，就说眼下最前头的一件 */
export function hintsL7(has: Has, now: L7Now, view = ''): string[] {
  const tasks = openTasks(has, now);
  const t = tasks.find((o) => o.at.includes(view)) ?? tasks[0];
  return t ? [...t.hint] : [];
}
