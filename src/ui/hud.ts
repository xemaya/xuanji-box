import './style.css';

export interface InvSlot {
  id: string;
  name: string;
  thumb: string;
  note: boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** 触屏（手机、平板）：操作说明换成手指的说法 */
export const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** 「拖动环视 · 滚轮远近」的触屏版 */
export const ZOOM_WORD = COARSE ? '双指远近' : '滚轮远近';

const MUTE_KEY = 'xuanji-box-muted';
/** 上次是不是关了声音（静音跟着浏览器走，刷新、续启都还是静音） */
export function mutedPref(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

/** 所有 DOM 界面：标题、物品栏、镜钮、字幕、笺、察看说明、终幕 */
export class Hud {
  private root: HTMLElement;
  private caption: HTMLElement;
  private captionTimer = 0;
  private inv: HTMLElement;
  private backBtn: HTMLButtonElement;
  private lensBtn: HTMLButtonElement;
  private viewLabel: HTMLElement;
  private note: HTMLElement;
  private examine: HTMLElement;
  private hintBox: HTMLElement;
  private chrome: HTMLElement;
  private fadeEl: HTMLElement;
  private noteResolve: (() => void) | null = null;

  onLens: (() => void) | null = null;
  onBack: (() => void) | null = null;
  onHint: (() => string[]) | null = null;
  onItem: ((id: string) => void) | null = null;
  onMute: ((m: boolean) => void) | null = null;
  onRestart: (() => void) | null = null;
  /** 只改按钮的样子（?mute 开局静音时用），不触发 onMute */
  setMuted: (m: boolean) => void = () => {};
  onExamineClose: (() => void) | null = null;
  /** 玩家此刻能不能动手（过场、补间里锁着输入时，退后钮、镜钮不响应；代码自己收镜不受它管） */
  canAct: () => boolean = () => true;
  private muted = false;
  private muteBtns: HTMLButtonElement[] = [];

  constructor() {
    this.root = document.getElementById('ui')!;
    this.chrome = el('div', 'chrome');
    this.root.append(this.chrome);

    this.backBtn = el('button', 'btn back hidden', '<span>‹</span> 退后');
    this.backBtn.onclick = () => {
      if (this.canAct()) this.onBack?.();
    };
    this.viewLabel = el('div', 'view-label');
    const tools = el('div', 'tools');
    const hint = el('button', 'btn round', '?');
    hint.title = '提示 (H)';
    hint.onclick = () => this.toggleHint();
    const mute = this.muteButton();
    this.setMuted = (m: boolean) => {
      this.muted = m;
      for (const b of this.muteBtns) b.classList.toggle('off', m);
    };
    const restart = el('button', 'btn round', '↺');
    restart.title = '重新开始';
    restart.onclick = () => {
      if (confirm('清除全部进度，从头再来？')) this.onRestart?.();
    };
    tools.append(hint, mute, restart);
    this.inv = el('div', 'inv');
    this.lensBtn = el('button', 'lens-btn hidden', '<i></i><span>镜</span>');
    this.lensBtn.title = '透光镜 (空格)';
    this.lensBtn.onclick = () => {
      if (this.canAct()) this.onLens?.();
    };
    this.caption = el('div', 'caption');
    this.hintBox = el('div', 'hint-box hidden');
    this.chrome.append(this.backBtn, this.viewLabel, tools, this.inv, this.lensBtn, this.hintBox);
    this.root.append(this.caption);

    this.note = el('div', 'note hidden');
    this.note.onclick = (e) => {
      if (e.target === this.note || (e.target as HTMLElement).classList.contains('note-close')) this.closeNote();
    };
    this.examine = el('div', 'examine hidden');
    this.fadeEl = el('div', 'fade');
    this.root.append(this.note, this.examine, this.fadeEl);

    // 提示框开着时点别处（画面、物品栏、退后）就收起：以前只有再按 ? 或 H 才收得起来
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (this.hintBox.classList.contains('hidden')) return;
        const t = e.target as Node;
        if (this.hintBox.contains(t) || hint.contains(t)) return;
        this.hintBox.classList.add('hidden');
      },
      true,
    );

    if (COARSE) {
      const foot = document.querySelector('#title .foot');
      if (foot) foot.textContent = '拖动环视 · 单击近观 · 点「退后」返回';
    }
  }

  /** 静音钮：顶栏一枚，通关后的常驻栏再一枚，两枚同步 */
  private muteButton(): HTMLButtonElement {
    const b = el('button', 'btn round', '♪');
    b.title = '声音';
    b.classList.toggle('off', this.muted);
    b.onclick = () => {
      this.muted = !this.muted;
      for (const x of this.muteBtns) x.classList.toggle('off', this.muted);
      try {
        localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      } catch {
        /* 存不了就只管这一局 */
      }
      this.onMute?.(this.muted);
    };
    this.muteBtns.push(b);
    return b;
  }

  /** 顶栏（退后、物品栏、镜钮）眼下露着没有：通关后的常驻状态、过场里是收着的 */
  get chromeShown(): boolean {
    return !this.chrome.classList.contains('gone');
  }

  // ---------- 标题 ----------
  setLoading(k: number): void {
    const bar = document.querySelector<HTMLElement>('#title .bar i');
    if (bar) bar.style.width = `${Math.round(k * 100)}%`;
  }

  /** levels：测试用的选关钮（开发版或带 ?select 才给）；点了由调用方换页，标题页不收 */
  title(hasSave: boolean, levels?: { label: string; name: string; go: () => void }[]): Promise<'new' | 'continue'> {
    return new Promise((resolve) => {
      const t = document.getElementById('title')!;
      t.classList.add('ready');
      const menu = t.querySelector('.menu')!;
      menu.innerHTML = '';
      const go = (mode: 'new' | 'continue') => {
        t.classList.add('gone');
        window.setTimeout(() => t.remove(), 1600);
        resolve(mode);
      };
      if (hasSave) {
        const c = el('button', 'title-btn', '续 启');
        c.onclick = () => go('continue');
        menu.append(c);
      }
      const n = el('button', 'title-btn', hasSave ? '重 新 开 匣' : '启 匣');
      // 有存档时「重新开匣」会清掉所有关的进度：和右上角的重开钮一样先问一句
      n.onclick = () => {
        if (!hasSave || confirm('清除全部进度，从头再来？')) go('new');
      };
      menu.append(n);
      if (levels?.length) {
        const row = el('div', 'title-levels');
        row.append(el('span', '', '选关'));
        for (const lv of levels) {
          const b = el('button', 'title-level', lv.label);
          b.title = `${lv.label} · ${lv.name}（从上一关刚通关的存档进）`;
          b.onclick = () => {
            if (!hasSave || confirm(`选关会覆盖现在的进度，从${lv.label}开局。继续吗？`)) lv.go();
          };
          row.append(b);
        }
        menu.append(row);
      }
    });
  }

  // ---------- 字幕 ----------
  say(text: string, dur = 3.6): void {
    window.clearTimeout(this.captionTimer);
    this.caption.textContent = text;
    this.caption.classList.add('show');
    this.captionTimer = window.setTimeout(() => this.caption.classList.remove('show'), dur * 1000);
  }

  /** 立刻收掉当前字幕 */
  hush(): void {
    window.clearTimeout(this.captionTimer);
    this.caption.classList.remove('show');
  }

  // ---------- 机位 ----------
  setView(label: string | undefined, canBack: boolean): void {
    this.backBtn.classList.toggle('hidden', !canBack);
    this.viewLabel.textContent = label ?? '';
    this.viewLabel.classList.toggle('show', !!label);
  }

  // ---------- 透光镜 ----------
  setLens(available: boolean, on: boolean): void {
    this.lensBtn.classList.toggle('hidden', !available);
    this.lensBtn.classList.toggle('on', on);
    document.body.classList.toggle('lens-on', on);
  }

  // ---------- 物品栏 ----------
  renderInventory(items: InvSlot[], held: string | null, fresh?: string): void {
    this.inv.innerHTML = '';
    for (const it of items) {
      const s = el('button', `slot${held === it.id ? ' held' : ''}${it.note ? ' is-note' : ''}${fresh === it.id ? ' fresh' : ''}`);
      s.innerHTML = `<img src="${it.thumb}" alt=""><span>${it.name}</span>`;
      s.title = it.note ? `${it.name}（点击阅读）` : `${it.name}（点击选中，再点一次细看）`;
      s.onclick = () => this.onItem?.(it.id);
      this.inv.append(s);
    }
  }

  // ---------- 笺 ----------
  /**
   * 笺：{字} 镜下发亮的字（平时也看得见）；⟦一段⟧ 隐墨（平时看不见，镜下才显，第三关日录）。
   * tabs：一册书的几页，上面一排页签，点了换页（同一张笺，不重新弹出）。
   */
  showNote(n: { title: string; body: string; sign?: string }, tabs?: { labels: string[]; at: number; go: (i: number) => void }): Promise<void> {
    const body = n.body
      .split('\n')
      .map((ln) => `<p>${ln.replace(/\{(.)\}/g, '<b class="hid">$1</b>').replace(/⟦([^⟧]*)⟧/g, '<span class="ink">$1</span>')}</p>`)
      .join('');
    const open = !this.note.classList.contains('hidden');
    const tabRow = tabs ? `<div class="note-tabs">${tabs.labels.map((l, i) => `<button class="note-tab${i === tabs.at ? ' on' : ''}" data-i="${i}">${l}</button>`).join('')}</div>` : '';
    this.note.innerHTML = `${tabRow}<div class="paper${open && tabs ? ' flip' : ''}"><h2>${n.title}</h2><div class="body">${body}</div>${n.sign ? `<div class="sign">${n.sign}</div>` : ''}</div><button class="note-close">收起</button>`;
    if (tabs)
      this.note.querySelectorAll<HTMLButtonElement>('.note-tab').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const i = Number(b.dataset.i);
          if (i !== tabs.at) tabs.go(i);
        };
      });
    this.note.classList.remove('hidden');
    // 换页：沿用这张笺原来的 promise
    if (open && tabs && this.noteResolve) return this.notePromise ?? Promise.resolve();
    this.notePromise = new Promise((resolve) => {
      this.noteResolve = resolve;
    });
    return this.notePromise;
  }
  private notePromise: Promise<void> | null = null;

  closeNote(): boolean {
    if (this.note.classList.contains('hidden')) return false;
    this.note.classList.add('hidden');
    this.noteResolve?.();
    this.noteResolve = null;
    return true;
  }

  get noteOpen(): boolean {
    return !this.note.classList.contains('hidden');
  }

  // ---------- 察看 ----------
  showExamine(name: string, desc: string, onClose: () => void): void {
    this.examine.innerHTML = `<h3>${name}</h3><p>${desc}</p><button class="btn">收起</button><small>拖动可转动物件</small>`;
    this.examine.querySelector('button')!.onclick = onClose;
    this.examine.classList.remove('hidden');
    this.chrome.classList.add('dim');
  }

  hideExamine(): void {
    this.examine.classList.add('hidden');
    this.chrome.classList.remove('dim');
  }

  // ---------- 提示 ----------
  private hintLevel = 0;
  /** 刚才那次打开提示框时摆出了几档（关卡要知道开到了第几档：第七关第三档打开以后一路带着走） */
  hintTiers = 0;
  private hintKey = '';
  toggleHint(): void {
    if (!this.hintBox.classList.contains('hidden')) {
      this.hintBox.classList.add('hidden');
      return;
    }
    const hints = this.onHint?.() ?? [];
    if (!hints.length) return;
    const key = hints[0];
    if (key !== this.hintKey) {
      this.hintKey = key;
      this.hintLevel = 0;
    }
    const shown = hints.slice(0, this.hintLevel + 1);
    this.hintTiers = shown.length;
    const more = this.hintLevel + 1 < hints.length;
    this.hintBox.innerHTML = `<h4>提示</h4>${shown.map((h) => `<p>${h}</p>`).join('')}${more ? '<button class="btn">再明白些</button>' : ''}`;
    const b = this.hintBox.querySelector('button');
    if (b)
      b.onclick = () => {
        this.hintLevel++;
        this.hintBox.classList.add('hidden');
        this.toggleHint();
      };
    this.hintBox.classList.remove('hidden');
  }

  // ---------- 杂项 ----------
  setChrome(visible: boolean): void {
    this.chrome.classList.toggle('gone', !visible);
    if (!visible) this.hintBox.classList.add('hidden');
  }

  async fade(toBlack: boolean, ms = 1200): Promise<void> {
    this.fadeEl.style.transitionDuration = `${ms}ms`;
    this.fadeEl.classList.toggle('black', toBlack);
    await sleep(ms);
  }

  /** 终幕：逐行浮现，最后给一个留下的按钮；有下一关时再给一个去下一关的按钮 */
  async ending(lines: string[], o: { title?: string; stay?: string; next?: string } = {}): Promise<'stay' | 'next'> {
    const box = el('div', 'ending');
    this.root.append(box);
    for (const ln of lines) {
      const p = el('p', '', ln);
      box.append(p);
      await sleep(60);
      p.classList.add('show');
      await sleep(2600);
    }
    await sleep(800);
    const fin = el('h1', '', o.title ?? '璇 玑 匣');
    box.append(fin);
    await sleep(60);
    fin.classList.add('show');
    await sleep(1800);
    const row = el('div', 'ending-row');
    box.append(row);
    const stay = el('button', 'title-btn', o.stay ?? '留 在 星 空 下');
    row.append(stay);
    const next = o.next ? el('button', 'title-btn', o.next) : null;
    if (next) row.append(next);
    await sleep(60);
    row.classList.add('show');
    const pick = await new Promise<'stay' | 'next'>((r) => {
      stay.onclick = () => r('stay');
      if (next) next.onclick = () => r('next');
    });
    box.classList.add('gone');
    window.setTimeout(() => box.remove(), 1500);
    return pick;
  }

  /** 通关后的常驻状态：只留重开按钮；有下一关时多一个入口 */
  setEnded(next?: { label: string; go: () => void }): void {
    this.chrome.classList.add('gone');
    if (document.querySelector('.again')) return;
    const bar = el('div', 'again');
    // 左上角原来是「退后」，玩家会顺手去点：那个位置放「下一关」（或静音），清空进度的「再启一匣」排到最后，
    // 而且要过一句确认（第六关冷玩发现：通关后顺手点了退后的位置，弹出清空全部进度的确认框）
    if (next) {
      const n = el('button', 'btn next', next.label);
      n.onclick = () => next.go();
      bar.append(n);
    }
    // 留在结局里时环境声一直响：静音钮也留一枚
    bar.append(this.muteButton());
    const b = el('button', 'btn restart-all', '↺ 再启一匣');
    b.onclick = () => {
      if (confirm('清除全部进度，从头再来？')) this.onRestart?.();
    };
    bar.append(b);
    this.root.append(bar);
    const tip = el('div', 'again-tip', `拖动环视 · ${ZOOM_WORD}`);
    this.root.append(tip);
  }

  /** 撤掉通关后的常驻按钮（进下一关时） */
  clearEnded(): void {
    const bar = document.querySelector('.again');
    if (bar) this.muteBtns = this.muteBtns.filter((b) => !bar.contains(b));
    bar?.remove();
    document.querySelector('.again-tip')?.remove();
    document.querySelector('.ending')?.remove();
    this.chrome.classList.remove('gone');
  }

  // ---------- 窥管 ----------
  private dialEl: HTMLElement | null = null;
  /** 定时读数：金针此刻指着哪个节气、哪个时辰。null = 收起；ok = 对上了 */
  setDial(v: { date: string; hour: string; ok?: boolean; want?: string } | null): void {
    if (!this.dialEl) {
      this.dialEl = el('div', 'dial');
      this.root.append(this.dialEl);
    }
    this.dialEl.classList.toggle('on', !!v);
    if (!v) return;
    this.dialEl.classList.toggle('ok', !!v.ok);
    const html = `<p><span>金针所指</span><b>${v.date}</b><i>·</i><b>${v.hour}时</b></p>` + (v.want ? `<p class="want"><span>玉衡所刻</span>${v.want}</p>` : '');
    if (this.dialEl.innerHTML !== html) this.dialEl.innerHTML = html;
  }

  /** 漏刻读数（第三关）：漏箭指到哪一个时辰、月影落在哪里。与定时读数共用一块牌子 */
  setClock(v: { hour: string; geng: string; moon: string; stop?: boolean; ok?: boolean } | null): void {
    if (!this.dialEl) {
      this.dialEl = el('div', 'dial');
      this.root.append(this.dialEl);
    }
    this.dialEl.classList.toggle('on', !!v);
    if (!v) return;
    this.dialEl.classList.toggle('ok', !!v.ok);
    const html = `<p><span>漏箭所指</span><b>${v.hour}</b><i>·</i><b>${v.geng}</b>${v.stop ? '<em>箭尽</em>' : ''}</p><p class="want"><span>月影所及</span>${v.moon}</p>`;
    if (this.dialEl.innerHTML !== html) this.dialEl.innerHTML = html;
  }

  private finderEl: HTMLCanvasElement | null = null;
  /** 寻星盘：窥管视角左下角的一张小星图。画什么由调用方定 */
  finder(): HTMLCanvasElement {
    if (!this.finderEl) {
      this.setSight(document.body.classList.contains('sighting'));
      this.finderEl = document.createElement('canvas');
      this.finderEl.className = 'finder';
      this.finderEl.width = this.finderEl.height = 400;
      this.sightEl!.append(this.finderEl);
    }
    return this.finderEl;
  }

  private sightEl: HTMLElement | null = null;
  /** 窥管视角的圆形视野与准星。lit 让准星亮一下（对准了什么的时候） */
  setSight(on: boolean, lit = false): void {
    if (!this.sightEl) {
      this.sightEl = el('div', 'sight', '<i class="ring"></i><i class="cross"></i>');
      this.root.prepend(this.sightEl);
    }
    this.sightEl.classList.toggle('on', on);
    this.sightEl.classList.toggle('lit', lit);
    document.body.classList.toggle('sighting', on);
  }
}
