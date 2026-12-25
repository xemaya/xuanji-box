import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { clamp, ease, tween, wait, wrapPi } from '../../engine/tween';
import type { Relic, RelicHand } from '../ctx';
import { canvasTex } from '../mats';
import { padMat } from '../repair';
import type { L2Env } from './env2';
import { buildPearl, PEARL_R } from './parts2';
import { polar, RING_H, RING_R, RING_STEP } from './size2';
import type { Turn } from './turn2';

const AXIS = new THREE.Vector3(0, 1, 0);
const REF = new THREE.Vector3(0, 0, 1);
/** 珠子在内环肚里滚的那一圈 */
const R = 1.578;
const IN_Y = -RING_H[0] + 0.026 + PEARL_R;
/** 缺口差这么多以内就算对上：手近了轻轻吸正，松开手珠子就滚出来（弧度）。缺口看着已经挨着红光了就得算 */
const CATCH = (25 * Math.PI) / 180;

/**
 * 第二关交给第八关的信物（docs/REBUILD-2026-12-24.md 第四节）：火珠滚在内环肚里，底下透着一点红光；
 * 转内环，缺口转到最底下，它就滚出来，顺着环面滚到跟前。三道环抓哪一道都行，外头两道带着内环一起走；
 * 该看的是内环：人到了跟前，一道光从缺口出发沿着它走一圈，又回到缺口。平时不出声，只在 l8_start 以后由第八关调。
 */
export function relic2(env: L2Env, p: { turn: Turn; lamps: [THREE.Light, number][]; view: Relic['view']; near: Relic['view'] }): Relic {
  const { ctx, arm } = env;
  const { sfx, stage, mats } = ctx;
  const { lever } = arm;
  const ring = arm.rings[0];
  const bow = (a: number) => {
    arm.dragons.bend[1].bow(a);
    arm.eyes.bow(a);
  };

  const part = buildPearl(mats);
  part.visible = false;
  arm.axis.add(part);
  const grab = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), padMat());
  part.add(grab);
  /** 隔着环壁透出来的一点光：它在哪儿，光就在哪儿 */
  const leak = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, 'rgba(255,190,130,1)');
    q.addColorStop(0.3, 'rgba(255,90,40,.55)');
    q.addColorStop(1, 'rgba(255,60,20,0)');
    g.fillStyle = q;
    g.fillRect(0, 0, 64, 64);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
    s.scale.setScalar(0.62);
    s.raycast = () => {};
    s.visible = false;
    arm.axis.add(s);
    return s;
  })();
  // 整道内环都抓得住，环里头空着的地方也算：手落在圈里就是要转它
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.6, RING_R[0][1] + 0.02, 48).rotateX(-Math.PI / 2), padMat());
  inner.position.y = RING_H[0];
  ring.add(inner);
  // 最外头那一道连着外面刻字的大圈一起算：抓在哪儿都是要转它
  const others = [1, 2].map((i) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(RING_R[i][0], i === 2 ? 2.75 : RING_R[i][1] + 0.015, 48).rotateX(-Math.PI / 2), padMat());
    m.position.y = RING_H[i];
    arm.rings[i].add(m);
    return m;
  });
  // 该转的是哪一道：到了跟前，一道光从内环的缺口出发走一圈，又回到缺口
  const shine = new THREE.Mesh(
    new THREE.RingGeometry(RING_R[0][0] - 0.05, RING_R[0][1] + 0.05, 96).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { uT: { value: 2 }, uGate: { value: 0 }, uIn: { value: RING_R[0][0] }, uOut: { value: RING_R[0][1] } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 vP;
        uniform float uT, uIn, uOut, uGate;
        void main() {
          float r = length(vP.xz);
          // 缺口在 +z：从那儿往两边走，半圈一头，在对面会合，再回来
          float a = abs(atan(vP.x, vP.z)) / 3.14159;
          float body = smoothstep(uIn - 0.04, uIn + 0.01, r) * smoothstep(uOut + 0.04, uOut - 0.01, r);
          float at = uT < 1.0 ? uT : 2.0 - uT;
          float run = exp(-pow((a - at) / 0.1, 2.0)) * step(uT, 2.0) * step(0.0, uT);
          float gate = exp(-pow(a / 0.07, 2.0)) * (uGate * (0.55 + 0.45 * cos(uT * 3.6)));
          gl_FragColor = vec4(vec3(1.0, 0.74, 0.36) * body * (2.4 * run + 1.5 * gate), 1.0);
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  shine.position.y = RING_H[0] + 0.012;
  shine.visible = false;
  shine.raycast = () => {};
  ring.add(shine);
  /** 光走到哪儿了（0 … 2），走完歇一会儿再走；缺口一直微微亮着。动过手就都收了 */
  let glide = -1;
  let touched = false;
  // 点区挂在本关的零件身上，先藏着，到了终章才露（trips8.ts）：不然拾取顺着父级找上来，会替本关的零件多占一块点得着的地方
  for (const o of [inner, ...others]) o.visible = false;
  const hub = new THREE.Object3D();
  arm.axis.add(hub);

  // ---- 珠子在槽里滚：最低处是 π
  let inside = false;
  const eyeAt = new THREE.Vector3();
  let pa = Math.PI, pv = 0, was = NaN;
  const place = () => {
    part.position.copy(polar(R, pa, IN_Y));
    part.quaternion.setFromAxisAngle(AXIS, pa);
    leak.position.copy(part.position);
  };
  /** 缺口离最底下还差多少（弧度） */
  const off = () => wrapPi(Math.PI - ring.rotation.y);
  const toLow = (k = 1) => {
    p.turn.extra[0] += off() * k;
    p.turn.pose();
  };

  let want = 0;
  let speed = 0;
  let eye = 0;
  let eyeTo = 0;
  const RATE = [0.42, -0.27, 0.16];
  stage.onUpdate((dt, t) => {
    if (inside) {
      const a = ring.rotation.y;
      const w = dt > 0 && !Number.isNaN(was) ? clamp((a - was) / dt, -6, 6) : 0;
      was = a;
      const n = Math.max(1, Math.ceil(Math.min(dt, 0.05) / 0.01));
      for (let i = 0; i < n; i++) {
        const d = Math.min(dt, 0.05) / n;
        pv += (-7.2 * Math.sin(pa - Math.PI) - 1.2 * (pv - 0.62 * w)) * d;
        pa += pv * d;
      }
      place();
      // 光是透过环壁画出来的，不管遮挡：离远了就收掉，不然隔着匣子也看得见
      const close = leak.getWorldPosition(eyeAt).distanceTo(stage.camera.position) < 11;
      if (close && !leak.visible) (glide = -0.5), (touched = false);
      leak.visible = close;
      const u = shine.material.uniforms;
      glide = glide > 6 && !touched ? 0 : glide + dt * 0.85;
      u.uGate.value = clamp(u.uGate.value + (close && !touched && glide > 0 ? dt * 1.6 : -dt * 2.5), 0, 1);
      u.uT.value = touched && glide > 2 ? 9 : glide;
      shine.visible = close && u.uGate.value > 0.01;
      leak.material.opacity = 0.5 + 0.16 * Math.sin(t * 2.6);
    }
    if (Math.abs(eyeTo - eye) > 1e-3) arm.eyes.set((eye += (eyeTo - eye) * (1 - Math.exp(-dt * 2.2))));
    if (!want && speed < 1e-3) return;
    speed += (want - speed) * (1 - Math.exp(-dt * 1.1));
    for (const i of [0, 1, 2] as const) p.turn.extra[i] += dt * RATE[i] * speed;
    if (eye > 0.3 && want) arm.eyes.set(eye * (0.92 + 0.08 * Math.sin(t * 2.1)));
    if (!want && speed < 1e-3) speed = 0;
  });

  /** 滚出来以后走的路（r 离轴多远、a 方位、y 离环面多高）：翻出缺口，顺着环面往低处滚一小段 */
  const OUT: [number, number, number][] = [[R, Math.PI, IN_Y], [1.6, Math.PI, 0.42], [1.7, Math.PI + 0.04, RING_H[1] + PEARL_R + 0.05], [1.86, Math.PI + 0.08, RING_H[1] + PEARL_R + 0.05]];
  const path = new THREE.CatmullRomCurve3(OUT.map(([r, a, y]) => polar(r, a, y)), false, 'centripetal');
  const rollOut = (k: number) => {
    path.getPoint(k, part.position);
    part.rotation.set(-k * 7, 0, 0);
    part.scale.setScalar(1 + 0.3 * k);
  };
  /** 环跟着手，走过一格响一声，珠子在里头滚 */
  let notch = 0;
  const feel = () => {
    const n = Math.round(ring.rotation.y / RING_STEP);
    if (n === notch) return;
    notch = n;
    sfx.tick(0.8);
    sfx.roll2(0.55, 0.5);
  };

  return {
    id: 'zhu8',
    view: p.view,
    near: p.near,
    hit: grab,
    name: '内环底下的红光',
    part,
    settle: (s) => {
      bow(s === 2 ? 0.1 : 0);
      lever.offer(0);
      lever.fold(1);
      lever.pearl.visible = false;
      inside = s === 0;
      leak.visible = false;
      shine.visible = false;
      part.visible = s < 2;
      part.scale.setScalar(1);
      if (s) toLow();
      pa = Math.PI;
      pv = 0;
      was = NaN;
      if (s === 1) rollOut(1);
      else place();
      eyeTo = s === 2 ? 0 : 0.6;
    },
    hand(h: RelicHand) {
      const { extra } = p.turn;
      const angle = (ray: THREE.Ray) => angleAround(ray, hub, AXIS, REF);
      let last: number | null = null;
      /** 手转到了哪；环显示的是它，快到底下时轻轻吸过去 */
      let raw = 0;
      const show = () => {
        const d = wrapPi(off() + extra[0] - raw);
        const a = Math.abs(d) / CATCH;
        extra[0] = raw + (a < 1 ? d * (1 - a * a) : 0);
        p.turn.pose();
      };
      // 抓哪一道都行：内环跟着手走，抓的是外头两道，就连它一起带着转
      [inner, ...others].forEach((m, i) => {
        const drive = (d: number) => {
          if (i) extra[i] += d;
        };
        h.add(m, {
          name: ['内环', '中环', '外环'][i],
          cursor: 'grab',
          onDragStart: (c) => {
            last = angle(c.ray);
            raw = extra[0];
          },
          onDrag: (c) => {
            const a = angle(c.ray);
            if (last === null || a === null) return;
            const d = clamp(wrapPi(a - last), -0.6, 0.6);
            raw += d;
            last = a;
            touched = true;
            drive(d);
            show();
            feel();
          },
          onDragEnd: (c) => {
            if (last === null) return;
            last = null;
            if (!c.click && Math.abs(off()) < CATCH) h.right();
          },
          // 点一下，缺口往底下走一截
          onClick: () => {
            const a = extra[0];
            const o = off();
            const go = Math.sign(o || 1) * Math.min(Math.abs(o), Math.PI / 3.4);
            touched = true;
            h.answer(async () => {
              sfx.gear(0.5);
              let k0 = 0;
              await tween(0.6, (k) => {
                extra[0] = a + go * k;
                drive(go * (k - k0));
                k0 = k;
                p.turn.pose();
                feel();
              }, ease.inOut);
              if (Math.abs(off()) < CATCH) h.right();
            });
          },
        });
      });
      return () =>
        h.answer(async () => {
          sfx.creak2(0.3, 0.5);
          sfx.roll2(0.5, 0.5);
          pv += 0.9;
          await tween(0.8, (k) => bow(0.16 * Math.sin(k * Math.PI)), ease.inOutSine);
        }, '火珠在环肚里滚了一下，没出来。');
    },
    act: async () => {
      eyeTo = 1;
      const from = off();
      const e0 = p.turn.extra[0];
      await tween(0.16, (k) => {
        p.turn.extra[0] = e0 + from * k;
        p.turn.pose();
      }, ease.out);
      sfx.latch();
      // 先在缺口里晃一下，再翻出来
      await wait(0.35);
      inside = false;
      leak.visible = shine.visible = false;
      sfx.roll2(1, 0.9);
      void wait(0.42).then(() => sfx.bead(0.7, 3));
      await tween(1.35, rollOut, ease.inOutSine);
      sfx.bell(587.33, 0.12, 0.05, 2.6);
      await wait(0.2);
    },
    play: (on) => {
      want = on ? 1 : 0;
      eyeTo = on ? 1 : 0;
    },
    lamp: (k) => {
      for (const [l, full] of p.lamps) {
        l.visible = k > 0.01;
        l.intensity = full * k;
      }
    },
  };
}
