import * as THREE from 'three';
import { Sfx } from './engine/audio';
import { Input } from './engine/interact';
import { Rig } from './engine/rig';
import { Stage } from './engine/stage';
import { tween } from './engine/tween';
import { buildBody, fitL1Views, makeFaces, makeViews, Seals } from './game/box';
import { State, type Ctx, type FaceId } from './game/ctx';
import { Inventory } from './game/inventory';
import { fontsReady, LensLayer, loadTextures, makeMats } from './game/mats';
import { buildBack } from './game/puzzles/back';
import { buildFront } from './game/puzzles/front';
import { buildLeft } from './game/puzzles/left';
import { buildRight } from './game/puzzles/right';
import { buildTop } from './game/puzzles/top';
import { buildLevel2, hints2 } from './game/level2/level2';
import { buildLevel3, hints3 } from './game/level3/level3';
import { buildLevel4, hints4 } from './game/level4/level4';
import { buildLevel5, hints5 } from './game/level5/level5';
import { buildLevel6, hints6 } from './game/level6/level6';
import { buildLevel7, hints7 } from './game/level7/level7';
import { buildLevel8, hints8 } from './game/level8/level8';
import { ITEMS } from './game/items';
import { LEVELS, levelParam, writeLevelSave } from './game/levelSaves';
import { GEAR_START, KEY_TARGET, trainSolvable, type PegId } from './game/puzzles/logic';
import { buildRoom } from './game/room';
import { installDev } from './dev';
import { Hud, mutedPref, ZOOM_WORD } from './ui/hud';

const AUTOSTART = 'xuanji-autostart';
/** sessionStorage 在浏览器禁用站点数据时一碰就抛错：包起来，失败就当没有 */
const session = {
  take(k: string): boolean {
    try {
      const v = sessionStorage.getItem(k) === '1';
      sessionStorage.removeItem(k);
      return v;
    } catch {
      return false;
    }
  },
  put(k: string): void {
    try {
      sessionStorage.setItem(k, '1');
    } catch {
      /* 重开后就多看一次标题页 */
    }
  },
};

function hints(ctx: Ctx): string[] {
  const s = ctx.state;
  const has = (id: string) => ctx.inv.has(id);
  if (!s.has('got_letter')) return ['案头右侧压着一封信，先读读看。', '在总览视角下，单击镇纸下面的那张纸。'];
  if (!s.has('drawer_open')) {
    // 两枚铜闩都拨开了，只差旋钮：别再说「被锁着」「把铜闩拨开」
    if (s.has('bolt_0') && s.has('bolt_1')) return ['朱雀面下方抽屉两侧的铜闩都拨开了。', '转动抽屉正中的旋钮。'];
    return ['单击匣子的正面（朱雀面）凑近看：下方有一只抽屉，被什么锁着。', '抽屉两侧各有一枚横着的铜闩，把它们向外拨开。', '两枚铜闩都拨开之后，转动抽屉正中的旋钮。'];
  }
  if (!s.has('got_lens')) return ['抽屉里躺着一面铜镜，拿起来。'];
  if (!s.has('seal_left'))
    return ['师父信里说「当以镜照之」。举起透光镜（右下角镜钮），再把那封信取出来重读一遍。', '信里有四个字在镜下会发亮：斗、转、星、移。', '绕到匣子左侧（青龙面），把四字转轮锁拨成「斗转星移」。'];
  if (!s.has('got_crank') || !s.has('got_gear')) {
    const left = [!s.has('got_crank') && '一柄曲柄', !s.has('got_gear') && '一枚小齿轮'].filter(Boolean);
    return [left.length === 2 ? '青龙门开了，龛里有两样东西。单击圆龛凑近，把它们都取走。' : `青龙龛里还剩${left[0]}，取走它。`];
  }
  if (!s.has('seal_right')) {
    // 提示写的是从开局走的路；轮子已经挪乱了，就先请玩家按「复」钮回到开局
    const g = s.get<Record<'L' | 'M' | 'S', PegId | null>>('gears', GEAR_START);
    const fresh = g.L === GEAR_START.L && g.M === GEAR_START.M && g.S === null;
    const reset = trainSolvable(g)
      ? '（轮子挪乱了，随时可以按铜板右下角的「复」钮，让它们回到开局的位置。）'
      : '眼下三枚轮子互相顶死了。先按铜板右下角的「复」钮：大轮、中轮退回原位，小齿轮落回手里。';
    return [
      '右侧（白虎面）是一组轮系：左下是带方孔的主动轮，右边那枚连着白虎门的是从动轮。力要一齿一齿地传过去。',
      fresh ? '眼下大轮（最大那枚）和中轮摆成了一条走不通的岔路。先把中轮拖到左上角的闲桩上，腾出地方。' : `${reset}开局时大轮（最大那枚）和中轮摆成一条走不通的岔路：先把中轮拖到左上角的闲桩上，腾出地方。`,
      `${fresh ? '' : '从开局起：'}大轮拖到主动轮右上方的桩；中轮拖到右边从动轮左上方的桩；小齿轮（先在物品栏选中）补在两者之间靠下的那根桩。`,
      // 曲柄可能早就插上试摇过了：物品栏里已经没有它
      s.has('crank_in') ? '轮系接通后，拖着方孔上的曲柄绕圈摇。' : '轮系接通后，在物品栏选中曲柄，点左下的方孔装上，再拖着柄绕圈摇。',
    ];
  }
  if (!s.has('got_key') || !s.has('got_jadeA')) {
    const left = [!s.has('got_key') && '一把钥匙', !s.has('got_jadeA') && '半块玉'].filter(Boolean);
    return [left.length === 2 ? '白虎龛里有一把钥匙和半块玉，都取走。' : `白虎龛里还剩${left[0]}，取走它。`];
  }
  if (!s.has('seal_back'))
    return ['背面（玄武面）的龟甲还没接通。点按龟甲，每点一下转一格。', '让金色的蛇纹从左边的玄武门一路接到右边的蛇睛。接通的甲片会亮起来。', '一种走法：从西片进，经西北、东北，折回中片，再走西南、东南，由东片出。'];
  if (!s.has('got_jadeB')) return ['玄武龛里有另外半块玉。'];
  if (!s.has('seal_front')) {
    const keyOk = ctx.inv.keyTeeth.every((h, i) => h === KEY_TARGET[i]);
    if (keyOk) return ['星钥的齿已经调对了。', '在物品栏选中星钥，点朱雀面右上的钥孔。'];
    return [
      '朱雀面右上有个钥孔，你手里有星钥——可钥齿的长短不对。',
      '举起透光镜，单击钥孔凑近看：镜中会照出锁里的机括，那就是钥匙该有的齿形。',
      '在物品栏点两次星钥拿到眼前，逐个点按钥齿。从钥柄到钥尖依次是：次长、最短、最长、次短。',
      '调好之后选中星钥，点钥孔。',
    ];
  }
  // 朱雀龛的笺是天盘的线索，可它不该挡住后面的提示：没拿就在第一档前面提一句
  const withNote = (h: string[]) => (s.has('got_note3') ? h : [`朱雀龛里还有最后一张笺，先取来读读。${h[0]}`, ...h.slice(1)]);
  if (has('jadeA') && has('jadeB')) return withNote(['两半玉珏的断口似乎对得上。', '在物品栏里先点其中一半，再点另一半。']);
  if (!s.has('rings_top'))
    return withNote([
      '四象归位，匣顶的三环已经松开。单击匣顶俯看。',
      '举起透光镜看匣顶：三环上各有一段星线，转动三环，把它们拼回一幅完整的北斗。',
      '中、外两环看镜下发光的星名：字摆正了，那一环就对了。最内一环没有字，看斗口两星的连线：要直指中心的北辰。',
    ]);
  if (!s.has('finale')) return withNote(['天心的卡榫松开了。在物品栏选中玉璧，点匣顶正中的凹槽。']);
  return [];
}

/** 地址栏换成去掉某个参数的样子（不刷新）；?play&mute 这类空值参数照原样写回，不变成 play=&mute= */
function dropParam(params: URLSearchParams, k: string): void {
  params.delete(k);
  const q = [...params].map(([key, v]) => (v ? `${key}=${encodeURIComponent(v)}` : key)).join('&');
  history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  // ?level=N：测试用选关（标题页的选关钮也是带上它重新载入）。
  // 先把存档写成「上一关刚通关」，再照常启动、走游戏自己的进关路径（见 levelSaves.ts）；
  // 参数用一次就从地址栏摘掉，之后刷新就是正常读档，不会每次都把进度冲掉
  const jump = levelParam(params.get('level'));
  if (params.has('level')) dropParam(params, 'level');
  if (jump) writeLevelSave(jump);
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const stage = new Stage(canvas);
  const rig = new Rig(stage.camera);
  const input = new Input(stage, rig);
  const sfx = new Sfx();
  const hud = new Hud();
  const state = new State();
  const hasSave = state.load();
  // ?mute：开局就静音（自动化验收反复刷新页面时不出声）；上次关了声音的，这次也还关着
  if (params.has('mute') || mutedPref()) {
    sfx.setMuted(true);
    hud.setMuted(true);
  }
  // 物品表里已经没有的物品（改版删掉的）不进物品栏，免得读档崩
  state.items = state.items.filter((id) => id in ITEMS);

  const [tex] = await Promise.all([loadTextures((k) => hud.setLoading(k * 0.9)), fontsReady()]);
  const mats = makeMats(tex);

  const ctx = {
    stage,
    rig,
    input,
    sfx,
    hud,
    state,
    mats,
    lens: new LensLayer(),
    box: new THREE.Group(),
    faces: {} as Record<FaceId, THREE.Group>,
    restoring: true,
    lensOn: false,
  } as Ctx;
  stage.scene.add(ctx.box);
  ctx.inv = new Inventory(ctx);
  ctx.seals = new Seals(ctx);

  makeFaces(ctx);
  buildBody(ctx);
  ctx.box.updateWorldMatrix(true, true);
  makeViews(ctx);
  const room = buildRoom(ctx);
  buildFront(ctx);
  buildLeft(ctx);
  buildRight(ctx);
  buildBack(ctx);
  buildTop(ctx, room);
  buildLevel2(ctx, room);
  buildLevel3(ctx, room);
  buildLevel4(ctx, room);
  buildLevel5(ctx, room);
  buildLevel6(ctx, room);
  buildLevel7(ctx, room);
  buildLevel8(ctx, room);
  if (ctx.seals.count() === 4) ctx.seals.onAll?.(true);
  ctx.restoring = false;
  // 第一关的机位按屏幕宽窄重新构图（竖屏手机）；stage 自己的 resize 先跑，相机视角已是新的
  fitL1Views(ctx);
  window.addEventListener('resize', () => fitL1Views(ctx));

  // ---- 界面接线 ----
  rig.onChange.push((v) => {
    hud.setView(v.label, v.parent !== null);
  });
  hud.onBack = () => rig.back();
  // 过场、补间里锁着输入：退后钮、镜钮和 Esc、右键一样不响应（终章的镜头不会被拉走）
  hud.canAct = () => !input.locked;
  hud.onItem = (id) => ctx.inv.click(id);
  hud.onHint = () => (state.has('l8_start') ? hints8(ctx) : state.has('l7_start') ? hints7(ctx) : state.has('l6_start') ? hints6(ctx) : state.has('l5_start') ? hints5(ctx) : state.has('l4_start') ? hints4(ctx) : state.has('l3_start') ? hints3(ctx) : state.has('l2_start') ? hints2(ctx) : hints(ctx));
  hud.onMute = (m) => sfx.setMuted(m);
  hud.onRestart = () => {
    State.clear();
    session.put(AUTOSTART);
    location.reload();
  };
  hud.onLens = () => {
    // 第八关：镜子放在托上、或者封回了匣里，手里就没有镜子可举
    if (!state.has('got_lens') || (state.has('l8_start') && !ctx.inv.has('lens'))) return;
    ctx.lensOn = !ctx.lensOn;
    const on = ctx.lensOn;
    hud.setLens(true, on);
    sfx.lens(on);
    const from = ctx.lens.amount;
    void tween(0.55, (k) => {
      const v = from + ((on ? 1 : 0) - from) * k;
      ctx.lens.set(v);
      stage.grade.uniforms.uLens.value = v;
      stage.bloom.strength = 0.5 + v * 0.35;
    });
  };
  hud.setLens(state.has('got_lens'), false);
  ctx.inv.refresh();

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    // 按住不放会连发：镜面一闪一闪
    if (e.repeat) return;
    // 标题页、过场、通关后的常驻状态里，镜钮和提示都收着：空格、H 也不该响
    const idle = onTitle || input.locked || !hud.chromeShown;
    if (e.code === 'Space') {
      if (!idle) hud.onLens?.();
    } else if (e.code === 'Escape') {
      if (hud.closeNote()) return;
      if (ctx.inv.isExamining) ctx.inv.closeExamine();
      else if (!input.locked) rig.back();
    } else if (e.code === 'KeyH') {
      if (!idle) hud.toggleHint();
    }
  });

  // ---- 开场 ----
  rig.add({ id: 'intro', parent: null, target: new THREE.Vector3(0, 1.6, 0), yaw: -0.9, pitch: 0.16, dist: 15.5, yawRange: Infinity, pitchMin: 0.1, pitchMax: 1.2, distMin: 8, distMax: 16 });
  // 每一关通关后停在它的终幕里；进了下一关就又是一局在玩的游戏
  const l2 = state.has('l2_start');
  const l3 = state.has('l3_start');
  const l4 = state.has('l4_start');
  const l5 = state.has('l5_start');
  const l6 = state.has('l6_start');
  const l7 = state.has('l7_start');
  const l8 = state.has('l8_start');
  const ended =
    (state.has('finale') && !l2) ||
    (state.has('l2_finale') && !l3) ||
    (state.has('l3_finale') && !l4) ||
    (state.has('l4_finale') && !l5 && !l6) ||
    (state.has('l5_finale') && !l6) ||
    (state.has('l6_finale') && !l7) ||
    (state.has('l7_finale') && !l8) ||
    state.has('l8_finale');
  const home = l8 ? 'an8' : l7 ? (state.has('l7_hehui') ? 'ren7' : 'hall7') : l6 ? 'hall6' : l5 ? 'an5' : l4 ? (state.has('l4_lu') && !state.has('l4_finale') ? 'dock4' : 'yard4') : l3 ? 'desk3' : l2 ? 'armil' : 'overview';
  if (!ended) rig.snap(hasSave ? home : 'intro');
  let onTitle = true;
  stage.onUpdate((dt, t) => {
    if (onTitle) rig.orbit(-dt * 7, 0);
    rig.update(dt, t);
  });
  input.locked = true;
  stage.start();
  hud.setChrome(false);
  hud.setLoading(1);

  // 调试/自动化测试用的把手：?play 跳过标题与开场
  const debug = params.has('play');
  const step = (n = 1, dt = 1 / 30) => {
    for (let i = 0; i < n; i++) stage.step(dt);
  };
  const run = async (sec: number) => {
    for (let i = 0; i < sec * 30; i++) {
      stage.step(1 / 30);
      await Promise.resolve();
    }
  };
  (window as any).__xj = {
    ctx,
    THREE,
    step,
    // 验收工具（存档夹具、操作成本、合成手势）只在 ?play 下装
    ...(debug ? installDev(ctx, run) : {}),
    /** 切机位并把过渡动画跑完 */
    go: async (id: string) => {
      const p = rig.go(id, 0.2);
      step(12);
      await p;
      step(20);
      return rig.current.id;
    },
    /** 推进 sec 秒的游戏时间，中途让出微任务，好让 await 链往下走 */
    run,
  };

  // 选关跳进来的也不再停在标题页
  const auto = session.take(AUTOSTART) || debug || jump !== null;
  if (auto) {
    document.getElementById('title')?.remove();
  } else {
    // 选关钮只在开发版（npm run dev）或带 ?select 时摆出来；公开版默认没有
    const pick =
      import.meta.env.DEV || params.has('select')
        ? LEVELS.map((l) => ({
            label: l.label,
            name: l.name,
            go: () => {
              const u = new URL(location.href);
              u.searchParams.set('level', String(l.n));
              location.replace(u);
            },
          }))
        : undefined;
    const mode = await hud.title(hasSave, pick);
    if (mode === 'new' && hasSave) {
      State.clear();
      session.put(AUTOSTART);
      location.reload();
      return;
    }
  }
  onTitle = false;
  sfx.init();
  sfx.wakeOnGesture();
  sfx.startAmbience();
  if (ended) {
    input.locked = false;
    // 选关：存档停在上一关的终幕，这里替玩家点一下「下一关」
    if (jump === 2) ctx.startL2?.();
    else if (jump === 3) ctx.startL3?.();
    else if (jump === 4) ctx.startL4?.();
    else if (jump === 5) ctx.startL5?.();
    else if (jump === 6) ctx.startL6?.();
    else if (jump === 7) ctx.startL7?.();
    else if (jump === 8) ctx.startL8?.();
    return;
  }
  hud.setChrome(true);
  if (debug) {
    rig.snap(home);
    input.locked = false;
  } else if (!hasSave) {
    hud.say('师父走后的第七日，这只匣子送到了你的案头。', 5);
    await rig.go('overview', 4.5);
    input.locked = false;
    hud.say(`拖动环视，${ZOOM_WORD}；单击匣面凑近细看。案头还压着一封信。`, 8);
  } else {
    input.locked = false;
    hud.say(l8 ? '书斋入夜，匣子还在案上，等着你。' : l7 ? '机关铜人立在西窗下，等着你。' : l6 ? '钟磬架立在北墙下，等着你。' : l5 ? '南窗下的镜案，等着你。' : l4 ? '指南车停在窗下的矮榻上，等着你。' : l3 ? '条案上的水运仪象台小样，等着你。' : l2 ? '浑仪立在案旁，等着你。' : '匣子还在案上，等着你。', 3);
  }
}

void boot();
