import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { Pile } from './craft3';
import { addGap, addPickup, padBox, padMat, type L3Env } from './env3';
import { fixed, floatUp, got, L3_FLAG, L3_SAVE, POT_BASE, POT_CAP, POT_NAME, readPots, siphon, type Site } from './logic';
import { buildGuan, buildKou, dryStock } from './parts3';
import { B0, FLOAT, PIPE, POT_R, POT_X, POT_Z, U, WR, WY } from './size3';
import { Pour, siphonLook } from './water3';

/**
 * 三只壶。高壶有水，低壶底下的木浮子上坐着铜链扣；低壶的盖铆死了，只有一只小圆口。
 * 弯铜管（虹吸）只有一根，够得着相邻的两只壶：搭上去，水从高的流到低的，两边一样平就停。
 * 来回搬，低壶涨满，浮子把链扣托到口上。链扣拿走以后，管子就停在中壶、低壶之间，正是水钟原来的走法。
 */
export function setupPots(env: L3Env) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats, rig, stage } = ctx;
  const root = xy.root;
  const s = dryStock(mats);

  let pots = readPots(state.get(L3_SAVE.pots, null));
  let site: Site = has(fixed('guan3')) ? ((state.get(L3_SAVE.site, 0) as number) === 1 ? 1 : 0) : -1;
  const save = () =>
    state.batch(() => {
      state.set(L3_SAVE.pots, pots.slice());
      state.set(L3_SAVE.site, site);
    });
  const jitter = () => (Math.random() - 0.5) * 0.03;

  // =====================================================================
  //  弯铜管
  // =====================================================================
  const look = siphonLook(mats.gold);
  const guan = buildGuan(mats, look);
  root.add(guan);
  const HANG = [0, 1].map((i) => new THREE.Vector3(POT_X[i] + PIPE.dx, B0 + (POT_BASE[i] + POT_CAP[i]) * U + 0.03, PIPE.z));
  guan.position.copy(HANG[Math.max(0, site)]);
  /** 从管口落进壶里的那一股 */
  const spill = new Pour(root, 0.021);

  /** 管子搭好了，水自己流；流不动说一句为什么 */
  let toldRule = false;
  const flow = async () => {
    const k = site as 0 | 1;
    const r = siphon(pots, k);
    if (!r) {
      await wait(0.25);
      sfx.deny();
      // 管子只是搭着：自己晃一晃，看得出提得走
      const y = guan.position.y;
      void tween(0.7, (q) => {
        guan.position.y = y + 0.09 * Math.sin(Math.min(1, q * 1.6) * Math.PI);
        guan.rotation.z = 0.05 * Math.sin(q * Math.PI * 4) * (1 - q);
      }, ease.linear);
      hud.say(pots[k] + pots[k + 1] < 0.01 ? '这两只壶都是空的，水全在右边那只高壶里。弯管只是搭着，提得起来。' : '水不动：两边的水面一样平了。', 6);
      return;
    }
    const to = r[k + 1] > pots[k + 1] ? k + 1 : k;
    const from = to === k ? k + 1 : k;
    look.flow.dir = from === k ? 1 : -1;
    look.flow.tail = 0;
    sfx.slide(0.6, 0.5);
    for (let i = 0; i < 4; i++) sfx.pluck(520 + i * 60, 0.05, i * 0.18);
    await tween(0.24, (q) => (look.flow.head = q), ease.in);
    const w = xy.water;
    let sip = 0;
    const lip = B0 + (POT_BASE[to] + r[to]) * U + 0.022;
    spill.down(new THREE.Vector3(POT_X[to] + PIPE.dx, lip, PIPE.z), () => w[to].y(), () => {
      w[to].drop(jitter() + 0.06, 0.02 + jitter(), 1.9);
      if (sip++ % 2) w[from].drop(jitter() + 0.06, 0.02 + jitter(), 0.8);
    });
    void spill.open(0.12);
    const a = pots.slice();
    pots = r;
    save();
    const n = Math.abs(r[to] - a[to]);
    await tween(Math.max(0.6, 0.5 + n * 0.34), (q) => show(a.map((v, i) => v + (r[i] - v) * q)), ease.inOut);
    void tween(0.2, (q) => (look.flow.tail = q), ease.in).then(() => (look.flow.head = look.flow.tail = 0));
    void spill.close(0.08);
    w[to].drop(0, 0.04, 2.4);
    w[to].slosh(0.045, 1.2);
    w[from].slosh(0.03, 1.9);
    if (has(got('kou3'))) return;
    if (floatUp(pots)) {
      sfx.solve();
      hud.say('水涨到了盖口，浮子把铜链扣托出来了。', 4);
    } else if (!toldRule) {
      toldRule = true;
      hud.say('水从高的往低的流，两边一样平，就停了。', 4.5);
    } else if (to === 2) hud.say('低壶的浮子跟着水涨上来，离盖口还差一截。', 4);
  };
  /** 提起来，挪到另一处，放下 */
  const move = async (to: 0 | 1) => {
    busy.on = true;
    sfx.click();
    const from = guan.position.clone();
    const up = 0.9;
    await tween(0.26, (k) => (guan.position.y = from.y + up * k), ease.inOutSine);
    await tween(0.3, (k) => guan.position.set(from.x + (HANG[to].x - from.x) * k, from.y + up + (HANG[to].y - from.y) * k, HANG[to].z), ease.inOutSine);
    await tween(0.3, (k) => (guan.position.y = HANG[to].y + up * (1 - k)), ease.thud);
    sfx.latch();
    site = to;
    save();
    await flow();
    busy.on = false;
  };

  const saddles = new THREE.Group();
  root.add(saddles);
  for (const i of [0, 1] as const) padBox(0.62, 0.5, 0.6, [(POT_X[i] + POT_X[i + 1]) / 2, HANG[i].y - 0.05, POT_Z], saddles);
  addGap(env, {
    part: 'guan3',
    hit: saddles,
    views: ['pots'],
    model: guan,
    miss: '壶沿上两只铜鞍空着，原先托着一根弯管。水全在最高的那只壶里，下不来。',
    fit: async (c) => {
      const x = root.worldToLocal(c.point.clone()).x;
      site = x < (POT_X[0] + POT_X[2]) / 2 - 0.02 ? 1 : 0;
      guan.visible = true;
      const to = HANG[site];
      await tween(0.6, (k) => guan.position.set(to.x, to.y + 1.1 * (1 - k), to.z), ease.thud);
      sfx.latch();
      save();
      await flow();
      if (!floatUp(pots)) await wait(0.4);
    },
  });

  // 搭着的时候：点它、点别的壶，都把它挪到另一处。链扣拿走以后就不用再动
  const free = () => active() && has(fixed('guan3')) && !busy.on;
  const swap = (to: 0 | 1) => {
    if (has(got('kou3'))) {
      sfx.tick(0.5);
      return hud.say('弯管搭在中壶和低壶之间，正是它原来的地方。', 3.5);
    }
    if (floatUp(pots)) return hud.say('链扣已经浮到低壶的口上了。', 3);
    void move(to);
  };
  // 管子细，不好点：弓起来的那一段和两条脚各补一块点区
  {
    const dx = POT_X[1] - POT_X[0];
    padBox(Math.abs(dx) + 0.3, 0.34, 0.3, [dx / 2, 0.08, 0.02], guan);
    padBox(0.2, 0.62, 0.24, [dx, -0.36, 0.02], guan);
  }
  input.add(guan, { name: '搭着的弯管', views: ['pots'], enabled: free, onClick: () => swap(site === 0 ? 1 : 0), onDragEnd: (c) => void (c.click || c.cancelled || swap(site === 0 ? 1 : 0)) });
  POT_X.forEach((x, i) => {
    const h = POT_CAP[i] * U + 0.24;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(POT_R + 0.12, POT_R + 0.12, h, 12), padMat());
    hit.position.set(x, B0 + POT_BASE[i] * U + h / 2 - 0.08, POT_Z);
    root.add(hit);
    input.add(hit, {
      name: POT_NAME[i],
      views: ['pots'],
      fallback: true,
      enabled: () => active() && !busy.on,
      onClick: () => {
        const low = i !== 2 || has(got('kou3')) ? '' : pots[2] > 0 ? '浮子跟着水上来了一截。铜链扣离盖口还差一点，手指够不着。' : '低壶的盖铆死了，圆口太小，手伸不进去。壶底有只木浮子，上头坐着一只铜链扣。';
        if (!has(fixed('guan3'))) return hud.say(low || (i ? '壶是空的。' : '水全在这只最高的壶里。'), 4.5);
        // 点一只管子没搭着的壶：搬过去；点搭着的，说一句眼下的样子
        const on = site === i || site + 1 === i;
        if (!on) return swap(site === 0 ? 1 : 0);
        hud.say(low || `弯管正搭在这儿。点它，能搬到${site ? '高壶和中壶' : '中壶和低壶'}之间。`, 4);
      },
    });
  });

  // =====================================================================
  //  低壶：木浮子，上头坐着铜链扣
  // =====================================================================
  const float = new THREE.Group();
  root.add(float);
  {
    const p = new Pile();
    const r = FLOAT.r - 0.016;
    p.turned(s.timber, [[0, -0.022], [r - 0.006, -0.022], [r, -0.016], [r, 0.012], [r - 0.006, 0.018], [0, 0.018]], [0, 0, 0], 'y', 32);
    p.hoop(mats.gold, r - 0.004, 0.0045, [0, 0.018, 0], 'y', 32, 6);
    p.block(s.cast, [0.052, 0.014, 0.03], [0, 0.024, 0], { c: 0.004 });
    p.build(float);
  }
  const kou = buildKou(mats);
  kou.position.set(0, 0.062, 0);
  kou.rotation.y = 0.5;
  float.add(kou);
  addPickup(env, kou, 'kou3', {
    views: ['pots'],
    when: () => has(fixed('guan3')) && floatUp(pots),
    onPick: () => {
      // 管子停在水钟原来的地方（最后一趟总是搭到中壶、低壶之间，这里只是稳妥）
      if (site !== 1) {
        site = 1;
        guan.position.copy(HANG[1]);
        save();
      }
    },
  });
  // 拿的时候好点一点：口上一圈都算
  padBox(0.24, 0.2, 0.24, [0, 0.02, 0], kou);

  const show = (lv: readonly number[]) => {
    xy.setPots(lv);
    float.position.set(POT_X[2] + FLOAT.dx, B0 + Math.max(0.028, Math.min(lv[2] * U, POT_CAP[2] * U) + 0.008), FLOAT.z);
  };

  // =====================================================================
  //  溢口：低壶满了，多出来的水落进退水壶
  // =====================================================================
  {
    const p = new Pile();
    const a = new THREE.Vector3(POT_X[2] - POT_R - 0.105, B0 + POT_CAP[2] * U - 0.035, POT_Z - 0.05);
    const b = xy.sinkMouth.clone().add(new THREE.Vector3(0.05, 0.05, 0));
    const curve = new THREE.CatmullRomCurve3([a, new THREE.Vector3(a.x - 0.07, a.y - 0.03, a.z), new THREE.Vector3(a.x - 0.1, a.y - 0.3, a.z), new THREE.Vector3(b.x + 0.1, b.y + 0.55, (a.z + b.z) / 2), b]);
    p.add(s.hoop, new THREE.TubeGeometry(curve, 52, 0.021, 9, false));
    p.build(root);
  }
  const over = new Pour(root, 0.014).down(xy.sinkMouth.clone().add(new THREE.Vector3(0.05, 0.055, 0)), () => xy.sinkMouth.y - 0.16);

  /** 闸开着，水一路走：水箱 → 中壶 → 弯管 → 低壶，满了从溢口走 */
  let running = false;
  const RUN = [0, 2, 4];
  const run = async (on: boolean, still = false) => {
    if (on === running) return;
    running = on;
    if (!on) {
      look.flow.head = look.flow.tail = 0;
      void over.close(0.2);
      return void xy.pour(false);
    }
    look.flow.dir = 1;
    if (still) {
      show(RUN);
      look.flow.head = 1;
      void xy.pour(true);
      return void over.open(0.1);
    }
    await xy.pour(true);
    const a = pots.slice();
    await tween(1.5, (k) => show(a.map((v, i) => v + (RUN[i] - v) * k)), ease.inOut);
    pots = [0, 1, 4];
    save();
    await tween(0.3, (k) => (look.flow.head = k), ease.in);
    void over.open(0.3);
    xy.water[2].slosh(0.03, 1.2);
  };

  // =====================================================================
  //  龙口：一颗一颗落进最顶上那只水斗；开了旋塞就是一股
  // =====================================================================
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ee, roughness: 0.05, transparent: true, opacity: 0.8, depthWrite: false, emissive: 0x8fd6e2, emissiveIntensity: 0.42 });
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0165, 12, 9), dropMat, 4);
  drops.frustumCulled = false;
  drops.renderOrder = 3;
  drops.visible = false;
  root.add(drops);
  const mouth = xy.seat.mouth;
  const jet = new Pour(root, 0.02).down(mouth.clone().add(new THREE.Vector3(0, 0.004, 0)), () => WY + WR - 0.03, () => xy.bucketDrop());
  /** 还要滴几颗；Infinity 就一直滴 */
  let left = 0;
  let clock = 0;
  let landed = false;
  const m4 = new THREE.Matrix4();
  const P = 0.9;
  const drip = (n: number) => {
    left = n;
    clock = 0;
    landed = false;
    drops.visible = n > 0;
    if (n > 0) xy.bucket(true, 0);
  };
  stage.onUpdate((dt, t) => {
    look.tick(t);
    spill.tick(t);
    over.tick(t);
    jet.tick(t);
    if (!drops.visible) return;
    clock += dt;
    const k = (clock % P) / P;
    const HOLD = 0.42;
    const LAND = 0.66;
    const deep = mouth.y - (WY + WR - 0.03);
    if (k < LAND) {
      landed = false;
      const f = Math.max(0, (k - HOLD) / (LAND - HOLD));
      const q = Math.min(1, 0.25 + k * 2.1);
      drops.setMatrixAt(0, m4.makeScale(q * (1 - 0.18 * f), q * (1.15 + 0.75 * f), q * (1 - 0.18 * f)).setPosition(mouth.x, mouth.y - 0.008 * q - deep * f * f, mouth.z));
      for (let i = 1; i < 4; i++) drops.setMatrixAt(i, m4.makeScale(0, 0, 0));
    } else {
      if (!landed) xy.bucketDrop();
      landed = true;
      const f = (k - LAND) / (1 - LAND);
      drops.setMatrixAt(0, m4.makeScale(0, 0, 0));
      for (let i = 1; i < 4; i++) {
        const a = i * 2.1 + Math.floor(clock / P) * 1.3;
        const q = 0.42 * (1 - f);
        drops.setMatrixAt(i, m4.makeScale(q, q, q).setPosition(mouth.x + Math.cos(a) * 0.055 * f, mouth.y - deep + 0.32 * f * (1 - f), mouth.z + Math.sin(a) * 0.055 * f));
      }
    }
    drops.instanceMatrix.needsUpdate = true;
    if (clock % P < dt) {
      if (['esc', 'pots', 'dawnStay3'].includes(rig.current.id)) sfx.pluck(1500 + 50 * Math.floor(Math.random() * 5), 0.025); // 只取五个音高：拨弦按音高缓存
      if (clock >= P * left) drops.visible = false;
    }
  });

  show(pots);
  return {
    drip,
    /** 开了旋塞：龙嘴里一股水 */
    jet: (on: boolean) => {
      xy.bucket(true, 0);
      return on ? jet.open(0.16) : jet.close(0.2);
    },
    run,
    /** 走完以后的样子（读档、后面的关）：管子搭在中壶、低壶之间，低壶是满的 */
    tidy: () => {
      site = 1;
      guan.visible = true;
      guan.position.copy(HANG[1]);
      show([0, 1, 4]);
    },
    /** 眼下的水（提示用） */
    now: () => ({ water: pots, site }),
  };
}

export type Pots3 = ReturnType<typeof setupPots>;
export { L3_FLAG };
