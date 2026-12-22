import { instrument } from '../../ui/instrument';
import { passage, nextChapter, closing } from '../passage';
import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { box, canvasTex, hitMat } from '../mats';
import type { Room } from '../room';
import { buildQing, buildRack } from './bells6';
import { buildSlip, PUDU_BACK, PUDU_FRONT } from './items6';
import {
  blow,
  hear,
  hintsL6,
  L6_FLAG,
  L6_ITEM,
  L6_SAVE,
  LOCK_START,
  LU,
  LUSHU,
  sceneFromFlags,
  resumePhrase,
  LU1, SLOTS,
  toneOf,
  XIANGSHENG,
  type Lock,
  type LockEvent,
  type Src,
} from './logic';
import { buildQi } from './qi6';
import { buildStation6, FLOOR, JI, QI, RACK } from './station6';
import { capDirSpecular, envScale } from './tex6';

/**
 * 第六关《律吕》：北墙下的钟磬架、候气案（设计见 docs/levels/L6/DESIGN.md，纯逻辑在 ./logic.ts）。
 *
 * G3 垂直切片：「敲」做到成品——六口甬钟（正鼓、侧鼓）、扬槌落槌、钟晃、金声长玉声短、管口灰飞、案沿律名亮、
 * 字幕出律名、案心铜盖六槽回显、整句判（错了吹散、对了沉灰开盖）；西窗斜阳落在北墙。
 * 磬、谱牍、结局只有形，G4 接上（十二角星、黄钟管近观、末句按钮）。
 */

/** 这一关带进来的东西（契约：只有透光镜；透光镜这一关不用，跟着走） */
const L6_KEEP = ['lens'];
/** 本关的曝光（舞台默认 1.05）：午后，比夜里的第一关亮 */
const L6_EXPOSURE = 1.5;

/**
 * 敲一声以后律名那行字幕留多久（秒）。原来 1.5：字幕淡入淡出各半秒，真正看得清的不到一秒，
 * 静音的人只靠这一行认音，漏看一次就不知道刚才敲的是哪一律（冷玩 2026-12-12 #2、#8）。
 * 连着敲时后一声照旧顶掉前一声，不会积压
 */
const NAME_SEC = 3.2;
/** 冷轮廓光在案面漆上的高光上限（线性亮度）。平时远不到；只压正对反射方向时那一片 */
const SKY_GLOSS_CAP = 0.025;

/** 小钟的音高：黄钟定在 C5，其余照三分损益的律数（管长反比）；清大吕高一个八度 */
const freqOf = (lu: number, high = false) => 523.25 * (81 / LUSHU[lu]) * (high ? 2 : 1);

const RIM_NOTE = {
  title: '候气案沿',
  body: [
    // 竖排一列放得下的字数有限（手机上约 19 字、整页约 7 列）：名字连写、不隔空格，整页才不溢出。
    // 2026-12-21 第一波：把「去一留其二 / 益一加其一」「本律为首」「一钟二声」都写进这里，不再只放在提示里
    '内圈十二字（黄钟在正北）：',
    '黄大太夹姑仲蕤林夷南无应',
    '外圈十二辰：子丑寅卯辰巳午未申酉戌亥',
    '黄钟之数八十一。',
    '三分损益：去一留其二，益一加其一。',
    '隔八相生：本律为首，至仲吕而极。',
    '钟两面各一声：正鼓、侧鼓（小鸟纹）。',
  ].join('\n'),
};
const MASTER_NOTE = {
  title: '黄钟管下',
  body: '仲冬之月，律中黄钟。\n冬至夜半，候气于此；\n子正，黄钟灰飞。\n仰视，客星在角。',
  sign: '师 记',
};

/** 小几面：黑漆，朱漆双边，四角卷云 */
function jiTopCanvas(band?: CanvasImageSource): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 580;
  const g = c.getContext('2d')!;
  g.fillStyle = '#120a08';
  g.fillRect(0, 0, c.width, c.height);
  // 漆面的细微起伏
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '60,40,30'},${0.05 + Math.random() * 0.06})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 2 + Math.random() * 30, 1 + Math.random() * 2);
  }
  // 朱线、四角卷云、正中一团团凤：都是旧漆，朱色发暗，边角磨掉了
  g.strokeStyle = '#6e2416';
  g.fillStyle = '#6e2416';
  g.lineWidth = 6;
  g.strokeRect(34, 34, c.width - 68, c.height - 68);
  g.lineWidth = 2.5;
  g.strokeRect(52, 52, c.width - 104, c.height - 104);
  const cloud = (x: number, y: number, sx: number, sy: number) => {
    g.save();
    g.translate(x, y);
    g.scale(sx, sy);
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 18, Math.PI * 0.2, Math.PI * 1.9);
    g.stroke();
    g.beginPath();
    g.arc(28, 6, 11, Math.PI, Math.PI * 2.6);
    g.stroke();
    g.beginPath();
    g.moveTo(16, -12);
    g.quadraticCurveTo(60, -30, 80, 4);
    g.stroke();
    g.restore();
  };
  // 有漆画带时四角不画卷云（画成了「3」「ε」，像剪贴画——G5 美术第二轮）
  if (!band) {
    cloud(96, 96, 1, 1);
    cloud(c.width - 96, 96, -1, 1);
    cloud(96, c.height - 96, 1, -1);
    cloud(c.width - 96, c.height - 96, -1, -1);
  }
  // AI 漆面到了：几面正中一道凤鸟带（和簨同一张漆画，调成黑漆朱绘），上下各一道朱线
  // （原来正中只有几笔团凤，远看像灰板上一个钟形简笔——G5 美术第一轮）
  if (band) {
    g.drawImage(band, 70, c.height / 2 - 112, c.width - 140, 224);
    g.strokeStyle = '#6e2416';
    g.lineWidth = 3;
    for (const y of [c.height / 2 - 120, c.height / 2 + 120]) {
      g.beginPath();
      g.moveTo(70, y);
      g.lineTo(c.width - 70, y);
      g.stroke();
    }
    return c;
  }
  // 团凤：一圈卷云围着一只回首的凤（几笔），很淡
  g.save();
  g.translate(c.width / 2, c.height / 2);
  g.globalAlpha = 0.55;
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(0, 0, 150, 0, Math.PI * 2);
  g.stroke();
  for (let k = 0; k < 8; k++) {
    g.save();
    g.rotate((k / 8) * Math.PI * 2);
    g.beginPath();
    g.arc(0, -150, 16, 0.2, Math.PI * 1.8);
    g.stroke();
    g.restore();
  }
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(-70, 40);
  g.bezierCurveTo(-40, -30, 30, -40, 40, -80);
  g.bezierCurveTo(48, -104, 78, -96, 70, -72);
  g.stroke();
  g.beginPath();
  g.moveTo(-70, 40);
  g.bezierCurveTo(-20, 70, 50, 50, 80, 10);
  g.bezierCurveTo(96, -10, 120, 6, 104, 24);
  g.stroke();
  g.beginPath();
  g.moveTo(-60, 46);
  g.bezierCurveTo(-110, 90, -40, 120, -70, 70);
  g.stroke();
  g.beginPath();
  g.arc(58, -84, 5, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // 磨损：朱色一块块淡掉
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(18,10,8,${0.25 + Math.random() * 0.5})`;
    const r = 3 + Math.random() * 16;
    g.beginPath();
    g.arc(Math.random() * c.width, Math.random() * c.height, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  return c;
}

export function hints6(ctx: Ctx): string[] {
  return hintsL6((f) => ctx.state.has(f));
}

export function buildLevel6(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv, mats } = ctx;
  const scene = stage.scene;
  const has = (f: string) => state.has(f);
  const started = () => has(L6_FLAG.start);
  /** 还在解（五声句奏对以后就是结局了） */
  const playing = () => started() && !has(L6_FLAG.sheng);

  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation6(ctx);
  const rack = buildRack(ctx);
  rack.root.position.copy(RACK);
  scene.add(rack.root);
  const qi = buildQi(ctx);
  qi.root.position.copy(QI);
  scene.add(qi.root);
  // 案面、井底是平的漆面：镜头转到冷轮廓光的反射方向时整面泛成灰蓝白（2026-12-12 冷玩，通关前后都一样）。只封这盏灯在这两块面上的高光
  for (const m of qi.lacquer) capDirSpecular(m, st.sky, SKY_GLOSS_CAP);
  const toQi = (v: THREE.Vector3) => qi.root.localToWorld(v.clone());

  // 小几：黑漆小几，几上一枚谱牍
  const ji = new THREE.Group();
  {
    // 黑漆：几面描一圈朱漆双边、四角一朵卷云。漆有一层清亮的漆光（清漆层），几面有厚度、边是圆的，
    // 面下一圈牙板，腿是两块板足、下面托一根横跗
    // 漆光压低、少反环境光：原来清漆层把冷色环境光整面反上来，入关远看像一只灰蓝的方凳（G5 冷走）
    // 清漆层再薄一点：几沿那道高光原来偏蓝灰，像金属包边（G5 美术第二轮）
    // 漆面要有一道利的高光（第三轮：哑光灰紫，像刷了深色漆的板子），但不反冷色环境（第二轮：几沿发蓝）
    const lac = new THREE.MeshPhysicalMaterial({ color: 0x24100a, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.22, envMapIntensity: 0.12 });
    const faceMat = new THREE.MeshPhysicalMaterial({ map: canvasTex(jiTopCanvas()), roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.4, envMapIntensity: 0.22, polygonOffset: true, polygonOffsetFactor: -1 });
    // 几面不铺 AI 漆画：带子压在谱牍底下，露出来的两头像烧痕（G5 美术第四轮），退回朱边、四角卷云
    const top = box(3.0, 0.24, 1.7, lac, 0.06);
    top.position.y = 2.98;
    ji.add(top);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.6), faceMat);
    face.rotation.x = -Math.PI / 2;
    face.position.y = 3.101;
    ji.add(face);
    for (const sz of [-1, 1]) {
      const apron = box(2.5, 0.26, 0.06, lac, 0.02);
      apron.position.set(0, 2.74, sz * 0.7);
      ji.add(apron);
    }
    for (const sx of [-1, 1]) {
      const leg = box(0.16, 2.8, 1.4, lac, 0.04);
      leg.position.set(sx * 1.3, 1.5, 0);
      ji.add(leg);
      const foot = box(0.3, 0.14, 1.62, lac, 0.05);
      foot.position.set(sx * 1.3, 0.07, 0);
      ji.add(foot);
    }
    ji.traverse((o) => ((o as THREE.Mesh).castShadow = (o as THREE.Mesh).receiveShadow = true));
    // 上面两个 envMapIntensity 在 three r180 里不起作用（材质自己没挂 envMap 时只认场景的强度），几面一直整片反着环境光。
    // G5 关口提了曝光以后几面反成一片灰：用 envScale 真正压下去
    ji.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material === lac || m.material === faceMat)) envScale(m, m.material === lac ? 0.12 : 0.22);
    });
  }
  ji.position.copy(JI);
  ji.rotation.y = -0.3;
  scene.add(ji);
  const slip = buildSlip(mats);
  slip.position.set(0.1, 3.13, 0);
  // 牍顺着几的长边放，字头朝东（镜头从西边、顺着牍看下去，钟磬架在后面）
  slip.rotation.y = Math.PI / 2 + 0.06;
  ji.add(slip);
  const slipZone = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.6, 1.0), hitMat());
  slipZone.position.set(0.1, 3.23, 0);
  ji.add(slipZone);

  // 磬：井里一具、挂上以后在架上（同一个模型挪来挪去）
  const qing = buildQing(mats).root;
  qing.scale.setScalar(0.84);
  const qingZone = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.5, 0.6), hitMat());
  qingZone.position.set(0.27, -0.55, 0);
  qing.add(qingZone);
  const placeQing = (where: 'well' | 'hook' | 'none') => {
    qing.removeFromParent();
    qing.visible = where !== 'none';
    const cord = rack.qingAt.getObjectByName('cord');
    if (cord) cord.visible = where === 'hook';
    // 挂上以后 C 形钩收掉，绳系在钩杆上（剪影像衣架——G5 美术第二、四轮）；空钩照旧是线索
    rack.hook.children[1].visible = where !== 'hook';
    if (where === 'well') {
      qi.wellAt.add(qing);
      qing.position.set(-0.1, 0.12, 0.25);
      qing.rotation.set(-Math.PI / 2, 0, 0.2);
    } else if (where === 'hook') {
      rack.qingAt.add(qing);
      // 倨孔（磬本地 (0, -0.12)）正套在钩上；鼓长而重，挂起来鼓那头微微往下沉
      const tilt = -0.12;
      const r = 0.12 * qing.scale.x;
      qing.position.set(-r * Math.sin(tilt), r * Math.cos(tilt), 0);
      qing.rotation.set(0, 0, tilt);
    }
  };

  // =====================================================================
  //  机位
  // =====================================================================
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** 入关：从架子左前方斜看，钟磬架是主角，候气案压在前景下沿，小几挨着架脚 */
  rig.add({ id: 'hall6', parent: null, target: V(1.0, -3.4, -31), yaw: -0.36, pitch: 0.3, dist: 22, yawRange: 0.6, pitchMin: 0.1, pitchMax: 0.75, distMin: 14, distMax: 23 });
  /** 操作：正面，六口钟、十二个点区、十二个管口同时在画面里；架端空钩（挂磬）要落在右边物品栏左侧，不被它压住（G4 第 2 道） */
  rig.add({ id: 'play6', parent: 'hall6', target: V(0.2, -4.6, -30.5), yaw: 0.0, pitch: 0.4, dist: 20.5, yawRange: 0.35, pitchMin: 0.12, pitchMax: 0.75, distMin: 10, distMax: 22, label: '钟磬架' });
  /** 候气案近观：读案沿、看铜盖六槽 */
  rig.add({ id: 'qi6', parent: 'play6', target: V(QI.x, FLOOR + 4, QI.z + 0.4), yaw: 0, pitch: 1.0, dist: 9.6, yawRange: 0.7, pitchMin: 0.55, pitchMax: 1.35, distMin: 6, distMax: 12, label: '候气案' });
  rig.add({ id: 'ji6', parent: 'hall6', target: V(JI.x - 0.3, FLOOR + 3.1, JI.z), yaw: 1.75, pitch: 1.0, dist: 4.6, yawRange: 0.6, pitchMin: 0.4, pitchMax: 1.3, distMin: 3.2, distMax: 8, label: '小几' });
  {
    const rz = new THREE.Mesh(new THREE.BoxGeometry(18, 12, 4), new THREE.MeshBasicMaterial());
    rz.position.set(0, 6, 0);
    rack.root.add(rz);
    input.addZone(rz, 'play6', 'hall6', started);
    const qz = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 4.3, 24), new THREE.MeshBasicMaterial());
    qz.position.y = 2.1;
    qi.root.add(qz);
    input.addZone(qz, 'qi6', 'hall6', started);
    const qz2 = qz.clone();
    qi.root.add(qz2);
    input.addZone(qz2, 'qi6', 'play6', started);
    const jz = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.4, 2), new THREE.MeshBasicMaterial());
    jz.position.y = 1.7;
    ji.add(jz);
    input.addZone(jz, 'ji6', 'hall6', started);
  }

  // =====================================================================
  //  击钟 → 灰飞 → 声锁
  // =====================================================================
  let lock: Lock = { ...LOCK_START, slots: [] };
  let busy = false;
  const told = { lid: false, wrong: 0, first: false, lens: false, blow: false };

  const ring = (src: Src, part?: number) => {
    const lu = toneOf(src);
    if (src === 'qing') {
      // 玉声：清、短
      sfx.bell(freqOf(lu), 0.13, 0, 1.0);
      sfx.bell(freqOf(lu) * 3.01, 0.03, 0, 0.5);
    } else sfx.bell(freqOf(lu, src === 'c5'), src[0] === 'z' ? 0.2 : 0.17, 0, src[0] === 'z' ? 3.6 : 3.0);
    void rack.strike(src, part);
    qi.puff(lu);
    qi.flash(lu);
  };

  const judge = async (full: number[], ev: LockEvent, phase: Lock['phase']) => {
    busy = true;
    input.locked = true;
    await wait(0.4);
    qi.showSlots(full);
    await wait(0.7);
    if (ev === 'wrong') {
      qi.scatter();
      sfx.slide(0.25, 0.5);
      told.wrong++;
      // 每一回判错都有一句（原来只说头一回：第二回起槽空了、屏幕上却没有字，像没判——冷玩 2026-12-12 #13）。
      // 说什么只跟「第几回错」走，不看这一句对了几声（诚实条件 4）。
      // 第二回顺带交代铜盖能吹（#9：敲错一声只能硬敲满六槽等它散；吹灰一直有，只是没人告诉过）；自己吹过的人不用再说
      if (told.wrong === 1) hud.say('六道槽满了。铜盖上的灰「噗」地一口吹散，槽空了——这一句不是它要听的。', 6);
      else if (told.wrong === 2 && !told.blow) {
        told.blow = true;
        hud.say('灰又吹散了——这一句也不是。敲错了不必敲满六声：凑近圆案，点一下铜盖，槽里的灰就吹掉了。', 8);
      } else hud.say('灰又吹散了，槽空了——这一句也不是。', 4);
      input.locked = false;
      busy = false;
      return;
    }
    // 对了：灰沉下去，六根管照刚才那一句的次序再飞一遍
    sfx.latch();
    await tween(0.9, (k) => qi.setSink(k), ease.inOut);
    for (const lu of full) {
      qi.puff(lu, 0.7);
      qi.flash(lu);
      sfx.bell(freqOf(lu), 0.05, 0, 1.2);
      await wait(0.34);
    }
    if (phase === 'shu') {
      state.set(L6_FLAG.shu);
      placeQing('well');
      void rig.go('qi6', 1.4);
      sfx.slide(1.2, 0.8);
      await tween(1.6, (k) => qi.setLid(k), ease.inOut);
      sfx.solve();
      hud.say('灰沉了下去。铜盖慢慢转开——案心的井里卧着一具玉磬。', 7);
    } else {
      state.set(L6_FLAG.sheng);
      await finale();
    }
    input.locked = false;
    busy = false;
  };

  // 只回显本句奏过的音，不泄露对错或下一音。静音、远景和触屏都能检查自己的演奏。
  const phrase = instrument(ctx, 'tune', () =>
    playing() && !busy && ['play6', 'qi6'].includes(rig.current.id) && sceneFromFlags(has).listening);
  const keep = () => state.set(L6_SAVE.phrase, { phase: lock.phase, slots: [...lock.slots] });
  const undo = phrase.button('撤一音', () => {
    if (!lock.slots.length) return;
    lock = { ...lock, slots: lock.slots.slice(0, -1) };
    keep();
    qi.showSlots(lock.slots);
    sfx.tick();
  });
  const clear = phrase.button('吹灰', () => {
    if (!lock.slots.length) return;
    lock = blow(lock);
    keep();
    told.blow = true;
    qi.scatter();
    sfx.slide(.2, .4);
    hud.say('六槽已空，可重奏。', 2.5);
  });
  phrase.watch(() => {
    phrase.show(Array.from({ length: SLOTS }, (_, i) => LU1[lock.slots[i]] ?? '﹘').join(' '));
    undo.disabled = clear.disabled = !lock.slots.length;
  });

  const listen = (lu: number) => {
    const sc = sceneFromFlags(has);
    if (sc.qingInHand) {
      hud.say(`${LU[lu]}。磬还在手里，六槽没有接音。钟架尽头有一只空钩。`, 5);
      return;
    }
    if (!sc.listening || !playing()) return;
    if (lock.phase !== sc.phase) lock = { phase: sc.phase, slots: [] };
    const before = lock;
    const r = hear(before, lu);
    lock = r.lock;
    keep();
    if (r.ev === 'fill') {
      const shown = r.lock.slots;
      void wait(0.4).then(() => {
        if (lock.slots === shown) qi.showSlots(shown);
      });
      return;
    }
    void judge([...before.slots, lu], r.ev, before.phase);
  };

  const sides = () => state.get<number>(L6_SAVE.sides, 0);
  const strike = (src: Src, part?: number) => {
    const lu = toneOf(src);
    ring(src, part);
    hud.say(LU[lu], NAME_SEC);
    if (src[0] === 'c') {
      const i = Number(src.slice(1));
      if (!(sides() & (1 << i))) state.set(L6_SAVE.sides, sides() | (1 << i));
      if (!has(L6_FLAG.side)) {
        state.set(L6_FLAG.side);
        hud.say(`${LU[lu]}——敲在小鸟上，飞灰的是另一根管：这口钟的侧面另有一个音。`, 6);
      }
    }
    if (!told.first) {
      told.first = true;
      if (!has(L6_FLAG.side) && src[0] === 'z') hud.say(`${LU[lu]}。钟一响，案上那根管口就飞起一缕灰。`, 4);
    }
    listen(lu);
  };

  // 六口钟、十二个点区；钟身上半和甬也能点，敲正鼓（G5 冷玩第二轮：点在钟的上半截没反应）
  rack.bells.forEach((b, i) => {
    const bind = (z: THREE.Mesh, part: number) => {
      const src = (part === 0 ? `z${i}` : `c${i}`) as Src;
      input.add(z, {
        views: ['play6'],
        enabled: () => started() && !has('l7_start') && !busy,
        cursor: 'pointer',
        onHover: (on) => (glowTo.set(b.glows[part], on ? 1 : 0), hoverLabel(src, on)),
        onDragStart: () => rack.raise(src, part),
        onClick: () => strike(src, part),
      });
    };
    b.zones.forEach((z, part) => bind(z, part));
    for (const z of b.upper) bind(z, 0);
  });
  const glowTo = new Map<THREE.Mesh, number>();
  /** 认出过的侧鼓：悬停直接报律名 */
  const hoverLabel = (src: Src, on: boolean) => {
    if (!on || src[0] !== 'c' || src === 'qing') return;
    const i = Number(src.slice(1));
    if (sides() & (1 << i)) hud.say(`侧鼓 · ${LU[toneOf(src)]}`, 1.2);
  };

  // 磬：挂上以后能敲
  input.add(qingZone, {
    views: ['play6'],
    enabled: () => started() && !busy && sceneFromFlags(has).qingHung,
    cursor: 'pointer',
    onDragStart: () => rack.raise('qing'),
    onClick: () => strike('qing'),
  });
  // 架端空钩：挂磬
  input.add(rack.hookZone, {
    views: ['play6'],
    enabled: () => playing() && !busy && !sceneFromFlags(has).qingHung,
    onClick: () => {
      if (!sceneFromFlags(has).qingInHand) return void hud.say('架端一只空钩，钩口朝外，空着。', 4);
      if (!inv.use(L6_ITEM.qing)) return;
      state.set(L6_FLAG.qing);
      placeQing('hook');
      sfx.clunk(0.6);
      // 挂上去自己轻轻一响：只是试声，不进声锁（不然五声句的头一个音白送了）
      void wait(0.5).then(() => ring('qing'));
      void wait(0.6).then(() => hud.say('磬挂上了。敲一下——林钟那根管口飞起灰来。', 6));
    },
  });

  // 候气案：案沿（读）、铜盖（吹散）、井（拿磬）
  input.add(qi.zones.rim, {
    views: ['qi6'],
    enabled: started,
    // 案沿的点区罩着整个案面：铜盖、井口能响应时让给它们
    fallback: true,
    onClick: () => void hud.showNote(RIM_NOTE),
  });
  input.add(qi.zones.lid, {
    views: ['qi6'],
    enabled: () => playing() && !busy && sceneFromFlags(has).listening,
    onClick: () => {
      if (lock.slots.length) {
        told.blow = true;
        lock = blow(lock);
        keep();
        qi.scatter();
        sfx.slide(0.2, 0.4);
        hud.say('吹一口气，槽里的灰散了。', 2.5);
      } else if (!told.lid) {
        told.lid = true;
        hud.say('铜盖上一圈六道细槽，积着薄灰。盖子纹丝不动。', 5);
      } else hud.say('六道细槽，空着。', 2);
    },
  });
  input.add(qi.zones.well, {
    views: ['qi6', 'play6'],
    enabled: () => playing() && !busy && sceneFromFlags(has).qingInWell,
    onClick: () => {
      state.set(L6_FLAG.qingGot);
      placeQing('none');
      inv.add(L6_ITEM.qing);
      sfx.pickup();
      hud.say('磬股刻着「宫生徵，徵生商，商生羽，羽生角」。架端还空着一钩。', 7);
      void tween(1.2, (k) => qi.setLid(1 - k), ease.inOut);
    },
  });
  // 小几上的谱牍。结局以后它放回了几上（交接契约：本关自己清掉）：点它回一句，
  // 不然像是「拿走的东西又回来了、点了没反应」（冷玩 2026-12-12 #12）
  input.add(slipZone, {
    views: ['ji6', 'hall6'],
    enabled: () => (playing() && !has(L6_FLAG.slip)) || (started() && has(L6_FLAG.finale) && !busy),
    onClick: () => {
      if (has(L6_FLAG.finale)) return void hud.say('谱牍搁回了小几上。曲子奏完了。', 4);
      state.set(L6_FLAG.slip);
      slip.visible = false;
      inv.add(L6_ITEM.slip);
      sfx.paper();
      hud.say('获得「谱牍」——一行数，像是师父记的曲谱。末尾一行小字。', 6);
    },
  });
  // 谱牍：翻开读，两面（翻到背面记 l6_back）
  const readSlip = (i: number): Promise<void> => {
    if (i === 1 && !has(L6_FLAG.back) && started()) state.set(L6_FLAG.back);
    return hud.showNote(i === 0 ? { title: '谱 牍', body: PUDU_FRONT } : { title: '谱牍 · 背', body: PUDU_BACK }, { labels: ['正面', '背面'], at: i, go: (j) => void readSlip(j) });
  };
  inv.readers.set(L6_ITEM.slip, () => {
    sfx.paper();
    void readSlip(0);
  });

  // =====================================================================
  //  结局：玉振 → 十二管依相生之序灰飞、连成一颗缺一角的十二角星 → 镜头抬到北墙 →
  //  星淡下去、灰落回管口 → 黄钟管升起（师父那一条）→ 斜阳移开
  // =====================================================================
  const top = FLOOR + qi.top;
  // 结局专用机位：星（候气案上方，俯看）、抬头（北墙）
  rig.add({ id: 'star6', parent: 'play6', target: V(QI.x, top + 1.2, QI.z - 0.3), yaw: 0, pitch: 0.92, dist: 10.5, yawRange: 0.2, pitchMin: 0.6, pitchMax: 1.2, distMin: 8, distMax: 14 });
  rig.add({ id: 'rise6', parent: 'play6', target: V(RACK.x - 0.5, FLOOR + 11, RACK.z - 1), yaw: 0, pitch: -0.04, dist: 24, yawRange: 0.2, pitchMin: -0.2, pitchMax: 0.4, distMin: 16, distMax: 26 });
  const finale = async () => {
    if (ctx.lensOn) hud.onLens?.();
    // 1. 玉振：挂着的磬同声相应，自己长长地振起来，林钟管先飞一缕
    sfx.bell(freqOf(7), 0.12, 0.15, 3.2);
    rack.hum(true);
    qi.puff(7, 0.8);
    qi.flash(7);
    hud.say('最后一声落在磬上。磬自己振了起来，嗡——久久不歇。', 5);
    await wait(1.6);
    // 2. 十二管依相生之序灰飞，每一缕和上一缕连成一道亮线
    await rig.go('star6', 1.8);
    let prev = -1;
    for (const lu of XIANGSHENG) {
      qi.puff(lu, 1.25);
      qi.flash(lu);
      sfx.bell(freqOf(lu), 0.04, 0, 1.6);
      if (prev >= 0) void qi.streak(prev, lu, 0.5);
      prev = lu;
      await wait(0.68);
    }
    // 3. 到仲吕停住：从仲吕往黄钟那一道走到一半就散了，星的最后一角缺着
    await wait(0.4);
    sfx.bell(freqOf(5) * 1.5, 0.025, 0, 1.2);
    await qi.streak(prev, XIANGSHENG[0], 1.1, 0.5);
    hud.say('仲吕再往下生，回不到黄钟了。星缺着最后一角。', 6);
    await wait(1.2);
    void rig.go('rise6', 3.2);
    // 星是贴着管口画的；镜头抬起来时整颗升到半空，留在钟架底下
    void tween(3.2, (k) => qi.starLift(k), ease.inOut);
    await wait(3.6);
    // 4. 星淡下去，灰落回管口；铜盖转开，黄钟管从井里升起
    void rig.go('play6', 2.4);
    void tween(3.2, (k) => qi.starFade(k));
    await wait(1.6);
    await tween(1.2, (k) => qi.setLid(k), ease.inOut);
    qi.huangzhong.visible = true;
    sfx.rumble(1.6);
    void tween(2.6, (k) => qi.hzLight(k), ease.inOut);
    await tween(2.0, (k) => (qi.huangzhong.position.y = qi.top - 2.75 + 2.55 * k), ease.out);
    hud.say('案心升起一根铜管——师父的黄钟管。管下压着一张字条。', 5);
    await wait(1.2);
    await hud.showNote(MASTER_NOTE);
    // 5. 斜阳从钟架上移开
    await tween(4, (k) => st.setHour(k), ease.inOut);
    state.set(L6_FLAG.finale);
    carry();
    slip.visible = true;
    const pick = await closing(ctx, 6, '留在钟架前');
    input.locked = false;
    hud.setEnded(nextChapter(ctx, 7));
    // judge 和读档重演都在 finale 返回以后解锁。切场完成以前不把锁提前交回去。
    if (pick === 'next') await ctx.startL7?.();
  };
  // 黄钟管：结局后点它拿到眼前看（不进物品栏，放下就回到案心）
  {
    const hz = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.4, 12), hitMat());
    hz.position.y = 1.05;
    qi.huangzhong.add(hz);
    input.add(hz, {
      views: ['play6', 'qi6'],
      enabled: () => started() && !has('l7_start') && has(L6_FLAG.finale) && !inv.isExamining,
      cursor: 'pointer',
      onClick: () => inv.examine(L6_ITEM.huangzhong),
    });
  }

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt) => {
    const on = started();
    st.root.visible = rack.root.visible = qi.root.visible = ji.visible = on;
    if (!on) return;
    rack.update(dt);
    qi.update(dt);
    // 本关用不着透光镜：举起来说一句，别让人满屋子照（G5 冷玩代理照了二十来下）。只说一次
    if (ctx.lensOn && !told.lens && !busy && !has(L6_FLAG.finale)) {
      told.lens = true;
      hud.say('举起镜子，钟架、圆案都照不出什么。看钟响时，哪根管的灰飞了起来。', 6);
    }
    for (const b of rack.bells)
      for (const g of b.glows) {
        const m = g.material as THREE.MeshBasicMaterial;
        const to = (glowTo.get(g) ?? 0) * 0.22;
        m.opacity += (to - m.opacity) * (1 - Math.exp(-dt * 12));
      }
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  /** 物品栏照 flag 重排：透光镜 + 手上该有的谱牍、磬（前面的关在读档时会按它们的清单筛，这里按 flag 补回来） */
  const carry = () => {
    if (has(L6_FLAG.sheng) && !has(L6_FLAG.qing)) state.set(L6_FLAG.qing);
    const sc = sceneFromFlags(has);
    const items = state.items.filter((i) => L6_KEEP.includes(i));
    if (has(L6_FLAG.slip) && !has(L6_FLAG.finale)) items.push(L6_ITEM.slip);
    if (sc.qingInHand) items.push(L6_ITEM.qing);
    state.items = items;
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    st.setOn(1);
    st.setHour(has(L6_FLAG.finale) ? 1 : 0);
    // 午后：书斋其余地方照旧沉暗，烛不点；光只从西窗来
    const m = room.mood;
    m.key = 0.16;
    m.fill = 0.22;
    m.hemi = 0.42;
    m.env = 0.42;
    m.moon = 0.02;
    m.candle = 0.25;
    m.dust = 1.5;
    m.wall.setRGB(1.1, 0.94, 0.78);
    room.applyMood();
    stage.grade.uniforms.uWarm.value = 0.3;
    stage.grade.uniforms.uVignette.value = 1;
    stage.grade.uniforms.uLensMask.value = 0;
    // 午后的曝光（G5 关口：玩家机位平均只有第一关一半亮，第一关是夜里）：灯的比例不动——斜阳最亮、角落最暗——只把整张抬上去。
    // 全局的设置：第七关开局要按自己的时辰设回（交接契约见 DESIGN）
    stage.renderer.toneMappingExposure = L6_EXPOSURE;
  };
  const restore = () => {
    const sc = sceneFromFlags(has);
    lock = resumePhrase(sc, state.get(L6_SAVE.phrase, null));
    qi.showSlots(lock.slots);
    qi.setLid(sc.lidOpen || sc.huangzhongUp ? 1 : 0);
    placeQing(sc.qingInWell ? 'well' : sc.qingHung ? 'hook' : 'none');
    qi.huangzhong.visible = sc.huangzhongUp;
    qi.huangzhong.position.y = sc.huangzhongUp ? qi.top - 0.2 : qi.top - 2.75;
    slip.visible = sc.slipOnTable;
  };

  ctx.startL6 = passage(ctx, 6, 'hall6', () => {
    ctx.l4?.dormant();
    begin();
    carry();
    restore();
  }, () => {
    sfx.bell(freqOf(7) / 2, 0.07, 0.2, 4.5);
    void wait(0.7).then(() => {
      qi.puff(7, 0.9);
      qi.flash(7);
    });
  });

  // 竖屏（手机竖持）的横向视角不到横屏的一半：照第一关 fitL1Views 的办法按内容宽度退远（G5 竖屏查出六口钟装不下）。
  // 宽屏（宽高比 ≥ 1.2）一点不动，和截图基准一致。本关物品最多三格，竖屏时那一列在钟架上方，不占横向，所以用整个屏宽。
  // 内容半宽默认取横屏 4:3 下物品栏左边那块看得到的宽度；钟磬架单列：黄钟左缘到挂上的磬右端（x -8 … 7.6）。
  // 退远有上限：镜头不过书案前沿（z = -3），不然第一关的匣子挡在前景；钟磬架是往下俯看的，镜头可以退到书案上方（z = 1）。
  const FIT6: Record<string, { cx?: number; half?: number; zMax?: number }> = {
    hall6: {},
    play6: { cx: -0.2, half: 7.6, zMax: 1 },
    qi6: {},
    ji6: {},
    star6: {},
    rise6: { zMax: -8 }, // 平视北墙：书案的前沿会横在画面底下
  };
  const fitBase6 = new Map<string, { target: THREE.Vector3; dist: number; distMax: number }>();
  const fitL6Views = () => {
    const w = window.innerWidth;
    const cam = stage.camera;
    const tH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    const usable = (w - 16) / w;
    for (const [id, f] of Object.entries(FIT6)) {
      const v = rig.views.get(id);
      if (!v) continue;
      if (!fitBase6.has(id)) fitBase6.set(id, { target: v.target.clone(), dist: v.dist, distMax: v.distMax ?? v.dist * 1.15 });
      const b = fitBase6.get(id)!;
      const room = ((f.zMax ?? -3) - b.target.z) / Math.max(0.2, Math.cos(v.pitch) * Math.cos(v.yaw));
      // 0.3875 = tan18° × 4/3 × 0.895（横屏 4:3、让开物品栏以后的半宽系数）
      const need = Math.min((f.half ?? b.dist * 0.3875) / (tH * usable), Math.max(b.dist, room));
      if (cam.aspect >= 1.2 || need <= b.dist) {
        v.target.copy(b.target);
        v.dist = b.dist;
        v.distMax = b.distMax;
      } else {
        v.dist = need;
        v.distMax = Math.max(b.distMax, need * 1.1);
        v.target.copy(b.target);
        if (f.cx !== undefined) v.target.x = f.cx;
      }
      rig.refit(v);
    }
  };
  fitL6Views();
  window.addEventListener('resize', fitL6Views);

  restore();
  if (started()) {
    // 前面的关读档时会摆出它们的结局、按它们的清单筛物品栏：第六关开始以后统统收掉
    ctx.l4?.dormant();
    hud.clearEnded();
    begin();
    if (!has('l7_start')) carry();
  }
  if (has(L6_FLAG.finale)) {
    if (!has('l7_start')) {
      hud.setChrome(false);
      rig.snap('play6');
      hud.setEnded(nextChapter(ctx, 7));
    }
    // 案上那层缺一角的灰线星（结局演完留下的）、黄钟管那盏暖灯
    qi.starRest([...XIANGSHENG.slice(1).map((lu, i) => [XIANGSHENG[i], lu, 1] as const), [XIANGSHENG[XIANGSHENG.length - 1], XIANGSHENG[0], 0.5] as const]);
    qi.hzLight(1);
  } else if (has(L6_FLAG.sheng)) {
    // 结局演到一半关了页面（五声句已经奏对、结局 flag 还没落）：续启以后从头再演一遍结局。
    // 不然这时钟已经不响（playing() 为假）、结局又不来，玩家卡死（G5 读夹具 l6_sheng 查出）。
    // 等标题页过去、主程序放开输入再演（主程序建完各关以后先锁住输入，续启或 ?play 时放开）
    rig.snap('play6');
    busy = true;
    // 场景摆回奏对那一刻：铜盖合着、黄钟管还在案里（restore 按「结局后」摆的）
    qi.setLid(0);
    qi.starClear();
    qi.hzLight(0);
    qi.huangzhong.visible = false;
    qi.huangzhong.position.y = qi.top - 2.75;
    const replay = () => {
      if (input.locked) return void setTimeout(replay, 200);
      input.locked = true;
      setTimeout(() => void finale().then(() => ((input.locked = false), (busy = false))), 800);
    };
    setTimeout(replay, 0);
  }

  ctx.l6 = {
    dormant() {
      busy = true;
      // 接手斜阳的第七关有自己的轮廓光。收掉这里朝整间屋投射的冷补光。
      st.kick.intensity = 0;
      st.sky.intensity = 0;
      st.kick.visible = st.sky.visible = false;
    },
    // 第八关夜里关掉本关午后那几盏灯（斜阳、光柱不碰，归第八关管）：只由第八关在 l8_start 以后调（主 session 2026-12-10 准的，只加不改）
    night8() {
      st.night8();
    },
    strike(lu: number, side = false) {
      const i = side ? [0, 1, 2, 3, 4, 5].find((k) => toneOf(`c${k}` as Src) === lu) : [0, 1, 2, 3, 4, 5].find((k) => toneOf(`z${k}` as Src) === lu);
      if (lu === 7 && sceneFromFlags(has).qingHung && i === undefined) return ring('qing');
      const src = (i === undefined ? null : `${side ? 'c' : 'z'}${i}`) as Src | null;
      if (src) ring(src);
      else qi.puff(lu);
    },
    puff(lu: number) {
      qi.puff(lu);
    },
    qing(long = false) {
      // 磬自己嗡一声（第七关「心回」、合奏用）：不落槌；磬挂着才响，林钟管同声飞灰
      if (sceneFromFlags(has).qingHung) {
        sfx.bell(freqOf(7), long ? 0.1 : 0.07, 0.12, long ? 3.2 : 1.8);
        sfx.bell(freqOf(7) * 3.01, 0.02, 0.12, long ? 1.4 : 0.8);
        rack.hum(long);
      }
      qi.puff(7, long ? 1 : 0.8);
      qi.flash(7);
    },
    // 斜阳只有一个：第六关建、演到未末；第七关开局接过去调到申时，从此归第七关管（主 session 2026-12-09 定）。
    // 第六关之后只在读档时摆一次（begin：未末），第七关在它后面建，读档时要再设一次
    sun() {
      return { light: st.sun, shaft: st.shaft };
    },
    // 黄钟管那束光（0 … 1，就是 qi.hzLight）：第七关开局压到弱值，之后归第七关管；第六关只在读档时摆回 1
    hz(k: number) {
      qi.hzLight(Math.min(1, Math.max(0, k)));
    },
  };
  // 验收用的把手（只在开发版）
  if (import.meta.env.DEV) (window as unknown as { __l6: unknown }).__l6 = { rack, qi, st, strike, get lock() { return lock; }, toQi };
}
