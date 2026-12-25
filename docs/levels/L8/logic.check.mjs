// 第八关纯逻辑自检。仓库没有测试框架，直接跑：node docs/levels/L8/logic.check.mjs（npm test 也会跑）
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
const L = await import('../../../src/game/level8/logic.ts');
const T = await import('../../../src/game/level8/tian8.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};

// ---- 一、整关走遍（play.mjs）
{
  const { explore, done, has, now, keyOf, moves, start } = await import('./play.mjs');
  const all = explore();
  const ends = [...all.values()].filter((n) => done(n.s));
  ok(ends.length === 1, `整关 ${all.size} 个状态，走得到结局；一共 ${ends[0].path.length} 下：${ends[0].path.join('、')}`);
  const back = new Map([...all.keys()].map((k) => [k, []]));
  for (const [k, n] of all) for (const t of n.next) back.get(t).push(k);
  const good = new Set(ends.map((n) => keyOf(n.s)));
  for (const k of good) for (const p of back.get(k)) good.add(p);
  ok(good.size === all.size, `没有死局（${all.size - good.size}）`);
  let bare = 0;
  let long = 0;
  const thin = [];
  const off = [];
  for (const n of all.values()) {
    if (done(n.s)) continue;
    const h = has(n.s);
    const tasks = L.openTasks(h, now(n.s));
    if (!tasks.length || tasks.some((t) => t.hint.length !== 3 || t.hint.some((x) => !x || /undefined|NaN/.test(x)))) bare++;
    if (tasks.some((t) => t.hint.some((x) => x.length > 60))) long++;
    // 三条线：火珠→玉鸟、齿轮→滑板→金钉、画片→满月→护心镜。还剩两条以上，就至少两处能动手
    const left = [['zhu8', 'niao8'], ['chi8', 'ding8'], ['yue8', 'jing8']].filter((c) => c.some((p) => !h(L.fixed(p)))).length;
    if (h(L.L8_FLAG.key) && left >= 2 && (tasks.length < 2 || n.next.length < 2)) thin.push(n.path.join('、'));
    // 提示说的事和真能做的事对得上：手头能做的件数一样多（木心那一步并在「动铜人」里）
    if (tasks.length !== moves(n.s).length) off.push(`${n.path.at(-1)}：${tasks.map((t) => t.id)} ／ ${moves(n.s).map((m) => m[0])}`);
  }
  ok(!bare, `每一步都有三档提示（缺 ${bare}）`);
  ok(!long, `提示一句不超过六十个字（超的 ${long}）`);
  ok(!thin.length, `三条线还剩两条以上的时候，至少两处能动手${thin.length ? `，不够的：${thin.slice(0, 3).join(' ｜ ')}` : ''}`);
  ok(!off.length, `提示里的每一件都做得了，做得了的每一件都有提示${off.length ? `，对不上的 ${off.length}：${off.slice(0, 3).join(' ｜ ')}` : ''}`);
  // 第一次点空座只说缺口；提示前两档也不点名，第三档才说是哪件器物、怎么动它
  const names = L.PARTS.flatMap((p) => [L.SEATS[p].home, L.SEATS[p].name]);
  const tells = (x) => names.filter((n) => x.includes(n));
  const early = L.PARTS.filter((p) => tells(L.SEATS[p].miss).length);
  ok(!early.length, `空手点空座，只说缺口长什么样，不说缺的是哪件${early.length ? `：${early}` : ''}`);
  const loud = new Set();
  const mute = new Set();
  for (const n of all.values())
    for (const t of L.openTasks(has(n.s), now(n.s)))
      if (t.id.startsWith('act-')) {
        const p = t.id.slice(4);
        if (t.hint.slice(0, 2).some((x) => x.includes(L.SEATS[p].home) || x.includes(L.SEATS[p].name))) loud.add(p);
        if (!t.hint[2].includes(L.SEATS[p].home)) mute.add(p);
      }
  ok(!loud.size && !mute.size, `是谁家的：提示前两档不点名，第三档点名${loud.size + mute.size ? `，不对的：${[...loud, ...mute]}` : ''}`);
  // 开局三座敞着，另外三座各由前头一件带开
  const h0 = (k) => k === L.L8_FLAG.start || k === L.L8_FLAG.key;
  ok(L.PARTS.filter((p) => L.seatOpen(p, h0)).join() === 'zhu8,chi8,yue8' && !L.PARTS.some((p) => L.seatOpen(p, has(start()))), '匣子升起来以前一座也不露；升起来敞着三座：火珠、齿轮、画片');
  const by = (k) => (f) => h0(f) || f === k;
  ok(L.seatOpen('niao8', by(L.fixed('zhu8'))) && L.seatOpen('ding8', by(L.L8_FLAG.gear)) && L.seatOpen('jing8', by(L.L8_FLAG.moon)), '火珠带开玉鸟座，齿轮转到头带开金钉座，满月到窗口带开护心镜座');
}

// ---- 二、角度
{
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  ok(L.home0(12 - 1e-6) && L.home0(-11) && !L.home0(12) && L.home0(371), `正负 ${L.SNAP} 度以内算对准`);
  let mono = true;
  for (let a = -179; a < 180; a += 0.5) if (L.pull(a) < L.pull(a - 0.5) - 1e-9) mono = false;
  ok(mono && near(L.pull(0), 0) && near(L.pull(30), 30) && Math.abs(L.pull(11.99)) < 12, '吸住的那一段接得上，不跳、不倒退');
  ok(near(L.wrapDeg(540), 180) && near(L.wrapDeg(-190), 170), '角度收进正负 180');
}

// ---- 三、存档
{
  const m = L.migrateL8({ l7_finale: true, l8_start: true, l8_xin: true, l8_pose: [6, 6, 1], l8_nights: 2 }, ['lens']);
  ok(m && m.flags.l8_start && m.flags.l7_finale && !m.flags.l8_xin && !('l8_pose' in m.flags) && m.items.join() === 'lens,muxin', '旧版做到一半：从这一关开头做起，镜子、木心都还在手里');
  const f = L.migrateL8({ l8_start: true, l8_xin: true, l8_zhao: true, l8_di: true, l8_feng: true }, []);
  ok(f && !f.flags.l8_feng && f.items.length === 2, '旧版封了匣没点灯：也从这一关开头做起');
  const d = L.migrateL8({ l8_start: true, l8_zhao: true, l8_di: true, l8_feng: true, l8_finale: true }, []);
  ok(d && Object.keys(L.L8_ALL).every((k) => k in d.flags) && !d.flags.l8_zhao && d.items.length === 0, '旧版通了关：补齐全部记录，仍算通关');
  ok(L.migrateL8(d.flags, d.items) === null && L.migrateL8({ l8_start: true }, ['lens', 'muxin']) === null && L.migrateL8({ l7_finale: true }, ['lens', 'muxin']) === null, '换过一次就不再换；新开局、没到这一关的不动');
  const h = (fs) => (k) => fs.includes(k);
  const get = (o) => (k, d0) => (k in o ? o[k] : d0);
  ok(L.readNow(h(['l8_on_chi8']), get({ l8_gear_at: 'x' })).gear === 0 && L.readNow(h(['l8_on_chi8']), get({ l8_gear_at: 0.7 })).gear === 0.7 && L.readNow(h(['l8_on_chi8']), get({ l8_gear_at: -0.7 })).gear === -0.7 && L.readNow(h(['l8_on_chi8', 'l8_gear']), get({ l8_gear_at: -1.25 })).gear === -L.GEAR_TURNS && L.readNow(h(['l8_on_chi8', 'l8_gear']), get({})).gear === L.GEAR_TURNS, '齿轮的存值验过再用；往哪边转都记得住');
  ok(L.readNow(h(['l8_lens']), get({ l8_sky_at: 12 })).sky === 12 && L.readNow(h(['l8_lens']), get({ l8_sky_at: 'x' })).sky === L.SKY_START && L.readNow(h(['l8_lens', 'l8_star']), get({ l8_sky_at: 12 })).sky === 0, '星图转到一半的角度存得住；存坏了从歪着的地方重来；对上了就停在正处');
  const s8 = L.migrateL8({ l8_start: true, l8_key: true, l8_lens: true, l8_show: true }, []);
  ok(s8 && s8.flags.l8_star && s8.flags.l8_show && L.migrateL8(s8.flags, s8.items) === null, '看过满屋一起动的旧档：算星已经对上，接着往下走');
  ok(L.readNow(h(['l8_on_yue8']), get({ l8_moon_at: 999 })).moon === L.MOON_START && L.readNow(h(['l8_on_jing8', 'l8_lock']), get({ l8_lock_at: 90 })).lock === 0, '圆盘、护心镜的存值也验');
}

// ---- 四、和别处对得上
{
  const read = (p) => readFileSync(new URL(`../../../src/game/${p}`, import.meta.url), 'utf8');
  const drawn = read('sky.ts').match(/east \* (\d+) \* GU\), (\d+) \* GU/);
  ok(T.GUEST8.ru === +drawn[1] && T.GUEST8.quji === +drawn[2], '客星和第二、六关说的是同一颗：入角三度、去极百一度');
  const items = ['level2/parts2.ts', 'level3/parts3.ts', 'level4/parts4.ts', 'level5/parts5.ts', 'level6/parts6.ts', 'level7/items7.ts'].map(read).join('');
  // 齿轮有大有小，第四关叫「用剩的齿轮」，到了这一关按 LEFT.g 叫「小齿轮」「大齿轮」：都带着「齿轮」两个字
  const named = L.PARTS.filter((p) => new RegExp(`id: '${p}',\\s*name: '[^']*${L.SEATS[p].name}'`).test(items));
  ok(named.length === 6, `六件信物的名字和物品栏里的对得上${named.length < 6 ? `，对不上的：${L.PARTS.filter((p) => !named.includes(p)).join('、')}` : ''}`);
  const m = T.moonAltAz(0);
  ok(Math.abs(m.az - 180) < 1e-6 && Math.abs(m.alt - 75.2) < 0.5, `夜半的满月在正南、高 ${m.alt.toFixed(0)} 度，照得进匣顶的镜子`);
}

// ---- 五、最后一手：藻顶的光点和铜钉只有一个角度全对得上。用的就是游戏里那片天
{
  registerHooks({
    resolve(spec, ctx, next) {
      try {
        return next(spec, ctx);
      } catch (e) {
        if (/^\.{1,2}\//.test(spec)) return next(`${spec}.ts`, ctx);
        throw e;
      }
    },
  });
  // 画贴图要的画布，这里用不着，给一块什么都吞的
  const blank = () => new Proxy(() => {}, { get: (_t, k) => (k === 'getImageData' ? (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'measureText' ? () => ({ width: 10 }) : typeof k === 'symbol' ? undefined : blank()), set: () => true, apply: () => blank() });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: blank }) };
  const { buildSky } = await import('../../../src/game/sky.ts');
  const { DOME_S } = await import('../../../src/game/level8/sky8.ts');
  const ch = T.chartOfSky(buildSky());
  const nails = ch.stars.filter((s) => !s.guest).map((s) => [s.x * DOME_S, s.z * DOME_S]);
  const LIT = 0.14; // 光点离钉这么近，钉才算亮（sky8.ts）
  const hits = (deg) => T.offNail(nails, (deg * Math.PI) / 180).filter((d) => d < LIT).length / nails.length;
  const rest = [];
  for (let a = -179.5; a <= 180; a += 0.5) if (Math.abs(a) > 3) rest.push([hits(a), a]);
  const most = (list) => list.reduce((x, y) => (y[0] > x[0] ? y : x));
  const pct = (v) => `${(v * 100).toFixed(0)}%`;
  const [hi, where] = most(rest);
  ok(hits(0) === 1 && hi < 0.8, `${nails.length} 颗铜钉，只有一个角度全压得住；差出 3 度以上，最多压住 ${pct(hi)}（在 ${where} 度）`);
  const far = most(rest.filter(([, a]) => Math.abs(a) > L.SKY_SNAP));
  ok(far[0] < 0.1, `吸住的 ${L.SKY_SNAP} 度以外没有第二处看着像对上了：最多 ${pct(far[0])}（在 ${far[1]} 度）`);
  // 起手错开一百度以上，要找一找；两边都走得到，哪边路上都没有假的
  const way = [rest.filter(([, a]) => a > L.SKY_SNAP && a < L.SKY_START), rest.filter(([, a]) => a < -L.SKY_SNAP || a > L.SKY_START)].map((x) => most(x)[0]);
  ok(L.SKY_START >= 100 && L.SKY_START <= 130 && hits(L.SKY_START) < 0.02 && Math.max(...way) < 0.1, `刚打上去错开 ${L.SKY_START} 度，压着钉的只有 ${pct(hits(L.SKY_START))}；近的那边路上最多 ${pct(way[0])}，远的那边最多 ${pct(way[1])}`);
  // 只会点的人：一步比吸得住的那一段窄，从哪儿起、往哪边点，都不会从上头跨过去
  const taps = (from, dir) => {
    let [a, n] = [from, 0];
    while (!L.home0(a, L.SKY_SNAP) && n < 40) (a = L.wrapDeg(a + dir * L.SKY_STEP)), n++;
    return n;
  };
  const worst = Math.max(...Array.from({ length: 720 }, (_, i) => Math.max(taps(i / 2 - 180, 1), taps(i / 2 - 180, -1))));
  ok(L.SKY_STEP < 2 * L.SKY_SNAP && worst < 40, `只用点的：起手往近的那边 ${taps(L.SKY_START, -1)} 下，往远的那边 ${taps(L.SKY_START, 1)} 下；从哪儿起最多 ${worst} 下`);
  const g = [ch.guest.x * DOME_S, ch.guest.z * DOME_S];
  const lone = Math.min(...nails.map(([x, z]) => Math.hypot(x - g[0], z - g[1])));
  ok(lone > 3 * LIT, `对上以后客星底下没有钉：最近的一颗在 ${lone.toFixed(2)} 以外`);
}

// ---- 六、星图：拿一片假天验 chartFromDirs
{
  const D2R = Math.PI / 180;
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const rot = (v, ax, a) => T.add(T.add([v[0] * Math.cos(a), v[1] * Math.cos(a), v[2] * Math.cos(a)], cross(ax, v), Math.sin(a)), ax, T.dot(ax, v) * (1 - Math.cos(a)));
  const pole = T.azDir(0, 34.8);
  const some = T.azDir(120, 10);
  const ref = T.norm(cross(pole, some));
  const at = (ruDeg, quji) => rot(rot(pole, ref, quji * T.GU), pole, -ruDeg * T.GU);
  const ch = T.chartFromDirs({
    pole,
    figures: [
      { name: '角', stars: [at(0, 97)], links: [], color: 0xffffff },
      { name: '亢', stars: [at(12, 95)], links: [], color: 0xffffff },
      { name: '北斗', stars: [at(20, 30), at(30, 32)], links: [[0, 1]], color: 0xffffff },
    ],
    guest: at(3, 101),
  });
  ok(Math.abs(ch.guest.quji - 101) < 0.01 && Math.abs(Math.min(ch.guest.ru, 365.25 - ch.guest.ru) - 3) < 0.01, `客星换回来是入角 ${ch.guest.ru.toFixed(2)} 度、去极 ${ch.guest.quji.toFixed(2)} 度`);
  ok(Math.abs(Math.hypot(ch.guest.x, ch.guest.z) - T.chartR(101)) < 1e-6, '离中心的远近照去极度等比');
  ok(ch.jiao.x < 0 && Math.abs(ch.jiao.z) < 1e-6, '角宿摆在 −X（青龙面）');
  void D2R;
}
