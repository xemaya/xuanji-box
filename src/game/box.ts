import * as THREE from 'three';
import type { Interactable } from '../engine/interact';
import { ease, HAUL_HIT, jolt, tween, wait } from '../engine/tween';
import { D, FACE, FOOT, H, INSET, LID, W, YC, YTOP, type Ctx, type FaceId } from './ctx';
import { box, fretCanvas, holedPanel, inlay, lathe, normalizeUV, shadowed, type Hole, type TexName } from './mats';

const SEAL_COLOR: Record<Exclude<FaceId, 'top'>, number> = {
  left: 0x3dffb4, // 青龙
  right: 0xeef2ff, // 白虎
  back: 0x6f8dff, // 玄武
  front: 0xff6240, // 朱雀
};

/** 四象之印：每面一道光脉，从兽首一路亮到匣顶 */
export class Seals {
  private mats = {} as Record<string, THREE.MeshStandardMaterial>;
  lit: Record<string, boolean> = {};
  private closers = new Map<string, (openness: number) => void>();
  register(face: string, close: (openness: number) => void) {
    this.closers.set(face, close);
  }

  /** 原先通关的旗标照留。最后一夜只把四扇门和错金光脉收回。 */
  reseal(fraction: number): void {
    ['back', 'right', 'left', 'front'].forEach((face, i) => {
      const k = THREE.MathUtils.smoothstep(fraction, i * .18, i * .18 + .46);
      this.closers.get(face)?.(1 - k);
      this.mats[face].emissiveIntensity = (1 - k) * 1.5;
    });
  }
  onAll: ((instant: boolean) => void) | null = null;

  constructor(private ctx: Ctx) {
    for (const f of Object.keys(SEAL_COLOR) as (keyof typeof SEAL_COLOR)[]) {
      this.mats[f] = new THREE.MeshStandardMaterial({
        color: 0x4a3a22,
        metalness: 1,
        roughness: 0.4,
        emissive: SEAL_COLOR[f],
        emissiveIntensity: 0,
      });
    }
  }

  mat(face: string): THREE.MeshStandardMaterial {
    return this.mats[face];
  }

  /** 在某个面上沿折线铺一道嵌线 */
  vein(face: string, parent: THREE.Object3D, pts: [number, number][], width = 0.035, z = 0.004): void {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len + width, width, 0.012), this.mats[face]);
      m.position.set((ax + bx) / 2, (ay + by) / 2, z);
      m.rotation.z = Math.atan2(by - ay, bx - ax);
      parent.add(m);
    }
  }

  count(): number {
    return Object.values(this.lit).filter(Boolean).length;
  }

  light(face: string, instant = false): void {
    if (this.lit[face]) return;
    this.lit[face] = true;
    const m = this.mats[face];
    if (instant) {
      m.emissiveIntensity = 1.5;
    } else {
      this.ctx.sfx.seal(this.count() - 1);
      void tween(2.2, (k) => (m.emissiveIntensity = 1.5 * k + Math.sin(k * Math.PI) * 2.5), ease.out);
    }
    if (this.count() === 4) this.onAll?.(instant);
  }
}

export interface SealDoor {
  group: THREE.Group;
  /** 龛内坐标系：原点在洞口圆心，-z 朝里 */
  niche: THREE.Group;
  shelfY: number;
  radius: number;
  opened: boolean;
  setAmount(k: number): void;
  open(instant?: boolean): Promise<void>;
}

/** 兽首圆门：两半向两侧滑开，露出后面的龛 */
let _shelfMat: THREE.MeshStandardMaterial | null = null;
function shelfMat(mats: Ctx['mats']): THREE.MeshStandardMaterial {
  if (!_shelfMat) {
    const map = mats.tex.wood.clone();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, 0.5);
    map.needsUpdate = true;
    _shelfMat = new THREE.MeshStandardMaterial({ map, color: new THREE.Color(0.5, 0.36, 0.3), roughness: 0.82, metalness: 0, envMapIntensity: 0.25 });
  }
  return _shelfMat;
}

export function makeSealDoor(ctx: Ctx, face: FaceId, x: number, y: number, R: number, texName: TexName): SealDoor {
  const { mats } = ctx;
  const parent = ctx.faces[face];
  const group = new THREE.Group();
  group.position.set(x, y, 0);
  parent.add(group);

  const bezel = lathe(
    [
      [R - 0.025, -0.02],
      [R - 0.025, 0.03],
      [R + 0.015, 0.06],
      [R + 0.06, 0.05],
      [R + 0.1, 0.0],
    ],
    mats.bronze,
    72,
  );
  group.add(bezel);
  // 门环外一圈小乳钉共用一份球面。
  const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), mats.gold, 24);
  const at = new THREE.Matrix4();
  for (let i = 0; i < studs.count; i++) {
    const a = (i / studs.count) * Math.PI * 2;
    studs.setMatrixAt(i, at.makeTranslation(Math.cos(a) * (R + 0.062), Math.sin(a) * (R + 0.062), 0.045));
  }
  group.add(studs);

  const tex = mats.tex[texName];
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    bumpMap: tex,
    bumpScale: 4,
    color: new THREE.Color(1.9, 1.75, 1.45),
    metalness: 0.9,
    roughness: 0.46,
  });
  const half = (side: 1 | -1) => {
    const s = new THREE.Shape();
    if (side === 1) s.absarc(0, 0, R, -Math.PI / 2, Math.PI / 2, false);
    else s.absarc(0, 0, R, Math.PI / 2, (Math.PI * 3) / 2, false);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: 40 });
    g.translate(0, 0, -0.055);
    normalizeUV(g, R * 2, -R, -R);
    return shadowed(new THREE.Mesh(g, mat), false, true);
  };
  const hl = half(-1);
  const hr = half(1);
  group.add(hl, hr);

  // 龛
  const niche = new THREE.Group();
  group.add(niche);
  const depth = 0.82;
  const feltIn = mats.felt.clone();
  feltIn.side = THREE.BackSide;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.005, R - 0.005, depth, 48, 1, true), feltIn);
  wall.rotation.x = Math.PI / 2;
  wall.position.z = -0.1 - depth / 2;
  niche.add(wall);
  const backWall = new THREE.Mesh(new THREE.CircleGeometry(R, 48), mats.bronzeDark);
  backWall.position.z = -0.1 - depth;
  niche.add(backWall);
  const shelfY = -R * 0.5;
  // 搁板：四个龛共用一块哑光的深色木料。不用带清漆的 woodDark——
  // 龛里的灯离得近，掠射角下清漆层会反成一片白。
  const shelf = box(R * 1.72, 0.04, depth - 0.06, shelfMat(mats));
  shelf.position.set(0, shelfY - 0.02, -0.1 - depth / 2);
  niche.add(shelf);
  const lip = box(R * 1.72, 0.014, 0.014, mats.gold);
  lip.position.set(0, shelfY - 0.003, -0.1 - 0.03);
  niche.add(lip);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075), ctx.seals.mat(face));
  gem.position.set(0, R * 0.42, -0.1 - depth + 0.06);
  gem.scale.z = 0.5;
  niche.add(gem);
  const socket = lathe(
    [
      [0.1, 0],
      [0.13, 0.02],
      [0.11, 0.035],
    ],
    mats.gold,
    24,
  );
  socket.position.copy(gem.position);
  socket.position.z -= 0.04;
  niche.add(socket);
  const light = new THREE.PointLight(0xffc98a, 0, 2.4, 2);
  light.position.set(0, R * 0.55, -0.22);
  niche.add(light);

  const door: SealDoor = {
    group,
    niche,
    shelfY,
    radius: R,
    opened: false,
    setAmount(k: number) {
      hl.position.x = -R * 1.03 * k;
      hr.position.x = R * 1.03 * k;
      light.intensity = 0.6 * k;
    },
    async open(instant = false) {
      if (door.opened) return;
      door.opened = true;
      if (instant) {
        door.setAmount(1);
        return;
      }
      ctx.sfx.latch();
      await tween(0.25, (k) => door.setAmount(0.03 * k), ease.out);
      ctx.sfx.stone(1.5);
      void wait(1.5 * HAUL_HIT).then(() => {
        ctx.sfx.clunk(0.7);
        jolt(ctx.rig, 0.014);
      });
      await tween(1.5, (k) => door.setAmount(0.03 + 0.97 * k), ease.haul);
    },
  };
  ctx.seals.register(face, openness => door.setAmount(openness));
  return door;
}

/** 面板 + 回纹描金边 */
export function makeFacePanel(ctx: Ctx, face: FaceId, holes: Hole[], mat?: THREE.Material): THREE.Mesh {
  const [w, h] = FACE[face];
  const panel = holedPanel(w + 0.1, h + 0.1, 0.12, holes, mat ?? ctx.mats.wood);
  ctx.faces[face].add(panel);
  const border = inlay(fretCanvas(w - 0.06, h - 0.06), w - 0.06, h - 0.06);
  ctx.faces[face].add(border);
  return panel;
}

export function buildBody(ctx: Ctx): void {
  const { mats } = ctx;
  const body = ctx.box;

  // 四柱
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const post = box(0.2, H, 0.2, mats.woodDark, 0.02);
      post.position.set(sx * (W / 2 - 0.1), YC, sz * (D / 2 - 0.1));
      body.add(post);
      // 包角
      for (const sy of [-1, 1]) {
        const cap = box(0.25, 0.36, 0.25, mats.bronze, 0.02);
        cap.position.set(post.position.x, YC + sy * (H / 2 - 0.16), post.position.z);
        body.add(cap);
        for (const [dx, dz] of [
          [sx * 0.13, 0],
          [0, sz * 0.13],
        ]) {
          for (const oy of [-0.09, 0.09]) {
            const stud = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mats.gold);
            stud.position.set(cap.position.x + dx, cap.position.y + oy, cap.position.z + dz);
            body.add(stud);
          }
        }
      }
    }

  // 上下横枨
  for (const sy of [-1, 1]) {
    const y = YC + sy * (H / 2 - 0.1);
    for (const sz of [-1, 1]) {
      const r = box(W - 0.4, 0.2, 0.16, mats.woodDark, 0.015);
      r.position.set(0, y, sz * (D / 2 - 0.08));
      body.add(r);
      const line = box(W - 0.46, 0.018, 0.012, mats.gold);
      line.position.set(0, y - sy * 0.085, sz * (D / 2 + 0.002));
      body.add(line);
    }
    for (const sx of [-1, 1]) {
      const r = box(0.16, 0.2, D - 0.4, mats.woodDark, 0.015);
      r.position.set(sx * (W / 2 - 0.08), y, 0);
      body.add(r);
      const line = box(0.012, 0.018, D - 0.46, mats.gold);
      line.position.set(sx * (W / 2 + 0.002), y - sy * 0.085, 0);
      body.add(line);
    }
  }

  // 底座与兽足
  const plinth = box(W + 0.26, 0.14, D + 0.26, mats.woodDark, 0.03);
  plinth.position.set(0, FOOT - 0.05, 0);
  body.add(plinth);
  const band = box(W + 0.29, 0.035, D + 0.29, mats.bronze, 0.01);
  band.position.set(0, FOOT - 0.05, 0);
  body.add(band);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            [0.0, 0],
            [0.2, 0],
            [0.23, 0.04],
            [0.16, 0.12],
            [0.14, 0.22],
            [0.21, 0.3],
            [0.22, FOOT - 0.12],
            [0.0, FOOT - 0.12],
          ].map(([r, y]) => new THREE.Vector2(r, y)),
          28,
        ),
        mats.bronze,
      );
      foot.position.set(sx * (W / 2 - 0.22), 0, sz * (D / 2 - 0.22));
      body.add(shadowed(foot));
    }

  // 匣底、匣盖
  const floor = box(W - 0.1, 0.1, D - 0.1, mats.woodDark);
  floor.position.set(0, FOOT + 0.05, 0);
  body.add(floor);
  const lid = box(W + 0.2, LID, D + 0.2, mats.woodDark, 0.035);
  lid.position.set(0, YTOP + LID / 2, 0);
  body.add(lid);
  const lidBand = box(W + 0.23, 0.04, D + 0.23, mats.bronze, 0.01);
  lidBand.position.set(0, YTOP + 0.05, 0);
  body.add(lidBand);

  shadowed(body);
}

export function makeFaces(ctx: Ctx): void {
  const mk = (id: FaceId, pos: [number, number, number], ry: number, rx = 0) => {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(rx, ry, 0);
    ctx.box.add(g);
    ctx.faces[id] = g;
  };
  mk('front', [0, YC, D / 2 - INSET], 0);
  mk('back', [0, YC, -D / 2 + INSET], Math.PI);
  mk('right', [W / 2 - INSET, YC, 0], Math.PI / 2);
  mk('left', [-W / 2 + INSET, YC, 0], -Math.PI / 2);
  mk('top', [0, YTOP + LID + 0.001, 0], 0, -Math.PI / 2);
}

export function makeViews(ctx: Ctx): void {
  const { rig, input } = ctx;
  const c = new THREE.Vector3(0.55, 1.34, 0.38);
  rig.add({ id: 'overview', parent: null, target: c, yaw: 0.34, pitch: 0.34, dist: 13.8, yawRange: Infinity, pitchMin: 0.1, pitchMax: 1.2, distMin: 8.5, distMax: 15 });
  const fv = (id: FaceId, yaw: number, dist: number, label: string) => {
    const t = ctx.faces[id].getWorldPosition(new THREE.Vector3());
    rig.add({ id, parent: 'overview', target: t, yaw, pitch: 0.1, dist, yawRange: 0.5, pitchMin: -0.06, pitchMax: 0.5, distMin: dist * 0.62, label });
    const [w, h] = FACE[id];
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.3, h + 0.3), new THREE.MeshBasicMaterial());
    zone.position.z = 0.1;
    ctx.faces[id].add(zone);
    input.addZone(zone, id, 'overview');
  };
  fv('front', 0, 6.3, '朱雀 · 南');
  fv('right', Math.PI / 2, 5.6, '白虎 · 西');
  fv('back', Math.PI, 6.3, '玄武 · 北');
  fv('left', -Math.PI / 2, 5.6, '青龙 · 东');

  const tt = ctx.faces.top.getWorldPosition(new THREE.Vector3());
  rig.add({ id: 'top', parent: 'overview', target: tt, yaw: 0, pitch: 1.25, dist: 6.6, yawRange: 0.6, pitchMin: 0.85, pitchMax: 1.45, distMin: 3.6, label: '天盘' });
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 3.3), new THREE.MeshBasicMaterial());
  zone.position.z = 0.1;
  ctx.faces.top.add(zone);
  input.addZone(zone, 'top', 'overview');
}

/**
 * 竖屏构图：每个机位横向要装下的内容半宽（面上的世界单位，以机位 target 为中心）。
 * 竖屏的横向视角只有横屏的一半多，近观会把铜闩、蛇睛、闲桩、曲柄方孔裁到屏外，钥孔压在物品栏底下。
 */
const FIT_HALF: Record<string, number> = {
  front: 2.1,
  back: 2.1,
  left: 1.6,
  right: 1.6,
  top: 2.1,
  gears: 1.5, // 闲桩上的中轮到 -1.4，曲柄绕主动轮；右边从动轮、复位钮到 1.3
  shell: 1.2, // 西片入口到右侧蛇睛
  lock: 1.3,
  keyhole: 0.5,
  rings: 1.4,
  frontNiche: 0.7,
  leftNiche: 0.65,
  rightNiche: 0.6,
  backNiche: 0.7,
};
const fitBase = new Map<string, { target: THREE.Vector3; dist: number }>();

/**
 * 按眼下的屏幕给第一关的面机位、近观重新算距离：横向装得下内容，并让开右侧物品栏那一列。
 * 宽屏（宽高比 ≥ 1.2，桌面、横持手机）一点不动，和截图基准一致。开局和每次窗口变化时调。
 */
export function fitL1Views(ctx: Ctx): void {
  const { rig, stage } = ctx;
  const w = window.innerWidth;
  const cam = stage.camera;
  const tH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
  const overview = rig.views.get('overview')!;
  overview.target.set(cam.aspect < .7 ? .45 : .55, 1.34, .38);
  overview.dist = cam.aspect < .7 ? 15 : 13.8;
  rig.refit(overview);
  // 物品格宽 + 右边距 + 一点余量（style.css：.inv 的 right 与 --slot）
  const reserve = (w <= 720 ? 58 : 74) + 18 + 8;
  const left = 8;
  const usable = (w - reserve - left) / w;
  for (const [id, half] of Object.entries(FIT_HALF)) {
    const v = rig.views.get(id);
    if (!v) continue;
    if (!fitBase.has(id)) fitBase.set(id, { target: v.target.clone(), dist: v.dist });
    const b = fitBase.get(id)!;
    const need = half / (tH * usable);
    if (cam.aspect >= 1.2 || need <= b.dist) {
      v.target.copy(b.target);
      v.dist = b.dist;
    } else {
      v.dist = need;
      // 内容挪到物品栏左边那块空处的正中：target 沿镜头右方挪过去，画面就往左让
      const shift = ((reserve - left) / w) * need * tH;
      v.target.copy(b.target).add(new THREE.Vector3(Math.cos(v.yaw), 0, -Math.sin(v.yaw)).multiplyScalar(shift));
    }
    rig.refit(v);
  }
}

/** 面局部坐标 → 世界坐标 */
export function faceWorld(ctx: Ctx, face: FaceId, x: number, y: number, z = 0): THREE.Vector3 {
  ctx.box.updateWorldMatrix(true, true);
  return ctx.faces[face].localToWorld(new THREE.Vector3(x, y, z));
}

export const FACE_YAW: Record<FaceId, number> = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2, top: 0 };

/** 在某面上加一个更近的机位 */
export function addSubView(
  ctx: Ctx,
  id: string,
  face: FaceId,
  at: [number, number, number],
  dist: number,
  opts: { pitch?: number; label?: string; zone?: [number, number, number, number]; enabled?: () => boolean; yawRange?: number; pitchMin?: number; pitchMax?: number } = {},
): void {
  const target = faceWorld(ctx, face, at[0], at[1], at[2]);
  const pitch = opts.pitch ?? (face === 'top' ? 1.3 : 0.08);
  ctx.rig.add({
    id,
    parent: face,
    target,
    yaw: FACE_YAW[face],
    pitch,
    dist,
    yawRange: opts.yawRange ?? 0.45,
    pitchMin: opts.pitchMin ?? pitch - 0.3,
    pitchMax: opts.pitchMax ?? pitch + 0.35,
    distMin: dist * 0.6,
    label: opts.label,
  });
  if (opts.zone) {
    const [zx, zy, zw, zh] = opts.zone;
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(zw, zh), new THREE.MeshBasicMaterial());
    zone.position.set(zx, zy, 0.12);
    ctx.faces[face].add(zone);
    ctx.input.addZone(zone, id, face, opts.enabled);
  }
}

/** 龛里/屉里的可拾取物 */
export function makePickup(
  ctx: Ctx,
  obj: THREE.Object3D,
  itemId: string,
  opts: { name?: string; views?: string[]; enabled?: () => boolean; onPick?: () => void } = {},
): void {
  const flag = `got_${itemId}`;
  if (ctx.state.has(flag)) {
    obj.visible = false;
    return;
  }
  // 小轮的轴眼、半珏的缺口、星钥的柄环都是自然落点。补到眼内，避免点穿去换机位。
  if (['gear', 'jadeA', 'jadeB', 'key', 'crank'].includes(itemId)) {
    obj.updateWorldMatrix(true, true);
    const centre = obj.worldToLocal(new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()));
    const grip = new THREE.Mesh(new THREE.SphereGeometry(itemId === 'gear' ? .19 : .2, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    grip.position.copy(centre);
    obj.add(grip);
  }
  let taken = false;
  const take = () => {
    if (taken) return;
    taken = true;
    ctx.input.remove(obj);
    ctx.state.set(flag);
    ctx.inv.add(itemId);
    opts.onPick?.();
    // 朝镜头飞一小段再消失
    const start = obj.position.clone();
    const camLocal = obj.parent!.worldToLocal(ctx.stage.camera.position.clone());
    const end = start.clone().lerp(camLocal, 0.35);
    const s0 = obj.scale.clone();
    void tween(
      0.45,
      (k) => {
        obj.position.lerpVectors(start, end, k);
        obj.scale.copy(s0).multiplyScalar(1 - k * 0.85);
      },
      ease.in,
    ).then(() => (obj.visible = false));
  };
  let pulled = false;
  const ia: Interactable = {
    name: opts.name,
    views: opts.views,
    cursor: 'pointer',
    enabled: () => obj.visible && (opts.enabled ? opts.enabled() : true),
    onClick: take,
    // 拖起来也算拿到，不能变成转视角（冷玩 2026-12-24）。走 onClick：关卡包过一层「远处点它先走近」的，拖也一样先走近
    onDragStart: () => void (pulled = false),
    onDrag: (d) => {
      if (pulled) return;
      pulled = true;
      ia.onClick?.(d);
    },
  };
  ctx.input.add(obj, ia);
}
