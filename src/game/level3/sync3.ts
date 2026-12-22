import * as THREE from 'three';
import { ease, HAUL_HIT, jolt, tween, wait } from '../../engine/tween';
import { box, hitMat, shadowed } from '../mats';
import type { L3Env } from './env3';
import { L3_FLAG, L3_SAVE, readSync, releaseOne, SYNC_K, SYNC_S, syncSolved, toggleLadder, wheelScene, type Sync } from './logic';
import { H1, JI, PL, TX, WR, WX, WY, WZ } from './xiaoyang';

const STEP_K = (Math.PI * 2) / SYNC_K;
const STEP_S = (Math.PI * 2) / SYNC_S;

/** 一格走到七成就到头：前头水斗往下沉，越沉越快；到头被天关卡住，往回弹一下才停 */
const CATCH = 0.7;
const notch = (kick: number) => (t: number) => {
  if (t < CATCH) return (t / CATCH) ** 1.7;
  const u = (t - CATCH) / (1 - CATCH);
  return 1 - kick * Math.sin(u * Math.PI * 2) * (1 - u);
};
/** 天衡跟着点头：天关先抬起来放过一斗，轮子到头那一下又落回去挡住 */
const nod = (t: number) => {
  if (t < CATCH) return Math.sin(Math.min(1, t / 0.24) * Math.PI * 0.5);
  const u = (t - CATCH) / (1 - CATCH);
  return u < 0.4 ? 1 - (u / 0.4) ** 2 : -0.16 * Math.sin(((u - 0.4) / 0.6) * Math.PI);
};

/**
 * 三、对时：红的对着针。大水轮上一只红斗，门里的画轮上一幅红框的画，各对一根金针。
 * 按住水轮顶上的金头扳手，水轮一直走，松手停在格上；两轮中间的立杆挂上、摘开链子：挂着，画轮跟着走。
 * 两只轮子都只能往前走。红的走到针下会顿一顿，好让人松手；走过了就再绕一圈，越按越快。
 */
export function setupSync(env: L3Env, aligned: () => void) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats, stage, rig } = ctx;
  const root = xy.root;
  let s: Sync = readSync(state.get(L3_SAVE.sync, null), has(L3_FLAG.sync));
  /** 画面上的两轮角度（跟着 s 走，带动画）：k 还差几格到针，c 走到第几幅 */
  const shown = { k: s[0], c: wheelScene(s) };
  const save = () => state.set(L3_SAVE.sync, [...s]);
  const th = xy.tianheng;

  // ---- 天关的扳手：垂下来的铜杆脚上伸出一根把，金头
  const lever = new THREE.Group();
  xy.guan.geometry.computeBoundingBox();
  const gb = xy.guan.geometry.boundingBox!;
  lever.position.copy(xy.guan.position).add(new THREE.Vector3(0, -(gb.max.y - gb.min.y) / 2 + 0.03, 0.04));
  // 朝右前方伸：和金针、龙头错开
  lever.rotation.order = 'YXZ';
  lever.rotation.y = 0.75;
  th.add(lever);
  {
    const arm = box(0.036, 0.036, 0.3, mats.bronze, 0.008);
    arm.position.z = 0.15;
    lever.add(arm);
    lever.add(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), mats.bronzeDark)));
    const knob = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.066, 24, 16), mats.gold));
    knob.position.z = 0.32;
    lever.add(knob);
  }
  const guanHit = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.5), hitMat()); // 竖屏里也有 44px
  guanHit.position.copy(xy.guan.position).add(new THREE.Vector3(0.16, -0.05, 0.16));
  th.add(guanHit);

  // ---- 立杆：两轮中间的座上一根铜杆，扳左挂上链子，扳右摘开；一根横拉杆通到后头的链轮
  const stand = new THREE.Group();
  stand.position.set(-0.1, PL, 0.86);
  root.add(stand);
  const stick = new THREE.Group();
  stick.position.y = 0.07;
  stand.add(stick);
  {
    const base = box(0.34, 0.07, 0.17, mats.bronzeDark, 0.012);
    base.position.y = 0.035;
    stand.add(base);
    const groove = box(0.22, 0.012, 0.03, mats.iron);
    groove.position.y = 0.071;
    stand.add(groove);
    const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.52, 14), mats.bronze));
    pole.position.y = 0.26;
    stick.add(pole);
    const knob = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.058, 24, 16), mats.gold));
    knob.position.y = 0.55;
    stick.add(knob);
    const link = box(0.022, 0.022, 1.06, mats.bronze, 0.004);
    link.position.set(0, 0.2, -0.53);
    stick.add(link);
  }
  const stickHit = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.3), hitMat());
  stickHit.position.copy(stand.position).add(new THREE.Vector3(0, 0.34, 0));
  root.add(stickHit);
  const LEAN = 0.4;
  /** 1 = 挂着，0 = 摘开 */
  const setHung = (k: number) => {
    stick.rotation.z = LEAN * (2 * k - 1);
    xy.chain.rotation.z = 0.1 * (1 - k);
    xy.chain.position.z = WZ - 0.45 + 0.05 * (1 - k);
  };

  // ---- 两根金针：红的到了针下，针亮起来
  const needle = (h: number, r: number) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.3 });
    const m = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 20).rotateX(Math.PI), mat));
    root.add(m);
    return { m, mat };
  };
  const nS = needle(0.13, 0.036);
  nS.m.position.set(TX, JI.y + 0.64 * JI.k + 0.05, JI.z + 0.1);
  {
    // 门楣底下伸一根细杆吊着针
    const top = PL + 0.12 + H1 - 0.2;
    const y0 = nS.m.position.y + 0.06;
    const rod = box(0.018, top - y0, 0.018, mats.gold, 0.004);
    rod.position.set(TX, (top + y0) / 2, nS.m.position.z);
    root.add(rod);
  }
  const nK = needle(0.13, 0.036);
  nK.m.position.set(WX, WY + WR + 0.13, WZ + 0.25);

  // ---- 止轮签：师父插在天衡支点旁的一根竹签，系红穗（结局抽它）
  const pin = new THREE.Group();
  pin.position.set(0.12, 0.02, 0.07);
  th.add(pin);
  const tasselMat = new THREE.MeshStandardMaterial({ color: 0x9a1c14, emissive: 0xc02a1c, emissiveIntensity: 0, roughness: 0.8 });
  {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 10), new THREE.MeshStandardMaterial({ color: 0xc49a5c, roughness: 0.6 }));
    rod.position.y = 0.05;
    pin.add(rod);
    // 红穗从签头垂下来
    // 穗子：一颗结、一道箍、一束散开的线
    const tassel = new THREE.Group();
    tassel.position.set(0.05, 0.25, 0.025);
    pin.add(tassel);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 6).rotateZ(0.9), tasselMat);
    string.position.set(-0.025, 0.02, 0);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), tasselMat);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.006, 8, 16).rotateX(Math.PI / 2), mats.gold);
    band.position.y = -0.026;
    tassel.add(string, knot, band);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const r = i % 2 ? 0.012 : 0.02;
      const th1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.004, 0.17, 5), tasselMat);
      th1.position.set(Math.cos(a) * r, -0.11, Math.sin(a) * r);
      th1.rotation.set(-Math.sin(a) * 0.07, 0, Math.cos(a) * 0.07);
      tassel.add(th1);
    }
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 8, 16), tasselMat);
    cord.position.y = 0.28;
    pin.add(cord);
  }
  const pinHit = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.66, 0.24), hitMat()); // 竖屏 44px：模型细，点的范围放宽
  pinHit.position.copy(pin.position).add(new THREE.Vector3(0, 0.1, 0));
  th.add(pinHit);

  // ---- 落到当前状态
  const drawWheels = () => {
    xy.wheel.rotation.z = Math.PI / 2 + shown.k * STEP_K;
    xy.jiLun.rotation.z = shown.c * STEP_S;
    xy.bucket(has(L3_FLAG.pots), shown.k - Math.round(shown.k));
  };
  setHung(s[2]);
  drawWheels();

  const check = async () => {
    if (!syncSolved(s)) return;
    state.set(L3_FLAG.sync);
    holding = false;
    await wait(0.35);
    sfx.solve();
    aligned();
  };
  /** 对上了以后再点扳手、立杆、轮子：不再动它们，说一句眼下该看哪儿 */
  const settled = () => {
    sfx.tick(0.5);
    hud.say('两只轮子都对上了。要它自己走，看左边横梁上那根系红穗的竹签。', 4.5);
  };
  // 针到了就亮；对上以后、还没抽签：红穗一明一暗
  stage.onUpdate((dt, t) => {
    const on = active() && has(L3_FLAG.pots);
    const lit = (mat: THREE.MeshStandardMaterial, hit: boolean) => {
      const to = on && hit ? 2.6 : 0.9;
      mat.emissiveIntensity += (to - mat.emissiveIntensity) * (1 - Math.exp(-dt * 12));
    };
    lit(nK.mat, Math.abs(shown.k) < 0.08);
    lit(nS.mat, Math.abs(shown.c % SYNC_S) < 0.05);
    tasselMat.emissiveIntensity = has(L3_FLAG.sync) && active() ? 0.9 + 0.7 * Math.sin(t * 3.2) : 0;
    if (holding && (input.locked || rig.current.id !== 'esc' || !active())) holding = false;
  });

  // =====================================================================
  //  按住扳手：一格接一格地走，松手停在格上
  // =====================================================================
  let holding = false;
  /** 正走着的时候又点了几下：接着走这么多格，别丢 */
  let pending = 0;
  let pumping = false;
  /** 上次说「链子挂着 / 摘着」时是哪一种 */
  let toldHung = -1;

  const deny = () => {
    sfx.deny();
    void tween(0.3, (k) => (lever.rotation.x = 0.25 * Math.sin(k * Math.PI)));
    hud.say('龙头不滴水，水斗是空的，扳了也不走。先让高处的水下来。', 4);
  };

  const step = async (n: number) => {
    const next = releaseOne(s);
    const k0 = shown.k;
    const c0 = shown.c;
    const dc = s[2];
    s = next;
    save();
    // 起头一格慢一点，走上八格就快起来：绕一整圈也只要几秒
    const dur = n > 8 ? 0.17 : 0.32;
    const go = notch(n > 8 ? 0.05 : 0.1);
    // 响和那一顿都落在卡住的一刻
    void wait(dur * CATCH).then(() => {
      sfx.clunk(n > 8 ? 0.35 : 0.6);
      if (!n) jolt(rig, 0.008, 0.16);
    });
    await tween(
      dur,
      (t) => {
        const k = go(t);
        shown.k = k0 - k;
        shown.c = c0 + dc * k;
        th.rotation.z = 0.034 * nod(t);
        drawWheels();
      },
      ease.linear,
    );
    th.rotation.z = 0;
    shown.k = s[0];
    shown.c = wheelScene(s);
    drawWheels();
    // 红的走到针下：顿一顿，亮一下
    if (s[0] === 0 || (s[2] && s[1] === 0)) {
      sfx.latch();
      for (let t = 0; t < 6 && holding && !syncSolved(s); t++) await wait(0.1);
    }
  };

  const pump = async () => {
    if (pumping) return;
    pumping = true;
    busy.on = true;
    await tween(0.1, (k) => (lever.rotation.x = 0.4 * k));
    if (toldHung !== s[2]) {
      toldHung = s[2];
      hud.say(s[2] ? '链子挂着，两只轮子一起走。松手就停，点一下只走一格。' : '链子摘着，只有水轮走，门里的画轮不动。两轮中间那根斜杆管链子。', 5);
    }
    let n = 0;
    do {
      await step(n++);
      if (pending > 0 && !holding) pending--;
      else if (!holding) break;
    } while (active() && !syncSolved(s) && n < 200);
    pending = 0;
    await tween(0.12, (k) => (lever.rotation.x = 0.4 * (1 - k)));
    pumping = false;
    busy.on = false;
    if (s[0] === 0 && s[1] === 0 && !s[2]) hud.say('两处红的都对着针了，链子还摘着。点中间那根斜杆，把它挂上。', 5);
    await check();
  };

  input.add(guanHit, {
    name: '金头扳手',
    views: ['esc'],
    cursor: 'pointer',
    enabled: () => active() && (!busy.on || pumping),
    onDragStart: () => {
      if (has(L3_FLAG.sync)) return;
      if (!has(L3_FLAG.pots)) return;
      if (pumping) pending = Math.min(pending + 1, 6);
      holding = true;
      void pump();
    },
    onDragEnd: () => (holding = false),
    onClick: () => {
      if (has(L3_FLAG.sync)) settled();
      else if (!has(L3_FLAG.pots)) deny();
    },
  });

  /** 对上了以后这几样还接点击（只回一句 settled），别的时候照旧 */
  const idle = () => active() && !busy.on;
  const wheelHit = new THREE.Mesh(new THREE.CylinderGeometry(WR * 0.85, WR * 0.85, 0.04, 24), hitMat());
  wheelHit.rotation.x = Math.PI / 2;
  wheelHit.position.set(WX, WY, WZ - 0.08);
  root.add(wheelHit);
  input.add(wheelHit, {
    name: '水轮',
    views: ['esc'],
    fallback: true,
    enabled: idle,
    onClick: () => (has(L3_FLAG.sync) ? settled() : hud.say('水轮推不动。按住它顶上的金头扳手，它才一格一格往前走。', 5)),
  });
  const faceHit = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.04, 24), hitMat());
  faceHit.rotation.x = Math.PI / 2;
  faceHit.position.set(TX, JI.y, JI.z + 0.05);
  root.add(faceHit);
  input.add(faceHit, {
    name: '画轮',
    views: ['esc'],
    fallback: true,
    enabled: idle,
    onClick: () => (has(L3_FLAG.sync) ? settled() : hud.say('门里这只画轮推不动，它由链子带着走，两轮中间那根斜杆管链子。红框的那一幅，是满月当头。', 5)),
  });

  input.add(stickHit, {
    name: '管链子的斜杆',
    views: ['esc'],
    enabled: idle,
    onClick: async () => {
      if (has(L3_FLAG.sync)) return settled();
      busy.on = true;
      s = toggleLadder(s);
      save();
      sfx.latch();
      await tween(0.45, (k) => setHung(s[2] ? k : 1 - k), s[2] ? ease.settle : ease.thud);
      hud.say(s[2] ? '链子挂上了，两只轮子连在一起。' : '链子摘开了，两只轮子各走各的。', 2.6);
      busy.on = false;
      await check();
    },
  });

  return {
    /** 对时的机位要看的那一片：木阁门口到枢轮 */
    view: new THREE.Vector3((TX + WX) / 2 + 0.05, WY + 0.03, 0.2),
    /** 竹签用：还差哪几处（只说哪件不对，不说怎么走） */
    why: (): string[] => {
      const w: string[] = [];
      if (s[0]) w.push('水轮上的红斗不在针下');
      if (s[1]) w.push('画轮上红框的那幅不在针下');
      if (!s[2]) w.push('链子摘着');
      return w;
    },
    pin,
    pinHit,
    /** 结局：自己走一格，两只轮子一起 */
    stepRun: async () => {
      const k0 = shown.k;
      const c0 = shown.c;
      void wait(0.9 * HAUL_HIT).then(() => {
        sfx.clunk(0.8);
        jolt(rig, 0.01, 0.2);
      });
      await tween(
        0.9,
        (t) => {
          const k = ease.haul(t);
          shown.k = k0 - k;
          shown.c = c0 + k;
          th.rotation.z = 0.034 * nod((t / HAUL_HIT) * CATCH);
          drawWheels();
        },
        ease.linear,
      );
      th.rotation.z = 0;
    },
    /** 画轮摆到第 c 幅（可带小数），水轮跟着走一样多格；链子挂着 */
    setRun: (c: number) => {
      shown.k = -c;
      shown.c = c;
      setHung(1);
      drawWheels();
    },
  };
}
