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

  rumble(dur = 3): void {
    this.noise({ dur, type: 'lowpass', freq: 90, to: 140, vol: 0.9, attack: dur * 0.3, send: 0.5 });
    this.tone({ freq: 41, to: 55, dur, vol: 0.35, attack: dur * 0.4, send: 0.3 });
  }

  finale(): void {
    const chord = [146.83, 220, 293.66, 440, 587.33, 880];
    chord.forEach((f, i) => this.bell(f, 0.12, i * 0.42, 6));
    [587.33, 698.46, 880, 1046.5, 1174.66].forEach((f, i) => this.pluck(f / 2, 0.22, 3 + i * 0.5));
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
