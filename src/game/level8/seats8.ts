import * as THREE from 'three';
import { angleAround, type DragCtx } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { ITEMS } from '../items';
import { canvasTex } from '../mats';
import { ghostOf, padBox, padMat } from '../repair';
import { buildPearl } from '../level2/parts2';
import { buildPian } from '../level3/parts3';
import { type Mid, MIDS, pitch, TEETH } from '../level4/logic';
import { buildSpare, LEFT } from '../level4/parts4';
import { buildNiao } from '../level5/parts5';
import { QING_LU, BELL_FRONT, JADE, LUSHU, TUNE } from '../level6/logic';
import { buildDing } from '../level6/parts6';
import { figMats } from '../level7/figure7';
import { buildJing } from '../level7/jing7';
import type { Side } from './base8';
import { YM } from './base8';
import type { Env8, Seats8 } from './env8';
import { fixed, GEAR_TURNS, home0, L8_FLAG as F, L8_SAVE, LOCK_START, MOON_START, PARTS, PICK, pull, readNow, SEATS, seatOpen, whole, wrapDeg, type L8Now, type Part } from './logic';
import { DIAL_R, SPARE_R } from './works8';

/** 匣底六个空座：点一下，信物搁在口上；按住往里推，推到底；齿轮、月盘、护心镜装上还要转 */

const TAU = Math.PI * 2;
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

interface Seat {
  face: Side;
  /** 点区：中心和大小（面的局部坐标） */
  at: [number, number];
  size: [number, number];
  /** 搁在口上时离座多远（挂点的局部坐标） */
  out: THREE.Vector3;
  /** 推到底要按多久（秒） */
  hold: number;
  model: THREE.Object3D;
  /** 轮廓光：圆的给半径，方的给宽高 */
  ring: number | [number, number];
  /** 搁上去的一声 */
  rest(): void;
  /** 往里推的时候，每走一小截一声 */
  tick(k: number): void;
}

export function buildSeats8(env: Env8): Seats8 {
  const { ctx, base, works, has, busy } = env;
  const { sfx, hud, inv, input, rig, state, stage } = ctx;
  const now: L8Now = { gear: 0, moon: MOON_START, lock: LOCK_START, sky: 0 };

  // ---------------------------------------------------------------- 六件信物，各自摆进座里
  const put = (p: Part, o: THREE.Object3D, s: number, rot: [number, number, number] = [0, 0, 0], at: [number, number, number] = [0, 0, 0]) => {
    o.scale.setScalar(s);
    o.rotation.set(...rot);
    o.position.set(...at);
    const g = new THREE.Group();
    g.add(o);
    g.traverse((c) => ((c as THREE.Mesh).isMesh ? (c.castShadow = c.receiveShadow = true) : 0));
    works.mount[p].add(g);
    return g;
  };
  const gearR = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).max.x;
  // 第四关剩下的是哪一只，要到它交出来的时候才定：两只都备着，露对得上的
  const spare = Object.fromEntries(MIDS.map((g) => {
    const o = buildSpare(g);
    o.scale.setScalar(SPARE_R[g] / pitch(TEETH[g]));
    return [g, o];
  })) as Record<Mid, THREE.Group>;
  const old = new THREE.Group();
  old.add(...Object.values(spare));
  const fitGear = () => {
    for (const g of MIDS) spare[g].visible = g === LEFT.g;
    works.spare(LEFT.g);
    ITEMS.chi8.name = LEFT.g === 'da4' ? '大齿轮' : '小齿轮';
  };
  const jing = buildJing(figMats(ctx.mats), false);
  jing.turn([0, 0]);
  jing.bright(0.7);
  const jingR = gearR(jing.root);
  // 龙衔着一颗亮珠，嵌在镜边正上头：它在哪儿，龙头就朝哪儿
  const pearled = (jr: THREE.Object3D) => {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.066 * jingR, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffe9c8, emissive: 0xffc88a, emissiveIntensity: 1.5, roughness: 0.25 }));
    ball.position.set(0, 1.09 * jingR, 0.16 * jingR);
    const cup = new THREE.Mesh(new THREE.TorusGeometry(0.074 * jingR, 0.022 * jingR, 8, 24), ctx.mats.gold);
    cup.position.copy(ball.position);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.07 * jingR, 0.16 * jingR, 0.05 * jingR), ctx.mats.gold);
    stem.position.set(0, 1.0 * jingR, 0.13 * jingR);
    g.add(ball, cup, stem);
    jr.add(g);
  };
  pearled(jing.root);
  // 铜人递过来的那一面、物品栏里的那一面，是同一面
  const given = env.relic('jing8')?.part.children[0]?.children[0];
  if (given) pearled(given);
  const { build } = ITEMS.jing8;
  ITEMS.jing8.build = (m) => {
    const o = build(m);
    pearled(o.children[0]);
    return o;
  };
  const bird = buildNiao(ctx.mats);
  const birdHead = bird.children.find((c) => (c as THREE.Group).isGroup)!;
  const headYaw = birdHead.quaternion.clone();
  const M: Record<Part, THREE.Group> = {
    zhu8: put('zhu8', buildPearl(ctx.mats), 1.62),
    chi8: put('chi8', old, 1),
    yue8: put('yue8', buildPian(ctx.mats, 0), 0.9),
    niao8: put('niao8', bird, 1),
    ding8: put('ding8', buildDing(ctx.mats), 0.98, [Math.PI / 2, 0, 0], [0, 0, 0.29]),
    jing8: put('jing8', jing.root, 0.335 / jingR, [0, 0, 0], [0, 0, 0.02]),
  };
  const S: Record<Part, Seat> = {
    zhu8: {
      face: 'e', at: [0, YM], size: [1.5, 1.0], out: new THREE.Vector3(0, 0, 0.2), hold: 0.5, model: M.zhu8, ring: 0.36,
      rest: () => sfx.bead(0.7, 2),
      tick: () => sfx.tick(0.4),
    },
    chi8: {
      face: 's', at: [-1.17, YM], size: [1.3, 1.0], out: new THREE.Vector3(0, 0, 0.3), hold: 0.6, model: M.chi8, ring: [1.2, 0.66],
      rest: () => sfx.clunk(0.4),
      tick: () => sfx.scrape(0.35),
    },
    yue8: {
      face: 'w', at: [0, YM], size: [1.2, 1.1], out: new THREE.Vector3(0, 0.2, 0.07), hold: 0.55, model: M.yue8, ring: DIAL_R + 0.06,
      rest: () => sfx.click(0.7),
      tick: () => sfx.slide(0.12, 0.4),
    },
    niao8: {
      face: 'n', at: [0, YM], size: [1.3, 1.1], out: new THREE.Vector3(0, 0.03, 0.26), hold: 0.6, model: M.niao8, ring: 0.46,
      rest: () => sfx.click(0.6),
      tick: () => sfx.tick(0.3),
    },
    ding8: {
      face: 's', at: [1.17, YM], size: [0.95, 1.0], out: new THREE.Vector3(0, 0, 0.27), hold: 0.75, model: M.ding8, ring: [0.66, 0.68],
      rest: () => sfx.pin(0.6),
      tick: () => sfx.pawl(1),
    },
    jing8: {
      face: 's', at: [0, YM], size: [0.98, 1.0], out: new THREE.Vector3(0, 0, 0.3), hold: 0.55, model: M.jing8, ring: 0.44,
      rest: () => sfx.clunk(0.5),
      tick: () => sfx.scrape(0.3),
    },
  };

  // ---------------------------------------------------------------- 轮廓亮一下
  const halo = (p: Part): THREE.Mesh => {
    const s = S[p];
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const [w, h] = typeof s.ring === 'number' ? [s.ring * 2, s.ring * 2] : s.ring;
    const W = Math.max(w, h) + 0.36;
    const u = 256 / W;
    for (const [b, a, l] of [[22, 0.55, 10], [9, 0.8, 6], [0, 1, 3]] as const) {
      g.filter = b ? `blur(${b}px)` : 'none';
      g.strokeStyle = `rgba(255,214,140,${a})`;
      g.lineWidth = l;
      g.beginPath();
      if (typeof s.ring === 'number') g.arc(128, 128, s.ring * u, 0, TAU);
      else g.roundRect(128 - (w * u) / 2, 128 - (h * u) / 2, w * u, h * u, p === 'chi8' ? (h * u) / 2 : 0.06 * u);
      g.stroke();
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, W), new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.position.set(s.at[0], YM, 0.09);
    m.visible = false;
    m.renderOrder = 6;
    m.raycast = () => {};
    base.faces[s.face].add(m);
    return m;
  };
  const halos = Object.fromEntries(PARTS.map((p) => [p, halo(p)])) as Record<Part, THREE.Mesh>;
  const glint = (p: Part, dur = 1.5) => {
    const m = halos[p];
    return tween(dur, (k) => {
      const a = Math.sin(Math.PI * k ** 0.6);
      m.visible = k < 1;
      (m.material as THREE.MeshBasicMaterial).opacity = a;
    }, ease.linear);
  };

  // ---------------------------------------------------------------- 搁上、推进去
  /** 搁在口上还没推进去的那几件：推到几成 */
  const mouth = new Map<Part, number>();
  let pushing: Part | null = null;
  let tickAt = 0;
  const seat = (p: Part, k: number) => {
    const m = S[p].model;
    m.visible = true;
    m.position.copy(S[p].out).multiplyScalar(1 - k);
    // 齿轮、护心镜搁着的时候歪一点，推到底才正
    m.rotation.set(p === 'chi8' ? 0.22 * (1 - k) : p === 'niao8' ? -0.18 * (1 - k) : 0, 0, p === 'chi8' ? 0.12 * (1 - k) : 0);
  };
  const first = () => !PARTS.some((p) => has(fixed(p)));
  const place = (p: Part) =>
    env.play(async () => {
      const teach = first();
      inv.remove(p);
      const m = S[p].model;
      const from = S[p].out.clone().multiplyScalar(2.6).add(new THREE.Vector3(0, p === 'yue8' ? 0.2 : -0.35, 0.5));
      m.visible = true;
      sfx.slide(0.4, 0.35);
      await tween(0.42, (k) => {
        m.position.lerpVectors(from, S[p].out, k);
        m.rotation.set(0.22 * (p === 'chi8' ? 1 : 0), 0.5 * (1 - k), 0);
      }, ease.out);
      seat(p, 0);
      S[p].rest();
      mouth.set(p, 0);
      if (teach) hud.say('搁在口上了，还没进去。按住它，往里推到底。', 4.5);
    });
  stage.onUpdate((dt) => {
    for (const [p, k0] of mouth) {
      const on = pushing === p;
      let k = k0 + (on ? dt / S[p].hold : -dt * 1.6);
      // 金钉一截一截地进
      if (on && Math.floor(k * 4) > tickAt) {
        tickAt = Math.floor(k * 4);
        if (k < 0.95) S[p].tick(k);
      }
      k = clamp(k, 0, 1);
      if (k === k0) continue;
      mouth.set(p, k);
      seat(p, p === 'ding8' ? (Math.floor(k * 4) + ease.out(clamp((k * 4) % 1, 0, 1))) / 4 : k * k * (3 - 2 * k));
      if (k >= 1) {
        mouth.delete(p);
        pushing = null;
        seat(p, 1);
        void env.play(() => settled(p));
      }
    }
  });

  // ---------------------------------------------------------------- 推到底以后，各自活起来
  const save = () => state.batch(() => {
    if (has(fixed('chi8'))) state.set(L8_SAVE.gear, now.gear);
    if (has(fixed('yue8'))) state.set(L8_SAVE.moon, now.moon);
    if (has(fixed('jing8'))) state.set(L8_SAVE.lock, now.lock);
  });
  const settled = async (p: Part) => {
    state.batch(() => {
      state.set(fixed(p));
      if (p === 'chi8') state.set(L8_SAVE.gear, (now.gear = 0));
      if (p === 'yue8') state.set(L8_SAVE.moon, (now.moon = MOON_START));
      if (p === 'jing8') state.set(L8_SAVE.lock, (now.lock = LOCK_START));
    });
    jolt(rig, 0.012);
    if (p === 'zhu8') await pearl();
    else if (p === 'chi8') {
      sfx.latch();
      await turnBy('chi8', 0.06, 0.3);
      await turnBy('chi8', -0.06, 0.25);
      hud.say('三只齿轮咬上了。', 3);
    } else if (p === 'yue8') {
      sfx.latch();
      hud.say('画片卡进去了，满月在最底下。', 4);
    } else if (p === 'niao8') await sing();
    else if (p === 'ding8') {
      sfx.clunk(0.6);
      void melody();
      await wait(1.2);
    } else {
      sfx.clunk(0.8);
      hud.say('放进去了。镜边那颗亮珠朝着底下。', 3.5);
    }
    if (whole(has) && has(F.lock)) await env.show.ready();
  };

  /** 火珠：六只爪抱住它，珠子里的火亮起来，小灯一盏接一盏往北面走 */
  const pearl = async () => {
    sfx.latch();
    await tween(0.35, (k) => works.claws(k), ease.outBack);
    sfx.ignite();
    let n = -1;
    const run = (a: number, b: number, dur: number) =>
      tween(dur, (k) => {
        const v = a + (b - a) * k;
        base.lamps(v);
        if (Math.floor(v) !== n) {
          n = Math.floor(v);
          if (n % 2 === 0) sfx.bell(587.33 * 2 ** ([0, 2, 4, 7, 9][(n / 2) % 5] / 12), 0.022, 0, 0.7);
        }
      }, ease.linear);
    void env.cam('jiao_en', 2.0);
    await run(0, 14, 2.2);
    void run(14, base.lampCount, 5);
    sfx.creak5(1.4, 0.5);
    void tween(2.4, (k) => works.lotus(k), ease.inOutSine);
    await wait(0.9);
    await env.cam('zuo_n', 1.4);
    void glint('niao8');
    hud.say('灯走到北面，铜莲花开了。花心里有个凹印，是一只鸟。', 5);
  };

  /** 玉鸟：转过头来，张嘴鸣一声；匣里有东西应它 */
  const sing = async () => {
    sfx.click(0.8);
    const q0 = headYaw;
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.1, 0.16));
    await wait(0.25);
    await tween(0.5, (k) => birdHead.quaternion.slerpQuaternions(q0, q1, k), ease.outBack);
    sfx.bird8(0);
    const chirp = (d: number) => tween(d, (k) => (birdHead.rotation.z = 0.16 + 0.12 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k)), ease.linear);
    await chirp(0.7);
    await wait(0.35);
    // 匣里应一声：玄武面的光脉、花瓣、灯都跟着颤一下
    sfx.answer8();
    const mat = ctx.seals.mat('back');
    await tween(1.7, (k) => {
      const a = Math.sin(Math.PI * k) * Math.max(0, Math.cos(k * 9));
      mat.emissiveIntensity = 1.5 + 3 * a;
      works.lotus(1 - 0.05 * a);
      base.gild(9, 0.12 + 0.3 * a);
    }, ease.linear);
    mat.emissiveIntensity = 1.5;
    sfx.bird8(1);
    void chirp(0.6);
    hud.say('玉鸟叫了一声，匣里有东西应它。', 4);
  };

  /** 金钉：小音筒转起来，奏第六关那一句 */
  let playing = 0;
  const melody = async () => {
    const me = ++playing;
    const beat = 0.2;
    const f = (row: number) => 1046.5 * (81 / LUSHU[row === JADE ? QING_LU : BELL_FRONT[row]]);
    hud.say('小铜筒转起来了。是那台钟敲过的曲子。', 5);
    let a = 0;
    let at = 0;
    for (const [b, row] of TUNE) {
      const d = (b - at) * beat;
      at = b;
      const a0 = a;
      a += (d / beat) * 0.2;
      if (d) await tween(d, (k) => works.drum(a0 + (a - a0) * k), ease.linear);
      if (me !== playing) return;
      sfx.box8(f(row), row === JADE ? 0.8 : 0.62);
    }
    const a0 = a;
    await tween(1.4, (k) => works.drum(a0 + 0.7 * k), ease.out);
  };

  // ---------------------------------------------------------------- 转：齿轮、月盘、护心镜
  type Turn = 'chi8' | 'yue8' | 'jing8';
  const isTurn = (p: Part): p is Turn => p === 'chi8' || p === 'yue8' || p === 'jing8';
  const DONE: Record<Turn, string> = { chi8: F.gear, yue8: F.moon, jing8: F.lock };
  const pivot: Record<Turn, THREE.Object3D> = { chi8: works.axle.gear, yue8: works.axle.dial, jing8: works.axle.lock };
  const turning = (p: Part): p is Turn => isTurn(p) && has(fixed(p)) && !has(DONE[p]);
  const show = (p: Turn) => {
    if (p === 'chi8') {
      works.gears(now.gear);
      base.spin(now.gear * TAU * 0.5);
    } else if (p === 'yue8') works.dial(pull(now.moon));
    else works.axle.lock.rotation.z = (-pull(now.lock) * Math.PI) / 180;
  };
  let last: number | null = null;
  let tooth = 0;
  /** 抓着的是三只齿轮里的哪一只 */
  let cog = 0;
  /** 手转了多少（弧度，逆时针为正） */
  const feed = (p: Turn, d: number) => {
    if (p === 'chi8') {
      // 三只互相咬着：抓哪只哪只跟着手，别的跟着它走
      now.gear = clamp(now.gear - (d * works.cogs()[cog].per) / TAU, -GEAR_TURNS, GEAR_TURNS);
      const n = Math.floor(now.gear * 18);
      if (n !== tooth) {
        tooth = n;
        sfx.pawl(0.6);
        if (n % 4 === 0) sfx.gear(0.35);
      }
    } else {
      const key = p === 'yue8' ? 'moon' : 'lock';
      const was = home0(now[key]);
      now[key] = wrapDeg(now[key] - (d * 180) / Math.PI);
      const n = Math.floor(now[key] / (p === 'yue8' ? 15 : 20));
      if (n !== tooth) {
        tooth = n;
        if (p === 'yue8') sfx.click(0.35);
        else sfx.scrape(0.4);
      }
      // 快对准了：咔一声
      if (!was && home0(now[key])) (sfx.latch(), p === 'jing8' && sfx.clunk(0.4));
    }
    show(p);
  };
  const turnBy = (p: Turn, amount: number, dur: number) => {
    let k0 = 0;
    return tween(dur, (k) => {
      const d = (k - k0) * amount;
      k0 = k;
      if (p === 'chi8') {
        now.gear = clamp(now.gear + d, -GEAR_TURNS, GEAR_TURNS);
        const n = Math.floor(now.gear * 18);
        if (n !== tooth) {
          tooth = n;
          sfx.pawl(0.6);
        }
        show(p);
      } else feed(p, (-d * Math.PI) / 180);
    }, ease.inOut);
  };
  const atEnd = (p: Turn) => (p === 'chi8' ? Math.abs(now.gear) >= GEAR_TURNS - 0.03 : home0(p === 'yue8' ? now.moon : now.lock));
  /** 手松开：快对准的自己归正，转到头的往下走 */
  const release = (p: Turn) => {
    save();
    if (!atEnd(p)) return;
    void env.play(async () => {
      const key = p === 'chi8' ? 'gear' : p === 'yue8' ? 'moon' : 'lock';
      const a = p === 'chi8' ? now.gear : pull(now[key]);
      const b = p === 'chi8' ? Math.sign(now.gear) * GEAR_TURNS : 0;
      await tween(0.25, (k) => {
        now[key] = a + (b - a) * k;
        if (p === 'chi8') show(p);
        else if (p === 'yue8') works.dial(now.moon);
        else works.axle.lock.rotation.z = (-now.lock * Math.PI) / 180;
      }, ease.out);
      now[key] = b;
      state.batch(() => {
        state.set(DONE[p]);
        save();
      });
      if (p === 'chi8') await geared();
      else if (p === 'yue8') await mooned();
      else await locked();
    });
  };

  /** 滑板让到头了：露出小方眼 */
  const geared = async () => {
    sfx.clunk(0.9);
    jolt(rig, 0.014);
    void glint('ding8');
    hud.say('滑板让开了，后头有一个小方眼。', 4);
    await wait(0.3);
  };
  /** 满月到了窗口：窗亮了，银线绕过墙角，照到正面，大圆座的盖子张开 */
  const mooned = async () => {
    sfx.latch();
    sfx.bell(659.25, 0.12, 0, 3);
    await tween(0.7, (k) => works.moonlit(k), ease.out);
    void env.cam('jiao_ws', 1.4);
    sfx.moon8();
    await tween(2.3, (k) => works.thread(k), ease.inOutSine);
    sfx.creak5(0.9, 0.4);
    sfx.slide(1.2, 0.6);
    void env.cam('zuo_s', 1.5);
    await tween(1.5, (k) => works.cover(k), ease.inOutSine);
    sfx.clunk(0.5);
    void glint('jing8');
    hud.say('月光绕到正面，大圆座的盖子开了。', 4);
  };
  /** 龙正了：四根铜栓顶住，匣顶张开 */
  const locked = async () => {
    sfx.clunk(1);
    jolt(rig, 0.02);
    await tween(0.3, (k) => works.bolts(k), ease.outBack);
    sfx.latch();
    hud.say('亮珠落进缺口，四根铜栓咬住了它。', 3);
    await wait(0.6);
    await env.show.rise();
  };

  // ---------------------------------------------------------------- 点、拖
  const inCloseup = () => rig.current.id !== 'xia8';
  /** 拿着东西点座 */
  const offer = (p: Part) => {
    const h = inv.held;
    if (!h) return false;
    if (h === p) {
      if (seatOpen(p, has)) void place(p);
      else {
        sfx.deny();
        hud.say(shut(p), 4);
      }
      return true;
    }
    sfx.deny();
    if (h === 'lens') hud.say('镜子放不进这里。', 3.5);
    else if (h === 'muxin') hud.say('木心放不进这里。', 3.5);
    else hud.say(SEATS[h as Part].wrong, 3.5);
    return true;
  };
  /** 座还盖着 */
  const shut = (p: Part) =>
    p === 'niao8' ? '莲花还合着。东面那个小圆窝里要是有了火，它会开。' : p === 'ding8' ? (has(fixed('chi8')) ? '滑板还没让到头。' : '一块滑板盖着。左边那排齿轮连着它，还转不动。') : '盖子合得很严。一道细银线从西面绕过来，连着它。';
  /** 都做完了再点它：小小应一下，不哑 */
  const again = (p: Part) => {
    if (p === 'niao8') {
      sfx.bird8(1);
      void tween(0.6, (k) => (birdHead.rotation.z = 0.16 + 0.12 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k)), ease.linear);
    } else if (p === 'ding8') void melody();
    else if (p === 'zhu8') {
      sfx.crackle(1);
      void tween(0.9, (k) => base.lamps(base.lampCount * (k < 1 ? 0.5 + 0.5 * Math.abs(Math.cos(k * Math.PI)) : 1)), ease.linear);
    } else {
      sfx.click(0.5);
      hud.say(p === 'chi8' ? '转到头了。' : p === 'yue8' ? '满月停在窗口里，亮着。' : '四根铜栓咬着它，拧不动了。', 2.6);
    }
  };
  /** 转的时候绕着谁 */
  const axis = (p: Turn) => (p === 'chi8' ? works.cogs()[cog].at : pivot[p]);
  /** 手落在三只齿轮里哪一只上：两只咬着的地方是界。落在它正上头、正下头也算当中那只，绕着它画大圈照样转得动 */
  const nearest = (c: DragCtx) => {
    const list = works.cogs();
    const mid = list[0].at;
    mid.parent!.updateWorldMatrix(true, false);
    const ray = c.ray.clone().applyMatrix4(mid.parent!.matrixWorld.clone().invert());
    const x = ray.origin.x + (ray.direction.x * (mid.position.z - ray.origin.z)) / ray.direction.z - mid.position.x;
    if (Math.abs(x) <= list[0].r) return 0;
    return list.findIndex(({ at }, i) => i > 0 && Math.sign(at.position.x) === Math.sign(x));
  };
  /** 哪几处空位说过长什么样了 */
  const told = new Set<Part>();
  const press = (p: Part) => {
    if (offer(p)) return;
    if (mouth.has(p)) return;
    if (turning(p)) {
      // 点一下走一格
      void env.play(async () => {
        if (p === 'chi8') await turnBy(p, now.gear < 0 ? -0.25 : 0.25, 0.45);
        else {
          const a = p === 'yue8' ? now.moon : now.lock;
          await turnBy(p, -Math.sign(a || 1) * Math.min(Math.abs(a), p === 'yue8' ? 45 : 60), 0.4);
        }
      }).then(() => release(p));
      return;
    }
    if (has(fixed(p))) return again(p);
    if (!seatOpen(p, has)) {
      sfx.deny();
      return hud.say(shut(p), 4.5);
    }
    if (inv.has(p)) {
      // 不报零件的名字：手里有合用的，是人自己比出来的
      sfx.tick(0.6);
      const again = told.has(p);
      told.add(p);
      return hud.say(again ? PICK : SEATS[p].miss, 4);
    }
    told.add(p);
    void env.trips.ask(p);
  };

  // 小鸟的凹印、月盘跟着座转，点区另放在面上，稳稳当当
  for (const p of PARTS) {
    const s = S[p];
    const f = base.faces[s.face];
    // 正面三座挨得近：点区薄一点，斜着看过去才不会挡在邻座前头
    const deep = s.face === 's' ? 0.3 : 0.7;
    const near = padBox(s.size[0], s.size[1], deep, [s.at[0], s.at[1], deep / 2 - 0.1], f);
    const far = new THREE.Mesh(near.geometry, padMat());
    far.position.copy(near.position);
    f.add(far);
    const on = () => env.live() && has(F.key) && !has(F.lens) && !busy.on;
    let held = false;
    // 按着推到底的那一下，松手不再算点它一下
    let spent = false;
    input.add(near, {
      name: SEATS[p].gap,
      views: ['xia8'],
      enabled: () => on() && inCloseup(),
      onDragStart: (c) => {
        spent = false;
        // 推到底的那一下是锁着手松开的，收不到松手：这里清掉，不然装好以后头一回转它，松手不算数
        held = false;
        last = null;
        if (mouth.has(p) && !inv.held) {
          pushing = p;
          held = true;
          tickAt = Math.floor(mouth.get(p)! * 4);
        } else if (turning(p)) {
          if (p === 'chi8') cog = nearest(c);
          last = angleAround(c.ray, axis(p), Z, X);
        }
      },
      onDrag: (c) => {
        if (!turning(p) || last === null) return;
        const a = angleAround(c.ray, axis(p), Z, X);
        if (a === null) return;
        feed(p, Math.atan2(Math.sin(a - last), Math.cos(a - last)));
        last = a;
        // 齿轮转到头了：不等松手，滑板当场让开
        if (p === 'chi8' && atEnd(p)) {
          last = null;
          release(p);
        }
      },
      onDragEnd: (c: DragCtx) => {
        if (held) {
          held = false;
          spent = true;
          // 点一下、推一把都一路到底；只按着没推、又早早松了手，才弹回来
          if (!c.click && Math.hypot(c.totalDx, c.totalDy) < 14 && (mouth.get(p) ?? 0) <= 0.55) {
            pushing = null;
            sfx.tick(0.4);
            hud.say('它又退了出来。按住，往里推到底。', 3);
          }
          return;
        }
        if (last !== null) {
          last = null;
          if (!c.click && turning(p)) {
            release(p);
          }
        }
      },
      onClick: () => {
        if (spent) return;
        press(p);
      },
    });
    // 总览里点座：先凑近；手里拿着东西就直接搁上去
    input.add(far, {
      name: SEATS[p].gap,
      views: ['xia8'],
      cursor: 'zoom-in',
      enabled: () => on() && !inCloseup(),
      onClick: () => {
        const h = inv.held;
        void env.cam(SEATS[p].seat, 0.9).then(() => {
          if (h && inv.held === h) offer(p);
        });
      },
    });
  }

  // ---------------------------------------------------------------- 举镜：空座上浮出信物的影子
  const ghosts = PARTS.map((p) => {
    const g = ghostOf(S[p].model, ctx.lens.glowMat(undefined, 0x58c8f0, p === 'jing8' ? 0.3 : 0.42));
    works.mount[p].add(g);
    ctx.lens.add(g, 1);
    return [p, g] as const;
  });
  stage.onUpdate((_dt, t) => {
    if (!ctx.lensOn && ctx.lens.amount < 0.01) return;
    for (const [p, g] of ghosts) {
      g.visible = ctx.lens.amount > 0.01 && env.live() && has(F.key) && !has(fixed(p)) && !mouth.has(p) && seatOpen(p, has);
      (g.material as THREE.Material).opacity = ctx.lens.amount * (0.75 + 0.25 * Math.sin(t * 2.6));
    }
  });

  return {
    glint,
    async home(p) {
      if (inv.has(p)) inv.held = p;
      inv.refresh();
      await env.cam(SEATS[p].seat, 1.25);
      if (seatOpen(p, has)) void glint(p, 1.2);
      else hud.say(p === 'jing8' ? '大圆座还盖着。先收着它。' : p === 'ding8' ? '小方眼还盖着。先收着它。' : '莲花还合着。先收着它。', 4);
    },
    fit: fitGear,
    settle() {
      fitGear();
      mouth.clear();
      pushing = null;
      playing++;
      Object.assign(now, readNow(has, (k, d) => state.get(k, d)));
      for (const p of PARTS) {
        S[p].model.visible = has(fixed(p));
        if (has(fixed(p))) seat(p, 1);
      }
      works.claws(has(fixed('zhu8')) ? 1 : 0);
      base.lamps(has(fixed('zhu8')) ? base.lampCount : 0);
      works.lotus(has(fixed('zhu8')) ? 1 : 0);
      if (has(fixed('niao8'))) birdHead.rotation.set(0, 0.1, 0.16);
      else birdHead.quaternion.copy(headYaw);
      tooth = Math.floor(now.gear * 18);
      show('chi8');
      show('yue8');
      show('jing8');
      works.moonlit(has(F.moon) ? 1 : 0);
      works.thread(has(F.moon) ? 1 : 0);
      works.cover(has(F.moon) ? 1 : 0);
      works.bolts(has(F.lock) ? 1 : 0);
    },
  };
}
