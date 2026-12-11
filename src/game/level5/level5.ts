import * as THREE from 'three';
import type { DragCtx } from '../../engine/interact';
import { ease, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { L4_FLAG } from '../level4/logic';
import { L6_FLAG } from '../level6/logic';
import type { Room } from '../room';
import {
  BI,
  done,
  END_LINE,
  hintsL5,
  L5_DESK,
  L5_FLAG,
  L5_ITEM,
  L5_KEEP,
  L5_SAVE,
  LENS,
  MASTER_NOTE,
  MEN,
  mirrorName,
  placeFace,
  ringState,
  sceneFromFlags,
  SUN_SEAT,
  trace,
  turn,
  type L5Scene,
  type Pic,
  type St,
  type Target,
  type Trace,
} from './logic';
import { BH, buildStation5, EDGE, gw, JADE_FACE, JADE_R, SCREEN_X, ZC } from './station5';

/**
 * 第五关《昭明》：南窗下的镜案（设计见 docs/levels/L5/DESIGN.md，纯逻辑在 ./logic.ts）。
 *
 * G3 垂直切片：照壁（座屏、屏门、玉璧两圈阴刻）、铜座、光和花做到成品；镜台形制、案上陈设、结局节奏是灰盒，G4 再磨。
 *
 * 手势（DESIGN 机关清单）：
 * - 点座上的镜子：顺时针转一格（铜座：北 → 东 → 西）；按住转台底下左右拖：两个方向都能拧，一格「咔」一声；
 * - 按住镜子拖：放到空座上（取下再放上，照它取下前的朝向立着）、放到有镜子的座上（两面对调，各照原来那面的朝向）、拖出镜案（收回手里）；
 * - 物品栏选中一面镜子，点空座放上；点有镜子的座：手里这面放上去、座上那面收回手里。
 */

/** 本关的曝光（交接契约：谁开局谁设）。正午是全作最亮的一关，但只亮在光路上（G3 对照统计定） */
// 暖调不靠调色：调色的暖会把暗部整体抬一层（G3 美术评审 r3：暗部 5% 分位 0.025，第一关 0.008），暖靠灯色
const L5_EXPOSURE = 1.35;
/** 两圈各一声清响（玉磬似的，两个音高）；屏门小圈一声 */
const CHIME: Record<'door' | Pic, number> = { door: 1174.7, 日: 880, 月: 1318.5 };
/** 拖着拧转台：横向拖多少像素算一格 */
const TWIST_PX = 46;
const NOTE = { title: '璧孔里的一条', body: `${MASTER_NOTE}，` };
const ENDING = ['正午那一刻，两朵花各自落进了自己的那一圈。', '玉璧在屏心转了半格，璧孔里退出师父的半句：', `「${MASTER_NOTE}」`, END_LINE];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function hints5(ctx: Ctx): string[] {
  return hintsL5(
    (f) => ctx.state.has(f),
    <T>(k: string, d: T): T => ctx.state.get<T>(k, d),
  );
}

export function buildLevel5(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const has = (f: string) => state.has(f);
  const get = <T>(k: string, d: T): T => state.get<T>(k, d);
  const started = () => has(L5_FLAG.start);
  /** 第六关开了：本关睡下（第六关开局只叫第四关 dormant，第五关自己看 flag） */
  const over = () => has(L6_FLAG.start);
  const active = () => started() && !over();
  let busy = false;

  const st = buildStation5(ctx, room.sky);
  let sc: L5Scene = sceneFromFlags(has, get);
  let target: Target = sc.target;
  let cur: St = sc.st;
  let last: Trace | null = null;

  // =====================================================================
  //  机位：交互机位从案东头往西、抬高俯看，偏南一点（DESIGN 机位；照壁在画面远端，南窗在右）
  // =====================================================================
  rig.add({ id: 'an5', parent: null, target: V(0.4, 1.2, 24.2), yaw: -1.1, pitch: 0.6, dist: 20.5, yawRange: 0.42, pitchMin: 0.4, pitchMax: 1.45, distMin: 12, distMax: 21, label: '镜案' });
  // 俯角上限放到接近正俯视（G5 冷玩第四轮：斜看判断不出光过了哪只镜台，拖到头还是斜的；原来 1.05 约 60°）
  // 斜一点看：照壁前那只镜台正对璧心，镜子立在上面时会挡住内圈（主 session G3：认作已知短板，近观机位避开它）
  rig.add({ id: 'bi5', parent: 'an5', target: V(SCREEN_X + JADE_FACE, BH - 0.1, ZC), yaw: -Math.PI / 2 + 0.62, pitch: 0.3, dist: 8, yawRange: 0.45, pitchMin: -0.05, pitchMax: 0.55, distMin: 4.5, distMax: 9, label: '照壁' });
  // 竖屏：镜案西头的座出了画面（G5 竖屏截图：东北角那只镜台在画外）。按屏幕宽窄把 an5 拉远，八个座和案沿都装进来（照第六关 fitL6Views 的办法）
  const an5 = rig.views.get('an5')!;
  const an5Base = { dist: an5.dist, distMax: an5.distMax ?? an5.dist * 1.15 };
  const fitAn5 = () => {
    const cam = stage.camera;
    const tH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect * ((window.innerWidth - 16) / window.innerWidth);
    const cp = Math.cos(an5.pitch);
    const fwd = V(-Math.sin(an5.yaw) * cp, -Math.sin(an5.pitch), -Math.cos(an5.yaw) * cp);
    const right = V(Math.cos(an5.yaw), 0, -Math.sin(an5.yaw));
    // 只装八个座（镜子那一层和底座），案沿可以出画：按案沿四角装，案子缩成一小块，远处别的关的陈设全露出来
    let need = 0;
    for (const q0 of L5_DESK.seats)
      for (const y of [0, q0.mirror[1]]) {
        const q = V(q0.mirror[0], y, q0.mirror[2]).sub(an5.target);
        need = Math.max(need, (Math.abs(q.dot(right)) + 0.7) / tH - q.dot(fwd));
      }
    if (cam.aspect >= 1.2 || need <= an5Base.dist) {
      an5.dist = an5Base.dist;
      an5.distMax = an5Base.distMax;
    } else {
      an5.dist = need;
      an5.distMax = Math.max(an5Base.distMax, need * 1.08);
    }
    rig.refit(an5);
  };
  fitAn5();
  window.addEventListener('resize', fitAn5);
  // 收镜那一下推近到铜座（结局一拍）
  const sunSeatAt = gw(3, 0, 0);
  rig.add({ id: 'zuo5', parent: 'an5', target: V(sunSeatAt.x, 1.8, sunSeatAt.z), yaw: -0.3, pitch: 0.3, dist: 5.2, yawRange: 0.3, pitchMin: 0.1, pitchMax: 0.6, distMin: 4, distMax: 7, label: '铜座' });
  input.addZone(st.screenZone, 'bi5', 'an5', () => active() && !busy);

  // =====================================================================
  //  镜子在哪
  // =====================================================================
  const models = (): THREE.Group[] => (target === BI ? [st.lens, st.zhao, st.tong] : [st.lens, st.tong]);
  const itemOf = (m: number) => (m === LENS ? 'lens' : target.mirrors[m] === '月' ? L5_ITEM.zhao : L5_ITEM.tong);
  const seatOf = (s: number) => cur.findIndex(([seat]) => seat === s);
  const onDesk = (m: number) => cur[m][0] >= 0 && !(m === LENS && sc.phase === 'done');
  const layout = () => {
    const ms = models();
    for (const o of [st.lens, st.zhao, st.tong]) if (!ms.includes(o)) o.removeFromParent();
    cur.forEach(([s, f], m) => {
      if (onDesk(m)) st.aim(s, f, ms[m]);
      else ms[m].removeFromParent();
    });
    st.drawerMirror.visible = sc.zhaoInDrawer;
  };
  const save = () => state.set(target === MEN ? L5_SAVE.men : L5_SAVE.bi, cur.map(([s, f]) => [s, f]));
  /** 物品栏照摆法补齐：不在座上的镜子在手里（昭明镜还在抽屉里的除外） */
  const syncInv = () => {
    sc = sceneFromFlags(has, get);
    const want = new Set<string>(sc.inHand);
    if (!sc.lensOnDesk) want.add('lens');
    for (const id of ['lens', L5_ITEM.tong, L5_ITEM.zhao]) {
      if (want.has(id) && !inv.has(id)) inv.add(id, true);
      if (!want.has(id) && inv.has(id)) inv.remove(id);
    }
  };

  // =====================================================================
  //  光：每动一下现算一遍；圈满了亮、一声清响；三种错照实画（station5 的花）
  // =====================================================================
  const glow = { door: { v: 0, to: 0 }, 日: { v: 0, to: 0 }, 月: { v: 0, to: 0 } };
  let lastEnd: Trace['end'] | null = null;
  const refresh = (live = true) => {
    const r = trace(target.mirrors, cur);
    last = r;
    st.showLight(r);
    if (target === MEN) {
      const full = ringState(MEN, r)[0].full;
      if (full && glow.door.to === 0 && live) sfx.bell(CHIME.door, 0.16, 0, 3.4);
      glow.door.to = full ? 1 : 0;
      glow.日.to = glow.月.to = 0;
    } else {
      glow.door.to = 0;
      for (const ring of ringState(BI, r)) {
        const g = glow[ring.key];
        if (ring.full && g.to === 0 && live) sfx.bell(CHIME[ring.key], 0.17, 0, 3.6);
        // 玉璧转过半格以后刻字就不再接着光（不然花和转开的刻字两套一起亮，读成重影）
        g.to = ring.full && !sc.jadeTurned ? 1 : 0;
      }
    }
    // 打在镜背上：一声闷响
    if (live && r.end === 'back' && lastEnd !== 'back') sfx.clunk(0.35);
    lastEnd = r.end;
    if (!live) for (const g of Object.values(glow)) g.v = g.to;
    return r;
  };

  /** 摆法变了：存档、摆模型、物品栏、光、看是不是到了下一拍 */
  const commit = (next: St) => {
    cur = next;
    save();
    layout();
    syncInv();
    const r = refresh();
    check(r);
  };

  // =====================================================================
  //  一拍一拍
  // =====================================================================
  const check = (r: Trace) => {
    if (sc.phase === 'pre' && cur[LENS][0] === SUN_SEAT && r.pics['日'] && (r.end === 'wall' || r.end === 'screen')) return void reveal();
    if (target === MEN && sc.phase === 'men' && done(MEN, cur)) return void openDoor();
    if (target === BI && sc.phase === 'bi' && done(BI, cur)) return void heBi();
  };

  const reveal = async () => {
    state.set(L5_FLAG.tou);
    sc = sceneFromFlags(has, get);
    await wait(0.8);
    hud.say('镜背的连弧和铭文透了出来，落在北边的围屏上，比镜子大了一圈。', 6);
    await wait(6.2);
    // 回忆字幕：第一关屉中短笺（DESIGN「揭示」：这一步本来就是直给）
    hud.say('「迎光视之，背纹尽透于壁。」', 6);
  };

  const openDoor = async () => {
    busy = true;
    await wait(1.4);
    // 换成合璧这一段：昭明镜插在第 1 位（还在抽屉里）
    target = BI;
    cur = [cur[0], [-1, 0], cur[1]];
    state.set(L5_SAVE.bi, cur.map(([s, f]) => [s, f]));
    state.set(L5_FLAG.men);
    sc = sceneFromFlags(has, get);
    sfx.latch();
    await tween(1.8, (k) => st.setDoors(k), ease.inOut);
    layout();
    refresh(false);
    await wait(0.4);
    sfx.slide(0.7);
    await tween(0.9, (k) => st.setDrawer(k), ease.out);
    st.drawerMirror.visible = true;
    // 推近到照壁：门后的玉璧、抽屉里的镜子（拿到线索这一拍）
    await rig.go('bi5', 1.6);
    hud.say('屏门开了。门后是一块青白玉璧，阴刻一大一小两圈字；屏座的抽屉也退了出来，里面躺着一面镜子。', 8);
    busy = false;
  };

  const pickZhao = () => {
    if (!sc.zhaoInDrawer) return;
    state.set(L5_FLAG.zhao);
    st.drawerMirror.visible = false;
    syncInv();
    sfx.pickup();
    hud.say('获得「昭明镜」。和师父那面铜镜一样大、一样的背，钮上系着一条绶。', 5);
    void tween(0.7, (k) => st.setDrawer(1 - k * 0.6), ease.inOut);
  };

  const heBi = async () => {
    busy = true;
    input.locked = true;
    // 推近到照壁：合璧、细点、璧孔退出那一条都在玉上，这一拍值得凑近看
    await wait(0.6);
    await rig.go('bi5', 1.6);
    await wait(0.3);
    // 日光最盛的那几秒：璧心最亮，透光镜那朵大花里浮出一片聚不清的细点，随即淡回去（诚实条件 6）
    void tween(1.4, (k) => st.peak(k), ease.inOutSine);
    await wait(0.6);
    await tween(1.6, (k) => st.specks(k), ease.inOutSine);
    await wait(1.8);
    void tween(1.6, (k) => st.peak(1 - k), ease.inOutSine);
    await tween(1.6, (k) => st.specks(1 - k), ease.inOutSine);
    state.set(L5_FLAG.bi);
    sc = sceneFromFlags(has, get);
    // 玉璧在屏心转半格，璧孔里退出一条。刻字一转开就不再接着光，花也跟着淡下去（G3 美术评审 r2：两套字一起亮，读成重影）
    sfx.stone(1.3);
    glow.日.to = glow.月.to = 0;
    void tween(1.2, (k) => st.dim(k), ease.inOut);
    await tween(1.5, (k) => st.jadeTurn(k), ease.inOut);
    sfx.paper();
    await tween(0.9, (k) => st.noteOut(k), ease.out);
    hud.say('玉璧在屏心转了半格，璧孔里退出来一小卷。', 6);
    input.locked = false;
    busy = false;
  };

  /** 读完那一条、过午以后：几秒没收透光镜就再提一次（倒数，秒） */
  let noonAgain = 0;
  const readNote = async () => {
    if (busy) return;
    busy = true;
    sfx.paper();
    await hud.showNote(NOTE);
    state.set(L5_FLAG.note);
    sc = sceneFromFlags(has, get);
    st.noteOut(0);
    // 日影过午：铜座上的光斑往东挪开，光柱一段段熄，两朵花分开、淡下去
    // 退回镜案：看日影从铜座上挪开
    await rig.go('an5', 1.6);
    await wait(0.3);
    void tween(6, (k) => st.part(k), ease.inOut);
    void tween(6, (k) => st.segFade(k), ease.inOut);
    await tween(6.5, (k) => st.setHour(k), ease.inOut);
    for (const g of Object.values(glow)) g.to = 0;
    // G5 冷玩第二轮：读完那一条以后不知道还要干什么，等了一分半。字幕留久一点，没收再提一次；铜座上的透光镜微微一闪一闪（每帧那里）
    hud.say('光斑从铜座上往东挪开了。透光镜还立在座上，该收回来了。', 10);
    noonAgain = 22;
    busy = false;
  };

  const ending = async () => {
    busy = true;
    input.locked = true;
    // 推近到铜座，透光镜从托叉里提起来
    await rig.go('zuo5', 1.4);
    sfx.pickup();
    const y0 = st.lens.position.y;
    // 只提起一点（提高了会顶到机位眼前，镜面反光糊成一大块白）
    await tween(0.7, (k) => (st.lens.position.y = y0 + k * 0.3), ease.inOut);
    st.lens.removeFromParent();
    st.lens.position.y = y0;
    state.set(L5_FLAG.finale);
    sc = sceneFromFlags(has, get);
    carry();
    await wait(1.4);
    hud.setChrome(false);
    sfx.finale();
    await hud.ending(ENDING, { title: '昭 明', stay: '留 在 窗 下' });
    input.locked = false;
    busy = false;
    hud.setEnded(nextLevel());
  };
  /** 第六关装好了才给按钮（第六关在本关后面建，这里取的时候它已经挂上） */
  const nextLevel = () => (ctx.startL6 ? { label: '第六关 · 律吕 ›', go: () => ctx.startL6?.() } : undefined);

  // =====================================================================
  //  手势
  // =====================================================================
  const playing = () => active() && !busy && (sc.phase === 'pre' || sc.phase === 'men' || sc.phase === 'bi');
  /** 转台转到新朝向（短动画；光当场就变） */
  const animTurn = (s: number, m: number, f0: number, f1: number) => {
    const p0 = st.pose(s, f0);
    const p1 = st.pose(s, f1);
    let dy = p1.yaw - p0.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const o = models()[m];
    const tr = st.seats[s].turn;
    void tween(0.24, (k) => {
      tr.rotation.y = p0.yaw + dy * k;
      o.rotation.x = -(p0.tilt + (p1.tilt - p0.tilt) * k);
    }, ease.out);
  };
  /**
   * 光点着转、一直没把镜子从一只镜台挪到另一只：转到第 4 下说一句镜子拿得下来（G5 冷玩第二轮：不知道镜子拖得动，卡了三十多下，偶然拖了一下才过）。
   * 只是说操作，不说放哪儿。
   * 只认镜台到镜台的挪（G5 冷玩第四轮查出：原来从物品栏放上镜台也算「挪过」，开局把透光镜放上铜座以后这句就永远不说了）
   */
  let everMoved = false;
  let twistsNoMove = 0;
  let dragSaid = false;
  /** 拖起来没落在别的镜台上、弹回原处：说一次（G5 冷玩第四轮：拖到空地弹回，什么话都没有，就以为拖不动） */
  let snapSaid = false;
  const twist = (s: number, d: number) => {
    const m = seatOf(s);
    if (m < 0) return;
    if (!everMoved && !dragSaid && ++twistsNoMove >= 4) {
      dragSaid = true;
      hud.say('镜子拿得下来：按住镜子，拖到别的镜台上；拖到案外，就收回手里。', 7);
    }
    const f0 = cur[m][1];
    const f1 = turn(s, f0, d);
    const next = cur.map((e, j) => (j === m ? ([s, f1] as const) : e));
    sfx.tick(0.9);
    cur = next;
    save();
    animTurn(s, m, f0, f1);
    const r = refresh();
    check(r);
  };
  const heldMirror = () => {
    const id = inv.held;
    if (!id) return -1;
    return cur.findIndex(([s], m) => s < 0 && itemOf(m) === id && !(target === BI && m === 1 && sc.zhaoInDrawer));
  };
  /** 物品栏里选中的镜子点一个座 */
  const placeHeld = (s: number) => {
    const m = heldMirror();
    if (m < 0) return false;
    const k = seatOf(s);
    const f = placeFace(s, cur[m][1]);
    // 座上有镜子：那一面收回手里（照它的朝向留着），手里这面放上去
    const next = cur.map((e, j) => (j === m ? ([s, f] as const) : j === k ? ([-1, e[1]] as const) : e));
    inv.drop();
    sfx.latch();
    commit(next);
    return true;
  };

  /** 拖的时候：镜子跟着指针在光的高度上走 */
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BH);
  const hitP = new THREE.Vector3();
  const nearestSeat = (p: THREE.Vector3) => {
    let best = -1;
    let bd = 1.05;
    st.seats.forEach((s, i) => {
      const d = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  /** 射线离座轴最近处的高度：低于这个就是按在转台上（拧），高了是按在镜子上（拿） */
  const aimHeight = (ray: THREE.Ray, pos: THREE.Vector3) => {
    const o = ray.origin;
    const d = ray.direction;
    const h = Math.hypot(d.x, d.z) || 1e-6;
    const t = ((pos.x - o.x) * d.x + (pos.z - o.z) * d.z) / (h * h);
    return o.y + d.y * t;
  };

  /**
   * 按下去的是哪个座：几个座的点击柱从斜上方看会前后叠着（案东南角那只镜台的柱子挡在铜座前面），
   * 所以不认「先碰到哪根柱子」，认射线离哪根座轴最近（水平距离），高度在座的范围里。
   */
  const screenRc = new THREE.Raycaster();
  const hitsScreen = (ray: THREE.Ray) => {
    screenRc.ray.copy(ray);
    return screenRc.intersectObject(st.screenZone, false).length > 0;
  };
  const seatUnder = (ray: THREE.Ray, fallback: number) => {
    const d = ray.direction;
    const h = Math.hypot(d.x, d.z) || 1e-6;
    let best = fallback;
    let bd = Infinity;
    st.seats.forEach((seat, i) => {
      const wx = seat.pos.x - ray.origin.x;
      const wz = seat.pos.z - ray.origin.z;
      const dist = Math.abs(wx * d.z - wz * d.x) / h;
      const y = aimHeight(ray, seat.pos);
      if (y < -0.2 || y > BH + 1 || dist > 0.8) return;
      if (dist < bd) {
        bd = dist;
        best = i;
      }
    });
    return best;
  };

  st.seats.forEach((seat0, s0) => {
    let mode: 'none' | 'twist' | 'move' = 'none';
    let m = -1;
    let steps = 0;
    let lifted = false;
    /** 这一下按的座（按下时用 seatUnder 定） */
    let s = s0;
    let seat = seat0;
    const twistLow = () => (s === SUN_SEAT ? 1.35 : 0.8);
    input.add(seat0.hit, {
      views: ['an5'],
      enabled: () => playing() || (sc.phase === 'after' && sc.pastNoon && !busy),
      // 座上有镜子：抓手光标，看得出拖得动（每次悬停时读）
      get cursor() {
        return playing() && seatOf(s0) >= 0 ? 'grab' : 'pointer';
      },
      onHover: (on) => {
        if (!on) return;
        const k = seatOf(s0);
        if (k >= 0 && onDesk(k)) hud.say(mirrorName(target, k), 1.1);
      },
      onDragStart: (c: DragCtx) => {
        s = seatUnder(c.ray, s0);
        seat = st.seats[s];
        m = seatOf(s);
        steps = 0;
        lifted = false;
        mode = m < 0 || !playing() ? 'none' : aimHeight(c.ray, seat.pos) < twistLow() ? 'twist' : 'move';
      },
      onDrag: (c: DragCtx) => {
        // 过午以后拖铜座上的透光镜，也算收回（G5 冷玩第三轮：镜案上拖了两下拖不动，点进去才收走）
        if (sc.phase === 'after' && sc.pastNoon && s === SUN_SEAT && !busy && !has(L5_FLAG.finale)) return void ending();
        if (mode === 'twist') {
          const want = Math.trunc(c.totalDx / TWIST_PX);
          while (steps < want) {
            steps++;
            twist(s, 1);
          }
          while (steps > want) {
            steps--;
            twist(s, -1);
          }
          return;
        }
        if (mode !== 'move') return;
        const o = models()[m];
        if (!lifted) {
          lifted = true;
          st.root.attach(o);
          // 拿起来：光从空了的座上穿过去
          st.showLight(trace(target.mirrors, cur.map((e, j) => (j === m ? ([-1, e[1]] as const) : e))));
          sfx.click(0.6);
        }
        // 指针压在哪只镜台上（镜托、立杆、底座都算），镜子就悬到那只镜台上方：松手落在哪儿，事先看得见
        const over = seatUnder(c.ray, -1);
        if (over >= 0 && over !== s) {
          o.position.lerp(st.seats[over].pos.clone().setY(BH + 0.35), 0.6);
        } else if (c.ray.intersectPlane(plane, hitP)) {
          hitP.x = THREE.MathUtils.clamp(hitP.x, EDGE.e - 2, EDGE.w + 0.5);
          hitP.z = THREE.MathUtils.clamp(hitP.z, EDGE.n - 0.5, EDGE.s + 2);
          o.position.lerp(hitP.clone().setY(BH + 0.35), 0.6);
        }
      },
      onDragEnd: (c: DragCtx) => {
        if (mode !== 'move' || !lifted) return;
        mode = 'none';
        const p = c.ray.intersectPlane(plane, hitP) ? hitP.clone() : st.seats[s].pos.clone();
        // 落点先认指针压着的那只镜台（G5 冷玩第二轮：松在立杆中段、底座上都落不上，弹回原处；
        // 原来只认指针在镜子那个高度的落点，斜着看要松在镜托上方才算）
        const over = seatUnder(c.ray, -1);
        const off = over < 0 && (p.x < EDGE.e - 0.3 || p.x > EDGE.w + 0.3 || p.z < EDGE.n - 0.3 || p.z > EDGE.s + 0.3);
        const to = over >= 0 ? over : nearestSeat(p);
        if (off) {
          // 拖出镜案：收回手里
          sfx.pickup();
          commit(cur.map((e, j) => (j === m ? ([-1, e[1]] as const) : e)));
          return;
        }
        if (to < 0 || to === s) {
          // 没落在座上：放回原处
          layout();
          refresh(false);
          sfx.click(0.5);
          if (!snapSaid && !everMoved) {
            snapSaid = true;
            hud.say('放到另一只镜台上才落得住。', 4);
          }
          return;
        }
        const k = seatOf(to);
        everMoved = true;
        if (k < 0) {
          sfx.latch();
          commit(cur.map((e, j) => (j === m ? ([to, placeFace(to, e[1])] as const) : e)));
        } else {
          // 两面对调：各照原来那面的朝向立着
          sfx.slide(0.35);
          sfx.latch();
          const [sm, fm] = cur[m];
          const [sk, fk] = cur[k];
          commit(cur.map((e, j) => (j === m ? ([sk, fk] as const) : j === k ? ([sm, fm] as const) : e)));
        }
      },
      onClick: (c: DragCtx) => {
        // 结局：收回铜座上的透光镜
        if (sc.phase === 'after' && sc.pastNoon && s === SUN_SEAT) return void (!busy && !has(L5_FLAG.finale) && ending());
        // 空镜台立在照壁前，点它其实是想点照壁：推近照壁（G5 冷玩第三轮：「照壁开门后，点盘大多不再推近」）
        if (seatOf(s) < 0 && heldMirror() < 0 && !inv.held && !busy && hitsScreen(c.ray)) return void rig.go('bi5', 1.4);
        if (!playing()) return;
        if (heldMirror() >= 0) return void placeHeld(s);
        if (seatOf(s) >= 0) return twist(s, 1);
        if (inv.held) {
          sfx.deny();
          hud.say('这面放不到镜台上。');
        }
      },
    });
  });

  // 物品栏点透光镜：第五关里是「拿在手上」（别的关照旧拿到眼前细看）
  inv.readers.set('lens', () => {
    if (!playing() || inv.held === 'lens') return inv.examine('lens');
    inv.held = 'lens';
    sfx.tick();
    inv.refresh();
  });

  input.add(st.drawerHit, {
    views: ['an5', 'bi5'],
    enabled: () => active() && !busy && sc.zhaoInDrawer,
    cursor: 'pointer',
    onClick: () => pickZhao(),
  });
  input.add(st.note, {
    views: ['an5', 'bi5'],
    enabled: () => active() && !busy && sc.phase === 'after' && !sc.pastNoon,
    cursor: 'pointer',
    onClick: () => void readNote(),
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    sc = sceneFromFlags(has, get);
    const items = state.items.filter((i) => L5_KEEP.includes(i) && !(i === 'lens' && sc.lensOnDesk));
    if (!sc.lensOnDesk && !items.includes('lens')) items.unshift('lens');
    items.push(...sc.inHand);
    state.items = items;
    state.save();
    inv.drop();
    inv.refresh();
  };
  /**
   * 第四关的纸窗（station4 的 windowPane，7 × 10.5 的一片）悬在镜案东南角上方：第四关睡下以后它是一块纯黑的板，
   * 正挡在交互机位和照壁之间。第四关的代码不动（要改先问主 session），本关在场时把它藏起来、睡下时放回。
   */
  let l4Pane: THREE.Object3D | null | undefined;
  const findL4Pane = () => {
    if (l4Pane !== undefined) return l4Pane;
    l4Pane = null;
    stage.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const g = m.geometry as THREE.PlaneGeometry | undefined;
      if (m.isMesh && g?.type === 'PlaneGeometry' && g.parameters.width === 7 && g.parameters.height === 10.5 && (m.material as THREE.Material).toneMapped === false) l4Pane = m;
    });
    return l4Pane;
  };
  const begin = () => {
    ctx.l4?.dormant();
    const pane = findL4Pane();
    if (pane) pane.visible = false;
    // 正午：书斋其余地方照旧压在阴影里，烛不点；光只从南窗落在铜座上
    const m = room.mood;
    // 暗部压下去：远景原来像隔了一层雾（G3 美术评审 r2：暗部 5% 分位 0.025，第一关 0.008）
    m.key = 0.12;
    m.fill = 0.1;
    m.hemi = 0.2;
    m.env = 0.3;
    m.moon = 0.02;
    m.candle = 0.12;
    m.dust = 1.6;
    m.wall.setRGB(1.06, 0.98, 0.88);
    room.applyMood();
    room.moonDisc(false);
    stage.grade.uniforms.uWarm.value = 0.15;
    stage.grade.uniforms.uVignette.value = 1;
    stage.grade.uniforms.uLensMask.value = 0;
    stage.renderer.toneMappingExposure = L5_EXPOSURE;
    st.setOn(1);
    st.setHour(sc.pastNoon ? 1 : 0);
  };
  const restore = () => {
    sc = sceneFromFlags(has, get);
    target = sc.target;
    cur = sc.st;
    st.setDoors(sc.doorOpen ? 1 : 0);
    st.setDrawer(sc.doorOpen ? (sc.zhaoInDrawer ? 1 : 0.4) : 0);
    st.jadeTurn(sc.jadeTurned ? 1 : 0);
    st.dim(sc.jadeTurned ? 1 : 0);
    st.noteOut(sc.jadeTurned && !sc.pastNoon ? 1 : 0);
    st.part(sc.pastNoon ? 1 : 0);
    st.segFade(sc.pastNoon ? 1 : 0);
    layout();
    refresh(false);
    if (sc.pastNoon) for (const g of Object.values(glow)) g.v = g.to = 0;
  };
  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };

  ctx.startL5 = () => {
    if (started() || input.locked) return;
    input.locked = true;
    void (async () => {
      await fadeTo(0, 1.2);
      state.set(L5_FLAG.start);
      hud.clearEnded();
      hud.setChrome(true);
      begin();
      carry();
      restore();
      st.setHour(-0.6);
      rig.snap('an5');
      await wait(0.5);
      await fadeTo(1, 1.6);
      input.locked = false;
      hud.say('将近正午。南窗的日影一寸寸挪上了窗下那只铜座；案西北头立着一架照壁，屏门掩着。', 10);
      // 日影挪上铜座（演出几秒，不挡操作）
      await tween(3.2, (k) => st.setHour(-0.6 * (1 - k)), ease.out);
    })();
  };

  /** 第八关摆出来了：本关睡着，但镜案留在案上（每帧的 dormant 不再把它藏回去） */
  let shown8 = false;
  ctx.l5 = {
    dormant() {
      busy = true;
      st.setOn(0);
      inv.readers.delete('lens');
      const pane = findL4Pane();
      if (pane) pane.visible = true;
    },
    show8() {
      // 第八关夜里：镜案摆成本关结局以后的样子（L5_DESK.end），日光、窗格光、光柱、花都不亮，不收输入
      // （本关的手势都看 active()，第六关开了就不认；点击由第八关自己挂热点）。只在 l8_start 立了以后由第八关调。
      ctx.l5?.dormant();
      shown8 = true;
      st.setDoors(1);
      st.setDrawer(0.4);
      st.jadeTurn(1);
      st.dim(1);
      st.noteOut(0);
      st.part(1);
      st.segFade(1);
      for (const k of ['door', '日', '月'] as const) st.ringGlow(k, 0);
      st.peak(0);
      st.specks(0);
      for (const o of [st.lens, st.zhao, st.tong]) o.removeFromParent();
      st.drawerMirror.visible = false;
      L5_DESK.end.faces.forEach((f, i) => (st.seats[i].turn.rotation.y = st.pose(i, f).yaw));
      for (const { seat, mirror } of L5_DESK.end.mirrors) st.aim(seat, L5_DESK.end.faces[seat], mirror === '月' ? st.zhao : st.tong);
      st.showLight(null);
      st.root.visible = true;
    },
  };

  if (started() && !over()) {
    // 第四关读档时摆出它的结局、挂上「再启一匣」那一栏：第五关开始以后收掉（不然左上角和「退后」叠在一起）
    hud.clearEnded();
    begin();
    carry();
    restore();
    // 一拍演到一半关了页面（屏门那一下、合璧那几秒）：续启以后接着演
    const pend = sc.phase === 'men' && done(MEN, cur) ? openDoor : sc.phase === 'bi' && done(BI, cur) ? heBi : null;
    if (pend) {
      busy = true;
      const replay = () => {
        if (input.locked) return void setTimeout(replay, 200);
        busy = false;
        setTimeout(() => void pend(), 600);
      };
      setTimeout(replay, 0);
    }
    if (has(L5_FLAG.finale)) {
      hud.setChrome(false);
      rig.snap('an5');
      hud.setEnded(nextLevel());
    }
  } else {
    restore();
  }

  // =====================================================================
  //  每帧：圈的明灭、透光镜举不起来、第四关结局的「下一关」
  // =====================================================================
  /** 上一次说「透光镜立在镜案上」的时刻：每按一次都回，隔 5 秒以内不重复（原来只说一次，按在显影那几句字幕当中就被盖掉，以后再按就没反应了） */
  let lensSaidAt = -99;
  /** 透光镜立在镜案上时按「镜」：按下那一下起了一段「举镜」的淡入，弹回时压住它，别让暗角留在画面上 */
  let lensUnset = 0;
  let raiseSaid = false;
  let doorCheck = 0;
  /** 过午以后铜座上那面透光镜的微光（点它收回） */
  const lensGlint = (() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,236,200,1)');
    rg.addColorStop(0.35, 'rgba(255,214,150,0.45)');
    rg.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    sp.scale.setScalar(1.6);
    sp.visible = false;
    st.root.add(sp);
    return sp;
  })();
  const glintAt = new THREE.Vector3();

  // 照壁近观：挡在玉璧前的镜台（连同座上的镜子）淡下去，看得见盘心和内圈的投影
  // （G3 认下的短板「照壁前那只镜台挡玉心」；G5 冷玩第三轮真卡在这：「镜架立在盘前，挡住盘心和内圈的投影」）
  const fadeOf = new Map<THREE.Material, THREE.Material>();
  const origMat = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const fadeMat = (m: THREE.Material) => {
    let f = fadeOf.get(m);
    if (!f) {
      // 换成不受光的虚影：照原材质淡下去的话，铜镜上那一点高光亮过 1，乘两成还是一个白点（G5 评审）
      const src = m as THREE.MeshStandardMaterial;
      f = new THREE.MeshBasicMaterial({
        color: src.color ? src.color.clone().multiplyScalar(0.55) : 0x6a5a44,
        map: src.map ?? null,
        transparent: true,
        opacity: m.opacity * 0.22,
        depthWrite: false,
        side: m.side,
      });
      f.visible = m.visible;
      fadeOf.set(m, f);
    }
    return f;
  };
  const jadeAt = V(SCREEN_X + JADE_FACE, BH - 0.1, ZC);
  const pj = new THREE.Vector3();
  const pr = new THREE.Vector3();
  const ps = new THREE.Vector3();
  const seatW = new THREE.Vector3();
  const fadeOccluders = () => {
    const want = new Set<number>();
    if (rig.current?.id === 'bi5') {
      const cam = stage.camera;
      pj.copy(jadeAt).project(cam);
      pr.copy(jadeAt).add(V(0, JADE_R, 0)).project(cam);
      const r = Math.hypot(pr.x - pj.x, (pr.y - pj.y) / cam.aspect) * 1.05;
      const dj = cam.position.distanceTo(jadeAt);
      st.seats.forEach((seat, i) => {
        seat.turn.parent!.getWorldPosition(seatW);
        // 远近按镜托那个高度比（座脚在案面上，比玉心低，按座脚比会算成在玉璧后面）
        if (cam.position.distanceTo(ps.copy(seatW).setY(seatW.y + BH)) > dj - 0.3) return;
        for (const y of [0.6, BH * 0.6, BH, BH + 0.5]) {
          ps.copy(seatW).setY(seatW.y + y).project(cam);
          if (Math.hypot(ps.x - pj.x, (ps.y - pj.y) / cam.aspect) < r) return void want.add(i);
        }
      });
    }
    // 淡掉的镜台上的光点一起关：不然镜子淡了，镜上那一点光还亮在玉面上（G5 评审）
    st.muteSeats(want);
    // 每帧照「现在挡着的镜台」重算：近观里新放上去的镜子跟着淡，挪走的镜子恢复
    const keep = new Set<THREE.Mesh>();
    for (const i of want)
      st.seats[i].turn.parent!.traverse((o) => {
        const me = o as THREE.Mesh;
        if (!me.isMesh) return;
        keep.add(me);
        if (!origMat.has(me)) {
          origMat.set(me, me.material);
          me.material = Array.isArray(me.material) ? me.material.map(fadeMat) : fadeMat(me.material);
        }
      });
    for (const [me, m] of origMat)
      if (!keep.has(me)) {
        me.material = m;
        origMat.delete(me);
      }
  };

  stage.onUpdate((dt, t) => {
    if (over()) {
      if (st.root.visible && !shown8) ctx.l5?.dormant();
      return;
    }
    // 第四关通关、第五关还没开：结局常驻按钮里补上「第五关 · 昭明 ›」（第四关的结局没有下一关的入口；
    // 照第七关给第六关补按钮的做法，第四关的代码不动）
    if (!started()) {
      doorCheck -= dt;
      if (doorCheck <= 0 && has(L4_FLAG.finale)) {
        doorCheck = 0.5;
        if (document.querySelector('.again') && !document.querySelector('.again .next') && !document.querySelector('.ending')) {
          hud.clearEnded();
          hud.setEnded({ label: '第五关 · 昭明 ›', go: () => ctx.startL5?.() });
        }
      }
      return;
    }
    // 读本关通关存档时第六关还没建、`ctx.startL6` 还没挂上，结局栏里少了「第六关 · 律吕 ›」：第六关挂上以后补上（G5 查出：通关后刷新进不了第六关）
    if (has(L5_FLAG.finale)) {
      doorCheck -= dt;
      if (doorCheck <= 0) {
        doorCheck = 0.5;
        if (ctx.startL6 && document.querySelector('.again') && !document.querySelector('.again .next') && !document.querySelector('.ending')) {
          hud.clearEnded();
          hud.setChrome(false);
          hud.setEnded(nextLevel());
        }
      }
    }
    st.update(dt, t);
    fadeOccluders();
    for (const [k, g] of Object.entries(glow)) {
      const sp = g.to > g.v ? 3 : 1.4;
      g.v += Math.sign(g.to - g.v) * Math.min(Math.abs(g.to - g.v), dt * sp);
      st.ringGlow(k as 'door' | Pic, g.v);
    }
    // 过午、透光镜还在铜座上：一闪一闪，没收再提一次
    const waiting = sc.phase === 'after' && sc.pastNoon && !has(L5_FLAG.finale) && !busy;
    lensGlint.visible = waiting && !!st.lens.parent;
    if (lensGlint.visible) {
      st.lens.getWorldPosition(glintAt);
      lensGlint.position.copy(st.root.worldToLocal(glintAt.clone()));
      (lensGlint.material as THREE.SpriteMaterial).opacity = 0.22 + 0.18 * Math.sin(t * 2.6);
      if (noonAgain > 0 && (noonAgain -= dt) <= 0) hud.say('透光镜还立在窗下的铜座上。点它，收回来。', 8);
    }
    // 手里拿着透光镜举起来：这一关不用照，说一次（第二轮冷玩举了镜，画面一青，看不出用处）
    if (ctx.lensOn && !sc.lensOnDesk && !raiseSaid && !has(L5_FLAG.finale) && rig.current?.id.endsWith('5')) {
      raiseSaid = true;
      hud.say('举起镜子，镜案上照不出什么。这面镜子要立到座上，迎着日光用。', 6);
    }
    // 透光镜立在镜案上时举不起来：按了就放下，说一次
    if (ctx.lensOn && sc.lensOnDesk && rig.current?.id.endsWith('5')) {
      hud.onLens?.();
      // 按下时起的淡入（0.55 秒）和这里弹回起的淡出同时跑，淡入有时最后落定，镜下的青色暗角就一直留着（G5 r5 前查出，冷玩说「屏幕出现蓝色暗角」）
      lensUnset = 0.8;
      // 手里选着别的镜子按「镜」：每按一次都回一句（G5 冷玩第四轮：选着昭明镜按了没反应，以为要拿在手里举）
      const k = heldMirror();
      if (k >= 0) hud.say(`${mirrorName(target, k)}举在手里照不出什么，也要立到镜台上用。`, 4);
      else if (t - lensSaidAt > 5) {
        lensSaidAt = t;
        hud.say('透光镜立在镜案上，手里没有镜子可举。', 3);
      }
    }
    if (lensUnset > 0) {
      lensUnset -= dt;
      if (!ctx.lensOn) {
        ctx.lens.set(0);
        stage.grade.uniforms.uLens.value = 0;
        stage.bloom.strength = 0.5;
      }
    }
  });

  // 验收用的把手（只在开发版）：截图摆法、读光
  if (import.meta.env.DEV) {
    (window as unknown as { __l5: unknown }).__l5 = {
      st,
      get cur() {
        return cur;
      },
      get target() {
        return target === MEN ? 'men' : 'bi';
      },
      last: () => last,
      /** 直接摆一种摆法（只给截图用：不过一拍、不存档） */
      pose(next: [number, number][]) {
        cur = next.map(([s, f]) => [s, f] as const);
        layout();
        refresh(false);
        return last;
      },
      commit: (next: [number, number][]) => commit(next.map(([s, f]) => [s, f] as const)),
      twist,
      glow,
    };
  }
}
