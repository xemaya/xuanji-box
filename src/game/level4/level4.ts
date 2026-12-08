import * as THREE from 'three';
import { rayOnPlane, twistTracker } from '../../engine/interact';
import { clamp, ease, lerp, tween, wait, wrapPi } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { box, canvasTex, hitMat, twistGlyph } from '../mats';
import type { Room } from '../room';
import * as P from './paper';

/**
 * 第四关《卧游》：案头那册夹着书签的《卧游册》——一本立体的纸艺册页。
 *
 *   上一关末了，晨光停在那摞书上 → 翻开，纸上的山水一层层立起来
 *   → 书签顶上剪着一个行人：插在路口，他自己顺着墨点往前走，你只管替他开路
 *   → 渡：船横在对岸。拖「舟」字纸签，把船拉过来，载他过去
 *   → 山：深涧、云。「梁」字纸签一推，石梁伸出来，云也跟着合上（它们粘在同一条纸上）
 *        ——先过涧，再把纸签拉回去
 *   → 台：一只天轮（日、霞、月、星）。「月出桥合」「日入而启」：先月后霞，行人上了观星台
 *   → 转到「星」，举镜：角宿之南，那颗不在纸上的星。
 *
 * 规则只有一条：行人自己会走。谜面都印在纸上（纸签上的字、桥头和门楣的刻字）。
 */

/** 摊开之后搁在案前正中：璇玑匣就在它后头 */
const BOOK_AT = new THREE.Vector3(1.0, 0, 4.25);
/** 晨光照在册页上：纸白，光得收着点 */
const LIGHT = { angle: 0.2, power: 0.085, warm: 0.45 };
/** 纸的底色压一压：留出高光的余地 */
const PAPER_K = 0.8;
/** 半册的厚度：页面在册底之上这么高 */
const TH = 0.14;
/** 合着搁在那摞书顶上的样子 */
const REST = { x: -6.527, y: 0.426, z: 3.036, yaw: 0.61, s: 0.72 };
const L4_ITEMS = ['lens', 'walker'];
const HALF = Math.PI / 2;
const { PW, PD } = P;

// 三开页上的路（纸上坐标：x 向右，z 朝读者）
const ROAD1: [number, number][] = [
  [-2.3, 0.3],
  [-1.0, 0.3],
  [1.0, 0.3],
  [2.55, 0.3],
];
const ROAD2: [number, number][] = [
  [-2.55, 0.35],
  [-0.52, 0.35],
  [0.52, 0.35],
  [0.9, 0.22],
  [1.18, -0.12],
  [1.18, -0.6],
];
const ROAD3: [number, number][] = [
  [-2.55, -0.2],
  [0.04, -0.2],
  [0.84, -0.2],
  [1.27, -0.42],
];
const BOAT_L = -0.43;
const BOAT_RUN = 0.86;
const STRIP_RUN = 0.97;
const DIAL = { x: -1.0, z: 0.42, r: 0.5 };
const SKY_Z = -0.97;
const TOWER_X = 0.9;
const TOWER_Z = -0.5;
/** 台门跟前 */
const DOOR_AT: [number, number] = [0.99, TOWER_Z + 0.12];
const TOP_AT = new THREE.Vector3(TOWER_X + 0.5, P.TOWER.top, TOWER_Z - 0.018);
const SKY_NAMES = P.SKY_NAMES;

export function hints4(ctx: Ctx): string[] {
  const s = ctx.state;
  if (s.has('l4_finale')) return [];
  if (!s.has('l4_open')) return ['晨光停着的那摞书，最上面一册题着「卧游册」，书口露着半枚书签。', '点那册书，把它翻开。'];
  if (!s.has('got_walker')) return ['册页里的山水是一层层立起来的纸。左页上躺着那枚朱红的书签——点它，拿起来。'];
  if (!s.has('l4_walker')) return ['书签顶上剪着一个行人，脚下留着一截纸榫。', '左页最左边、那串墨点的起头，印着两枚朱红的脚印，脚印后面有一道缝。点那里，把行人插上去。'];
  const pos = s.get<number>('l4_pos', 11);
  const page = Math.floor(pos / 10);
  const node = pos % 10;
  if (page === 1) {
    if (node >= 5) return ['行人走出了这一页。点一下册页（或右边那枚「翻」字纸签），翻过去。'];
    if (node === 3) return ['行人上了船。按住册页下沿那枚「舟」字纸签往右拖，把船拉到对岸。'];
    return [
      '行人自己会顺着纸上的墨点往前走，你只管替他开路。他停在渡口——船横在对岸。',
      '册页下沿露着一枚写着「舟」的纸签。按住它左右拖，船就跟着走（点一下也行）。',
      '把船拖到这一岸，行人会自己上船；再把船拖回对岸。',
    ];
  }
  if (page === 2) {
    if (node >= 5) return ['行人进了山亭。点一下册页（或右边那枚「翻」字纸签），翻过去。'];
    if (node >= 4) return ['石梁伸出来的时候，云也跟着合上了——梁和云粘在同一条纸上。', '行人已经过了涧，石梁用不着了。把「梁」字纸签拉回右边，云就散开。'];
    return ['一道深涧拦在路上。册页下沿露着一枚写着「梁」的纸签。', '按住「梁」字纸签往左推：石梁从对岸的纸缝里伸出来，行人自己会过去。'];
  }
  if (node < 4)
    return [
      '这一页没有纸签，左页上有一只天轮：日、霞、月、星。按住它画圈（或点轮上的格子），转进朱框里的那一格，就是此刻纸上的天。转一转，看纸上有什么跟着动。',
      '壕沟的桥头刻着「月出桥合」。把「月」转进朱框，旋桥就合上，行人自己会过去。',
    ];
  if (node < 5) return ['行人过了壕，台门却关着。门楣上写着「日入而启」——日落的时候才开。', '把天轮转回「霞」。旋桥会转开，不要紧：行人已经在这一岸了。'];
  return [
    '行人上了台顶，台上那架小仪对着天——可天亮着，看不见星。把天轮转到「星」。',
    '北斗、角宿都浮出来了。还记得玉衡上那句「角南一星」么？那颗星不在任何图上，只在镜中——举起透光镜（右下角的镜钮），看角宿两星的南边。',
    '镜中，「角」下面那颗星的右下方多出一粒光。点它。',
  ];
}

const paperMat = (map: THREE.Texture, alpha = true) =>
  new THREE.MeshStandardMaterial({ map, color: new THREE.Color(PAPER_K, PAPER_K, PAPER_K), alphaTest: alpha ? 0.5 : 0, side: THREE.DoubleSide, roughness: 0.92, metalness: 0 });

/** 立着的一片：原点在左下角，绕底边折。u0..u1 取贴图横向的一段 */
function upright(map: THREE.Texture, w: number, h: number, u0 = 0, u1 = 1): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(w / 2, h / 2, 0);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
  const m = new THREE.Mesh(geo, paperMat(map));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** 平躺的一片：原点在正中 */
function lying(map: THREE.Texture, w: number, d: number, alpha = false, u0 = 0, u1 = 1): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-HALF);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
  const m = new THREE.Mesh(geo, paperMat(map, alpha));
  m.receiveShadow = true;
  m.castShadow = alpha;
  return m;
}

/** 纸人：原点在脚下正中 */
function figure(map: THREE.Texture): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(0.3, 0.44);
  geo.translate(0, 0.22, 0);
  const m = new THREE.Mesh(geo, paperMat(map));
  m.castShadow = true;
  return m;
}

interface Spread {
  tex: THREE.Texture;
  gL: THREE.Mesh;
  gR: THREE.Mesh;
  L: THREE.Group;
  R: THREE.Group;
  /** 机关：纸签、船、桥、云…… */
  M: THREE.Group;
  /** 会折起来的立片，从后往前 */
  folds: THREE.Object3D[];
  k: number;
}

export function buildLevel4(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const scene = stage.scene;
  const started = () => state.has('l4_start');
  const active = () => state.has('l4_start') && !state.has('l4_finale');
  const opened = () => state.has('l4_open');
  const placed = () => state.has('l4_walker');

  // =====================================================================
  //  册子
  // =====================================================================
  const book = new THREE.Group();
  book.visible = false;
  scene.add(book);
  /** 左半册：绕书脊翻过去就合上了 */
  const leftHalf = new THREE.Group();
  book.add(leftHalf);
  const pageMat = new THREE.MeshStandardMaterial({ color: 0xd9ccaa, roughness: 0.95 });
  const coverMat = new THREE.MeshStandardMaterial({ map: canvasTex(P.artCover(2.7, 2.1)), roughness: 0.85 });
  const mkHalf = (sx: 1 | -1) => {
    const g = new THREE.Group();
    const block = box(PW, 0.11, PD, pageMat);
    block.position.set((sx * PW) / 2, -0.055, 0);
    const board = box(PW + 0.06, 0.03, PD + 0.08, coverMat);
    board.position.set(sx * (PW / 2 + 0.01), -0.125, 0);
    g.add(block, board);
    return g;
  };
  book.add(mkHalf(1));
  leftHalf.add(mkHalf(-1));
  {
    // 题签：贴在封面外侧——合上的时候它朝上
    const geo = new THREE.PlaneGeometry(0.42, 1.0);
    geo.rotateX(HALF);
    geo.rotateY(Math.PI);
    const slip = new THREE.Mesh(geo, paperMat(canvasTex(P.artTitle(0.42, 1.0)), false));
    // 合着的时候它正在那束晨光里：压暗些，免得曝成一块白
    (slip.material as THREE.MeshStandardMaterial).color.setScalar(0.16);
    slip.position.set(-0.5, -0.1412, -0.3);
    leftHalf.add(slip);
  }
  const spine = box(0.05, 0.3, PD + 0.08, coverMat);
  spine.position.set(-0.03, 0, 0);
  book.add(spine);

  const setOpen = (k: number) => {
    leftHalf.rotation.z = -(1 - k) * Math.PI;
    spine.visible = k < 0.5;
  };
  const poseRest = () => {
    book.position.set(REST.x, REST.y, REST.z);
    book.rotation.y = REST.yaw;
    book.scale.setScalar(REST.s);
    setOpen(0);
  };
  const poseOpen = () => {
    book.position.set(BOOK_AT.x, TH, BOOK_AT.z);
    book.rotation.y = 0;
    book.scale.setScalar(1);
    setOpen(1);
  };
  /** 册页上的点 → 世界坐标（册子摊开之后） */
  const W = (x: number, y: number, z: number) => new THREE.Vector3(BOOK_AT.x + x, TH + y, BOOK_AT.z + z);

  // ---------- 三开页 ----------
  const mkSpread = (art: P.SpreadArt): Spread => {
    const tex = canvasTex(art.ground);
    const gL = lying(tex, PW, PD, false, 0, 0.5);
    gL.position.set(-PW / 2, 0.001, 0);
    const gR = lying(tex, PW, PD, false, 0.5, 1);
    gR.position.set(PW / 2, 0.001, 0);
    const L = new THREE.Group();
    const R = new THREE.Group();
    const M = new THREE.Group();
    leftHalf.add(gL, L);
    book.add(gR, R, M);
    const folds: THREE.Object3D[] = [];
    [...art.layers]
      .sort((a, b) => a.z - b.z)
      .forEach((l, i) => {
        const t = canvasTex(l.c);
        const add = (grp: THREE.Group, x: number, w: number, u0: number, u1: number) => {
          const m = upright(t, w, l.h, u0, u1);
          m.position.set(x, 0.002 + i * 0.0012, l.z);
          grp.add(m);
          folds.push(m);
        };
        const x1 = l.x + l.w;
        // 跨过中缝的一层，从中缝裁成两片，各归各页
        if (l.x < -0.01 && x1 > 0.01) {
          add(L, l.x, -l.x, 0, -l.x / l.w);
          add(R, 0, x1, -l.x / l.w, 1);
        } else add(l.x < 0 ? L : R, l.x, l.w, 0, 1);
      });
    const sp: Spread = { tex, gL, gR, L, R, M, folds, k: 0 };
    return sp;
  };
  const spreads = [mkSpread(P.artFerry(ROAD1)), mkSpread(P.artMountain(ROAD2)), mkSpread(P.artTerrace(ROAD3))];
  const [sp1, sp2, sp3] = spreads;

  /** 立片弹起来多少（0 = 全压平） */
  const setPop = (sp: Spread, k: number) => {
    sp.k = k;
    const n = sp.folds.length;
    const lag = 0.07;
    sp.folds.forEach((o, j) => {
      const kj = clamp((k - j * lag) / Math.max(0.2, 1 - (n - 1) * lag), 0, 1);
      const e = kj >= 1 ? 1 : ease.outBack(kj) * 0.999;
      o.rotation.x = (1 - e) * 1.55;
      o.scale.y = 0.8 + 0.2 * Math.min(1, e);
      o.visible = k > 0.001;
    });
    sp.M.visible = k > 0.4;
  };
  const showSpread = (sp: Spread, on: boolean) => {
    sp.gL.visible = sp.gR.visible = sp.L.visible = sp.R.visible = on;
    sp.M.visible = on && sp.k > 0.4;
  };
  const popTo = (sp: Spread, to: number, dur: number) => {
    const from = sp.k;
    return tween(dur, (k) => setPop(sp, from + (to - from) * k), ease.linear);
  };

  // 翻过去的那一页：正面是这一开的右页，背面是下一开的左页
  const leaf = new THREE.Group();
  leaf.visible = false;
  book.add(leaf);
  const leafGeo = new THREE.PlaneGeometry(PW, PD);
  leafGeo.rotateX(-HALF);
  leafGeo.translate(PW / 2, 0.003, 0);
  const frontGeo = leafGeo.clone();
  const backGeo = leafGeo.clone();
  {
    const f = frontGeo.attributes.uv;
    const b = backGeo.attributes.uv;
    for (let i = 0; i < f.count; i++) {
      const u = f.getX(i);
      f.setX(i, 0.5 + 0.5 * u);
      b.setX(i, 0.5 - 0.5 * u);
    }
  }
  const leafFront = new THREE.Mesh(frontGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(PAPER_K, PAPER_K, PAPER_K), roughness: 0.92, side: THREE.FrontSide }));
  const leafBack = new THREE.Mesh(backGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(PAPER_K, PAPER_K, PAPER_K), roughness: 0.92, side: THREE.BackSide }));
  leafFront.castShadow = leafFront.receiveShadow = leafBack.receiveShadow = true;
  leaf.add(leafFront, leafBack);

  // ---------- 纸签（露在册页下沿外头，左右拖） ----------
  const mkTab = (text: string) => {
    const g = new THREE.Group();
    const face = lying(canvasTex(P.artTab(text, 0.62, 0.4)), 0.62, 0.4, true);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.22, 0.62), hitMat());
    hit.position.set(0, 0.03, 0.06);
    g.add(face, hit);
    g.position.set(0, -0.03, 1.17);
    return g;
  };

  // ---------- 行人 ----------
  const walkerG = new THREE.Group();
  walkerG.visible = false;
  book.add(walkerG);
  const walker = figure(canvasTex(P.artFigure(P.VERMILION)));
  walkerG.add(walker);
  const inkTex = canvasTex(P.artFigure('rgba(34,40,52,0.9)', true));
  /** 墨色的那个人：前两页总是先走一步，第三页在台上等着 */
  const mkInk = () => {
    const m = figure(inkTex);
    m.visible = false;
    return m;
  };
  const stand = (o: THREE.Object3D, k: number) => {
    o.rotation.x = (1 - k) * 1.5;
    o.visible = k > 0.02;
  };

  // ---------- 镜中的批注 ----------
  const mkNote = (sp: Spread, cols: string[], x: number, z: number) => {
    const w = 0.2 + cols.length * 0.16;
    const h = 0.9;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.rotateX(-HALF);
    // 白纸上加色的冷光显不出来：批注用一层深青的墨，镜里才洇出来
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: canvasTex(P.artNote(cols, w, h)), color: 0x0d4a63, transparent: true, opacity: 0, depthWrite: false }));
    m.position.set(x, 0.02, z);
    sp.M.add(m);
    ctx.lens.add(m, 0.85);
  };

  // =====================================================================
  //  一、渡
  // =====================================================================
  const boat = lying(canvasTex(P.artBoat(0.54, 0.27)), 0.54, 0.27, true);
  boat.position.set(BOAT_L, 0.006, 0.3);
  const tab1 = mkTab('舟');
  const ink1 = mkInk();
  ink1.position.set(1.55, 0.004, 0.3);
  sp1.M.add(boat, tab1, ink1);
  mkNote(sp1, ['舟子不在，', '自牵缆而渡。'], -1.22, 0.68);

  // =====================================================================
  //  二、山
  // =====================================================================
  const bridgeTex = canvasTex(P.artBridge(1.1, 0.3));
  const bridge = lying(bridgeTex, 1.1, 0.3);
  bridge.castShadow = false;
  bridge.position.set(0, 0.006, 0.35);
  const cloud = upright(canvasTex(P.artCloud(1.3, 0.62)), 1.3, 0.62);
  cloud.position.set(0.55, 0.004, -0.38);
  const tab2 = mkTab('梁');
  const ink2 = mkInk();
  ink2.position.set(1.18, 0.004, -0.5);
  sp2.M.add(bridge, cloud, tab2, ink2);
  mkNote(sp2, ['梁与云，', '系在一条纸上。'], -1.3, 0.7);

  // =====================================================================
  //  三、台
  // =====================================================================
  const skyMat = paperMat(canvasTex(P.artSky(P.SKY_W, P.SKY_H)), false);
  {
    const l = upright(skyMat.map!, PW, P.SKY_H, 0, 0.5);
    const r = upright(skyMat.map!, PW, P.SKY_H, 0.5, 1);
    l.material = r.material = skyMat;
    l.castShadow = r.castShadow = false;
    l.position.set(-PW, 0.002, SKY_Z);
    r.position.set(0, 0.002, SKY_Z);
    sp3.L.add(l);
    sp3.R.add(r);
    // 天幕最靠后：最先立起来
    sp3.folds.unshift(l, r);
  }
  const tower = upright(canvasTex(P.artTower()), P.TOWER.w, P.TOWER.h);
  tower.position.set(TOWER_X, 0.0035, TOWER_Z);
  sp3.R.add(tower);
  sp3.folds.push(tower);
  // 台门：左边是轴，朝外开
  const doorHinge = new THREE.Group();
  doorHinge.position.set(P.TOWER.door[0], P.TOWER.door[1], 0.008);
  const door = upright(canvasTex(P.artDoor(P.TOWER.door[2], P.TOWER.door[3])), P.TOWER.door[2], P.TOWER.door[3]);
  doorHinge.add(door);
  tower.add(doorHinge);
  const ink3 = mkInk();
  ink3.position.set(1.3, P.TOWER.top, -0.016);
  ink3.visible = true;
  tower.add(ink3);

  // 天轮
  const dialG = new THREE.Group();
  dialG.position.set(DIAL.x, 0.008, DIAL.z);
  const dialGeo = new THREE.CircleGeometry(DIAL.r, 64);
  dialGeo.rotateX(-HALF);
  const dialDisc = new THREE.Mesh(dialGeo, paperMat(canvasTex(P.artDial(DIAL.r)), false));
  dialDisc.receiveShadow = true;
  const dialHit = new THREE.Mesh(new THREE.CylinderGeometry(DIAL.r + 0.07, DIAL.r + 0.07, 0.08, 24), hitMat());
  dialG.add(dialDisc, dialHit);
  const dialFrame = lying(canvasTex(P.artDialFrame(0.74, 0.46)), 0.74, 0.46, true);
  dialFrame.castShadow = false;
  dialFrame.position.set(DIAL.x, 0.016, DIAL.z - DIAL.r + 0.18);
  const glyphMat = new THREE.MeshBasicMaterial({ map: twistGlyph(), color: 0xb33a2b, transparent: true, opacity: 0, depthWrite: false });
  const glyph = new THREE.Mesh(new THREE.PlaneGeometry(DIAL.r * 2.9, DIAL.r * 2.9), glyphMat);
  glyph.rotation.x = -HALF;
  glyph.position.set(DIAL.x, 0.024, DIAL.z);
  glyph.renderOrder = 3;
  // 旋桥：轴在台这一岸
  const plankPivot = new THREE.Group();
  plankPivot.position.set(0.86, 0.006, ROAD3[1][1]);
  const plank = lying(canvasTex(P.artPlank(0.8, 0.26)), 0.8, 0.26);
  plank.position.x = -0.4;
  const rivet = new THREE.Mesh(new THREE.CircleGeometry(0.035, 16), new THREE.MeshStandardMaterial({ color: 0xd9b45e, roughness: 0.5, metalness: 0.6 }));
  rivet.rotation.x = -HALF;
  rivet.position.set(-0.05, 0.004, 0);
  plankPivot.add(plank, rivet);
  // 日、月：贴在天幕前头的两枚纸片
  const mkDisc = (r: number, color: number, emissive: number) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.55, roughness: 0.9, side: THREE.DoubleSide }));
    m.position.z = SKY_Z + 0.02;
    return m;
  };
  const sun = mkDisc(0.17, 0xd5492f, 0x9a2a16);
  const moon = mkDisc(0.15, 0xf3ecd2, 0xb8b29a);
  // 星：夜里才显
  const starMat = new THREE.MeshBasicMaterial({ map: canvasTex(P.artStars(P.SKY_W, P.SKY_H)), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(2.4, 2.3, 2.0) });
  const stars = new THREE.Mesh(new THREE.PlaneGeometry(P.SKY_W, P.SKY_H), starMat);
  stars.position.set(0, P.SKY_H / 2, SKY_Z + 0.008);
  // 客星：只在镜中
  const glowTex = canvasTex(P.artGlow());
  const guestAt = new THREE.Vector3(P.GUEST[0] - PW, P.GUEST[1], SKY_Z + 0.014);
  const guestG = new THREE.Group();
  guestG.visible = false;
  const guest = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), ctx.lens.glowMat(glowTex, 0xcff6ff, 2.8));
  guest.position.copy(guestAt);
  guestG.add(guest);
  ctx.lens.add(guest, 1);
  const guestHit = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), hitMat());
  guestHit.position.copy(guestAt).setZ(SKY_Z + 0.03);
  // 终章之后：那颗星留在了纸上
  const guestStay = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(3.2, 2.9, 2.2) }));
  guestStay.position.copy(guestAt);
  sp3.M.add(dialG, dialFrame, glyph, plankPivot, sun, moon, stars, guestG, guestHit, guestStay);
  mkNote(sp3, ['角宿之南，', '举镜自见。'], 1.62, 0.6);

  // 翻页的纸签：行人走出这一页才探出来
  const turnTab = new THREE.Group();
  {
    const face = lying(canvasTex(P.artTurn(0.62, 0.4)), 0.62, 0.4, true);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.6), hitMat());
    hit.position.y = 0.03;
    turnTab.add(face, hit);
  }
  turnTab.position.set(PW - 0.2, -0.03, 0.45);
  turnTab.visible = false;
  book.add(turnTab);

  // 书签：朱笺一条，顶上（夹在书里的那一头）剪着行人
  const mark = new THREE.Group();
  {
    const strip = lying(canvasTex(P.artBookmark(0.2, 0.62)), 0.2, 0.62);
    const fig = lying(canvasTex(P.artFigure(P.VERMILION)), 0.3, 0.44, true);
    fig.position.z = -0.53;
    const tassel = box(0.03, 0.01, 0.3, new THREE.MeshStandardMaterial({ color: 0xd6ad55, roughness: 0.6 }));
    tassel.position.z = 0.46;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 1.3), hitMat());
    hit.position.z = -0.15;
    mark.add(strip, fig, tassel, hit);
  }
  const MARK_IN = new THREE.Vector3(1.9, 0.004, 1.05);
  const MARK_OUT = new THREE.Vector3(-1.3, 0.014, 0.62);
  book.add(mark);

  // 整张册页：点哪儿都算「看看行人」
  const pageHit = new THREE.Mesh(new THREE.PlaneGeometry(PW * 2, PD), hitMat());
  pageHit.rotation.x = -HALF;
  pageHit.position.y = 0.0015;
  book.add(pageHit);
  // 路口的缝
  const slitHit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.5), hitMat());
  slitHit.position.set(ROAD1[0][0], 0.15, ROAD1[0][1] + 0.04);
  book.add(slitHit);

  // 一盏补光：纸面要亮得起来
  const fill = new THREE.PointLight(0xfff0dc, 0, 14, 1.6);
  fill.position.copy(W(0.4, 4.2, 3.6));
  scene.add(fill);
  // 主光从左后上方来：立片的影子落在纸面上，朝着读者
  const key = new THREE.SpotLight(0xffe9cf, 0, 18, 0.5, 0.5, 1.2);
  key.position.copy(W(-2.4, 7, -2.7));
  key.target.position.copy(W(0.1, 0, 0.1));
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.01;
  key.shadow.radius = 4;
  key.shadow.camera.near = 3;
  key.shadow.camera.far = 14;
  scene.add(key, key.target);

  // =====================================================================
  //  机位
  // =====================================================================
  const deskView = rig.add({ id: 'desk4', parent: null, target: new THREE.Vector3(-2.6, 0.5, 2.6), yaw: -0.22, pitch: 0.52, dist: 13.5, yawRange: Infinity, pitchMin: 0.16, pitchMax: 1.2, distMin: 7.5, distMax: 18 });
  const bookView = rig.add({ id: 'book4', parent: 'desk4', target: W(0.25, 0.42, 0.12), yaw: 0, pitch: 0.74, dist: 8.4, yawRange: 0.55, pitchMin: 0.3, pitchMax: 1.3, distMin: 4, distMax: 9.6, label: '卧游册' });
  const skyView = rig.add({ id: 'sky4', parent: 'book4', target: W(0.1, 1.25, -0.6), yaw: 0, pitch: 0.34, dist: 6.2, yawRange: 0.45, pitchMin: 0.14, pitchMax: 0.8, distMin: 3.4, distMax: 7.2, label: '台上的天' });
  // 字幕机位：册页让到画面上三分之一
  rig.add({ id: 'fin4', parent: null, target: W(0.4, -2.2, -0.2), yaw: 0.14, pitch: 0.3, dist: 12.5, yawRange: 1.0 });
  rig.add({ id: 'fin4Stay', parent: null, target: W(0.3, 0.7, -0.2), yaw: 0.1, pitch: 0.42, dist: 9.4, yawRange: 1.1, pitchMin: 0.14, pitchMax: 1.25, distMin: 4.2, distMax: 14 });
  let portrait: boolean | null = null;
  const fitViews = () => {
    const p = window.innerWidth / window.innerHeight < 0.85;
    if (p === portrait) return;
    portrait = p;
    // 竖屏：整开页按宽度放满，机位的落点往后挪，让册页落在画面中段而不是顶上
    bookView.target.copy(p ? W(0.25, 0.42, -1.9) : W(0.25, 0.42, 0.12));
    skyView.target.copy(p ? W(0.1, 0.5, -0.6) : W(0.1, 1.25, -0.6));
    skyView.dist = p ? 10.5 : 6.2;
    skyView.distMax = p ? 12 : 7.2;
    bookView.dist = p ? 12.6 : 8.4;
    bookView.pitch = p ? 0.92 : 0.74;
    bookView.distMax = p ? 14 : 9.6;
    bookView.distMin = p ? 5 : 4;
    deskView.dist = p ? 18 : 13.5;
    deskView.distMax = p ? 22 : 18;
  };
  fitViews();
  {
    const z = new THREE.Mesh(new THREE.BoxGeometry(PW * 2 + 0.6, 1.6, PD + 0.8), new THREE.MeshBasicMaterial());
    z.position.copy(W(0, 0.7, 0.15));
    scene.add(z);
    input.addZone(z, 'book4', 'desk4', () => started() && opened());
    const s = new THREE.Mesh(new THREE.PlaneGeometry(P.SKY_W, P.SKY_H), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    s.position.copy(W(0, P.SKY_H / 2, SKY_Z + 0.05));
    scene.add(s);
    input.addZone(s, 'sky4', 'book4', () => active() && page === 3 && !flipping);
  }

  // 晨光跟着册子走：从那摞书上挪到摊开的册页上，顺手收暗、收暖
  const SUN_FROM = new THREE.Vector3(-5.6, 0.3, 2.5);
  const SUN_TO = W(0.1, 0.2, 0);
  const _sun = new THREE.Vector3();
  const sunTo = (k: number) => {
    ctx.l3?.aimSun(_sun.lerpVectors(SUN_FROM, SUN_TO, k), lerp(0.125, LIGHT.angle, k), lerp(1, LIGHT.power, k));
    ctx.l3?.tone(lerp(1, LIGHT.warm, k));
  };

  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };

  // =====================================================================
  //  状态
  // =====================================================================
  let page = 1;
  let node = 1;
  /** 船：0 = 这一岸，1 = 对岸 */
  let boatS = 1;
  /** 「梁」字纸签：0 = 推进去（梁伸出、云合上），1 = 拉出来 */
  let stripS = 1;
  /** 天轮转过的角度（逆时针为正）；转进朱框的是第 round(rot / 90°) 格 */
  let rot = 0;
  /** 落定的那一格：0 日 1 霞 2 月 3 星 */
  let sky = 0;
  let walking = false;
  let flipping = false;
  let grabbing = false;
  let settling = false;
  /** 机关落定之后过了多久：行人等一拍再迈步 */
  let idle = 0;
  let endK = 0;
  /** 补光亮了多少：册子摊开才亮 */
  let lit = 0;
  const told: Record<string, boolean> = {};
  const mod4 = (i: number) => ((i % 4) + 4) % 4;
  const savePos = () => state.set('l4_pos', page * 10 + node);
  const exited = () => page < 3 && node >= 5;
  const boatX = () => BOAT_L + boatS * BOAT_RUN;

  const applyMech = () => {
    boat.position.x = boatX();
    tab1.position.x = 0.75 + boatS * BOAT_RUN;
    // 石梁从对岸的纸缝（x = 0.5）里伸出来：缝右边的部分看不见
    const x0 = -0.55 + stripS * STRIP_RUN;
    const vis = clamp(0.5 - x0, 0.001, 1.1);
    bridge.scale.x = vis / 1.1;
    bridge.position.x = x0 + vis / 2;
    bridgeTex.repeat.x = vis / 1.1;
    cloud.position.x = 0.55 + stripS * 1.0;
    tab2.position.x = 0.8 + stripS * STRIP_RUN;
  };

  const SKY_COL: [number, number, number][] = [
    [1, 1, 1],
    [1.0, 0.66, 0.5],
    [0.2, 0.27, 0.52],
    [0.045, 0.06, 0.16],
  ];
  const SUN: [number, number][] = [
    [-0.6, 1.85],
    [-1.92, 0.7],
    [-2.3, -0.45],
    [2.3, -0.45],
  ];
  const MOON: [number, number][] = [
    [2.3, -0.45],
    [2.4, -0.45],
    [1.5, 1.92],
    [-2.3, -0.45],
  ];
  /** p 离第 i 格有多近：正对着是 1，隔一格是 0 */
  const near = (p: number, i: number) => {
    let d = Math.abs(p - i);
    d = Math.min(d, 4 - d);
    return clamp(1 - d, 0, 1);
  };
  const sharp = (k: number) => THREE.MathUtils.smoothstep(k, 0.3, 0.9);
  let doorK = 0;
  let bridgeK = 0;
  let starK = 0;
  const applySky = () => {
    const p = (((rot / HALF) % 4) + 4) % 4;
    const i0 = Math.floor(p) % 4;
    const i1 = (i0 + 1) % 4;
    const f = p - Math.floor(p);
    const a = SKY_COL[i0];
    const b = SKY_COL[i1];
    skyMat.color.setRGB(lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)).multiplyScalar(PAPER_K);
    sun.position.x = lerp(SUN[i0][0], SUN[i1][0], f);
    sun.position.y = lerp(SUN[i0][1], SUN[i1][1], f) + (i0 === 3 ? Math.sin(f * Math.PI) * 0.5 : 0);
    moon.position.x = lerp(MOON[i0][0], MOON[i1][0], f);
    moon.position.y = lerp(MOON[i0][1], MOON[i1][1], f) + (i0 === 2 ? Math.sin(f * Math.PI) * 0.4 : 0);
    doorK = sharp(near(p, 1));
    bridgeK = sharp(near(p, 2));
    starK = Math.max(sharp(near(p, 3)), 0.1 * near(p, 2));
    dialG.rotation.y = rot;
    doorHinge.rotation.y = -doorK * 1.9;
    plankPivot.rotation.y = (1 - bridgeK) * 1.52;
    starMat.opacity = starK * (sp3.k > 0.9 ? 1 : 0);
    stars.visible = starMat.opacity > 0.01;
    guestG.visible = starK > 0.7 && page === 3 && sp3.k > 0.9 && !state.has('l4_finale');
  };

  // =====================================================================
  //  行人
  // =====================================================================
  let phase = 0;
  let stepT = 0;
  const at = new THREE.Vector3();
  const walkTo = async (pts: [number, number][], speed = 0.95) => {
    for (const [x, z] of pts) {
      at.copy(walkerG.position);
      const d = Math.hypot(x - at.x, z - at.z);
      if (d < 1e-3) continue;
      await tween(d / speed, (k) => walkerG.position.set(lerp(at.x, x, k), walkerG.position.y, lerp(at.z, z, k)), ease.linear);
    }
  };
  const showWalker = (x: number, z: number, y = 0.004) => {
    walkerG.position.set(x, y, z);
    walkerG.scale.setScalar(1);
    walkerG.visible = true;
    stand(walker, 1);
  };
  const say = (key: string, text: string, dur = 6) => {
    if (told[key]) return;
    told[key] = true;
    hud.say(text, dur);
  };
  /** 墨色的人影没进纸里 */
  const vanish = (o: THREE.Mesh) => {
    if (!o.visible) return;
    void tween(0.7, (k) => stand(o, 1 - k), ease.in);
  };

  /** 眼下能走的下一段；走不了就是 null */
  const next = (): (() => Promise<void>) | null => {
    if (page === 1) {
      if (node === 1) return async () => {
        await walkTo([[-0.8, 0.3]]);
        node = 2;
        if (boatS > 0.5) say('ferry', '行人顺着墨点走到渡口，停住了：船横在对岸。册页的下沿，露着一枚写着「舟」的纸签。', 8);
      };
      if (node === 2 && boatS < 0.02) return async () => {
        vanish(ink1);
        await walkTo([[boatX(), 0.3]], 0.8);
        sfx.click(0.5);
        node = 3;
        say('aboard', '行人上了船。对岸那个墨色的人影一晃，没进了纸里。', 6);
      };
      if (node === 3 && boatS > 0.98) return async () => {
        state.set('l4_cross1');
        await walkTo([[0.8, 0.3], [2.42, 0.3]]);
        await leave('行人走到了页边。点一下册页，翻过去。');
      };
      return null;
    }
    if (page === 2) {
      if (node === 1) return async () => {
        await walkTo([[-0.64, 0.35]]);
        node = 2;
        if (stripS > 0.5) say('gorge', '一道深涧。对岸山脚有座亭，亭前站着那个墨色的人影——册页下沿的纸签上，这回写的是「梁」。', 8);
      };
      if (node === 2 && stripS < 0.02) return async () => {
        vanish(ink2);
        await walkTo([[0.6, 0.35], [0.9, 0.22], [1.18, -0.1]]);
        state.set('l4_cross2');
        node = 4;
        // 一句话说完：别让「梁出来了」和「云合上了」两句字幕互相盖掉
        hud.say('行人过了涧，却在云跟前停住了。石梁伸出来的时候，那片云也跟着合上了——它们粘在同一条纸上。', 9);
      };
      if (node === 4 && stripS > 0.98) return async () => {
        await walkTo([[1.18, -0.52]], 0.8);
        await leave('行人进了山亭。点一下册页，翻过去。');
      };
      return null;
    }
    if (node === 1) return async () => {
      await walkTo([[-0.02, ROAD3[1][1]]]);
      node = 2;
      say('moat', '壕沟拦路，旋桥横在对岸；远处的台门也关着。这一页没有纸签——左页上多了一只天轮：日、霞、月、星。', 9);
    };
    if (node === 2 && sky === 2) return async () => {
      await walkTo([[0.86, ROAD3[1][1]], DOOR_AT]);
      state.set('l4_moat');
      node = 4;
      hud.say('行人趁着月色过了桥，走到台下。门关着，门楣上四个字：「日入而启」。', 8);
    };
    if (node === 4 && sky === 1) return async () => {
      state.set('l4_top');
      // 进门，从台里头上去
      const p0 = walkerG.position.clone();
      await tween(0.8, (k) => {
        walkerG.position.x = lerp(p0.x, TOWER_X + P.TOWER.door[0] + P.TOWER.door[2] / 2, k);
        walkerG.position.z = lerp(p0.z, TOWER_Z + 0.03, k);
        walkerG.scale.setScalar(1 - 0.25 * k);
      });
      walkerG.visible = false;
      sfx.tick(0.5);
      await wait(0.9);
      showWalker(TOP_AT.x, TOP_AT.z, TOP_AT.y - 0.42);
      await tween(0.8, (k) => (walkerG.position.y = TOP_AT.y - 0.42 * (1 - k)), ease.out);
      node = 5;
      sfx.bell(880, 0.08, 0, 2);
      hud.say('行人上了台顶。那个墨色的人影这一回没有走，就站在小仪的另一边。天还亮着，看不见星。', 9);
    };
    return null;
  };
  /** 走出这一页 */
  const leave = async (text: string) => {
    await tween(0.45, (k) => stand(walker, 1 - k), ease.in);
    walkerG.visible = false;
    node = 5;
    hud.say(text, 7);
  };
  const advance = async (run: () => Promise<void>) => {
    walking = true;
    try {
      await run();
    } finally {
      walking = false;
      idle = 0;
      savePos();
    }
  };

  /** 点了册页：行人为什么不走 */
  const explain = () => {
    if (page === 1) {
      if (node === 2) hud.say(boatS < 0.5 ? '船正靠过来。' : '渡口没有船——船横在对岸。册页下沿那枚「舟」字纸签，拖一拖看。', 5);
      else if (node === 3) hud.say('行人坐在船上，等着有人把船拉过去。', 4);
    } else if (page === 2) {
      if (node === 2) hud.say('涧太深，行人不肯往下跳。册页下沿有一枚写着「梁」的纸签。', 5);
      else if (node === 4) hud.say('云把前头的路吞了，行人不往云里走。', 4);
    } else {
      if (node === 2) hud.say('旋桥横在对岸，够不着。桥头刻着四个字：「月出桥合」。', 5);
      else if (node === 4) hud.say('台门关着。门楣上写着：「日入而启」。', 5);
      else if (node === 5) hud.say(sky === 3 ? '行人在台上仰着头。北斗、角宿都在——角宿之南，像是空着一块。' : '行人在台顶等着。天亮着，看不见星。', 5);
    }
  };

  // ---------- 翻页 ----------
  const flip = async () => {
    if (flipping || !exited()) return;
    flipping = true;
    input.locked = true;
    hud.hush();
    const a = spreads[page - 1];
    const b = spreads[page];
    await popTo(a, 0, 0.5);
    a.L.visible = a.R.visible = a.M.visible = false;
    (leafFront.material as THREE.MeshStandardMaterial).map = a.tex;
    (leafBack.material as THREE.MeshStandardMaterial).map = b.tex;
    a.gR.visible = false;
    setPop(b, 0);
    b.gR.visible = true;
    leaf.rotation.z = 0;
    leaf.visible = true;
    sfx.paper();
    await tween(0.95, (k) => (leaf.rotation.z = k * Math.PI), ease.inOut);
    a.gL.visible = false;
    showSpread(b, true);
    leaf.visible = false;
    page++;
    node = 1;
    state.set(page === 2 ? 'l4_p2' : 'l4_p3');
    savePos();
    await wait(0.15);
    sfx.paper();
    if (page === 2) {
      ink2.visible = true;
      stand(ink2, 1);
    }
    await popTo(b, 1, 0.9);
    // 行人从页边走进来
    const [x, z] = page === 2 ? ROAD2[0] : ROAD3[0];
    showWalker(x + 0.1, z);
    stand(walker, 0);
    walkerG.visible = true;
    await tween(0.4, (k) => stand(walker, k), ease.outBack);
    flipping = false;
    input.locked = false;
    idle = 0.2;
  };

  // =====================================================================
  //  操作
  // =====================================================================
  const onBook = ['book4'];
  // 合着的册子：点它，翻开
  const open = async () => {
    if (!active() || opened() || input.locked) return;
    input.locked = true;
    hud.hush();
    state.set('l4_open');
    sfx.paper();
    const p0 = book.position.clone();
    const p1 = new THREE.Vector3(BOOK_AT.x, TH, BOOK_AT.z);
    void rig.go('book4', 3.2);
    await tween(
      1.7,
      (k) => {
        book.position.lerpVectors(p0, p1, k);
        book.position.y += Math.sin(k * Math.PI) * 1.1;
        book.rotation.y = REST.yaw * (1 - k);
        book.scale.setScalar(lerp(REST.s, 1, k));
        sunTo(k);
      },
      ease.inOut,
    );
    sfx.clunk(0.35);
    await wait(0.25);
    sfx.paper();
    showSpread(sp1, true);
    setPop(sp1, 0);
    const r0 = mark.rotation.y;
    await tween(
      1.4,
      (k) => {
        setOpen(k);
        mark.position.lerpVectors(MARK_IN, MARK_OUT, k);
        mark.position.y += Math.sin(k * Math.PI) * 0.5;
        mark.rotation.y = lerp(r0, 0.32, k);
        lit = k;
      },
      ease.inOut,
    );
    sfx.paper();
    sfx.bell(659.3, 0.06, 0.2, 2.2);
    await popTo(sp1, 1, 1.0);
    ink1.visible = true;
    stand(ink1, 1);
    input.locked = false;
    hud.say('册页摊开，纸上的山水一层一层立了起来。那枚书签滑在左页上。', 7);
  };
  input.add(book, { views: ['desk4'], enabled: () => active() && !opened(), onClick: () => void open() });

  // 书签 → 行人
  input.add(mark, {
    views: onBook,
    enabled: () => active() && opened() && !state.has('got_walker'),
    onClick: () => {
      mark.visible = false;
      state.set('got_walker');
      inv.add('walker');
      void wait(2.9).then(() => {
        if (!placed()) hud.say('朱笺顶上剪着一个行人，脚下留着一截纸榫。左页那串墨点的起头，印着两枚朱红的脚印。', 8);
      });
    },
  });
  input.add(slitHit, {
    views: onBook,
    enabled: () => active() && opened() && !placed() && inv.has('walker'),
    onClick: () => {
      inv.remove('walker');
      state.set('l4_walker');
      page = 1;
      node = 1;
      savePos();
      sfx.click(0.8);
      showWalker(ROAD1[0][0], ROAD1[0][1]);
      stand(walker, 0);
      walkerG.visible = true;
      walking = true;
      void tween(0.5, (k) => stand(walker, k), ease.outBack).then(() => {
        walking = false;
        idle = -0.6;
      });
      hud.say('纸榫插进了缝里，行人立了起来。他自己会顺着墨点往前走——你只管替他开路。', 8);
    },
  });

  input.add(pageHit, {
    views: onBook,
    enabled: () => active() && opened(),
    onDrag: (c) => rig.orbit(c.dx, c.dy),
    onClick: () => {
      if (walking || flipping) return;
      if (!placed()) {
        hud.say(inv.has('walker') ? '左页那串墨点的起头，印着两枚朱红的脚印，脚印后面有一道缝。' : '纸上的山水是立着的。左页上躺着那枚朱红的书签。', 5);
        return;
      }
      if (exited()) return void flip();
      explain();
    },
  });
  input.add(turnTab, { views: onBook, enabled: () => active() && exited() && !flipping, onClick: () => void flip() });

  // 纸签：按住左右拖；点一下就拉到另一头
  const _hit = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const localX = (ray: THREE.Ray) => (rayOnPlane(ray, book.position, _up, _hit) ? _hit.x - book.position.x : 0);
  const bindTab = (tab: THREE.Group, pg: number, run: number, flag: string, get: () => number, set: (v: number) => void, done: (v: number) => void) => {
    let s0 = 0;
    let gx = 0;
    let ok = false;
    let moved = false;
    const settle = async (to: number) => {
      settling = true;
      const from = get();
      const d = Math.abs(to - from);
      if (d > 0.01) {
        sfx.slide(0.12 + d * 0.3, 0.5);
        await tween(0.1 + d * 0.4, (k) => set(from + (to - from) * k), ease.out);
      }
      set(to);
      sfx.click(0.45);
      state.set(flag, to + 1);
      settling = false;
      idle = 0;
      done(to);
    };
    input.add(tab, {
      views: onBook,
      enabled: () => active() && page === pg && !flipping,
      cursor: 'ew-resize',
      onDragStart: (c) => {
        ok = !walking && !settling;
        moved = false;
        if (!ok) return;
        s0 = get();
        gx = localX(c.ray);
        grabbing = true;
      },
      onDrag: (c) => {
        if (!ok) return;
        if (!moved) sfx.slide(0.3, 0.35);
        moved = true;
        set(clamp(s0 + (localX(c.ray) - gx) / run, 0, 1));
      },
      onDragEnd: () => {
        if (!ok) return;
        grabbing = false;
        if (moved) void settle(get() < 0.5 ? 0 : 1);
      },
      onClick: () => {
        if (!ok) {
          if (walking) hud.say('等行人站稳了再动纸签。', 3);
          return;
        }
        void settle(s0 < 0.5 ? 1 : 0);
      },
    });
  };
  bindTab(
    tab1,
    1,
    BOAT_RUN,
    'l4_boat',
    () => boatS,
    (v) => (boatS = v),
    () => {},
  );
  bindTab(
    tab2,
    2,
    STRIP_RUN,
    'l4_strip',
    () => stripS,
    (v) => (stripS = v),
    () => {},
  );

  // 天轮：按住画圈；点哪一格，哪一格转进朱框
  const tw = twistTracker();
  let dialOk = false;
  let dialMoved = false;
  let lastTick = 0;
  const onSky = (i: number) => {
    if (i === 1) {
      sfx.latch();
      say('dusk', '日头沉到了山后。台门「吱呀」一声开了——门楣上写的正是「日入而启」。', 7);
    } else if (i === 2) {
      sfx.slide(0.7, 0.6);
      say('moonrise', '月亮升起来，壕上的旋桥缓缓合上了。', 6);
    } else if (i === 3) {
      sfx.bell(1318.5, 0.07, 0, 2.6);
      sfx.bell(987.8, 0.05, 0.25, 2.6);
      if (node === 5) {
        hud.say('天黑透了，纸上浮出一天的星：北斗、角宿，都在。角宿之南，像是空着一块。', 9);
        if (rig.current === bookView && !told.skyView) {
          told.skyView = true;
          void rig.go('sky4', 1.8);
        }
      } else say('night', '天黑透了，纸上浮出一天的星。可行人还在台下。', 6);
    }
  };
  const snapDial = async (to: number, dur: number) => {
    settling = true;
    const from = rot;
    if (Math.abs(to - from) > 1e-3) await tween(dur, (k) => (rot = from + (to - from) * k), ease.out);
    rot = to;
    const i = mod4(Math.round(rot / HALF));
    const changed = i !== sky;
    sky = i;
    state.set('l4_sky', i + 1);
    settling = false;
    idle = 0;
    if (changed) {
      sfx.click(0.6);
      onSky(i);
    }
  };
  input.add(dialG, {
    views: onBook,
    enabled: () => active() && page === 3 && !flipping,
    onDragStart: () => {
      tw.reset();
      dialMoved = false;
      dialOk = !walking && !settling;
      if (dialOk) grabbing = true;
    },
    onDrag: (c) => {
      if (!dialOk) return;
      const d = tw.feed(c.dx, c.dy);
      if (!d) return;
      rot -= d;
      dialMoved = true;
      told.dial = true;
      const t = Math.round(rot / (HALF / 2));
      if (t !== lastTick) {
        lastTick = t;
        sfx.tick(0.5);
      }
    },
    onDragEnd: () => {
      if (!dialOk) return;
      grabbing = false;
      if (dialMoved) void snapDial(Math.round(rot / HALF) * HALF, 0.22);
    },
    onClick: (c) => {
      if (!dialOk) {
        if (walking) hud.say('等行人站稳了再转天轮。', 3);
        return;
      }
      const p = book.worldToLocal(c.point.clone());
      const a = Math.atan2(p.x - DIAL.x, -(p.z - DIAL.z));
      const i = mod4(Math.round((a + rot) / HALF));
      told.dial = true;
      if (i === sky) hud.say(`朱框里是「${SKY_NAMES[sky]}」——此刻纸上的天。`, 4);
      else void snapDial(rot + wrapPi(i * HALF - rot), 0.55);
    },
  });

  // 客星
  input.add(guestHit, {
    views: onBook,
    enabled: () => active() && page === 3 && sky === 3 && !flipping && !settling,
    onClick: () => {
      if (!ctx.lensOn) return hud.say('角宿之南——肉眼看，是空的。', 5);
      if (node !== 5) return hud.say('镜里，角宿之南多出了一粒星。可行人还没上到台顶——星，是要从台上看的。', 7);
      void finale();
    },
  });

  // =====================================================================
  //  终章
  // =====================================================================
  const finale = async (instant = false) => {
    if (instant) {
      endK = 1;
      guestStay.material.opacity = 1;
      hud.setChrome(false);
      rig.snap('fin4Stay');
      hud.setEnded();
      return;
    }
    state.set('l4_finale');
    input.locked = true;
    hud.hush();
    sfx.bell(1318.5, 0.14, 0, 4);
    sfx.bell(1975.5, 0.08, 0.35, 4);
    // 那粒光从镜里落到了纸上
    void tween(1.6, (k) => {
      guestStay.material.opacity = k;
      guestStay.scale.setScalar(1 + 1.6 * Math.sin(k * Math.PI));
    });
    await wait(1.5);
    if (ctx.lensOn) hud.onLens?.();
    await wait(1.0);
    // 墨色的人影侧了侧身
    void tween(1.4, (k) => (ink3.rotation.z = -0.12 * Math.sin(k * Math.PI)), ease.inOutSine);
    void tween(1.4, (k) => (walker.rotation.z = 0.1 * Math.sin(k * Math.PI)), ease.inOutSine);
    hud.setChrome(false);
    void rig.go('fin4', 8);
    await tween(6, (k) => (endK = k), ease.inOutSine);
    sfx.finale();
    await wait(1.6);
    // 每行不过二十九字：再长，窄屏上就折行、压到册页上去了
    await hud.ending(['镜里那一粒光，落到了纸上——和那一夜窥管里的，是同一颗。', '墨色的人影这一回没有走。他站在小仪旁边，像是等了很久。', '渡口、山梁、观星台——师父是照着这册子，一程一程走出去的。', '册末只题了四个字：「余图在卷」。案右那卷画轴，从没打开过。'], { title: '卧 游', stay: '留 在 这 一 页' });
    void rig.go('fin4Stay', 3.5);
    input.locked = false;
    hud.setEnded();
  };

  // =====================================================================
  //  每帧
  // =====================================================================
  const base = { fill: 8, key: 13 };
  stage.onUpdate((dt, t) => {
    if (!started()) return;
    fitViews();
    applyMech();
    applySky();

    // 行人的步子
    if (walking && walkerG.visible) {
      phase += dt * 12;
      stepT += dt;
      if (stepT > 0.26) {
        stepT = 0;
        sfx.tick(0.22);
      }
      walker.position.y = Math.abs(Math.sin(phase)) * 0.035;
      walker.rotation.z = Math.sin(phase) * 0.07;
    } else if (!state.has('l4_finale') || endK >= 1) {
      walker.position.y *= Math.exp(-dt * 10);
      walker.rotation.z *= Math.exp(-dt * 10);
    }
    // 在船上：跟着船走
    if (page === 1 && node === 3 && !walking) walkerG.position.x = boatX();

    // 行人自己走
    idle += dt;
    if (active() && placed() && opened() && !walking && !flipping && !grabbing && !settling && !input.locked && idle > 0.45) {
      const run = next();
      if (run) void advance(run);
    }

    // 翻页的纸签：行人出了页才探出来
    const want = active() && exited() && !flipping ? 1 : 0;
    const tx = PW - 0.22 + want * 0.42 + (want ? Math.sin(t * 2.6) * 0.015 : 0);
    turnTab.position.x += (tx - turnTab.position.x) * Math.min(1, dt * 6);
    turnTab.visible = turnTab.position.x > PW - 0.1 && opened();

    // 天轮上的转向弧：这一页刚到、还没转过的时候显
    const g = active() && page === 3 && sp3.k > 0.9 && !told.dial && node >= 2 ? 0.7 + 0.25 * Math.sin(t * 2.4) : grabbing && page === 3 ? 0.9 : 0;
    glyphMat.opacity += (g - glyphMat.opacity) * Math.min(1, dt * 6);
    glyph.visible = glyphMat.opacity > 0.01;

    // 镜里的客星
    if (active() && page === 3 && sky === 3 && ctx.lensOn && ctx.lens.amount > 0.85 && !settling) {
      say('guest', node === 5 ? '镜中，角宿两星的南边多出了一粒光——纸上没有画它。' : '镜中，角宿两星的南边多出了一粒光——纸上没有画它。可行人还在台下。', 7);
    }
    guest.scale.setScalar(1 + 0.12 * Math.sin(t * 3.3));

    // 终章：书斋暗下去一点，只剩这一页
    fill.intensity = base.fill * lit * (1 - 0.35 * endK);
    key.intensity = base.key * lit * (1 - 0.2 * endK);
    if (endK > 0) {
      guestStay.scale.setScalar(1 + 0.1 * Math.sin(t * 2.1));
      stage.grade.uniforms.uVignette.value = 0.65 + 0.5 * endK;
    }
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    state.items = state.items.filter((i) => L4_ITEMS.includes(i));
    state.save();
    inv.drop();
    inv.refresh();
  };
  /** 按存档把册子摆成该有的样子 */
  const begin = () => {
    book.visible = true;
    room.topBook.visible = false;
    const pos = state.get<number>('l4_pos', 11);
    page = clamp(Math.floor(pos / 10), 1, 3);
    node = pos % 10;
    boatS = state.get<number>('l4_boat', 2) - 1;
    stripS = state.get<number>('l4_strip', 2) - 1;
    sky = mod4(state.get<number>('l4_sky', 1) - 1);
    rot = sky * HALF;
    for (const sp of spreads) {
      showSpread(sp, false);
      setPop(sp, 0);
    }
    const cur = spreads[page - 1];
    showSpread(cur, true);
    mark.visible = !state.has('got_walker');
    lit = opened() ? 1 : 0;
    if (opened()) {
      poseOpen();
      setPop(cur, 1);
      showSpread(cur, true);
      mark.position.copy(MARK_OUT);
      mark.rotation.y = 0.32;
      sunTo(1);
    } else {
      poseRest();
      mark.position.copy(MARK_IN);
      mark.rotation.y = 0.05;
    }
    ink1.visible = page === 1 && node < 3 && opened();
    ink2.visible = page === 2 && node < 4 && opened();
    stand(ink1, ink1.visible ? 1 : 0);
    stand(ink2, ink2.visible ? 1 : 0);
    walkerG.visible = false;
    if (placed()) {
      if (page === 1) {
        if (node <= 1) showWalker(ROAD1[0][0], ROAD1[0][1]);
        else if (node === 2) showWalker(-0.8, 0.3);
        else if (node === 3) showWalker(boatX(), 0.3);
      } else if (page === 2) {
        if (node <= 1) showWalker(ROAD2[0][0] + 0.1, ROAD2[0][1]);
        else if (node === 2) showWalker(-0.64, 0.35);
        else if (node === 4) showWalker(1.18, -0.1);
      } else {
        if (node <= 1) showWalker(ROAD3[0][0] + 0.1, ROAD3[0][1]);
        else if (node === 2) showWalker(-0.02, ROAD3[1][1]);
        else if (node === 4) showWalker(DOOR_AT[0], DOOR_AT[1]);
        else showWalker(TOP_AT.x, TOP_AT.z, TOP_AT.y);
      }
    }
    applyMech();
    applySky();
  };

  ctx.l4 = { dialTurn: () => rot };
  ctx.startL4 = () => {
    if (started() || input.locked) return;
    input.locked = true;
    void (async () => {
      await fadeTo(0, 1.2);
      state.set('l4_start');
      hud.clearEnded();
      begin();
      carry();
      rig.snap('desk4');
      await wait(0.5);
      await fadeTo(1, 1.6);
      input.locked = false;
      hud.say('晨光停在案头那摞书上。最上面一册的封面题着「卧游册」，书口露着半枚朱红的书签。', 9);
    })();
  };

  poseRest();
  if (started()) {
    begin();
    carry();
  }
  if (state.has('l4_finale')) void finale(true);
}
