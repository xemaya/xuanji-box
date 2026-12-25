import * as THREE from 'three';
import { clamp, ease, tween, wait } from '../../engine/tween';
import type { ViewDef } from '../../engine/rig';
import { beamMat } from '../finaleFx';
import { buildGuestStar, haloTexture } from '../guest';
import { closing, nextChapter } from '../passage';
import type { Room } from '../room';
import { RING_VIEW, type L2Env } from './env2';
import { L2_FLAG } from './logic';
import type { setupMoon } from './moon2';
import type { Turn } from './turn2';

/**
 * 终章：月光照进玉衡，屋子化成那一夜的天，三道环各自转起来。玉衡自己转过去，光从另一头打到天上，
 * 那儿亮起一颗星图上没有的星（方位和第六、八关说的是同一颗：sky.guest）。
 * 出了这一关，它只是案旁一件安静的陈设（dormant）。
 */
export function setupFinale(env: L2Env, room: Room, p: { turn: Turn; moon: ReturnType<typeof setupMoon>; coreLight: THREE.PointLight; tubes: THREE.MeshPhysicalMaterial[]; applyLamp: () => void }) {
  const { ctx, has, arm } = env;
  const { state, input, hud, sfx, rig, stage, mats } = ctx;
  const { turn, moon, coreLight } = p;
  const sky = room.sky;
  const scene = stage.scene;
  const C = arm.centre;

  // ---------- 天：转到那一夜的那一刻，停住 ----------
  /** 客星升到仪器西南、离地二十来度的那一刻：站在北边看，它在玉衡指过去的那一头，和浑仪同在一幅里 */
  const STOP = 2.2;
  const FROM = STOP - 1.05;
  /** 停下以后几乎不动：一刻钟才沉下去一点，光不会断 */
  const CRAWL = 0.0006;
  let wheel = 0;
  const applyTheta = () => sky.setTheta(wheel);
  const starAt = (theta: number, out: THREE.Vector3) => out.copy(sky.guest).applyAxisAngle(sky.pole, theta);
  const star = starAt(STOP, new THREE.Vector3());

  // ---------- 玉衡：先一头迎着月亮，再转过去，拿另一头指着那颗星 ----------
  const aim = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _q1 = new THREE.Quaternion();
  const _v = new THREE.Vector3();
  let swing = 0;
  const poseAim = () => {
    // 从「迎着月亮」转到「背对那颗星」：光从这头进去，从那头出来
    _q.setFromUnitVectors(turn.toMoon, _v.copy(star).negate());
    aim.copy(turn.toMoon).applyQuaternion(_q1.identity().slerp(_q, swing));
    arm.axis.updateWorldMatrix(true, false);
    arm.axis.getWorldQuaternion(_q).invert();
    _v.copy(aim).applyQuaternion(_q);
    arm.setAim(Math.atan2(-_v.z, _v.x), Math.asin(clamp(_v.y, -1, 1)));
  };

  // ---------- 光 ----------
  const jadeMat = mats.jade.clone();
  jadeMat.emissive = new THREE.Color(0x8fffc8);
  arm.jade.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).material = jadeMat;
  });
  /** 离管口多远碰到那颗星 */
  const REACH = 32;
  const MOUTH = 1.42;
  /** 一束光，从原点朝 +Y 出去一个单位长；越远越淡，到头还剩 tail 那么亮 */
  const beam = (r0: number, r1: number, mat: THREE.ShaderMaterial, tail: number) => {
    const g = new THREE.CylinderGeometry(r1, r0, 1, 24, 1, true).translate(0, 0.5, 0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (1 - tail));
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.userData.fx = true;
    return mesh;
  };
  const outCore = beamMat(new THREE.Color(0.85, 1.0, 1.05).multiplyScalar(1.5), 1.5, 0.3, 0.015);
  const outHaze = beamMat(new THREE.Color(0.4, 0.85, 0.95).multiplyScalar(0.6), 2.4, 0.7, 0.03);
  // 从管子尾巴那一头打出去
  const out = new THREE.Group();
  out.position.y = -MOUTH;
  out.rotation.x = Math.PI;
  out.add(beam(0.05, 0.13, outCore, 0.42), beam(0.12, 0.62, outHaze, 0.3));
  arm.dec.add(out);
  // 月光从东窗那边来，落进管口
  const inMat = beamMat(new THREE.Color(0.7, 0.88, 1.15).multiplyScalar(0.8), 1.8, 0.5, 0.05);
  const inc = beam(0.07, 0.3, inMat, 0);
  inc.position.copy(C);
  inc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), turn.toMoon);
  inc.scale.y = 13;
  scene.add(inc);
  const haloTex = haloTexture();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: new THREE.Color(0.5, 1.0, 0.85), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
  halo.position.copy(C);
  halo.scale.setScalar(5.6);
  halo.renderOrder = 7;
  scene.add(halo);

  // ---------- 那颗星：比别的都大，暖一点，四道细芒。旁边没有连线，也没有名字 ----------
  const guest = buildGuestStar(haloTex);
  scene.add(guest.root);
  // 绕着仪器浮动的光尘
  const MN = 160;
  const seed = Array.from({ length: MN }, () => [Math.random() * Math.PI * 2, 1.2 + Math.random() * 3.4, (Math.random() - 0.5) * 6]);
  const dust = new THREE.BufferGeometry();
  dust.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MN * 3), 3));
  const motes = new THREE.Points(dust, new THREE.PointsMaterial({ map: haloTex, color: new THREE.Color(0.6, 1.0, 0.9).multiplyScalar(1.6), size: 0.13, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  motes.frustumCulled = false;
  scene.add(motes);

  /** 终章的光；转夜之前，月光照进玉衡亮了多少；打出去的那束光走了多远；星亮了多少 */
  let glow = 0;
  let lit = 0;
  let shoot = 0;
  let born = 0;
  let night = false;
  const applyGlow = (t: number) => {
    const k = glow;
    const pulse = 1 + Math.sin(t * 1.7) * 0.06;
    out.visible = k > 0.002;
    inc.visible = k > 0.002;
    halo.visible = motes.visible = k > 0.002;
    // 还没打出去的时候，管口也漏着一小截
    out.scale.y = 1.6 + (REACH - 1.6) * shoot;
    outCore.uniforms.uOpacity.value = k * (0.25 + 0.75 * Math.min(1, shoot * 4)) * (0.94 + 0.06 * pulse);
    outHaze.uniforms.uOpacity.value = k * (0.2 + 0.25 * Math.min(1, shoot * 4));
    inMat.uniforms.uOpacity.value = k * (0.8 - 0.35 * shoot);
    outCore.uniforms.uTime.value = outHaze.uniforms.uTime.value = -t;
    inMat.uniforms.uTime.value = -t;
    halo.material.opacity = k * 0.34 * pulse;
    motes.material.opacity = k * 0.75;
    shineJade(k, k * 3.2);
    shineTube(k * 2.2);
    coreLight.intensity = k * 30 * pulse;
    guest.root.position.copy(C).addScaledVector(star, REACH + MOUTH);
    guest.set(born, t);
  };
  const shineJade = (dark: number, e: number) => {
    jadeMat.color.setScalar(1 - 0.9 * dark);
    jadeMat.emissiveIntensity = 0.1 + e;
  };
  const shineTube = (e: number) => {
    for (const m of p.tubes) m.emissiveIntensity = 0.1 + e;
  };
  /** 三道环各转各的：外环慢，内环快，中环反着走 */
  const RATE = [0.23, -0.15, 0.09];
  let spin = 0;

  const nextLevel = nextChapter(ctx, 3);
  const goNight = () => {
    night = true;
    sky.setFull(true);
    hud.setChrome(false);
    moon.off();
    turn.loose.on = true;
    arm.setEars(1);
    spin = 1;
    wheel = FROM;
    applyTheta();
  };
  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };
  /** 连线和名字退下去多少 */
  const DIM = 0.4;
  const run = async (instant = false) => {
    if (instant) {
      state.set(L2_FLAG.finale);
      goNight();
      glow = shoot = born = swing = 1;
      wheel = STOP;
      applyTheta();
      room.setNight(1);
      sky.setLines(DIM);
      rig.snap('armilStay');
      hud.setEnded(nextLevel);
      return;
    }
    input.locked = true;
    hud.hush();
    // 月光连过三口，照进玉衡：玉璧先亮，再漫开
    sfx.bell(659.25, 0.2, 0, 4);
    sfx.bell(987.77, 0.12, 0.5, 4);
    hud.say('月光连着穿过三道环，照进玉衡。', 4);
    if (rig.current.id !== RING_VIEW) void rig.go(RING_VIEW, 1.2);
    moon.enter();
    await tween(2.8, (k) => (lit = k), ease.in);
    state.set(L2_FLAG.finale);
    await fadeTo(0, 0.8);
    lit = 0;
    if (ctx.lensOn) hud.onLens?.();
    goNight();
    rig.snap('armilEnd0');
    await wait(0.7);
    void fadeTo(1, 1.2);
    sfx.bell(293.66, 0.3, 0, 5);
    await tween(2.4, (k) => (glow = k * 0.6), ease.inOutSine);
    // 屋子化成那一夜的天，满天的星跟着转；玉衡也自己转过去
    void rig.go('armilEnd', 7.5, false);
    sfx.rumble(5);
    void tween(5, (k) => room.setNight(k), ease.inOut);
    void tween(5, (k) => (glow = 0.6 + 0.4 * k), ease.inOut);
    void tween(7.4, (k) => {
      wheel = FROM + (STOP - FROM) * k;
      applyTheta();
    }, ease.inOutSine);
    await wait(2.2);
    sfx.gear(0.7);
    await tween(5.2, (k) => (swing = k), ease.inOutSine);
    // 指定了。一束光从那一头打出去，打到天上
    sfx.latch();
    await wait(0.45);
    sfx.glide(0.9, 1.4);
    sfx.bell(440, 0.2, 0, 4);
    await tween(1.05, (k) => (shoot = k), ease.in);
    // 那儿亮起一颗星
    sfx.finale();
    void tween(3.2, (k) => sky.setLines(1 - (1 - DIM) * k), ease.inOutSine);
    await tween(3.0, (k) => (born = k), ease.out);
    await wait(1.4);
    sfx.pluck(1318.5, 0.25);
    const pick = await closing(ctx, 2, '留在这一夜');
    input.locked = false;
    hud.setEnded(nextLevel);
    // 直接进下一关就不再拉「留下来」的镜头：它和第三关开场的机位会互相抢
    if (pick === 'next') ctx.startL3?.();
    else void rig.go('armilStay', 3.5, false);
  };

  // ---------- 机位：浑仪大大地占着，星在它左上方，字在底下 ----------
  /** 离浑仪 dist 远，浑仪、那颗星各落在画面的哪儿（-1..1，右、上为正） */
  const frame = (dist: number, at: [number, number], sat: [number, number]) => {
    const h = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2));
    const w = h * (window.innerWidth / window.innerHeight);
    let yaw = Math.atan2(star.x, star.z) + Math.PI;
    let pitch = -0.05;
    const f = new THREE.Vector3();
    const r = new THREE.Vector3();
    const u = new THREE.Vector3();
    for (let i = 0; i < 40; i++) {
      f.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      r.set(-f.z, 0, f.x).normalize();
      u.crossVectors(r, f);
      // 从镜头看过去的那颗星
      _v.copy(star).multiplyScalar(REACH + MOUTH).addScaledVector(f, dist).addScaledVector(r, at[0] * w * dist).addScaledVector(u, at[1] * h * dist);
      const z = _v.dot(f);
      yaw += (sat[0] * w - _v.dot(r) / z) * 0.8;
      pitch += (sat[1] * h - _v.dot(u) / z) * 0.8;
    }
    return { yaw, pitch, dist, target: C.clone().addScaledVector(r, -at[0] * w * dist).addScaledVector(u, -at[1] * h * dist) };
  };
  const V = (id: string, o: Partial<ViewDef> = {}) => rig.add({ id, parent: null, target: C.clone(), yaw: 0, pitch: 0, dist: 10, yawRange: Infinity, ...o });
  const end0 = V('armilEnd0');
  const end = V('armilEnd');
  const stay = V('armilStay', { pitchMin: -0.3, pitchMax: 1.2 });
  const fit = () => {
    const tall = window.innerWidth / window.innerHeight < 0.85;
    Object.assign(end, tall ? frame(13.5, [0.12, 0.06], [-0.42, 0.72]) : frame(10.6, [0.2, 0.14], [-0.56, 0.7]));
    Object.assign(stay, tall ? frame(14.5, [0.08, -0.14], [-0.42, 0.6]) : frame(10.8, [0.16, -0.12], [-0.56, 0.62]));
    stay.distMin = 7;
    stay.distMax = tall ? 19 : 16;
    Object.assign(end0, { yaw: end.yaw + 0.5, pitch: 0.2, dist: tall ? 10 : 7 });
    for (const v of [end, stay]) rig.refit(v);
  };
  fit();
  window.addEventListener('resize', fit);

  let shone = -1;
  stage.onUpdate((dt, t) => {
    if (spin > 0) {
      for (const i of [0, 1, 2] as const) turn.extra[i] += dt * RATE[i] * spin * Math.max(0.35, swing);
    }
    if (night) {
      if (born >= 1 && wheel < STOP + 0.3) {
        wheel += dt * CRAWL;
        applyTheta();
      }
      starAt(Math.max(STOP, wheel), star);
      poseAim();
    }
    if (glow > 0) {
      applyGlow(t);
      const a = dust.attributes.position as THREE.BufferAttribute;
      seed.forEach(([th, r, y0], i) => {
        const w = th + t * (0.05 + (i % 7) * 0.012);
        const y = ((y0 + t * (0.08 + (i % 5) * 0.03) + 3) % 6) - 1.2;
        a.setXYZ(i, C.x + Math.cos(w) * r, C.y + y, C.z + Math.sin(w) * r);
      });
      a.needsUpdate = true;
      return;
    }
    // 平时：装上璇玑，玉璧自己带一点光；装上玉衡，管口亮一点月色；月光照进来，都亮起来
    const mark = turn.glow.jade + turn.glow.tube * 10 + lit * 100;
    if (mark === shone) return;
    shone = mark;
    shineJade(0.7 * lit, 0.85 * turn.glow.jade + 1.6 * lit);
    shineTube(0.35 * turn.glow.tube + 2.4 * lit);
    if (!has('l3_start')) coreLight.intensity = 3.2 * turn.glow.jade + 2 * turn.glow.tube + lit * 20;
    halo.visible = lit > 0;
    halo.material.opacity = lit * 0.35;
  });
  halo.visible = motes.visible = out.visible = inc.visible = false;

  /** 第三关起浑仪的样子：终章的光收了，天不转了，三道环停在对齐的一格，玉衡落回卡口 */
  const dormant = () => {
    glow = shoot = born = swing = 0;
    night = false;
    spin = 0;
    turn.extra.fill(0);
    turn.loose.on = false;
    arm.setEars(0);
    applyGlow(0);
    shone = -1;
    sky.setLines(1);
    sky.setFull(false);
    room.setNight(0);
    p.applyLamp();
    turn.pose();
    if (rig.override) rig.override = null;
  };
  return { run, dormant, applyTheta };
}
