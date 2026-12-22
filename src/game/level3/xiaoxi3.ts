import { enlargeTray } from './tray3';
import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { box, canvasTex, FONT_KAI, hitMat, shadowed } from '../mats';
import type { L3Env } from './env3';
import { emptySeats, L3_FLAG, L3_ITEM, L3_SAVE, placeTile, TAI, TILE_POOL, XIAOXI_NAME, xiaoxiSolved, ZHI } from './logic';
import { columnCanvas, glyphMat, H1, latticeCanvas, PL, TX, TZ, D1 } from './xiaoyang';

const TW = 0.075;
const TH = 0.15;
const SLOT_R = 0.265;
const DOOR_X = 0.415; // 楹柱内沿（门扇宽）
const DOOR_Y0 = PL + 0.2;
const DOOR_Y1 = PL + 0.12 + H1 - 0.2;

/** 旋转体（轴朝上），点是 [半径, 高] */
function lathePts(pts: [number, number][], mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 24), mat);
}

/** 黄杨小牌（和端详里的同一套颜色）：正面墨书全名 */
function tileMesh(k: number, wood: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.add(shadowed(box(TW, TH, 0.012, wood, 0.004)));
  const name = XIAOXI_NAME[k];
  const c = columnCanvas(name.length === 3 ? ` ${name}` : name, 96, FONT_KAI, '#fff');
  const ink = new THREE.Mesh(
    new THREE.PlaneGeometry(TW * 0.62, TH * 0.9),
    new THREE.MeshStandardMaterial({ map: canvasTex(c), color: 0x22130a, roughness: 0.85, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  ink.position.z = 0.0065;
  g.add(ink);
  return g;
}

/**
 * 四、司辰卦牌：十二块卦牌排进机轮的十二个牌座，合上阁门才验（诚实条件 3、4）。
 * 拿着卦牌点门前的托盘：牌摆进托盘。点一块牌拿起，再点牌座放下；点座上的牌拿起来挪，点托盘放回去。
 */
export function setupXiaoxi(env: L3Env) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats, inv } = ctx;
  const root = xy.root;
  const jl = xy.jiLun;
  const FZ = D1 / 2;

  let seats: (number | null)[] | null = state.get<(number | null)[] | null>(L3_SAVE.seats, null);
  const can = () => active() && !has(L3_FLAG.xiaoxi) && !busy.on;

  const wood = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.37, 0.22), roughness: 0.6 });
  const woodHi = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.0, 0.82, 0.5), emissive: 0xffb84a, emissiveIntensity: 0.45, roughness: 0.5 });

  // ---- 托盘：门前座上一只朱漆托盘，十二道槽
  const tray = new THREE.Group();
  tray.position.set(TX, PL, TZ + FZ + 0.42);
  root.add(tray);
  const lac = new THREE.MeshPhysicalMaterial({ color: 0x6a120e, roughness: 0.4, clearcoat: 0.5 });
  tray.add(shadowed(box(1.34, 0.05, 0.2, lac, 0.01)));
  const trayBack = box(1.34, 0.08, 0.03, lac, 0.008);
  trayBack.position.set(0, 0.06, -0.085);
  tray.add(shadowed(trayBack));
  // 只罩托盘本身：牌立在上面，点牌要点得到牌
  const trayHit = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.24), hitMat());
  trayHit.position.y = 0.02;
  tray.add(trayHit);
  const traySlot = (j: number) => ({ pos: new THREE.Vector3((j - 5.5) * 0.108, 0.1, -0.02), rot: new THREE.Euler(-0.28, 0, 0) });

  // ---- 机轮上的十二个牌槽（随机轮转）
  const slotPose = (i: number) => {
    const a = Math.PI / 2 - (i * Math.PI * 2) / 12;
    return { pos: new THREE.Vector3(Math.cos(a) * SLOT_R, Math.sin(a) * SLOT_R, 0.045), rot: new THREE.Euler(0, 0, a - Math.PI / 2) };
  };
  const socketMat = new THREE.MeshStandardMaterial({ color: 0x0c0806, roughness: 0.9 });
  const slotHits: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const p = slotPose(i);
    const sock = box(TW + 0.014, TH + 0.014, 0.006, socketMat);
    sock.position.copy(p.pos).setZ(0.03);
    sock.rotation.copy(p.rot);
    jl.add(sock);
    const h = new THREE.Mesh(new THREE.BoxGeometry(TW + 0.04, TH + 0.04, 0.06), hitMat());
    h.position.copy(p.pos);
    h.rotation.copy(p.rot);
    jl.add(h);
    slotHits.push(h);
  }

  // ---- 十二块牌
  const tiles: THREE.Group[] = [];
  for (let k = 0; k < 12; k++) {
    const t = tileMesh(k, wood);
    t.visible = false;
    tiles.push(t);
    const h = new THREE.Mesh(new THREE.BoxGeometry(TW + 0.02, TH + 0.02, 0.04), hitMat());
    t.add(h);
    t.userData.hit = h;
  }
  let held: number | null = null;
  const poseOf = (k: number): { parent: THREE.Object3D; pos: THREE.Vector3; rot: THREE.Euler } => {
    const at = seats ? seats.indexOf(k) : -1;
    if (at >= 0) return { parent: jl, ...slotPose(at) };
    return { parent: tray, ...traySlot(TILE_POOL.indexOf(k as never)) };
  };
  const settle = (k: number, dur = 0.35) => {
    const t = tiles[k];
    const p = poseOf(k);
    if (t.parent !== p.parent) p.parent.attach(t);
    const lift = held === k ? 0.04 : 0;
    const to = p.pos.clone().add(new THREE.Vector3(0, 0, lift));
    if (dur <= 0) {
      t.position.copy(to);
      t.rotation.copy(p.rot);
      return Promise.resolve();
    }
    const from = t.position.clone();
    const q0 = t.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromEuler(p.rot);
    return tween(dur, (e) => {
      t.position.lerpVectors(from, to, e);
      t.quaternion.slerpQuaternions(q0, q1, e);
    }, ease.inOut);
  };
  const paint = () => tiles.forEach((t, k) => ((t.children[0] as THREE.Mesh).material = held === k ? woodHi : wood));
  const showAll = () => {
    tiles.forEach((t, k) => {
      t.visible = !!seats;
      void settle(k, 0);
    });
    paint();
  };

  const save = () => state.set(L3_SAVE.seats, seats);
  const lay = () => {
    if (seats) return;
    if (!inv.use(L3_ITEM.tiles)) return;
    seats = emptySeats();
    save();
    sfx.paper();
    tiles.forEach((t, k) => {
      t.visible = true;
      tray.attach(t);
      const p = traySlot(TILE_POOL.indexOf(k as never));
      t.position.copy(p.pos).add(new THREE.Vector3(0, 0.25, 0.05));
      t.rotation.copy(p.rot);
      void wait(TILE_POOL.indexOf(k as never) * 0.05).then(() => settle(k, 0.3));
    });
    hud.say('卦牌入盘。点牌再点座，或拖到座上。字小可放大牌架。', 5);
  };

  const pickUp = (k: number | null) => {
    const prev = held;
    held = k;
    paint();
    if (prev !== null) void settle(prev, 0.15);
    if (k !== null) void settle(k, 0.15);
  };

  // 托盘：没摆牌时拿着卦牌点它就摆；拿着座上的牌点它就放回
  input.add(trayHit, {
    views: ['men'],
    enabled: can,
    onClick: () => {
      if (!seats) return lay();
      if (held !== null && seats.includes(held)) {
        const k = held;
        seats = seats.map((v) => (v === k ? null : v));
        save();
        held = null;
        paint();
        sfx.tick(0.6);
        void settle(k);
      }
    },
  });
  const selectTile = (k: number) => {
    sfx.tick(.8);
    pickUp(held === k ? null : k);
    if (held !== null) hud.say(`拿起「${XIAOXI_NAME[held]}」。`, 2);
  };
  const put = (i: number) => {
    if (!seats) {
      if (inv.held === L3_ITEM.tiles) lay();
      else hud.say('十二个牌座空着。卦牌在物品栏里：拿起来，点门前的漆盘。', 3.5);
      return;
    }
    if (held === null) {
      // 空手点有牌的座：把那块拿起来
      const k = seats![i];
      if (k !== null) {
        sfx.tick(0.8);
        pickUp(k);
      } else hud.say('先从托盘里拿一块牌。', 2);
      return;
    }
    const k = held;
    const was = seats![i];
    seats = placeTile(seats!, k, i);
    save();
    held = null;
    paint();
    sfx.click();
    // 牌座上的字在这个机位里太小，放下时说一句是哪块进了哪一辰（只复述玩家刚做的，不评对错）。
    // 十二座排满了再添一句该去合门（还是合门才验，这里不说对不对）：原来排满了什么也不说，不知道算不算完（冷玩 2026-12-12 #5）
    const fullNow = seats.every((v) => v !== null);
    hud.say(`「${XIAOXI_NAME[k]}」放进「${ZHI[i]}」座。${fullNow ? '十二个牌座排满了：扣上门槛上的门闩，合上阁门，看它认不认。' : ''}`, fullNow ? 5.5 : 2.2);
    void settle(k);
    if (was !== null && was !== k) void settle(was);
  };
  const rc = new THREE.Raycaster();
  tiles.forEach((t,k) => {
    input.add(t.userData.hit as THREE.Mesh, {
      views: ['men'],
      enabled: () => can() && !!seats,
      onClick: () => selectTile(k),
      onDrag: () => { if (held !== k) selectTile(k); },
      onDragEnd: d => {
        if (d.cancelled || d.click || held !== k) return;
        rc.ray.copy(d.ray);
        const hit = rc.intersectObjects(slotHits, false)[0];
        if (hit) put(slotHits.indexOf(hit.object as THREE.Mesh));
      },
    });
  });
  slotHits.forEach((h,i) => {
    input.add(h, {
      views: ['men'],
      enabled: () => can() && (!!seats || inv.has(L3_ITEM.tiles)),
      onClick: () => put(i),
    });
  });
  enlargeTray(ctx, () => ({ held, seats }), can, selectTile, put);

  // 机轮本身（轮心、轮面、座外刻的时辰字）：兜底点区，点不中牌和牌座时回一句。
  // 座外那一圈金字是时辰名、不是牌，冷玩时有人以为牌已经在上面；轮心点了也没反应（冷玩 2026-12-12 #9、#13）
  const wheelFace = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.03, 24).rotateX(Math.PI / 2), hitMat());
  wheelFace.position.z = 0.03;
  jl.add(wheelFace);
  input.add(wheelFace, {
    views: ['men'],
    fallback: true,
    enabled: can,
    onClick: () => {
      if (seats) hud.say('机轮推不动：它跟着天梯走。牌座在轮心外头那一圈，座外的金字是各座的时辰。', 4.5);
      else if (inv.has(L3_ITEM.tiles)) hud.say('十二个牌座空着。卦牌在物品栏里：拿起来，点门前的漆盘。', 3.5);
      else hud.say('司辰机轮：一圈十二个牌座都空着，座外的金字刻的是各座的时辰。', 4.5);
    },
  });

  // ---- 阁门：两扇槅扇，开着（透光的棂格，关上也看得见机轮）
  const doorMat = glyphMat(latticeCanvas(DOOR_X, DOOR_Y1 - DOOR_Y0), 0xd8ac5c, 0.35);
  doorMat.side = THREE.DoubleSide;
  const leaves: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(TX + sx * (DOOR_X - 0.02), DOOR_Y0, TZ + FZ + 0.06);
    root.add(hinge);
    const leaf = new THREE.Group();
    leaf.position.x = -sx * (DOOR_X / 2);
    hinge.add(leaf);
    const h = DOOR_Y1 - DOOR_Y0;
    for (const [w, hh, x, y] of [
      [DOOR_X, 0.035, 0, h - 0.0175],
      [DOOR_X, 0.035, 0, 0.0175],
      [0.035, h, -DOOR_X / 2 + 0.0175, h / 2],
      [0.035, h, DOOR_X / 2 - 0.0175, h / 2],
      [DOOR_X, 0.03, 0, h * 0.12],
    ]) {
      const b = box(w, hh, 0.025, mats.woodDark, 0.004);
      b.position.set(x, y, 0);
      leaf.add(shadowed(b));
    }
    // 裙板：门扇下段实木
    const skirt = box(DOOR_X - 0.04, h * 0.12 - 0.04, 0.015, mats.carved, 0.004);
    skirt.position.set(0, h * 0.06, 0);
    leaf.add(shadowed(skirt));
    const lat = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_X - 0.05, h * 0.84), doorMat);
    lat.position.set(0, h * 0.12 + (h * 0.88) / 2 - 0.01, 0);
    leaf.add(lat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 6, 16), mats.gold);
    ring.position.set(-sx * (DOOR_X / 2 - 0.06), h * 0.45, 0.02);
    leaf.add(ring);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(DOOR_X, h, 0.08), hitMat());
    hit.position.y = h / 2;
    leaf.add(hit);
    leaf.userData.hit = hit;
    leaves.push(hinge);
  }
  /** 0 合上，1 敞开（往里开，贴着两根楹柱的里侧：正面看是两道窄边，不挡楹柱） */
  const setDoor = (k: number) => leaves.forEach((hg, i) => (hg.rotation.y = (i ? -1 : 1) * k * 1.5));
  setDoor(has(L3_FLAG.xiaoxi) ? 0 : 1);

  // ---- 木人：xiaoxi 之前不露（诚实条件 4）。阁门一合，从门前台基的暗格里升起来，手里一块牌，背面朝外
  const figure = new THREE.Group();
  figure.position.set(TX, PL + 0.12, TZ + FZ + 0.2);
  figure.scale.setScalar(1.3);
  root.add(figure);
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const placard = new THREE.Group();
  {
    // 宋人报时木人：圆领袍、宽袖、金带，头戴展脚幞头
    const robe = new THREE.MeshStandardMaterial({ color: 0x23324a, roughness: 0.72 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xd2a77a, roughness: 0.55 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x120c08, roughness: 0.6 });
    const body = lathePts(
      [
        [0.0, 0],
        [0.105, 0],
        [0.1, 0.06],
        [0.075, 0.2],
        [0.07, 0.26],
        [0.05, 0.3],
        [0.0, 0.305],
      ],
      robe,
    );
    figure.add(shadowed(body));
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.008, 6, 24).rotateX(Math.PI / 2), mats.gold);
    belt.position.y = 0.2;
    figure.add(belt);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 6, 18).rotateX(Math.PI / 2), robe);
    collar.position.y = 0.305;
    figure.add(collar);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.03, 10), skin);
    neck.position.y = 0.315;
    figure.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), skin);
    head.scale.set(0.92, 1.08, 0.95);
    head.position.y = 0.365;
    figure.add(shadowed(head));
    // 眉眼：两道墨
    for (const sx of [-1, 1]) {
      const eye = box(0.016, 0.004, 0.004, ink);
      eye.position.set(sx * 0.017, 0.372, 0.042);
      figure.add(eye);
    }
    // 展脚幞头：方顶 + 两根平伸的长脚
    const cap = box(0.075, 0.05, 0.07, ink, 0.012);
    cap.position.y = 0.415;
    figure.add(cap);
    const capTop = box(0.05, 0.03, 0.05, ink, 0.01);
    capTop.position.set(0, 0.445, -0.01);
    figure.add(capTop);
    const wing = box(0.32, 0.008, 0.012, ink);
    wing.position.set(0, 0.425, -0.03);
    figure.add(wing);
    for (const [g, sx] of [
      [armL, -1],
      [armR, 1],
    ] as const) {
      g.position.set(sx * 0.075, 0.28, 0);
      // 宽袖：上窄下宽
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.04, 0.15, 10), robe);
      sleeve.position.y = -0.075;
      g.add(sleeve);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), skin);
      hand.position.y = -0.155;
      g.add(hand);
      g.rotation.x = -0.9;
      figure.add(g);
    }
    placard.position.set(0, 0.2, 0.09);
    figure.add(placard);
    const pb = box(0.11, 0.17, 0.012, mats.woodDark, 0.004);
    placard.add(shadowed(pb));
    const front = box(0.1, 0.16, 0.004, wood, 0.002);
    front.position.z = 0.006;
    placard.add(front);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.15), new THREE.MeshStandardMaterial({ map: canvasTex(columnCanvas(XIAOXI_NAME[TAI], 96, FONT_KAI)), color: 0x22130a, transparent: true, depthWrite: false }));
    face.position.z = 0.0085;
    placard.add(face);
    placard.rotation.y = Math.PI; // 字朝里，背面朝外
  }
  figure.visible = has(L3_FLAG.xiaoxi);
  // 点木人：回一句（原来点了没反应；牌面朝里是有意的，诚实条件 4）
  const figureHit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 0.26), hitMat());
  figureHit.position.set(0, 0.25, 0.03);
  figure.add(figureHit);
  input.add(figureHit, {
    views: ['men'],
    enabled: () => active() && has(L3_FLAG.xiaoxi) && !busy.on,
    onClick: () => hud.say('小木人捧着一块牌，背面朝外，看不见写的什么。它在等自己的时辰。', 4.5),
  });

  // 门闩：门槛正中一对铜门环、一根闩。门扇开着是侧面朝外，点不准，合门就点它
  const bolt = new THREE.Group();
  bolt.position.set(TX, PL + 0.22, TZ + FZ + 0.1);
  root.add(bolt);
  {
    const plate = box(0.2, 0.08, 0.012, mats.bronzeDark, 0.006);
    bolt.add(plate);
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 8, 20), mats.gold);
      r.position.set(sx * 0.055, -0.02, 0.02);
      bolt.add(shadowed(r));
      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), mats.bronze);
      boss.position.set(sx * 0.055, 0.012, 0.01);
      bolt.add(boss);
    }
  }
  const boltHit = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.2), hitMat());
  boltHit.position.copy(bolt.position);
  root.add(boltHit);

  // 点门（门扇或门闩）：合上验
  const told = { empty: 0 };
  [...leaves.map((hg) => hg.children[0].userData.hit as THREE.Mesh), boltHit].forEach((hit) =>
    input.add(hit, {
      views: ['men'],
      enabled: can,
      onClick: async () => {
        const left = seats ? seats.filter((v) => v === null).length : 12;
        if (left) {
          sfx.deny();
          hud.say(left === 12 ? '机轮的牌座都空着，合上门也报不了时。' : `还有 ${left} 个牌座空着。`, 3);
          told.empty++;
          return;
        }
        busy.on = true;
        input.locked = true;
        pickUp(null);
        sfx.slide(0.5, 0.6);
        if (xiaoxiSolved(seats!)) {
          await tween(0.9, (k) => setDoor(1 - k), ease.inOut);
          sfx.latch();
          state.set(L3_FLAG.xiaoxi);
          await wait(0.5);
          figure.visible = true;
          figure.position.y = PL + 0.12 - 0.62;
          await tween(1.2, (k) => (figure.position.y = PL + 0.12 - 0.62 * (1 - k)), ease.out);
          sfx.solve();
          hud.say('阁门「咔」地合上了。门前的台上升起一个小木人，手里捧着一块牌，背面朝外。', 7);
        } else {
          await tween(0.5, (k) => setDoor(1 - 0.75 * k), ease.in);
          sfx.deny();
          await tween(0.5, (k) => setDoor(0.25 + 0.75 * k), ease.out);
          // 只说错在哪一类（次序），不说哪一块（诚实条件 3）
          hud.say('阁门合到一半就顶住了，合不上：十二块牌的次序还不对。', 4.5);
        }
        input.locked = false;
        busy.on = false;
      },
    }),
  );

  showAll();

  return {
    view: new THREE.Vector3(TX, PL + 0.62, TZ + FZ + 0.15),
    /** 木人举牌那一刻凑近看的地方 */
    figureAt: new THREE.Vector3(TX, PL + 0.12 + 0.55, TZ + FZ + 0.2),
    /** 结局：木人举牌、翻过来 */
    raise: async () => {
      await tween(1.4, (k) => {
        armL.rotation.x = armR.rotation.x = -0.9 - 2.0 * k;
        placard.position.y = 0.2 + 0.32 * k;
        placard.rotation.y = Math.PI * (1 - k);
      }, ease.inOut);
    },
    setRaised: () => {
      armL.rotation.x = armR.rotation.x = -2.9;
      placard.position.y = 0.52;
      placard.rotation.y = 0;
    },
    /** 第八关的把手（只在 l8_start 以后调）：举着的牌放下一半又举回去，报一个时辰 */
    nod: async () => {
      const dip = (k: number) => {
        armL.rotation.x = armR.rotation.x = -2.9 + 1.0 * k;
        placard.position.y = 0.52 - 0.16 * k;
      };
      await tween(0.35, dip, ease.inOut);
      await tween(0.45, (k) => dip(1 - k), ease.inOut);
    },
  };
}
