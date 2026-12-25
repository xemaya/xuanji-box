import * as THREE from 'three';
import { rayOnPlane, type DragCtx } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { buildLens } from '../items';
import { Pile, place, plate, ruyi } from './craft5';
import { addGap, padBox, type L5Env } from './env5';
import type { Gai } from './gai5';
import { Y90 } from './lian5';
import { fixed, L5_FLAG, L5_SAVE, lit, rackReady, readSpin, readStep, SPIN_OK, spotAt, stick, TILT_HIT, toothAt, TILT_N, TURN_N, wrapDeg, type L5Now, type Spot } from './logic';
import { buildCheng, buildHeye } from './parts5';
import { footAt, LENS_K, LOTUS, RACK, STAND, STRUT, SUN, TILT } from './size5';
import type { Ying } from './ying5';

/**
 * 浅盘里折着的紫檀镜架。下沿铰在盘前头，两边各一根撑杆，脚踩着盘里一条铜齿。
 * 开局折歪了，斜着顶住盖子；盖一掀它落平。撑杆补上，它翻起来立住；荷叶托推进下沿的槽，叶子一片片张开；镜子搁在荷叶上。
 * 镜子朝着日头以后有两样动作，都是连着的：按着架子前后倾，影子跟着上下走；影子进了圆盘，镜子在荷叶上转，影子里的鸟跟着转。
 */
export interface Jia {
  /** 架子抬到多少（弧度），歪多少 */
  set(a: number, skew?: number): void;
  now(): number;
  /** 盖子掀开以后，歪着的架子落平 */
  settle(dur: number): Promise<void>;
  /** 镜子在不在架上 */
  lensOn(): boolean;
  setLens(on: boolean): void;
  /** 镜子（世界坐标里取它在哪儿） */
  lens: THREE.Group;
  /** 折回去的光有多强：0 没有，1 正午当头 */
  shine(k: number): void;
  /** 光眼下落在哪儿，说一句 */
  say(): string;
  /** 照眼下的光重摆 ying5 的镜头 */
  look(): void;
  /** 花影淡下去：字条露出来的时候，影子要让一让（1 全亮，0 只剩一层） */
  veil(k: number): void;
  heye: { root: THREE.Group; open(k: number): void };
  /** 荷叶托绕自己转多少（信物那一下用） */
  spin(a: number): void;
  /** 照眼下的 flag 落位 */
  restore(): void;
}

/** 开局卡歪的样子 */
const JAM = 0.585;

/** 光落在哪儿，说一句看见的 */
const SEEN: Record<Spot, string> = {
  房梁: '光打在房梁上，好大一团影子。',
  竹帘: '影子滑下来，落在竹帘上。',
  盖沿: '影子搭在盖沿上，一半进了盖子。',
  盖里: '影子滑进盖子里了，在圆盘上头。',
  盘沿: '影子的下半边进了圆盘。',
  圆盘: '影子正好落满圆盘。鸟歪着，爪子够不着枝。',
  盘下: '影子溜到圆盘底下，落在花枝上。',
};

export function setupJia(env: L5Env, gai: Gai, ying: Ying, now: () => L5Now, check: () => void, o: { idle: () => void }): Jia {
  const { ctx, has, active, busy, root, lac, st } = env;
  const { input, state, sfx, hud, inv, rig, mats } = ctx;
  const { wood, bronze, gold, dark } = lac;
  const F = L5_FLAG;

  // =====================================================================
  //  架子
  // =====================================================================
  const frame = new THREE.Group();
  frame.position.set(0, RACK.y, RACK.z);
  root.add(frame);
  {
    const p = new Pile();
    const [w, l] = [RACK.w, RACK.l];
    const X = w / 2 - 0.05;
    // 两根立框，上下两道横枨；框面起一道线
    for (const s of [-1, 1]) {
      p.block(wood, [0.1, 0.085, l - 0.06], [s * X, 0, -l / 2 + 0.03], { c: 0.014 });
      p.block(gold, [0.012, 0.006, l - 0.3], [s * X, 0.044, -l / 2], { c: 0.002 });
      p.ball(wood, 0.062, [s * X, 0, -l + 0.02], [1, 0.9, 1.2]);
      p.nail(gold, 0.02, [s * X, 0, -l - 0.05], 'z', -1);
      p.rod(bronze, 0.044, 0.12, [s * X, 0, 0], 'x', 16);
    }
    p.block(wood, [w - 0.1, 0.075, 0.1], [0, 0, -0.06], { c: 0.014 });
    p.block(wood, [w - 0.1, 0.075, 0.09], [0, 0, -0.33], { c: 0.014 });
    p.block(wood, [w - 0.1, 0.075, 0.09], [0, 0, -l + 0.16], { c: 0.014 });
    // 搭脑：一道云头，两边卷着
    p.add(wood, plate(ruyi(0.72, 0.3, 0.5), 0.05, { bevel: 0.012 }), place([0, -0.025, -l + 0.2], [-Y90, 0, 0]));
    p.add(bronze, plate(ruyi(0.34, 0.16, 0.4), 0.01, { bevel: 0.003 }), place([0, 0.026, -l + 0.13], [-Y90, 0, 0]));
    for (const s of [-1, 1]) p.add(wood, plate(ruyi(0.26, 0.24, 0.3), 0.04, { bevel: 0.01 }), place([s * 0.46, -0.02, -l + 0.18], [-Y90, 0, -s * 0.5], [1, 1, 1]));
    // 四角的角牙
    for (const [x, z, a] of [[-X, -0.36, 2.36], [X, -0.36, -2.36], [-X, -l + 0.2, 0.8], [X, -l + 0.2, -0.8]] as const) p.add(wood, plate(ruyi(0.2, 0.24, 0.4), 0.035, { bevel: 0.008 }), place([x, -0.018, z], [-Y90, 0, -a]));
    // 镜子背后托着的一圈和四根弯枨
    p.hoop(wood, 0.5, 0.034, [0, 0.03, -RACK.lens], 'y', 48, 10);
    p.hoop(bronze, 0.5, 0.009, [0, 0.066, -RACK.lens], 'y', 48, 6);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      p.block(wood, [0.36, 0.045, 0.05], [Math.cos(a) * 0.66, 0.015, -RACK.lens + Math.sin(a) * 0.62], { rot: [0, -a, 0], c: 0.01 });
    }
    // 下沿的燕尾槽：两根铜条夹一道缝，左头堵着，右头敞着
    p.block(dark, [w - 0.22, 0.02, 0.17], [0, -0.012, LOTUS.z], { c: 0.004 });
    for (const s of [-1, 1]) p.block(dark, [w - 0.22, 0.05, 0.045], [0, 0.02, LOTUS.z + s * 0.085], { c: 0.008, shape: (v) => { if (v.y > 0.02) v.z -= s * 0.018; } });
    p.block(dark, [0.05, 0.05, 0.2], [-(w - 0.22) / 2 + 0.02, 0.02, LOTUS.z], { c: 0.008 });
    for (const x of [-0.62, -0.32, 0.32, 0.62]) for (const s of [-1, 1]) p.nail(gold, 0.011, [x, 0.046, LOTUS.z + s * 0.088], 'y');
    // 两边的榫窝：铜套，当中一只黑眼
    for (const s of [-1, 1]) {
      p.block(bronze, [0.03, 0.12, 0.2], [s * (w / 2 + 0.008), 0, -STRUT.at], { c: 0.01 });
      p.hoop(bronze, 0.056, 0.017, [s * (w / 2 + 0.026), 0, -STRUT.at], 'x', 24, 8);
      p.rod(dark, 0.045, 0.02, [s * (w / 2 + 0.02), 0, -STRUT.at], 'x', 20);
      for (const z of [-0.08, 0.08]) p.nail(gold, 0.012, [s * (w / 2 + 0.024), 0, -STRUT.at + z], 'x', s);
    }
    p.build(frame);
  }

  // ---- 撑杆：一边原有，一边要补
  const struts = [-1, 1].map((s) => {
    const g = new THREE.Group();
    g.position.x = s * STRUT.x;
    root.add(g);
    const c = buildCheng(mats);
    g.add(c);
    return { g, c };
  });

  // ---- 荷叶托、镜子
  const heye = buildHeye(mats);
  const turner = new THREE.Group();
  turner.position.set(0, 0.035, LOTUS.z);
  frame.add(turner);
  turner.add(heye.root);
  const lens = new THREE.Group();
  lens.position.set(0, RACK.lift, -RACK.lens);
  frame.add(lens);
  const own = buildLens(mats);
  own.rotation.x = -Y90;
  own.scale.setScalar(LENS_K);
  const turn = new THREE.Group();
  turn.add(own);
  lens.add(turn, st.spark);
  st.spark.position.set(0, 0.06, 0);
  {
    // 镜缘上一圈细刻线：镜面光溜溜的，转没转全看它
    const p = new Pile();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const long = i % 3 === 0;
      p.block(long ? gold : dark, [long ? 0.045 : 0.03, 0.006, long ? 0.012 : 0.008], [Math.cos(a) * 0.548, 0.066, Math.sin(a) * 0.548], { rot: [0, -a, 0], c: 0.002 });
    }
    p.build(turn);
  }
  lens.visible = false;

  // =====================================================================
  //  姿势和光
  // =====================================================================
  let angle = 0;
  const set = (a: number, skew = 0) => {
    angle = a;
    frame.rotation.set(a, 0, skew);
    const py = RACK.y + STRUT.at * Math.sin(a);
    const pz = RACK.z - STRUT.at * Math.cos(a);
    // 脚划过一排细齿，一颗一颗地跳
    const comb = a > 0.02 && a < STAND ? 0.012 * Math.abs(Math.sin((footAt(a) / 0.042) * Math.PI)) : 0;
    const foot = footAt(a);
    const rot = Math.atan2(STRUT.floor + comb - py, pz - foot);
    struts.forEach(({ g }, k) => {
      g.position.y = py + (k ? 1 : -1) * STRUT.x * skew;
      g.position.z = pz;
      g.rotation.x = rot;
    });
    if (power) {
      light();
      if (held !== 'tilt' && !panning) look();
    }
  };

  let held: '' | 'tilt' | 'spin' | 'tug' = '';
  /** 镜头正往新的地方挪：挪的次数，再一把抓住就作废 */
  let panning = false;
  let pan = 0;
  let power = 0;
  let veil = 1;
  const from = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const sunAt = new THREE.Vector3(...SUN);
  /** 镜子怎么摆，光就怎么走：入射、法线、反射都照真的算 */
  const light = () => {
    if (!lens.visible || !has(F.lid)) return ying.off();
    lens.updateWorldMatrix(true, false);
    lens.localToWorld(from.set(0, 0.05, 0));
    nrm.set(0, 1, 0).transformDirection(lens.matrixWorld);
    dir.copy(from).sub(sunAt).normalize();
    dir.addScaledVector(nrm, -2 * dir.dot(nrm)).normalize();
    ying.cast(from, dir, power, veil);
  };
  /** 镜头照影子落在哪儿摆 */
  let seen = 0;
  const look = (a = angle) => {
    const v = rig.views.get('ying5');
    if (v) ying.frame(v, rig, (seen = a), env.spin.rotation.y);
  };
  /** 松了手，镜头再慢慢挪过去；不挡手，再抓住架子就停在半路 */
  const follow = async () => {
    const [from, to, n] = [seen, angle, ++pan];
    panning = Math.abs(to - from) > 1e-4;
    if (!panning) return;
    await tween(0.75, (k) => {
      if (n === pan) look(from + (to - from) * k);
    }, ease.inOutSine);
    if (n === pan) panning = false;
  };
  const shine = (k: number) => {
    power = k;
    (st.spark.material as THREE.SpriteMaterial).opacity = 0.42 * k;
    st.spark.visible = k > 0.01;
    light();
  };

  let tilt = readStep(state.get(L5_SAVE.tilt, 0), TILT_N - 1);
  /** 影子里的鸟歪着多少度（看着是顺时针） */
  let spin = 0;
  const turnTo = (deg: number) => {
    spin = deg;
    const a = (deg * Math.PI) / 180;
    turn.rotation.y = -a;
    // 荷叶托着镜子的下沿，当滚子转
    heye.roll(a * 1.9);
    ying.spin(a);
  };
  /** 日头照不照得到镜子：脸朝着日头才有 */
  const sunny = () => lens.visible && now().turn === TURN_N && !has(F.finale);
  const flare = async () => {
    const want = sunny() ? 1 : 0;
    if (want === power) return;
    const a = power;
    await tween(0.7, (k) => shine(a + (want - a) * k), ease.inOutSine);
  };

  const setLens = (on: boolean) => {
    lens.visible = on;
    if (!on) shine(0);
  };
  const restore = () => {
    tilt = readStep(state.get(L5_SAVE.tilt, 0), TILT_N - 1);
    turnTo(has(F.bloom) ? 0 : readSpin(state.get(L5_SAVE.spin, null)));
    struts[1].c.visible = has(fixed('cheng5'));
    turner.visible = heye.root.visible = has(fixed('heye5'));
    heye.open(heye.root.visible ? 1 : 0);
    turner.rotation.y = 0;
    veil = has(F.bloom) ? 0 : 1;
    setLens(has(L5_SAVE.lens));
    if (!has(F.lid)) set(JAM, 0.05);
    else set(has(F.bloom) ? TILT[TILT_HIT] : has(L5_SAVE.lens) ? TILT[tilt] : has(fixed('cheng5')) ? STAND : 0);
    look();
    shine(sunny() ? 1 : 0);
  };

  // =====================================================================
  //  装撑杆、装荷叶托
  // =====================================================================
  /** 空位自己的点区；手里正拿着那一件的时候，点架子上哪儿都算 */
  const gapPad = (part: 'cheng5' | 'heye5', at: [number, number, number], size: [number, number, number]) => {
    const g = new THREE.Group();
    frame.add(g);
    padBox(...size, at, g);
    const all = padBox(RACK.w + 0.5, 0.5, RACK.l + 0.3, [0, 0.22, -RACK.l / 2], g);
    all.visible = false;
    ctx.stage.onUpdate(() => (all.visible = inv.held === part));
    return g;
  };
  const hole = gapPad('cheng5', [RACK.w / 2 + 0.06, 0.02, -STRUT.at], [0.34, 0.34, 0.46]);
  addGap(env, {
    part: 'cheng5',
    hit: hole,
    views: ['pan5'],
    model: struts[1].c,
    glow: 0.6,
    miss: '架子这一边只剩一个空榫窝。另一边有根撑杆，这边的不见了，立不起来。',
    fit: async () => {
      const { c } = struts[1];
      c.visible = true;
      await tween(0.5, (k) => {
        c.position.set(0.55 * (1 - k), 0.25 * (1 - k), 0);
        c.rotation.x = 0.35 * (1 - k);
      }, ease.inOut);
      sfx.latch();
      await wait(0.25);
      // 两根杆一起吃劲，架子翻起来，脚一路划过铜齿，站住
      sfx.slide(0.5, 0.7);
      for (let i = 0; i < 4; i++) sfx.tick(0.5 + i * 0.12);
      await tween(0.95, (k) => set(STAND * k), (t) => ease.haul(t));
      sfx.clunk(0.8);
      jolt(rig, 0.012, 0.2);
      await tween(0.3, (k) => set(STAND + 0.035 * Math.sin(k * Math.PI)), ease.out);
      hud.say(has(fixed('heye5')) ? '镜架自己翻起来，立住了。荷叶托等着托一面镜子。' : '镜架自己翻起来，立住了。下沿那道槽还空着。', 4.5);
    },
  });
  const groove = gapPad('heye5', [0.1, 0.06, LOTUS.z], [1.5, 0.3, 0.36]);
  addGap(env, {
    part: 'heye5',
    hit: groove,
    views: ['pan5'],
    model: turner,
    glow: 0.6,
    miss: '镜架下沿有一道空槽，口窄底宽。托镜子的东西不见了。',
    fit: async () => {
      turner.visible = heye.root.visible = true;
      heye.open(0);
      sfx.slide(0.45, 0.6);
      await tween(0.7, (k) => (heye.root.position.x = 1.25 * (1 - k)), ease.stiff);
      sfx.latch();
      jolt(rig, 0.006, 0.14);
      await wait(0.2);
      // 叶子从当中往两边，一片一声
      for (let i = 0; i < 4; i++) void wait(i * 0.21).then(() => (sfx.leaf(i), i && sfx.leaf(i + 3, 0.6)));
      await tween(1.15, (k) => heye.open(k), ease.inOutSine);
      hud.say('荷叶一片片张开了，正好兜得住一面镜子的下沿。', 4);
    },
  });

  // =====================================================================
  //  搁镜
  // =====================================================================
  const put = async () => {
    busy.on = true;
    state.batch(() => {
      state.set(L5_SAVE.lens, true);
      inv.remove('lens');
    });
    if (ctx.lensOn) hud.onLens?.();
    hud.setLens(false, false);
    lens.visible = true;
    await tween(0.7, (k) => {
      lens.position.set(0.25 * (1 - k), RACK.lift + 0.75 * (1 - k), -RACK.lens - 0.12 * (1 - k));
      lens.rotation.z = -0.4 * (1 - k);
    }, ease.inOut);
    sfx.lens(true);
    sfx.leaf(4, 1.2);
    // 荷叶让镜子一压，颤一下
    void tween(0.7, (k) => heye.open(1 - 0.1 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
    await wait(0.15);
    // 镜子有分量：架子往下一坐，脚嗒嗒嗒划过几颗齿
    let last = 0;
    await tween(0.8, (k) => {
      set(STAND + (TILT[tilt] - STAND) * k);
      const n = Math.floor(k * 7);
      if (n !== last) sfx.gear(0.5 + 0.05 * (last = n));
    }, ease.thud);
    jolt(rig, 0.006, 0.14);
    state.batch(() => {
      state.set(L5_SAVE.tilt, tilt);
      state.set(L5_SAVE.spin, spin);
    });
    busy.on = false;
    if (sunny()) {
      // 退开去看：光往哪儿走，一眼就明白
      look();
      void rig.go('ying5', 1.6);
      await flare();
      hud.say(`日光照着镜子，又折了回去。${SEEN[spotAt(tilt)]}`, 5);
    } else {
      hud.say('镜子搁稳了。日头还照不到它的脸。', 4);
      o.idle();
    }
    check();
  };
  /** 光亮着，能动手对了 */
  const live = () => active() && !busy.on && !has(F.bloom) && lit(has, now());
  const inDisc = () => tilt === TILT_HIT;
  const closer = () => {
    look();
    void rig.go('ying5', 1.2);
  };

  // =====================================================================
  //  一、按着架子前后倾：影子从房梁一路滑进盖里
  // =====================================================================
  /** 手走一寸，影子走一寸一 */
  const LEAD = 1.12;
  const [HI, LO] = [TILT[0] + 0.02, -0.012];
  const STEPS = 96;
  /** 架子压到第 i 步，影子在眼下这个镜头里一共走了多少像素，折成手要走多少 */
  const travel = new Float64Array(STEPS + 1);
  const stepAt = (i: number) => HI + ((LO - HI) * i) / STEPS;
  const aimed = { p: new THREE.Vector3(), d: new THREE.Vector3() };
  /** 架子立到 a 时，光从哪儿出、往哪儿走。只算，不动架子 */
  const aimAt = (a: number) => {
    const [c, s, y] = [Math.cos(a), Math.sin(a), RACK.lift + 0.05];
    root.localToWorld(aimed.p.set(0, RACK.y + y * c + RACK.lens * s, RACK.z + y * s - RACK.lens * c));
    nrm.set(0, c, s).transformDirection(root.matrixWorld);
    aimed.d.copy(aimed.p).sub(sunAt).normalize();
    aimed.d.addScaledVector(nrm, -2 * aimed.d.dot(nrm)).normalize();
    return ying.spot(aimed.p, aimed.d);
  };
  /**
   * 抓住架子的那一刻，照眼下的镜头量一遍：每压下一点，影子在画面上走多少。
   * 影子在盖里、在梁上各走各的快慢，压在盖沿上的时候照两边各占几成折中。
   */
  const measure = () => {
    root.updateWorldMatrix(true, false);
    const cam = ctx.stage.camera;
    cam.updateMatrixWorld();
    const px = (v: THREE.Vector3) => (-v.project(cam).y * window.innerHeight) / 2;
    let was = aimAt(HI);
    let [l0, f0] = [px(was.lid), px(was.far)];
    travel[0] = 0;
    for (let i = 1; i <= STEPS; i++) {
      const at = aimAt(stepAt(i));
      const [l1, f1] = [px(at.lid), px(at.far)];
      const w = (at.past + was.past) / 2;
      travel[i] = travel[i - 1] + Math.max(0.5, (Math.abs(l1 - l0) * (1 - w) + Math.abs(f1 - f0) * w) / LEAD);
      [was, l0, f0] = [at, l1, f1];
    }
  };
  const travelOf = (a: number) => {
    const i = clamp(((a - HI) / (LO - HI)) * STEPS, 0, STEPS - 1e-6);
    const j = Math.floor(i);
    return travel[j] + (travel[j + 1] - travel[j]) * (i - j);
  };
  const angleOf = (d: number) => {
    if (d <= 0) return HI;
    for (let i = 1; i <= STEPS; i++) if (travel[i] >= d) return stepAt(i - 1 + (d - travel[i - 1]) / (travel[i] - travel[i - 1]));
    return LO;
  };
  let raw = 0;
  let last = 0;
  let grip = 0;
  const press = (c: DragCtx) => {
    raw = angleOf(grip + c.totalDy);
    set(stick(TILT, raw));
    const n = toothAt(TILT, raw);
    if (n === last) return;
    sfx.gear(0.75);
    // 影子落满圆盘的那一道，响得实
    if (n === TILT_HIT) sfx.latch();
    last = n;
  };
  const drop = async () => {
    busy.on = panning = true;
    const n = toothAt(TILT, raw);
    const a = angle;
    await tween(0.12 + 1.2 * Math.abs(TILT[n] - a), (k) => set(a + (TILT[n] - a) * k), ease.thud);
    if (n !== tilt) {
      sfx.clunk(0.45);
      const was = spotAt(tilt);
      tilt = n;
      state.set(L5_SAVE.tilt, n);
      if (n === TILT_HIT) jolt(rig, 0.005, 0.14);
      if (spotAt(n) !== was) hud.say(SEEN[spotAt(n)], 4.5);
    }
    busy.on = false;
    void follow();
    check();
  };

  // =====================================================================
  //  还没到时候：让一点，弹回来，说看得见的原因
  // =====================================================================
  let tug0 = 0;
  let tugged = false;
  /** 眼下为什么扳不动 */
  const why = () =>
    !has(fixed('cheng5')) ? '抬得起一点，手一松又躺回去。这一边少一根撑杆。'
    : !has(fixed('heye5')) ? '晃了晃，撑杆的脚咬着铜齿，又弹回来。下沿那道槽还空着。'
    : !lens.visible ? '晃了晃，撑杆的脚咬着铜齿，又弹回来。架子上还没有镜子。'
    : '晃了晃，又弹回来。日头还照不到镜子的脸。';
  const tug = (c: DragCtx) => {
    const flat = !has(fixed('cheng5'));
    const pull = -c.totalDy / 90;
    // 平躺着的只抬得起来，压不下去
    const give = flat ? 0.24 * Math.tanh(Math.max(0, pull)) : 0.1 * Math.tanh(pull);
    set(tug0 + give);
    if (tugged || Math.hypot(c.totalDx, c.totalDy) < 14) return;
    tugged = true;
    if (flat) sfx.creak5(0.3, 0.5);
    else sfx.gear(0.4);
    hud.say(why(), 4.5);
  };
  const untug = async () => {
    const d = angle - tug0;
    if (!d) return;
    busy.on = true;
    if (!tug0) {
      await tween(0.16 + Math.abs(d), (k) => set(d * (1 - k)), ease.in);
      sfx.board(0.4);
    } else {
      sfx.tick(0.8);
      await tween(0.45, (k) => set(tug0 + d * Math.cos(k * Math.PI * 3) * (1 - k) ** 2), ease.linear);
    }
    set(tug0);
    busy.on = false;
  };

  // =====================================================================
  //  二、影子进了圆盘：镜子在荷叶上转，鸟跟着转，爪子踩上枝就吸住
  // =====================================================================
  const c0 = new THREE.Vector3();
  const ex = new THREE.Vector3();
  const ey = new THREE.Vector3();
  const ez = new THREE.Vector3();
  const hit = new THREE.Vector3();
  let px = 0;
  let py = 0;
  let free = 0;
  let told = '';
  let mark = 0;
  /** 手在镜面（或圆盘）上的哪儿，按半径算 */
  const locate = (ray: THREE.Ray, disc: boolean): boolean => {
    const g = disc ? gai.ring : lens;
    g.updateWorldMatrix(true, false);
    g.getWorldPosition(c0);
    ex.set(1, 0, 0).transformDirection(g.matrixWorld);
    // 盖里那一圈的坐标：y 往盖沿，z 朝外；镜子的坐标：y 朝外，−z 往后
    ey.set(0, disc ? 1 : 0, disc ? 0 : -1).transformDirection(g.matrixWorld);
    ez.crossVectors(ex, ey);
    if (!rayOnPlane(ray, c0, ez, hit)) return false;
    hit.sub(c0);
    const R = disc ? 0.86 : 0.58;
    px = hit.dot(ex) / R;
    py = hit.dot(ey) / R;
    return true;
  };
  const shown = (d: number) => (Math.abs(d) >= SPIN_OK ? d : d * (Math.abs(d) / SPIN_OK) ** 0.9);
  const twist = (c: DragCtx, disc: boolean) => {
    const [x0, y0] = [px, py];
    if (!locate(c.ray, disc)) return;
    const [dx, dy] = [px - x0, py - y0];
    const r2 = Math.max(x0 * x0 + y0 * y0, 0.2);
    // 手逆时针走，镜子和影子都逆时针
    free = wrapDeg(free - ((x0 * dy - y0 * dx) / r2) * (180 / Math.PI));
    turnTo(shown(free));
    const m = Math.round(free / 12);
    if (m !== mark) {
      mark = m;
      sfx.tick(0.35);
    }
    if (Math.abs(free) < 5) void land();
  };
  const land = async () => {
    if (!held && busy.on) return;
    held = '';
    busy.on = true;
    const d = spin;
    await tween(0.1 + Math.abs(d) * 0.02, (k) => turnTo(d * (1 - k)), ease.settle);
    turnTo(0);
    state.set(L5_SAVE.spin, 0);
    sfx.latch();
    void tween(0.9, (k) => ying.settle(Math.sin(k * Math.PI)), ease.out);
    busy.on = false;
    check();
  };
  const rest = () => {
    if (Math.abs(free) <= SPIN_OK) return void land();
    state.set(L5_SAVE.spin, Math.round(free));
    const line = Math.abs(free) > 120 ? '鸟倒着，爪子朝了天。' : Math.abs(free) > 40 ? '鸟横过来了，爪子还悬着。' : '鸟还斜着，爪子差一点就够着枝了。';
    if (line !== told) hud.say((told = line), 3.5);
  };

  // ---- 手势。disc：抓的是盖里的影子，不是镜子
  const handle = (disc: boolean, tiltOnly: boolean) => ({
    onDragStart: (c: DragCtx) => {
      held = '';
      if (!live()) {
        // 空着手、机关也没在动，才算是在扳它
        if (busy.on || !active() || c.click) return;
        tug0 = angle;
        tugged = false;
        held = 'tug';
        return;
      }
      if (rig.current.id !== 'ying5') return;
      if (inDisc() && !tiltOnly) {
        if (!locate(c.ray, disc)) return;
        free = spin;
        mark = Math.round(free / 12);
        held = 'spin';
      } else {
        pan++;
        panning = false;
        measure();
        raw = angle;
        grip = travelOf(raw);
        last = tilt;
        held = 'tilt';
      }
    },
    onDrag: (c: DragCtx) => {
      if (!held || busy.on) return;
      if (held === 'tug') tug(c);
      else if (held === 'tilt') press(c);
      else twist(c, disc);
    },
    onDragEnd: (c: DragCtx) => {
      const h = held;
      held = '';
      if (h === 'tug') return void untug();
      // 光亮着，人还在浅盘跟前：退开去看光
      if (!h && !c.click && live() && rig.current.id !== 'ying5') return closer();
      if (!h || c.click) return;
      if (h === 'tilt') void drop();
      else rest();
    },
  });
  /** 只点了一下：颤一颤，影子跟着晃 */
  const nudge = async (tiltOnly: boolean) => {
    busy.on = true;
    if (inDisc() && !tiltOnly) {
      const d = spin;
      sfx.leaf(2, 0.6);
      hud.say('镜子在荷叶上晃了晃，影子里的鸟也跟着晃。', 3.5);
      await tween(0.9, (k) => turnTo(d + 9 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
      turnTo(d);
    } else {
      const a = angle;
      sfx.gear(0.4);
      hud.say('镜架颤了一下，影子也跟着上下晃。', 3.5);
      await tween(0.7, (k) => set(Math.max(0, a + 0.018 * Math.sin(k * Math.PI * 3) * (1 - k))), ease.linear);
      set(a);
    }
    busy.on = false;
  };

  const lensPad = padBox(1.2, 0.3, 1.2, [0, 0.1, -RACK.lens], frame);
  input.add(lensPad, {
    name: '镜架',
    views: ['pan5', 'ying5'],
    cursor: 'grab',
    enabled: () => active() && has(F.lid) && !busy.on && !has(F.bloom),
    ...handle(false, false),
    onClick: () => {
      if (live()) return rig.current.id === 'ying5' ? void nudge(false) : closer();
      if (lens.visible) {
        sfx.tick(0.5);
        return hud.say('镜子搁稳了。日头还照不到它的脸。', 4);
      }
      if (inv.held === 'lens') {
        if (rackReady(has)) return void put();
        sfx.deny();
        return hud.say(has(fixed('cheng5')) ? '下沿没有东西托着，镜子搁上去就滑下来。' : '镜架还躺着，立不起来，镜子搁不住。', 4);
      }
      if (inv.held) {
        sfx.deny();
        return hud.say('这不是搁在镜架上的。', 3);
      }
      sfx.tick(0.5);
      hud.say(rackReady(has) ? '荷叶托张开着，镜架上空着。' : has(fixed('cheng5')) ? '镜架立着，下沿那道槽空着。' : '一副折着的紫檀镜架。一边有撑杆，一边没有，它立不起来。', 4);
    },
  });
  // 架子的上沿和两根立框：抓着它总是前后倾
  const rails = new THREE.Group();
  frame.add(rails);
  padBox(1.86, 0.36, 0.56, [0, 0.04, -RACK.l - 0.06], rails);
  for (const x of [-1, 1]) padBox(0.24, 0.3, RACK.l, [x * (RACK.w / 2 + 0.02), 0.02, -RACK.l / 2], rails);
  input.add(rails, {
    name: '镜架的上沿',
    views: ['pan5', 'ying5'],
    cursor: 'ns-resize',
    enabled: () => active() && has(F.lid) && !busy.on && !has(F.bloom),
    ...handle(false, true),
    onClick: () => {
      if (live()) return rig.current.id === 'ying5' ? void nudge(true) : closer();
      sfx.tick(0.5);
      if (has(fixed('cheng5'))) return hud.say(lens.visible ? '镜架托着镜子，立得稳稳的。' : has(fixed('heye5')) ? '镜架立住了，荷叶托张开着，上头空着。' : '镜架立住了。下沿那道槽还空着。', 4);
      hud.say('抬起来，手一松又躺回去。少一根撑杆。', 4);
      busy.on = true;
      void tween(0.7, (k) => set(0.22 * Math.sin(k * Math.PI)), ease.inOutSine).then(() => {
        set(0);
        sfx.clunk(0.4);
        busy.on = false;
      });
    },
  });
  // 撑杆、两处空位也抓得着：按住拖，都是在扳架子
  struts.forEach(({ g }, k) => {
    const pad = padBox(0.24, 0.3, STRUT.len, [0, 0, -STRUT.len / 2], g);
    input.add(pad, {
      name: '镜架的撑杆',
      views: ['pan5', 'ying5'],
      cursor: 'ns-resize',
      enabled: () => active() && has(F.lid) && !busy.on && !has(F.bloom) && !inv.held && (!k || has(fixed('cheng5'))),
      ...handle(false, true),
      onClick: () => {
        if (live()) return rig.current.id === 'ying5' ? void nudge(true) : closer();
        sfx.tick(0.6);
        hud.say(has(fixed('cheng5')) ? '两根撑杆，脚咬在铜齿里。' : '只剩这一边有撑杆，独独一根，架子立不起来。', 4);
      },
    });
  });
  for (const g of [hole, groove]) Object.assign(g.userData.ia as object, handle(false, true));
  // 影子自己也抓得住：在外头就上下拖，进了圆盘就绕着圆心转
  const shade = padBox(1.8, 0.06, 1.8, [0, 0, 0], new THREE.Group());
  shade.rotation.x = Y90;
  gai.ring.add(shade);
  input.add(shade, {
    name: '影子里的鸟',
    views: ['ying5'],
    cursor: 'grab',
    enabled: () => live() && rig.current.id === 'ying5',
    ...handle(true, false),
    onClick: () => void nudge(false),
  });
  const sky = new THREE.Group();
  root.add(sky);
  padBox(9, 6, 0.1, [0, 9.4, -4.2], sky);
  padBox(4.4, 3.9, 0.1, [0, 4.6, -2.2], sky);
  input.add(sky, {
    name: '影子',
    views: ['ying5'],
    fallback: true,
    cursor: 'ns-resize',
    enabled: () => live() && rig.current.id === 'ying5' && !inDisc(),
    ...handle(false, true),
    onClick: () => hud.say(SEEN[spotAt(tilt)], 4),
  });
  ctx.stage.onUpdate(() => {
    // 横梁和竹帘只在看光的时候露出来；走开的那一下等镜头转过去再收
    const here = rig.current?.id === 'ying5';
    if (here) ying.back.visible = power > 0 || lens.visible;
    else if (!rig.busy) ying.back.visible = false;
  });

  const api: Jia = {
    set,
    now: () => angle,
    settle: async (dur) => {
      const a = angle;
      // 盖子一离开，它自己先站住，左右晃两晃，往前一栽，再啪地拍在盘底
      sfx.creak5(0.4, 0.5);
      await tween(dur * 0.5, (k) => set(a + 0.06 * k + 0.02 * Math.sin(k * Math.PI * 4), 0.05 * Math.cos(k * Math.PI * 3)), ease.linear);
      const top = angle;
      await tween(dur * 0.3, (k) => set(top * (1 - k), -0.05 * (1 - k)), (t) => t ** 2.6);
      sfx.board(1.2);
      sfx.clunk(0.7);
      jolt(rig, 0.022, 0.3);
      await tween(dur * 0.13, (k) => set(0.1 * Math.sin(k * Math.PI)), ease.linear);
      sfx.board(0.5);
      await tween(dur * 0.07, (k) => set(0.03 * Math.sin(k * Math.PI)), ease.linear);
      sfx.tick(0.6);
      set(0);
    },
    lensOn: () => lens.visible,
    setLens,
    lens,
    shine,
    veil: (k) => {
      veil = k;
      light();
    },
    say: () => SEEN[spotAt(tilt)],
    look,
    heye,
    spin: (a) => (turner.rotation.y = a),
    restore,
  };
  restore();
  return api;
}
