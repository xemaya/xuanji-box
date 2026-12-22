/**
 * 载入时在显卡上烘一张贴图，抄回普通画布。用一个临时的 WebGL2 上下文，烘完就还回去：
 * 出来的是 canvas，和图片贴图用法一样，主画面丢了上下文也不受影响。
 */
let gl: WebGL2RenderingContext | null = null;
let failed = false;

const VERT = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** 首尾相接的噪声：per 是横竖各几格一循环 */
const NOISE = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
out vec4 frag;
uniform vec2 uSize;
uniform int uOut;
float hash(ivec2 p, ivec2 per, uint seed) {
  p = ((p % per) + per) % per;
  uint n = uint(p.x) * 1597334677u ^ uint(p.y) * 3812015801u ^ seed * 2654435761u;
  n = (n ^ (n >> 15)) * 2246822519u;
  n = (n ^ (n >> 13)) * 3266489917u;
  n ^= n >> 16;
  return float(n) / 4294967295.0;
}
float noise(vec2 p, vec2 per, uint seed) {
  ivec2 i = ivec2(floor(p)), q = ivec2(per);
  vec2 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(ox, oy) dot(vec2(cos(6.2831853 * hash(i + ivec2(ox, oy), q, seed)), sin(6.2831853 * hash(i + ivec2(ox, oy), q, seed))), f - vec2(ox, oy))
  return 0.5 + 0.7 * mix(mix(G(0, 0), G(1, 0), u.x), mix(G(0, 1), G(1, 1), u.x), u.y);
}
float fbm(vec2 p, vec2 per, int oct, uint seed) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < oct; i++) { s += a * noise(p, per, seed + uint(i)); w += a; p *= 2.0; per *= 2.0; a *= 0.5; }
  return s / w;
}
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
`;

export function forge(w: number, h: number, body: string, out = 0, images: Record<string, TexImageSource> = {}): HTMLCanvasElement | null {
  if (failed) return null;
  if (!gl) {
    const c = document.createElement('canvas');
    gl = c.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) {
      failed = true;
      return null;
    }
  }
  const g = gl;
  const cv = g.canvas as HTMLCanvasElement;
  cv.width = w;
  cv.height = h;
  g.viewport(0, 0, w, h);
  const shader = (type: number, src: string) => {
    const s = g.createShader(type)!;
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) console.error('[forge]', g.getShaderInfoLog(s));
    return s;
  };
  const prog = g.createProgram()!;
  const vs = shader(g.VERTEX_SHADER, VERT);
  const fs = shader(g.FRAGMENT_SHADER, NOISE + Object.keys(images).map((n) => `uniform sampler2D ${n};`).join('\n') + '\n' + body);
  g.attachShader(prog, vs);
  g.attachShader(prog, fs);
  g.linkProgram(prog);
  g.useProgram(prog);
  g.uniform2f(g.getUniformLocation(prog, 'uSize'), w, h);
  g.uniform1i(g.getUniformLocation(prog, 'uOut'), out);
  const tex = Object.entries(images).map(([name, img], i) => {
    const t = g.createTexture();
    g.activeTexture(g.TEXTURE0 + i);
    g.bindTexture(g.TEXTURE_2D, t);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.uniform1i(g.getUniformLocation(prog, name), i);
    return t;
  });
  g.drawArrays(g.TRIANGLES, 0, 3);
  const copy = document.createElement('canvas');
  copy.width = w;
  copy.height = h;
  copy.getContext('2d')!.drawImage(cv, 0, 0);
  for (const t of tex) g.deleteTexture(t);
  g.deleteProgram(prog);
  g.deleteShader(vs);
  g.deleteShader(fs);
  return copy;
}

/** 烘完了：把临时上下文还回去 */
export function forgeDone(): void {
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  gl = null;
}
