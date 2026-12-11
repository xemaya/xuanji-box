import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { canvasTex } from '../mats';

/**
 * 第六关自己的一处位置：书斋北侧（-Z），书案后方靠北墙（WORLD「书斋里有什么」）。
 * 钟磬架立在地上，候气案摆在架前，小几在架脚右前方。架后不补墙：书斋四壁那一圈失焦的书房画（room.ts）
 * 就是背景，和第一关同一个房间、同一种纵深（G3 美术评审：补的平墙像空舞台）。脚下补一片暗的方砖地，
 * 斜阳的光斑、钟架的影子落在上面，边上渐隐进房间本来的黑地。
 *
 * 方位照 WORLD：-Z 北、+X 西。午后太阳在西南，光从西窗（+X 一侧、比钟架偏南）进来，往东北走，落在北墙上。
 * 第一至第五关里这一整套都不显示（G1 条件 3：北墙在匣子正后方，不许抢第一关的画面）。
 */
export const FLOOR = -9;
/** 钟磬架脚下的中心 */
export const RACK = new THREE.Vector3(0, FLOOR, -34);
/** 候气案（地面中心） */
export const QI = new THREE.Vector3(0.4, FLOOR, -27.4);
/** 小几（地面中心），在架脚右边 */
export const JI = new THREE.Vector3(8.4, FLOOR, -30.6);
/** 北边（原来补墙的地方；现在只用来摆地面） */
const WALL_Z = -38;

/**
 * 斜阳：未初 → 未末。窗在 +X（西）、偏南。光斑罩住整架钟磬（ART 三·4：画面最亮的是主角器物），
 * 窗棂的影子落在钟上、地上。结局时落点往东（-X）移开，钟回到暗里。
 */
const SUN_FROM0 = new THREE.Vector3(34, 12, -14);
const SUN_FROM1 = new THREE.Vector3(40, 6, -8);
const SUN_AT0 = new THREE.Vector3(-1.5, -2.4, -34);
const SUN_AT1 = new THREE.Vector3(-16, -4.5, -34);

/** 方砖地：一尺见方的砖，缝里积灰 */
function brickCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const n = 4;
  const s = 512 / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const v = 46 + Math.random() * 14;
      g.fillStyle = `rgb(${v + 4},${v},${v - 6})`;
      g.fillRect(i * s, j * s, s, s);
      for (let k = 0; k < 40; k++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '120,110,95'},${0.03 + Math.random() * 0.04})`;
        g.fillRect(i * s + Math.random() * s, j * s + Math.random() * s, 6 + Math.random() * 24, 3 + Math.random() * 10);
      }
    }
  g.strokeStyle = 'rgba(12,10,8,0.9)';
  g.lineWidth = 5;
  for (let i = 0; i <= n; i++) {
    g.beginPath();
    g.moveTo(i * s, 0);
    g.lineTo(i * s, 512);
    g.moveTo(0, i * s);
    g.lineTo(512, i * s);
    g.stroke();
  }
  return c;
}

/** 窗棂的影子：直棂窗，五根棂条，上下两道横档 */
function latticeCookie(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff';
  g.fillRect(40, 30, 176, 196);
  g.fillStyle = '#000';
  for (let i = 1; i <= 6; i++) g.fillRect(40 + i * 25 - 3, 30, 7, 196);
  g.fillRect(40, 86, 176, 8);
  g.fillRect(40, 170, 176, 8);
  const blur = document.createElement('canvas');
  blur.width = blur.height = 256;
  const b = blur.getContext('2d')!;
  b.filter = 'blur(4px)';
  b.drawImage(c, 0, 0);
  return canvasTex(blur);
}

export interface Station6 {
  root: THREE.Group;
  sun: THREE.SpotLight;
  /** 冷色轮廓光（钟架后上方） */
  sky: THREE.DirectionalLight;
  /** 主光：镜头左前方一盏暖的补光，给铜一道亮边 */
  kick: THREE.PointLight;
  /** 斜阳里看得见的那道光（加色锥） */
  shaft: THREE.Group;
  /** 0 = 关（别的关里），1 = 第六关的午后 */
  setOn(k: number): void;
  /** 0 = 未初，1 = 未末：太阳往西、往低，落点从钟架上往东移开，颜色更暖 */
  setHour(t: number): void;
  /** 斜阳这会儿从哪来、落在哪（灰飞在光里亮，要知道光柱在哪） */
  sunFrom: THREE.Vector3;
  sunAt: THREE.Vector3;
  /**
   * 第八关夜里（只由 ctx.l6.night8() 调，l8_start 以后）：关掉本关自己还管着的午后那几盏灯——天光、冷补光、kick、案灯、编钟补光。
   * 斜阳 sun 和光柱 shaft 不碰（第七关以后归后面的关管）；钟架、候气案的模型照样露着
   */
  night8(): void;
}

export function buildStation6(ctx: Ctx): Station6 {
  const { stage, mats } = ctx;
  const root = new THREE.Group();
  stage.scene.add(root);

  // ---- 地：方砖
  const floorTex = canvasTex(brickCanvas());
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  // 方砖一尺多见方（一张贴图四块砖 ≈ 14 单位）
  floorTex.repeat.set(3.6, 2.3);
  // 边上渐隐：四周透明，接进房间本来的黑地，看不出一块板的边
  const fade = document.createElement('canvas');
  fade.width = fade.height = 256;
  {
    const g = fade.getContext('2d')!;
    const gr = g.createRadialGradient(128, 128, 40, 128, 128, 128);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(0.7, '#888');
    gr.addColorStop(1, '#000');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
  }
  // 砖色偏暖一点、亮度不变：曝光提上去以后（G5 关口），灰砖铺满半张画面，整张褪成灰白（小几那张饱和度出了第一关的范围）
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 32),
    new THREE.MeshStandardMaterial({ map: floorTex, alphaMap: new THREE.CanvasTexture(fade), transparent: true, depthWrite: false, color: new THREE.Color(0.225, 0.185, 0.155), roughness: 0.9 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR + 0.005, WALL_Z + 16);
  floor.receiveShadow = true;
  root.add(floor);

  // ---- 东北那一角压暗：书斋四壁那圈画里，入关机位的右上方正好是一架亮着的浑仪（读起来就是第二关的大浑仪），
  // 抢画面（WORLD：入关、结局的机位里不该看到别关的主器物抢画面）。午后西窗的光照不到东北角，
  // 在画前面罩一层边缘很软的暗影，像屋角背光。只在第六关开始以后显示（跟着 root），前面几关的画面不受影响。
  {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d')!;
    const img = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const u = Math.abs(x / 255 - 0.5) * 2;
        const v = Math.abs(y / 255 - 0.5) * 2;
        const k = (1 - Math.min(1, u) ** 2.2) * (1 - Math.min(1, v) ** 3);
        const i = (y * 256 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(255 * Math.max(0, k));
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    const shade = new THREE.Mesh(
      // 画是 room.ts 那圈半径 46 的圆筒；θ 2.45 … 3.05 罩住浑仪和它下面那张案
      new THREE.CylinderGeometry(45.6, 45.6, 34, 24, 1, true, 2.45, 0.6),
      new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: 0.86, depthWrite: false, fog: false, side: THREE.BackSide }),
    );
    shade.position.y = 0;
    shade.renderOrder = -1;
    root.add(shade);
  }

  // ---- 斜阳：西窗进来的一束，窗棂的影子落在北墙和钟架上
  const sun = new THREE.SpotLight(0xffc27a, 0, 0, 0.26, 0.6, 0);
  sun.map = latticeCookie();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.camera.near = 8;
  sun.shadow.camera.far = 90;
  root.add(sun, sun.target);
  // 冷的轮廓光：从钟架后上方、偏西打过来，给铜一道冷边（第一关的月光在这一关的替身）
  const sky = new THREE.DirectionalLight(0x9fb2d6, 0);
  sky.position.set(-14, 12, -52);
  sky.target.position.set(0, -4, -34);
  root.add(sky, sky.target);
  // 冷的前补光：天光从屋里另一侧的窗进来，铜的暗面发一点冷（G5 美术第四轮：全关几乎全是暖光，没有第一关的暖烛冷月；玩家机位只有第一关一半亮）
  const cool = new THREE.DirectionalLight(0x9fb4d8, 0);
  cool.position.set(12, 18, -6);
  cool.target.position.set(-2, -4, -34);
  root.add(cool, cool.target);
  const kick = new THREE.PointLight(0xffd2a0, 0, 16, 2);
  kick.position.set(-7, 2.5, -22);
  root.add(kick);
  // 编钟一盏局部补光（斜阳落在钟前地上、反上来的那点光）：灯在钟和候气案之间、贴近地面，朝上照钟。
  // 铜只在高光里亮：镜头在上方，灯得在下方对称的位置，钟面的反光才进镜头（和黄钟管那盏一个道理；和钟一样高时几乎不起作用）。
  // 候气案在灯的后上方，出了锥；墙在钟后面，平方衰减下只沾一点（主 session：玩家机位里编钟要是最亮的东西，不要整屋打亮）
  const bellKey = new THREE.SpotLight(0xffd8a8, 0, 16, 0.9, 0.85, 2);
  bellKey.position.set(RACK.x - 2.3, FLOOR + 2.6, RACK.z + 1.9);
  bellKey.target.position.set(RACK.x - 2.3, FLOOR + 5.8, RACK.z);
  root.add(bellKey, bellKey.target);
  // 小几上方一盏很弱的暖光：几在斜阳外，木牍要读得清，漆面要有一点光泽（ART 三·4：给器物加局部补光，不压全场）
  const jiLamp = new THREE.PointLight(0xffa860, 0, 7, 2);
  jiLamp.position.set(JI.x - 1.2, FLOOR + 6.5, JI.z + 1.6);
  root.add(jiLamp);

  // 光柱：几层套着的加色锥，中间亮、边上虚（照第四关结局的做法）
  const shaft = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgb(0,0,0)');
    gr.addColorStop(0.3, 'rgb(60,60,60)');
    gr.addColorStop(0.85, 'rgb(150,150,150)');
    gr.addColorStop(1, 'rgb(40,40,40)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 128);
    // 软边：锥面越是侧着对镜头越淡（视线和法线的夹角），看不出锥面的边；
    // 原来是四棱锥 + 匀的透明度，结局太阳偏低、光柱横过钟前面时成了一条带硬边的灰带（G3 第四轮评审）
    const mat = new THREE.ShaderMaterial({
      uniforms: { alphaMap: { value: new THREE.CanvasTexture(c) }, color: { value: new THREE.Color(1.0, 0.62, 0.3) }, opacity: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D alphaMap; uniform vec3 color; uniform float opacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float a = texture2D(alphaMap, vUv).r * opacity * f * f;
          gl_FragColor = vec4(color * a, a); }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Group();
    for (const k of [1, 0.7, 0.45]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(2.6 * k, 0.9 * k, 1, 20, 1, true), mat);
      cone.renderOrder = 6;
      m.add(cone);
    }
    root.add(m);
    return m;
  })();
  const shaftMat = (shaft.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;

  const sunFrom = SUN_FROM0.clone();
  const sunAt = SUN_AT0.clone();
  let on = 0;
  let hour = 0;
  const apply = () => {
    sunFrom.lerpVectors(SUN_FROM0, SUN_FROM1, hour);
    sunAt.lerpVectors(SUN_AT0, SUN_AT1, hour);
    sun.position.copy(sunFrom);
    sun.target.position.copy(sunAt);
    // 越晚越暖、越暗一点
    sun.color.setRGB(1, 0.76 - 0.14 * hour, 0.48 - 0.16 * hour);
    // G5 关口：玩家机位只有第一关一半亮，午后比夜里还暗说不过去。斜阳是主光，先提它（×1.25），整体再由本关的曝光抬（level6 begin）
    sun.intensity = on * (30 - 11.25 * hour);
    sky.intensity = on * 4.5;
    // 这盏点光离候气案 12、离编钟 15（量程 16），照亮的几乎只有案子：调弱，编钟靠自己的环境反射亮（bells6 BELL_ENV）
    // 曝光提到 1.5 以后（G5 关口）再降一档：近看候气案时，转开的铜盖亮部出了第一关的范围
    kick.intensity = on * 200;
    cool.intensity = on * 1.3;
    jiLamp.intensity = on * 30;
    // 它是斜阳从地上反上来的光：斜阳移开、变暗，它跟着暗（结局时钟回到暗里）
    bellKey.intensity = on * 520 * (1 - 0.375 * hour);
    // 光柱从窗那头（粗、淡）落到墙上（细、亮）
    const len = sunFrom.distanceTo(sunAt) * 0.92;
    const dir = sunFrom.clone().sub(sunAt).normalize();
    shaft.position.copy(sunAt).addScaledVector(dir, len / 2 + 1);
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    shaft.scale.set(1, len, 1);
    // 双面、乘了侧角衰减，整体比原来暗一截：底数提上去，结局太阳低了再淡一点
    shaftMat.uniforms.opacity.value = on * 0.09 * (1 - 0.4 * hour);
    shaft.visible = sun.visible = sky.visible = kick.visible = jiLamp.visible = cool.visible = on > 0.01;
  };
  apply();
  return {
    root,
    sun,
    sky,
    kick,
    shaft,
    sunFrom,
    sunAt,
    setOn(k: number) {
      on = k;
      apply();
    },
    setHour(t: number) {
      hour = t;
      apply();
    },
    night8() {
      for (const l of [sky, cool, kick, jiLamp, bellKey]) {
        l.intensity = 0;
        l.visible = false;
      }
    },
  };
}
