import { drawPlan } from './roomPlan';
import { chapterOf, CHAPTERS, complete, recordOf, type Chapter } from '../game/chapters';
import { goHome, replay, type State } from '../game/ctx';

type Tab = '行记' | '斋图' | '字幕' | '操作';
type TabOptions = {
  state: State;
  recent: () => string[];
  restart: () => void;
  recenter: () => void;
  resize: () => void;
  pause: (on: boolean) => void;
  finished: () => boolean;
  destination: (n: number) => (() => void) | undefined;
};
const button = (name: string, action: () => void) => {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = action;
  return b;
};
const prefs = 'xuanji-comfort';
export function applyPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(prefs) ?? '{}');
    for (const key of ['light', 'steady', 'large', 'economy']) if (saved?.[key] === true) document.body.classList.add(key);
  } catch {
    /* 不影响本局 */
  }
}

/** 只记已见线索和本次游玩的字幕。对话框打开时暂停机件，不让演出趁阅读时开始。 */
export class Folio {
  private el = document.createElement('dialog');
  private page = document.createElement('section');
  private n = 1;
  private tabs = new Map<Tab, HTMLButtonElement>();

  constructor(private opt: TabOptions) {
    const dlg = this.el;
    dlg.className = 'folio';
    dlg.setAttribute('aria-label', '书斋行记');
    const nav = document.createElement('nav');
    for (const key of ['行记', '斋图', '字幕', '操作'] as const) {
      const b = button(key, () => this.render(key));
      this.tabs.set(key, b);
      nav.append(b);
    }
    const close = button('收起 ×', () => this.close());
    close.className = 'fold';
    nav.append(close);
    dlg.append(nav, this.page);
    dlg.addEventListener('click', (e) => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.close();
    });
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    document.body.append(dlg);
  }

  get opened() {
    return this.el.open;
  }
  open(tab: Tab = '行记') {
    if (this.opened) return;
    this.n = chapterOf(this.opt.state).n;
    this.render(tab);
    this.opt.pause(true);
    this.el.showModal();
  }
  close() {
    this.el.close();
    this.opt.pause(false);
  }

  private line(text: string, tag = 'p') {
    const p = document.createElement(tag);
    p.textContent = text;
    this.page.append(p);
    return p;
  }

  private render(tab: Tab) {
    const { state, recent, restart, recenter } = this.opt;
    const p = this.page;
    this.tabs.forEach((b, key) => b.setAttribute('aria-pressed', String(key === tab)));
    p.replaceChildren();
    p.scrollTop = 0;
    if (tab === '行记') {
      const here = chapterOf(state);
      const nav = document.createElement('div');
      nav.className = 'records';
      for (const c of CHAPTERS.slice(0, here.n)) {
        const b = button(c.name, () => {
          this.n = c.n;
          this.render('行记');
        });
        b.setAttribute('aria-pressed', String(this.n === c.n));
        nav.append(b);
      }
      if (here.n > 1) p.append(nav);
      const c: Chapter = CHAPTERS[this.n - 1];
      this.line(`${replay ? '重游 · ' : ''}${c.label}　${c.time} · ${c.place}`, 'small');
      const travel = this.opt.destination(c.n);
      if (travel) {
        const move = button('移步' + c.place, () => {
          this.close();
          travel();
        });
        move.className = 'travel';
        p.append(move);
      }
      this.line(c.object, 'h2');
      const lines = recordOf(state, c);
      lines.forEach((line) => this.line(line));
      if (complete(state, c.n)) this.line('已毕', 'strong');
      if (state.saveFailed) this.line('浏览器未能保存进度。请暂时不要关闭或刷新本页。', 'em');
    } else if (tab === '斋图') {
      const here = chapterOf(state);
      this.line(here.n === 8 ? '点器物翻阅行记，按「移步」前往。' : '点器物，重读这一处的行记。', 'small');
      p.append(
        drawPlan(here, (n) => {
          this.n = n;
          this.render('行记');
        }),
      );
    } else if (tab === '字幕') {
      this.line('本次游玩 · 新句在前', 'small');
      const lines = recent();
      if (!lines.length) this.line('还没有新的字幕。');
      for (const ln of lines) this.line(ln);
    } else {
      this.line('环视与细看', 'h2');
      this.line('拖动空处转动视角，滚轮或双指缩放。点器物靠近，点「退后」、按 Esc 或右键返回。');
      this.line('点物件拿在手里，再点一次细看。选中后点安装处，也可直接拖放。点空处收回。读信和细看时也能举镜。');
      this.line('空格举镜或收镜，H 看提示，J 翻行记。');
      const controls = this.line('', 'div');
      controls.className = 'comfort';
      for (const [key, text] of [
        ['light', '提亮暗部'],
        ['large', '放大字幕'],
        ['steady', '减弱晃动'],
        ['economy', '流畅画质'],
      ]) {
        const active = () => document.body.classList.contains(key);
        const b = button(text, () => {
          document.body.classList.toggle(key);
          b.setAttribute('aria-pressed', String(active()));
          if (key === 'economy') this.opt.resize();
          const has = (id: string) => document.body.classList.contains(id);
          try {
            localStorage.setItem(prefs, JSON.stringify({ light: has('light'), steady: has('steady'), large: has('large'), economy: has('economy') }));
          } catch {
            /* 只改本局 */
          }
        });
        b.setAttribute('aria-pressed', String(active()));
        controls.append(b);
      }
      const row = this.line('', 'div');
      row.className = 'comfort';
      if (!this.opt.finished())
        row.append(
          button('回正视角', () => {
            this.close();
            recenter();
          }),
        );
      row.append(button(replay ? '回到正篇' : '回卷首', goHome));
      const erase = button('重新开匣', () => {
        if (confirm('将清除八关的全部进度，从第一关重新开始。确定吗？')) restart();
      });
      erase.className = 'erase';
      if (!replay) row.append(erase);
      this.line(
        state.saveFailed ? '存档失败，刷新会丢失本局进度。' : replay ? '重游仅暂存于当前标签页，不影响正篇。' : '解谜进度自动保存在此浏览器中。',
        'small',
      );
    }
  }
}
