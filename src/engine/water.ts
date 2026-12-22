import * as THREE from 'three';

/**
 * 水。两样东西，各关共用：
 *   ripples —— 给现成的水面材质加细波和一圈圈散开的涟漪（只动法线，反光跟着走）；
 *   Stream  —— 一股往下落的水：头先到、尾后断，越落越细，落点溅起几颗水珠。
 */
export interface Ripples {
  /** 每帧喂一次时间（秒） */
  tick(t: number): void;
  /** 在水面的局部坐标上滴一滴。amp 1 是一颗水珠，2 以上是水柱砸进来 */
  drop(x: number, y: number, amp?: number): void;
  /** 平常的细波有多大：注水时晃得厉害，停了慢慢收回来 */
  still(k: number): void;
}

const DROPS = 4;

/**
 * up：水面在自己的局部坐标里朝哪边（平躺的圆片多半朝 y，PlaneGeometry 朝 z）。
 * size：水面大概多宽，波长跟着它走。still：平时的细波有多大，0 是一面死水。
 */
export function ripples(mat: THREE.MeshStandardMaterial, o: { up?: 'y' | 'z'; size: number; still?: number }): Ripples {
  const up = o.up ?? 'y';
  const uni = {
    uWt: { value: 0 },
    uWk: { value: 1 / o.size },
    uWs: { value: o.still ?? 0.35 },
    uWd: { value: Array.from({ length: DROPS }, () => new THREE.Vector4(0, 0, -99, 0)) },
  };
  const plane = up === 'y' ? 'position.xz' : 'position.xy';
  const axisB = up === 'y' ? 'vec3(0.0, 0.0, 1.0)' : 'vec3(0.0, 1.0, 0.0)';
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWp; varying vec3 vWa, vWb; varying float vWn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vWp = ${plane}; vWa = normalMatrix * vec3(1.0, 0.0, 0.0); vWb = normalMatrix * ${axisB}; vWn = abs(normal.${up});`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vWp; varying vec3 vWa, vWb; varying float vWn;
uniform float uWt, uWk, uWs; uniform vec4 uWd[${DROPS}];
vec2 waterSlope(vec2 p) {
  vec2 q = p * uWk, g = vec2(0.0);
  g += vec2(0.8, 0.6) * cos(dot(q, vec2(0.8, 0.6)) * 17.0 + uWt * 1.9);
  g += vec2(-0.5, 0.87) * cos(dot(q, vec2(-0.5, 0.87)) * 23.0 - uWt * 2.3 + 1.7);
  g += vec2(0.96, -0.28) * cos(dot(q, vec2(0.96, -0.28)) * 31.0 + uWt * 2.9 + 4.1);
  g *= 0.05 * uWs;
  for (int i = 0; i < ${DROPS}; i++) {
    float age = uWt - uWd[i].z;
    if (age < 0.0 || age > 3.2) continue;
    vec2 d = (p - uWd[i].xy) * uWk;
    float l = length(d) + 1e-4, x = l - age * 0.42;
    float env = exp(-x * x * 90.0) * exp(-age * 1.5) * smoothstep(0.0, 0.05, l);
    g += d / l * sin(x * 46.0) * env * 0.55 * uWd[i].w;
  }
  return g;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec2 g = waterSlope(vWp) * smoothstep(0.6, 0.95, vWn); normal = normalize(normal - normalize(vWa) * g.x - normalize(vWb) * g.y); }`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|水${up}`;
  let next = 0;
  return {
    tick: (t) => (uni.uWt.value = t),
    still: (k) => (uni.uWs.value = k),
    drop(x, y, amp = 1) {
      uni.uWd.value[next].set(x, y, uni.uWt.value, amp);
      next = (next + 1) % DROPS;
    },
  };
}

const BEADS = 9;

export class Stream {
  readonly group = new THREE.Group();
  /** 头落到了哪儿、尾断到了哪儿，都是 0（出口）到 1（落点） */
  head = 0;
  tail = 0;
  private uni = { uSt: { value: 0 }, uHead: { value: 0 }, uTail: { value: 0 }, uLen: { value: 1 }, uR: { value: 0.02 }, uGlow: { value: 1 } };
  private tube: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private beads: THREE.InstancedMesh;
  private end = new THREE.Vector3();
  private m4 = new THREE.Matrix4();

  /** r 半径；glow 亮多少（夜里的关 1 左右，白天的关压到 0.5） */
  constructor(private r = 0.02, glow = 1) {
    this.uni.uGlow.value = glow;
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x5f7f88, roughness: 0.04, metalness: 0.35, transparent: true, opacity: 1, depthWrite: false, envMapIntensity: 2.2, emissive: 0x9fc8d2, emissiveIntensity: 0.05 });
    this.uni.uR.value = r;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uSt, uLen, uR; varying vec2 vSt;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  vSt = uv;
  {
    // 出口粗，越落越细；水面张力让它一鼓一收，跟着往下跑
    float run = uv.x * uLen / uR;
    float thin = mix(1.12, 0.6, sqrt(uv.x));
    float beat = 0.13 * sin(run * 0.34 - uSt * 19.0) + 0.09 * sin(run * 0.61 - uSt * 27.0 + 1.3) + 0.06 * sin(run * 0.13 - uSt * 9.0);
    transformed += normal * uR * (thin + beat * smoothstep(0.05, 0.6, uv.x) - 1.0);
  }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSt, uHead, uTail, uLen, uR, uGlow; varying vec2 vSt;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (vSt.x > uHead || vSt.x < uTail) discard;
`)
        // 一股清水：正对着看是透的，两边折着光发亮；高光处不透
        .replace('#include <opaque_fragment>', `  {
    vec3 sn = normalize(vNormal);
    float side = 1.0 - abs(dot(sn, normalize(vViewPosition)));
    // 暗屋子里没多少东西可折，补一道边光和一条顺着水往下跑的高光，亮度由 glow 管
    float run = vSt.x * uLen / uR;
    float line = smoothstep(0.68, 0.94, dot(sn, normalize(vec3(-0.5, 0.3, 0.8)))) * (0.55 + 0.45 * sin(run * 0.37 - uSt * 19.0) * sin(run * 0.11 - uSt * 8.0));
    outgoingLight += vec3(0.62, 0.82, 0.9) * (0.6 * side * side + 0.9 * line) * uGlow;
    float hot = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
    diffuseColor.a = clamp(0.12 + 0.62 * side * side + 0.7 * hot, 0.0, 0.94) * smoothstep(0.0, 0.03, uHead - vSt.x + 0.03);
  }
#include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => '水柱';
    this.tube = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.tube.renderOrder = 3;
    this.beads = new THREE.InstancedMesh(new THREE.SphereGeometry(r * 0.55, 8, 6), new THREE.MeshPhysicalMaterial({ color: 0xd8ecf0, roughness: 0.05, transparent: true, opacity: 0.75, emissive: 0x9fc8d2, emissiveIntensity: 0.12 }), BEADS);
    this.beads.frustumCulled = false;
    this.group.add(this.tube, this.beads);
    this.group.visible = false;
  }

  /** 水从哪儿流到哪儿（group 的局部坐标）。换路线就再叫一次 */
  path(points: THREE.Vector3[]): this {
    const c = points.length === 2 ? new THREE.LineCurve3(points[0], points[1]) : new THREE.CatmullRomCurve3(points, false, 'centripetal');
    this.tube.geometry.dispose();
    this.tube.geometry = new THREE.TubeGeometry(c, 30, this.r, 9, false);
    this.uni.uLen.value = c.getLength();
    this.end.copy(points[points.length - 1]);
    return this;
  }

  /** 每帧叫一次；head、tail 由各关自己的动画推 */
  tick(t: number): void {
    const on = this.head > this.tail + 0.001;
    this.group.visible = on;
    if (!on) return;
    this.uni.uSt.value = t;
    this.uni.uHead.value = this.head;
    this.uni.uTail.value = this.tail;
    const hit = this.head >= 1;
    this.beads.visible = hit;
    if (!hit) return;
    for (let i = 0; i < BEADS; i++) {
      const p = (t * 2.7 + i * 0.618) % 1;
      const turn = Math.floor(t * 2.7 + i * 0.618);
      const a = (i * 2.4 + turn * 1.9) % 6.283;
      const reach = this.r * (3 + ((i * 7 + turn * 3) % 5) * 0.9);
      const s = (1 - p) * (0.5 + ((i * 5 + turn) % 4) * 0.2);
      this.m4.makeScale(s, s, s).setPosition(this.end.x + Math.cos(a) * reach * p, this.end.y + this.r * 13 * p * (1 - p) * 1.7, this.end.z + Math.sin(a) * reach * p);
      this.beads.setMatrixAt(i, this.m4);
    }
    this.beads.instanceMatrix.needsUpdate = true;
  }
}
