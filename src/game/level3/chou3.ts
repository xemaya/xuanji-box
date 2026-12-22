import * as THREE from 'three';
import { ease, HAUL_HIT, jolt, tween, wait } from '../../engine/tween';
import { Pile } from './craft3';
import { addPickup, addSlide, padBox, type L3Env } from './env3';
import { got, L3_FLAG } from './logic';
import { buildGuan, dryStock } from './parts3';
import { DRAWER, PEG } from './size3';

/**
 * 座子正面的长抽屉，里头躺着弯铜管。一根木栓从右侧面穿进来别着它：
 * 拉一下抽屉，只动一丝，右侧面「咔」地一跳；推开那边的铜挡板，抽掉木栓，抽屉就松了。
 */
export function setupChou(env: L3Env) {
  const { ctx, xy, has, active, busy } = env;
  const { state, hud, sfx, mats, rig, input } = ctx;
  const root = xy.root;
  const s = dryStock(mats);
  const { x, y, z, w, h, d, out } = DRAWER;

  // =====================================================================
  //  抽屉
  // =====================================================================
  const box = new THREE.Group();
  box.position.set(x, y, z);
  root.add(box);
  {
    const p = new Pile();
    // 面板：一整块硬木，四边包铜，角上铜叶
    p.block(s.timber, [w, h, 0.044], [0, 0, 0.012], { c: 0.008 });
    for (const f of [-1, 1]) {
      p.block(s.hoop, [w - 0.02, 0.016, 0.016], [0, f * (h / 2 - 0.016), 0.034], { c: 0.004 });
      p.block(s.hoop, [0.016, h - 0.02, 0.016], [f * (w / 2 - 0.016), 0, 0.034], { c: 0.004 });
      for (const g of [-1, 1]) {
        p.block(s.cast, [0.11, 0.05, 0.012], [f * (w / 2 - 0.06), g * (h / 2 - 0.03), 0.04], { c: 0.004 });
        p.nail(mats.gold, 0.009, [f * (w / 2 - 0.09), g * (h / 2 - 0.03), 0.046], 'z');
        p.nail(mats.gold, 0.009, [f * (w / 2 - 0.03), g * (h / 2 - 0.03), 0.046], 'z');
      }
      // 两只拉环
      p.turned(s.cast, [[0, 0], [0.05, 0], [0.052, 0.008], [0.038, 0.014], [0.014, 0.018], [0.014, 0.034], [0, 0.036]], [f * 0.24, 0.018, 0.034], 'z', 28);
      p.hoop(mats.gold, 0.044, 0.0075, [f * 0.24, -0.02, 0.06], 'z', 32, 9);
    }
    // 屉身：底、两帮、后背，里头一层绒灰的旧木
    p.block(s.timber, [w - 0.04, 0.02, d], [0, -h / 2 + 0.022, -d / 2], { c: 0.003 });
    for (const f of [-1, 1]) p.block(s.timber, [0.026, h - 0.03, d], [f * (w / 2 - 0.034), 0, -d / 2], { c: 0.003 });
    p.block(s.timber, [w - 0.06, h - 0.03, 0.026], [0, 0, -d + 0.013], { c: 0.003 });
    // 右帮上挨着木栓的那只铜眼
    p.hoop(s.cast, 0.03, 0.007, [w / 2 - 0.018, 0, PEG.z - z], 'x', 24);
    p.build(box);
  }
  // 弯铜管平躺在里头，长缝朝上
  const guan = buildGuan(mats);
  guan.matrixAutoUpdate = true;
  guan.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
  guan.position.set(0.31, -h / 2 + 0.062, -0.05);
  box.add(guan);

  const slide = (v: number) => (box.position.z = z + v);
  const hit = padBox(w + 0.06, h + 0.12, 0.2, [0, 0, 0.06], box);
  addSlide(env, {
    hit,
    name: '长抽屉',
    views: ['chou'],
    enabled: () => active() && !busy.on && has(L3_FLAG.peg) && !has(L3_FLAG.drawer),
    parent: root,
    at: new THREE.Vector3(x, y, z),
    dir: new THREE.Vector3(0, 0, 1),
    max: out,
    set: slide,
    ease: ease.haul,
    dur: 0.95,
    done: () => {
      state.set(L3_FLAG.drawer);
      sfx.clunk(0.6);
      jolt(rig, 0.008, 0.2);
      hud.say('抽屉拉开了，里头躺着一根弯铜管。', 4);
    },
  });
  // 还别着的时候：动一丝，右边咔地一声
  const stuck = padBox(w + 0.06, h + 0.12, 0.22, [0, 0, 0.06], box);
  const tug = async () => {
    if (busy.on) return;
    busy.on = true;
    sfx.slide(0.15, 0.4);
    const first = !has(L3_FLAG.tug);
    if (first) state.set(L3_FLAG.tug);
    void wait(0.1).then(() => {
      sfx.clunk(0.5);
      jolt(rig, 0.006, 0.18);
    });
    await tween(0.34, (k) => {
      slide(0.022 * Math.sin(k * Math.PI));
      cover.position.x = PEG.x + 0.062 + 0.014 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k);
    }, ease.linear);
    hud.say(first ? '抽屉只动了一丝，有东西别着它。座子的右侧面，跟着「咔」地跳了一下。' : '还别着。响声是从座子的右侧面来的。', 5);
    busy.on = false;
  };
  input.add(stuck, { name: '拉不开的抽屉', views: ['chou'], cursor: 'grab', enabled: () => active() && !busy.on && !has(L3_FLAG.peg), onClick: () => void tug(), onDragEnd: (c) => void (c.click || c.cancelled || tug()) });
  addPickup(env, guan, 'guan3', { views: ['chou'], when: () => has(L3_FLAG.drawer), pad: 0.04, onPick: () => void shut() });
  /** 空了的抽屉自己滑回去 */
  const shut = async () => {
    await wait(0.9);
    sfx.slide(0.35, 0.6);
    void wait(0.8 * HAUL_HIT).then(() => sfx.clunk(0.45));
    await tween(0.8, (k) => slide(out * (1 - k)), ease.haul);
  };

  // =====================================================================
  //  右侧面：铜挡板、木栓
  // =====================================================================
  const cover = new THREE.Group();
  cover.position.set(PEG.x + 0.062, PEG.y, PEG.z);
  root.add(cover);
  const SHIFT = 0.27;
  {
    const p = new Pile();
    const f = new Pile();
    p.block(s.cast, [0.014, 0.12, 0.26], [0, 0, 0], { c: 0.005 });
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.nail(mats.gold, 0.009, [0.007, a * 0.042, b * 0.108], 'x');
    // 正中一只推钮，左右两道刻痕
    p.turned(mats.gold, [[0, 0], [0.03, 0], [0.032, 0.006], [0.022, 0.012], [0.026, 0.024], [0, 0.028]], [0.007, 0, 0], 'x', 24);
    for (const b of [-0.066, -0.052, 0.052, 0.066]) p.block(s.hoop, [0.006, 0.06, 0.005], [0.007, 0, b], { c: 0.001 });
    p.build(cover);
    // 上下两道滑槽，槽里一块暗铜底板；底板前半截开着栓眼
    for (const a of [-1, 1]) f.block(s.hoop, [0.05, 0.02, 0.62], [PEG.x + 0.045, PEG.y + a * 0.072, PEG.z - SHIFT / 2], { c: 0.005 });
    f.block(s.hoop, [0.012, 0.13, 0.62], [PEG.x + 0.026, PEG.y, PEG.z - SHIFT / 2], { c: 0.003 });
    f.block(s.cast, [0.05, 0.16, 0.02], [PEG.x + 0.045, PEG.y, PEG.z + 0.175], { c: 0.005 });
    f.block(s.cast, [0.05, 0.16, 0.02], [PEG.x + 0.045, PEG.y, PEG.z - SHIFT - 0.175], { c: 0.005 });
    f.hoop(mats.gold, 0.04, 0.007, [PEG.x + 0.034, PEG.y, PEG.z], 'x', 28);
    f.build(root);
  }
  // 木栓：头上一只小铜环，后头一截长长的硬木
  const peg = new THREE.Group();
  peg.position.set(PEG.x, PEG.y, PEG.z);
  root.add(peg);
  {
    const p = new Pile();
    p.rod(s.timber, 0.026, 0.62, [-0.27, 0, 0], 'x', 16);
    p.turned(s.timber, [[0, 0.034], [0.034, 0.034], [0.036, 0.04], [0.032, 0.05], [0, 0.052]], [0, 0, 0], 'x', 22);
    p.hoop(mats.gold, 0.018, 0.0045, [0.05, -0.006, 0], 'y', 20, 7);
    p.build(peg);
  }
  const slideCover = (v: number) => (cover.position.z = PEG.z - v);
  addSlide(env, {
    hit: padBox(0.16, 0.24, 0.36, [0.02, 0, 0], cover),
    name: '铜挡板',
    views: ['ce'],
    enabled: () => active() && !busy.on && !has(L3_FLAG.cover),
    parent: root,
    at: cover.position.clone(),
    dir: new THREE.Vector3(0, 0, -1),
    max: SHIFT,
    set: slideCover,
    dur: 0.5,
    done: () => {
      state.set(L3_FLAG.cover);
      sfx.latch();
      hud.say('挡板后头，露出一根木栓的头。', 3.5);
    },
  });
  const PULL = 0.66;
  addSlide(env, {
    hit: padBox(0.2, 0.24, 0.26, [0.05, 0, 0], peg),
    name: '木栓',
    views: ['ce'],
    enabled: () => active() && !busy.on && has(L3_FLAG.cover) && !has(L3_FLAG.peg),
    parent: root,
    at: peg.position.clone(),
    dir: new THREE.Vector3(1, 0, 0),
    max: PULL,
    set: (v) => (peg.position.x = PEG.x + v),
    dur: 0.8,
    done: () => {
      state.set(L3_FLAG.peg);
      busy.on = true;
      sfx.slide(0.4, 0.5);
      const from = peg.position.clone();
      void (async () => {
        await tween(0.5, (k) => {
          peg.position.lerpVectors(from, REST, k);
          peg.position.y += 0.1 * Math.sin(k * Math.PI);
          peg.rotation.y = 1.35 * k;
        }, ease.inOut);
        sfx.tick(0.7);
        // 镜头自己带回正面，看抽屉弹出来
        await rig.go('chou', 1.3);
        await wait(0.15);
        sfx.clunk(0.5);
        jolt(rig, 0.005, 0.16);
        await tween(0.3, (k) => slide(0.05 * k), ease.thud);
        busy.on = false;
        hud.say('木栓一抽，抽屉往外一松。', 4);
      })();
    },
  });
  /** 抽出来的木栓就搁在案上 */
  const REST = new THREE.Vector3(PEG.x + 0.5, 0.036, PEG.z - 0.12);

  // ---- 读档
  if (has(L3_FLAG.cover)) slideCover(SHIFT);
  if (has(L3_FLAG.peg)) {
    peg.position.copy(REST);
    peg.rotation.y = 1.35;
    slide(0.05);
  }
  if (has(L3_FLAG.drawer)) slide(has(got('guan3')) ? 0 : out);
}
