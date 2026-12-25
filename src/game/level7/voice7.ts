import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { LUSHU } from '../level6/logic';
import type { Figure } from './figure7';
import { V } from './shell7';

/** 那句歌：第六关照着谱架敲出来的头一句（第几根管、是不是敲在小鸟上） */
export const SONG: readonly [number, boolean][] = [
  [0, false],
  [7, true],
  [2, false],
  [9, true],
  [4, false],
  [11, true],
];
const freqOf = (lu: number) => 523.25 * (81 / LUSHU[lu]);

/** 玉眼平时多亮、唱一声时多亮 */
const EYE_ON = 0.45;
const EYE_SING = 1.5;

/** 一束眼光：往外越来越淡 */
function beamMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } },
    vertexShader: `
      varying float vS; varying vec3 vN; varying vec3 vV;
      void main() {
        vS = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uK; varying float vS; varying vec3 vN; varying vec3 vV;
      void main() {
        float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.5);
        float a = rim * pow(1.0 - vS, 2.0) * smoothstep(0.0, 0.04, vS);
        gl_FragColor = vec4(vec3(1.0, 0.62, 0.26) * a * uK, a * uK);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
}

/** 它的眼睛和嗓子：玉眼亮、两道眼光、脸上泛暖、哼唱 */
export function setupVoice(ctx: Ctx, fig: Figure) {
  const { sfx } = ctx;
  const eyeMats = fig.eyes.map((e) => e.material as THREE.MeshStandardMaterial);
  const beam = beamMat();
  const LEN = 1.5;
  const beams = fig.eyes.map((e) => {
    const g = new THREE.ConeGeometry(0.17, LEN, 24, 1, true).translate(0, -LEN / 2, 0).rotateX(-Math.PI / 2);
    // 圆锥的 v 是底 0 尖 1，这里要从眼往外数
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const m = new THREE.Mesh(g, beam);
    m.position.copy(e.position).add(V(0, 0, 0.01));
    m.userData.noShadow = true;
    m.renderOrder = 6;
    fig.look.add(m);
    return m;
  });
  const lamp = new THREE.SpotLight(0xffb465, 0, 3.6, 0.34, 0.7, 1.2);
  lamp.position.set(0, 0.5, 0.3);
  lamp.target.position.set(0, 0.42, 2);
  fig.look.add(lamp, lamp.target);

  // 唱的时候脸上泛暖：磨光的铜补点光只多一块高光，改成面板自己微微发暖，自发光走脸自己的贴图，錾纹还在
  const faceMat = fig.M.facePair[0] as THREE.MeshStandardMaterial;
  faceMat.emissive.setHex(0xffa860);
  if (faceMat.map) faceMat.emissiveMap = faceMat.map;
  faceMat.emissiveIntensity = 0;
  faceMat.needsUpdate = true;

  let sight = 0;
  const to = V(0, 0, 0);
  const voice = {
    /** 眼睛开着几成：玉眼、两道光、照到的地方 */
    see: (k: number) => {
      sight = k;
      eyeMats.forEach((m) => (m.emissiveIntensity = EYE_ON * k));
      beam.uniforms.uK.value = 0.34 * k;
      lamp.intensity = 5.5 * k;
    },
    get sight() {
      return sight;
    },
    /** 两道光收着、只留玉眼亮：演舞、结局的时候光束会扫花了画面 */
    dimBeam: (k: number) => {
      beam.uniforms.uK.value = 0.34 * sight * k;
      lamp.intensity = 5.5 * sight * k;
    },
    face: (k: number) => void (faceMat.emissiveIntensity = k),
    async blink(n = 1) {
      const y = fig.eyes.map((e) => e.scale.y);
      for (let i = 0; i < n; i++) await tween(0.2, (k) => fig.eyes.forEach((e, j) => (e.scale.y = y[j] * (1 - 0.9 * Math.sin(Math.PI * k)))), ease.linear);
    },
    /** 唱第 i 声：眼一亮、下巴一抬、脸上一暖。chime：北墙的钟磬跟着应 */
    note(i: number, o: { base?: number; chime?: boolean; vol?: number; chin?: boolean } = {}) {
      const [lu, side] = SONG[i % SONG.length];
      const base = o.base ?? 0.4;
      sfx.hum(freqOf(lu) / 2, 0.85, o.vol ?? 0.1);
      if (o.chime) {
        if (lu === 7) ctx.l6?.qing(i % SONG.length === SONG.length - 1);
        else ctx.l6?.strike(lu, side);
      }
      const x0 = fig.look.rotation.x;
      return tween(0.72, (k) => {
        const b = Math.min(1, 1.6 * Math.sin(Math.PI * k));
        eyeMats.forEach((m) => (m.emissiveIntensity = (EYE_ON + (EYE_SING - EYE_ON) * b) * sight));
        faceMat.emissiveIntensity = base * (0.65 + 0.35 * b);
        if (o.chin !== false) fig.look.rotation.x = x0 - 0.13 * Math.sin(Math.PI * k);
      }, ease.linear);
    },
    /** 眼珠子转得比头远：头低不下去的，两道光自己够过去。w 是看着的地方（世界坐标），null 平视 */
    follow(w: THREE.Vector3 | null) {
      if (!sight) return;
      fig.look.updateWorldMatrix(true, false);
      if (w) fig.look.worldToLocal(to.copy(w));
      if (!w || to.z < 0.35 * to.length()) to.set(0, 0.4, 6);
      lamp.target.position.copy(to);
      fig.look.localToWorld(to);
      for (const b of beams) b.lookAt(to);
    },
    dark(on: boolean) {
      lamp.visible = !on;
    },
  };
  voice.see(0);
  return voice;
}
export type Voice = ReturnType<typeof setupVoice>;
