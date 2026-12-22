/**
 * 仅调整 3D 画布。沿用 CSS 像素做拾取和排版，缩放时不碰机位和窥管视野。
 * 一帧的尖峰（新材质、切到后台）不会令画面忽清忽糊。
 */
export class Resolution {
  private level = 0;
  private frames = 0;
  private slow = 0;
  private elapsed = 0;
  private cost = 0;
  private steady = 0;
  private recovery = 6;
  private trial = 0;

  samples(economy: boolean) {
    // 改采样数会让显卡为同一批材质重新准备渲染管线。环视中只调尺寸。
    return economy ? 0 : 4;
  }

  ratio(width: number, height: number, dpr: number, economy: boolean) {
    const area = Math.max(1, width * height);
    const ceiling = Math.min(dpr, economy ? 1 : 2, Math.sqrt((economy ? 1_050_000 : 2_073_600) / area));
    const floor = Math.min(ceiling, Math.sqrt(480_000 / area));
    return Math.max(floor, ceiling * 0.84 ** this.level);
  }

  reset() {
    this.level = 0;
    this.recovery = 6;
    this.interrupt();
  }

  interrupt() {
    this.frames = this.slow = this.elapsed = this.steady = this.cost = this.trial = 0;
  }

  /** 使用两次真实出帧之间的秒数，不用游戏补帧后的 dt。只在切档时返回 true。 */
  sample(dt: number, interacting: boolean): boolean {
    if (dt <= 0 || dt > 0.5) {
      this.interrupt();
      return false;
    }
    this.frames++;
    this.elapsed += dt;
    // 系统偶尔把两帧挤在一起。长短帧交替但平均仍流畅时，不降低清晰度。
    this.cost += Math.min(dt, 1 / 30);
    if (interacting) this.steady = 0;
    if (dt > 0.021) this.slow++;
    if (this.elapsed < 0.65 || this.frames < 8) return false;
    const slow = this.slow / this.frames;
    const over = slow > 0.3 && this.cost / this.frames > 0.0195;
    this.steady = !interacting && slow < 0.06 ? this.steady + this.elapsed : 0;
    if (this.trial > 0) {
      this.trial -= this.elapsed;
      // 只有升档后立刻又掉帧，才延长下次尝试的间隔。
      if (over) this.recovery = Math.min(48, this.recovery * 2);
      else if (this.trial <= 0) this.recovery = 6;
    }
    this.frames = this.slow = this.elapsed = this.cost = 0;
    if (over && this.level < 3) {
      this.trial = 0;
      this.level++;
      return true;
    }
    if (this.level > 0 && this.steady >= this.recovery) {
      this.level--;
      this.steady = 0;
      this.trial = 2;
      return true;
    }
    return false;
  }
}
