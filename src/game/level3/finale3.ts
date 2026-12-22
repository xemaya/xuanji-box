import { closing, nextChapter } from '../passage';
import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Room } from '../room';
import type { L3Env } from './env3';
import { L3_FLAG } from './logic';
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

/** 结局停在报时轮的第几幅：3 = 日出（0 是满月当头） */
const DAWN_SCENE = 3;

/**
 * 四、结局：抽出系红穗的竹签，两只轮子自己一格一格地走：月往西落、落山、日出；
 * 木人举起牌，晨钟三响，窗棂发白，第一缕晨光照上案面。
 * 晨光沿用旧版第三关的窗棂光斑 + 光柱（用户夸过的那一套），从左边的窗斜照到案右的小样上。
 */
export function setupFinale(
  env: L3Env,
  room: Room,
  parts: {
    pin: THREE.Object3D;
    pinHit: THREE.Mesh;
    stepRun: () => Promise<void>;
    setRun: (steps: number) => void;
    why: () => string[];
    raise: () => Promise<void>;
    setRaised: () => void;
    lamps: THREE.Light[];
  },
) {
  const { ctx, has, active, busy } = env;
  const { state, input, hud, sfx, rig, stage } = ctx;
  const scene = stage.scene;

  const SUN_FROM = onTable(-17, 13, 9);
  // 晨光落在阁门前举牌的木人身上，光斑的边扫过小样的座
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

  rig.add({ id: 'dawn3', parent: null, target: onTable(3.2, 0.6, 2.2), yaw: 0.18, pitch: 0.2, dist: 17, yawRange: Infinity });
  rig.add({ id: 'dawnStay3', parent: null, target: onTable(3.6, 1.4, 2.2), yaw: 0.26, pitch: 0.34, dist: 15.5, yawRange: Infinity, pitchMin: 0.1, pitchMax: 1.2, distMin: 8, distMax: 20 });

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
  const ready = () => has(L3_FLAG.sync);
  const finale = async () => {
    state.set(L3_FLAG.finale);
    input.locked = true;
    busy.on = true;
    if (ctx.lensOn) hud.onLens?.();
    // 抽签：先给一句，别让第一下看着像没反应（冷玩第三轮）
    hud.say('竹签抽出来了。', 2);
    sfx.slide(0.4, 0.7);
    await tween(0.7, (k) => {
      parts.pin.position.y = 0.02 + 0.5 * k;
      parts.pin.rotation.z = 0.6 * k;
    }, ease.stiff);
    parts.pin.visible = false;
    await rig.go('esc', 1.4);
    await wait(0.8);
    // 三格三幅：月往西落、落山、日出
    const SAY = ['月亮往西落。', '月亮落到了山后头。', '日出。'];
    for (let i = 0; i < DAWN_SCENE; i++) {
      void parts.stepRun();
      await wait(0.5);
      hud.say(SAY[i], 2);
      await wait(1.3);
    }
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

  input.add(parts.pinHit, {
    name: '系红穗的竹签',
    views: ['esc'],
    enabled: () => active() && !busy.on,
    onClick: () => {
      if (ready()) return void finale();
      sfx.deny();
      // 说出还差哪几处（只说哪件东西不对，不说怎么对）
      const why = has(L3_FLAG.pots) ? parts.why().join('，') : '龙头还不滴水';
      hud.say(`一根竹签别着横梁，系着红穗，是师父插的。这会儿抽了，这架钟也走不准：${why}。`, 5.5);
    },
  });

  return {
    /** 读档到结局 */
    restore: () => {
      parts.pin.visible = false;
      parts.setRun(DAWN_SCENE);
      parts.setRaised();
      applyDawn(1);
      hud.setChrome(false);
      rig.snap('dawnStay3');
      hud.setEnded(nextLevel);
    },
    /**
     * 读档时后面的关已经接手（l4_start 立了）：晨光、镜头、结局按钮都不摆，但小样自己要是走完以后的样子——
     * 签抽掉了、报时轮停在日出、木人举着牌（不读档直接进第四关时就是这样；第八关的 chime 也当木人是举着的）
     */
    settle: () => {
      parts.pin.visible = false;
      parts.setRun(DAWN_SCENE);
      parts.setRaised();
    },
    /** 第四关接手：第三关的晨光（日斑、光柱）收掉，第四关自己有窗下的晨光 */
    dormant: () => {
      sunSpot.visible = sunShaft.visible = dawnFill.visible = false;
      sunSpot.intensity = 0;
      dawnFill.intensity = 0;
      stage.grade.uniforms.uWarm.value = 0;
    },
  };
}
