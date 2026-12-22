import { goHome, replay } from '../game/ctx';
import type { Chapter } from '../game/chapters';
import './style.css';
import './finish.css';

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

const icon = (path: string) => `<svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.45"><path d="${path}"/></svg>`;
const naming = (button: HTMLButtonElement, title: string) => {
  button.title = title;
  button.setAttribute('aria-label', title);
  return button;
};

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
  private noteResolve: (() => void) | null = null;

  onLens: (() => void) | null = null;
  onBack: (() => void) | null = null;
  onHint: (() => string[]) | null = null;
  onItem: ((id: string) => void) | null = null;
  onMute: ((m: boolean) => void) | null = null;
  onPlan: (() => void) | null = null;
  onJournal: (() => void) | null = null;
  onDrop: (() => void) | null = null;
  onUseAt: ((id: string, x: number, y: number) => void) | null = null;
  readonly history: string[] = [];
  private mark?: HTMLElement;
  private horizontal = false;
  private skipText?: () => void;
  onRestart: (() => void) | null = null;
  /** 只改按钮的样子（?mute 开局静音时用），不触发 onMute */
  setMuted: (m: boolean) => void = () => {};
  /** 玩家此刻能不能动手（过场、补间里锁着输入时，退后钮、镜钮不响应；代码自己收镜不受它管） */
  canAct: () => boolean = () => true;
  private muted = false;
  private muteBtns: HTMLButtonElement[] = [];

  constructor() {
    this.root = document.getElementById('ui')!;
    this.chrome = el('div', 'chrome');
    this.root.append(this.chrome);
    if (replay) {
      const banner = el('button', 'btn tour-home', '重游 · 回正篇');
      banner.onclick = () => { if (this.canAct()) goHome(); };
      this.chrome.append(banner);
    }

    this.backBtn = el('button', 'btn back hidden', '<span>‹</span> 退后');
    this.backBtn.onclick = () => {
      if (this.canAct()) this.onBack?.();
    };
    this.viewLabel = el('div', 'view-label');
    const tools = el('div', 'tools');
    const hint = naming(el('button', 'btn round request', '？'), '提示 (H)');
    hint.onclick = () => { if (this.canAct()) this.toggleHint(); };
    const mute = this.muteButton();
    this.setMuted = (m: boolean) => {
      this.muted = m;
      for (const b of this.muteBtns) {
        b.classList.toggle('off', m);
        b.setAttribute('aria-pressed', String(!m));
        naming(b, m ? '开启声音' : '静音');
      }
    };
    tools.append(this.journalButton(), hint, mute);
    this.inv = el('div', 'inv');
    this.lensBtn = el('button', 'lens-btn hidden', '<i></i><span>镜</span>');
    naming(this.lensBtn, '举起透光镜 (空格)');
    this.lensBtn.onclick = () => {
      if (this.canAct()) this.onLens?.();
    };
    this.caption = el('div', 'caption');
    this.caption.setAttribute('role', 'status');
    this.caption.setAttribute('aria-live', 'polite');
    this.hintBox = el('div', 'hint-box hidden');
    this.chrome.append(this.backBtn, this.viewLabel, tools, this.inv, this.lensBtn, this.hintBox);
    this.root.append(this.caption);

    this.note = el('div', 'note hidden');
    this.note.setAttribute('role', 'dialog');
    this.note.setAttribute('aria-label', '信笺');
    this.note.onclick = (e) => {
      if (e.target === this.note || (e.target as HTMLElement).classList.contains('note-close')) this.closeNote();
    };
    this.examine = el('div', 'examine hidden');
    this.root.append(this.note, this.examine);

    // 提示框开着时点别处（画面、物品栏、退后）就收起：以前只有再按 ? 或 H 才收得起来
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (this.hintBox.classList.contains('hidden')) return;
        const t = e.target as Node;
        if (this.hintBox.contains(t) || hint.contains(t)) return;
        this.hintBox.classList.add('hidden');
        // 点在画面上的这一下只用来收提示，不再落到机关上（第三关冷玩：收提示的同时把星壶泄空了）
        if (e.target instanceof HTMLCanvasElement) {
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true,
    );

    if (COARSE) {
      const foot = document.querySelector('#title .foot');
      if (foot) foot.textContent = '拖动环视 · 单击近观 · 点「退后」返回';
    }
  }

  /** 卷首、游玩与结局的声音开关共用同一偏好。 */
  private muteButton(): HTMLButtonElement {
    const b = naming(el('button', 'btn round sound', icon('M4 9H8L13 5V19L8 15H4ZM16 8Q20 12 16 16M19 5Q25 12 19 19')), '声音');
    b.classList.toggle('off', this.muted);
    b.onclick = () => {
      this.setMuted(!this.muted);
      try {
        localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      } catch {
        /* 存不了就只管这一局 */
      }
      this.onMute?.(this.muted);
    };
    this.muteBtns.push(b);
    this.setMuted(this.muted);
    return b;
  }

  /** 顶栏（退后、物品栏、镜钮）眼下露着没有：通关后的常驻状态、过场里是收着的 */
  get chromeShown(): boolean {
    return !this.chrome.classList.contains('gone');
  }

  private journalButton(): HTMLButtonElement {
    const b = naming(el('button', 'btn round journal', icon('M5 4H19V20H5Q3 20 3 18V6Q3 4 5 4ZM7 4V20M10 8H16M10 12H14M3 8H5M3 16H5')), '行记、字幕与操作 (J)');
    b.onclick = () => { if (this.canAct()) this.onJournal?.(); };
    return b;
  }

  /** 暗场里的时辰和方位，把七次换景串回同一间屋。 */
  markChapter(c: Chapter): void {
    this.hintTiers = this.hintLevel = 0;
    this.hintKey = '';
    this.mark?.remove();
    const stamp = el('div', 'chapter-mark', `<small>${c.label}</small><b>${c.name}</b><span>${c.time}　·　${c.place}</span>`);
    this.mark = stamp;
    this.root.append(stamp);
    stamp.onanimationend = () => stamp.remove();
    window.setTimeout(() => stamp.remove(), 3200);
  }

  // ---------- 标题 ----------
  setLoading(k: number): void {
    const bar = document.querySelector<HTMLElement>('#title .bar i');
    if (bar) bar.style.width = `${Math.round(k * 100)}%`;
  }

  /** 玩家可重游到过的章节。开发版和 ?select 允许查看全部。 */
  title(hasSave: boolean, resume: string, levels?: { label: string; name: string; go: () => void }[]): Promise<'new' | 'continue'> {
    return new Promise((resolve) => {
      const t = document.getElementById('title')!;
      t.classList.add('ready');
      const sound = this.muteButton();
      sound.classList.add('title-mute');
      t.append(sound);
      const menu = t.querySelector('.menu')!;
      menu.innerHTML = '';
      const go = (mode: 'new' | 'continue') => {
        t.inert = true;
        this.muteBtns = this.muteBtns.filter(b => b !== sound);
        t.classList.add('gone');
        window.setTimeout(() => t.remove(), 1600);
        resolve(mode);
      };
      if (hasSave) {
        const c = el('button', 'title-btn primary', `续启<small>${resume}</small>`);
        c.onclick = () => go('continue');
        menu.append(c);
      }
      const n = el('button', hasSave ? 'title-btn secondary' : 'title-btn primary', hasSave ? '重新开匣' : '启匣');
      // 有存档时「重新开匣」会清掉所有关的进度：和右上角的重开钮一样先问一句
      n.onclick = () => {
        if (!hasSave || confirm('清除全部进度，从头再来？')) go('new');
      };
      if (replay && hasSave) {
        const home = el('button', 'title-btn secondary', '回到正篇');
        home.onclick = goHome;
        menu.append(home);
      } else menu.append(n);
      if (levels?.length) {
        const pick = el('button', 'title-btn secondary', '选关');
        const panel = el('dialog', 'title-picker');
        const row = el('div', 'title-levels');
        const close = el('button', 'btn', '返回');
        panel.append(el('h2', '', '书斋八景'), el('p', '', '从所选章节重游，正篇进度会保留。'), row, close);
        close.onclick = () => panel.close();
        pick.onclick = () => panel.showModal();
        t.append(panel);
        for (const lv of levels) {
          const b = el('button', 'title-level', `<small>${lv.label}</small>${lv.name}`);
          b.title = `${lv.label} · ${lv.name}（从上一关刚通关的存档进）`;
          b.onclick = () => {
            lv.go();
          };
          row.append(b);
        }
        menu.append(pick);
      }
    });
  }

  // ---------- 字幕 ----------
  say(text: string, dur = 3.6): void {
    window.clearTimeout(this.captionTimer);
    if (this.history[0] !== text) {
      this.history.unshift(text);
      if (this.history.length > 60) this.history.pop();
    }
    if (this.noteOpen) return;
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
    this.closeHint();
    this.viewLabel.textContent = label ?? '';
    this.viewLabel.classList.toggle('show', !!label);
  }

  // ---------- 透光镜 ----------
  setLens(available: boolean, on: boolean): void {
    this.lensBtn.classList.toggle('hidden', !available);
    this.lensBtn.classList.toggle('on', on);
    naming(this.lensBtn, on ? '收起透光镜 (空格)' : '举起透光镜 (空格)');
    this.lensBtn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('lens-on', on);
  }

  // ---------- 物品栏 ----------
  renderInventory(items: InvSlot[], held: string | null, fresh?: string): void {
    const active = document.activeElement as HTMLElement | null;
    const focus = this.inv.contains(active) ? active?.dataset.id : null;
    this.inv.replaceChildren();
    for (const it of items) {
      const selected = held === it.id;
      const s = el('button', `slot${selected ? ' held' : ''}${it.note ? ' is-note' : ''}${fresh === it.id ? ' fresh' : ''}`);
      s.dataset.id = it.id;
      s.setAttribute('aria-pressed', String(selected));
      s.innerHTML = `<img draggable="false" src="${it.thumb}" alt=""><span>${it.name}</span>`;
      naming(s, it.note ? `${it.name} · 阅读` : `${it.name} · 点选后再点细看`);
      let moved = false;
      s.onclick = () => { if (this.canAct() && !moved) this.onItem?.(it.id); };
      if (!it.note) {
        s.onpointerdown = e => {
          moved = false;
          if (!this.canAct() || e.button !== 0 || !e.isPrimary) return;
          const drag = el('img', 'item-drag');
          drag.src = it.thumb;
          s.setPointerCapture(e.pointerId);
          s.onpointermove = m => {
            if (m.pointerId !== e.pointerId || Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 9 && !moved) return;
            if (!moved) this.root.append(drag);
            moved = true;
            drag.style.transform = `translate(${m.clientX}px, ${m.clientY}px)`;
          };
          const clear = () => {
            s.onpointermove = s.onpointerup = s.onpointercancel = s.onlostpointercapture = null;
            drag.remove();
          };
          s.onlostpointercapture = s.onpointercancel = clear;
          s.onpointerup = u => {
            clear();
            if (!moved || !this.canAct()) return;
            this.onUseAt?.(it.id, u.clientX, u.clientY);
          };
        };
      }
      this.inv.append(s);
      if (it.id === focus) s.focus({ preventScroll: true });
    }
    if (held) {
      const drop = naming(el('button', 'btn put-away', '收回'), '收回手中物件');
      drop.onclick = () => { if (this.canAct()) this.onDrop?.(); };
      this.inv.append(drop);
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
    // 信笺一铺开就收掉底下的字幕：开局那句教程、「获得××」原来都挂在信上、压着「收起」（换页不收）
    if (!open) this.hush();
    const tabRow = tabs ? `<div class="note-tabs">${tabs.labels.map((l, i) => `<button class="note-tab${i === tabs.at ? ' on' : ''}" data-i="${i}">${l}</button>`).join('')}</div>` : '';
    this.note.innerHTML = `${tabRow}<div class="paper${this.horizontal ? ' horizontal' : ''}${open && tabs ? ' flip' : ''}"><h2>${n.title}</h2><div class="body">${body}</div>${n.sign ? `<div class="sign">${n.sign}</div>` : ''}</div><div class="paper-row"><button class="note-mode">${this.horizontal ? '竖读' : '横读'}</button><button class="note-close">收起</button></div>`;
    const mode = this.note.querySelector<HTMLButtonElement>('.note-mode')!;
    const paper = this.note.querySelector<HTMLElement>('.paper')!;
    paper.tabIndex = 0;
    mode.onclick = () => {
      this.horizontal = !this.horizontal;
      paper.classList.toggle('horizontal', this.horizontal);
      paper.scrollTo(0, 0);
      mode.textContent = this.horizontal ? '竖读' : '横读';
    };
    if (tabs)
      this.note.querySelectorAll<HTMLButtonElement>('.note-tab').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const i = Number(b.dataset.i);
          if (i !== tabs.at) tabs.go(i);
        };
      });
    this.note.classList.remove('hidden');
    this.closeHint();
    paper.focus({ preventScroll: true });
    // 换页：沿用这张笺原来的 promise
    if (open && this.noteResolve) return this.notePromise ?? Promise.resolve();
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
    this.closeHint();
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
  closeHint(): boolean {
    const open = !this.hintBox.classList.contains('hidden');
    this.hintBox.classList.add('hidden');
    return open;
  }

  toggleHint(): void {
    if (this.noteOpen || !this.examine.classList.contains('hidden')) return;
    if (!this.hintBox.classList.contains('hidden')) {
      this.hintBox.classList.add('hidden');
      return;
    }
    const hints = this.onHint?.() ?? [];
    if (!hints.length) return this.say('这一处已经解开了。', 2);
    const key = hints[0];
    if (key !== this.hintKey) {
      this.hintKey = key;
      this.hintLevel = 0;
    }
    this.hintLevel = Math.min(this.hintLevel, hints.length - 1);
    const shown = hints.slice(0, this.hintLevel + 1);
    this.hintTiers = shown.length;
    const more = this.hintLevel + 1 < hints.length;
    this.hintBox.innerHTML = `<button class="dismiss" aria-label="收起提示">×</button><h4>提示　${shown.length} / ${hints.length}</h4>${shown.map((h) => `<p>${h}</p>`).join('')}${more ? '<button class="btn">再明白些</button>' : ''}`;
    this.hintBox.querySelector<HTMLButtonElement>('.dismiss')!.onclick = () => this.closeHint();
    const b = this.hintBox.querySelector<HTMLButtonElement>('.btn');
    if (b)
      b.onclick = () => {
        this.hintLevel++;
        this.hintBox.classList.add('hidden');
        this.toggleHint();
      };
    this.hintBox.classList.remove('hidden');
    this.hintBox.scrollTop = this.hintBox.scrollHeight;
  }

  // ---------- 杂项 ----------
  setChrome(visible: boolean): void {
    this.chrome.classList.toggle('gone', !visible);
    if (!visible) this.closeHint();
  }

  /** 可点按补全当页文字，补全的那一下不能同时选中下一关。 */
  fastRead(): boolean {
    if (!this.skipText) return false;
    this.skipText();
    return true;
  }

  async ending(lines: string[], o: { title?: string; stay?: string; next?: string } = {}): Promise<'stay' | 'next'> {
    this.hush();
    this.setChrome(false);
    const box = el('div', 'ending' + (lines.length ? '' : ' colophon'));
    const fin = el('h1', '', o.title ?? '璇玑匣');
    const paras = lines.map(line => el('p', '', line));
    const skip = el('button', 'read-all', '展开全文');
    const row = el('div', 'ending-row');
    const stay = el('button', 'title-btn', o.stay ?? '留下');
    const next = o.next ? el('button', 'title-btn primary', o.next) : null;
    row.append(stay);
    if (next) row.append(next);
    row.inert = true;
    box.append(fin, ...paras, row);
    this.root.append(box);
    if (lines.length) box.append(skip);
    await new Promise<void>(done => {
      const timers: number[] = [];
      const show = () => {
        timers.forEach(t => window.clearTimeout(t));
        this.skipText = undefined;
        skip.remove();
        for (const p of paras) p.classList.add('show');
        fin.classList.add('show');
        row.inert = false;
        row.classList.add('show');
        done();
      };
      this.skipText = show;
      skip.onclick = show;
      timers.push(window.setTimeout(() => fin.classList.add('show'), 50));
      paras.forEach((p, i) => timers.push(window.setTimeout(() => p.classList.add('show'), 400 + i * 2100)));
      timers.push(window.setTimeout(show, lines.length * 2100 + 550));
    });
    const pick = await new Promise<'stay' | 'next'>(r => {
      stay.onclick = () => r('stay');
      if (next) next.onclick = () => r('next');
    });
    box.inert = true;
    box.classList.add('gone');
    window.setTimeout(() => box.remove(), 650);
    return pick;
  }

  /** 通关后随时可移步、重读行记、静音。 */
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
    bar.append(this.journalButton(), this.muteButton());
    if (!next) {
      const home = el('button', 'btn', '回卷首');
      home.onclick = goHome;
      bar.append(home);
    }
    this.root.append(bar);
    const tip = el('div', 'again-tip', `${replay ? '重游 · ' : ''}拖动环视 · ${ZOOM_WORD}`);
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
