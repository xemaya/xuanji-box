import * as THREE from 'three';
import { Pile } from '../level3/craft3';
import type { Mats } from '../mats';
import { padBox } from '../repair';
import { buildSui, SUI_R } from './parts6';
import { QI_H } from './qi6';

/**
 * 案心的铜座：平时只看得见一只铜钮（师父那根铜管的管帽）和它四周的一圈铜面，和案面齐平。
 * 每拨响一口钟，它升一截；七口都响过，底下的托盘露全了，托着一面凹铜镜，靠在铜管上。
 */

/** 升到顶有多高 */
export const RISE = 1.12;
const R = 0.565;

export interface Xin {
  root: THREE.Group;
  /** 升了多高（0 … 1） */
  setLift(k: number): void;
  sui: THREE.Group;
  /** 铜钮的点区；铜钮底下那一截（托着的圆镜）的点区，露出多少有多高 */
  hit: THREE.Mesh;
  cage: THREE.Mesh;
  /** 圆镜在托盘上晃（-1 … 1） */
  wobble(v: number): void;
  /** 升起一截：铜钮四周一圈闪一下 */
  flash(): void;
  update(dt: number): void;
}

export function buildXin(mats: Mats, qi: THREE.Group): Xin {
  const root = new THREE.Group();
  qi.add(root);
  const p = new Pile();
  // 铜面：中间让出铜钮那么大一个孔，外沿一道金边
  p.turned(mats.bronze, [[0.245, -0.06], [0.245, 0.03], [0.3, 0.05], [0.4, 0.04], [0.5, 0.02], [R, 0.0], [R, -0.06], [0.245, -0.06]], [0, 0, 0], 'y', 56);
  p.hoop(mats.gold, 0.265, 0.018, [0, 0.042, 0], 'y', 40, 6);
  p.hoop(mats.gold, R - 0.012, 0.016, [0, 0.0, 0], 'y', 56, 6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    p.ball(mats.gold, 0.022, [Math.cos(a) * 0.42, 0.036, Math.sin(a) * 0.42], [1, 0.6, 1]);
  }
  // 三根细柱（正面空着）、底下的托盘
  for (const a of [Math.PI / 2 + 1.25, Math.PI / 2 - 1.25, -Math.PI / 2]) {
    const [x, z] = [Math.cos(a) * 0.5, Math.sin(a) * 0.5];
    p.turned(mats.gold, [[0, -RISE], [0.032, -RISE], [0.032, -0.8], [0.046, -0.76], [0.03, -0.7], [0.026, -0.2], [0.04, -0.14], [0.03, -0.06], [0, -0.06]], [x, 0, z], 'y', 12);
  }
  p.turned(mats.bronze, [[0.24, -RISE + 0.06], [0.44, -RISE + 0.05], [0.5, -RISE + 0.1], [R, -RISE + 0.1], [R, -RISE - 0.04], [0.24, -RISE - 0.04], [0.24, -RISE + 0.06]], [0, 0, 0], 'y', 56);
  p.hoop(mats.gold, R - 0.03, 0.016, [0, -RISE + 0.1, 0], 'y', 56, 6);
  p.build(root);
  // 凹铜镜立在托盘里，靠着中间的铜管，凹面朝外
  const sui = buildSui(mats);
  sui.position.set(0, -RISE + 0.07 + SUI_R * 0.98, 0.385);
  sui.rotation.x = -0.12;
  root.add(sui);
  const hit = padBox(1.15, 0.42, 1.15, [0, 0.1, 0], root);
  const cage = padBox(1.24, 1, 1.24, [0, 0, 0], root);
  // 闪的那一圈：贴着铜面外沿一道，铜钮上一团
  const flashMat = new THREE.ShaderMaterial({
    uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float k; varying vec2 vUv;
      void main(){ float r = length(vUv);
        float edge = smoothstep(0.1, 0.0, abs(r - 0.56 - 0.3 * (1.0 - k)));
        float a = k * (edge * 0.9 + 0.55 * exp(-r * r * 9.0));
        gl_FragColor = vec4(vec3(1.0, 0.74, 0.36) * a, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const ringOf = new THREE.Mesh(new THREE.PlaneGeometry(R * 3.5, R * 3.5).rotateX(-Math.PI / 2), flashMat);
  ringOf.position.y = 0.09;
  ringOf.renderOrder = 6;
  ringOf.visible = false;
  root.add(ringOf);
  return {
    root,
    sui,
    hit,
    cage,
    wobble(v) {
      sui.rotation.z = 0.16 * v;
      sui.position.x = 0.05 * v;
    },
    flash() {
      flashMat.uniforms.k.value = 1;
      ringOf.visible = true;
    },
    update(dt) {
      if (!ringOf.visible) return;
      flashMat.uniforms.k.value = Math.max(0, flashMat.uniforms.k.value - dt * 1.5);
      ringOf.visible = flashMat.uniforms.k.value > 0;
    },
    setLift(k) {
      root.position.y = QI_H + 0.014 + RISE * k;
      // 露出案面的那一截
      const h = Math.max(0.05, RISE * k - 0.1);
      cage.scale.y = h;
      cage.position.y = -0.1 - h / 2;
    },
  };
}
