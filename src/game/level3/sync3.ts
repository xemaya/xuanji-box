import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { box, canvasTex, FONT_SEAL, hitMat, shadowed } from '../mats';
import type { L3Env } from './env3';
import { L3_FLAG, L3_SAVE, releaseOne, SYNC_K, SYNC_S, SYNC_START, syncSolved, toggleLadder, toggleWeight, wheelChen, ZHI, type Sync } from './logic';
import { glyph, H1, PL, TX, TZ, W1, WR, WX, WY, WZ } from './xiaoyang';

const STEP_K = (Math.PI * 2) / SYNC_K;
const STEP_S = (Math.PI * 2) / SYNC_S;

/**
 * 三、天梯对时（操作，DESIGN「思考步」表下）。
 * 扳天关放一斗：挂着枢权走一斗，不挂冲两斗；天梯挂着，机轮跟着走。两只轮子都只能往前走。
 * 首斗（朱漆）对龙口、机轮「子」对阁门（门楣下的金指针），天梯、枢权都挂上，就对上了。
 */
export function setupSync(env: L3Env) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats } = ctx;
  const root = xy.root;
  let s: Sync = (state.get<number[]>(L3_SAVE.sync, [...SYNC_START]) ?? [...SYNC_START]).slice(0, 4) as unknown as Sync;
  /** 画面上的两轮角度（跟着 s 走，带动画） */
  const shown = { k: s[0], c: wheelChen(s) };
  const can = () => active() && !has(L3_FLAG.sync) && !busy.on;
  const save = () => state.set(L3_SAVE.sync, s.slice());

  const th = xy.tianheng;
  const ty = th.position.y;

  // ---- 天关：垂下来的那根铜杆脚上伸出一只扳手，金头
  const lever = new THREE.Group();
  // 扳手接在杆脚上（杆脚 = 杆中点再往下半根杆）
  xy.guan.geometry.computeBoundingBox();
  const gb = xy.guan.geometry.boundingBox!;
  const guanLen = gb.max.y - gb.min.y;
  lever.position.copy(xy.guan.position).add(new THREE.Vector3(0, -guanLen / 2, 0.04));
  th.add(lever);
  {
    const arm = box(0.03, 0.03, 0.26, mats.bronze, 0.006);
    arm.position.z = 0.13;
    lever.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), mats.gold);
    knob.position.z = 0.27;
    lever.add(knob);
  }
  const guanLbl = glyph('天关', 0.24, 0.12, { font: FONT_SEAL }, 0xe9be68, 0.8);
  guanLbl.position.copy(xy.guan.position).add(new THREE.Vector3(0.12, 0.05, 0.05));
  th.add(guanLbl);
  const guanHit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.45), hitMat());
  guanHit.position.copy(xy.guan.position).add(new THREE.Vector3(0, -0.1, 0.12));
  th.add(guanHit);

  // ---- 枢权：点它摘下 / 挂回。摘下来就搁在座上，权杆不见
  const wHang = xy.weight.position.clone();
  // 摘下来搁在座面上、支柱前头：原来搁在柱脚后面，半截陷进座面，又被木阁的台基挡住，对时机位里看不见
  const wRest = new THREE.Vector3(wHang.x + 0.1, PL - ty + 0.1, wHang.z + 0.42);
  const wHit = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.36), hitMat()); // 竖屏 44px
  root.add(wHit);
  const wLbl = glyph('枢权', 0.24, 0.12, { font: FONT_SEAL }, 0xe9be68, 0.7);
  th.add(wLbl);

  // ---- 天梯：木阁右壁上一只离合扳手（挂 / 摘）；摘了链子从机轮的链轮上脱下来、垂着
  const sprB = new THREE.Vector3(TX + W1 / 2 + 0.25, PL + 0.12 + 0.82, WZ - 0.45);
  const clutch = new THREE.Group();
  clutch.position.set(TX + W1 / 2 + 0.04, sprB.y - 0.32, TZ + 0.35);
  root.add(clutch);
  const ladderState: THREE.Object3D[] = [];
  const clutchArm = new THREE.Group();
  clutch.add(clutchArm);
  {
    const plate = box(0.04, 0.2, 0.2, mats.bronzeDark, 0.01);
    clutch.add(plate);
    const arm = box(0.03, 0.26, 0.03, mats.bronze, 0.006);
    arm.position.y = 0.13;
    clutchArm.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), mats.gold);
    knob.position.y = 0.27;
    clutchArm.add(knob);
    clutchArm.position.x = 0.04;
    const t = glyph('天梯', 0.24, 0.12, { font: FONT_SEAL }, 0xe9be68, 0.7);
    t.position.set(0.05, -0.16, 0.06);
    clutch.add(t);
    // 挂着还是摘着：扳手角度看不大出来，标签下再写一个字（冷玩第二轮要点一下读字幕才知道）
    for (const [w, on] of [['挂', true], ['摘', false]] as const) {
      const g = glyph(w, 0.13, 0.13, { font: FONT_SEAL }, on ? 0xffd27a : 0xd07a58, on ? 0.9 : 0.75);
      g.position.set(0.05, -0.29, 0.06);
      g.userData.ladderOn = on;
      clutch.add(g);
      ladderState.push(g);
    }
  }
  const clutchHit = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.45), hitMat());
  clutchHit.position.copy(clutch.position).add(new THREE.Vector3(0.12, 0.12, 0));
  root.add(clutchHit);

  // ---- 阁门门楣下的金指针：机轮哪一辰到了门口
  const ptr = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.08, 3), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.3 }));
  ptr.rotation.z = Math.PI;
  ptr.position.set(TX, PL + 0.12 + H1 - 0.25, TZ + 0.78);
  root.add(shadowed(ptr));
  // 指针右边一块小铜牌，写着此刻对着阁门的是哪一辰：阁门合上以后机轮在格子门后面，辰名又小，冷玩时读不出
  const chenC = document.createElement('canvas');
  chenC.width = chenC.height = 128;
  const chenTex = canvasTex(chenC);
  const chenPlate = new THREE.Group();
  chenPlate.position.set(TX + 0.17, ptr.position.y + 0.01, ptr.position.z);
  root.add(chenPlate);
  {
    const back = box(0.15, 0.15, 0.02, mats.bronzeDark, 0.008);
    chenPlate.add(back);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.13, 0.13),
      new THREE.MeshStandardMaterial({ map: chenTex, emissiveMap: chenTex, emissive: 0xffd27a, emissiveIntensity: 0.9, color: 0xffd27a, metalness: 0.8, roughness: 0.3, transparent: true, depthWrite: false }),
    );
    face.position.z = 0.0105;
    chenPlate.add(face);
  }
  let chenShown = -1;
  const drawChen = (c: number) => {
    const i = ((Math.round(c) % 12) + 12) % 12;
    if (i === chenShown) return;
    chenShown = i;
    const g = chenC.getContext('2d')!;
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#fff';
    g.font = `600 96px ${FONT_SEAL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ZHI[i], 64, 70);
    chenTex.needsUpdate = true;
  };

  // ---- 龙口下一枚金针，针尖指着轮顶那一斗：首斗要停在针下（和阁门门楣下的金针一个意思）
  const kouPtr = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 3), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.3 }));
  kouPtr.rotation.z = Math.PI;
  kouPtr.position.set(WX, WY + WR + 0.16, WZ + 0.24);
  root.add(shadowed(kouPtr));

  // ---- 止轮签：师父插在天衡支点旁的一根竹签，系红穗（结局抽它）
  const pin = new THREE.Group();
  pin.position.set(0.12, 0.02, 0.07);
  th.add(pin);
  {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0xb08850, roughness: 0.6 }));
    stick.position.y = 0.05;
    pin.add(stick);
    // 红穗从签头垂下来
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.12, 10).rotateZ(Math.PI), new THREE.MeshStandardMaterial({ color: 0x9a1c14, roughness: 0.8 }));
    tassel.position.set(0.03, 0.16, 0);
    pin.add(tassel);
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.005, 6, 12), new THREE.MeshStandardMaterial({ color: 0x9a1c14, roughness: 0.8 }));
    cord.position.y = 0.26;
    pin.add(cord);
  }
  const pinHit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.55, 0.24), hitMat()); // 竖屏 44px：模型细，点的范围放宽
  pinHit.position.copy(pin.position).add(new THREE.Vector3(0, 0.1, 0));
  th.add(pinHit);

  // ---- 落到当前状态
  const place = () => {
    const W = s[3];
    xy.wRod.visible = !!W;
    xy.weight.position.copy(W ? wHang : wRest);
    wHit.position.copy(th.localToWorld(xy.weight.position.clone()));
    root.worldToLocal(wHit.position);
    wLbl.position.copy(xy.weight.position).add(new THREE.Vector3(0.2, 0.06, 0.12));
    clutchArm.rotation.x = s[2] ? -0.5 : 0.6;
    xy.chain.position.set(0, s[2] ? 0 : -0.05, s[2] ? 0 : 0.04);
    ladderState.forEach((g) => (g.visible = g.userData.ladderOn === !!s[2]));
  };
  const drawWheels = () => {
    xy.wheel.rotation.z = Math.PI / 2 + shown.k * STEP_K;
    xy.jiLun.rotation.z = shown.c * STEP_S;
    drawChen(shown.c);
  };
  root.updateWorldMatrix(true, true);
  place();
  drawWheels();

  const check = async () => {
    if (!syncSolved(s)) return;
    state.set(L3_FLAG.sync);
    await wait(0.3);
    sfx.solve();
    hud.say('首斗正对龙口，机轮的「子」正对阁门；天梯挂着，枢权挂着。小样对上了时——只等它自己走。', 8);
  };

  let pulls = 0;
  /** dragging：按住天关往下拖时一斗接一斗地放，不锁输入（拖动还要接着读） */
  const release = async (dragging = false) => {
    if (!has(L3_FLAG.pots)) {
      pending = 0;
      sfx.deny();
      void tween(0.3, (k) => (lever.rotation.x = -0.25 * Math.sin(k * Math.PI)));
      hud.say('龙口一滴水也没有，水斗是空的：扳开天关，枢轮也不动。', 4);
      return;
    }
    pulls++;
    const n = s[3] ? 1 : 2;
    const k0 = shown.k;
    const c0 = shown.c;
    const next = releaseOne(s);
    busy.on = true;
    if (!dragging) input.locked = true;
    // 扳下天关
    sfx.click();
    await tween(0.18, (k) => (lever.rotation.x = -0.5 * k));
    // 斗落：枢轮转 n 斗，天衡点一下头；天梯挂着，机轮跟着转 n 辰
    const dk = next[0] === s[0] ? 0 : -n;
    const dc = s[2] ? n : 0;
    s = next;
    save();
    for (let i = 0; i < n; i++) sfx.clunk(0.7);
    await tween(
      0.45 * n,
      (k) => {
        shown.k = k0 + dk * k;
        shown.c = c0 + dc * k;
        th.rotation.z = 0.05 * Math.sin(k * Math.PI * n);
        drawWheels();
      },
      ease.inOut,
    );
    th.rotation.z = 0;
    shown.k = ((s[0] % SYNC_K) + SYNC_K) % SYNC_K;
    shown.c = wheelChen(s);
    drawWheels();
    await tween(0.15, (k) => (lever.rotation.x = -0.5 * (1 - k)));
    // 第三下还在一下一下点：告诉一句能拖（冷玩第三轮：绕一圈要点二十来下）
    const tip = pulls === 3 && !dragging ? '按住天关往下拖，就一斗接一斗地放下去。' : '';
    if (n === 2) hud.say(`没挂枢权：斗才半满就落，一冲两斗。${tip}`, tip ? 4.5 : 2.6);
    else if (tip) hud.say(tip, 3.5);
    if (!dragging) input.locked = false;
    busy.on = false;
    await check();
  };

  let pending = 0;
  let pumping = false;
  const pump = async () => {
    if (pumping) return;
    pumping = true;
    while (pending > 0 && !has(L3_FLAG.sync)) {
      pending--;
      await release(true);
    }
    pending = 0;
    pumping = false;
  };
  let acc = 0;
  input.add(guanHit, {
    views: ['esc'],
    enabled: can,
    onClick: () => void release(),
    onDragStart: () => (acc = 0),
    onDrag: (c) => {
      if (has(L3_FLAG.sync)) return;
      acc += c.dy;
      while (acc > 40) {
        acc -= 40;
        pending++;
      }
      void pump();
    },
  });
  // 点枢轮本身：说一句轮子是天关一斗一斗放的（冷玩第三轮：点轮、点斗、点轮心都没反应，扳天关是误点出来的）
  const wheelHit = new THREE.Mesh(new THREE.CylinderGeometry(WR * 0.85, WR * 0.85, 0.04, 24), hitMat());
  wheelHit.rotation.x = Math.PI / 2;
  wheelHit.position.set(WX, WY, WZ - 0.08);
  root.add(wheelHit);
  input.add(wheelHit, {
    views: ['esc'],
    enabled: can,
    onClick: () => hud.say('枢轮推不动。它是天衡上的「天关」一斗一斗放过去的：扳一下天关，走一斗。', 4.5),
  });
  input.add(wHit, {
    views: ['esc'],
    enabled: can,
    onClick: async () => {
      busy.on = true;
      const from = xy.weight.position.clone();
      s = toggleWeight(s);
      save();
      const to = s[3] ? wHang : wRest;
      sfx.clunk(0.5);
      xy.wRod.visible = false;
      await tween(0.4, (k) => xy.weight.position.lerpVectors(from, to, k), ease.inOut);
      place();
      hud.say(s[3] ? '枢权挂回天衡上。' : '把枢权摘下来，搁在座上。', 2.2);
      busy.on = false;
      await check();
    },
  });
  const toggleL = async () => {
    busy.on = true;
    s = toggleLadder(s);
    save();
    sfx.latch();
    const a0 = clutchArm.rotation.x;
    const a1 = s[2] ? -0.5 : 0.6;
    const y0 = xy.chain.position.y;
    const y1 = s[2] ? 0 : -0.05;
    const z0 = xy.chain.position.z;
    const z1 = s[2] ? 0 : 0.04;
    await tween(0.3, (k) => {
      clutchArm.rotation.x = a0 + (a1 - a0) * k;
      xy.chain.position.set(0, y0 + (y1 - y0) * k, z0 + (z1 - z0) * k);
    });
    ladderState.forEach((g) => (g.visible = g.userData.ladderOn === !!s[2]));
    hud.say(s[2] ? '天梯挂上：链子咬住机轮的链轮。' : '天梯摘开：链子从机轮的链轮上脱下来。', 2.4);
    busy.on = false;
    await check();
  };
  input.add(clutchHit, { views: ['esc'], enabled: can, onClick: () => void toggleL() });

  return {
    /** 对时的机位要看的那一片：木阁门口到枢轮 */
    view: new THREE.Vector3((TX + WX) / 2 + 0.05, WY + 0.15, 0.2),
    /** 止轮签用：还差哪几处（只说哪件不对，不说怎么走） */
    why: (): string[] => {
      const w: string[] = [];
      if (s[0] !== 0) w.push('首斗（朱漆的那只）不在龙口金针底下');
      if (s[1] !== 0) w.push('机轮对着阁门的不是夜半那一辰');
      if (!s[2]) w.push('天梯摘着');
      if (!s[3]) w.push('枢权没挂');
      return w;
    },
    pin,
    pinHit,
    /** 结局：自己走一斗一辰 */
    stepRun: async () => {
      const k0 = shown.k;
      const c0 = shown.c;
      sfx.clunk(0.8);
      await tween(
        0.9,
        (k) => {
          shown.k = k0 - k;
          shown.c = c0 + k;
          th.rotation.z = 0.05 * Math.sin(k * Math.PI);
          drawWheels();
        },
        ease.inOut,
      );
      th.rotation.z = 0;
    },
    /** 读档到结局：机轮停在寅 */
    setRun: (steps: number) => {
      shown.k = -steps;
      shown.c = steps;
      drawWheels();
    },
    wheelR: WR,
  };
}
