import * as THREE from 'three';
import { ease, tween } from '../engine/tween';
import type { Ctx } from './ctx';
import { ITEMS, setKeyTeeth } from './items';

/** 物品栏 + 察看层。手上同一时刻只"拿"一件 */
export class Inventory {
  held: string | null = null;
  private thumbs = new Map<string, string>();
  private examining: { id: string; root: THREE.Group; model: THREE.Object3D; onResize: () => void } | null = null;
  private dim: THREE.Mesh;
  private exGroup = new THREE.Group();

  constructor(private ctx: Ctx) {
    const ov = ctx.stage.overlay;
    this.dim = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.dim.position.z = -6;
    this.dim.visible = false;
    ov.add(this.dim);
    ov.add(this.exGroup);
    const key = new THREE.DirectionalLight(0xffe2bd, 2.6);
    key.position.set(2, 3, 4);
    const rim = new THREE.DirectionalLight(0x86a8ff, 1.2);
    rim.position.set(-3, 1, -2);
    ov.add(key, rim, new THREE.AmbientLight(0xffffff, 0.25));
  }

  get keyTeeth(): number[] {
    return this.ctx.state.get<number[]>('keyTeeth', [0, 0, 0, 0]);
  }

  has(id: string): boolean {
    return this.ctx.state.items.includes(id);
  }

  add(id: string, silent = false): void {
    const { state, hud, sfx } = this.ctx;
    if (!state.items.includes(id)) state.items.push(id);
    state.save();
    if (!silent) {
      sfx.pickup();
      hud.say(`获得「${ITEMS[id].name}」`, 2.6);
    }
    this.refresh(silent ? undefined : id);
  }

  remove(id: string): void {
    const { state } = this.ctx;
    state.items = state.items.filter((i) => i !== id);
    if (this.held === id) this.held = null;
    state.save();
    this.refresh();
  }

  /** 把手上的东西用在某处。拿对了就消耗掉并返回 true */
  use(id: string, keep = false): boolean {
    const { hud, sfx } = this.ctx;
    if (this.held === id) {
      if (!keep) this.remove(id);
      return true;
    }
    sfx.deny();
    if (this.held) hud.say(`「${ITEMS[this.held].name}」用不在这里。`);
    else if (this.has(id)) hud.say('先在右侧选中要用的物件。');
    else hud.say('这里像是缺了什么。');
    return false;
  }

  /** 点了就自己打开的物件（第三关钞本：几页、带页签），关卡自己登记 */
  readers = new Map<string, () => void>();

  /** HUD 点了某个格子 */
  click(id: string): void {
    const def = ITEMS[id];
    const { hud, sfx } = this.ctx;
    const reader = this.readers.get(id);
    if (reader) {
      reader();
      return;
    }
    if (def.note) {
      sfx.paper();
      void hud.showNote(def.note);
      return;
    }
    // 两半玉珏：拿着一半点另一半
    const pair = (a: string, b: string) => (this.held === a && id === b) || (this.held === b && id === a);
    if (pair('jadeA', 'jadeB')) {
      this.held = null;
      this.remove('jadeA');
      this.remove('jadeB');
      sfx.bell(880, 0.12);
      sfx.bell(1318.5, 0.08, 0.12);
      this.add('jade', true);
      hud.say('双珏相合，严丝合缝——是一枚完整的玉璧。', 4);
      this.ctx.state.set('got_jade');
      this.refresh('jade');
      return;
    }
    if (id === 'lens') {
      this.examine(id);
      return;
    }
    if (this.held === id) {
      // 再点一次已选中的物件 = 拿到眼前细看
      this.examine(id);
      return;
    }
    this.held = id;
    sfx.tick();
    this.refresh();
  }

  drop(): void {
    if (this.held) {
      this.held = null;
      this.refresh();
    }
  }

  refresh(fresh?: string): void {
    const items = this.ctx.state.items.map((id) => ({ id, name: ITEMS[id].name, thumb: this.thumb(id), note: !!ITEMS[id].note }));
    this.ctx.hud.renderInventory(items, this.held, fresh);
  }

  private buildModel(id: string): THREE.Object3D {
    const m = ITEMS[id].build(this.ctx.mats);
    if (id === 'key') setKeyTeeth(m, this.keyTeeth);
    // 察看层、缩略图里的纸：察看层两盏灯直打，共用的纸材质亮成一片白，字读不出（第四关冷玩发现，各关的信、页都一样）。
    // 只在这里换一份旧纸色的；放在场景里的纸还是共用材质
    const paper = this.ctx.mats.paper;
    let old: THREE.MeshStandardMaterial | null = null;
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.material !== paper) return;
      if (!old) {
        old = paper.clone();
        old.color.multiplyScalar(0.42).lerp(new THREE.Color(0x8a6a44), 0.25);
      }
      mesh.material = old;
    });
    return m;
  }

  /** 察看、缩略图用完的模型：每次都是新建的几何体和贴图，释放掉；ctx.mats 里共用的材质、贴图不动 */
  private disposeModel(root: THREE.Object3D): void {
    const { tex, ...mats } = this.ctx.mats;
    const shared = new Set<unknown>([...Object.values(mats), ...Object.values(tex)]);
    const texKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'alphaMap', 'aoMap'] as const;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh && !(o as THREE.Line).isLine && !(o as THREE.Points).isPoints) return;
      mesh.geometry?.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!m || shared.has(m)) continue;
        for (const k of texKeys) {
          const t = (m as unknown as Record<string, THREE.Texture | null | undefined>)[k];
          if (t && !shared.has(t)) t.dispose();
        }
        m.dispose();
      }
    });
  }

  /** 用主渲染器把模型拍成一张小图 */
  private thumb(id: string): string {
    const key = id === 'key' ? `key:${this.keyTeeth.join('')}` : id;
    const hit = this.thumbs.get(key);
    if (hit) return hit;
    const { renderer } = this.ctx.stage;
    const size = 160;
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.environment = this.ctx.stage.scene.environment;
    scene.environmentIntensity = 1.1;
    const l = new THREE.DirectionalLight(0xffe6c4, 3);
    l.position.set(1.5, 2.5, 3);
    scene.add(l, new THREE.AmbientLight(0xffffff, 0.5));
    const model = this.buildModel(id);
    model.rotation.set(-0.35, 0.5, id === 'key' || id === 'crank' ? 0.6 : 0);
    scene.add(model);
    const bb = new THREE.Box3().setFromObject(model);
    const c = bb.getCenter(new THREE.Vector3());
    const r = bb.getSize(new THREE.Vector3()).length() / 2;
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
    cam.position.set(c.x, c.y, c.z + r / Math.tan((15 * Math.PI) / 180) * 1.02);
    cam.lookAt(c);
    const prevTarget = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    const prevShadow = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(rt);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(scene, cam);
    const buf = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearAlpha(prevAlpha);
    renderer.shadowMap.enabled = prevShadow;
    rt.dispose();
    this.disposeModel(model);
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d')!;
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    g.putImageData(img, 0, 0);
    const url = cv.toDataURL('image/png');
    this.thumbs.set(key, url);
    return url;
  }

  // ---------- 察看 ----------
  examine(id: string): void {
    if (this.examining) return;
    const { hud, input, sfx, stage } = this.ctx;
    const def = ITEMS[id];
    const root = new THREE.Group();
    const model = this.buildModel(id);
    const bb = new THREE.Box3().setFromObject(model);
    const r = bb.getSize(new THREE.Vector3()).length() / 2;
    model.position.sub(bb.getCenter(new THREE.Vector3()));
    root.add(model);
    root.scale.setScalar(0.01);
    root.rotation.set(-0.3, 0.5, 0);
    this.exGroup.add(root);
    const fit = () => {
      const f = this.examineFit();
      root.position.x = f.x;
      return (f.radius / r) * (def?.examine?.scale ?? 1);
    };
    let scale = fit();
    // 转屏、缩窗口时跟着重新摆
    const onResize = () => {
      scale = fit();
      root.scale.setScalar(scale);
    };
    window.addEventListener('resize', onResize);
    this.examining = { id, root, model, onResize };
    this.dim.visible = true;
    const dm = this.dim.material as THREE.MeshBasicMaterial;
    const dimTo = def?.examine?.dim ?? 0.8;
    void tween(0.35, (k) => {
      dm.opacity = dimTo * k;
      root.scale.setScalar(scale * (0.5 + 0.5 * k));
    }, ease.out);
    sfx.tick();

    const ray = new THREE.Raycaster();
    input.overlayCamera = stage.overlayCamera;
    input.overlayHandler = {
      down: () => {},
      move: (dx, dy) => {
        root.rotation.y += dx * 0.01;
        root.rotation.x = Math.max(-1.4, Math.min(1.4, root.rotation.x + dy * 0.01));
      },
      up: (click, r) => {
        if (!click) return;
        if (id !== 'key') return;
        ray.ray.copy(r);
        const teeth = model.userData.teeth as THREE.Mesh[];
        const hit = ray.intersectObjects(teeth, false)[0];
        if (!hit) return;
        const i = hit.object.userData.tooth as number;
        const hs = [...this.keyTeeth];
        hs[i] = (hs[i] + 1) % 4;
        this.ctx.state.set('keyTeeth', hs);
        setKeyTeeth(model, hs);
        sfx.click(0.8);
        this.refresh();
      },
    };
    const extra = id === 'key' ? '点按钥齿可改变其长短。' : '';
    hud.showExamine(def.name, `${def.desc}${extra ? `<br><em>${extra}</em>` : ''}`, () => this.closeExamine());
  }

  closeExamine(): void {
    const ex = this.examining;
    if (!ex) return;
    this.examining = null;
    window.removeEventListener('resize', ex.onResize);
    const { input, hud } = this.ctx;
    input.overlayHandler = null;
    hud.hideExamine();
    const dm = this.dim.material as THREE.MeshBasicMaterial;
    const s0 = ex.root.scale.x;
    const d0 = dm.opacity;
    void tween(0.25, (k) => {
      dm.opacity = d0 * (1 - k);
      ex.root.scale.setScalar(s0 * (1 - k * 0.6));
    }).then(() => {
      this.exGroup.remove(ex.root);
      this.disposeModel(ex.root);
      this.dim.visible = this.examining !== null;
    });
  }

  /**
   * 拿到眼前的物件多大、摆在哪。宽屏照旧：正中，半径 0.95。
   * 横向装不下时（竖屏手机、竖持平板）缩小，并挪到物品栏左边那块空处的正中——不出屏、不被物品栏压住。
   */
  private examineFit(): { radius: number; x: number } {
    const R = 0.95;
    const cam = this.ctx.stage.overlayCamera;
    const halfW = cam.position.z * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    const w = window.innerWidth;
    // 量物品格本身（物品栏的盒子可能比格子宽）
    const lefts = [...document.querySelectorAll('.inv .slot')].map((e) => e.getBoundingClientRect().left);
    const reserve = lefts.length ? w - Math.min(...lefts) + 8 : 0;
    if (halfW * (1 - (2 * reserve) / w) >= R) return { radius: R, x: 0 };
    const left = 8;
    const right = w - reserve;
    const radius = Math.min(R, halfW * ((right - left) / w) * 0.96);
    const x = (((left + right) / 2 / w) * 2 - 1) * halfW;
    return { radius, x };
  }

  get isExamining(): boolean {
    return this.examining !== null;
  }
}
