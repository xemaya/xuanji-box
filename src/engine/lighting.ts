import * as THREE from 'three';

/**
 * 书斋的局部光很多。three r180 已算好光锥、照距和熄灯时的零贡献，
 * 但仍逐灯执行整套金属/清漆反射。只对点光与聚光跳过这一段，保留原有衰减、
 * 阴影、窗格投影和第六关独立的平行光处理。片段变动时退回 three 原实现。
 */
export function skipUnlitFragments(): void {
  const source = THREE.ShaderChunk.lights_fragment_begin;
  const end = source.indexOf('NUM_DIR_LIGHTS > 0');
  const local = source.slice(0, end);
  const call = /\bRE_Direct\( directLight,[^;]+;/g;
  if (end < 0 || local.includes('if ( directLight.visible )') || local.match(call)?.length !== 2) return;
  const lit = local.replace(call, 'if ( directLight.visible ) { $& }');
  // 点光没有投影贴图，不必为每支蜡烛各展开一份反射公式。保留带投影时的原路径。
  const begin = lit.indexOf('#pragma unroll_loop_start');
  const marker = '#pragma unroll_loop_end';
  const stop = lit.indexOf(marker) + marker.length;
  const point = lit.slice(begin, stop);
  if (begin < 0 || !point.includes('getPointLightInfo')) return;
  const loop = `
    #if NUM_POINT_LIGHT_SHADOWS == 0
      for (int i = 0; i < NUM_POINT_LIGHTS; ++i) {
        pointLight = pointLights[i];
        vec3 offset = pointLight.position - geometryPosition;
        if (pointLight.distance > 0.0 && dot(offset, offset) >= pointLight.distance * pointLight.distance) continue;
        getPointLightInfo( pointLight, geometryPosition, directLight );
        if ( directLight.visible ) {
          RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        }
      }
    #else
      ${point}
    #endif
  `;
  THREE.ShaderChunk.lights_fragment_begin = lit.replace(point, loop) + source.slice(end);
}

let revision = 0;
/** 投影物每动一次加一：别处（案上的接触阴影）跟着它重画 */
export const shadowRevision = (): number => revision;

interface Stamp {
  object: THREE.Mesh;
  world: THREE.Matrix4;
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  revision: number;
  instances: number;
}

/** 灯的光锥、离屏烘焙照旧全收；只有玩家眼里的那一遍，看不清的小件不提交 */
const eye = { on: false, at: new THREE.Vector3(), scale: 0 };
const lampCones = new WeakSet<THREE.Frustum>();
const ball = new THREE.Sphere();

/**
 * 远处铆钉、轴头、齿尖这类小件，在屏幕上半径不足一个半像素：画了也看不出，却各占一次提交。
 * 全屋摆满时（第八关）一千三百多件里有两百来件是这样。凑近以后自然又画出来。
 */
export function skipSpecks(): void {
  const inside = THREE.Frustum.prototype.intersectsObject;
  THREE.Frustum.prototype.intersectsObject = function (object) {
    if (!inside.call(this, object)) return false;
    if (!eye.on || lampCones.has(this)) return true;
    const mesh = object as THREE.InstancedMesh;
    const bounds = mesh.isInstancedMesh ? mesh.boundingSphere : mesh.geometry?.boundingSphere;
    if (!mesh.isMesh || !bounds) return true;
    ball.copy(bounds).applyMatrix4(mesh.matrixWorld);
    return ball.radius * eye.scale > 1.5 * ball.center.distanceTo(eye.at);
  };
}

/** 每盏灯只记光锥里的投影物。相机环绕、烛焰和浮尘不会改变灯看到的深度。 */
class DepthCache {
  private view = new THREE.Matrix4();
  private stamps: Stamp[] = [];

  update(light: THREE.SpotLight, casters: THREE.Mesh[]) {
    const shadow = light.shadow;
    shadow.autoUpdate = false;
    // 走夜时保留灯位，熄灯期间无需重画。再亮时仍与上次真正绘制的姿态比较。
    if (!light.intensity && shadow.map && !shadow.needsUpdate) return;
    shadow.updateMatrices(light);
    const frustum = shadow.getFrustum();
    lampCones.add(frustum);
    let dirty = !shadow.map || !this.view.equals(shadow.matrix);
    this.view.copy(shadow.matrix);
    let n = 0;
    for (const mesh of casters) {
      if (mesh.frustumCulled && !frustum.intersectsObject(mesh)) continue;
      const { geometry, material, matrixWorld } = mesh;
      const position = geometry.attributes.position;
      const version = 'version' in position ? position.version : position.data.version;
      const batch = mesh as THREE.InstancedMesh;
      const instances = batch.isInstancedMesh ? batch.count : 0;
      const changed = version + (geometry.index?.version ?? 0) + (batch.instanceMatrix?.version ?? 0) +
        (Array.isArray(material)
          ? material.reduce((v, m) => v + m.version + Number(m.visible), 0)
          : material.version + Number(material.visible));
      let prev = this.stamps[n];
      if (!prev) {
        prev = this.stamps[n] = { object: mesh, world: new THREE.Matrix4(), geometry, material, revision: changed, instances };
        dirty = true;
      }
      if (prev.object !== mesh || prev.geometry !== geometry || prev.material !== material ||
          prev.revision !== changed || prev.instances !== instances || !prev.world.equals(matrixWorld)) {
        prev.object = mesh;
        prev.geometry = geometry;
        prev.material = material;
        prev.revision = changed;
        prev.instances = instances;
        prev.world.copy(matrixWorld);
        dirty = true;
      }
      // 骨骼和变形网格还可能在顶点着色器内移动。
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || mesh.morphTargetInfluences || batch.morphTexture) dirty = true;
      n++;
    }
    if (dirty || n !== this.stamps.length) {
      shadow.needsUpdate = true;
      revision++;
    }
    this.stamps.length = n;
  }
}

/** 在 three 更新世界矩阵后、生成阴影图前运行。摄影、星空和离屏烘焙互不干扰。 */
export function cacheShadows(scene: THREE.Scene, camera: THREE.Camera, canvas: HTMLCanvasElement) {
  const caches = new Map<THREE.SpotLight, DepthCache>();
  const lights: THREE.SpotLight[] = [];
  const casters: THREE.Mesh[] = [];
  canvas.addEventListener('webglcontextrestored', () => caches.clear());
  scene.onAfterRender = () => { eye.on = false; };
  scene.onBeforeRender = (_renderer, _scene, cam) => {
    eye.on = false;
    if (cam !== camera || !camera.layers.isEnabled(0)) return;
    lights.length = casters.length = 0;
    scene.traverseVisible(o => {
      if (!o.castShadow || !o.layers.test(camera.layers)) return;
      if ((o as THREE.SpotLight).isSpotLight) lights.push(o as THREE.SpotLight);
      else if ((o as THREE.Mesh).isMesh) casters.push(o as THREE.Mesh);
    });
    for (const light of lights) {
      if (!caches.has(light)) {
        caches.set(light, new DepthCache());
        light.shadow.needsUpdate = true;
      }
      caches.get(light)!.update(light, casters);
    }
    eye.at.setFromMatrixPosition(cam.matrixWorld);
    eye.scale = (camera.projectionMatrix.elements[5] * canvas.height) / 2;
    eye.on = true;
  };
}
