import { CHAPTERS, chapterOf, complete, recordOf } from './game/chapters';
import { applyPreferences, Folio } from './ui/folio';
import * as THREE from 'three';
import { Sfx } from './engine/audio';
import { Input } from './engine/interact';
import { Rig } from './engine/rig';
import { Stage } from './engine/stage';
import { tween } from './engine/tween';
import { buildBody, fitL1Views, makeFaces, makeViews, Seals } from './game/box';
import { State, replay, enterReplay, type Ctx, type FaceId } from './game/ctx';
import { Inventory } from './game/inventory';
import { fontsReady, LensLayer, loadTextures, makeMats } from './game/mats';
import { buildBack } from './game/puzzles/back';
import { buildFront } from './game/puzzles/front';
import { buildLeft } from './game/puzzles/left';
import { buildRight } from './game/puzzles/right';
import { buildTop } from './game/puzzles/top';
import { buildLevel2, hints2 } from './game/level2/level2';
import { preloadArmillary } from './game/level2/tex2';
import { prepareChapterTextures } from './game/chapterTextures';
import { buildLevel3, hints3 } from './game/level3/level3';
import { buildLevel4, hints4 } from './game/level4/level4';
import { buildLevel5, hints5 } from './game/level5/level5';
import { buildLevel6, hints6 } from './game/level6/level6';
import { buildLevel7, hints7 } from './game/level7/level7';
import { homeL7 } from './game/level7/logic';
import { buildLevel8, hints8 } from './game/level8/level8';
import { ITEMS } from './game/items';
import { LEVELS, levelParam, writeLevelSave } from './game/levelSaves';
import { GEAR_START, KEY_TARGET, RING_START, ringsLit, trainSolvable, type PegId } from './game/puzzles/logic';
import { buildRoom } from './game/room';
import { installDev, showFrameRate } from './dev';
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
  // 玩家眼下在哪一面：近观算它所属的那一面；总览、案头不算哪一面。
  // 人在哪一面、那一面又有眼下做得了的事，就先说这一面的；没有，才按开局走下来的顺序说
  // （2026-12-12 冷玩：人在匣顶转了三十下环，提示却说玉珏；人已在匣顶，第一档还说「单击匣顶俯看」）
  let here = ctx.rig.current.id;
  for (let v = ctx.rig.views.get(here); v?.parent && v.parent !== 'overview'; v = ctx.rig.views.get(v.parent)) here = v.parent;
  type Part = () => string[] | null;

  const letter: Part = () => (s.has('got_letter') ? null : ['案头右侧压着一封信，先读读看。', '在总览视角下，单击镇纸下面的那张纸。']);
  const drawer: Part = () => {
    if (s.has('drawer_open')) return null;
    // 两枚铜闩都拨开了，只差旋钮：别再说「被锁着」「把铜闩拨开」
    if (s.has('bolt_0') && s.has('bolt_1')) return ['朱雀面下方抽屉两侧的铜闩都拨开了。', '转动抽屉正中的旋钮。'];
    return [here === 'front' ? '朱雀面下方有一只抽屉，被什么锁着。' : '单击匣子的正面（朱雀面）凑近看：下方有一只抽屉，被什么锁着。', '抽屉两侧各有一枚横着的铜闩，把它们向外拨开。', '两枚铜闩都拨开之后，转动抽屉正中的旋钮。'];
  };
  const lens: Part = () => (!s.has('drawer_open') || s.has('got_lens') ? null : ['抽屉里躺着一面铜镜，拿起来。']);
  const lock: Part = () =>
    s.has('seal_left')
      ? null
      : [
          '师父信里说「当以镜照之」。举起透光镜（右下角镜钮），再把那封信取出来重读一遍。',
          '信里有四个字在镜下会发亮：斗、转、星、移。',
          here === 'left' ? '把这一面的四字转轮锁拨成「斗转星移」。' : '绕到匣子左侧（青龙面），把四字转轮锁拨成「斗转星移」。',
        ];
  const leftNiche: Part = () => {
    if (!s.has('seal_left') || (s.has('got_crank') && s.has('got_gear'))) return null;
    const left = [!s.has('got_crank') && '一柄曲柄', !s.has('got_gear') && '一枚小齿轮'].filter(Boolean);
    return [left.length === 2 ? '青龙门开了，龛里有两样东西。单击圆龛凑近，把它们都取走。' : `青龙龛里还剩${left[0]}，取走它。`];
  };
  const gears: Part = () => {
    if (s.has('seal_right')) return null;
    // 提示写的是从开局走的路；轮子已经挪乱了，就先请玩家按复位钮回到开局
    const g = s.get<Record<'L' | 'M' | 'S', PegId | null>>('gears', GEAR_START);
    const fresh = g.L === GEAR_START.L && g.M === GEAR_START.M && g.S === null;
    const reset = trainSolvable(g)
      ? '（轮子挪乱了，随时可以按铜板右下角带回转箭头的圆钮，让它们回到开局的位置。）'
      : '眼下三枚轮子互相顶死了。先按铜板右下角带回转箭头的圆钮：大轮、中轮退回原位，小齿轮落回手里。';
    return [
      '右侧（白虎面）是一组轮系：左下是带方孔的主动轮，右边那枚连着白虎门的是从动轮。力要一齿一齿地传过去。',
      fresh ? '眼下大轮（最大那枚）和中轮摆成了一条走不通的岔路。先把中轮拖到左上角的闲桩上，腾出地方。' : `${reset}开局时大轮（最大那枚）和中轮摆成一条走不通的岔路：先把中轮拖到左上角的闲桩上，腾出地方。`,
      `${fresh ? '' : '从开局起：'}大轮拖到主动轮右上方的桩；中轮拖到右边从动轮左上方的桩；小齿轮（先在物品栏选中）补在两者之间靠下的那根桩。`,
      // 曲柄可能早就插上试摇过了：物品栏里已经没有它
      s.has('crank_in') ? '轮系接通后，拖着方孔上的曲柄绕圈摇，一直摇到白虎门开到头。' : '轮系接通后，在物品栏选中曲柄，点左下的方孔装上，再拖着柄绕圈摇，一直摇到白虎门开到头。',
    ];
  };
  const rightNiche: Part = () => {
    if (!s.has('seal_right') || (s.has('got_key') && s.has('got_jadeA'))) return null;
    const left = [!s.has('got_key') && '一把钥匙', !s.has('got_jadeA') && '半块玉'].filter(Boolean);
    return [left.length === 2 ? '白虎龛里有一把钥匙和半块玉，都取走。' : `白虎龛里还剩${left[0]}，取走它。`];
  };
  const shell: Part = () =>
    s.has('seal_back') ? null : ['背面（玄武面）的龟甲还没接通。点按龟甲，每点一下转一格。', '让金色的蛇纹从左边的玄武门一路接到右边的圆眼。接通的甲片会亮起来。', '一种走法：从西片进，经西北、东北，折回中片，再走西南、东南，由东片出。'];
  const backNiche: Part = () => (!s.has('seal_back') || s.has('got_jadeB') ? null : ['玄武龛里有另外半块玉。']);
  const key: Part = () => {
    if (s.has('seal_front')) return null;
    const keyOk = ctx.inv.keyTeeth.every((h, i) => h === KEY_TARGET[i]);
    if (keyOk) return ['星钥的齿已经调对了。', '在物品栏选中星钥，点朱雀面右上的钥孔。'];
    return [
      '朱雀面右上有个钥孔，你手里有星钥——可钥齿的长短不对。',
      ctx.rig.current.id === 'keyhole' ? '举起透光镜看这钥孔：镜中会照出锁里的机括，那就是钥匙该有的齿形。' : '举起透光镜，单击钥孔凑近看：镜中会照出锁里的机括，那就是钥匙该有的齿形。',
      '在物品栏点两次星钥拿到眼前，逐个点按钥齿。从钥柄到钥尖依次是：次长、最短、最长、次短。',
      '调好之后选中星钥，点钥孔。',
    ];
  };

  // ---- 四面都开了以后：天盘 → 合璧 → 放进盘心 ----
  const allSeals = ['seal_left', 'seal_right', 'seal_back', 'seal_front'].every((f) => s.has(f));
  // 朱雀龛的笺是天盘的线索，可它不该挡住后面的提示：没拿就在第一档前面提一句
  const withNote = (h: string[]) => (s.has('got_note3') ? h : [`朱雀龛里还有最后一张笺，先取来读读。${h[0]}`, ...h.slice(1)]);
  const rings: Part = () => {
    if (!allSeals || s.has('rings_top')) return null;
    const atTop = here === 'top';
    const h: string[] = [];
    // 人已经在匣顶，就不再说「单击匣顶俯看」；镜已经举着，就不再说「举起透光镜」
    if (!atTop) h.push('匣子四面都开了，匣顶的三道环也松开了。单击匣顶俯看。');
    if (!atTop || !ctx.lensOn) h.push('举起透光镜看匣顶：三道环上各藏着一段星线。');
    h.push('朱雀龛那张笺上画着接好的样子。盘心、盘边各有一颗不动的金星，从它们接起；接上的环会变成金色，锁住。');
    const [a, , c] = ringsLit(s.get<number[]>('ring_steps', RING_START));
    h.push(!a ? '先转最里一环，每点一下转一格：让那段虚线对着盘心的金星。' : !c ? '再转最外一环，每点一下转一格：让它的线头接上盘边那颗金星。' : '最后转中间一环，每点一下转一格：它的两头都有金线等着，对上就成了。');
    return withNote(h);
  };
  // 合璧排在天盘之后：三环才是眼下的难处，玉璧要到星象对正了才用得上
  const jade: Part = () => (allSeals && has('jadeA') && has('jadeB') ? withNote(['两半玉珏的断口似乎对得上。', '在物品栏里先点其中一半，再点另一半。']) : null);
  const place: Part = () => (allSeals && !s.has('finale') ? withNote([here === 'top' ? '盘心的卡榫都退开了。在物品栏选中玉璧，点正中的凹槽。' : '盘心的卡榫都退开了。在物品栏选中玉璧，点匣顶正中的凹槽。']) : null);

  // 眼下这一面上做得了的事（要用的东西已经在手里）先说
  const local: Record<string, Part[]> = {
    front: [drawer, lens, ...(s.has('got_key') ? [key] : [])],
    left: [...(s.has('got_lens') && s.has('got_letter') ? [lock] : []), leftNiche],
    right: [...(s.has('got_crank') && s.has('got_gear') ? [gears] : []), rightNiche],
    back: [shell, backNiche],
    top: [rings],
  };
  const order: Part[] = [letter, drawer, lens, lock, leftNiche, gears, rightNiche, shell, backNiche, key, rings, jade, place];
  for (const part of [...(local[here] ?? []), ...order]) {
    const h = part();
    if (h) return h;
  }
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
  if (jump) {
    enterReplay();
    params.set('replay', '');
  }
  if (params.has('level')) dropParam(params, 'level');
  if (jump) writeLevelSave(jump);
  applyPreferences();
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const stage = new Stage(canvas);
  // ?bg：自动化测试几页同开、帧率很低时把游戏时间补齐（见 Stage.catchUp）
  if (params.has('bg')) stage.catchUp = true;
  const rig = new Rig(stage.camera);
  const input = new Input(stage, rig);
  input.locked = true;
  stage.interacting = () => input.dragging || input.locked || rig.busy;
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

  preloadArmillary();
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
    relics: {},
    restoring: true,
    lensOn: false,
  } as Ctx;
  stage.scene.add(ctx.box);
  ctx.inv = new Inventory(ctx);
  // 手里选着东西、点到画面空处（没有机关也没有机位）：放下。以前选中了就取消不掉，
  // 拿着钥匙想凑近看钥孔只能刷新页面（第一关冷玩）。第八关在它上面再接了一层，见 level8.ts
  input.onBackground = () => {
    const held = ctx.inv.held;
    if (!held) return;
    ctx.inv.drop();
    sfx.tick();
    // 说一声：点到匣上不能点的地方（关着的门、铜牌）也算空处，不说的话像是东西自己没了
    hud.say(`「${ITEMS[held].name}」收回去了。`, 1.8);
  };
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
  // 书斋保留走过的器物。先建到下一处，避免在第一帧就雕完后七关、烘出铜人的漆屏。
  // 读档仍按同样的顺序从头复原，后置回调拿到的都是同一件器物。
  const builders = [buildLevel2, buildLevel3, buildLevel4, buildLevel5, buildLevel6, buildLevel7, buildLevel8];
  let built = 1;
  ctx.prepareRoom = current => {
    const until = Math.min(current + 1, CHAPTERS.length);
    while (built < until) {
      builders[built - 1](ctx, room);
      built++;
    }
    stage.warmRoom(current === 8);
  };
  ctx.prepareRoom(chapterOf(state).n);
  if (ctx.seals.count() === 4 && !state.has('l8_feng')) ctx.seals.onAll?.(true);
  ctx.restoring = false;
  // 第一关的机位按屏幕宽窄重新构图（竖屏手机）；stage 自己的 resize 先跑，相机视角已是新的
  fitL1Views(ctx);
  window.addEventListener('resize', () => fitL1Views(ctx));

  // ---- 界面接线 ----
  rig.onChange.push((v) => {
    hud.setView(v.label, v.parent !== null);
  });
  const folio = new Folio({
    state,
    recent: () => hud.history,
    restart: () => hud.onRestart?.(),
    recenter: () => rig.recenter(),
    resize: () => stage.refreshQuality(),
    finished: () => !hud.chromeShown,
    destination: n => ctx.visit?.(n),
    pause: on => {
      if (on) input.cancel();
      stage.paused = on;
    },
  });
  hud.onPlan = () => folio.open('斋图');
  hud.onJournal = () => {
    if (input.locked || rig.busy || ctx.inv.isExamining || hud.noteOpen) return;
    hud.closeHint();
    folio.open();
  };
  hud.onDrop = () => ctx.inv.drop();
  hud.onUseAt = (id, x, y) => {
    if (rig.busy || ctx.inv.isExamining || hud.noteOpen || !ctx.inv.has(id)) return;
    const surface = document.elementFromPoint(x, y);
    const other = surface?.closest<HTMLElement>('.slot')?.dataset.id;
    if (other && (id === 'jadeA' && other === 'jadeB' || id === 'jadeB' && other === 'jadeA')) {
      ctx.inv.held = id;
      ctx.inv.click(other);
      return;
    }
    if (surface !== canvas) return;
    if (ctx.inv.held !== id) ctx.inv.click(id);
    if (ctx.inv.held !== id || input.useAt(x, y)) return;
    // 离得远、地方是对的：先走过去，东西还在手里，别说「没有合适的落处」（冷玩 2026-12-24）
    if (input.approach(x, y)) hud.say('凑近了。再往要放的地方放一次。', 3);
    else hud.say('这里没有合适的落处。', 2);
  };
  hud.onBack = input.onBack = () => {
    if (hud.closeHint() || hud.closeNote()) return;
    if (ctx.inv.isExamining) return ctx.inv.closeExamine();
    if (!input.locked) rig.back();
  };
  // 过场、补间里锁着输入：退后钮、镜钮和 Esc、右键一样不响应（终章的镜头不会被拉走）
  hud.canAct = () => !input.locked && !stage.paused;
  hud.onItem = (id) => ctx.inv.click(id);
  const hintFor = [hints, hints2, hints3, hints4, hints5, hints6, hints7, hints8];
  hud.onHint = () => hintFor[chapterOf(state).n - 1](ctx);
  hud.onMute = (m) => sfx.setMuted(m);
  hud.onRestart = () => {
    State.clear();
    session.put(AUTOSTART);
    location.reload();
  };
  let lensChange = 0;
  hud.onLens = () => {
    // 第八关：镜子放在托上、或者封回了匣里，手里就没有镜子可举
    if (!ctx.lensOn && (!state.has('got_lens') || !ctx.inv.has('lens'))) return;
    const change = ++lensChange;
    ctx.lensOn = !ctx.lensOn;
    const on = ctx.lensOn;
    hud.setLens(true, on);
    sfx.lens(on);
    const from = ctx.lens.amount;
    void tween(0.42, (k) => {
      if (change !== lensChange) return;
      const v = from + ((on ? 1 : 0) - from) * k;
      ctx.lens.set(v);
      stage.grade.uniforms.uLens.value = v;
      stage.bloom.strength = 0.5 + v * 0.35;
    });
  };
  hud.setLens(ctx.inv.has('lens'), false);
  ctx.inv.refresh();

  // 鼠标按过的按钮不能再吃掉下一次举镜的空格，Tab 到按钮仍可正常键盘操作。
  document.addEventListener('click', e => {
    if (e.detail && document.activeElement instanceof HTMLButtonElement && document.activeElement.contains(e.target as Node)) document.activeElement.blur();
  }, true);
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || onTitle) return;
    if (folio.opened) {
      if ((e.code === 'KeyJ' || e.code === 'Escape') && !e.repeat) {
        e.preventDefault();
        folio.close();
      }
      return; // 原生 dialog 接管 Esc、Tab、空格
    }
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return;
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if ((e.code === 'Space' || e.code === 'Enter') && hud.fastRead()) return;
    if (e.code === 'Escape') {
      if (hud.closeHint() || hud.closeNote()) return;
      if (ctx.inv.isExamining) return ctx.inv.closeExamine();
      if (input.locked) return;
      // 和左上角的「退后」同一件事：手里拿着东西也照样退，退到头了再收起来（冷玩 2026-12-24：要按两次才退）
      if (rig.current.parent) rig.back();
      else ctx.inv.drop();
      return;
    }
    if (input.locked) return;
    if (e.code === 'KeyJ') hud.onJournal?.();
    if (!hud.chromeShown) return;
    if (e.code === 'Space') hud.onLens?.();
    if (e.code === 'KeyH') hud.toggleHint();
  });

  // ---- 开场 ----
  rig.add({ id: 'intro', parent: null, target: new THREE.Vector3(0, 1.6, 0), yaw: -0.9, pitch: 0.16, dist: 15.5, yawRange: Infinity, pitchMin: 0.1, pitchMax: 1.2, distMin: 8, distMax: 16 });
  // 每一关通关后停在它的终幕里；进了下一关就又是一局在玩的游戏
  const chapter = chapterOf(state);
  const ended = complete(state, chapter.n);
  const homes = [
    'overview', 'armil', 'desk3',
    'yard4',
    'an5', 'hall6',
    homeL7((f) => state.has(f)),
    state.has('l8_lens') && !state.has('l8_feng') ? (state.has('l8_show') ? 'xing8' : 'wang8') : 'xia8',
  ];
  const home = homes[chapter.n - 1];
  if (!ended) rig.snap(hasSave ? home : 'intro');
  else hud.setView(rig.current.label, !!rig.current.parent);
  let onTitle = true;
  const compose = () => {
    const w = window.innerWidth, h = window.innerHeight;
    if (onTitle && w > h && w >= 720) stage.camera.setViewOffset(w, h, -0.157 * w, 0, w, h);
    else stage.camera.clearViewOffset();
  };
  compose();
  window.addEventListener('resize', compose);
  stage.afterUpdate = (dt, t) => {
    rig.steady = document.body.classList.contains('steady');
    // 卷首仅缓慢摆动。即使搁置很久也不会转到背面让信藏在匣子后面。
    if (onTitle && !hasSave && !rig.steady) rig.orbit(-dt * 4 * Math.cos(t * .18), 0);
    rig.update(dt, t, input.dragging);
  };
  // 读档的续演回调会等输入解锁。等贴图前先完成机位和界面接线，
  // 免得辨星已经推近，开场逻辑才把镜头拉回书案。
  input.locked = true;
  await prepareChapterTextures();
  stage.start();
  if (params.has('perf')) showFrameRate(stage);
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
    // 正篇开放玩过的章节，开发版与 ?select 可进入任一章。重游不会覆盖主档。
    const unlocked = import.meta.env.DEV || params.has('select') ? LEVELS.length : hasSave ? chapter.n : 0;
    const pick = replay ? undefined : LEVELS.slice(0, unlocked).map(l => ({
      label: l.label,
      name: l.name,
      go: () => {
        const u = new URL(location.href);
        u.searchParams.set('replay', '');
        u.searchParams.set('level', String(l.n));
        location.replace(u);
      },
    }));
    const mode = await hud.title(hasSave, `${replay ? '重游 · ' : ''}${chapter.label} · ${chapter.name}${ended ? '　已毕' : ''}`, pick);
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
  window.removeEventListener('resize', compose);
  if (!auto && stage.camera.view?.enabled) {
    await tween(.85, k => {
      const w = window.innerWidth, h = window.innerHeight;
      stage.camera.setViewOffset(w, h, -.157 * w * (1-k), 0, w, h);
    });
  }
  stage.camera.clearViewOffset();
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
  hud.setChrome(hasSave || debug);
  if (debug) {
    rig.snap(home);
    input.locked = false;
  } else if (!hasSave) {
    hud.markChapter(CHAPTERS[0]);
    hud.say(CHAPTERS[0].opening, 5);
    await rig.go('overview', 3.8, false);
    hud.setChrome(true);
    input.locked = false;
    hud.say(`拖动环视，${ZOOM_WORD}。点开镇尺下的信。`, 7);
  } else {
    input.locked = false;
    hud.markChapter(chapter);
    const lines = recordOf(state, chapter);
    hud.say(lines.length > 1 ? `上回记下　${lines.at(-1)}` : chapter.opening, 6);
  }
}

void boot().catch(error => {
  console.error(error);
  const title = document.getElementById('title');
  if (title) {
    title.classList.add('ready');
    const message = title.querySelector('.inscription');
    if (message) message.textContent = '书斋未能载入。请检查 WebGL 与网络连接。';
    const retry = document.createElement('button');
    retry.className = 'title-btn';
    retry.textContent = '重新载入';
    retry.onclick = () => location.reload();
    title.querySelector('.menu')?.replaceChildren(retry);
  }
});
