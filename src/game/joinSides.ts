import * as THREE from 'three';

/**
 * 把一张贴图的左右两边接上：右边多出来的一条淡入到左边，宽度少掉这一条。
 * 圆的铜件（钮、壶、柱础、编钟座）贴图绕一圈回到起点，首尾对不上就是一道竖着的硬缝。
 */
export function joinSides(t: THREE.Texture, band = 0.14): THREE.Texture {
  const img = t.image as HTMLImageElement;
  const b = Math.round(img.width * band);
  const w = img.width - b;
  const strip = document.createElement('canvas');
  strip.width = b;
  strip.height = img.height;
  const s = strip.getContext('2d')!;
  s.drawImage(img, w, 0, b, img.height, 0, 0, b, img.height);
  const fade = s.createLinearGradient(0, 0, b, 0);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  s.globalCompositeOperation = 'destination-in';
  s.fillStyle = fade;
  s.fillRect(0, 0, b, img.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = img.height;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  g.drawImage(strip, 0, 0);
  t.dispose();
  return new THREE.CanvasTexture(c);
}
