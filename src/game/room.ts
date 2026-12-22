import * as THREE from 'three';
import type { Ctx } from './ctx';
import { ITEMS } from './items';
import { box, canvasTex, FONT_KAI, lathe, shadowed } from './mats';
import { buildSky, type Sky } from './sky';

export interface Room {
  setNight(k: number): void;
  sky: Sky;
  /** 案上的小物件（第二关要往里添东西） */
  props: THREE.Group;
  /** 压信的铜镇尺 */
  weight: THREE.Group;
  /**
   * 夜色之外的另一层调子（第三关：夜深、烛短、天明）：各路光的倍率、四壁的色调、
   * 烛烧掉了多少（0..1）。改完调 applyMood()。
   */
  mood: { key: number; fill: number; hemi: number; moon: number; env: number; candle: number; burn: number; wall: THREE.Color; dust: number };
  applyMood(): void;
  /** 在别处添一支烛（各关自己的位置上用），跟着 mood 一起明暗 */
  addCandle(x: number, z: number, h: number, intensity: number): THREE.Group;
  /**
   * 四壁全景图是夜里的书斋，窗里画着一轮月亮。白天的关（申时的第七关等）开局调 moonDisc(false) 把它压掉：
   * 月轮那一圈压到窗格平常的亮度，窗棂本来就暗、不动。读档时各关自己再调一次；默认 true。
   */
  moonDisc(show: boolean): void;
  /** 月轮现在亮不亮（读档自检用，第七关的 `__l7.checkLoad()`） */
  moonShown(): boolean;
}

function flameTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 86, 2, 32, 70, 58);
  gr.addColorStop(0, 'rgba(255,255,240,1)');
  gr.addColorStop(0.25, 'rgba(255,214,120,0.95)');
  gr.addColorStop(0.6, 'rgba(255,120,30,0.35)');
  gr.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.ellipse(32, 72, 20, 54, 0, 0, Math.PI * 2);
  g.fill();
  return canvasTex(c);
}

/** 书斋：一张旧案、两支烛、几件文房，四壁是服务器上生成的夜间书房 */
export function buildRoom(ctx: Ctx): Room {
  const { stage, mats } = ctx;
  const scene = stage.scene;

  // ---- 书案 ----
  const tableTex = mats.tex.table.clone();
  tableTex.wrapS = tableTex.wrapT = THREE.MirroredRepeatWrapping;
  tableTex.repeat.set(1.6, 1.0);
  tableTex.needsUpdate = true;
  const tableMat = new THREE.MeshPhysicalMaterial({ map: tableTex, color: new THREE.Color(1.25, 1.1, 1.0), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const table = box(19, 0.5, 11.5, tableMat, 0.06);
  table.position.y = -0.25;
  table.castShadow = false;
  scene.add(table);
  // 全景会从窗下平视主案。案面下要看得见牙板、缩进的四足和横枨。
  const under = new THREE.Group();
  const frame = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material = mats.woodDark) => {
    const part = box(w, h, d, material, Math.min(.04, h / 5));
    part.position.set(x, y, z);
    under.add(part);
  };
  for (const end of [-1, 1]) {
    const x = end * 8.35;
    frame(x, -.95, 0, .4, .96, 10.15);
    frame(x, -6.75, 0, .3, .29, 9.55);
    frame(x, -6.23, 0, .24, .2, 9.55);
    frame(0, -.88, end * 4.77, 16.7, .78, .39, mats.carved);
    frame(0, -1.29, end * 4.77, 16.7, .12, .45);
    for (const side of [-1, 1]) {
      const z = side * 4.77;
      frame(x, -4.74, z, .57, 8.5, .57);
      frame(x, -8.78, z, .62, .26, .62, mats.bronzeDark);
      frame(x, -1.55, z, .62, .16, .62, mats.bronzeDark);
      for (let i = 0; i < 3; i++) frame(x - end * .66, -1.38 - .16*i, z, 1.25 - .28*i, .18, .26);
    }
  }
  scene.add(under);
  const floorTex = mats.tex.table.clone();
  floorTex.wrapS = floorTex.wrapT = THREE.MirroredRepeatWrapping;
  floorTex.repeat.set(11, 16);
  floorTex.needsUpdate = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ map: floorTex, color: 0x251e19 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -9;
  scene.add(floor);

  // ---- 四壁 ----
  const roomTex = mats.tex.room.clone();
  roomTex.wrapS = THREE.MirroredRepeatWrapping;
  // 一圈四幅、镜像相接，没有接缝
  roomTex.repeat.set(4, 0.94);
  roomTex.offset.set(0, 0.06);
  roomTex.needsUpdate = true;
  const wallMat = new THREE.MeshBasicMaterial({ map: roomTex, side: THREE.BackSide, fog: false, color: new THREE.Color(0.42, 0.4, 0.4) });
  const walls = new THREE.Mesh(new THREE.CylinderGeometry(46, 46, 36, 64, 1, true), wallMat);
  walls.position.y = 2;
  walls.rotation.y = 2.2;
  scene.add(walls);
  // 月轮在 room.webp 上的位置：圆心 (790, 262) px、半径约 85 px（2048×1024，flipY 后 v = 1 - y/1024）。
  // 距离按「高度方向的 uv」量：横向 1 个 u = 2048 px = 2 个 v。四幅镜像相接，所以先把 u 折回 0..1。
  const noMoon = { value: 0 };
  wallMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoMoon = noMoon;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNoMoon;').replace(
      '#include <map_fragment>',
      `#include <map_fragment>
#ifdef USE_MAP
  if (uNoMoon > 0.0) {
    vec2 mu = vMapUv;
    mu.x = mod(mu.x, 2.0);
    mu.x = mu.x > 1.0 ? 2.0 - mu.x : mu.x;
    float md = length(vec2((mu.x - 0.3857) * 2.0, mu.y - 0.7441));
    float mk = (1.0 - smoothstep(0.085, 0.125, md)) * uNoMoon;
    vec3 mt = texture2D(map, vMapUv).rgb;
    float ml = dot(mt, vec3(0.2126, 0.7152, 0.0722));
    // 0.12（线性）≈ 窗下半截格子的亮度；比它暗的（窗棂、卷轴边）不动
    diffuseColor.rgb *= mix(1.0, min(1.0, 0.12 / max(ml, 1e-4)), mk);
  }
#endif`,
    );
  };

  // ---- 光 ----
  const key = new THREE.SpotLight(0xffd7a3, 420, 40, 0.5, 0.85, 1.7);
  key.position.set(4.5, 11, 6.5);
  key.target.position.set(0, 1.4, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.025;
  key.shadow.camera.near = 4;
  key.shadow.camera.far = 30;
  scene.add(key, key.target);
  const moon = new THREE.DirectionalLight(0x7f9be8, 0.75);
  moon.position.set(-7, 6, -8);
  scene.add(moon);
  const fill = new THREE.DirectionalLight(0xffc48a, 0.32);
  fill.position.set(-5, 3, 7);
  scene.add(fill);
  const hemi = new THREE.HemisphereLight(0x5a4a3a, 0x0c0806, 0.55);
  scene.add(hemi);

  // ---- 烛 ----
  const flameTex = flameTexture();
  const candles: { light: THREE.PointLight; flame: THREE.Sprite; wax: THREE.Mesh; h: number; base: number; seed: number }[] = [];
  const candle = (x: number, z: number, h: number, intensity: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const stick = lathe(
      [
        [0.0, 0],
        [0.42, 0],
        [0.44, 0.05],
        [0.2, 0.1],
        [0.09, 0.2],
        [0.08, h * 0.55],
        [0.14, h * 0.6],
        [0.08, h * 0.66],
        [0.08, h - 0.12],
        [0.3, h - 0.06],
        [0.32, h],
        [0.0, h],
      ],
      mats.bronze,
      32,
    );
    stick.rotation.x = -Math.PI / 2;
    g.add(stick);
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.11, 0.8, 16),
      new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.7, emissive: 0xff9a4a, emissiveIntensity: 0.25 }),
    );
    wax.position.y = h + 0.4;
    g.add(shadowed(wax));
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.2, 1.9, 1.5) }));
    flame.scale.set(0.3, 0.6, 1);
    flame.position.y = h + 1.02;
    g.add(flame);
    const light = new THREE.PointLight(0xff9a4a, intensity, 18, 1.8);
    light.position.y = h + 1.0;
    g.add(light);
    scene.add(g);
    candles.push({ light, flame, wax, h, base: intensity, seed: Math.random() * 10 });
    return g;
  };
  candle(-5.6, -2.4, 1.5, 34);
  candle(6.1, -3.1, 2.1, 26);

  // ---- 文房 ----
  const props = new THREE.Group();
  scene.add(props);
  // 线装书一摞
  const covers = [0x1e2c3e, 0x2e3a2c, 0x3a2420];
  covers.forEach((col, i) => {
    const b = new THREE.Group();
    const cover = box(1.9, 0.16, 1.35, new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }), 0.01);
    const pages = box(1.84, 0.12, 1.3, new THREE.MeshStandardMaterial({ color: 0xcdbb94, roughness: 0.95 }));
    pages.position.x = 0.04;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.9), new THREE.MeshStandardMaterial({ color: 0xd8c9a2, roughness: 0.9 }));
    label.rotation.x = -Math.PI / 2;
    label.position.set(-0.68, 0.082, -0.12);
    b.add(cover, pages, label);
    if (i === 2) {
      // 最上面一册里夹着半枚书签
      const mark = box(0.15, 0.012, 0.5, new THREE.MeshStandardMaterial({ color: 0x9c2a1f, roughness: 0.7 }), 0.004);
      mark.position.set(0.42, 0.03, 0.6);
      mark.rotation.y = 0.06;
      b.add(mark);
      const tassel = box(0.03, 0.01, 0.22, new THREE.MeshStandardMaterial({ color: 0xd6ad55, roughness: 0.6 }));
      tassel.position.set(0.42, 0.028, 0.93);
      b.add(tassel);
    }
    b.position.set(-5.9 + i * 0.07, 0.08 + i * 0.165, 2.6 - i * 0.05);
    b.rotation.y = 0.35 + i * 0.13;
    props.add(b);
  });
  // 卷轴
  const scroll = new THREE.Group();
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.3, 24), new THREE.MeshStandardMaterial({ map: mats.tex.paper, roughness: 0.9 }));
  roll.rotation.z = Math.PI / 2;
  scroll.add(roll);
  for (const sx of [-1, 1]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 14), mats.woodDark);
    knob.rotation.z = Math.PI / 2;
    knob.position.x = sx * 1.25;
    scroll.add(knob);
  }
  const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0x6b1f1a, roughness: 0.8 }));
  tie.rotation.z = Math.PI / 2;
  scroll.add(tie);
  scroll.position.set(6.6, 0.14, 0.9);
  scroll.rotation.y = 1.25;
  props.add(scroll);
  // 砚与笔
  const ink = box(1.1, 0.16, 0.8, new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.35, metalness: 0.2 }), 0.03);
  ink.position.set(-3.6, 0.08, 3.9);
  ink.rotation.y = -0.2;
  props.add(ink);
  const well = new THREE.Mesh(new THREE.CircleGeometry(0.26, 24), new THREE.MeshStandardMaterial({ color: 0x020203, roughness: 0.2, metalness: 0.6 }));
  well.rotation.x = -Math.PI / 2;
  well.position.set(-3.55, 0.165, 3.9);
  props.add(well);
  const brush = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 10), new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.6 }));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 0.9 }));
  tip.position.y = -0.95;
  tip.rotation.x = Math.PI;
  brush.add(shaft, tip);
  brush.rotation.set(Math.PI / 2 - 0.06, 0, 0.9);
  brush.position.set(-2.5, 0.12, 4.1);
  props.add(brush);
  shadowed(props);

  // ---- 师父的信 + 镇尺 ----
  const weight = new THREE.Group();
  {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 720;
    const g = c.getContext('2d')!;
    const img = mats.tex.paper.image as CanvasImageSource | undefined;
    if (img && (img as HTMLImageElement).width > 8) g.drawImage(img, 0, 0, c.width, c.height);
    else {
      g.fillStyle = '#d9c7a0';
      g.fillRect(0, 0, c.width, c.height);
    }
    g.fillStyle = 'rgba(30,18,10,0.82)';
    g.font = `34px ${FONT_KAI}`;
    g.textAlign = 'center';
    // 竖排的字迹，远看只见行气
    const lines = ['吾徒亲启', '为师一生所学尽藏此匣', '匣有四面各镇一象', '四象归位璇玑自开', '夜观北斗方知寒暑流转', '仰察列星始觉岁月推移', '当以镜照之'];
    lines.forEach((ln, i) => {
      const x = c.width - 70 - i * 62;
      [...ln].forEach((ch, j) => g.fillText(ch, x, 110 + j * 44));
    });
    g.fillStyle = '#9c3524';
    g.fillRect(45, 563, 64, 88);
    g.strokeStyle = '#f2d8ad';
    g.strokeRect(49, 567, 56, 80);
    g.fillStyle = '#f2d8ad';
    g.fillText('璇', 77, 601);
    g.fillText('玑', 77, 638);
    const tex = canvasTex(c);
    const letter = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    letter.rotation.set(-Math.PI / 2, 0, -0.28);
    letter.position.set(3.64, 0.012, 2.1);
    letter.receiveShadow = true;
    scene.add(letter);
    // 镇尺：一条扁铜尺，两头收一道金线
    const bar = box(1.0, 0.085, 0.21, mats.bronze, 0.012);
    bar.position.y = 0.0425;
    weight.add(bar);
    for (const sx of [-1, 1]) {
      const cap = box(0.035, 0.09, 0.215, mats.gold, 0.008);
      cap.position.set(sx * 0.46, 0.0435, 0);
      weight.add(cap);
    }
    weight.position.set(3.88, 0, 1.16);
    weight.rotation.y = 0.28;
    scene.add(shadowed(weight));

    // 信的机位与拾取
    ctx.rig.add({ id: 'desk', parent: 'overview', target: new THREE.Vector3(3.64, 0, 2.1), yaw: 0.25, pitch: 1.05, dist: 5.2, yawRange: 0.5, pitchMin: 0.7, pitchMax: 1.3, label: '案头' });
    const chest = new THREE.Box3(new THREE.Vector3(-2.22, .32, -1.73), new THREE.Vector3(2.22, 3.46, 1.73));
    const block = new THREE.Vector3();
    const visibleAt = (ray: THREE.Ray, distance: number) => !ray.intersectBox(chest, block) || block.distanceTo(ray.origin) > distance;
    const available = () => !ctx.state.has('l2_start') && ['overview', 'desk'].includes(ctx.rig.current.id);
    const read = () => {
      if (ctx.state.has('got_letter')) {
        ctx.inv.click('letter');
        return;
      }
      ctx.sfx.paper();
      letter.visible = false;
      ctx.state.batch(() => {
        ctx.state.set('got_letter');
        ctx.inv.add('letter', true);
      });
      void ctx.hud.showNote(ITEMS.letter.note!).then(() => {
        ctx.hud.say(ctx.inv.has('lens') ? '信纸上似乎还留着另一层墨迹。' : '信已收好。朱雀下方，有一只上闩的暗屉。', 5);
      });
    };
    letter.visible = !ctx.state.has('got_letter') && !ctx.state.has('l2_start');
    ctx.stage.onUpdate(() => { if (ctx.state.has('l2_start')) letter.visible = false; });
    for (const target of [letter, weight]) ctx.input.add(target, {
      views: ['overview'], enabled: available, visibleAt, onClick: read,
      onHover: on => { letter.material.emissive.setHex(on ? 0x432711 : 0); },
    });
    for (const [item, text] of [
      [scroll, '一卷寻常字帖。朱绳打的结，还是师父的手法。'],
      [brush, '笔尖的墨早干了。我给师父磨过许多年的墨。'],
      [ink, '砚池里留着浅浅的一圈墨痕。'],
    ] as const) ctx.input.add(item, { views: ['overview'], enabled: available, visibleAt, onClick: () => ctx.hud.say(text, 3) });
  }

  // ---- 浮尘 ----
  const DN = 420;
  const dpos = new Float32Array(DN * 3);
  const dseed = new Float32Array(DN);
  for (let i = 0; i < DN; i++) {
    dpos[i * 3] = (Math.random() - 0.5) * 16;
    dpos[i * 3 + 1] = Math.random() * 8;
    dpos[i * 3 + 2] = (Math.random() - 0.5) * 12;
    dseed[i] = Math.random() * 100;
  }
  const dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0xffd9a6, size: 0.024, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const dust = new THREE.Points(dgeo, dustMat);
  scene.add(dust);

  // ---- 终章的星空 ----
  const sky = buildSky();
  scene.add(sky.group);

  stage.onUpdate((dt, t) => {
    for (const c of candles) {
      const f = 0.86 + Math.sin(t * 9.3 + c.seed) * 0.05 + Math.sin(t * 23.1 + c.seed * 2) * 0.04 + Math.sin(t * 3.1 + c.seed) * 0.05;
      c.light.intensity = c.base * f * nightDim * mood.candle;
      const fs = 0.35 + 0.65 * mood.candle;
      c.flame.scale.set(0.3 * fs * (0.94 + (f - 0.86) * 0.9), 0.6 * fs * (0.9 + (f - 0.86) * 2.4), 1);
    }
    const p = dgeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < DN; i++) {
      let y = p.getY(i) + dt * (0.03 + (dseed[i] % 1) * 0.04);
      if (y > 8) y = 0;
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(t * 0.3 + dseed[i]) * dt * 0.03);
    }
    p.needsUpdate = true;
    sky.update(dt, t, stage.sceneHeight);
  });

  let nightDim = 1;
  let night = 0;
  const mood = { key: 1, fill: 1, hemi: 1, moon: 1, env: 1, candle: 1, burn: 0, wall: new THREE.Color(1, 1, 1), dust: 1 };
  const base = { key: key.intensity, moon: moon.intensity, fill: fill.intensity, hemi: hemi.intensity, env: scene.environmentIntensity };
  const apply = () => {
    const k = night;
    under.visible = k < .98;
    nightDim = 1 - 0.55 * k;
    key.intensity = base.key * (1 - 0.86 * k) * mood.key;
    fill.intensity = base.fill * (1 - 0.7 * k) * mood.fill;
    hemi.intensity = base.hemi * (1 - 0.5 * k) * mood.hemi;
    moon.intensity = base.moon * (1 + 1.2 * k) * mood.moon;
    scene.environmentIntensity = base.env * (1 - 0.45 * k) * mood.env;
    wallMat.color.setRGB(0.42 * (1 - k) * mood.wall.r, 0.4 * (1 - k) * mood.wall.g, 0.4 * (1 - k) * mood.wall.b);
    wallMat.opacity = 1;
    walls.visible = k < 0.98;
    sky.set(k);
    dustMat.opacity = (0.38 + 0.3 * k) * mood.dust;
    // 烛：烧短了，火苗和光跟着矮下去；灭了就只剩一截蜡
    for (const c of candles) {
      const len = 1 - 0.72 * mood.burn;
      c.wax.scale.y = len;
      c.wax.position.y = c.h + 0.4 * len;
      c.flame.position.y = c.h + 0.8 * len + 0.22;
      c.light.position.y = c.h + 0.8 * len + 0.2;
      c.flame.visible = mood.candle > 0.02;
    }
  };
  return {
    sky,
    props,
    weight,
    mood,
    applyMood: apply,
    addCandle(x: number, z: number, h: number, intensity: number) {
      const g = candle(x, z, h, intensity);
      apply();
      return g;
    },
    setNight(k: number) {
      night = k;
      apply();
    },
    moonDisc(show: boolean) {
      noMoon.value = show ? 0 : 1;
    },
    moonShown() {
      return noMoon.value === 0;
    },
  };
}
