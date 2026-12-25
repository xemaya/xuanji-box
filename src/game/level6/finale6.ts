import { ease, jolt, tween, wait } from '../../engine/tween';
import type { L6Env } from './env6';
import type { JadeStar } from './jade6';
import { BEAT, L6_FLAG, STAR, STAR_BEAT, STROKES } from './logic';
import type { Lu } from './lu6';
import type { Qi } from './qi6';
import type { Spin } from './spin6';

/** 一拍多少秒。后半句放慢：一声一笔，看得清灰是怎么连起来的 */
const BEAT_T = 0.36;
const SLOW_T = 0.62;
/** 奏曲子的时候鼓身每秒转几度 */
export const PLAY_RATE = BEAT / BEAT_T;
const SLOW_RATE = BEAT / SLOW_T;
/** 从这一拍起镜头往案面上方走，曲子也从这儿放慢：头一笔落下的时候刚好到 */
const RISE_BEAT = 15.6;
/** 灰星：刚连成时多亮；铜管升起来以后留下淡淡的一颗 */
export const STAR_BRIGHT = 1;
export const STAR_DIM = 0.3;
/** 灰星亮着的时候，斜阳已经从案面上移开几成 */
export const STAR_HOUR = 0.6;

export const MASTER_NOTE = {
  title: '管里的字条',
  body: '冬至那天夜半，没有人敲钟。\n最高的那根管，黄钟，\n自己飞起了灰。\n我抬起头，看见一颗不认识的星。\n翻遍星图，没有它。',
  sign: '师 记',
};

export interface Show {
  /** 炉子着了以后：奏一曲，灰连成星，停在那儿等人 */
  play(o: { again: boolean }): Promise<void>;
  /** 铜钮提到头了：铜管、玉磬上的星、字条 */
  rise(): Promise<void>;
  /** 钟响了：奏到后半句的时候，这一声带起星上的两笔 */
  heard(k: number): void;
  /** 正奏到后半句：灰柱收小，别挡着案面 */
  soft(): boolean;
}

/**
 * 结局分两截。
 * 前一截自己走：火起来，热气推着叶轮，鼓身空转几下上足劲，停一停，从头奏一曲。奏到后半句，镜头到了案面上方；
 * 六口钟从大到小各一下，每一声先飞起自己那根管，余音再带起下一根：十一笔，灰连成一颗星。最后那一笔走到一半散了。
 * 星一直亮着，等人动案心的铜钮。
 * 后一截从铜钮提到头起：它是一根铜管的盖子。星光慢慢暗下去，镜头抬起来经过玉磬，磬上的星缺着同一笔；末了是师父的字条。
 */
export function setupFinale(
  env: L6Env,
  p: { qi: Qi; lu: Lu; spin: Spin; jade: JadeStar; hum: () => void; soft: (lu: number, vol: number, dur: number) => void; setHour: (k: number) => void; end: () => Promise<void> },
): Show {
  const { ctx } = env;
  const { rig, hud, sfx, state } = ctx;
  const { qi, lu, spin } = p;
  /** 正在奏：从哪一度起的 */
  let from: number | null = null;
  const beat = () => (from === null ? -1 : (spin.turn - from) / BEAT - 0.9);
  const reach = async (b: number) => {
    while (beat() < b) await wait(0.03);
  };
  const line = (i: number, dur: number) => {
    if (i < 0 || i >= STROKES.length) return;
    qi.stroke(i, dur);
  };

  const play = async ({ again }: { again: boolean }) => {
    if (ctx.lensOn) hud.onLens?.();
    qi.setStar(false);
    qi.shine(STAR_BRIGHT);
    if (!again) {
      // 白点上先冒一缕烟，烟浓了，火一下起来
      for (let i = 0; i < 6; i++) {
        qi.emit(lu.tinder, 10 + i * 5, 0.22 + i * 0.05);
        sfx.breath6(0.3 + i * 0.08);
        await wait(0.2);
      }
      hud.say('光缩成了一个白点。火绒冒烟，着了。', 4.5);
    }
    void tween(1.4, (k) => lu.setBeam(1 - 0.6 * k));
    sfx.ignite();
    await tween(again ? 0.8 : 1.3, (k) => lu.setFire(k), ease.out);
    await wait(0.5);

    // 热气顶上来：叶轮先动，越转越快；空转到开局的角度，正好停一停
    const start = Math.ceil((spin.turn + 40) / 360) * 360;
    spin.auto = 0;
    void wait(1.1).then(() => {
      void rig.go('zou6', 2.6);
      hud.say('热气推着叶轮，整架钟自己动了起来。', 4.5);
    });
    await spin.glide(start, 2.6 + (start - spin.turn) / 90);
    await wait(1.0);

    // 从头奏。奏到后半句放慢，镜头到案面上方，斜阳从案面上移开，看灰一笔一笔连起来
    from = start;
    const played = spin.play(PLAY_RATE, start + 360);
    await reach(RISE_BEAT);
    spin.auto = SLOW_RATE;
    void rig.go('star6', 1.6);
    void tween(4.5, (k) => p.setHour(STAR_HOUR * k));
    await played;
    from = null;
    spin.set(0);
    // 十一笔一笔不少
    while (qi.drawn() < STROKES.length) {
      line(qi.drawn(), 0.3);
      await wait(0.32);
    }
    p.hum();
    p.soft(7, 0.09, 3.2);
    await wait(0.9);
    p.soft(STAR[11], 0.04, 1.6);
    await qi.half();
    sfx.breath6(0.5);
    hud.say('灰连成了一颗星。末一笔走到一半散了，缺着一道口子。', 7);
    void tween(3, (k) => {
      lu.setFire(1 - k);
      lu.setBeam(0.4 * (1 - k));
    });
    state.set(L6_FLAG.star);
    qi.probe(true);
    await wait(1.6);
  };

  const rise = async () => {
    qi.probe(false);
    jolt(rig, 0.01);
    sfx.clunk(0.7);
    void tween(2.6, (k) => qi.hzLight(k), ease.inOut);
    hud.say('铜钮底下是一根铜管，它是这根管的盖子。', 4);
    await wait(1.5);
    // 星光暗下去，镜头从案面抬起来，经过玉磬
    void tween(5.5, (k) => qi.shine(STAR_BRIGHT + (STAR_DIM - STAR_BRIGHT) * k), ease.inOut);
    await rig.go('jade6', 2.4);
    p.hum();
    p.soft(7, 0.1, 3.0);
    void tween(0.8, (k) => p.jade.light(0.9 * k, 0));
    await wait(0.9);
    hud.say('玉磬上刻的也是它，缺的也是这一笔。', 5);
    // 缺的那一笔亮三下，留不住
    await tween(2.7, (k) => p.jade.light(0.9, Math.sin(k * Math.PI * 3) ** 2 * (1 - 0.35 * k)), ease.linear);
    void tween(2, (k) => p.jade.light(0.9 * (1 - k), 0));
    await rig.go('zou6', 2.2);
    hud.say('管里卷着一张字条。', 3);
    await wait(1.2);
    await hud.showNote(MASTER_NOTE);
    // 斜阳从钟架上移开
    await tween(3.4, (k) => p.setHour(STAR_HOUR + (1 - STAR_HOUR) * k), ease.inOut);
    state.set(L6_FLAG.finale);
    await p.end();
  };

  return {
    play,
    rise,
    soft: () => beat() > RISE_BEAT,
    heard(k) {
      // 后半句：从大钟那一下起，一口钟带起两笔。敲响的时候连到它自己那根管，余音再连到下一根
      if (beat() < STAR_BEAT - 1 || qi.drawn() < 2 * k - 1) return;
      line(2 * k - 1, SLOW_T * 0.85);
      void wait(SLOW_T).then(() => {
        qi.puff(STAR[2 * k + 1], 0.3);
        p.soft(STAR[2 * k + 1], 0.05, 1.8);
        line(2 * k, SLOW_T * 0.85);
      });
    },
  };
}
