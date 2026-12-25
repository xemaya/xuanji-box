import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { type Mats, variant } from '../mats';
import { ITEMS7 } from './items7';
import { L7_ITEM, ORGANS, type Organ } from './logic';
import { type Arm, buildArm, buildFan, weld } from './limbs7';
import { type Bracer, buildBracer } from './bracer7';
import { BED, buildDisc, buildLegs, DISC_Y, type Legs } from './legs7';
import { buildJing, type JingBox } from './jing7';
import { buildOrgan, organShape } from './organs7';
import { clamp01, curveOn, easeSine, fuseTrim, GB, joined, lerp, pad, PI, ringOn, shadowed, Shell, ss, type SurfFn, type SurfPt, tube, V } from './shell7';
import { envScale, l7Image, useL7Tex } from './tex7';

/**
 * 第七关的机关铜人（造型见 docs/levels/L7/DESIGN.md「造型」和「2026-12-24 修好它」）。
 *
 * 这里管躯干、头、铜袍、腰带、背板和总装；腿脚、座面在 legs7，两臂和扇在 limbs7，左臂的护臂在 bracer7，
 * 护心镜在 jing7，五脏的形在 organs7。会开合的部位都给一个 set(k)（0 关 … 1 开），动法由 moves7 和各部位自己的文件定。
 *
 * 坐标：铜人自己的局部空间，转座底面 y = 0，面朝 +Z，它自己的左手在 +X。
 */

// =====================================================================
//  材质
// =====================================================================

export interface FigMats {
  bzIn: THREE.MeshStandardMaterial;
  seam: THREE.MeshStandardMaterial;
  /** 描边的几样金属（金线、暗金、袍缝）并在一起时用的：各自的颜色写进顶点色 */
  wire: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  goldDim: THREE.MeshStandardMaterial;
  band: THREE.MeshStandardMaterial;
  /** 铜面：和铜身同一张底，但纹样缩成细砂、凹凸压平（第三轮之后：脸上满是缠枝錾纹，像花纹皮肤；铜像的脸是磨光的） */
  facePair: THREE.Material[];
  bandPair: THREE.Material[];
  boxwood: THREE.MeshPhysicalMaterial;
  groove: THREE.MeshStandardMaterial;
  eye: THREE.MeshPhysicalMaterial;
  slot: THREE.MeshStandardMaterial;
  /** 黑漆：幞头、展脚、四个小展脚拨舌 */
  lacquer: THREE.MeshPhysicalMaterial;
  gauze: THREE.MeshPhysicalMaterial;
  /** 铜骨：关节、颈环、手、扇、槽板、头球（几何体没有顶点色，材质不开 vertexColors） */
  bone: THREE.MeshStandardMaterial;
  boneRelief: THREE.MeshStandardMaterial;
  /** 扇面：薄铜折成褶，平着着色（一褶一面，明暗相间），两面都画 */
  leaf: THREE.MeshStandardMaterial;
  /** 两臂的素铜、錾花铜（limbs7）：和甲片、胸甲同一份铜，顶点色大于一点二的凸处磨出金来 */
  limb: THREE.MeshStandardMaterial;
  limbChased: THREE.MeshStandardMaterial;
  scale: THREE.MeshStandardMaterial;
  /** 胸甲、背甲：鱼子地缠枝錾花（第三轮美术评审：胸甲要有母题的錾花，纹样尺度缩小） */
  chased: THREE.MeshStandardMaterial;
  /** 铜袍八片：每片一块纹样板（鹤、云、莲，边框如意角） */
  robe: THREE.MeshStandardMaterial;
  /** 胸扇上双龙拱镜的龙（黑底抠出来，贴花投在胸扇上） */
  dragon: THREE.MeshStandardMaterial;
  /** 脸面板的框（箍带那份铜，不读顶点色） */
  trim: THREE.MeshStandardMaterial;
  /** 把手的青玉：全身只有能动的地方用它 */
  jade: THREE.MeshPhysicalMaterial;
  /** 玉环下的红穗 */
  silk: THREE.MeshStandardMaterial;
  /** 錾花铜、暗铜，没有顶点色的几何用（鞋、盒、座面铜盘） */
  boneChased: THREE.MeshStandardMaterial;
  boneDark: THREE.MeshStandardMaterial;
  /** 手，和同一种铜的头、耳（后者的几何没有顶点色） */
  skin: THREE.MeshStandardMaterial;
  scalp: THREE.MeshStandardMaterial;
  /** 石青地、掐金丝的釉：袍上一圈、臂钏 */
  enamel: THREE.MeshStandardMaterial;
  /** 裙甲的里子：朱漆 */
  lining: THREE.MeshStandardMaterial;
  /** 藏东西的地方衬的暗红绒 */
  velvet: THREE.MeshStandardMaterial;
  /** 同一块绒，只画里面：碗、帽盖的里子 */
  velvetIn: THREE.MeshStandardMaterial;
}

/**
 * 旧铜：凹处的铜绿（G3 第一轮美术评审要旧铜和绿锈；第三轮说成块的红褐、铜绿像迷彩，只留凹处）。
 * - 铜绿：錾纹凹处（贴图暗的地方），按物体空间噪声断断续续，不是金属、糙；
 * 用物体空间坐标，铜人转身、抬臂时锈跟着件走，不会在表面上流动。
 */
/**
 * 老铜的主次（G4 第 1 条，照第六关钟的做法）：贴图暗的大半压成暗褐橄榄的老铜，凹处更暗；
 * 只有贴图最亮的那一截（錾纹、浮雕凸起的地方）磨出金。lo…hi 是贴图线性亮度的门槛，gold 是磨出来的金有多足。
 */
export interface Tone {
  lo: number;
  hi: number;
  gold: number;
  /** 老铜底再乘多少（壳的里面、缝更暗） */
  base?: number;
  /** 凸处（顶点色 1.1 … 1.6）磨出多少金：甲片的边、指节、颧骨、鼻梁 */
  wear?: number;
  /** 底是什么颜色、磨出来的是什么颜色（线性）。不给就是老铜和金 */
  old?: Hue;
  worn?: Hue;
  /** 底不是铜，是填在金线里的釉：平着着色，不反金属光 */
  glaze?: boolean;
}
type Hue = [number, number, number];
/** 脸和手：摸得多的地方，偏红偏亮的熟铜 */
const FLESH: Pick<Tone, 'old' | 'worn'> = { old: [0.34, 0.165, 0.085], worn: [0.86, 0.5, 0.3] };
/** 衣和甲：深褐的旧铜，边线另嵌金 */
const CLOTH: Pick<Tone, 'old' | 'worn'> = { old: [0.062, 0.034, 0.02], worn: [0.33, 0.185, 0.085] };

function patina(mat: THREE.MeshStandardMaterial, k = 1, tone?: Tone): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPatina = { value: k };
    sh.uniforms.uTone = { value: new THREE.Vector3(tone?.lo ?? 0, tone?.hi ?? 1, tone ? tone.gold : -1) };
    sh.uniforms.uToneBase = { value: tone?.base ?? 1 };
    sh.uniforms.uWear = { value: tone?.wear ?? 0 };
    sh.uniforms.uOld = { value: new THREE.Vector3(...(tone?.old ?? [0.115, 0.078, 0.033])) };
    sh.uniforms.uWorn = { value: new THREE.Vector3(...(tone?.worn ?? [0.58, 0.38, 0.14])) };
    sh.uniforms.uGlaze = { value: +!!tone?.glaze };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPat;
uniform float uPatina;
float patHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float patNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(patHash(i), patHash(i + vec3(1, 0, 0)), f.x), mix(patHash(i + vec3(0, 1, 0)), patHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(patHash(i + vec3(0, 0, 1)), patHash(i + vec3(1, 0, 1)), f.x), mix(patHash(i + vec3(0, 1, 1)), patHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float patK = 0.0;
uniform vec3 uTone;
uniform float uToneBase;
uniform float uWear;
uniform vec3 uOld;
uniform vec3 uWorn;
uniform float uGlaze;
float toneHi = 0.0;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
#ifdef USE_MAP
if (uTone.z >= 0.0) {
  float tl = dot(sampledDiffuseColor.rgb, vec3(0.333));
  toneHi = smoothstep(uTone.x, uTone.y, tl);
#ifdef USE_COLOR
  toneHi = max(toneHi, uWear * smoothstep(1.1, 1.6, vColor.r) * (0.55 + 0.45 * smoothstep(0.0, uTone.x, tl)));
#endif
  // 底：暗褐橄榄（贴图本身很橙，乘不出橄榄色，往一个定的老铜色上靠，留三成贴图自己的色相），凹处压到三成五
  float shade = 0.35 + 0.65 * smoothstep(0.0, uTone.x, tl);
  vec3 olive = mix(mix(diffuseColor.rgb * 0.5, uOld, 0.7) * shade, uOld * (0.7 + 0.3 * shade), uGlaze) * uToneBase;
  // 凸：磨出来的金，带一点贴图自己的明暗
  vec3 gold = uWorn * (0.8 + 0.4 * clamp(tl / max(uTone.y, 0.01), 0.0, 1.5));
  diffuseColor.rgb = mix(olive, gold, toneHi * uTone.z);
}
#endif
{
  // 凹处按贴图自己的明暗认（錾纹槽底最暗的一成）。原来按乘过底色的颜色认，暗铜底色整片都在门槛上，锈成了大块
#ifdef USE_MAP
  float lum = dot(sampledDiffuseColor.rgb, vec3(0.333));
#else
  float lum = 0.5;
#endif
  float n2 = patNoise(vPat * 3.4 + 11.0) * 0.6 + patNoise(vPat * 9.0 + 5.0) * 0.4;
  // 第三轮美术评审：红褐、铜绿成块像迷彩——只留凹处的铜绿，大面不再起斑
  float crev = smoothstep(0.035, 0.015, lum);
#ifdef USE_COLOR
  // 面上的深凹处：眼窝、鼻翼、嘴角（maskGeo 的凹度顶点色 < 0.65）。壳的里面是 0.7，不算——肩甲、小臂的里面正对机位，锈上去又成了迷彩
  crev = max(crev, smoothstep(0.66, 0.45, vColor.r) * 0.8);
#endif
  float grn = clamp(crev * smoothstep(0.35, 0.6, n2), 0.0, 1.0) * uPatina * (1.0 - uGlaze);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.085, 0.065), grn * 0.65);
  patK = grn * 0.65;
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nif (uTone.z >= 0.0) roughnessFactor *= mix(1.3, 0.7, toneHi);\nroughnessFactor = mix(roughnessFactor, 0.9, patK);',
      )
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= (1.0 - 0.7 * patK) * mix(1.0, max(toneHi, 0.06), uGlaze);');
  };
  mat.customProgramCacheKey = () => 'l7patina4';
}

/**
 * 旧黑漆：颜色和凹凸两张画布（G4 第 2 条）。
 * - 底：近黑带一点褐，横向的刷痕明暗；
 * - 断纹：细的网状裂（老漆的「牛毛断」），凹下去、比漆面亮一点点；
 * - 磨损：几处软边的褐色底漆，面积很小。
 */
function lacquerMaps(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const N = 512;
  const col = document.createElement('canvas');
  const bum = document.createElement('canvas');
  col.width = col.height = bum.width = bum.height = N;
  const gc = col.getContext('2d')!;
  const gb = bum.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  gc.fillStyle = '#0e0a08';
  gc.fillRect(0, 0, N, N);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, N, N);
  // 刷痕：横向细长的明暗条
  for (let k = 0; k < 260; k++) {
    const y = rnd() * N;
    const x = rnd() * N;
    const w = 40 + rnd() * 160;
    const h = 1 + rnd() * 2.5;
    const a = 0.04 + rnd() * 0.06;
    const light = rnd() > 0.5;
    gc.fillStyle = light ? `rgba(40,30,22,${a})` : `rgba(0,0,0,${a * 1.5})`;
    gb.fillStyle = light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    for (const dx of [0, -N, N]) {
      gc.fillRect(x + dx, y, w, h);
      gb.fillRect(x + dx, y, w, h);
    }
  }
  // 磨损：软边的褐色底漆（只在颜色上，凹凸平）
  for (let k = 0; k < 9; k++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const r = 8 + rnd() * 22;
    for (const dx of [0, -N, N])
      for (const dy of [0, -N, N]) {
        const gr = gc.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        gr.addColorStop(0, 'rgba(70,38,20,0.55)');
        gr.addColorStop(0.6, 'rgba(50,28,16,0.25)');
        gr.addColorStop(1, 'rgba(40,24,14,0)');
        gc.fillStyle = gr;
        gc.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
  }
  // 断纹：短折线连成的网
  gc.lineWidth = 0.8;
  gb.lineWidth = 1.2;
  gc.strokeStyle = 'rgba(52,40,30,0.5)';
  gb.strokeStyle = 'rgba(30,30,30,0.7)';
  for (let k = 0; k < 420; k++) {
    let x = rnd() * N;
    let y = rnd() * N;
    let a = rnd() * Math.PI * 2;
    gc.beginPath();
    gb.beginPath();
    gc.moveTo(x, y);
    gb.moveTo(x, y);
    const n = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      a += (rnd() - 0.5) * 1.6;
      x += Math.cos(a) * (4 + rnd() * 9);
      y += Math.sin(a) * (4 + rnd() * 9);
      gc.lineTo(x, y);
      gb.lineTo(x, y);
    }
    gc.stroke();
    gb.stroke();
  }
  const tc = new THREE.CanvasTexture(col);
  tc.colorSpace = THREE.SRGBColorSpace;
  const tb = new THREE.CanvasTexture(bum);
  tb.colorSpace = THREE.NoColorSpace;
  for (const t of [tc, tb]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.anisotropy = 8;
  }
  return [tc, tb];
}

const made = new WeakMap<Mats, FigMats>();
/** 铜人的材质只有一份：身上的、拿在手里的零件都用它 */
export function figMats(m: Mats): FigMats {
  if (!made.has(m)) made.set(m, makeMats(m));
  return made.get(m)!;
}
function makeMats(m: Mats): FigMats {
  const bmap = m.tex.bronze.clone();
  bmap.wrapS = bmap.wrapT = THREE.MirroredRepeatWrapping;
  bmap.needsUpdate = true;
  // 旧铜：偏棕、暗，高光处才见金色（G3 第一版 1.12/0.94/0.7 在斜阳下整个像新镀的金玩具）
  // G3 第二轮美术评审：「整身一个亮橙铜色、发哑、没有利落的高光，像刷了铜漆的人台」——底色再压暗一档、糙度降下来，高光才利；箍带、金线留亮，层次是「暗褐铜 + 亮金线」
  const bz = new THREE.MeshStandardMaterial({ map: bmap, bumpMap: bmap, bumpScale: 0.6, color: new THREE.Color(0.56, 0.42, 0.3), metalness: 0.9, roughness: 0.36, vertexColors: true });
  // 壳的里面、袍片之间的缝：比老铜底再暗一档（G4 第 1 条：缝要更暗，件和件才分得开）
  const bzIn = new THREE.MeshStandardMaterial({ map: bmap, color: new THREE.Color(0.2, 0.16, 0.11), metalness: 1, roughness: 0.7, vertexColors: true });
  const dark = new THREE.MeshStandardMaterial({ map: bmap, color: new THREE.Color(0.4, 0.31, 0.22), metalness: 0.9, roughness: 0.45 });
  const gold = m.gold;
  const goldDim = new THREE.MeshStandardMaterial({ color: 0xc9944a, metalness: 1, roughness: 0.32 });
  // 袍片的竖边：又长又直，磨亮了会连成一条烫眼的白线，压哑一档
  const seam = new THREE.MeshStandardMaterial({ color: 0x5f4220, metalness: 0.95, roughness: 0.62 });
  const wire = new THREE.MeshStandardMaterial({ metalness: 1, vertexColors: true });
  // 越暗的越哑：袍缝照旧是哑的，金线照旧发亮
  wire.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.66, 0.38, smoothstep(0.12, 0.5, vColor.r));');
  };
  const relief = bz.clone();
  relief.bumpScale = 2.2;
  const band = bz.clone();
  band.color = new THREE.Color(1.0, 0.8, 0.55);
  band.roughness = 0.3;
  band.bumpScale = 2.6;
  // 甲片、内壁、暗铜上锈；箍带是后来擦亮过的，锈少一半（亮的箍和锈的甲片一衬，才分得出层次）
  // 老铜的主次（G4 第 1 条）：l7_bronze 只当底纹，磨出金的只有最亮的几分；箍带边多一点
  const T_BASE: Tone = { lo: 0.3, hi: 0.42, gold: 0.55 };
  patina(bz, 1, T_BASE);
  patina(relief, 1, T_BASE);
  patina(bzIn, 1, { ...T_BASE, gold: 0, base: 0.5 });
  patina(dark, 1, { ...T_BASE, gold: 0.3, base: 0.8 });
  patina(band, 0.45, { lo: 0.24, hi: 0.36, gold: 0.9 });
  // AI 錾花铜（l7_bronze）到了就换上：甲片、箍带、手板上都是细密的云纹錾花
  useL7Tex(bz, 'l7_bronze', { repeat: [1.6, 1.6], bump: 0.5 });
  useL7Tex(relief, 'l7_bronze', { repeat: [1.1, 1.1], bump: 2.2 });
  useL7Tex(band, 'l7_bronze', { repeat: [3, 0.5], bump: 2.4 });
  useL7Tex(dark, 'l7_bronze', { repeat: [2, 2] });
  // 铜骨（关节箍、肘盖、手、颈环、扇、槽板、头球）：这些几何体没有顶点色，材质不能开 vertexColors——
  // 开了 three 读到的顶点色是 0，整件是黑的（G3 前三轮的颈环、手、头球都是这样黑着的）
  const bone = bz.clone();
  bone.vertexColors = false;
  const boneRelief = relief.clone();
  boneRelief.vertexColors = false;
  patina(bone, 1, T_BASE);
  patina(boneRelief, 1, T_BASE);
  useL7Tex(bone, 'l7_bronze', { repeat: [1.6, 1.6], bump: 0.5 });
  useL7Tex(boneRelief, 'l7_bronze', { repeat: [1.1, 1.1], bump: 2.2 });
  // 扇面：旧绢，平着着色，褶的一面迎光一面背光
  const leaf = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.22, 0.14), roughness: 0.9, metalness: 0, flatShading: true });
  void l7Image('l7_shan').then((im) => {
    if (!im) return;
    // 灯底下绢会发白：画先压暗、拉开反差，鹤和日头才从绢上跳出来。
    // 一幅画铺两遍、对着镜像：半圆太长，一幅铺满会把鹤扯扁
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const g = c.getContext('2d')!;
    g.filter = 'brightness(0.72) contrast(2.1) saturate(1.5)';
    g.drawImage(im, 0, 0, 1024, 512);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.MirroredRepeatWrapping;
    t.repeat.set(2, 1);
    t.anisotropy = 8;
    leaf.map = t;
    leaf.color.set(0x9c8a72);
    leaf.needsUpdate = true;
  });
  // 面板的框：箍带那一份铜，不读顶点色（框是管子，没有顶点色）
  const trim = band.clone();
  trim.vertexColors = false;
  patina(trim, 0.45, { lo: 0.2, hi: 0.34, gold: 0.9 });
  useL7Tex(trim, 'l7_bronze', { repeat: [3, 0.5], bump: 1.2 });
  const wtex = m.tex.wood.clone();
  wtex.wrapS = wtex.wrapT = THREE.MirroredRepeatWrapping;
  wtex.needsUpdate = true;
  const boxwood = new THREE.MeshPhysicalMaterial({ map: wtex, color: new THREE.Color(2.0, 1.5, 0.75), roughness: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.35 });
  useL7Tex(boxwood, 'l7_boxwood', { repeat: [2.2, 2.2], bump: 1.2 });
  // 黄杨木：AI 贴图偏橙，压淡、压暗一点（胸里有心灯照着，原来的颜色一照就白成一片）
  // 第二轮美术评审：脏器一片米色、像饼干——再压一档到包浆的暖黄
  boxwood.color.setRGB(0.46, 0.35, 0.23);
  // 斜阳是橙的，青玉照成土黄：底色往青里带，自己再透一点光
  const jade = m.jade.clone();
  jade.map = jade.emissiveMap = jade.normalMap = null;
  jade.color.setRGB(0.16, 0.4, 0.27);
  jade.emissive.setHex(0x3fae7c);
  jade.emissiveIntensity = 0.16;
  jade.roughness = 0.35;
  const silk = new THREE.MeshStandardMaterial({ color: 0x8e1a14, roughness: 0.85, metalness: 0 });
  const groove = new THREE.MeshStandardMaterial({ color: 0x1a110a, metalness: 0.5, roughness: 0.75 });
  // 玉眼：白玉，亮起来是暖金（光色一律暖，DESIGN 造型 7）。
  // G3 第二轮美术评审：借用的青玉材质不亮时发青、亮了发白，像机器人的灯眼——换成自己的温白玉，亮色只有暖金
  // 底色要暗：斜阳正照着脸，浅的玉色不亮也是一对白眼
  // G4 第 2 条：还是读成一对白眼（第四轮美术评审：「两块发白的米色平片，像空眼洞」）——改暗玉嵌：近黑的墨绿，
  // 只留一点利落的高光（清漆糙度低、面积小），亮起来照旧只有暖金
  // 亮起来的色也压深：原来 0xff9a3c × 0.7 过了色调映射是一团奶白（醒着的时候一直亮着，评审看到的白眼就是它）
  const eye = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.018, 0.024, 0.017), roughness: 0.5, specularIntensity: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.08, emissive: 0xc8601a, emissiveIntensity: 0 });
  const slot = new THREE.MeshStandardMaterial({ color: 0x120b07, metalness: 0.3, roughness: 0.85, emissive: 0xffa040, emissiveIntensity: 0 });
  // 幞头是黑漆的（宋式直脚幞头：漆纱、黑；G3 第二轮美术评审：铜色细杆顶一颗珠，像触角）；拨舌和展脚一个模样，也是黑漆
  // G4 第 2 条：原来高光又宽又软，读成塑料壳——漆面要有起伏和磨损：一张画布当颜色和凹凸（刷痕、细断纹、几处磨出褐色底漆），
  // 底层哑一点，清漆高光收窄
  // （清漆糙度 0.1 时反出一块块窗格的亮方块，像釉面瓷；0.2 左右是收窄了的一道）
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.72, specularIntensity: 0.25, clearcoat: 0.32, clearcoatRoughness: 0.2, envMapIntensity: 0.55 });
  {
    const [cmap, bmp] = lacquerMaps();
    for (const t of [cmap, bmp]) t.repeat.set(1.3, 1.3);
    lacquer.map = cmap;
    lacquer.bumpMap = bmp;
    lacquer.bumpScale = 2.2;
  }
  // 帽翅是糊在细骨上的漆纱，不上光：斜阳贴着它扫过去也不发白
  const gauze = lacquer.clone();
  gauze.setValues({ clearcoat: 0, roughness: 0.95, specularIntensity: 0.06, envMapIntensity: 0.3 });
  // 主纹样（第三轮美术评审第 1 条：主角器物要有叫得出名字的纹样和主次，`l7_bronze` 只能当底纹）：
  // 胸前双龙拱着护心镜（镜是珠）；胸甲、背甲是鱼子地缠枝；袍八片各一块鹤纹板。两张底图套过和 l7_bronze 一样的暖铜色阶
  const chased = bz.clone();
  chased.color = new THREE.Color(0.84, 0.63, 0.45);
  chased.bumpScale = 1.6;
  patina(chased, 1, { lo: 0.2, hi: 0.42, gold: 0.8, ...CLOTH });
  useL7Tex(chased, 'l7_chanzhi', { repeat: [2.2, 2.2], bump: 1.6 });
  const robe = bz.clone();
  robe.color = new THREE.Color(0.72, 0.55, 0.39);
  // 袍片又大又直，糙度低了正面是一条从腰拖到脚的白杠
  robe.roughness = 0.54;
  patina(robe, 1, { lo: 0.32, hi: 0.6, gold: 0.8, ...CLOTH });
  useL7Tex(robe, 'l7_robe', { wrap: THREE.ClampToEdgeWrapping, bump: 2.4 });
  const limb = bz.clone();
  patina(limb, 1, { ...T_BASE, wear: 0.75 });
  useL7Tex(limb, 'l7_bronze', { repeat: [2, 2], bump: 0.5 });
  const limbChased = chased.clone();
  patina(limbChased, 1, { lo: 0.2, hi: 0.42, gold: 0.8, wear: 0.7, ...CLOTH });
  useL7Tex(limbChased, 'l7_chanzhi', { repeat: [2.2, 2.2], bump: 1.6 });
  // 肩上的鱼鳞甲
  const scale = chased.clone();
  patina(scale, 1, { lo: 0.2, hi: 0.42, gold: 0.8, wear: 0.7, ...CLOTH });
  useL7Tex(scale, 'l7_qunjia', { repeat: [1.15, 1.15], bump: 2.2 });
  const boneChased = chased.clone();
  boneChased.vertexColors = false;
  patina(boneChased, 1, { lo: 0.2, hi: 0.42, gold: 0.85 });
  useL7Tex(boneChased, 'l7_chanzhi', { repeat: [2.4, 2.4], bump: 1.4 });
  const boneDark = bz.clone();
  boneDark.vertexColors = false;
  boneDark.roughness = 0.42;
  patina(boneDark, 1, { ...T_BASE, gold: 0.4, base: 0.75 });
  useL7Tex(boneDark, 'l7_bronze', { repeat: [1.3, 1.3], bump: 0.7 });
  const velvet = new THREE.MeshStandardMaterial({ color: 0x3d0d0a, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const velvetIn = velvet.clone();
  velvetIn.side = THREE.DoubleSide;
  const dragon = new THREE.MeshStandardMaterial({
    // 比底纹亮一档、糙度低：龙身在鱼子地上跳出来（主次）
    color: new THREE.Color(1.3, 1.08, 0.8),
    metalness: 0.9,
    roughness: 0.3,
    alphaTest: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    visible: false,
  });
  useL7Tex(dragon, 'l7_dragon', { wrap: THREE.ClampToEdgeWrapping, bump: 3, alpha: true, show: true });
  const face = bz.clone();
  face.roughness = 0.34;
  // 凸处（眉骨、鼻梁、颧、唇、下巴）磨亮，凹处留着铸皮：明暗在 maskGeo 的顶点色里
  patina(face, 1, { lo: 0.5, hi: 0.9, gold: 0.55, base: 1.05, wear: 0.9, ...FLESH });
  useL7Tex(face, 'l7_bronze', { repeat: [5, 5], bump: 0.35 });
  const skin = face.clone();
  patina(skin, 0.6, { lo: 0.4, hi: 0.8, gold: 0.6, base: 1.05, wear: 0.8, ...FLESH });
  useL7Tex(skin, 'l7_bronze', { repeat: [2, 2], bump: 0.35 });
  const scalp = skin.clone();
  scalp.vertexColors = false;
  // 后脑没有五官破着光，绕到背后时冷边擦过去是一大片白：哑一档
  scalp.roughness = 0.52;
  patina(scalp, 0.6, { lo: 0.4, hi: 0.8, gold: 0.5, base: 0.8, ...FLESH });
  useL7Tex(scalp, 'l7_bronze', { repeat: [1.6, 1.6], bump: 0.5 });
  const enamel = bz.clone();
  enamel.roughness = 0.4;
  patina(enamel, 0, { lo: 0.17, hi: 0.27, gold: 1, old: [0.02, 0.11, 0.2], worn: [0.72, 0.47, 0.18], glaze: true });
  useL7Tex(enamel, 'l7_chanzhi', { repeat: [3, 0.6], bump: 1.2 });
  const lining = new THREE.MeshStandardMaterial({ color: 0x8a1f12, roughness: 0.5, metalness: 0 });
  return {
    bzIn, dark, gold, goldDim, seam, wire, band,
    facePair: [face, bzIn], bandPair: [band, bzIn],
    boxwood, groove, eye, slot, lacquer, gauze,
    bone, boneRelief, leaf, limb, limbChased, scale, chased, robe, dragon, trim, jade, silk, boneChased, boneDark, velvet, velvetIn, skin, scalp, enamel, lining,
  };
}

/**
 * 胸扇上的龙：从胸扇面上沿法线投一块贴花（DecalGeometry），龙头朝护心镜（双龙拱镜，镜是珠）。
 * 要在胸扇网格挂上父节点之前算：那时它的 matrixWorld 还是单位阵，贴花的顶点就落在胸扇自己的坐标里。
 */
function dragonDecal(shell: THREE.Mesh, sh: Shell, s: 1 | -1, M: FigMats): THREE.Mesh {
  const { p, n } = sh.at(3.97, s * 0.68, 0);
  const o = new THREE.Object3D();
  o.position.copy(p);
  o.lookAt(p.clone().add(n));
  const geo = new DecalGeometry(shell, p, o.rotation, V(0.45, 0.79, 0.2));
  // 贴图里的龙头朝右：右扇（+X，看过去在右）翻过来，两条龙都朝中间
  if (s > 0) {
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  }
  return new THREE.Mesh(geo, M.dragon);
}

/**
 * 座沿的金字：束腰外面再套一圈薄筒，字形当 alphaMap，金。字从铜人正面（+Z）开始往左绕。
 * 《列子·汤问》：「巧夫顉其頤，則歌合律；捧其手，則舞應節。千變萬化，惟意所適。」
 */
function rimInscription(mats: Mats): THREE.Mesh {
  const text = '巧夫顉其頤則歌合律捧其手則舞應節千變萬化惟意所適';
  const W = 4096;
  const H = 96;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 86px 'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif`;
  // 一圈两遍，中间一朵小菱花隔开
  const chars = [...text, '◆', ...text, '◆'];
  const step = W / chars.length;
  chars.forEach((ch, i) => {
    const x = (i + 0.5) * step;
    if (ch === '◆') {
      g.beginPath();
      g.moveTo(x, H / 2 - 14);
      g.lineTo(x + 10, H / 2);
      g.lineTo(x, H / 2 + 14);
      g.lineTo(x - 10, H / 2);
      g.closePath();
      g.fill();
    } else g.fillText(ch, x, H / 2 + 3);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  const m = mats.gold.clone();
  m.alphaMap = t;
  m.alphaTest = 0.45;
  // 金字在束腰的暗处也要读得出：微微自发一点暖光
  m.emissive = new THREE.Color(0x6a4210);
  m.emissiveIntensity = 0.6;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.056, 1.056, 0.125, 192, 1, true), m);
  ring.position.y = 0.29;
  // 圆筒 UV 的 u=0 在 +Z 偏一点：转到正面开头
  ring.rotation.y = PI;
  return ring;
}

function axle(M: FigMats, r: number, len: number, axis: 'x' | 'y' | 'z', cap = true): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 28), M.dark));
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, len * 0.12, 28), M.bone);
    band.position.y = s * len * 0.36;
    g.add(band);
    if (cap) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 20, 10, 0, PI * 2, 0, PI / 2), M.gold);
      c.scale.y = 0.5;
      c.position.y = (s * len) / 2;
      if (s < 0) c.rotation.x = PI;
      g.add(c);
    }
  }
  if (axis === 'x') g.rotation.z = PI / 2;
  if (axis === 'z') g.rotation.x = PI / 2;
  return shadowed(g);
}

function rivet(M: FigMats, at: SurfPt, r = 0.014): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6, 0, PI * 2, 0, PI / 2), M.gold);
  m.position.copy(at.p);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), at.n);
  m.scale.y = 0.7;
  m.castShadow = true;
  return m;
}

// =====================================================================
//  错金线：三节（头→左臂、左臂→右臂、右臂→扇），每节一份材质，一息时三节同时流
// =====================================================================

function flowMaterial(u: Record<string, THREE.IUniform>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xd4a050, metalness: 1, roughness: 0.28, emissive: 0xff9a2a, emissiveIntensity: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS;\nvarying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFront, uBase, uLit, uHead;\nvarying float vS;').replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
        float dS = uFront - vS;
        float lit = smoothstep(-0.004, 0.03, dS);
        float head = exp(-dS * dS * 60.0) * smoothstep(-0.16, 0.0, dS);
        totalEmissiveRadiance = emissive * (uBase + lit * uLit) + vec3(1.0, 0.8, 0.5) * head * uHead;`,
    );
  };
  m.customProgramCacheKey = () => 'xj-l7-flow';
  return m;
}

export class Seg {
  u = { uFront: { value: 0 }, uBase: { value: 0 }, uLit: { value: 0 }, uHead: { value: 0 } };
  mat: THREE.MeshStandardMaterial;
  len = 0;
  private lastEnd: THREE.Vector3 | null = null;
  meshes: THREE.Mesh[] = [];
  constructor(public radius = 0.011) {
    this.mat = flowMaterial(this.u);
  }
  piece(parent: THREE.Object3D, pts: THREE.Vector3[]): void {
    parent.updateWorldMatrix(true, false);
    const w0 = pts[0].clone().applyMatrix4(parent.matrixWorld);
    if (this.lastEnd) this.len += Math.min(0.3, w0.distanceTo(this.lastEnd));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const len = curve.getLength();
    const segs = Math.max(8, Math.ceil(len / 0.012));
    const g = new THREE.TubeGeometry(curve, segs, this.radius, 6, false);
    const aS = new Float32Array(g.attributes.position.count);
    for (let k = 0; k < aS.length; k++) aS[k] = this.len + (Math.floor(k / 7) / segs) * len;
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.receiveShadow = true;
    mesh.userData.noShadow = true;
    parent.add(mesh);
    this.meshes.push(mesh);
    this.len += len;
    this.lastEnd = pts[pts.length - 1].clone().applyMatrix4(parent.matrixWorld);
  }
  on(parent: THREE.Object3D, fn: SurfFn, knots: [number, number][], off = 0.006): void {
    this.piece(
      parent,
      knots.map(([a, b]) => fn(a, b, off).p),
    );
  }
  /** 都铺完了：同一个部位上的几段并成一件 */
  fuse(): void {
    for (const at of new Set(this.meshes.map((m) => m.parent!))) {
      const [first, ...rest] = this.meshes.filter((m) => m.parent === at);
      if (!rest.length) continue;
      first.geometry = mergeGeometries([first, ...rest].map((m) => m.geometry))!;
      at.remove(...rest);
      this.meshes = this.meshes.filter((m) => !rest.includes(m));
    }
  }
  /** front：光走到哪（0 … len）；base：接上了的微亮；lit：走过的地方多亮；head：光头 */
  set(front: number, base: number, lit: number, head: number): void {
    this.u.uFront.value = front;
    this.u.uBase.value = base;
    this.u.uLit.value = lit;
    this.u.uHead.value = head;
  }
}

// =====================================================================
//  脸：宋代杖头傀儡式（圆润、闭口、眉眼是刻出来的），贴在椭球上的高度场
// =====================================================================

const MK = { yc: 0.47, hh: 0.4, hw: 0.3 };
const MASK_W: [number, number][] = [
  [-1.0, 0.52],
  [-0.86, 0.72],
  [-0.62, 0.88],
  [-0.3, 0.96],
  [0.0, 0.99],
  [0.3, 1.0],
  [0.7, 0.9],
  [1.0, 0.68],
];
function maskHalfW(fy: number): number {
  for (let i = 0; i < MASK_W.length - 1; i++) {
    const [y0, w0] = MASK_W[i];
    const [y1, w1] = MASK_W[i + 1];
    if (fy <= y1) return lerp(w0, w1, easeSine((fy - y0) / (y1 - y0)));
  }
  return MASK_W[MASK_W.length - 1][1];
}
const g2 = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
/** 眼：细长的一道，眼尾微挑（傀儡头的眼） */
const EYE = { x: 0.38, y: 0.1, w: 0.2, h: 0.038 };
function maskRelief(fx: number, fy: number): number {
  const ax = Math.abs(fx);
  let d = 0;
  // 眉骨很缓（傀儡头不起硬棱）
  const bt = clamp01((ax - 0.05) / 0.85);
  const browY = 0.3 + 0.06 * Math.sin(PI * Math.pow(bt, 0.8));
  const browW = ss(0.02, 0.12, ax) * (1 - ss(0.8, 0.97, ax));
  const dy = fy - browY;
  d += 0.022 * (dy >= 0 ? Math.exp(-((dy / 0.22) ** 2)) : ss(-0.12, 0, dy)) * browW;
  // 眼窝浅
  d -= 0.022 * g2(ax, fy, 0.38, 0.1, 0.26, 0.14);
  // 眼睑：上睑一道浅棱
  const ex = (ax - EYE.x) / EYE.w;
  const inEye = Math.max(0, 1 - ex * ex);
  const lidTop = EYE.y + EYE.h * Math.sqrt(inEye) * (1 + 0.35 * ex);
  d += 0.01 * Math.exp(-(((fy - lidTop - 0.03) / 0.035) ** 2)) * ss(0, 0.2, inEye);
  // 鼻：短而圆
  const nt = clamp01((0.25 - fy) / 0.55);
  const nw = 0.06 + 0.1 * nt;
  const nh = 0.008 + 0.06 * Math.pow(nt, 1.6);
  const np = Math.max(0, 1 - ax / nw);
  d += nh * Math.pow(np, 0.8) * ss(-0.36, -0.26, fy) * ss(0.1, 0.3, 0.6 - fy);
  d += 0.02 * g2(fx, fy, 0, -0.27, 0.1, 0.08);
  // 脸颊饱满
  d += 0.04 * g2(ax, fy, 0.52, -0.22, 0.3, 0.32);
  // 嘴：小，闭着，上唇一道弓
  const my = -0.56;
  const mW = 1 - ss(0.1, 0.19, ax);
  const bow = 0.008 * Math.exp(-(((ax - 0.05) / 0.04) ** 2));
  d += 0.014 * Math.exp(-(((fy - (my + 0.045 + bow - 0.03 * (ax / 0.2) ** 2)) / 0.035) ** 2)) * mW;
  d += 0.018 * Math.exp(-(((fy - (my - 0.06)) / 0.045) ** 2)) * (1 - ss(0.08, 0.17, ax));
  d -= 0.016 * Math.exp(-(((fy - (my - 0.004 - 0.02 * (ax / 0.2) ** 2)) / 0.012) ** 2)) * mW;
  // 圆下巴、双下颏一点肉
  d += 0.03 * g2(fx, fy, 0, -0.82, 0.34, 0.16);
  // 额顶后收
  d -= 0.46 * Math.max(0, fy - 0.5) ** 2;
  return d;
}
function maskBaseZ(X: number, Y: number): number {
  const q = 1 - (X / 0.355) ** 2 - ((Y - 0.47) / 0.9) ** 2;
  return -0.03 + 0.31 * Math.sqrt(Math.max(0.02, q));
}
/** 脸只到帽檐底下：再往上是装肝的碗，掀开帽盖不能露出一截额头 */
const BROW_TOP = (0.655 - MK.yc) / MK.hh;
const maskPos = (fx: number, fy: number) => {
  const X = fx * MK.hw;
  const Y = MK.yc + fy * MK.hh;
  return V(X, Y, maskBaseZ(X, Y) + maskRelief(fx, fy));
};
const maskAt: SurfFn = (fx, fy, off = 0) => {
  const e = 0.004;
  const p = maskPos(fx, fy);
  const du = maskPos(fx + e, fy).sub(maskPos(fx - e, fy));
  const dv = maskPos(fx, fy + e).sub(maskPos(fx, fy - e));
  const n = du.cross(dv).normalize();
  return { p: p.addScaledVector(n, off), n };
};
/**
 * 头：面具底面那只椭球（maskBaseZ）往两侧、脑后接着长成一颗头，面具嵌在里面——
 * G3 美术评审（第二、三轮）：原来是一颗小球前面贴一张脸，侧看面具边离头球一指宽，像面具。
 * - 面具那一块往里让一个面具厚，离面具边 0.03 以内再浮出来和面具齐平：脸的边上一道浅刻的界，不是一道台阶；
 * - 下巴往下收成颌，接到颈上；幞头底下的部分收在帽里，不穿帽。
 */
function headGeo(): THREE.BufferGeometry {
  const NY = 96;
  const NT = 144;
  const T = 0.026;
  const y0 = -0.05;
  // 到碗口为止：帽盖掀开是一只碗，不是头壳
  const y1 = 0.66;
  const c = -0.03;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= NY; i++) {
    const Y = lerp(y0, y1, i / NY);
    const s = Math.sqrt(Math.max(0, 1 - ((Y - 0.47) / 0.9) ** 2));
    let a = 0.355 * s;
    let zf = c + 0.31 * s;
    let zb = c - 0.38 * Math.sqrt(Math.max(0.04, 1 - ((Y - 0.5) / 0.55) ** 2));
    // 颌：下巴底下往颈收（颈顶半径约 0.17）
    const tj = ss(y0, 0.1, Y);
    a = lerp(0.168, a, Math.pow(tj, 0.7));
    zf = lerp(0.15, zf, Math.pow(tj, 0.45));
    zb = lerp(-0.15, zb, Math.pow(tj, 0.6));
    // 幞头里：收在帽的里面
    let hA = 9;
    let hF = 9;
    let hB = -9;
    if (Y >= 0.66) {
      const e = Math.sqrt(Math.max(0, 1 - ((Y - 0.66) / 0.3) ** 2));
      hA = 0.333 * e;
      hF = -0.085 + 0.358 * e;
      hB = -0.085 - 0.358 * e;
    } else if (Y >= 0.5) {
      const k = ss(0.5, 0.54, Y);
      hA = lerp(9, 0.333, k);
      hF = lerp(9, 0.273, k);
      hB = lerp(-9, -0.443, k);
    }
    a = Math.max(0.002, Math.min(a, hA));
    zf = Math.max(c + 0.002, Math.min(zf, hF));
    zb = Math.min(c - 0.002, Math.max(zb, hB));
    const fy = (Y - MK.yc) / MK.hh;
    const hw = maskHalfW(Math.min(1, Math.max(-1, fy))) * MK.hw;
    const inY = ss(-1.08, -0.98, fy) * (1 - ss(0.98, 1.08, fy));
    for (let j = 0; j <= NT; j++) {
      const th = (j / NT) * PI * 2;
      const X = a * Math.sin(th);
      const ct = Math.cos(th);
      let z = ct >= 0 ? c + (zf - c) * ct : c + (c - zb) * ct;
      if (ct > 0 && inY > 0) {
        // 面具底下让出一个厚；边外 0.03 内浮回来
        const out = ss(hw - 0.004, hw + 0.03, Math.abs(X));
        z -= (T + 0.006) * (1 - out) * inY;
      }
      pos.push(X, Y, z);
      uv.push((j / NT) * 2.2, Y * 1.6);
    }
  }
  for (let i = 0; i < NY; i++)
    for (let j = 0; j < NT; j++) {
      const a0 = i * (NT + 1) + j;
      const b0 = a0 + NT + 1;
      idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function maskGeo(): THREE.BufferGeometry {
  const C = 90;
  const R = 110;
  const T = 0.026;
  const gb = new GB();
  const front: number[][] = [];
  const backI: number[][] = [];
  const fxy = (i: number, j: number): [number, number] => {
    const fy = -1 + ((1 + BROW_TOP) * i) / (R - 1);
    const u = -1 + (2 * j) / (C - 1);
    return [u * maskHalfW(fy), fy];
  };
  const cav = (fx: number, fy: number) => {
    const e = 0.045;
    const c = maskRelief(fx, fy);
    const a = (maskRelief(fx + e, fy) + maskRelief(fx - e, fy) + maskRelief(fx, fy + e) + maskRelief(fx, fy - e)) / 4;
    return c - a;
  };
  gb.group(0);
  for (let i = 0; i < R; i++) {
    front.push([]);
    for (let j = 0; j < C; j++) {
      const [fx, fy] = fxy(i, j);
      const s = maskAt(fx, fy);
      // 边上不再提亮：原来面具边一圈亮线，正好把「贴上去的一张脸」描了出来
      // 磨亮的地方：手常摸到的几处高点；凹处照曲率压暗
      const ax = Math.abs(fx);
      const rub = 0.42 * g2(fx, fy, 0, -0.12, 0.1, 0.26) + 0.3 * g2(ax, fy, 0.55, -0.16, 0.2, 0.2) + 0.3 * g2(ax, fy, 0.42, 0.36, 0.3, 0.07) + 0.3 * g2(fx, fy, 0, -0.84, 0.2, 0.1) + 0.24 * g2(fx, fy, 0, 0.58, 0.4, 0.16);
      const col = Math.min(1.6, Math.max(0.4, 1.04 + cav(fx, fy) * 120 + rub));
      front[i].push(gb.vert(s.p, s.n, (fx * MK.hw) / 0.7 + 0.5, (fy * MK.hh) / 0.7, col));
    }
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) gb.quad(front[i][j], front[i][j + 1], front[i + 1][j + 1], front[i + 1][j]);
  gb.group(1);
  for (let i = 0; i < R; i++) {
    backI.push([]);
    for (let j = 0; j < C; j++) {
      const [fx, fy] = fxy(i, j);
      const s = maskAt(fx, fy);
      const X = fx * MK.hw;
      const Y = MK.yc + fy * MK.hh;
      backI[i].push(gb.vert(V(X, Y, maskBaseZ(X, Y) - T), s.n.clone().negate(), 0, 0, 0.6));
    }
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) gb.quad(backI[i][j], backI[i][j + 1], backI[i + 1][j + 1], backI[i + 1][j]);
  return gb.build();
}

// =====================================================================
//  腰前的玉环；帽翅
// =====================================================================

/** 全身只有把手是青玉：腰前那枚玉环 */
export interface Pull {
  root: THREE.Group;
  /** 往下拽多少、眼下晃到多少（弧度） */
  tug: number;
  sway: number;
  jade: THREE.MeshPhysicalMaterial;
  zone: THREE.Mesh;
  /** 挂点停着时的高度 */
  rest: number;
  /** 系着裙门的绸带：一只结、一条连到环上的带子 */
  silk: THREE.Group;
  /** 结松开几成：0 系着 … 1 抽开了，带子垂在环边 */
  loose: number;
}
function pull(M: FigMats, tassel: number, r = 0.1): Pull {
  const root = new THREE.Group();
  const ringY = -0.06 - r;
  const gold = joined([
    // 挂钩、环下的箍
    new THREE.TorusGeometry(0.03, 0.009, 6, 16).translate(0, -0.03, 0),
    new THREE.CylinderGeometry(0.034, 0.04, 0.05, 16).translate(0, ringY - r - 0.035, 0),
  ]);
  root.add(new THREE.Mesh(gold, M.gold));
  const jade = M.jade.clone();
  root.add(new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.32, 14, 36).translate(0, ringY, 0), jade));
  // 穗：往下微微放宽，梢头收一点
  const top = ringY - r - 0.05;
  const silk = new THREE.LatheGeometry(
    ([
      [0.0, 0],
      [0.026, 0],
      [0.036, -0.35],
      [0.05, -0.85],
      [0.046, -1],
      [0.0, -1],
    ] as const).map(([x, y]) => new THREE.Vector2(x, top + y * tassel)),
    14,
  );
  root.add(new THREE.Mesh(silk, M.silk));
  const h = -top + tassel;
  const zone = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.17, r + 0.13, h + 0.1, 10), new THREE.MeshBasicMaterial({ visible: false }));
  zone.position.y = -h / 2;
  root.add(zone);
  // 不投影：屏上的影子、银片只认帽翅那根杆（环一直在晃，投下去影子的头尖就糊了）
  root.traverse((m) => (m.userData.noShadow = true));
  return { root, tug: 0, sway: 0, jade, zone, rest: 0, silk: new THREE.Group(), loose: 0 };
}

/**
 * 一只帽翅：扁长的漆铜片，往梢头放宽，梢头一片金脚尖，根上一截方榫。根在原点，梢朝 +x。
 * 头上的左翅、右翅，别在后腰带扣里的那根，物品栏里的，都是这一件
 */
export const WING_L = 1.0;
export function buildWing(lacquer: THREE.Material, gold: THREE.Material, tip: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const L = WING_L;
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.028);
  sh.lineTo(L, -0.042);
  sh.lineTo(L, 0.042);
  sh.lineTo(0, 0.028);
  sh.closePath();
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }).translate(0, 0, -0.008), lacquer));
  const golds: THREE.BufferGeometry[] = [];
  for (const y of [-1, 1]) {
    // 两边各一道金线，照着放宽的边走
    golds.push(new THREE.TubeGeometry(new THREE.LineCurve3(V(0.02, y * 0.029, 0), V(L - 0.02, y * 0.0425, 0)), 1, 0.0062, 6));
  }
  // 根上的方榫和一道箍；当腰两枚小钉
  golds.push(new THREE.BoxGeometry(0.075, 0.034, 0.02).translate(-0.034, 0, 0), new THREE.BoxGeometry(0.016, 0.07, 0.034).translate(0.012, 0, 0));
  for (const x of [0.36, 0.68]) for (const z of [-1, 1]) golds.push(new THREE.SphereGeometry(0.011, 10, 6).scale(1, 1, 0.6).translate(x, 0, z * 0.012));
  g.add(new THREE.Mesh(joined(golds), gold));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 14).scale(1.6, 1.2, 0.4).translate(L + 0.03, 0, 0), tip));
  return shadowed(g);
}

/** 背板活动的那一边（phi = f 那道竖缝）漏出来的一线光 */
function leak(sh: Shell, f: number): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const ix: number[] = [];
  const N = 24;
  // [离缝多远（角）, 离板面多远, 亮几成]：缝里的在板底下，框上那几道浮在面上
  const rows: [number, number, number][] = [[0.12, -0.02, 0.3], [0.05, -0.012, 0.9], [0.0, -0.004, 1], [-0.02, 0.012, 0.6], [-0.08, 0.014, 0.16], [-0.24, 0.016, 0]];
  for (let j = 0; j <= N; j++) {
    const v = j / N;
    const end = Math.min(1, 7 * Math.min(v, 1 - v));
    for (const [d, o, k] of rows) {
      const p = sh.at(lerp(3.64, 4.36, v), f + d, o).p;
      pos.push(p.x, p.y, p.z);
      col.push(0.95 * k * end, 0.47 * k * end, 0.14 * k * end);
    }
  }
  const W = rows.length;
  for (let j = 0; j < N; j++)
    for (const i of [0, 1, 2, 3, 4]) {
      const a = j * W + i;
      ix.push(a, a + 1, a + W, a + 1, a + W + 1, a + W);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.userData.noShadow = true;
  m.visible = false;
  return m;
}

// =====================================================================
//  五脏（黄杨木）与胸腔里的槽
// =====================================================================

/** 槽在胸腔里的位置（躯干局部）。肺让下来一点：上头垂着护心镜 */
const SLOT_AT: Record<Organ, [number, number]> = {
  肺: [0, 4.262],
  心: [0, 3.995],
  肝: [-0.28, 3.985],
  脾: [0.3, 3.985],
  肾: [0, 3.71],
};
/** 心的槽照灯笼的侧影：上下收、中间鼓（木心是 items7 那一件，缩到 HEART_K） */
export const HEART_K = 0.235;
function heartShape(): THREE.Shape {
  const s = new THREE.Shape();
  const R = 0.36 * HEART_K;
  const pts: [number, number][] = [[0.09, 0.44], [0.17, 0.4], [0.37, 0.25], [0.37, -0.25], [0.17, -0.4], [0.09, -0.44]];
  void R;
  s.moveTo(pts[0][0] * HEART_K, pts[0][1] * HEART_K);
  for (const [x, y] of pts.slice(1)) s.lineTo(x * HEART_K, y * HEART_K);
  for (const [x, y] of [...pts].reverse()) s.lineTo(-x * HEART_K, y * HEART_K);
  s.closePath();
  return s;
}

/** 胸中的灯笼木心：和取出来以后拿在手里察看的是同一个模型（items7），里面的木胎换成会亮的芯，光从八面菱花棂里透出来 */
function heartLantern(mats: Mats, M: FigMats): { root: THREE.Group; glow: THREE.MeshStandardMaterial } {
  const root = new THREE.Group();
  const model = ITEMS7[L7_ITEM.xin].build(mats);
  model.rotation.set(0, 0, 0);
  model.scale.setScalar(HEART_K);
  const glow = new THREE.MeshStandardMaterial({ color: 0x2a180c, roughness: 0.8, emissive: 0xffa040, emissiveIntensity: 0 });
  // 棂格、莲瓣一百多件，并成几件
  const src = new THREE.Group();
  src.add(model);
  model.traverse((o) => {
    if (o.userData.heartCore) (o as THREE.Mesh).material = glow;
  });
  weld(src, root, M);
  return { root: shadowed(root), glow };
}

export interface Slot {
  /** 放进去时脏器落的位置（躯干局部） */
  at: THREE.Vector3;
  glow: THREE.MeshStandardMaterial;
  zone: THREE.Mesh;
}

// =====================================================================
//  铜人
// =====================================================================

/** 各档的角度 */
export const ANG = {
  /** 头：0 往自己左歪、1 正、2 往自己右歪 */
  head: [-0.36, 0, 0.36],
  /** 臂外展：垂离袍约 27°、平、举约 150° */
  arm: [0.47, PI / 2, (150 / 180) * PI],
  fan: [0, PI / 2, PI],
};

/** 扇眼下在哪：右手里、后领口 */
export type FanAt = 'hand' | 'collar';

export interface Figure {
  root: THREE.Group;
  /** 转座以上（含转座）整座绕 Y 转 */
  turn: THREE.Group;
  torso: THREE.Group;
  /** 头的歪（rotation.z） */
  head: THREE.Group;
  /** 头的转、低（rotation.y、x），装在 head 里 */
  look: THREE.Group;
  arms: { L: Arm; R: Arm };
  segs: Seg[];
  doors: { L: THREE.Group; R: THREE.Group };
  /** 两扇胸扇（吸气时跟着一鼓） */
  chest: THREE.Group;
  slots: Record<Organ, Slot>;
  /** 装在槽里的五脏 */
  organs: Record<Organ, THREE.Group>;
  /** 藏在各处等着拿的五脏 */
  stash: Record<Organ, THREE.Group>;
  heartGlow: THREE.MeshStandardMaterial;
  heartLight: THREE.PointLight;
  /** 玉眼：[左, 右]（铜人自己的左右） */
  eyes: THREE.Mesh[];
  /** 正面那片裙甲：侧边一道铰，像门一样开 */
  skirt: { set(k: number): void; hit: THREE.Mesh };
  /** 腰前的玉环 */
  sash: Pull;
  hang(): void;
  legs: Legs;
  /** 脚下浅槽里躺着的那把扇 */
  bedFan: THREE.Group;
  /** 腰带：松了往下一垮、带头垂下来 */
  belt: { set(k: number): void };
  /** 横插在后腰带扣里的那根（就是右边的帽翅） */
  bar: THREE.Group;
  /** 背板：铰在它的右手边，下沿一条长尾压在腰带底下。活的那一边从里头扣着，外头没有把手 */
  back: { set(k: number): void; hit: THREE.Mesh; /** 手指勾着的那一处板边（躯干局部，随开合走） */ grip(k: number): THREE.Vector3 };
  /** 幞头盖：扳哪边的翅尖就往那边掀，对面的帽沿当铰。side：1 它的左手边、-1 右手边 */
  cap: { set(k: number, side?: 1 | -1): void; hinge: Record<'L' | 'R', THREE.Object3D> };
  /** 两只帽翅；R 开局不在 */
  feet: { L: THREE.Group; R: THREE.Group };
  wingZones: { L: THREE.Mesh; R: THREE.Mesh };
  /** 右边插孔的点区 */
  socket: THREE.Mesh;
  bracer: Bracer;
  jing: JingBox;
  fanTo(at: FanAt): void;
  /** 右手的点区（插扇） */
  handZone: THREE.Mesh;
  /** 两条胳膊的点区：上臂、小臂、手，归 arm7 */
  armHits: Record<'L' | 'R', THREE.Mesh[]>;
  /** 裙门上的红绸结，拉它就是拉玉环 */
  bowHit: THREE.Mesh;
  /** 铜条的两头：蛋形的那头、方榫的那头，都从身侧探出来，正面也看得见 */
  barEnds: [THREE.Mesh, THREE.Mesh];
  /** 只管答一句话的几处：脸、帽盖、空了的头顶碗、敞着的胸扇、腰带、左手的笛 */
  faceHit: THREE.Mesh;
  capHit: THREE.Mesh;
  bowlHit: THREE.Mesh;
  doorHit: THREE.Group;
  beltHit: THREE.Mesh;
  /** 后头那几片裙甲 */
  tailHit: THREE.Mesh;
  flute: THREE.Mesh;
  /** 头、身子、裙：挡得住视线的几大块，胳膊在身后的时候不能隔着身子点着 */
  solid: THREE.Mesh[];
  /** 剪影用：每个部位的网格 */
  parts: Record<'head' | 'LA' | 'RA' | 'fan' | 'body', THREE.Mesh[]>;
  /** 照角度摆（连续值，动画每帧调）。第八关也用 */
  apply(a: { head: number; LA: number; RA: number; fan: number }): void;
  /** 胸扇开合 0 … 1 */
  setDoors(k: number): void;
  /** 铜袍八片开合 0 … 1 */
  setRobe(k: number): void;
  M: FigMats;
}

/** 帽盖掀到头的角度：再大，另一只翅就磕着肩 */
export const CAP_OPEN = 0.86;

/** 每片袍子的下沿有多高：前头三片短，露出两只脚 */
const HEM = [1.0, 1.0, 0.8, 0.66, 0.66, 0.66, 0.8, 1.0];

export function buildFigure(mats: Mats): Figure {
  const M = figMats(mats);
  const root = new THREE.Group();
  const turn = new THREE.Group();
  root.add(turn);
  const torso = new THREE.Group();
  turn.add(torso);
  /** 躯干上、头上不动的件：散着造，最后各并一次，同材质的只画一回 */
  const still = new THREE.Group();
  const brow = new THREE.Group();

  // ---- 转座：紫檀，束腰一圈金字，顶上一面铜盘（legs7） ----
  {
    const g = new THREE.Group();
    const prof: [number, number][] = [
      [0.0, 0.0], [1.28, 0.0], [1.32, 0.05], [1.22, 0.1], [1.12, 0.16], [1.04, 0.22], [1.04, 0.36], [1.14, 0.42], [1.24, 0.48], [1.25, 0.53], [1.19, 0.565], [0.0, 0.565],
    ];
    g.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 96), variant(mats.wood, { clearcoat: 0, roughness: 0.75, specularIntensity: 0.15 })));
    // 束腰一圈黑漆地，上面嵌金字
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.13, 96, 1, true), M.lacquer);
    band.position.y = 0.29;
    g.add(band);
    const rings = ([[0.05, 1.325], [0.505, 1.255], [0.225, 1.05], [0.355, 1.05]] as const).map(([y, r]) => new THREE.TorusGeometry(r, 0.012, 8, 120).rotateX(PI / 2).translate(0, y, 0));
    g.add(new THREE.Mesh(joined(rings), mats.gold));
    const words = rimInscription(mats);
    band.userData.thin = words.userData.thin = true;
    g.add(words);
    g.add(buildDisc(M));
    turn.add(shadowed(g));
  }

  // ---- 骨架、腿脚；浅槽 ----
  const legs = buildLegs(M);
  torso.add(legs.root);

  // ---- 铜袍：八片喇叭形；每片顶上一道铰（演出时像花一样张开）。正面那片另有一道侧铰，开得像门 ----
  const ROBE: [number, number][] = [[1.04, 0.62], [0.98, 0.84], [0.86, 1.22], [0.72, 1.7], [0.6, 2.2], [0.52, 2.62], [0.485, 3.04]];
  const robe: { g: THREE.Group; axis: THREE.Vector3 }[] = [];
  /** 合着的时候，后头七片并成一件来画；张开才换成一片一片的 */
  const shut = new THREE.Group();
  torso.add(shut);
  const folds = new THREE.Group();
  let skirt!: Figure['skirt'];
  /** 系在裙门上的东西跟着门走：at 是门合着的时候它在哪，tip 是它自己歪多少 */
  let ride!: (o: THREE.Object3D, at: THREE.Vector3, tip: THREE.Quaternion) => void;
  for (let i = 0; i < 8; i++) {
    const c = (i / 8) * PI * 2;
    const y0 = HEM[i];
    const k0 = ROBE.findIndex(([, y]) => y > y0);
    const r0 = lerp(ROBE[k0 - 1][0], ROBE[k0][0], (y0 - ROBE[k0 - 1][1]) / (ROBE[k0][1] - ROBE[k0 - 1][1]));
    const prof: [number, number][] = [[r0, y0], ...ROBE.slice(ROBE[k0][1] - y0 < 0.12 ? k0 + 1 : k0)];
    // band: 1：每片的 UV 是整张纹样板（横跨一片、竖贯袍长）
    const sh = new Shell({ prof, phi0: c - PI / 8 + 0.008, phi1: c + PI / 8 - 0.008, t: 0.03, sz: 0.84, rows: 30, seg: 14, wear: 0.35, rim: 0.3, band: 1 });
    const top = sh.at(2.98, c, 0).p;
    const g = new THREE.Group();
    g.position.copy(top);
    const inner = new THREE.Group();
    inner.position.copy(top).negate();
    g.add(inner);
    const b = new THREE.Group();
    b.add(new THREE.Mesh(sh.geo(), [M.robe, M.lining]));
    b.add(ringOn(sh, y0 + 0.035, c - PI / 8 + 0.02, c + PI / 8 - 0.02, 0.004, 0.013, M.gold, 12));
    b.add(ringOn(sh, 2.9, c - PI / 8 + 0.02, c + PI / 8 - 0.02, 0.004, 0.008, M.goldDim, 12));
    for (const s of [-1, 1]) {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 12; k++) pts.push([lerp(y0 + 0.05, 2.92, k / 12), c + s * (PI / 8 - 0.03)]);
      b.add(tube(curveOn(sh.at, pts, 0.004), 0.006, M.seam));
    }
    for (let k = 0; k < 3; k++) b.add(rivet(M, sh.at(2.82, c + (k - 1) * 0.22, 0), 0.016));
    // 袍片上铸出来的三道纹带
    for (const [a, z] of [[y0 + 0.04, y0 + 0.18], [1.42, 1.56], [2.3, 2.42]]) {
      const pf: [number, number][] = [];
      for (let k = 0; k <= 4; k++) {
        const y = lerp(a, z, k / 4);
        pf.push([sh.at(y, c, 0).p.distanceTo(V(0, y, 0)) / Math.hypot(Math.sin(c), 0.84 * Math.cos(c)) + 0.018 * Math.sin((PI * k) / 4) + 0.008, y]);
      }
      const bd = new Shell({ prof: pf, phi0: c - PI / 8 + 0.01, phi1: c + PI / 8 - 0.01, t: 0.02, sz: 0.84, rows: 6, seg: 14, wear: 0.6, band: 2 });
      // 当中一道石青釉，上下两道金
      b.add(new THREE.Mesh(bd.geo(), a === 1.42 ? [M.enamel, M.bzIn] : M.bandPair));
      for (const y of [a + 0.004, z - 0.004]) b.add(ringOn(bd, y, c - PI / 8 + 0.02, c + PI / 8 - 0.02, 0.003, 0.006, M.gold, 10));
    }
    // 下摆中间一枚云头
    {
      const at = sh.at(y0 + 0.34, c, 0.008);
      const cl = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 24, PI * 1.6), M.goldDim);
      cl.position.copy(at.p);
      cl.quaternion.setFromUnitVectors(V(0, 0, 1), at.n);
      b.add(cl);
    }
    if (i === 0) {
      // 门：铰在它的左手边（+x），右边一只搭扣，连着腰前的玉环
      const e = PI / 8 - 0.008;
      const h0 = sh.at(3.0, e, -0.01).p;
      const axis = h0.clone().sub(sh.at(y0 + 0.05, e, -0.01).p).normalize();
      const hinge: THREE.BufferGeometry[] = [];
      for (const y of [1.3, 2.05, 2.7]) {
        const p = sh.at(y, e - 0.015, 0.006).p;
        hinge.push(new THREE.CylinderGeometry(0.017, 0.017, 0.15, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), axis)).translate(p.x, p.y, p.z));
      }
      const lp = sh.at(2.66, -e + 0.06, 0.016).p;
      hinge.push(new THREE.BoxGeometry(0.075, 0.05, 0.026).translate(lp.x, lp.y, lp.z), new THREE.SphereGeometry(0.018, 12, 8).translate(lp.x + 0.004, lp.y, lp.z + 0.02));
      b.add(new THREE.Mesh(joined(hinge), M.gold));
      // 门里头：一道框、两根斜撑、一根连着搭扣的拉杆，翻开了才看得见
      const f = PI / 8 - 0.055;
      const [lo, hi] = [y0 + 0.26, 2.84];
      const line = (pts: [number, number][], r: number) => new THREE.TubeGeometry(curveOn(sh.at, pts, -0.036), pts.length * 8, r, 6);
      const span = (a: [number, number], z: [number, number]) => Array.from({ length: 7 }, (_, k): [number, number] => [lerp(a[0], z[0], k / 6), lerp(a[1], z[1], k / 6)]);
      const mid = (lo + hi) / 2;
      const braces: THREE.BufferGeometry[] = [
        line(span([lo, -f], [hi, -f]), 0.013), line(span([lo, f], [hi, f]), 0.013),
        ...[lo, mid, hi].map((y) => line(span([y, -f], [y, f]), 0.013)),
        line(span([lo, -f], [mid, f]), 0.01), line(span([hi, -f], [mid, f]), 0.01),
      ];
      for (const [y, q] of [[lo, -f], [lo, f], [mid, -f], [mid, f], [hi, -f], [hi, f]]) {
        const p = sh.at(y, q, -0.042).p;
        braces.push(new THREE.SphereGeometry(0.028, 12, 8).translate(p.x, p.y, p.z));
      }
      b.add(new THREE.Mesh(joined(braces), M.goldDim));
      const door = new THREE.Group();
      door.position.copy(h0);
      inner.add(door);
      const din = new THREE.Group();
      din.position.copy(h0).negate();
      door.add(din);
      weld(b, din, M);
      const hp = sh.at(2.0, 0, 0.0).p;
      const hit = pad(new THREE.BoxGeometry(0.62, 1.95, 0.1), din, hp);
      hit.rotation.x = -0.2;
      skirt = {
        set: (k) => {
          door.quaternion.setFromAxisAngle(axis, 2.0 * k);
          hang();
        },
        hit,
      };
      ride = (o, at, tip) => {
        o.position.copy(at).sub(h0).applyQuaternion(door.quaternion).add(h0);
        o.quaternion.copy(door.quaternion).multiply(tip);
      };
    } else {
      weld(b, inner, M);
      folds.add(b);
      g.visible = false;
    }
    torso.add(g);
    robe.push({ g, axis: V(Math.cos(c), 0, -Math.sin(c)) });
  }

  weld(folds, shut, M);

  // ---- 腹：三道套环；腰带另是一件，松了会往下垮 ----
  {
    const s = new THREE.Group();
    for (const [a, z, r] of [[3.1, 3.34, 0.4], [3.29, 3.48, 0.42], [3.43, 3.62, 0.445]]) {
      const h = new Shell({ prof: [[r - 0.02, a], [r + 0.012, a + 0.05], [r + 0.02, (a + z) / 2 + 0.03], [r, z]], t: 0.026, sz: 0.72, rows: 14, seg: 96, wear: 0.3, band: 6 });
      s.add(new THREE.Mesh(h.geo(), M.bandPair));
    }
    still.add(s);
  }
  const belt = new Shell({ prof: [[0.47, 3.0], [0.49, 3.07], [0.475, 3.15]], t: 0.022, sz: 0.78, rows: 8, seg: 96, wear: 0.3, band: 7 });
  const beltG = new THREE.Group();
  torso.add(beltG);
  const bar = new THREE.Group();
  const tails: THREE.Group[] = [];
  {
    const s = new THREE.Group();
    s.add(new THREE.Mesh(belt.geo(), M.bandPair));
    for (const y of [3.005, 3.145]) s.add(ringOn(belt, y, 0, PI * 2, 0.002, 0.009, M.gold, 64));
    // 前头一块带板：一圈框，当中一枚团花
    const plate = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.16, 0.04, 3, 0.016), M.boneChased);
    plate.position.copy(belt.at(3.075, 0, 0.014).p);
    s.add(plate);
    const fr = plate.position.clone().add(V(0, 0, 0.021));
    const loop = new THREE.CatmullRomCurve3([[-0.104, -0.064], [0.104, -0.064], [0.104, 0.064], [-0.104, 0.064]].map(([x, y]) => fr.clone().add(V(x, y, 0))), true, 'catmullrom', 0.08);
    s.add(new THREE.Mesh(new THREE.TubeGeometry(loop, 60, 0.0065, 6, true), M.gold));
    const stone = (r: number, at: THREE.Vector3, n: THREE.Vector3) => {
      const o = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12).scale(1, 1, 0.45), M.jade);
      o.position.copy(at);
      o.quaternion.setFromUnitVectors(V(0, 0, 1), n);
      return o;
    };
    // 正中一粒大青玉，一圈金珠托着
    s.add(stone(0.043, fr, V(0, 0, 1)));
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * PI * 2;
      const pt = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), M.gold);
      pt.position.copy(fr).add(V(Math.sin(a) * 0.052, Math.cos(a) * 0.052, 0.002));
      s.add(pt);
    }
    // 一圈带銙，每块嵌一粒青玉
    for (let k = 1; k < 10; k++) {
      const a = (k / 10) * PI * 2;
      if (Math.abs(a - PI) < 0.5) continue;
      const at = belt.at(3.075, a, 0.008);
      const q = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.085, 0.02, 2, 0.008), M.gold);
      q.position.copy(at.p);
      q.quaternion.setFromUnitVectors(V(0, 0, 1), at.n);
      s.add(q, stone(0.026, at.p.clone().addScaledVector(at.n, 0.011), at.n));
    }
    // 后腰的带扣：两只大环从带子上伸出来，细铜条横穿过去，把带头别紧
    const zb = -belt.at(3.075, 0, 0).p.z;
    const buckle: THREE.BufferGeometry[] = [];
    for (const x of [-0.17, 0.17]) {
      buckle.push(new THREE.TorusGeometry(0.066, 0.0135, 9, 32).scale(1, 1, 1).rotateY(PI / 2).translate(x, 3.075, zb - 0.055));
      buckle.push(new THREE.BoxGeometry(0.05, 0.12, 0.022).translate(x, 3.075, zb - 0.004));
    }
    s.add(new THREE.Mesh(joined(buckle), M.gold));
    weld(s, beltG, M);
    // 两条带头：勒着的时候绷在铜条底下，松了垂下来
    for (const x of [-1, 1]) {
      const t = new THREE.Group();
      t.position.set(x * 0.085, 3.075, zb - 0.03);
      const strap = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.072, 0.014, 2, 0.006).translate(-x * 0.12, 0, 0), M.lacquer);
      const end = new THREE.Mesh(joined([new RoundedBoxGeometry(0.045, 0.082, 0.02, 2, 0.006).translate(-x * 0.245, 0, 0), new THREE.SphereGeometry(0.01, 10, 6).translate(-x * 0.12, 0, -0.008), new THREE.SphereGeometry(0.01, 10, 6).translate(-x * 0.18, 0, -0.008)]), M.gold);
      strap.userData.thin = true;
      t.add(strap, end);
      beltG.add(t);
      tails.push(t);
    }
    bar.position.set(0.47, 3.075, zb - 0.078);
    bar.rotation.y = PI;
    torso.add(bar);
    bar.add(buildWing(M.gauze, M.gold, M.goldDim));
  }

  // ---- 胸：前两扇胸扇、上面一道固定的肩甲（金线横过它）；后背是框和一扇活的背板 ----
  const CHEST: [number, number][] = [[0.46, 3.56], [0.56, 3.74], [0.625, 3.98], [0.64, 4.2], [0.605, 4.42], [0.49, 4.57], [0.3, 4.66]];
  const CHEST_LO: [number, number][] = [[0.46, 3.56], [0.56, 3.74], [0.625, 3.98], [0.64, 4.2], [0.612, 4.4]];
  const CHEST_HI: [number, number][] = [[0.614, 4.38], [0.58, 4.48], [0.49, 4.57], [0.3, 4.66]];
  const CSZ = 0.66;
  const BW = 0.98; // 背板半宽（角）
  const yoke = new Shell({ prof: CHEST_HI, phi0: 0, phi1: PI * 2, t: 0.03, sz: CSZ, rows: 16, seg: 96, wear: 0.5, band: 4 });
  let back!: Figure['back'];
  {
    const s = new THREE.Group();
    s.add(new THREE.Mesh(yoke.geo(), M.bandPair));
    s.add(ringOn(yoke, 4.395, 0, PI * 2, 0.004, 0.011, M.gold, 80), ringOn(yoke, 4.64, 0, PI * 2, 0.004, 0.01, M.gold, 48));
    for (const [a, b] of [[PI / 2, PI - BW - 0.012], [PI + BW + 0.012, (PI * 3) / 2]]) {
      const st = new Shell({ prof: CHEST_LO, phi0: a, phi1: b, t: 0.03, sz: CSZ, rows: 30, seg: 14, wear: 0.45 });
      s.add(new THREE.Mesh(st.geo(), [M.chased, M.bzIn]));
      const e = a === PI / 2 ? b - 0.03 : a + 0.03;
      s.add(tube(curveOn(st.at, Array.from({ length: 13 }, (_, k) => [lerp(3.6, 4.37, k / 12), e] as [number, number]), 0.003), 0.0075, M.gold));
      for (const y of [3.7, 3.96, 4.24]) s.add(rivet(M, st.at(y, a === PI / 2 ? b - 0.12 : a + 0.12, 0), 0.0135));
    }
    // 下口一圈
    const lo = new Shell({ prof: CHEST, phi0: PI / 2, phi1: (PI * 3) / 2, t: 0.03, sz: CSZ, rows: 6, seg: 24 });
    s.add(ringOn(lo, 3.575, PI / 2, PI - BW, 0.004, 0.01, M.gold, 16), ringOn(lo, 3.575, PI + BW, (PI * 3) / 2, 0.004, 0.01, M.gold, 16));
    still.add(s);

    // 背板：錾花的一扇，铰在它的右手边（-x）；底下拖一条长尾，穿到腰带里头
    const sh = new Shell({ prof: [[0.485, 3.61], [0.56, 3.74], [0.625, 3.98], [0.64, 4.2], [0.618, 4.375]], phi0: PI - BW, phi1: PI + BW, t: 0.024, sz: CSZ, rows: 28, seg: 36, wear: 0.55 });
    const tail = new Shell({ prof: [[0.462, 3.035], [0.468, 3.18], [0.482, 3.36], [0.5, 3.54], [0.525, 3.66]], phi0: PI - 0.4, phi1: PI + 0.4, t: 0.014, sz: 0.735, rows: 16, seg: 14, wear: 0.6, taper: (k) => (k < 0.2 ? 0.55 + 2.25 * k : 1) });
    const hp = sh.at(4.0, PI + BW, -0.012).p.setY(0);
    const door = new THREE.Group();
    door.position.copy(hp);
    torso.add(door);
    const din = new THREE.Group();
    din.position.copy(hp).negate();
    door.add(din);
    const b = new THREE.Group();
    b.add(new THREE.Mesh(sh.geo(), [M.chased, M.bzIn]), new THREE.Mesh(tail.geo(), [M.band, M.bzIn]));
    const rimK: [number, number][] = [];
    const E = BW - 0.05;
    for (let k = 0; k <= 10; k++) rimK.push([lerp(3.65, 4.34, k / 10), PI - E]);
    for (let k = 1; k <= 12; k++) rimK.push([4.34, lerp(PI - E, PI + E, k / 12)]);
    for (let k = 1; k <= 10; k++) rimK.push([lerp(4.34, 3.65, k / 10), PI + E]);
    for (let k = 1; k < 12; k++) rimK.push([3.65, lerp(PI + E, PI - E, k / 12)]);
    b.add(tube(new THREE.CatmullRomCurve3(rimK.map(([y, f]) => sh.at(y, f, 0.003).p), true, 'centripetal'), 0.0075, M.gold, true));
    // 当中一枚大如意，尾上一道脊
    const ruyi: [number, number][] = [[3.78, 0], [3.86, 0.1], [3.97, 0.3], [4.1, 0.34], [4.17, 0.2], [4.12, 0.08], [4.05, 0.14], [4.08, 0.0]];
    const half = (q: number) => ruyi.map(([y, f]) => sh.at(y, PI + q * f, 0.002).p);
    b.add(tube(new THREE.CatmullRomCurve3([...half(-1).slice(0, -1), sh.at(4.24, PI, 0.002).p, ...half(1).slice(0, -1).reverse()], true, 'centripetal'), 0.0085, M.gold, true));
    b.add(tube(curveOn(tail.at, [[3.08, PI], [3.3, PI], [3.6, PI]], 0.002), 0.006, M.gold));
    for (const f of [-0.78, -0.39, 0.39, 0.78]) for (const y of [3.7, 4.29]) b.add(rivet(M, sh.at(y, PI + f, 0), 0.0135));
    // 铰
    const g: THREE.BufferGeometry[] = [];
    for (const y of [3.72, 4.0, 4.28]) {
      const p = sh.at(y, PI + BW - 0.01, 0.006).p;
      g.push(new THREE.CylinderGeometry(0.016, 0.016, 0.11, 12).translate(p.x, p.y, p.z));
    }
    b.add(new THREE.Mesh(joined(g), M.gold));
    // 活的那一边：板上开两道长孔，看得见里头一根横闩，两头都压在板底下——是从里头扣住的
    const bolt = new THREE.Group();
    const dark: THREE.BufferGeometry[] = [];
    const bars: THREE.BufferGeometry[] = [];
    for (const y of [3.79, 4.24]) {
      const p = sh.at(y, PI - BW + 0.17, 0.002);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), p.n);
      const put = (o: THREE.BufferGeometry, z: number) => o.applyQuaternion(q).translate(p.p.x + p.n.x * z, p.p.y + p.n.y * z, p.p.z + p.n.z * z);
      dark.push(put(new THREE.PlaneGeometry(0.15, 0.058), 0.001));
      bars.push(put(new THREE.CylinderGeometry(0.0135, 0.0135, 0.15, 12).rotateZ(PI / 2), -0.002));
      const w = 0.079;
      const h = 0.032;
      bars.push(put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, z]) => V(x, z, 0)), true, 'catmullrom', 0.05), 48, 0.0052, 6, true), 0.002));
    }
    bolt.add(new THREE.Mesh(joined(dark), M.groove), new THREE.Mesh(joined(bars), M.goldDim));
    b.add(bolt);
    const gp = sh.at(4.03, PI - BW + 0.045, 0.012);
    weld(b, din, M);
    const hit = pad(new THREE.BoxGeometry(1.08, 0.86, 0.3), din, V(0, 3.99, -0.32));
    pad(new THREE.BoxGeometry(0.4, 0.6, 0.12), hit, V(0, -0.7, -0.03));
    const axis = V(0, 1, 0);
    // 板边漏出来的光：缝里一道亮的，两边框上晕开一点。只在开着一条缝的时候有
    const seam = leak(sh, PI - BW);
    torso.add(seam);
    back = {
      set: (k) => {
        door.rotation.y = 1.95 * k;
        const a = clamp01(k / 0.05) * (1 - clamp01((k - 0.12) / 0.3));
        seam.visible = a > 0.01;
        (seam.material as THREE.MeshBasicMaterial).opacity = a;
      },
      hit,
      grip: (k) => gp.p.clone().addScaledVector(gp.n, 0.03).sub(hp).applyAxisAngle(axis, 1.95 * k).add(hp),
    };
  }
  // 两扇胸扇各装在自己的铰上
  const chest = new THREE.Group();
  chest.position.set(0, 4.0, 0);
  torso.add(chest);
  const chestIn = new THREE.Group();
  chestIn.position.set(0, -4.0, 0);
  chest.add(chestIn);
  const hingeX = 0.6;
  const mkDoor = (s: 1 | -1) => {
    const sh = new Shell({ prof: CHEST_LO, phi0: s > 0 ? 0.012 : -PI / 2, phi1: s > 0 ? PI / 2 : -0.012, t: 0.03, sz: CSZ, rows: 30, seg: 32, wear: 0.45 });
    const door = new THREE.Group();
    door.position.set(s * hingeX, 0, 0);
    chestIn.add(door);
    const d = new THREE.Group();
    d.position.set(-s * hingeX, 0, 0);
    door.add(d);
    const shell = new THREE.Mesh(sh.geo(), [M.chased, M.bzIn]);
    const dragon = dragonDecal(shell, sh, s, M);
    d.add(shadowed(shell), dragon);
    // 合缝的金边、下沿的金边
    const ys: number[] = [];
    for (let k = 0; k <= 20; k++) ys.push(lerp(3.58, 4.38, k / 20));
    d.add(tube(curveOn(sh.at, ys.map((y) => [y, s * 0.03] as [number, number]), 0.003), 0.009, M.gold));
    d.add(ringOn(sh, 3.575, s > 0 ? 0.02 : -PI / 2, s > 0 ? PI / 2 : -0.02, 0.004, 0.01, M.gold, 24));
    for (const y of [3.72, 4.25]) d.add(rivet(M, sh.at(y, s * 1.2, 0), 0.016));
    fuseTrim(d, M.gold);
    return door;
  };
  const DL = mkDoor(1);
  const DR = mkDoor(-1);
  {
    const s = new THREE.Group();
    for (const y of [3.82, 4.22])
      for (const x of [-1, 1]) {
        const k = axle(M, 0.028, 0.12, 'y', true);
        k.position.set(x * (hingeX + 0.02), y, 0.0);
        s.add(k);
      }
    still.add(s);
  }

  // ---- 护心镜 ----
  const jing = buildJing(M);
  torso.add(jing.root);

  // ---- 胸腔：槽板、五个槽；槽板背后几根肋，肺就吊在里头 ----
  const slots = {} as Record<Organ, Slot>;
  const organs = {} as Record<Organ, THREE.Group>;
  const stash = {} as Record<Organ, THREE.Group>;
  {
    const cav = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.02, 48), M.dark);
    floor.scale.z = CSZ;
    floor.position.y = 3.58;
    cav.add(floor);
    // 槽板：錾花铜衬板，槽是挖下去的暗形，边上一道金；三排之间两道金隔板，像一只格架
    const board = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.86, 0.04, 2, 0.02), M.boneRelief);
    board.position.set(0, 4.0, -0.13);
    cav.add(board);
    const frame: THREE.BufferGeometry[] = [];
    for (const y of [4.147, 3.832]) frame.push(new RoundedBoxGeometry(0.98, 0.022, 0.06, 2, 0.008).translate(0, y, -0.092));
    for (const x of [-0.47, 0.47]) frame.push(new RoundedBoxGeometry(0.03, 0.84, 0.07, 2, 0.01).translate(x, 4.0, -0.09));
    cav.add(new THREE.Mesh(joined(frame), mats.gold));
    // 背后：脊柱、四对肋、一根挂肺的横梁
    const bones: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.04, 0.04, 0.84, 18).translate(0, 4.0, -0.185)];
    const golds: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 4; k++) {
      const y = 3.7 + k * 0.19;
      golds.push(new THREE.TorusGeometry(0.043, 0.008, 6, 24).rotateX(PI / 2).translate(0, y, -0.185));
      for (const x of [-1, 1])
        bones.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x * 0.03, y, -0.19), V(x * 0.2, y + 0.03, -0.265), V(x * 0.36, y - 0.01, -0.235), V(x * 0.46, y - 0.06, -0.15)]), 24, 0.0145, 8));
    }
    cav.add(new THREE.Mesh(joined(bones), M.bone), new THREE.Mesh(joined(golds), M.gold));
    still.add(cav);
    const lines: THREE.BufferGeometry[] = [];
    const shapeOf = (o: Organ) => (o === '心' ? heartShape() : organShape(o));
    for (const o of ORGANS) {
      const [x, y] = SLOT_AT[o];
      const glow = M.slot.clone();
      const sh = shapeOf(o);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16), glow);
      m.scale.setScalar(1.1);
      m.position.set(x, y, -0.108);
      torso.add(m);
      // 槽口一道暗金的沿，里头再压一道黑：看得出是凹下去的
      const pts = sh.getPoints(20).map((q) => V(q.x * 1.12, q.y * 1.12, 0));
      if (pts[0].distanceTo(pts.at(-1)!) < 1e-4) pts.pop();
      lines.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, o === '心' ? 'catmullrom' : 'centripetal', 0.12), 110, 0.0068, 6, true).translate(x, y, -0.103));
      const zone = pad(new THREE.BoxGeometry(o === '肺' ? 0.66 : o === '肾' ? 0.44 : o === '心' ? 0.24 : 0.34, o === '脾' || o === '心' ? 0.33 : 0.26, 0.14), torso, V(x, y, -0.04));
      slots[o] = { at: V(x, y, -0.085), glow, zone };
    }
    still.add(new THREE.Mesh(joined(lines), M.goldDim));
  }
  const hl = heartLantern(mats, M);
  for (const o of ORGANS) {
    organs[o] = o === '心' ? hl.root : buildOrgan(o, M.boxwood, M.gold);
    stash[o] = o === '心' ? heartLantern(mats, M).root : buildOrgan(o, M.boxwood, M.gold);
    organs[o].position.copy(slots[o].at);
    if (o === '心') organs[o].position.z = -0.03;
    torso.add(organs[o]);
  }
  legs.hook.add(stash['肾']);
  const lungHook = new THREE.Group();
  lungHook.position.set(0, 4.06, -0.265);
  lungHook.rotation.y = PI;
  lungHook.add(stash['肺']);
  torso.add(lungHook);
  jing.nest.add(stash['心']);

  const heartLight = new THREE.PointLight(0xffa050, 0, 2.2, 1.8);
  heartLight.position.set(0, 4.0, 0.3);
  torso.add(heartLight);

  // ---- 颈：一圈立领（肩甲上口收进来，两道绳箍，口上翻一线），领里是颈球，头在球上歪 ----
  {
    const c = new THREE.Group();
    const lathe = (pts: [number, number, number][], mat: THREE.Material) => {
      const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48);
      const col: number[] = [];
      for (let j = 0; j <= 48; j++) for (const [, , k] of pts) col.push(k, k, k);
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return new THREE.Mesh(g, mat);
    };
    c.add(lathe([[0.315, 4.635, 0.6], [0.29, 4.655, 1.2], [0.262, 4.664, 0.9], [0.24, 4.672, 0.5], [0.226, 4.69, 0.8], [0.217, 4.725, 1], [0.213, 4.765, 1], [0.217, 4.79, 1.3], [0.224, 4.804, 1.6], [0.22, 4.812, 1.6], [0.208, 4.806, 1], [0.2, 4.76, 0.5], [0.196, 4.66, 0.4]], M.limbChased));
    for (const [y, r, t] of [[4.667, 0.246, 0.011], [4.802, 0.223, 0.0075]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 56), mats.gold);
      ring.rotation.x = PI / 2;
      ring.position.y = y;
      c.add(ring);
    }
    c.add(lathe([[0.186, 4.66, 0.6], [0.176, 4.74, 0.7], [0.17, 4.78, 0.9], [0.166, 4.83, 0.9], [0.15, 4.87, 0.6]], M.limb));
    // 领上一圈小钉；前头两只挂护心镜的钩
    const pin = new THREE.SphereGeometry(0.0085, 10, 6);
    for (let j = 0; j < 14; j++) {
      const f = ((j + 0.5) / 14) * PI * 2;
      const p = new THREE.Mesh(pin, mats.gold);
      p.position.set(0.2165 * Math.sin(f), 4.742, 0.2165 * Math.cos(f));
      c.add(p);
    }
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0065, 7, 18).rotateY(s * 0.8), mats.gold);
      h.position.set(s * 0.162, 4.752, 0.176);
      c.add(h);
    }
    c.scale.z = 0.94;
    still.add(c);
  }

  // ---- 头：歪（z）里面套一个转、低（y、x） ----
  const head = new THREE.Group();
  head.position.y = 4.82;
  torso.add(head);
  const look = new THREE.Group();
  look.rotation.order = 'YXZ';
  head.add(look);
  {
    const s = new THREE.Group();
    s.add(new THREE.Mesh(headGeo(), M.scalp));
    // 耳：长垂的傀儡耳，贴在颊后
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(sx * 0.362, 0.4, -0.08);
      ear.rotation.y = sx * 0.35;
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), M.scalp);
      lobe.scale.set(0.034, 0.13, 0.068);
      const hole = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), M.groove);
      hole.scale.set(0.012, 0.06, 0.03);
      hole.position.set(sx * 0.026, 0.025, 0.006);
      ear.add(lobe, hole);
      s.add(ear);
    }
    brow.add(s);
  }
  look.add(shadowed(new THREE.Mesh(maskGeo(), M.facePair)));
  // 面板：脸是一块装上去的铜面板，边上一道凸起的框、一圈铆钉，铆死的
  {
    const f = new THREE.Group();
    const inset = 0.03;
    const loop: THREE.Vector3[] = [];
    const N = 160;
    const edgeAt = (t: number, k: number): [number, number] => {
      // 超椭圆沿参数域的边走（参数域是方的，面具的宽度由 maskHalfW 给）
      const c = Math.cos(t);
      const sn = Math.sin(t);
      const u = Math.sign(c) * Math.pow(Math.abs(c), 0.3);
      const fy = Math.min(BROW_TOP - 0.03, Math.sign(sn) * Math.pow(Math.abs(sn), 0.3) * (1 - k));
      return [u * (1 - k) * maskHalfW(fy), fy];
    };
    for (let i = 0; i < N; i++) {
      const [fx, fy] = edgeAt((i / N) * PI * 2, inset);
      loop.push(maskAt(fx, fy, 0.002).p);
    }
    f.add(tube(new THREE.CatmullRomCurve3(loop, true, 'centripetal'), 0.0085, M.trim, true));
    // 铆钉：框里面一圈，顶上那段藏在幞头里不放
    const rivet = new THREE.SphereGeometry(1, 12, 8, 0, PI * 2, 0, PI / 2);
    const R = 34;
    for (let i = 0; i < R; i++) {
      const t = (i / R) * PI * 2 + 0.05;
      const [fx, fy] = edgeAt(t, inset + 0.07);
      if (fy > BROW_TOP - 0.08) continue;
      const at = maskAt(fx, fy, 0.0);
      const r = new THREE.Mesh(rivet, M.goldDim);
      r.scale.set(0.0085, 0.006, 0.0085);
      r.position.copy(at.p);
      r.quaternion.setFromUnitVectors(V(0, 1, 0), at.n);
      f.add(r);
    }
    // 眉、眼线、嘴：刻出来的（暗槽），不描金
    for (const sgn of [-1, 1]) {
      const brow: [number, number][] = [];
      for (let k = 0; k <= 14; k++) {
        const ax = lerp(0.1, 0.78, k / 14);
        const bt = clamp01((ax - 0.05) / 0.85);
        brow.push([sgn * ax, 0.33 + 0.06 * Math.sin(PI * Math.pow(bt, 0.8))]);
      }
      f.add(tube(curveOn(maskAt, brow, 0.0), 0.0055, M.groove));
      const lid: [number, number][] = [];
      for (let k = 0; k <= 12; k++) {
        const ex = lerp(-1, 1, k / 12);
        lid.push([sgn * (EYE.x + ex * EYE.w), EYE.y + EYE.h * Math.sqrt(Math.max(0, 1 - ex * ex)) * (1 + 0.35 * ex) + 0.004]);
      }
      f.add(tube(curveOn(maskAt, lid, 0.0), 0.0045, M.groove));
    }
    const m: [number, number][] = [];
    for (let k = 0; k <= 8; k++) {
      const ax = lerp(-0.17, 0.17, k / 8);
      m.push([ax, -0.56 - 0.004 - 0.02 * (ax / 0.2) ** 2]);
    }
    f.add(tube(curveOn(maskAt, m, 0.0), 0.004, M.groove));
    brow.add(f);
  }
  // 玉眼（各一份材质：取心时一盏一盏暗下去；瞬目是一只眼）
  const eyes: THREE.Mesh[] = [];
  for (const s of [1, -1]) {
    const at = maskAt(s * EYE.x, EYE.y - 0.004, -0.004);
    const e = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), M.eye.clone());
    eyes.push(e);
    e.scale.set(EYE.w * MK.hw * 0.96, EYE.h * MK.hh * 1.3, 0.016);
    e.position.copy(at.p);
    e.quaternion.setFromUnitVectors(V(0, 0, 1), at.n);
    e.rotateZ(s * 0.12);
    look.add(e);
  }
  // 展脚幞头：帽裙箍在头上，帽盖（圆顶、后山、两只长翅）捏着翅尖扳得开；掀开是头顶的一只小铜碗，肝搁在里头
  const feet = {} as { L: THREE.Group; R: THREE.Group };
  const wingZones = {} as { L: THREE.Mesh; R: THREE.Mesh };
  const lid = new THREE.Group();
  /** 帽盖的铰：扳左翅时在右沿，扳右翅时在左沿 */
  const hinge = { L: new THREE.Object3D(), R: new THREE.Object3D() };
  hinge.L.position.set(-0.342, 0.668, -0.085);
  hinge.R.position.set(0.342, 0.668, -0.085);
  look.add(hinge.L, hinge.R);
  let socket!: THREE.Mesh;
  {
    const CZ = -0.085;
    const DZ = 0.37 / 0.345;
    const s = new THREE.Group();
    // 帽裙只围脑后和两鬓：正前方那一段比面甲的眼窝还靠外，做上去就从内眼角、眉心里戳出来，像多了两只黑窟窿
    const FACE = 0.95;
    const skirtM = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.34, 0.12, 40, 1, true, FACE, PI * 2 - FACE * 2), M.lacquer);
    skirtM.scale.z = DZ;
    skirtM.position.set(0, 0.6, CZ);
    s.add(skirtM);
    // 帽檐的金只绕脑后半圈：整圈的话从正面看是一道横过眉眼的金箍
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.014, 8, 48, PI * 1.2), mats.gold);
    rim.rotation.x = PI / 2;
    rim.rotation.z = PI * 0.9;
    rim.scale.y = DZ;
    rim.position.set(0, 0.545, CZ);
    s.add(rim);
    // 碗：口沿一圈金，里头衬暗红
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.334, 0.011, 8, 64).rotateX(PI / 2).scale(1, 1, DZ), M.gold);
    lip.position.set(0, 0.662, CZ);
    s.add(lip);
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0.0001, 0.47], [0.12, 0.475], [0.22, 0.51], [0.29, 0.57], [0.318, 0.64], [0.332, 0.664]].map(([x, y]) => new THREE.Vector2(x, y)), 56).scale(1, 1, DZ).translate(0, 0, CZ), M.velvetIn);
    s.add(bowl);
    // 碗底四只小爪托着肝
    for (const a of [0.8, 2.3, 3.9, 5.4]) {
      const claw = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(Math.sin(a) * 0.21, 0.515, CZ + Math.cos(a) * 0.22), V(Math.sin(a) * 0.16, 0.6, CZ + Math.cos(a) * 0.17), V(Math.sin(a) * 0.1, 0.585, CZ + Math.cos(a) * 0.1)), 10, 0.0075, 6), M.gold);
      s.add(claw);
    }
    brow.add(s);
    stash['肝'].position.set(0.005, 0.628, CZ + 0.02);
    stash['肝'].rotation.set(-1.02, 0, 0.06);
    look.add(stash['肝']);

    look.add(lid);
    const din = lid;
    const d = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, PI * 2, 0, PI / 2), M.lacquer);
    dome.scale.set(0.345, 0.31, 0.37);
    dome.position.set(0, 0.668, CZ);
    d.add(dome);
    const under = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 18, 0, PI * 2, 0, PI / 2), M.velvetIn);
    // 内衬是浅浅一层，后山、横梁、插座的底都藏在它上头
    under.scale.set(0.33, 0.1, 0.355);
    under.position.copy(dome.position);
    d.add(under);
    for (const r of [0.6, 0.28]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.33, 0.005, 6, 48).rotateX(PI / 2).scale(1, 1, DZ), M.goldDim);
      ring.position.set(0, 0.668 + 0.1 * Math.sqrt(1 - r * r) - 0.003, CZ);
      d.add(ring);
    }
    const lipIn = new THREE.Mesh(new THREE.TorusGeometry(0.338, 0.0085, 8, 64).rotateX(PI / 2).scale(1, 1, DZ), M.goldDim);
    lipIn.position.set(0, 0.672, CZ);
    d.add(lipIn);
    // 翅梢的蛋形头跟着头转，也常转到冷边上去：哑一档
    const tip = variant(M.goldDim, { roughness: 0.6 });
    // 后山、插翅的座都是平面，一掀开就有一面正对着冷边，亮成一块白：漆不上清漆，套口的金磨哑
    const dull = variant(M.lacquer, { clearcoat: 0, roughness: 1, specularIntensity: 0.06 });
    const dullGold = variant(M.goldDim, { color: 0x7d5526, roughness: 0.68 });
    // 后山：方的（圆角大了像一个发髻）
    const hill = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.3, 0.24, 3, 0.04), dull);
    hill.position.set(0, 0.95, -0.22);
    d.add(hill);
    const hillBand = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.03, 0.28, 2, 0.012), dullGold);
    hillBand.position.set(0, 0.83, -0.2);
    d.add(hillBand);
    // 插翅的座：后山后头一道横梁，两头各一只金的方套口；没插的那边看得见黑洞
    const beam = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.085, 0.08, 2, 0.015), dull);
    beam.position.set(0, 0.8, -0.35);
    d.add(beam);
    for (const x of [-1, 1]) {
      const cup = new THREE.Mesh(joined([-1, 1].map((k) => new THREE.BoxGeometry(0.075, 0.022, 0.13).translate(0, k * 0.055, 0)).concat([-1, 1].map((k) => new THREE.BoxGeometry(0.075, 0.132, 0.022).translate(0, 0, k * 0.054)))), dullGold);
      cup.position.set(x * 0.212, 0.8, -0.35);
      d.add(cup);
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), M.groove);
      hole.position.set(x * 0.2025, 0.8, -0.35);
      hole.rotation.y = (x * PI) / 2;
      d.add(hole);
    }
    weld(d, din, M);
    // 缺翅的那一整边都算：插孔在帽子后头，从前面看不见
    socket = pad(new THREE.BoxGeometry(0.95, 0.62, 0.6), din, V(-0.62, 0.7, -0.2));
    for (const [k, x] of [['L', 1], ['R', -1]] as const) {
      const f = new THREE.Group();
      f.position.set(x * 0.215, 0.8, -0.35);
      f.scale.x = x;
      din.add(f);
      const w = buildWing(M.gauze, mats.gold, tip);
      f.add(w);
      feet[k] = f;
      wingZones[k] = pad(new THREE.BoxGeometry(WING_L * 0.86, 0.3, 0.26), f, V(WING_L * 0.68, 0, 0));
    }
  }

  // ---- 两臂；左前臂裹着六片护臂 ----
  const L = buildArm(M, 1);
  const R = buildArm(M, -1);
  const fan = R.fan!;
  torso.add(L.root, R.root, L.seat, R.seat);
  const bracer = buildBracer(M);
  L.fore.add(bracer.root);
  stash['脾'].rotation.z = -0.06;
  bracer.nest.add(stash['脾']);
  // 脚下的浅槽里躺着的扇：合着、柄折回来，叠着的骨立着放
  const bedFan = new THREE.Group();
  {
    const f = buildFan(M);
    f.stow(1);
    weld(f.root, bedFan, M);
    const d = BED.b.clone().sub(BED.a);
    bedFan.position.copy(BED.a).addScaledVector(d, 0.158).setY(DISC_Y - 0.036);
    const y = d.normalize().negate();
    // 大骨朝上：嵌金的那一面露在外头
    bedFan.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(V(0, 1, 0)), y, V(0, 1, 0)));
    turn.add(bedFan);
  }

  // ---- 腰前的玉环：挂在带板右边，正连着裙门的搭扣 ----
  const sash = pull(M, 0.24, 0.092);
  {
    const at = belt.at(3.03, -0.46, 0.1);
    sash.root.position.copy(at.p);
    beltG.add(sash.root);
    const hook = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([belt.at(3.07, -0.46, 0.0).p, belt.at(3.085, -0.46, 0.06).p, at.p.clone().add(V(0, 0.012, 0))]), 14, 0.012, 7), M.gold);
    beltG.add(hook);
  }
  // 裙门上一只朱红绸结，带子的一头穿在玉环上：环一拉，结就抽开
  const KNOT = V(0.02, 2.775, 0.468);
  const bow = new THREE.Group();
  const cord = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1, 0.006).translate(0, -0.5, 0), M.silk);
  {
    const loops = [-1, 1].map((s) => new THREE.TorusGeometry(0.052, 0.0155, 8, 24).scale(1.25, 0.72, 0.6).translate(s * 0.066, 0.004, 0).rotateZ(s * 0.32));
    const tails = [-1, 1].map((s) => new THREE.BoxGeometry(0.03, 0.17, 0.007).translate(0, -0.09, 0).rotateZ(s * 0.3).translate(s * 0.008, 0, 0));
    bow.add(new THREE.Mesh(joined([...loops, ...tails, new THREE.SphereGeometry(0.026, 14, 10).scale(1, 1, 0.8)]), M.silk));
    sash.silk.add(bow, cord);
    sash.silk.traverse((m) => (m.userData.noShadow = true));
    torso.add(sash.silk);
  }

  // ---- 点区：手臂（点了说一句）、空着的右手 ----
  const armPads = (a: Arm) => [
    pad(new THREE.CylinderGeometry(0.3, 0.26, 1.1, 10), a.hum, V(0, -0.42, 0)),
    pad(new THREE.CylinderGeometry(0.26, 0.22, 0.8, 10), a.fore, V(0, -0.4, 0)),
    pad(new THREE.SphereGeometry(0.3, 12, 8), a.hand, V(0, -0.17, -0.04)),
  ];
  const armHits = { L: armPads(L), R: armPads(R) };
  const bowHit = pad(new THREE.SphereGeometry(0.17, 10, 8).scale(1, 1.1, 0.6), torso);
  const KNOT_HIT = KNOT.clone().add(V(0, -0.05, 0));
  const barEnds: Figure['barEnds'] = [pad(new THREE.SphereGeometry(0.19, 12, 8), bar, V(WING_L + 0.02, 0, 0)), pad(new THREE.SphereGeometry(0.14, 12, 8), bar, V(-0.05, 0, 0))];
  const handZone = pad(new THREE.SphereGeometry(0.32, 12, 8), R.hand, V(0, -0.17, -0.06));
  const faceHit = pad(new THREE.SphereGeometry(0.36, 14, 10), look, V(0, 0.32, 0.05));
  // 下巴、领口
  pad(new THREE.SphereGeometry(0.25, 12, 8), faceHit, V(0, -0.33, 0.04));
  // 帽盖照着圆顶的样子，掀开了也跟着走，不挡着碗
  const capHit = pad(new THREE.SphereGeometry(1, 16, 8, 0, PI * 2, 0, PI / 2).scale(0.37, 0.36, 0.4).translate(0, 0.66, -0.085), lid);
  pad(new THREE.BoxGeometry(0.42, 0.36, 0.3), capHit, V(0, 0.94, -0.24));
  const bowlHit = pad(new THREE.CylinderGeometry(0.34, 0.3, 0.16, 20).scale(1, 1, 1.07), look, V(0, 0.59, -0.085));
  const flute = pad(new THREE.BoxGeometry(0.34, 0.34, 1.1), L.hand, V(0, -0.2, 0.14));
  const beltHit = pad(new THREE.CylinderGeometry(0.52, 0.52, 0.24, 24).scale(1, 1, 0.8), torso, V(0, 3.07, 0));
  const tailHit = pad(new THREE.CylinderGeometry(0.52, 1.0, 1.95, 20, 1, true, Math.PI * 0.6, Math.PI * 0.8).scale(1, 1, 0.84), torso, V(0, 1.95, 0));
  const solid = [
    pad(new THREE.CylinderGeometry(0.44, 0.4, 1.55, 16).scale(1, 1, 0.62), torso, V(0, 3.88, 0)),
    pad(new THREE.CylinderGeometry(0.46, 0.94, 2.1, 16).scale(1, 1, 0.84), torso, V(0, 1.95, 0)),
    pad(new THREE.SphereGeometry(0.28, 12, 8), look, V(0, 0.33, -0.05)),
  ];
  const doorHit = new THREE.Group();
  torso.add(doorHit);
  for (const x of [-1, 1]) pad(new THREE.BoxGeometry(0.5, 0.86, 0.4), doorHit, V(x * 0.86, 3.98, 0.18));

  // ---- 错金线三节 ----
  root.updateMatrixWorld(true);
  const segs = [new Seg(), new Seg(), new Seg()];
  {
    // 第一节：帽檐左侧 → 头左侧 → 颈 → 左肩
    const C = V(0, 0.5, -0.08);
    const E = V(0.318, 0.475, 0.335);
    const cranPt = (th: number, a: number) => {
      const dir = V(Math.sin(th) * Math.sin(a), Math.cos(th), Math.sin(th) * Math.cos(a));
      return V(C.x + E.x * dir.x, C.y + E.y * dir.y, C.z + E.z * dir.z);
    };
    segs[0].piece(look, [cranPt(1.36, 1.95), cranPt(1.6, 1.6), cranPt(1.95, 1.2), cranPt(2.35, 0.75), V(0.12, 0.03, 0.12)]);
    segs[0].piece(torso, [V(0.15, 4.78, 0.15), V(0.18, 4.72, 0.15), V(0.22, 4.68, 0.15)]);
    segs[0].on(torso, yoke.at, [[4.64, 1.0], [4.61, 1.15], [4.6, 1.2]]);
    // 第二节：左肩 → 横过肩甲 → 右肩（护心镜底下穿过去）
    segs[1].on(torso, yoke.at, [[4.6, 1.2], [4.5, 0.85], [4.45, 0.4], [4.44, 0.0], [4.45, -0.4], [4.5, -0.85], [4.6, -1.2]]);
    // 第三节：右肩 → 右臂外侧 → 腕 → 手板 → 扇轴（R 的局部是镜像的：外侧 phi = π/2）
    segs[2].piece(R.hum, [V(0.15, -0.06, 0.255), V(0.2, -0.2, 0.17), V(0.219, -0.34, 0.105), V(0.228, -0.475, 0.098)]);
    segs[2].on(R.hum, R.clasp.at, [[-0.515, PI / 2 - 0.4], [-0.57, PI / 2 - 0.38], [-0.62, PI / 2 - 0.36]], 0.01);
    segs[2].on(R.hum, R.up.at, [[-0.64, PI / 2 - 0.36], [-0.7, PI / 2 - 0.33], [-0.76, PI / 2 - 0.3]], 0.012);
    segs[2].on(R.fore, R.foreSh.at, [[-0.19, PI / 2 - 0.5], [-0.33, PI / 2 - 0.45], [-0.5, PI / 2 - 0.4]], 0.008);
    segs[2].on(R.fore, R.cuff.at, [[-0.535, PI / 2 - 0.4], [-0.58, PI / 2 - 0.39], [-0.66, PI / 2 - 0.38], [-0.745, PI / 2 - 0.36]], 0.01);
    segs[2].piece(R.hand, [V(0.078, -0.04, 0.03), V(0.082, -0.1, 0.02), V(0.078, -0.17, 0.0)]);
  }

  for (const s of segs) s.fuse();
  weld(still, torso, M);
  weld(brow, look, M);

  // ---- 剪影用的部位标记 ----
  const parts: Figure['parts'] = { head: [], LA: [], RA: [], fan: [], body: [] };
  const tag = (o: THREE.Object3D, k: keyof Figure['parts']) =>
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.userData.part = k;
    });
  tag(root, 'body');
  tag(head, 'head');
  tag(L.root, 'LA');
  tag(R.root, 'RA');
  tag(fan.root, 'fan');
  // 拿走的、藏着的、张开才用的都不进剪影
  for (const o of [bar, bedFan, ...robe.slice(1).map((r) => r.g), ...Object.values(stash)]) o.traverse((m) => (m.userData.spare = true));
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material;
    if (mat && !Array.isArray(mat) && (mat as THREE.MeshBasicMaterial).visible === false) return;
    if (mesh.userData.noShadow || mesh.userData.spare) return;
    parts[mesh.userData.part as keyof Figure['parts']].push(mesh);
  });

  shadowed(root);
  // 线、点区不投影
  for (const s of segs) for (const m of s.meshes) m.castShadow = false;
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.isMesh && (mesh.userData.noShadow || (mesh.material as THREE.MeshBasicMaterial).visible === false)) mesh.castShadow = mesh.receiveShadow = false;
  });
  // 它活过来以后一直在喘气、转头，影子每帧重画：金线、小钉、槽里的绒不投影，影子里也看不出来。帽翅的梢头、扇子的轴头除外
  const thin = new Set<THREE.Material>([M.gold, M.goldDim, M.seam, M.wire, M.groove, M.velvet, M.velvetIn, M.trim, M.lining, M.enamel, M.jade, ...ORGANS.map((o) => slots[o].glow), ...eyes.map((e) => e.material as THREE.Material)]);
  const keep = [feet.L, feet.R, fan.root];
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !(thin.has(mesh.material) || mesh.userData.thin)) return;
    for (let o: THREE.Object3D | null = mesh.material === M.gold ? null : mesh; o; o = o.parent) if (keep.includes(o as THREE.Group)) return;
    mesh.castShadow = false;
  });
  // 铜人是圆柱、球面：纯金属在点光下只剩一条高光，多反一点屋里的环境
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData.noShadow) envScale(mesh, 1.5);
  });

  sash.rest = sash.root.position.y;
  const from = V(0, 0, 0);
  const end = V(0, 0, 0);
  const tip = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.12);
  const flat = new THREE.Quaternion();
  const hang = () => {
    ride(bow, KNOT, tip);
    ride(bowHit, KNOT_HIT, flat);
    sash.root.rotation.z = sash.sway;
    sash.root.position.y = sash.rest - sash.tug;
    // 带子：一头在环上，一头在结上；结抽开了，那一头落下来，垂在环边
    sash.root.updateMatrix();
    from.set(0.03, -0.075, -0.02).applyMatrix4(sash.root.matrix);
    end.set(from.x + 0.05 + 0.3 * sash.sway, from.y - 0.3, from.z).lerp(bow.position, 1 - ss(0.75, 1, sash.loose)).sub(from);
    cord.position.copy(from);
    cord.scale.y = end.length();
    cord.quaternion.setFromUnitVectors(V(0, -1, 0), end.normalize());
    bow.visible = sash.loose < 0.98;
    bow.scale.set(1 - 0.75 * sash.loose, 1 - 0.55 * sash.loose, 1);
  };
  const fanTo = (at: FanAt) => {
    const f = fan.root;
    if (at === 'hand') {
      R.hand.add(f);
      f.position.set(0, -0.24, -0.22);
      f.rotation.set(-0.4, 0, 0);
      fan.stow(0);
    } else {
      torso.add(f);
      // 梢朝上，斜插在后领口右边
      f.position.set(-0.2, 4.66, -0.235);
      f.rotation.set(0.2, 0, PI + 0.24);
      fan.stow(1);
    }
  };
  fanTo('hand');

  return {
    root, turn, torso, head, look,
    arms: { L, R },
    segs,
    doors: { L: DL, R: DR },
    chest, slots, organs, stash,
    heartGlow: hl.glow,
    heartLight, eyes, skirt, sash, hang, legs, bedFan,
    belt: {
      set: (k) => {
        beltG.position.y = -0.055 * k;
        beltG.rotation.x = 0.05 * k;
        beltG.scale.set(1 + 0.03 * k, 1, 1 + 0.03 * k);
        // 带头：绷着是横的，松了垂下来
        tails.forEach((t, i) => (t.rotation.z = (i ? 1 : -1) * 1.2 * k));
      },
    },
    bar, back,
    cap: {
      hinge,
      set: (k, side = -1) => {
        const a = side * CAP_OPEN * k;
        const p = hinge[side > 0 ? 'L' : 'R'].position;
        lid.rotation.z = a;
        lid.position.set(p.x - (p.x * Math.cos(a) - p.y * Math.sin(a)), p.y - (p.x * Math.sin(a) + p.y * Math.cos(a)), 0);
      },
    },
    feet, wingZones, socket, bracer, jing, fanTo, handZone, armHits, bowHit, barEnds, faceHit, capHit, bowlHit, doorHit, beltHit, tailHit, flute, solid, parts,
    apply(a) {
      head.rotation.z = a.head;
      L.swing.rotation.z = a.LA;
      R.swing.rotation.z = a.RA;
      fan.set(a.fan);
    },
    setDoors(k: number) {
      const a = 1.85 * k;
      DL.rotation.y = a;
      DR.rotation.y = -a;
    },
    setRobe(k: number) {
      shut.visible = k < 1e-3;
      robe.forEach((r, i) => {
        if (i) r.g.visible = !shut.visible;
        r.g.quaternion.setFromAxisAngle(r.axis, -0.55 * k);
      });
    },
    M,
  };
}
