import { closing, nextChapter } from '../passage';
import * as THREE from 'three';
import { ease, HAUL_HIT, tween, wait } from '../../engine/tween';
import type { Room } from '../room';
import { addSlide, padBox, type L3Env } from './env3';
import { DAWN, GAP_NAME, L3_FLAG, missing, PICS } from './logic';
import { onTable } from './station3';

/** 窗棂：光斑里的那几道格子 */
function latticeTex(): THREE.CanvasTexture {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  g.filter = 'blur(5px)';
  const x0 = 98;
  const w = N - x0 * 2;
  g.fillStyle = '#fff';
  g.fillRect(x0, x0, w, w);
  // 棂条：三纵三横，正中一个斜方
  g.strokeStyle = '#000';
  g.lineWidth = 15;
  for (let i = 1; i < 4; i++) {
    const p = x0 + (w * i) / 4;
    g.beginPath();
    g.moveTo(p, x0);
    g.lineTo(p, x0 + w);
    g.moveTo(x0, p);
    g.lineTo(x0 + w, p);
    g.stroke();
  }
  g.lineWidth = 11;
  g.beginPath();
  const m = N / 2;
  const r = w / 4;
  g.moveTo(m, m - r);
  g.lineTo(m + r, m);
  g.lineTo(m, m + r);
  g.lineTo(m - r, m);
  g.closePath();
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 一道光柱：越靠近案面越亮，边上虚 */
function shaftMat(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uOpacity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float along = pow(max(0.0, 1.0 - vUv.y), 1.7) * smoothstep(0.0, 0.05, vUv.y);
        float streak = 0.75 + 0.25 * sin(vUv.x * 40.0 + sin(vUv.x * 13.0) * 2.0 + uTime * 0.15);
        gl_FragColor = vec4(uColor, rim * along * streak * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
}

const lerp = THREE.MathUtils.lerp;

/** 师父插的竹签，签头系着红穗 */
function buildPin(gold: THREE.Material): THREE.Group {
  const pin = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xa81e14, emissive: 0xc02a1c, emissiveIntensity: 0.18, roughness: 0.8 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.34, 12).translate(0, 0.12, 0), new THREE.MeshStandardMaterial({ color: 0xc49a5c, roughness: 0.6 }));
  // 竹节两道
  const knob = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0045, 8, 18).rotateX(Math.PI / 2).translate(0, 0.2, 0), rod.material);
  pin.add(rod, knob);
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0065, 8, 18), red);
  cord.position.y = 0.29;
  pin.add(cord);
  const tassel = new THREE.Group();
  tassel.position.set(0.045, 0.235, 0.05);
  pin.add(tassel);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.09, 6).rotateZ(0.8), red);
  string.position.set(-0.024, 0.03, -0.02);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), red);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.006, 8, 16).rotateX(Math.PI / 2), gold);
  band.position.y = -0.026;
  tassel.add(string, knot, band);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const r = i % 2 ? 0.012 : 0.02;
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.004, 0.19, 5), red);
    thread.position.set(Math.cos(a) * r, -0.12, Math.sin(a) * r);
    thread.rotation.set(-Math.sin(a) * 0.07, 0, Math.cos(a) * 0.07);
    tassel.add(thread);
  }
  pin.traverse((o) => (o.castShadow = true));
  return pin;
}

/**
 * 结局：抽掉旋塞上那根系红穗的竹签，蓄着的水从龙嘴里出来，水轮自己转，画轮走完一整夜，停在日出；
 * 木人举起牌，晨钟三响，窗棂发白，第一缕晨光照上案面。
 * 签一开局就看得见，早抽只说还缺哪几处。晨光沿用旧版第三关的窗棂光斑 + 光柱（用户夸过的那一套）。
 */
export function setupFinale(
  env: L3Env,
  room: Room,
  parts: {
    /** 龙嘴里一股水 */
    jet: (on: boolean) => Promise<void>;
    drip: (n: number) => void;
    /** 眼下画轮第几幅对着针 */
    at: () => number;
    /** 从眼下起，走多少格是满一整天、停在日出 */
    days: () => number;
    setRun: (c: number) => void;
    wet: (on: boolean) => void;
    raise: () => Promise<void>;
    setRaised: () => void;
    lamps: THREE.Light[];
  },
) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, rig, stage, mats } = ctx;
  const scene = stage.scene;

  const pin = buildPin(mats.gold);
  pin.position.copy(xy.seat.cock).add(new THREE.Vector3(0, 0.09, 0));
  xy.root.add(pin);
  const pinAt = pin.position.clone();
  const pinHit = padBox(0.34, 0.5, 0.3, [pinAt.x + 0.02, pinAt.y + 0.14, pinAt.z + 0.02], xy.root);

  const SUN_FROM = onTable(-17, 13, 9);
  // 晨光落在阁门前举牌的木人身上，光斑的边扫过水钟的座
  const SUN_AT = onTable(4.9, 1.0, 3.15);
  const cookie = latticeTex();
  const sunSpot = new THREE.SpotLight(0xffc48c, 0, 0, 0.13, 0.3, 0);
  sunSpot.position.copy(SUN_FROM);
  sunSpot.target.position.copy(SUN_AT);
  sunSpot.map = cookie;
  sunSpot.castShadow = true;
  sunSpot.shadow.mapSize.set(1024, 1024);
  sunSpot.shadow.bias = -0.0005;
  sunSpot.shadow.normalBias = 0.03;
  sunSpot.shadow.camera.near = 6;
  sunSpot.shadow.camera.far = 40;
  sunSpot.visible = false;
  scene.add(sunSpot, sunSpot.target);
  const shaftGeo = new THREE.CylinderGeometry(0.5, 1.75, 13, 4, 1, true);
  shaftGeo.rotateY(Math.PI / 4);
  const sunShaft = new THREE.Mesh(shaftGeo, shaftMat(new THREE.Color(1.0, 0.72, 0.42)));
  sunShaft.frustumCulled = false;
  sunShaft.visible = false;
  scene.add(sunShaft);
  {
    const up = new THREE.Vector3(0, 1, 0);
    const d = new THREE.Vector3().subVectors(SUN_FROM, SUN_AT).normalize();
    sunShaft.quaternion.setFromUnitVectors(up, d);
    sunShaft.position.copy(SUN_AT).addScaledVector(d, 6.5);
  }
  const dawnFill = new THREE.DirectionalLight(0xffb070, 0);
  dawnFill.visible = false;
  dawnFill.position.copy(SUN_FROM);
  scene.add(dawnFill);

  rig.add({ id: 'dawn3', parent: null, target: onTable(4.7, 1.7, 2.4), yaw: 0.1, pitch: 0.2, dist: 13, yawRange: Infinity });
  rig.add({ id: 'dawnStay3', parent: null, target: onTable(5.2, 1.9, 2.5), yaw: 0.16, pitch: 0.24, dist: 11.8, yawRange: Infinity, pitchMin: 0.1, pitchMax: 1.2, distMin: 6, distMax: 18 });

  // 天亮：从开始那一刻的样子一路过渡到清晨
  const m = room.mood;
  let base: { key: number; fill: number; hemi: number; env: number; moon: number; candle: number; dust: number; wall: THREE.Color; lamps: number[] } | null = null;
  const applyDawn = (k: number) => {
    if (!base) base = { key: m.key, fill: m.fill, hemi: m.hemi, env: m.env, moon: m.moon, candle: m.candle, dust: m.dust, wall: m.wall.clone(), lamps: parts.lamps.map((l) => l.intensity) };
    sunSpot.visible = sunShaft.visible = dawnFill.visible = k > 0.01;
    sunSpot.intensity = 22 * k;
    dawnFill.intensity = 1.5 * k;
    (sunShaft.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.16 * k;
    stage.grade.uniforms.uWarm.value = k;
    stage.grade.uniforms.uVignette.value = 1 - 0.35 * k;
    m.key = lerp(base.key, 0.8, k);
    m.fill = lerp(base.fill, 1.7, k);
    m.hemi = lerp(base.hemi, 2.2, k);
    m.env = lerp(base.env, 1.5, k);
    m.moon = lerp(base.moon, 0.3, k);
    m.candle = base.candle * (1 - THREE.MathUtils.smoothstep(k, 0.25, 0.7));
    m.dust = lerp(base.dust, 2.6, k);
    parts.lamps.forEach((l, i) => (l.intensity = base!.lamps[i] * (1 - 0.6 * k)));
    room.hour('平旦', k);
  };
  stage.onUpdate((_dt, t) => {
    if (sunShaft.visible) (sunShaft.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
  });

  const nextLevel = nextChapter(ctx, 4);
  const finale = async () => {
    const lift = pin.position.y - pinAt.y;
    state.set(L3_FLAG.finale);
    input.locked = true;
    busy.on = true;
    if (ctx.lensOn) hud.onLens?.();
    // 抽签：先给一句，别让第一下看着像没反应（冷玩第三轮）
    hud.say('竹签抽出来了。', 2);
    sfx.slide(0.4, 0.7);
    void rig.go('esc', 1.6);
    await tween(0.7, (k) => {
      pin.position.set(pinAt.x + 0.1 * k * k, pinAt.y + lift + (0.62 - lift) * k, pinAt.z);
      pin.rotation.z = -0.6 * k;
    }, ease.stiff);
    pin.visible = false;
    await wait(0.9);
    // 水出来了，轮子沉一格，再一格，越走越快，一整夜在门里走过去
    parts.wet(true);
    await parts.jet(true);
    const from = parts.at();
    const n = parts.days();
    const one = async (i: number) => {
      sfx.clunk(0.5);
      await tween(0.85, (k) => parts.setRun(from + i + ease.haul(k)), ease.linear);
    };
    await wait(0.35);
    await one(0);
    hud.say('水从龙嘴里落下来，水轮自己走了。', 3);
    await one(1);
    // 日头走下去，月亮上来，走到满月——师父停住它的那一刻——再接着往天亮走
    let last = 2;
    const moon = n - DAWN;
    const rest = moon - 2;
    await tween(1.2 + rest * 0.36, (k) => {
      const c = 2 + rest * k;
      if (Math.floor(c) > last) {
        last = Math.floor(c);
        sfx.tick(0.8);
        if (last === n - PICS / 2) hud.say('日头落了，月亮上来。', 2.6);
      }
      parts.setRun(from + c);
    }, ease.inOutSine);
    hud.say('满月当头。这一回，它没有停。', 3.4);
    await wait(0.45);
    for (let i = moon; i < n - 1; i++) await one(i);
    hud.say('日出。', 2.5);
    await tween(1.3, (k) => parts.setRun(from + n - 1 + ease.haul(k)), ease.linear);
    void wait(0).then(() => sfx.clunk(0.6));
    // 走到了天亮，它也没有停：龙嘴里一滴一滴，接着往斗里落
    void parts.jet(false);
    parts.drip(Infinity);
    await wait(0.4 * HAUL_HIT);
    await rig.go('muren', 2.2);
    await parts.raise();
    // 晨钟
    for (let i = 0; i < 3; i++) sfx.bell(146.83, 0.3, i * 1.9, 6);
    await wait(1.5);
    hud.setChrome(false);
    void rig.go('dawn3', 10);
    await tween(10, (k) => applyDawn(k), ease.inOutSine);
    sfx.finale();
    await wait(2.2);
    const pick = await closing(ctx, 3, '留在晨光里');
    hud.setEnded(nextLevel);
    input.locked = false;
    busy.on = false;
    // 直接进下一关就不再拉「留下来」的镜头（和第二关一样）
    if (pick === 'next') ctx.startL4?.();
    else void rig.go('dawnStay3', 3.5);
  };

  const ready = () => has(L3_FLAG.sluice) && !missing(has).length;
  // 往上抽，点一下也行
  addSlide(env, {
    hit: pinHit,
    name: '系红穗的竹签',
    views: ['esc', 'pots'],
    enabled: () => active() && !busy.on && ready(),
    parent: xy.root,
    at: pinAt.clone(),
    dir: new THREE.Vector3(0, 1, 0),
    max: 0.2,
    set: (v) => (pin.position.y = pinAt.y + v),
    dur: 0.35,
    done: () => void finale(),
  });
  const early = padBox(0.34, 0.5, 0.3, [pinAt.x + 0.02, pinAt.y + 0.14, pinAt.z + 0.02], xy.root);
  const tooEarly = () => {
      const gaps = missing(has);
      sfx.deny();
      void tween(0.3, (k) => (pin.rotation.z = 0.06 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
      // 只说机器上还缺哪几处，不说零件在哪
      const why = gaps.length ? gaps.map((p) => GAP_NAME[p]).join('，') : '顶上水箱的闸还关着';
      hud.say(`一根竹签别着水管，系着红穗。还不到抽它的时候：${why}。`, 6);
  };
  input.add(early, {
    name: '系红穗的竹签',
    views: ['esc', 'pots'],
    enabled: () => active() && !busy.on && !ready(),
    onDragStart: () => {},
    onDragEnd: (c) => void (c.click || c.cancelled || tooEarly()),
    onClick: tooEarly,
  });

  return {
    pin,
    /** 读档到结局 */
    restore: () => {
      parts.wet(true);
      parts.drip(Infinity);
      pin.visible = false;
      parts.setRun(DAWN);
      parts.setRaised();
      applyDawn(1);
      hud.setChrome(false);
      rig.snap('dawnStay3');
      hud.setEnded(nextLevel);
    },
    /**
     * 读档时后面的关已经接手（l4_start 立了）：晨光、镜头、结局按钮都不摆，但水钟自己要是走完以后的样子——
     * 签抽掉了、画轮停在日出、木人举着牌（不读档直接进第四关时就是这样；第八关的 chime 也当木人是举着的）
     */
    settle: () => {
      pin.visible = false;
      parts.setRun(DAWN);
      parts.setRaised();
    },
    /** 第四关接手：第三关的晨光（日斑、光柱）收掉，第四关自己有窗下的晨光 */
    dormant: () => {
      parts.wet(false);
      parts.drip(0);
      sunSpot.visible = sunShaft.visible = dawnFill.visible = false;
      sunSpot.intensity = 0;
      dawnFill.intensity = 0;
      stage.grade.uniforms.uWarm.value = 0;
    },
  };
}
