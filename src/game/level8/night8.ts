import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ease, tween, wait } from '../../engine/tween';
import { goHome } from '../ctx';
import { padMat } from '../repair';
import { closing } from '../passage';
import { SCREEN } from '../level7/station7';
import type { Env8, Night8 } from './env8';
import { L8_FLAG as F } from './logic';
import { dressScreen } from './screen8';
import { useL8Tex } from './tex8';
import { glowTex } from './works8';

/** 夜里的书斋：前几关的灯收掉，漆屏、蜡烛摆成夜里的样子；末了点亮案头那支烛 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const CANDLE = V(-3.55, 0, 2.05);

export function buildNight8(env: Env8): Night8 {
  const { ctx, room, root, moon, has, busy } = env;
  const { stage, input, sfx, hud, rig } = ctx;
  const handle = ctx.l7!.figure!();
  let candle: THREE.Group | null = null;
  const candleHit = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 3.2, 12), padMat());
  root.add(candleHit);
  candleHit.position.copy(CANDLE).add(V(0, 1.6, 0));
  // 书斋那几支烛的火苗亮过泛光阈值，这支离镜头近，会显出一个方块：火苗压到阈值以下，另叠一团圆的软光晕
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb468, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  // 匣子靠烛那一侧的暖补光：点烛以后匣面看得出暖色渐变
  const warm = new THREE.SpotLight(0xffa860, 0, 14, 0.75, 0.9, 1.6);
  warm.target.position.set(0.2, 1.6, 0.8);
  // 从烛那边、略靠镜头一侧打向匣子的东南角
  warm.position.set(CANDLE.x + 0.4, 2.6, CANDLE.z + 1.0);
  root.add(warm, warm.target);
  /** 火苗画一个水滴：外焰橙、内芯白黄、底下一点蓝，尖朝上。画布 1:2，底在下五分之一处，压在烛芯上 */
  const tearTex = () => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d')!;
    const drop = (sx: number, sy: number) => {
      g.save();
      g.translate(32, 100);
      g.scale(sx, sy);
      g.translate(-32, -100);
      g.beginPath();
      g.moveTo(32, 14);
      g.bezierCurveTo(38, 40, 46, 66, 45, 90);
      g.arc(32, 92, 13, 0, Math.PI);
      g.bezierCurveTo(18, 66, 26, 40, 32, 14);
      g.closePath();
      g.restore();
    };
    g.filter = 'blur(3px)';
    let gr = g.createLinearGradient(0, 14, 0, 106);
    gr.addColorStop(0, 'rgba(255,110,30,0)');
    gr.addColorStop(0.35, 'rgba(255,140,45,0.7)');
    gr.addColorStop(1, 'rgba(255,175,80,0.95)');
    g.fillStyle = gr;
    drop(1, 1);
    g.fill();
    g.filter = 'blur(2px)';
    gr = g.createLinearGradient(0, 40, 0, 104);
    gr.addColorStop(0, 'rgba(255,230,160,0.5)');
    gr.addColorStop(0.5, 'rgba(255,246,215,0.9)');
    gr.addColorStop(1, 'rgba(255,240,200,0.75)');
    g.fillStyle = gr;
    drop(0.42, 0.55);
    g.fill();
    g.filter = 'blur(2px)';
    g.fillStyle = 'rgba(110,150,255,0.55)';
    g.beginPath();
    g.ellipse(32, 103, 7, 4, 0, 0, Math.PI * 2);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const makeCandle = () => {
    if (candle) return;
    candle = room.addCandle(CANDLE.x, CANDLE.z, 1.25, 30);
    const stick = candle.children[0] as THREE.Mesh;
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.36, 0.26, 0.16), metalness: 0.85, roughness: 0.42 });
    useL8Tex(m, 'l8_zhutai', { repeat: [1, 2], bump: 0.4 });
    stick.material = m;
    const flame = candle.children.find((o) => (o as THREE.Sprite).isSprite) as THREE.Sprite | undefined;
    if (!flame) return;
    flame.material = flame.material.clone();
    flame.material.color.setRGB(1.4, 1.18, 0.9);
    flame.material.map = tearTex();
    // 烛光就在蜡头上面一点：蜡压暗一档，火苗的形状才读得出
    const wax = candle.children.find((o) => (o as THREE.Mesh).geometry?.type === 'CylinderGeometry') as THREE.Mesh | undefined;
    if (wax) (wax.material as THREE.MeshStandardMaterial).color.setRGB(0.5, 0.45, 0.37);
    flame.add(halo);
  };
  const lacquer = dressScreen(root, ctx.mats);

  /** 每支蜡加烛芯、顶上一小汪凹下去的旧蜡、几道蜡泪；没点的收掉暖色自发光。认蜡用 room.ts 里那根蜡的尺寸 */
  const dressed: THREE.Mesh[] = [];
  const dressCandles = () => {
    if (dressed.length) return;
    stage.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const gp = (m.geometry as THREE.CylinderGeometry | undefined)?.parameters;
      if (m.isMesh && gp && m.geometry.type === 'CylinderGeometry' && gp.radiusTop === 0.1 && gp.radiusBottom === 0.11 && gp.height === 0.8) dressed.push(m);
    });
    const wickMat = new THREE.MeshStandardMaterial({ color: 0x17110c, roughness: 1 });
    const poolMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.45, 0.37), roughness: 0.95 });
    dressed.forEach((w, n) => {
      const wax = w.material as THREE.MeshStandardMaterial;
      wax.roughness = 0.82;
      // 没点的蜡在月光里会爆成一截白（案上那两支离镜头近）
      wax.color.multiplyScalar(0.55);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.006, 16), poolMat);
      pool.position.y = 0.398;
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.009, 0.1, 6), wickMat);
      wick.position.set(0.004, 0.445, 0);
      wick.rotation.z = 0.25;
      w.add(pool, wick);
      const drips: [number, number][] = [
        [0.7 + n, 0.17],
        [2.6 + n, 0.3],
        [4.5 + n, 0.11],
      ];
      // 三道蜡泪并成一件，十来支蜡省下六七十次绘制
      const runs = drips.flatMap(([a, len]) => [
        new THREE.CapsuleGeometry(0.016, len, 3, 6).translate(Math.cos(a) * 0.101, 0.4 - len / 2 - 0.012, Math.sin(a) * 0.101),
        new THREE.SphereGeometry(0.028, 8, 6).scale(1, 0.55, 1).translate(Math.cos(a) * 0.088, 0.398, Math.sin(a) * 0.088),
      ]);
      w.add(new THREE.Mesh(mergeGeometries(runs)!, wax));
    });
  };
  /** 漆屏的银片：第七关每一帧都按它的状态重设颜色，本关每一帧在它后面再压一遍 */
  const silver: { mat: THREE.MeshStandardMaterial; env: number }[] = [];

  // 漆屏上的一道月光：斜着看漆面黑、反光少，这么亮才看得出螺钿边和银片
  const screenMoon = new THREE.SpotLight(0xa8c0ee, 60, 30, 0.36, 0.8, 1.2);
  screenMoon.position.copy(SCREEN.c).addScaledVector(SCREEN.n, 13).add(V(0, 7, 0)).addScaledVector(SCREEN.r, -4);
  screenMoon.target.position.copy(SCREEN.c).add(V(0, 1.2, 0));
  root.add(screenMoon, screenMoon.target);
  // 匣子身上的一处暖光，从书架那几支还亮着的烛的方向来；点烛以后让给案头那支
  const farWarm = new THREE.SpotLight(0xffb070, 0, 34, 0.34, 1, 1.3);
  farWarm.position.set(-8, 7.5, -7);
  farWarm.target.position.set(0, 1.8, 0);
  root.add(farWarm, farWarm.target);
  // 眼前这一面的一盏暖灯：跟着镜头走，底座朝着人的那一面总看得清。不投影，影子不用重画
  const side = new THREE.SpotLight(0xffc48a, 0, 16, 0.5, 0.9, 1.4);
  side.position.set(0, 4, 8);
  side.target.position.set(0, 1.2, 0);
  root.add(side, side.target);
  let sideK = 0;
  // 匣子升着的时候这盏压暗，让错金线自己亮
  const WANT = (id: string) => (id === 'sheng8' ? 0.45 : 1);
  const to = V(0, 0, 0);
  stage.onUpdate((dt) => {
    if (!root.visible) return;
    const id = rig.current.id;
    const at = (id === 'xia8' || id.startsWith('zuo_') || id.startsWith('jiao_') || id === 'tian8' || id === 'suo8' || id === 'sheng8') && !has(F.finale);
    sideK += ((at ? WANT(id) : 0) - sideK) * Math.min(1, dt * 3);
    side.intensity = 34 * sideK;
    if (!at) return;
    const c = stage.camera.position;
    const a = Math.atan2(c.x, c.z) - 0.5;
    to.set(Math.sin(a) * 6.6, 5.2, Math.cos(a) * 6.6);
    side.position.lerp(to, Math.min(1, dt * 4));
  });
  stage.onUpdate(() => {
    if (!root.visible) return;
    for (const { mat, env: e } of silver) {
      mat.color.setRGB(0.012, 0.013, 0.015);
      mat.roughness = 0.62;
      mat.envMapIntensity = e * 0.35;
    }
    for (const w of dressed) {
      const lit = w.parent?.children.some((o) => (o as THREE.Sprite).isSprite && o.visible);
      (w.material as THREE.MeshStandardMaterial).emissiveIntensity = lit ? 0.1 : 0;
    }
    if (!candle) return;
    const k = room.mood.candle;
    // 书斋把烛光放在蜡头上面 0.2：蜡头会被照成一团白、盖住火苗。这支的光提到火苗上方
    const cw = candle.children.find((o) => (o as THREE.Mesh).geometry?.type === 'CylinderGeometry');
    const cl = candle.children.find((o) => (o as THREE.PointLight).isPointLight);
    if (cw && cl) cl.position.y = cw.position.y + 0.4 * cw.scale.y + 0.75;
    farWarm.intensity = 30 * (1 - 0.7 * k);
    moon.dust.warm(k);
    lacquer.light({ warm: k, awake: moon.dust.level(3), wave: 0, front: 0 });
    halo.material.opacity = 0.3 * k;
    const f = halo.parent as THREE.Sprite | null;
    if (f) halo.scale.set(1.5 / Math.max(0.01, f.scale.x), 1.5 / Math.max(0.01, f.scale.y), 1);
    warm.intensity = 20 * k;
  });

  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };
  /** 点灯、收尾 */
  const deng = async () => {
    busy.on = true;
    input.locked = true;
    ctx.state.set(F.finale);
    hud.hush();
    sfx.ignite();
    sfx.pluck(880, 0.08, 0);
    void rig.go('fin8', 3.2);
    await tween(2.6, (k) => {
      room.mood.candle = k;
      room.applyMood();
    }, ease.out);
    hud.setChrome(false);
    await wait(2.5);
    // 字从画面底往上排：镜头慢慢退一点、低一点，匣子和烛升到上半屏，字落在匣脚以下的暗处
    void rig.go('fin8k', 6);
    await closing(ctx, 8, '掩卷');
    await fadeTo(0, 2.5);
    await hud.ending([], { title: '璇玑匣', stay: '回到卷首' });
    goHome();
  };
  const light = () => void (busy.on || deng());
  const canLight = () => env.live() && has(F.feng) && !busy.on;
  input.add(candleHit, { name: '案头的烛', views: ['xia8', 'an8'], enabled: canLight, onClick: light });

  /**
   * 第六关钟架两头的卷首是挤出来的，倒角里有二十来个面积为零的三角形，法线是 (0,0,0)，着色器里归一化得 NaN；
   * 偶尔一个采样点碰上，进了泛光就抹成一整块黑。这里把零长的法线补成随便一个单位向量
   */
  let mended = false;
  const mendNormals = () => {
    if (mended) return;
    mended = true;
    const seen = new Set<unknown>();
    stage.scene.traverse((o) => {
      const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      const N = geo?.attributes?.normal;
      if (!(o as THREE.Mesh).isMesh || geo?.type !== 'ExtrudeGeometry' || !N || seen.has(N)) return;
      seen.add(N);
      let n = 0;
      for (let i = 0; i < N.count; i++) if (N.getX(i) ** 2 + N.getY(i) ** 2 + N.getZ(i) ** 2 <= 1e-12) N.setXYZ(i, 0, 0, 1), n++;
      if (n) N.needsUpdate = true;
    });
  };
  let once = false;

  return {
    settle() {
      moon.dust.awake(1);
    },
    begin() {
      root.visible = true;
      mendNormals();
      ctx.l6?.dormant();
      ctx.l6?.night8();
      ctx.l4?.night8();
      ctx.l7?.dormant();
      ctx.l5?.show8();
      const sun = ctx.l6?.sun();
      if (sun) {
        sun.light.intensity = 0;
        sun.light.visible = false;
        sun.shaft.visible = false;
      }
      ctx.l6?.hz(0);
      const m = room.mood;
      m.key = 0.5;
      m.fill = 0.9;
      m.hemi = 0.95;
      m.env = 0.8;
      m.moon = 1.5;
      m.candle = has(F.finale) ? 1 : 0;
      m.burn = 0;
      // 浮尘压到三成半：书斋机位远，烛光收了以后一粒粒冷白，读成画面噪点
      m.dust = 0.35;
      m.wall.setRGB(0.78, 0.84, 1.0);
      room.setNight(0);
      room.applyMood();
      // 全景窗里画的那轮月压掉，换成 moon8 里这一轮
      room.moonDisc(false);
      stage.grade.uniforms.uWarm.value = 0.12;
      stage.grade.uniforms.uVignette.value = 1;
      stage.grade.uniforms.uLensMask.value = 0;
      stage.renderer.toneMappingExposure = 1.05;
      handle.root.visible = true;
      // 铜人脸上、胸前的一点暖光，背后一道冷边（第七关自己的两盏，不加灯）
      handle.fill.intensity = 16;
      handle.rim.intensity = 1.6;
      moon.room8.visible = true;
      makeCandle();
      dressCandles();
      if (!once) {
        once = true;
        // 铜人座前空朱漆盘的金沿夜里发白、像个选中框：换成压暗的旧金
        const dull = (ctx.mats.gold as THREE.MeshStandardMaterial).clone();
        dull.color.multiplyScalar(0.25);
        dull.roughness = 0.8;
        handle.root.traverse((o) => {
          const q = o as THREE.Mesh;
          if (!q.isMesh) return;
          if (q.material === ctx.mats.gold && q.parent && q.parent.children.length === 9 && Math.abs(q.parent.position.z - 1.38) < 0.01) q.material = dull;
          // 漆屏上的银片压暗：第七关的把手里没有它们，照它的做法认（屏心大小的平面、alphaTest 0.5 的金属）
          const mat = q.material as THREE.MeshStandardMaterial;
          const geo = q.geometry as THREE.PlaneGeometry | undefined;
          if (!mat?.isMeshStandardMaterial || (mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial || mat.alphaTest !== 0.5) return;
          if (geo?.type === 'PlaneGeometry' && geo.parameters.width === SCREEN.w) silver.push({ mat, env: mat.envMapIntensity });
        });
        // 案上原来那几支烛也认：点哪支都是点灯，烛光本来就是一起亮的
        for (const w of dressed) {
          const g = w.parent;
          if (!g || g === candle || Math.hypot(g.position.x, g.position.z) > 9) continue;
          const top = w.position.y + 1.0;
          const h = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, top, 12), padMat());
          h.position.y = top / 2;
          g.add(h);
          input.add(h, { name: '蜡烛', views: ['xia8', 'an8'], enabled: canLight, onClick: light });
        }
      }
      moon.dust.cover(stage.scene);
    },
  };
}
