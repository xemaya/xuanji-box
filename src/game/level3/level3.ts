import * as THREE from 'three';
import { twistTracker } from '../../engine/interact';
import { clamp, ease, lerp, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { buildSegment, SEG_STEP } from '../items';
import { canvasTex, FONT_SEAL, hitMat } from '../mats';
import type { Room } from '../room';
import { buildClepsydra, GENG, HOURS, REST_T, SEG_TOP, SPOUT_ASIDE } from './clepsydra';

/**
 * 第三关《漏刻》：案角的铜壶滴漏。
 *
 *   上一关末了它自己滴了起来，可水没进壶、铜人不动
 *   → 把月壶的龙口拨回去（水路接通）、抽掉锁着浮舟的铜销 → 铜人浮起，指着「酉」
 *   → 摇水轮，这一夜跟着走：烛短下去，窗棂里的月光在案上一寸寸挪
 *   → 漏箭只有一截，走到「亥」就到头。铭牌：「箭凡三截，月之所照，箭之所藏」
 *   → 「亥」时月光落在压信的镇尺上：它是中截 → 接上，箭长到「丑」
 *   → 「子」时月光落在璇玑匣的匣顶：天心里升起末截（月光一走就沉回去）→ 接上
 *   → 走到「卯」：天亮。
 *
 * 谜面全在三处：水往哪儿落（修）、铭牌（规则）、月影（何时何处）。
 */

const CLEP_POS = new THREE.Vector3(7.15, 0, 3.7);
const CLEP_YAW = -0.14;
const CLEP_S = 0.92;
/** 水轮转多少圈走一个时辰 */
const TURNS_PER_HOUR = 0.8;
/** 这一关用得着的东西 */
const L3_ITEMS = ['lens', 'seg2', 'seg3'];

export function hints3(ctx: Ctx): string[] {
  const s = ctx.state;
  if (s.has('l3_finale')) return [];
  const spout = s.has('l3_spout');
  const pin = s.has('l3_pin');
  if (!spout && !pin)
    return [
      '案角的漏刻在滴水，壶上的铜人却不动。单击漏刻凑近看：水从最高的日壶一级一级往下落——每一壶的水都落进下一壶了吗？',
      '月壶的龙口歪向了外面，水全洒在底座上。点它（或按住往左拖），把它拨回星壶的上方。',
      '受水壶的盖上，铜人脚下还横着一根带拉环的铜销，锁着浮舟。点它，抽出来。',
    ];
  if (!spout) return ['铜销抽掉了，可受水壶里没有水进来。月壶的龙口歪向了外面，水洒在底座上。', '点月壶的龙口（或按住往左拖），把它拨回星壶的上方。'];
  if (!pin) return ['水已经一路落进了受水壶，铜人却不动——它脚下横着一根带拉环的铜销。', '点那根铜销，把它抽出来。'];
  if (!s.has('got_seg2'))
    return [
      '漏刻走起来了，可等它滴到天亮太久。按住座前那只水轮画圈——顺时针往前，逆时针往回——这一夜就跟着走；也可以直接点漏箭上的字。',
      '漏箭走到「亥」就断了。座上的铭牌刻着：「箭凡三截，月之所照，箭之所藏」。摇水轮的时候，留意案上那块月光挪到了哪里（举起透光镜，能看见它一夜要走的几站）。',
      '把时辰走到「亥」：月光正落在压过信的那条铜镇尺上（漏刻左手边的案面上），尺面浮出两个字。点它，拿走。',
    ];
  if (!s.has('l3_seg2')) return ['镇尺就是漏箭的中截。凑近漏刻，点那支漏箭，把它接上去。'];
  if (!s.has('got_seg3'))
    return [
      '箭长到了「丑」，还缺最后一截。还是那句话：月之所照，箭之所藏。过了「亥」，月光往哪儿去了？举起透光镜看看案面：这一夜月光走过的每一站，镜里都圈着。',
      '把时辰走到「子」（点漏箭上的「子」字最省事）：月光正落在璇玑匣的匣顶上。',
      '让时辰停在「子」，退回案面，点匣顶：天心里升起一截铜尺，趁月光还在把它拿走。月光一移开，它就沉回去。',
    ];
  if (!s.has('l3_seg3')) return ['最后一截也有了。凑近漏刻，点那支漏箭，把它接上去。'];
  return ['三截齐了。摇水轮（或点箭顶的「卯」字），把这一夜走到头。'];
}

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

/** 镇尺面上的刻线：月光底下才显 */
function weightMarks(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 960;
  c.height = 200;
  const g = c.getContext('2d')!;
  g.strokeStyle = g.fillStyle = '#fff';
  for (let i = 0; i <= 16; i++) {
    const x = 60 + i * 52.5;
    const big = i % 4 === 0;
    g.lineWidth = big ? 6 : 3;
    for (const top of [true, false]) {
      g.beginPath();
      g.moveTo(x, top ? 0 : c.height);
      g.lineTo(x, top ? (big ? 44 : 24) : c.height - (big ? 44 : 24));
      g.stroke();
    }
  }
  g.font = `600 112px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 4;
  g.lineJoin = 'round';
  for (const [ch, x] of [
    ['子', 270],
    ['丑', 690],
  ] as const) {
    g.strokeText(ch, x, 106);
    g.fillText(ch, x, 106);
  }
  return c;
}

const smoother = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);

export function buildLevel3(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, mats, inv } = ctx;
  const scene = stage.scene;
  const started = () => state.has('l3_start');
  const active = () => state.has('l3_start') && !state.has('l3_finale');
  const flowing = () => state.has('l3_spout') && state.has('l3_pin');
  const segCount = () => (state.has('l3_seg3') ? 3 : state.has('l3_seg2') ? 2 : 1);
  const tmax = () => SEG_TOP[segCount() - 1];

  const clock = buildClepsydra(ctx);
  clock.root.position.copy(CLEP_POS);
  clock.root.rotation.y = CLEP_YAW;
  clock.root.scale.setScalar(CLEP_S);
  scene.add(clock.root);
  clock.root.updateWorldMatrix(true, true);
  const W = (x: number, y: number, z: number) => clock.root.localToWorld(new THREE.Vector3(x, y, z));

  // ---------- 机位 ----------
  // 根机位：整张书案。匣子居中，漏刻在右前，月光从右往左走
  const deskView = rig.add({ id: 'desk3', parent: null, target: new THREE.Vector3(3.7, 1.3, 2.1), yaw: 0.26, pitch: 0.5, dist: 16.5, yawRange: Infinity, pitchMin: 0.14, pitchMax: 1.2, distMin: 9.5, distMax: 19 });
  // 不挂机位名：顶上那块地方留给漏刻读数
  const clepView = rig.add({ id: 'clep', parent: 'desk3', target: W(-0.25, 2.2, 0), yaw: CLEP_YAW + 0.24, pitch: 0.1, dist: 8.6, yawRange: 0.75, pitchMin: -0.02, pitchMax: 0.8, distMin: 3.4, distMax: 9.8 });
  const topAt = ctx.faces.top.getWorldPosition(new THREE.Vector3());
  rig.add({ id: 'top3', parent: 'desk3', target: topAt, yaw: 0, pitch: 1.05, dist: 6.4, yawRange: 0.7, pitchMin: 0.6, pitchMax: 1.45, distMin: 3.6 });
  // 字幕机位：书案让到画面上半；字幕收了再推近成可环视的常驻机位
  rig.add({ id: 'dawn', parent: null, target: new THREE.Vector3(0.4, -1.1, 1.2), yaw: -0.2, pitch: 0.22, dist: 20.5, yawRange: Infinity });
  rig.add({ id: 'dawnStay', parent: null, target: new THREE.Vector3(0.8, 1.2, 1.4), yaw: -0.12, pitch: 0.36, dist: 19, yawRange: Infinity, pitchMin: 0.1, pitchMax: 1.2, distMin: 8.5, distMax: 21 });

  // 竖屏装不下横着的一张案：换个角度，匣子在上、漏刻在下，月光从下往上走
  let portrait: boolean | null = null;
  const fitDesk = () => {
    const p = window.innerWidth / window.innerHeight < 0.85;
    if (p === portrait) return;
    portrait = p;
    if (p) {
      deskView.target.set(4.0, 0.8, 2.0);
      deskView.yaw = 0.74;
      deskView.pitch = 0.66;
      deskView.dist = 20;
      deskView.distMax = 23;
    } else {
      deskView.target.set(3.7, 1.3, 2.1);
      deskView.yaw = 0.26;
      deskView.pitch = 0.5;
      deskView.dist = 16.5;
      deskView.distMax = 19;
    }
  };
  fitDesk();

  input.addZone(clock.zone, 'clep', 'desk3', started);
  {
    const z = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.4), new THREE.MeshBasicMaterial());
    z.position.z = 0.12;
    ctx.faces.top.add(z);
    input.addZone(z, 'top3', 'desk3', started);
  }

  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };

  // =====================================================================
  //  月光：一扇看不见的窗，光斑随时辰在案上走
  // =====================================================================
  const WINDOW = new THREE.Vector3(3.5, 19, -12);
  const weightAt = room.weight.position.clone();
  const boxTop = topAt.clone();
  /** 各时辰光斑的落点：酉在漏刻上，亥在镇尺，子在匣顶，寅在案头那摞书，卯时月落 */
  const SPOTS = [W(-1.2, 0.3, 0.35), new THREE.Vector3(5.75, 0, 2.95), weightAt.clone(), boxTop.clone(), new THREE.Vector3(-3.3, 0, 1.3), new THREE.Vector3(-5.85, 0.5, 2.55), new THREE.Vector3(-9.4, 0, 3.6)];
  const moonAt = (t: number, out: THREE.Vector3) => {
    const c = clamp(t, 0, 6);
    const i = Math.min(5, Math.floor(c));
    // 在整时辰附近多停一停：落点对上的那一段更宽，好对
    return out.lerpVectors(SPOTS[i], SPOTS[i + 1], smoother(c - i));
  };
  const cookie = latticeTex();
  const moonSpot = new THREE.SpotLight(0xb4c8ff, 0, 0, 0.088, 0.25, 0);
  moonSpot.position.copy(WINDOW);
  moonSpot.map = cookie;
  moonSpot.castShadow = true;
  moonSpot.shadow.mapSize.set(1024, 1024);
  moonSpot.shadow.bias = -0.0005;
  moonSpot.shadow.normalBias = 0.03;
  moonSpot.shadow.camera.near = 8;
  moonSpot.shadow.camera.far = 40;
  moonSpot.visible = false;
  scene.add(moonSpot, moonSpot.target);
  const shaftGeo = new THREE.CylinderGeometry(0.5, 1.75, 13, 4, 1, true);
  shaftGeo.rotateY(Math.PI / 4);
  const moonShaft = new THREE.Mesh(shaftGeo, shaftMat(new THREE.Color(0.55, 0.7, 1.0)));
  moonShaft.frustumCulled = false;
  moonShaft.visible = false;
  scene.add(moonShaft);

  // 天亮：另一扇窗，暖的
  const SUN_FROM = new THREE.Vector3(-17, 13, 8);
  const SUN_AT = new THREE.Vector3(-5.6, 0.3, 2.5);
  const sunSpot = new THREE.SpotLight(0xffc48c, 0, 0, 0.125, 0.3, 0);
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
  const sunShaft = new THREE.Mesh(shaftGeo.clone(), shaftMat(new THREE.Color(1.0, 0.72, 0.42)));
  sunShaft.frustumCulled = false;
  sunShaft.visible = false;
  scene.add(sunShaft);
  // 天亮时漫进来的暖光
  const dawnFill = new THREE.DirectionalLight(0xffb070, 0);
  dawnFill.position.copy(SUN_FROM);
  scene.add(dawnFill);
  const UP = new THREE.Vector3(0, 1, 0);
  const _d = new THREE.Vector3();
  const placeShaft = (m: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3) => {
    _d.subVectors(from, to).normalize();
    m.quaternion.setFromUnitVectors(UP, _d);
    m.position.copy(to).addScaledVector(_d, 6.5);
  };
  placeShaft(sunShaft, SUN_FROM, SUN_AT);

  /** 时辰（0 = 酉 … 6 = 卯） */
  let T = clamp(state.get<number>('l3_t', 0), 0, 6);
  /** 画面上的时辰：缓缓跟上 T；水没接上时铜人歇在「酉」下面 */
  let shown = flowing() ? T : REST_T;
  /** 天亮了多少（终章） */
  let dawn = 0;
  const moonPos = new THREE.Vector3();

  const applyLight = (t: number) => {
    const c = clamp(t, 0, 6);
    moonAt(c, moonPos);
    moonSpot.target.position.copy(moonPos);
    placeShaft(moonShaft, WINDOW, moonPos);
    // 月落：过了寅时渐渐淡下去
    const set = 1 - THREE.MathUtils.smoothstep(c, 5.15, 6);
    const mk = set * (1 - dawn);
    moonSpot.intensity = 7.2 * mk;
    (moonShaft.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.075 * mk;
    sunSpot.visible = sunShaft.visible = dawn > 0.01;
    sunSpot.intensity = 22 * dawn * sunPower;
    dawnFill.intensity = 1.5 * dawn;
    stage.grade.uniforms.uWarm.value = dawn * warm;
    stage.grade.uniforms.uVignette.value = 1 - 0.35 * dawn;
    (sunShaft.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.16 * dawn;

    // 夜深下去，烛短下去；天亮时四壁回暖，烛灭
    const n = c / 6;
    const deep = Math.pow(Math.sin(Math.PI * n), 0.7);
    const m = room.mood;
    m.key = lerp(0.56 - 0.18 * deep, 0.8, dawn);
    m.fill = lerp(0.8 - 0.3 * deep, 1.7, dawn);
    m.hemi = lerp(0.85 - 0.25 * deep, 2.2, dawn);
    m.env = lerp(0.8 - 0.2 * deep, 1.5, dawn);
    m.moon = lerp(1.0, 0.3, dawn);
    m.burn = 0.88 * n;
    m.candle = (1 - 0.2 * n) * (1 - THREE.MathUtils.smoothstep(dawn, 0.25, 0.7));
    m.dust = 1 + 1.6 * dawn;
    const dim = 0.9 - 0.34 * deep;
    m.wall.setRGB(lerp(0.68 * dim, 3.1, dawn), lerp(0.78 * dim, 2.0, dawn), lerp(1.0 * dim, 1.15, dawn));
    room.applyMood();
  };

  // =====================================================================
  //  一、接通水路：月壶的龙口、锁浮舟的铜销
  // =====================================================================
  let spoutAng = state.has('l3_spout') ? 0 : SPOUT_ASIDE;
  let spoutBusy = false;
  const waterNow = () => clock.setWater(!started() ? 'dry' : state.has('l3_spout') ? 'through' : 'miss', running);
  let running = 0;

  const flowStart = async () => {
    input.locked = true;
    await wait(0.9);
    sfx.bell(293.66, 0.22, 0, 4);
    // 铜人浮起来，晃两下停在「酉」
    await tween(2.4, (k) => (shown = REST_T + (T - REST_T) * k + Math.sin(k * Math.PI * 3) * 0.05 * (1 - k)), ease.out);
    shown = T;
    input.locked = false;
    hud.say('水接上了。铜人浮起来，手指着漏箭上的「酉」。照这样一滴一滴地走，要等到天亮——座前有只水轮，按住它画圈试试。', 9);
  };

  const fixSpout = async () => {
    if (spoutBusy || state.has('l3_spout')) return;
    spoutBusy = true;
    const from = spoutAng;
    sfx.slide(0.5);
    await tween(0.55, (k) => (spoutAng = from * (1 - k)), ease.inOut);
    spoutAng = 0;
    sfx.latch();
    state.set('l3_spout');
    waterNow();
    for (let i = 0; i < 5; i++) sfx.pluck(880 + ((i * 211) % 400), 0.1, 0.2 + i * 0.3);
    spoutBusy = false;
    if (flowing()) void flowStart();
    else hud.say('龙口对正了，水一级一级落进了受水壶。铜人却还是不动——它脚下横着一根铜销。', 7);
  };
  input.add(clock.spoutHit, {
    views: ['desk3'],
    cursor: 'grab',
    enabled: () => active() && !state.has('l3_spout') && !spoutBusy,
    onDrag: (c) => {
      // 往左拖，龙口往里摆
      spoutAng = clamp(spoutAng + c.dx * 0.007, 0, SPOUT_ASIDE + 0.12);
    },
    onDragEnd: () => {
      if (spoutAng < 0.3) void fixSpout();
      else if (Math.abs(spoutAng - SPOUT_ASIDE) > 0.02) {
        const from = spoutAng;
        void tween(0.3, (k) => (spoutAng = from + (SPOUT_ASIDE - from) * k), ease.out);
      }
    },
    onClick: () => void fixSpout(),
  });

  let pinK = state.has('l3_pin') ? 1 : 0;
  let pinBusy = false;
  const pullPin = async () => {
    if (pinBusy || state.has('l3_pin')) return;
    pinBusy = true;
    sfx.slide(0.35);
    await tween(0.9, (k) => clock.setPin((pinK = k)), ease.inOut);
    sfx.click();
    state.set('l3_pin');
    pinBusy = false;
    if (flowing()) void flowStart();
    else hud.say('铜销抽出来了。可受水壶里一滴水也没进来——月壶的龙口歪向了外面，水全洒在座上。', 7);
  };
  input.add(clock.pinHit, {
    views: ['desk3'],
    enabled: () => active() && !state.has('l3_pin') && !pinBusy,
    onClick: () => void pullPin(),
    onDragEnd: (c) => {
      if (Math.hypot(c.totalDx, c.totalDy) > 24) void pullPin();
    },
  });

  // =====================================================================
  //  二、走时辰：水轮、漏箭
  // =====================================================================
  let seekTo: number | null = null;
  let bumpAt = -10;
  let bump = 0;
  let wheelGrab = false;
  let idle = 0;
  const told = { wheel: false, dry: 0, stop: 0, said: -10, weight: false, box: false, sank: false };
  const save = () => state.set('l3_t', Math.round(T * 100) / 100);

  const onStop = () => {
    if (stage.time - bumpAt < 0.7) return;
    bumpAt = stage.time;
    bump = 1;
    sfx.clunk(0.7);
    const n = segCount();
    if (n === 3) return;
    const key = `l3_stop${n}`;
    if (!state.has(key)) {
      state.set(key);
      told.said = stage.time;
      hud.say(
        n === 1
          ? '铜人的手抵住了箭顶——漏箭走到「亥」就断了，上头的榫口空着。座上的铭牌刻着：「箭凡三截，月之所照，箭之所藏」。'
          : told.box
            ? '又到头了：箭只到「丑」，还缺最后一截。——方才月光掠过匣顶的时候，那里响过一声。'
            : '又到头了：箭只到「丑」，还缺最后一截。',
        9,
      );
    } else if (stage.time - told.stop > 6) {
      told.stop = stage.time;
      hud.say(n === 1 ? '箭到头了：只到「亥」。' : '箭到头了：只到「丑」。', 3);
    }
  };

  /** 时辰走了一段：过整点敲更，到头了抵住 */
  const move = (to: number, fromWheel: boolean) => {
    const before = T;
    const max = tmax();
    let n = to;
    if (n >= max) {
      n = max;
      if (to > max + 0.004 && fromWheel) onStop();
    }
    if (n < 0) n = 0;
    if (n === before) return;
    T = n;
    const a = Math.floor(before + 1e-6);
    const b = Math.floor(n + 1e-6);
    if (a !== b) {
      sfx.drum(0.8);
      if (n > before && b >= 1 && b <= 5) sfx.bell(196 * Math.pow(1.122, b), 0.06, 0.05, 1.6);
    } else if (Math.floor(before * 4) !== Math.floor(n * 4)) sfx.gear(0.7);
    if (!told.wheel) told.wheel = true;
    if (state.has('l3_seg3') && T >= 5.97 && !state.has('l3_finale')) void finale();
  };

  const seek = (to: number) => {
    seekTo = clamp(to, 0, tmax());
  };

  const tw = twistTracker();
  input.add(clock.wheelHit, {
    views: ['desk3'],
    cursor: 'grab',
    enabled: active,
    onDragStart: () => {
      tw.reset();
      wheelGrab = true;
      seekTo = null;
    },
    onDrag: (c) => {
      const d = tw.feed(c.dx, c.dy);
      if (!d) return;
      if (!flowing()) {
        idle += d;
        if (stage.time - told.dry > 6) {
          told.dry = stage.time;
          hud.say('水轮空转着：受水壶里的铜人没动，这一夜也就没动。', 4);
        }
        return;
      }
      move(T + d / (Math.PI * 2 * TURNS_PER_HOUR), true);
    },
    onDragEnd: () => {
      wheelGrab = false;
      if (!flowing()) return;
      // 松手时离整点不远，就吸过去
      const r = Math.round(T);
      if (Math.abs(T - r) < 0.24 && r <= tmax()) seek(r);
      else save();
    },
    onClick: (c) => {
      wheelGrab = false;
      if (!flowing()) {
        hud.say('一只带握钮的水轮。按住它画圈能摇动——可水还没接进受水壶，摇也是空转。', 5);
        return;
      }
      // 点右半边往前半个时辰，左半边往回
      const centre = clock.wheel.getWorldPosition(new THREE.Vector3());
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(stage.camera.quaternion);
      const fwd = c.point.clone().sub(centre).dot(right) >= 0;
      const cur = seekTo ?? T;
      const next = fwd ? Math.floor(cur * 2 + 1 + 1e-6) / 2 : Math.ceil(cur * 2 - 1 - 1e-6) / 2;
      if (fwd && next > tmax() + 1e-6) onStop();
      seek(next);
      if (!told.wheel) hud.say('按住水轮画圈，走得更顺手：顺时针往前，逆时针往回。', 5);
    },
  });

  // ---------- 漏箭：点刻度，或者把手里的一截接上去 ----------
  const attach = async (n: 2 | 3) => {
    const id = n === 2 ? 'seg2' : 'seg3';
    input.locked = true;
    seekTo = null;
    inv.remove(id);
    const seg = clock.segs[n - 2];
    const home = clock.segPos(n - 1);
    seg.visible = true;
    sfx.slide(0.5);
    await tween(
      0.9,
      (k) => {
        seg.position.set(home.x - 0.5 * (1 - k), home.y + 0.55 * (1 - k), home.z + 0.9 * (1 - k));
        seg.rotation.z = -0.9 * (1 - k);
      },
      ease.inOut,
    );
    seg.position.copy(home);
    seg.rotation.z = 0;
    sfx.latch();
    state.set(`l3_seg${n}`);
    clock.setSegments(n);
    await wait(0.5);
    sfx.solve();
    input.locked = false;
    hud.say(n === 2 ? '中截接上了，榫口咬得严丝合缝。漏箭长到了「丑」——还缺顶上一截。' : '三截齐了，箭首的日轮立在最高处。这一夜，可以走到头了。', 7);
  };
  input.add(clock.rulerHit, {
    views: ['desk3'],
    enabled: active,
    onClick: (c) => {
      if (inv.has('seg2') && !state.has('l3_seg2')) return void attach(2);
      if (inv.has('seg3') && !state.has('l3_seg3')) return void attach(3);
      if (!flowing()) {
        hud.say('漏箭：一支錾着时辰的铜尺，立在受水壶上，铜人的手该指着它。可它只到「亥」，上头是个空榫口。', 6);
        return;
      }
      const y = clock.root.worldToLocal(c.point.clone()).y;
      const h = Math.round(clock.hourAt(y));
      if (h > tmax()) {
        hud.say(segCount() === 1 ? '箭只到「亥」，上头的榫口空着。' : '箭只到「丑」，还缺最后一截。', 4);
        seek(tmax());
        return;
      }
      seek(Math.max(0, h));
    },
  });

  input.add(clock.plaque, {
    views: ['desk3'],
    enabled: active,
    onClick: () => hud.say('铭牌：「箭凡三截　月之所照　箭之所藏」', 6),
  });

  // =====================================================================
  //  三、月之所照：镇尺（中截）、匣顶天心（末截）
  // =====================================================================
  const marksMat = new THREE.MeshBasicMaterial({ map: canvasTex(weightMarks()), color: new THREE.Color(0.8, 1.0, 1.5), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const marks = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.19), marksMat);
  marks.rotation.x = -Math.PI / 2;
  marks.position.y = 0.0875;
  marks.renderOrder = 3;
  room.weight.add(marks);
  const weightHit = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.75), hitMat());
  weightHit.position.y = 0.2;
  room.weight.add(weightHit);
  let weightLit = 0;
  const WEIGHT_HOME = room.weight.position.clone();
  input.add(weightHit, {
    views: ['desk3'],
    enabled: () => active() && !state.has('got_seg2'),
    onClick: () => {
      if (weightLit < 0.5) {
        hud.say('一条铜镇尺，压过师父那封信。尺面像是錾着什么，烛光底下看不清。', 5);
        return;
      }
      state.set('got_seg2');
      inv.add('seg2');
      hud.say('获得「漏箭·中截」——压信的镇尺，原来是漏箭的一截。', 5);
      const cam = stage.camera.position;
      void tween(
        0.5,
        (k) => {
          room.weight.position.lerpVectors(WEIGHT_HOME, cam, k * 0.3);
          room.weight.scale.setScalar(1 - 0.85 * k);
        },
        ease.in,
      ).then(() => (room.weight.visible = false));
    },
  });

  // 匣顶：璇玑原先立着的地方，底下藏着末截
  const rod = new THREE.Group();
  const rodSeg = buildSegment(mats, ['寅', '卯'], SEG_STEP / 2, SEG_STEP * 2, { glow: 0.8, finial: true });
  rodSeg.scale.setScalar(1.5);
  rod.add(rodSeg);
  // 面的局部 +Z 是世界的上：把尺竖起来，錾字的一面朝正前
  rod.rotation.x = Math.PI / 2;
  ctx.faces.top.add(rod);
  const ROD_H = (SEG_STEP * 2 + 0.24) * 1.5;
  const rodHit = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, ROD_H + 0.3, 12), hitMat());
  rodHit.position.y = ROD_H / 2;
  rod.add(rodHit);
  const rodLight = new THREE.PointLight(0xbcd4ff, 0, 7, 1.6);
  rodLight.position.set(0, 0.4, 1.2);
  ctx.faces.top.add(rodLight);
  let rodK = 0;
  let boxLit = false;
  const setRod = (k: number) => {
    rodK = k;
    rod.visible = k > 0.01 && !state.has('got_seg3');
    rod.position.z = -ROD_H - 0.1 + (ROD_H + 0.2) * ease.inOutSine(k);
    rodLight.intensity = k * 5 * (state.has('got_seg3') ? 0 : 1);
  };
  setRod(0);
  input.add(rodHit, {
    views: ['desk3'],
    enabled: () => active() && !state.has('got_seg3') && rodK > 0.8,
    onClick: () => {
      state.set('got_seg3');
      inv.add('seg3');
      hud.say('获得「漏箭·末截」——它一直立在璇玑底下，等月光来请。', 5);
      const z0 = rod.position.z;
      void tween(0.45, (k) => ((rod.position.z = z0 + 0.5 * k), rod.scale.setScalar(1 - 0.85 * k)), ease.in).then(() => setRod(0));
    },
  });

  // ---------- 镜中的月行：一夜里月光在案上走过的几站 ----------
  const trail = new THREE.Group();
  trail.visible = false;
  scene.add(trail);
  {
    const ringC = document.createElement('canvas');
    ringC.width = ringC.height = 256;
    const rg = ringC.getContext('2d')!;
    rg.strokeStyle = '#fff';
    rg.lineWidth = 6;
    rg.setLineDash([16, 12]);
    rg.beginPath();
    rg.arc(128, 128, 116, 0, Math.PI * 2);
    rg.stroke();
    const ringTex = canvasTex(ringC);
    const at = [W(-1.45, 0, 1.25).setY(0.03), SPOTS[1].clone().setY(0.03), weightAt.clone().setY(0.03), boxTop.clone().add(new THREE.Vector3(0, 0.16, 0)), SPOTS[4].clone().setY(0.03), SPOTS[5].clone().setY(0.56)];
    at.forEach((p, i) => {
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), ctx.lens.glowMat(ringTex, 0x9fd2ff, 1.3));
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(p);
      trail.add(ring);
      ctx.lens.add(ring, 0.8);
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.font = `600 100px ${FONT_SEAL}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(HOURS[i], 64, 70);
      const ch = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), ctx.lens.glowMat(canvasTex(c), 0xbfe4ff, 1.6));
      ch.rotation.x = -Math.PI / 2;
      // 字写在圈的近侧（朝着人的一边）
      ch.position.set(p.x, p.y + 0.005, p.z + (i === 3 ? 1.15 : 1.12));
      if (i === 3) ch.position.y = boxTop.y + 0.16;
      trail.add(ch);
      ctx.lens.add(ch, 1);
    });
  }

  // =====================================================================
  //  终章：天亮
  // =====================================================================
  const finale = async (instant = false) => {
    if (instant) {
      T = shown = 6;
      dawn = 1;
      trail.visible = false;
      // 进了第四关：天亮这件事留着，终幕的机位和按钮不要了
      if (state.has('l4_start')) return;
      hud.setChrome(false);
      rig.snap('dawnStay');
      hud.setEnded(nextLevel);
      return;
    }
    state.set('l3_finale');
    state.set('l3_t', 6);
    input.locked = true;
    seekTo = null;
    hud.hush();
    if (ctx.lensOn) hud.onLens?.();
    // 铜人走完最后一小段
    const t0 = T;
    await tween(1.2, (k) => (T = t0 + (6 - t0) * k), ease.out);
    await wait(0.8);
    // 晨钟
    for (let i = 0; i < 3; i++) sfx.bell(146.83, 0.3, i * 1.9, 6);
    hud.setChrome(false);
    trail.visible = false;
    void rig.go('dawn', 10);
    await tween(10, (k) => (dawn = k), ease.inOutSine);
    sfx.finale();
    await wait(2.2);
    const pick = await hud.ending(['漏箭走到了「卯」。铜人的手，停在那枚小小的日轮底下。', '师父用一座浑仪留住了那一夜，又用一座漏刻，把它还给了天亮。', '烛早就短了。窗外的光一寸一寸爬上书案，', '停在案头那摞书上——最上面一册里，露着半枚书签。'], { title: '漏 刻', stay: '留 在 这 个 清 晨', next: '第 四 关 · 卧 游' });
    void rig.go('dawnStay', 3.5);
    input.locked = false;
    hud.setEnded(nextLevel);
    if (pick === 'next') ctx.startL4?.();
  };
  const nextLevel = { label: '第四关 · 卧游 ›', go: () => ctx.startL4?.() };

  // 第四关接手之后：晨光还在，只是那盏灯挪去照摊开的册页
  let warm = 1;
  let sunPower = 1;
  ctx.l3 = {
    aimSun(at, angle, power = 1) {
      sunSpot.target.position.copy(at);
      sunSpot.angle = angle;
      sunPower = power;
      placeShaft(sunShaft, SUN_FROM, at);
    },
    tone(w) {
      warm = w;
    },
  };

  // =====================================================================
  //  每帧
  // =====================================================================
  let clockShown = false;
  stage.onUpdate((dt, t) => {
    clock.update(dt, t);
    if (!started()) return;

    // 点刻度 / 吸附：匀速走过去
    if (seekTo !== null) {
      const d = seekTo - T;
      const stepT = dt * Math.max(1.6, Math.abs(d) * 2.6);
      if (Math.abs(d) <= stepT) {
        move(seekTo, false);
        seekTo = null;
        save();
      } else move(T + Math.sign(d) * stepT, false);
    }
    const flow = flowing();
    if (flow && !input.locked) shown += (T - shown) * (1 - Math.exp(-dt * 10));
    else if (flow && state.has('l3_finale')) shown += (T - shown) * (1 - Math.exp(-dt * 10));
    bump *= Math.exp(-dt * 9);
    const speed = Math.min(1, Math.abs(T - shown) * 3);
    running += (speed - running) * Math.min(1, dt * 6);
    clock.setTime(shown - bump * 0.05 * Math.abs(Math.sin(t * 40)));
    if (!flow) clock.wheel.rotation.z = -idle;
    clock.setWater(state.has('l3_spout') ? 'through' : 'miss', running);
    clock.spout.rotation.y = spoutAng;
    applyLight(flow ? shown : 0);
    (moonShaft.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
    (sunShaft.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

    // 轮上的转向弧：水接上了、还没摇过的时候显；手里摇着最亮
    const here = rig.current === deskView || rig.current === clepView;
    const glyphTo = !active() || !flow || !here ? 0 : wheelGrab ? 0.9 : told.wheel ? 0 : 0.36 + 0.16 * Math.sin(t * 2.4);
    clock.wheelGlyph.opacity += (glyphTo - clock.wheelGlyph.opacity) * Math.min(1, dt * 8);

    // 月之所照
    const lit2 = flow && !state.has('got_seg2') && moonPos.distanceTo(weightAt) < 1.05;
    weightLit += ((lit2 ? 1 : 0) - weightLit) * Math.min(1, dt * 4);
    marksMat.opacity = weightLit * (0.85 + 0.15 * Math.sin(t * 3.1));
    // 等「箭到头了」那句说完再提镇尺，免得两句字幕互相盖掉
    if (lit2 && !told.weight && weightLit > 0.6 && !input.locked && !wheelGrab && seekTo === null && stage.time - told.said > 6.5) {
      told.weight = true;
      sfx.bell(1174.7, 0.07, 0, 2);
      hud.say('月光落在案上那条镇尺上——尺面浮出了一排银亮的刻线。', 7);
    }
    const lit3 = flow && state.has('l3_seg2') && !state.has('got_seg3') && moonPos.distanceTo(boxTop) < 1.25;
    if (lit3 !== boxLit) {
      boxLit = lit3;
      if (lit3) {
        sfx.slide(1.1, 0.7);
        sfx.bell(880, 0.08, 0.1, 2.4);
        if (!told.box) {
          told.box = true;
          hud.say('月光挪上了璇玑匣的匣顶。天心里「喀」地一响，有什么东西升了起来。', 7);
        }
      } else if (rodK > 0.3 && !state.has('got_seg3')) {
        sfx.slide(0.6, 0.5);
        if (!told.sank) {
          told.sank = true;
          hud.say('月光一移开，匣顶那东西又沉了回去。', 5);
        }
      }
    }
    if (!state.has('got_seg3')) {
      const to = boxLit ? 1 : 0;
      if (rodK !== to) setRod(clamp(rodK + Math.sign(to - rodK) * dt * (to ? 0.75 : 1.3), 0, 1));
    }

    // 读数：漏箭指到哪儿、月影落在哪儿
    const on = active() && flow && !input.locked && (here || rig.current.id === 'top3');
    if (on) {
      const r = Math.round(shown);
      const near = Math.abs(shown - r) < 0.26;
      const lo = clamp(Math.floor(shown + 1e-3), 0, 5);
      const where = moonPos.distanceTo(weightAt) < 1.05 ? (state.has('got_seg2') ? '案面' : '镇尺') : moonPos.distanceTo(boxTop) < 1.25 ? '匣顶' : shown < 0.45 ? '漏刻' : shown > 4.55 && shown < 5.45 ? '案头的书' : shown >= 5.45 ? '将落' : '案面';
      hud.setClock({
        hour: near ? `${HOURS[clamp(r, 0, 6)]}时` : `${HOURS[lo]}${HOURS[lo + 1]}之间`,
        geng: GENG[near ? clamp(r, 0, 6) : lo],
        moon: where,
        stop: segCount() < 3 && T >= tmax() - 0.01,
      });
    } else if (clockShown) hud.setClock(null);
    clockShown = on;

    if (rig.current !== deskView) fitDesk();
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    state.items = state.items.filter((i) => L3_ITEMS.includes(i));
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    moonSpot.visible = moonShaft.visible = true;
    trail.visible = true;
    waterNow();
    applyLight(flowing() ? shown : 0);
  };

  ctx.startL3 = () => {
    if (started() || input.locked) return;
    input.locked = true;
    void (async () => {
      await fadeTo(0, 1.2);
      state.set('l3_start');
      hud.clearEnded();
      ctx.l2?.dormant();
      begin();
      carry();
      rig.snap('desk3');
      await wait(0.5);
      await fadeTo(1, 1.6);
      input.locked = false;
      hud.say('星空散去，书斋里只剩水声：案角那座铜漏刻，不知何时自己滴了起来。可壶上的铜人，纹丝不动。', 9);
    })();
  };

  clock.spout.rotation.y = spoutAng;
  clock.setPin(pinK);
  clock.setSegments(segCount());
  clock.setTime(shown);
  if (state.has('got_seg2')) room.weight.visible = false;
  if (started()) {
    begin();
    if (!state.has('l4_start')) carry();
  }
  if (state.has('l3_finale')) {
    void finale(true);
    applyLight(6);
  }
}
