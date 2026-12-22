import * as THREE from 'three';
import { angleAround, type DragCtx } from '../../engine/interact';
import { clamp, ease, HAUL_HIT, jolt, tween, wait } from '../../engine/tween';
import { box, canvasTex, shadowed } from '../mats';
import { Pile } from './craft3';
import { addGap, padBox, padMat, type L3Env } from './env3';
import { DAWN, dawnUp, fixed, got, headOff, headUp, holeLow, L3_FLAG, L3_SAVE, mod, PICS, readTurn, WHEEL_N, type Turn } from './logic';
import { buildLong, buildPian, dryStock } from './parts3';
import { hourPicture } from './pictures3';
import { H1, JI, PIC, PL, TX, WR, WX, WY, WZ } from './size3';
import { place } from './craft3';

const TAU = Math.PI * 2;
const STEP_K = TAU / WHEEL_N;
const STEP_S = TAU / PICS;
/** 缺着红水斗时，天关的脚掉进口子里，横梁歪成这样 */
const SAG = -0.118;

/**
 * 水轮、链子、画轮，和它们身上的四处空位：红水斗、龙头、链扣、日出画片。
 * 水轮用手推：按住轮圈画圈，或者按住不动它自己走（按右半边顺着钟表走，按左半边逆着走），点一下走一格。
 * 链子接上以后，水轮走一斗，画轮走一幅。
 */
export function setupLun(env: L3Env, on: { dragon: () => Promise<void>; dawn: () => Promise<void> }) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats, stage, rig } = ctx;
  const root = xy.root;
  const s = dryStock(mats);
  const th = xy.tianheng;
  const start = readTurn(state.get(L3_SAVE.turn, null));
  /** 走到第几斗、第几幅。不取模，正着反着都接得上 */
  let K = start[0];
  let C = start[1];
  /** 画面上的，带小数 */
  const shown = { k: K, c: C };
  const now = (): Turn => [mod(K, WHEEL_N), mod(C, PICS)];
  const save = () => state.set(L3_SAVE.turn, [...now()]);
  const linked = () => has(fixed('kou3'));
  const free = () => has(fixed('dou3'));

  const draw = () => {
    xy.wheel.rotation.z = Math.PI / 2 - shown.k * STEP_K;
    xy.jiLun.rotation.z = -shown.c * STEP_S;
    if (linked()) xy.chain.run(shown.k * STEP_K);
    xy.bucket(wet, shown.k - Math.round(shown.k));
  };
  let wet = false;
  let lag: number | null = null;

  // =====================================================================
  //  门楣下的金针
  // =====================================================================
  const needle = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.3 });
  {
    const y = JI.y + 0.64 * JI.k + 0.05;
    const tip = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.13, 20).rotateX(Math.PI), needle));
    tip.position.set(TX, y, JI.z + 0.1);
    root.add(tip);
    const top = PL + 0.12 + H1 - 0.2;
    const rod = box(0.018, top - y - 0.06, 0.018, mats.gold, 0.004);
    rod.position.set(TX, (top + y + 0.06) / 2, JI.z + 0.1);
    root.add(rod);
  }
  // 针后头横着一片铜舌，牵着木人的机括：画片边上的拨子转到这儿，把它顶起来
  const tongue = new THREE.Group();
  {
    const p = new Pile();
    p.block(mats.gold, [0.2, 0.016, 0.02], [0, 0, 0], { c: 0.004 });
    for (const f of [-1, 1]) p.ball(mats.gold, 0.016, [f * 0.1, 0, 0]);
    p.block(s.cast, [0.03, 0.04, 0.05], [0, 0.012, 0.018], { c: 0.005 });
    p.build(tongue);
    tongue.position.set(TX, JI.y + 0.672, JI.z + 0.055);
    root.add(tongue);
  }

  // =====================================================================
  //  红水斗：补上轮圈的口子
  // =====================================================================
  const slotHit = padBox(0.34, 0.42, 0.62, [WX + 0.15, WY + WR + 0.02, WZ], root);
  const STUCK = '轮圈上少一只水斗，横梁的铜脚掉进了那个口子，把水轮卡死了。';
  addGap(env, {
    part: 'dou3',
    hit: slotHit,
    views: ['esc'],
    model: xy.red,
    miss: STUCK,
    fit: async () => {
      // 先把横梁抬起来，斗从上头落进口子，横梁再搁平
      sfx.slide(0.25, 0.5);
      await tween(0.5, (k) => (th.rotation.z = SAG + (0.1 - SAG) * k), ease.stiff);
      xy.red.visible = true;
      await tween(0.45, (k) => (xy.red.position.y = 0.55 * (1 - k)), ease.thud);
      sfx.latch();
      await wait(0.1);
      void wait(0.35).then(() => {
        sfx.clunk(0.7);
        jolt(rig, 0.01, 0.24);
      });
      await tween(0.5, (k) => (th.rotation.z = 0.1 * (1 - k)), ease.thud);
      // 轮子松动了：自己晃两晃
      await tween(1.3, (k) => {
        shown.k = K + 0.55 * Math.sin(k * Math.PI * 3) * (1 - k) ** 1.4;
        draw();
      }, ease.linear);
      shown.k = K;
      draw();
      hud.say('横梁抬平了，水轮松动了。按住轮圈，推得动。', 6.5);
    },
  });
  th.rotation.z = free() ? 0 : SAG;

  // =====================================================================
  //  推水轮
  // =====================================================================
  const Z = new THREE.Vector3(0, 0, 1);
  const X = new THREE.Vector3(1, 0, 0);
  let held: { last: number; q: number; moved: boolean; t: number; dir: 1 | -1; auto: number } | null = null;
  const can = () => active() && !busy.on;
  /** 走到第 n 斗（整格）：一格一格过，日出到了针下就停住 */
  const reach = (n: number): boolean => {
    while (K !== n) {
      const d = n > K ? 1 : -1;
      K += d;
      if (linked()) C += d;
      sfx.tick(0.55);
      if (linked() && has(fixed('pian3')) && !has(L3_FLAG.man) && dawnUp(now())) {
        void dawn();
        return false;
      }
    }
    return true;
  };
  const dawn = async () => {
    held = null;
    busy.on = true;
    state.batch(() => {
      save();
      state.set(L3_FLAG.man);
    });
    await wait(0.35);
    sfx.solve();
    needle.emissiveIntensity = 3;
    await on.dawn();
    busy.on = false;
  };
  const jam = () => {
    sfx.deny();
    void tween(0.4, (k) => {
      const w = Math.sin(k * Math.PI * 4) * (1 - k);
      shown.k = K + 0.07 * w;
      th.rotation.z = SAG + 0.012 * w;
      draw();
    }, ease.linear);
    hud.say(STUCK, 4.5);
  };
  const side = (c: DragCtx): 1 | -1 => (root.worldToLocal(c.point.clone()).x > WX ? 1 : -1);
  const push = {
    onDragStart: (c: DragCtx) => {
      if (!free()) return;
      const a = angleAround(c.ray, xy.wheel, Z, X);
      if (a !== null) held = { last: a, q: shown.k, moved: false, t: 0, dir: side(c), auto: 0 };
    },
    onDrag: (c: DragCtx) => {
      if (!held) return;
      const a = angleAround(c.ray, xy.wheel, Z, X);
      if (a === null) return;
      let d = a - held.last;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      held.last = a;
      held.moved = true;
      held.q -= d / STEP_K;
    },
    onDragEnd: (c: DragCtx) => {
      if (!free()) return void (c.click || c.cancelled || jam());
      if (!held) return;
      const h = held;
      held = null;
      // 一点就松手：走一格（按住自己走过的，停在哪格算哪格）
      if (c.click && !h.auto) reach(K + h.dir);
      save();
    },
  };
  const wheelHit = new THREE.Mesh(new THREE.CylinderGeometry(WR + 0.07, WR + 0.07, 0.05, 40).rotateX(Math.PI / 2), padMat());
  wheelHit.position.set(WX, WY, WZ + 0.22);
  root.add(wheelHit);
  input.add(wheelHit, { name: '水轮', views: ['esc', 'lian'], fallback: true, cursor: 'grab', enabled: can, ...push, onClick: () => void (free() || jam()) });

  // =====================================================================
  //  龙头：绑在轮子肚里；转到上头才够得着
  // =====================================================================
  const TIED = (195 * Math.PI) / 180;
  const tied = new THREE.Group();
  tied.rotation.z = TIED - Math.PI / 2; // 自己的 +y 朝轮圈
  xy.wheel.add(tied);
  const lying = buildLong(mats);
  {
    const p = new Pile();
    const hemp = new THREE.MeshStandardMaterial({ color: 0xa98a58, roughness: 0.95 });
    // 两根横档架在前后辐条之间，龙头用麻绳捆在上头
    for (const x of [-0.13, 0.13]) p.rod(s.timber, 0.017, 0.36, [x, 0.42, 0], 'z', 10);
    p.build(tied);
    const q = new Pile();
    for (const [x, y, r] of [[-0.2, 0.505, 0.078], [-0.17, 0.51, 0.076], [0.1, 0.5, 0.086], [0.125, 0.498, 0.084]]) q.add(hemp, new THREE.TorusGeometry(r, 0.0072, 7, 26).rotateY(Math.PI / 2).scale(1, 1.05, 0.8), place([x, y, 0]));
    const rope = new THREE.Group();
    q.build(rope);
    tied.add(rope);
    lying.scale.setScalar(0.78);
    lying.position.set(0.02, 0.53, 0);
    lying.rotation.z = -0.05;
    tied.add(lying);
    if (has(got('long3'))) lying.visible = rope.visible = false;
    const headHit = padBox(0.62, 0.36, 0.3, [0, 0.53, 0], tied);
    input.add(headHit, {
      name: '轮肚里的龙头',
      views: ['esc'],
      cursor: 'grab',
      enabled: () => can() && lying.visible,
      ...push,
      onDragEnd: (c) => {
        // 点它是要拿它，不是推轮子
        if (c.click && held && !held.auto) held = null;
        push.onDragEnd(c);
      },
      onClick: () => {
        if (!free()) return void hud.say('水轮肚子里绑着一只铜龙头，压在底下，隔着轮架够不着。水轮眼下转不动。', 4.5);
        if (!headUp(now())) return void hud.say(Math.abs(headOff(now())) > 9 ? '铜龙头压在底下，隔着轮架够不着。把它转到上头来。' : '龙头上来了一半，还被轮架挡着。再往上转。', 4);
        busy.on = true;
        state.set(got('long3'));
        ctx.inv.add('long3');
        sfx.pickup();
        rope.visible = false;
        const from = lying.position.clone();
        const to = lying.parent!.worldToLocal(ctx.stage.camera.position.clone());
        const k0 = lying.scale.x;
        void tween(0.5, (k) => {
          lying.position.lerpVectors(from, to, k * 0.35);
          lying.scale.setScalar(k0 * (1 - 0.85 * k));
        }, ease.in).then(() => {
          lying.visible = false;
          busy.on = false;
          hud.say('龙头解下来了。', 2.5);
        });
      },
    });
  }

  // ---- 水管的末端：法兰光着，塞着一只木塞
  const plug = new THREE.Group();
  {
    const { at, rot } = xy.seat.flange;
    plug.position.copy(at);
    plug.rotation.z = rot;
    root.add(plug);
    const p = new Pile();
    p.rod(s.timber, 0.026, 0.07, [0.035, 0, 0], 'x', 16, 0.034);
    p.turned(s.timber, [[0, 0.07], [0.036, 0.07], [0.038, 0.076], [0.032, 0.086], [0, 0.088]], [0, 0, 0], 'x', 18);
    p.build(plug);
  }
  const head = buildLong(mats);
  xy.seat.head.decompose(head.position, head.quaternion, head.scale);
  root.add(head);
  const headAt = head.position.clone();
  // 管口、管口后头那段弯管、龙头该在的地方，点哪儿都算
  const headSpot = new THREE.Group();
  root.add(headSpot);
  padBox(0.56, 0.42, 0.42, [headAt.x - 0.02, headAt.y, headAt.z], headSpot);
  padBox(0.4, 0.34, 0.36, [xy.seat.flange.at.x - 0.08, xy.seat.flange.at.y, xy.seat.flange.at.z], headSpot);
  addGap(env, {
    part: 'long3',
    hit: headSpot,
    views: ['esc', 'pots'],
    model: head,
    miss: '水管走到水轮顶上，末端光秃秃一圈法兰，塞着只木塞。这儿本来该有个出水的嘴。',
    fit: async () => {
      sfx.click();
      await tween(0.35, (k) => {
        plug.position.x = xy.seat.flange.at.x + 0.22 * k;
        plug.position.y = xy.seat.flange.at.y + 0.1 * k - 0.7 * k * k;
        plug.rotation.z = xy.seat.flange.rot - 2.4 * k;
      }, ease.linear);
      plug.visible = false;
      head.visible = true;
      await tween(0.55, (k) => (head.position.x = headAt.x + 0.6 * (1 - k)), ease.thud);
      sfx.latch();
      await wait(0.25);
      hud.say('龙头接上了。水管里存着的两滴水，落进了水斗。', 4.5);
      // 管里存的两滴水：落进斗里，轮子自己沉下去一格
      wet = true;
      await on.dragon();
      await step(1, 0.8);
      wet = false;
      draw();
      save();
    },
  });
  plug.visible = !has(fixed('long3'));

  /** 自己走 n 格，一格一顿 */
  const step = async (n: number, dur: number) => {
    for (let i = 0; i < n; i++) {
      const [k0, c0] = [shown.k, shown.c];
      const dc = linked() ? 1 : 0;
      void wait(dur * HAUL_HIT).then(() => sfx.clunk(0.5));
      await tween(dur, (t) => {
        const k = ease.haul(t);
        shown.k = k0 + k;
        shown.c = c0 + dc * k;
        th.rotation.z = 0.034 * Math.sin(Math.min(1, t / HAUL_HIT) * Math.PI);
        draw();
      }, ease.linear);
      th.rotation.z = 0;
      const go = reach(K + 1);
      shown.k = K;
      shown.c = C;
      draw();
      if (!go) return;
    }
  };

  // =====================================================================
  //  链扣：接上断链
  // =====================================================================
  const end = xy.chain.end;
  addGap(env, {
    part: 'kou3',
    glow: 1.3,
    hit: padBox(0.44, 1.05, 0.36, [end.x - 0.02, end.y - 0.12, end.z + 0.02], root),
    views: ['esc', 'lian'],
    model: xy.chain.kou,
    miss: '两只轮子之间的铁链断了，两头耷拉着，少一只接头的扣。',
    fit: async () => {
      // 正面只看得见链子垂下来的一头：绕到背后，看它接上、绷紧，再回来
      const from = rig.current.id;
      if (from === 'esc') await rig.go('lian', 1.1);
      xy.chain.kou.visible = true;
      sfx.slide(0.4, 0.7);
      for (let i = 0; i < 7; i++) sfx.pluck(300 + ((i * 97) % 160), 0.05, i * 0.13);
      await tween(1.25, (k) => xy.chain.join(k), ease.settle);
      xy.chain.join(1);
      sfx.latch();
      // 连上了：水轮一晃，画轮跟着一晃
      const [k0, c0] = [K, C];
      await tween(1.4, (k) => {
        const w = 0.5 * Math.sin(k * Math.PI * 3) * (1 - k);
        shown.k = k0 + w;
        shown.c = c0 + w;
        draw();
      }, ease.linear);
      shown.k = K;
      shown.c = C;
      draw();
      if (from === 'esc') await rig.go('esc', 1.1);
      hud.say(free() ? '链子接上了。水轮走一斗，门里的画轮跟着走一幅。' : '链子接上了，两只轮子连在了一起。', 4.5);
    },
  });
  if (linked()) xy.chain.join(1);

  // =====================================================================
  //  日出画片：掉在画轮后头，正对着最底下那一格
  // =====================================================================
  const pian = buildPian(mats);
  xy.hole.add(pian);
  /** 镜里的画片：就是那幅日出，看得出缺的和掉的是同一幅 */
  const pianGlow = (glow: number) => {
    const m = ctx.lens.glowMat(canvasTex(hourPicture(DAWN)), 0xbfefff, glow);
    m.blending = THREE.NormalBlending;
    return new THREE.Mesh(new THREE.CircleGeometry(PIC.R, 40).translate(0, 0, 0.03), m);
  };
  const fallen = buildPian(mats);
  fallen.scale.setScalar(JI.k);
  fallen.position.set(TX, JI.y - PIC.r * JI.k, JI.z - 0.075);
  root.add(fallen);
  {
    // 门里一根横档，画片就卡在这上头
    const p = new Pile();
    p.block(s.timber, [0.5, 0.03, 0.09], [TX, fallen.position.y - PIC.R * JI.k - 0.03, JI.z - 0.09], { c: 0.004 });
    p.build(root);
  }
  fallen.visible = !has(got('pian3'));
  const holeHit = padBox(0.27, 0.27, 0.12, [0, 0, 0.04], xy.hole);
  addGap(env, {
    part: 'pian3',
    hit: holeHit,
    views: ['esc'],
    model: pian,
    ghost: pianGlow(0.42),
    miss: '十二幅画少了一幅，只剩一个圆窟窿。伸手进去，后头是空的。',
    first: () => {
      if (has(got('pian3'))) return false;
      if (!holeLow(now())) return false;
      busy.on = true;
      state.set(got('pian3'));
      ctx.inv.add('pian3');
      sfx.pickup();
      const from = fallen.position.clone();
      void tween(0.3, (k) => (fallen.position.z = from.z + 0.2 * k), ease.out)
        .then(() => tween(0.4, (k) => {
          fallen.position.y = from.y + 0.35 * k;
          fallen.position.z = from.z + 0.2 + 0.9 * k;
          fallen.scale.setScalar(JI.k * (1 - 0.8 * k));
        }, ease.in))
        .then(() => {
          fallen.visible = false;
          busy.on = false;
          hud.say('从窟窿里取出一幅圆画片：一轮刚出山的太阳，边上伸着一根小铜拨子。', 4.5);
        });
      return true;
    },
    fit: async () => {
      pian.visible = true;
      await tween(0.6, (k) => {
        pian.position.z = 0.5 * (1 - k);
        pian.rotation.z = 1.2 * (1 - k);
      }, ease.thud);
      sfx.latch();
      await wait(0.2);
      sfx.solve();
      hud.say('画片嵌回去了。只有它，边上伸出一根小铜拨子。', 4.5);
    },
  });
  // 透光镜照得见：画片就在画轮后头
  {
    // 比画轮上的画大一圈、往下坠一点，转画轮的时候它不动：看得出是后头的东西
    const g = pianGlow(1.25);
    const halo = new THREE.Mesh(new THREE.RingGeometry(PIC.R, PIC.R * 1.1, 48).translate(0, 0, 0.031), ctx.lens.glowMat(undefined, 0x8fe8ff, 1.5));
    const holder = new THREE.Group();
    holder.position.set(TX, fallen.position.y - 0.03, JI.z + 0.055);
    holder.rotation.z = -0.35;
    holder.scale.setScalar(JI.k * 1.22);
    holder.add(g, halo);
    root.add(holder);
    ctx.lens.add(g, 1);
    ctx.lens.add(halo, 1);
    let told = false;
    stage.onUpdate(() => {
      holder.visible = active() && !has(got('pian3'));
      if (told || !holder.visible || !ctx.lensOn || !(rig.current.id === 'esc' || rig.current.id === 'muren')) return;
      told = true;
      hud.say('镜里，画轮后头透出一幅画来：掉在最底下，卡住了。', 5);
    });
  }

  // 画轮自己：推不动，归链子管
  const faceHit = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.03, 32).rotateX(Math.PI / 2), padMat());
  faceHit.position.set(TX, JI.y, JI.z + 0.03);
  root.add(faceHit);
  // 针也算
  padBox(0.2, 0.26, 0.1, [0, 0.64, 0.05], faceHit);
  const faceSay = () => {
    sfx.tick(0.5);
    hud.say(linked() ? '画轮归链子带着走。推水轮，它就跟着转。' : '画轮和金针用手都拨不动。这只轮子归右边那条链子带着走，链子断着。', 4);
  };
  input.add(faceHit, {
    name: '画轮',
    views: ['esc', 'muren'],
    fallback: true,
    enabled: can,
    onClick: faceSay,
    onDragStart: () => {},
    onDragEnd: (c) => void (c.click || c.cancelled || faceSay()),
  });

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt) => {
    const lit = linked() && dawnUp(now()) && has(fixed('pian3')) ? 2.6 : 0.9;
    needle.emissiveIntensity += (lit - needle.emissiveIntensity) * (1 - Math.exp(-dt * 5));
    const up = lit > 1 ? 0.3 : 0;
    if (Math.abs(up - tongue.rotation.z) > 1e-3) tongue.rotation.z += (up - tongue.rotation.z) * (1 - Math.exp(-dt * 14));
    if (held && (input.locked || rig.busy || !active())) {
      held = null;
      save();
    }
    if (busy.on) return;
    if (held) {
      held.t += dt;
      // 按住不动：它自己走，越走越快
      if (!held.moved && held.t > 0.38) {
        held.auto += dt;
        held.q += held.dir * dt * (3.5 + 6 * Math.min(1, held.auto / 1.6));
      }
      const d = held.q - shown.k;
      const mv = clamp(d * (1 - Math.exp(-dt * 24)), -0.9, 0.9);
      const k1 = shown.k + mv;
      if (!reach(Math.round(k1))) {
        // 日出到了针下：停在格上
        void tween(0.2, (k) => {
          shown.k = k1 + (K - k1) * k;
          shown.c = C + (shown.k - K);
          draw();
          th.rotation.z = 0;
        }, ease.out);
        return;
      }
      shown.k = k1;
    } else {
      const d = K - shown.k;
      if (Math.abs(d) < 1e-3 && shown.k === K) return;
      shown.k = Math.abs(d) < 0.004 ? K : shown.k + d * (1 - Math.exp(-dt * 16));
    }
    if (linked()) shown.c = C + (shown.k - K);
    if (free()) th.rotation.z = 0.034 * Math.abs(Math.sin((shown.k - K) * Math.PI));
    draw();
  });
  draw();

  return {
    now,
    /** 要看的那一片：木阁门口到枢轮 */
    view: new THREE.Vector3((TX + WX) / 2 + 0.05, WY + 0.14, 0.2),
    /** 结局：水自己推着走。从眼下起走满一整天，停在日出 */
    days: () => PICS + mod(DAWN - C, PICS),
    stepRun: (dur: number) => step(1, dur),
    at: () => mod(C, PICS),
    wet: (v: boolean) => {
      wet = v;
      draw();
    },
    /** 画轮摆到第 c 幅（可带小数），水轮跟着走一样多格；六样零件都在 */
    setRun: (c: number) => {
      // 水轮和画轮差几格，看玩家接链子的时候停在哪；一直差那么多，不往一处跳
      lag ??= K - C;
      for (const o of [xy.red, head, xy.chain.kou, pian]) o.visible = true;
      for (const o of [plug, fallen, lying]) o.visible = false;
      xy.chain.join(1);
      th.rotation.z = 0.034 * Math.abs(Math.sin((c - Math.round(c)) * Math.PI));
      C = Math.round(c);
      K = C + lag;
      shown.c = c;
      shown.k = c + lag;
      xy.wheel.rotation.z = Math.PI / 2 - shown.k * STEP_K;
      xy.jiLun.rotation.z = -c * STEP_S;
      xy.chain.run(shown.k * STEP_K);
      xy.bucket(wet, c - C);
    },
  };
}
