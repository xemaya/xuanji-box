/**
 * 全程序化音频：没有一个采样文件。
 * 机关声 = 滤波噪声 + 短促正弦；钟磬 = 非谐泛音叠加；古琴 = Karplus-Strong 拨弦。
 */
export class Sfx {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private wet!: GainNode;
  private noiseBuf!: AudioBuffer;
  private pluckCache = new Map<number, AudioBuffer>();
  private ambienceOn = false;
  muted = false;

  /**
   * Safari / iOS 只认用户手势里 resume 的 AudioContext：重开后跳过标题页时 init() 不在手势里，
   * 声音会一直挂起。所以第一次点按、按键时再叫醒一次；切回前台（iOS 会把它打断）也叫醒一次。
   */
  wakeOnGesture(): void {
    const wake = () => {
      if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
    };
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) wake();
    });
  }

  init(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx: AudioContext = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    // 混响：指数衰减的噪声做冲激响应
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.4 * k);
        d[i] = lp * Math.pow(1 - k, 3.2);
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.55;
    this.wet.connect(conv).connect(this.master);

    const nlen = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  private out(node: AudioNode, send = 0.25): void {
    node.connect(this.master);
    if (send > 0) {
      const g = this.ctx!.createGain();
      g.gain.value = send;
      node.connect(g).connect(this.wet);
    }
  }

  private noise(o: {
    dur: number;
    type?: BiquadFilterType;
    freq: number;
    to?: number;
    q?: number;
    vol: number;
    attack?: number;
    delay?: number;
    send?: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.loopStart = Math.random();
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + o.dur);
    f.Q.value = o.q ?? 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(o.vol, t0 + (o.attack ?? 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(f).connect(g);
    this.out(g, o.send ?? 0.2);
    src.start(t0, Math.random());
    src.stop(t0 + o.dur + 0.05);
  }

  private tone(o: {
    freq: number;
    to?: number;
    dur: number;
    vol: number;
    type?: OscillatorType;
    attack?: number;
    delay?: number;
    send?: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(o.vol, t0 + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g);
    this.out(g, o.send ?? 0.25);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  /** 钟磬：非谐泛音 */
  bell(freq: number, vol = 0.2, delay = 0, dur = 2.6): void {
    const parts: [number, number, number][] = [
      [1, 1, 1],
      [2.01, 0.5, 0.8],
      [2.76, 0.35, 0.6],
      [5.4, 0.18, 0.35],
      [8.93, 0.08, 0.2],
    ];
    for (const [m, a, d] of parts) {
      this.tone({ freq: freq * m, dur: dur * d, vol: vol * a, delay, send: 0.6, attack: 0.002 });
    }
  }

  /** Karplus-Strong 拨弦，结果按音高缓存 */
  pluck(freq: number, vol = 0.3, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    let buf = this.pluckCache.get(freq);
    if (!buf) {
      const sr = ctx.sampleRate;
      const n = Math.floor(sr * 4.5);
      buf = ctx.createBuffer(1, n, sr);
      const d = buf.getChannelData(0);
      const period = Math.max(2, Math.round(sr / freq));
      const ring = new Float32Array(period);
      // 激励：低通过的噪声，音色更像丝弦
      let lp = 0;
      for (let i = 0; i < period; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.35;
        ring[i] = lp;
      }
      let idx = 0;
      const damp = 0.9972 - Math.min(0.004, freq / 200000);
      for (let i = 0; i < n; i++) {
        const next = (idx + 1) % period;
        const v = (ring[idx] + ring[next]) * 0.5 * damp;
        d[i] = ring[idx];
        ring[idx] = v;
        idx = next;
      }
      // 归一
      let peak = 0;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
      for (let i = 0; i < n; i++) d[i] /= peak || 1;
      // 每段 4.5 秒（约 0.8MB）。调用方传了随机音高也不至于一直涨：超过上限就丢掉最早的
      if (this.pluckCache.size >= 48) this.pluckCache.delete(this.pluckCache.keys().next().value!);
      this.pluckCache.set(freq, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 2400;
    src.connect(lpf).connect(g);
    this.out(g, 0.7);
    src.start(ctx.currentTime + delay);
  }

  // ---- 具体音效 ----
  click(vol = 1): void {
    this.noise({ dur: 0.035, type: 'highpass', freq: 2600, vol: 0.28 * vol, send: 0.12 });
    this.tone({ freq: 1500, to: 700, dur: 0.04, vol: 0.09 * vol, type: 'triangle', send: 0.1 });
  }

  tick(vol = 1): void {
    this.noise({ dur: 0.022, type: 'bandpass', freq: 3800, q: 2.5, vol: 0.2 * vol, send: 0.08 });
    this.tone({ freq: 2100, to: 1300, dur: 0.02, vol: 0.04 * vol, type: 'square', send: 0.05 });
  }

  clunk(vol = 1): void {
    this.tone({ freq: 150, to: 52, dur: 0.22, vol: 0.5 * vol, send: 0.3 });
    this.noise({ dur: 0.09, type: 'lowpass', freq: 900, vol: 0.4 * vol, send: 0.3 });
    this.noise({ dur: 0.03, type: 'highpass', freq: 3000, vol: 0.12 * vol });
  }

  /** 更鼓：一记闷而圆的鼓声 */
  drum(vol = 1): void {
    this.tone({ freq: 118, to: 62, dur: 0.5, vol: 0.55 * vol, send: 0.45, attack: 0.003 });
    this.tone({ freq: 236, to: 150, dur: 0.16, vol: 0.14 * vol, type: 'triangle', send: 0.3 });
    this.noise({ dur: 0.06, type: 'lowpass', freq: 700, vol: 0.3 * vol, send: 0.3 });
  }

  /** 手掌拍鼓：闷、短，没有鼓腔的响 */
  pat(vol = 1): void {
    this.tone({ freq: 96, to: 70, dur: 0.12, vol: 0.32 * vol, send: 0.1 });
    this.noise({ dur: 0.07, type: 'lowpass', freq: 480, vol: 0.34 * vol, send: 0.08 });
  }

  /** 小铜珠落在铜碗里：两三下，一下比一下轻 */
  bead(vol = 1, n = 3): void {
    for (let i = 0; i < n; i++) {
      const d = i * 0.085 - i * i * 0.008;
      this.tone({ freq: 2650 + i * 190, dur: 0.22, vol: (0.1 * vol) / (1 + i * 0.9), delay: d, send: 0.5 });
      this.tone({ freq: 4180 + i * 260, dur: 0.1, vol: (0.04 * vol) / (1 + i), delay: d, send: 0.4 });
    }
  }

  /** 木头碰木头：抽楔、插柄、落座 */
  knock4(vol = 1, freq = 420): void {
    this.tone({ freq, to: freq * 0.62, dur: 0.07, vol: 0.34 * vol, type: 'triangle', send: 0.2 });
    this.tone({ freq: freq * 2.3, to: freq * 1.7, dur: 0.03, vol: 0.12 * vol, send: 0.12 });
    this.noise({ dur: 0.03, type: 'bandpass', freq: 1900, q: 1.4, vol: 0.2 * vol, send: 0.12 });
  }

  /** 铁销插进眼里：一声擦、一声「叮」 */
  pin(vol = 1): void {
    this.noise({ dur: 0.16, type: 'bandpass', freq: 2400, to: 4200, q: 3, vol: 0.13 * vol, attack: 0.05, send: 0.15 });
    this.tone({ freq: 1760, dur: 0.5, vol: 0.1 * vol, delay: 0.15, send: 0.5 });
    this.tone({ freq: 3090, dur: 0.24, vol: 0.05 * vol, delay: 0.15, send: 0.4 });
    this.noise({ dur: 0.03, type: 'lowpass', freq: 1400, vol: 0.3 * vol, delay: 0.15, send: 0.2 });
  }

  /** 棘爪过一个齿 */
  pawl(vol = 1): void {
    this.noise({ dur: 0.018, type: 'bandpass', freq: 2900, q: 3, vol: 0.2 * vol, send: 0.08 });
    this.tone({ freq: 880, to: 520, dur: 0.045, vol: 0.13 * vol, type: 'triangle', send: 0.14 });
  }

  /** 车轮在石槽里滚：很短的一小截，跟着手一段一段接 */
  roll4(vol = 1): void {
    this.noise({ dur: 0.13, type: 'lowpass', freq: 240, to: 170, vol: 0.32 * vol, attack: 0.03, send: 0.15 });
    this.noise({ dur: 0.05, type: 'bandpass', freq: 760, q: 2, vol: 0.05 * vol, send: 0.1 });
  }

  deny(): void {
    this.tone({ freq: 110, to: 70, dur: 0.14, vol: 0.32, send: 0.15 });
    this.noise({ dur: 0.05, type: 'bandpass', freq: 500, q: 1, vol: 0.25 });
    this.noise({ dur: 0.04, type: 'bandpass', freq: 600, q: 1, vol: 0.18, delay: 0.09 });
  }

  slide(dur = 0.4, vol = 1): void {
    this.noise({ dur, type: 'bandpass', freq: 520, to: 1300, q: 0.9, vol: 0.16 * vol, attack: dur * 0.3, send: 0.2 });
    this.noise({ dur, type: 'bandpass', freq: 190, to: 240, q: 2, vol: 0.14 * vol, attack: dur * 0.2, send: 0.2 });
  }

  stone(dur = 1.2): void {
    this.noise({ dur, type: 'lowpass', freq: 260, to: 150, vol: 0.5, attack: 0.15, send: 0.4 });
    this.noise({ dur, type: 'bandpass', freq: 900, to: 600, q: 3, vol: 0.07, attack: 0.2, send: 0.3 });
    for (let i = 0; i < 6; i++) this.tick(0.5 + Math.random() * 0.3), 0;
  }

  latch(): void {
    this.click(1);
    this.noise({ dur: 0.03, type: 'highpass', freq: 2000, vol: 0.3, delay: 0.09 });
    this.tone({ freq: 190, to: 80, dur: 0.25, vol: 0.4, delay: 0.1, send: 0.35 });
    this.tone({ freq: 2380, dur: 0.6, vol: 0.035, delay: 0.1, send: 0.6 });
    this.tone({ freq: 3170, dur: 0.45, vol: 0.02, delay: 0.1, send: 0.6 });
  }

  gear(vol = 1): void {
    this.noise({ dur: 0.03, type: 'bandpass', freq: 1700 + Math.random() * 500, q: 3, vol: 0.16 * vol, send: 0.1 });
    this.tone({ freq: 320 + Math.random() * 40, to: 200, dur: 0.035, vol: 0.06 * vol, type: 'triangle', send: 0.1 });
  }

  /** 珠子在空槽里滚过一道格子：一粒闷闷的响。rate 是滚得多快（0..1） */
  roll2(vol = 1, rate = 0.5): void {
    this.noise({ dur: 0.05, type: 'bandpass', freq: 420 + 380 * rate, q: 2.2, vol: 0.13 * vol, attack: 0.006, send: 0.3 });
    this.tone({ freq: 210 + 70 * rate + Math.random() * 24, to: 160, dur: 0.05, vol: 0.05 * vol, type: 'triangle', send: 0.3 });
  }

  /** 铜件较着劲：吱呀一声，绷得越紧音越高 */
  creak2(k = 0.5, vol = 1): void {
    this.noise({ dur: 0.09, type: 'bandpass', freq: 700 + 900 * k, to: 900 + 1300 * k, q: 14, vol: 0.2 * vol, attack: 0.02, send: 0.25 });
    this.tone({ freq: 340 + 260 * k, to: 380 + 330 * k, dur: 0.08, vol: 0.035 * vol, type: 'sawtooth', attack: 0.02, send: 0.2 });
  }

  /** 玉管擦着铜口抽出来：一声细长的滑音，越抽越高 */
  glide(k = 0.5, vol = 1): void {
    this.noise({ dur: 0.14, type: 'bandpass', freq: 1500 + 1300 * k, q: 9, vol: 0.09 * vol, attack: 0.03, send: 0.45 });
  }

  pickup(): void {
    this.tone({ freq: 620, to: 930, dur: 0.16, vol: 0.12, type: 'triangle', send: 0.5 });
    this.bell(1244, 0.05, 0.05, 1.2);
  }

  paper(): void {
    this.noise({ dur: 0.22, type: 'highpass', freq: 3200, vol: 0.12, attack: 0.05, send: 0.1 });
    this.noise({ dur: 0.16, type: 'bandpass', freq: 5200, q: 0.8, vol: 0.08, attack: 0.03, delay: 0.12, send: 0.1 });
  }

  lens(on: boolean): void {
    const base = on ? 392 : 587;
    const to = on ? 587 : 392;
    this.tone({ freq: base, to, dur: 0.7, vol: 0.07, send: 0.8, attack: 0.1 });
    this.tone({ freq: base * 1.5, to: to * 1.5, dur: 0.7, vol: 0.04, send: 0.8, attack: 0.15 });
    this.noise({ dur: 0.8, type: 'bandpass', freq: on ? 1800 : 5200, to: on ? 5200 : 1800, q: 6, vol: 0.05, attack: 0.3, send: 0.7 });
  }

  /** 解开一道机关 */
  solve(): void {
    const scale = [293.66, 349.23, 440, 523.25, 587.33];
    scale.forEach((f, i) => this.bell(f, 0.11, 0.25 + i * 0.16, 2.4));
    this.bell(146.83, 0.2, 0.25, 4);
  }

  /** 四象的印亮起 */
  seal(i: number): void {
    const f = [293.66, 329.63, 392, 440][i % 4];
    this.bell(f / 2, 0.25, 0, 4);
    this.bell(f * 1.5, 0.08, 0.3, 3);
    this.noise({ dur: 2.2, type: 'bandpass', freq: 900, to: 4200, q: 8, vol: 0.05, attack: 0.9, send: 0.9 });
  }

  // ---- 第七关：一具会动的铜人 ----
  /** 关节带着劲儿转：低低一声，里头的齿一格一格过 */
  haul(vol = 1): void {
    this.noise({ dur: 0.7, type: 'bandpass', freq: 150, to: 260, q: 2.4, vol: 0.3 * vol, attack: 0.16, send: 0.25 });
    this.tone({ freq: 74, to: 96, dur: 0.7, vol: 0.16 * vol, type: 'triangle', attack: 0.12, send: 0.3 });
    for (let i = 0; i < 7; i++) this.noise({ dur: 0.024, type: 'bandpass', freq: 1300 + i * 90, q: 4, vol: 0.07 * vol, delay: 0.05 + i * 0.085, send: 0.12 });
  }

  /** 铜脚落地：闷的一记，后头跟着铜嗡 */
  stomp(vol = 1): void {
    this.tone({ freq: 96, to: 38, dur: 0.34, vol: 0.62 * vol, send: 0.35 });
    this.noise({ dur: 0.07, type: 'lowpass', freq: 1100, vol: 0.42 * vol, send: 0.3 });
    this.bell(233, 0.07 * vol, 0.01, 1.4);
  }

  /** 十根铜指头张开、合拢：一把细碎的轻响 */
  fingers(vol = 1): void {
    for (let i = 0; i < 9; i++) {
      const d = i * 0.028 + Math.random() * 0.012;
      this.noise({ dur: 0.02, type: 'bandpass', freq: 2300 + Math.random() * 1500, q: 5, vol: 0.12 * vol, delay: d, send: 0.15 });
      this.tone({ freq: 1500 + Math.random() * 700, dur: 0.05, vol: 0.02 * vol, type: 'triangle', delay: d, send: 0.3 });
    }
  }

  /** 皮带绷紧：吱的一声往上走 */
  strain(vol = 1): void {
    this.noise({ dur: 0.32, type: 'bandpass', freq: 420, to: 820, q: 9, vol: 0.34 * vol, attack: 0.12, send: 0.15 });
    this.tone({ freq: 190, to: 246, dur: 0.3, vol: 0.05 * vol, type: 'sawtooth', attack: 0.1, send: 0.1 });
  }

  /** 老合页：一声长的、不匀的吱呀 */
  creak7(dur = 1, vol = 1): void {
    const n = Math.round(dur * 13);
    for (let i = 0; i < n; i++) {
      const d = (i / n) * dur + Math.random() * 0.03;
      const f = 300 + 170 * Math.sin((i / n) * Math.PI) + Math.random() * 40;
      this.noise({ dur: 0.06, type: 'bandpass', freq: f, q: 12, vol: 0.3 * vol, delay: d, send: 0.2 });
    }
  }

  /** 铜骨扇：张开是一串往上的脆响，合上往下、末了一拍 */
  fan(open: boolean, vol = 1): void {
    for (let i = 0; i < 12; i++) {
      const k = open ? i : 11 - i;
      this.noise({ dur: 0.022, type: 'bandpass', freq: 1700 + k * 230, q: 4, vol: 0.13 * vol, delay: i * 0.021, send: 0.12 });
    }
    this.noise({ dur: 0.2, type: 'highpass', freq: 2800, vol: 0.09 * vol, attack: 0.06, send: 0.2 });
    if (!open) this.click(0.8 * vol);
  }

  /** 一片薄铜甲弹起来立住：叮的一声带一点颤，第 i 片高一点 */
  plate(i = 0, vol = 1): void {
    const f = 740 * Math.pow(1.122, i);
    this.click(0.7 * vol);
    this.bell(f, 0.09 * vol, 0.03, 0.9);
    this.tone({ freq: f * 1.013, dur: 0.5, vol: 0.03 * vol, delay: 0.03, send: 0.4 });
  }

  /** 敲空心的铜背板；rattle：里头有东西跟着晃 */
  knock7(rattle = false): void {
    this.tone({ freq: 196, to: 150, dur: 0.3, vol: 0.34, send: 0.4 });
    this.noise({ dur: 0.05, type: 'bandpass', freq: 900, q: 1.5, vol: 0.3, send: 0.3 });
    if (!rattle) return;
    for (let i = 0; i < 5; i++) this.noise({ dur: 0.03, type: 'bandpass', freq: 700 - i * 60, q: 5, vol: 0.18 * Math.pow(0.72, i), delay: 0.16 + i * 0.09 + Math.random() * 0.02, send: 0.25 });
  }

  /** 一口气：吸、吐 */
  breath7(inhale: boolean, vol = 1): void {
    this.noise({ dur: inhale ? 1.4 : 1.9, type: 'bandpass', freq: inhale ? 380 : 760, to: inhale ? 900 : 300, q: 1.1, vol: 0.1 * vol, attack: inhale ? 0.8 : 0.25, send: 0.4 });
  }

  /** 铜嗓子哼一声：两只簧叠着，尾巴微微颤 */
  hum(freq: number, dur = 0.7, vol = 0.1, delay = 0): void {
    this.tone({ freq, dur, vol, type: 'triangle', attack: 0.07, delay, send: 0.6 });
    this.tone({ freq: freq * 1.006, dur: dur * 0.95, vol: vol * 0.6, attack: 0.1, delay, send: 0.6 });
    this.tone({ freq: freq * 2, dur: dur * 0.7, vol: vol * 0.35, attack: 0.08, delay, send: 0.6 });
    this.tone({ freq: freq * 3.01, dur: dur * 0.4, vol: vol * 0.12, attack: 0.05, delay, send: 0.6 });
  }

  rumble(dur = 3): void {
    this.noise({ dur, type: 'lowpass', freq: 90, to: 140, vol: 0.9, attack: dur * 0.3, send: 0.5 });
    this.tone({ freq: 41, to: 55, dur, vol: 0.35, attack: dur * 0.4, send: 0.3 });
  }

  // ---- 第五关的镜奁：空心的漆盒子，薄铜片，上劲的簧
  /** 沉盖子慢慢掀开：木合页的呻吟，越走越高一点 */
  creak5(dur = 0.9, vol = 1): void {
    for (let i = 0; i < 9; i++) {
      const k = i / 9;
      this.tone({ freq: 148 + 62 * k + 14 * Math.sin(i * 2.1), to: 160 + 70 * k, dur: 0.1, vol: 0.028 * vol * Math.sin(Math.PI * (k * 0.9 + 0.1)), type: 'sawtooth', delay: k * dur, send: 0.3 });
    }
    this.noise({ dur, type: 'bandpass', freq: 300, to: 620, q: 3, vol: 0.07 * vol, attack: dur * 0.3, send: 0.3 });
  }
  /** 空心的漆板落到头：低、短，带一点盒子的回声 */
  board(vol = 1): void {
    this.noise({ dur: 0.05, type: 'lowpass', freq: 900, vol: 0.5 * vol });
    this.tone({ freq: 172, to: 96, dur: 0.24, vol: 0.42 * vol, send: 0.4 });
    this.tone({ freq: 251, to: 208, dur: 0.16, vol: 0.13 * vol, type: 'triangle', delay: 0.012, send: 0.4 });
  }
  /** 薄铜片展开：一声细颤，n 是第几片（越往后越高） */
  leaf(n = 0, vol = 1): void {
    const f = 1180 * 2 ** ([0, 2, 4, 7, 9, 12, 14][n % 7] / 12);
    this.tone({ freq: f, dur: 0.5, vol: 0.05 * vol, send: 0.6 });
    this.tone({ freq: f * 2.76, dur: 0.22, vol: 0.022 * vol, send: 0.6 });
    this.noise({ dur: 0.05, type: 'highpass', freq: 3800, vol: 0.05 * vol });
  }
  /** 上劲：棘齿一沉，簧跟着紧一扣。n 越大越紧 */
  wind(n = 0, vol = 1): void {
    this.noise({ dur: 0.04, type: 'bandpass', freq: 1500, q: 1.2, vol: 0.5 * vol });
    this.tone({ freq: 118 + n * 13, to: 86 + n * 13, dur: 0.2, vol: 0.4 * vol, send: 0.3 });
    this.tone({ freq: 320 * 2 ** (n / 7), to: 344 * 2 ** (n / 7), dur: 0.7, vol: 0.05 * vol, type: 'triangle', delay: 0.05, send: 0.5 });
  }
  /** 簧放开：从高往低一路泻下来 */
  unwind(dur = 2.4, vol = 1): void {
    this.tone({ freq: 640, to: 120, dur, vol: 0.1 * vol, type: 'triangle', attack: 0.02, send: 0.5 });
    this.noise({ dur, type: 'bandpass', freq: 2100, to: 420, q: 1.4, vol: 0.16 * vol, attack: 0.03, send: 0.4 });
  }
  /** 铜珠在沟里滚一小截 */
  roll5(vol = 1): void {
    this.noise({ dur: 0.07, type: 'bandpass', freq: 1900, to: 1500, q: 4, vol: 0.1 * vol, send: 0.15 });
  }
  finale(): void {
    const chord = [146.83, 220, 293.66, 440, 587.33, 880];
    chord.forEach((f, i) => this.bell(f, 0.12, i * 0.42, 6));
    [587.33, 698.46, 880, 1046.5, 1174.66].forEach((f, i) => this.pluck(f / 2, 0.22, 3 + i * 0.5));
  }

  // ---- 第六关那台机器自己的声音 ----
  /** 木杆落回去：短、干，带一点木头的空腔 */
  knock6(vol = 1): void {
    this.tone({ freq: 340, to: 250, dur: 0.05, vol: 0.1 * vol, type: 'triangle', send: 0.2 });
    this.noise({ dur: 0.022, type: 'bandpass', freq: 1500, q: 3, vol: 0.2 * vol, send: 0.18 });
  }
  /** 绳一下绷紧 */
  cord(freq = 392, vol = 1): void {
    this.pluck(freq, 0.16 * vol);
    this.noise({ dur: 0.04, type: 'highpass', freq: 3200, vol: 0.09 * vol, send: 0.2 });
  }
  /** 钟里塞着东西：一声闷响，没有余音 */
  muffle(vol = 1): void {
    this.tone({ freq: 172, to: 118, dur: 0.16, vol: 0.34 * vol, send: 0.12 });
    this.noise({ dur: 0.09, type: 'lowpass', freq: 520, vol: 0.4 * vol, send: 0.1 });
  }
  /** 铜擦着铜 */
  scrape(vol = 1): void {
    this.noise({ dur: 0.16, type: 'bandpass', freq: 2700, to: 1900, q: 7, vol: 0.2 * vol, send: 0.25 });
    this.noise({ dur: 0.12, type: 'bandpass', freq: 4600, q: 9, vol: 0.08 * vol, send: 0.2 });
  }
  /** 布 */
  cloth(vol = 1): void {
    this.noise({ dur: 0.34, type: 'bandpass', freq: 900, to: 420, q: 0.8, vol: 0.2 * vol, send: 0.12 });
  }
  /** 管口喷灰：一口气 */
  breath6(vol = 1): void {
    this.noise({ dur: 0.5, type: 'bandpass', freq: 1500, to: 600, q: 0.7, vol: 0.1 * vol, send: 0.35 });
  }
  /** 火：噼啪几下 */
  crackle(vol = 1): void {
    for (let i = 0; i < 3; i++) this.noise({ dur: 0.012 + Math.random() * 0.02, type: 'bandpass', freq: 1400 + Math.random() * 2600, q: 2, vol: (0.1 + Math.random() * 0.14) * vol, delay: Math.random() * 0.3, send: 0.15 });
  }
  /** 引着的那一下 */
  ignite(): void {
    this.noise({ dur: 0.9, type: 'lowpass', freq: 260, to: 1100, vol: 0.34, send: 0.3 });
    this.crackle(1.4);
  }

  // ---- 第八关：匣底那一层 ----
  /** 匣子往上升：木头、铜柱、底下的齿轮一起使劲，长长一声 */
  rise8(dur = 5): void {
    this.noise({ dur, type: 'lowpass', freq: 120, to: 210, vol: 0.5, attack: dur * 0.25, send: 0.4 });
    this.tone({ freq: 48, to: 66, dur, vol: 0.2, type: 'triangle', attack: dur * 0.3, send: 0.3 });
    const n = Math.round(dur * 5);
    for (let i = 0; i < n; i++) this.noise({ dur: 0.03, type: 'bandpass', freq: 900 + 500 * (i / n), q: 5, vol: 0.1, delay: 0.2 + (i / n) * (dur - 0.4), send: 0.25 });
  }
  /** 玉鸟叫：两三个滑音，清亮 */
  bird8(n = 0): void {
    const notes: [number, number, number][] = n ? [[2093, 2637, 0], [2349, 3136, 0.16]] : [[1760, 2349, 0], [2093, 2794, 0.17], [2637, 2093, 0.36]];
    for (const [a, b, d] of notes) {
      this.tone({ freq: a, to: b, dur: 0.15, vol: 0.09, delay: d, attack: 0.02, send: 0.6 });
      this.tone({ freq: a * 2, to: b * 2, dur: 0.1, vol: 0.02, delay: d, attack: 0.02, send: 0.6 });
    }
  }
  /** 匣里应的那一声：低低的一口铜，带着颤 */
  answer8(): void {
    this.bell(196, 0.13, 0, 3);
    this.bell(293.66, 0.06, 0.18, 2.4);
    for (let i = 0; i < 5; i++) this.tone({ freq: 392, dur: 0.12, vol: 0.03 * (1 - i / 6), delay: 0.1 + i * 0.13, attack: 0.03, send: 0.6 });
  }
  /** 音梳：小铜片拨一下 */
  box8(freq: number, vol = 1): void {
    this.tone({ freq, dur: 1.1, vol: 0.1 * vol, attack: 0.002, send: 0.5 });
    this.tone({ freq: freq * 3.01, dur: 0.35, vol: 0.03 * vol, attack: 0.002, send: 0.4 });
    this.noise({ dur: 0.012, type: 'highpass', freq: 4200, vol: 0.03 * vol, send: 0.15 });
  }
  /** 月光沿着银线走 */
  moon8(): void {
    [1318.5, 1568, 1760, 2093, 2637].forEach((f, i) => this.tone({ freq: f, dur: 1.4, vol: 0.026, delay: i * 0.42, attack: 0.12, send: 0.7 }));
  }

  // ---- 环境声与古琴 ----
  startAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || this.ambienceOn) return;
    this.ambienceOn = true;

    // 屋内的"静"：很低的褐噪
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 170;
    const g = ctx.createGain();
    g.gain.value = 0.0;
    g.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 4);
    src.connect(lp).connect(g).connect(this.master);
    src.start();

    // 持续低音
    for (const [f, v] of [
      [73.42, 0.035],
      [110.3, 0.018],
      [146.5, 0.012],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = 0;
      og.gain.linearRampToValueAtTime(v, ctx.currentTime + 6);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + Math.random() * 0.06;
      const lg = ctx.createGain();
      lg.gain.value = v * 0.6;
      lfo.connect(lg).connect(og.gain);
      o.connect(og);
      this.out(og, 0.5);
      o.start();
      lfo.start();
    }

    // 匣中隐约的擒纵声
    const tickLoop = () => {
      if (!this.ctx) return;
      // 挂起时别往里排节点：叫醒之前排的只会越积越多
      if (this.ctx.state === 'running') this.noise({ dur: 0.02, type: 'bandpass', freq: 2500, q: 5, vol: 0.012, send: 0.5 });
      if (this.ctx.state === 'running') this.noise({ dur: 0.02, type: 'bandpass', freq: 1900, q: 5, vol: 0.009, send: 0.5, delay: 0.5 });
      window.setTimeout(tickLoop, 1000);
    };
    tickLoop();

    // 古琴：D 羽调五声，疏疏落落
    const notes = [73.42, 87.31, 98, 110, 130.81, 146.83, 174.61, 196, 220, 261.63, 293.66];
    let last = 5;
    const playPhrase = () => {
      if (!this.ctx) return;
      if (this.ctx.state !== 'running') return void window.setTimeout(playPhrase, 2500);
      const count = 1 + Math.floor(Math.random() * 3);
      let t = 0;
      for (let i = 0; i < count; i++) {
        last = Math.max(0, Math.min(notes.length - 1, last + Math.floor(Math.random() * 5) - 2));
        const f = notes[last];
        this.pluck(f, 0.14 + Math.random() * 0.06, t);
        if (Math.random() < 0.3) this.pluck(f * 2, 0.05, t + 0.02);
        t += 0.9 + Math.random() * 1.6;
      }
      window.setTimeout(playPhrase, (t + 5 + Math.random() * 7) * 1000);
    };
    window.setTimeout(playPhrase, 2500);
  }
}
