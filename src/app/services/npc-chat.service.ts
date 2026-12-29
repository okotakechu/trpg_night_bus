import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { GameStateService } from './game-state.service';

export type TopicCondition =
  | 'always'
  | string
  | { not: TopicCondition }
  | { eq: [string, any] }
  | { gt: [string, number] }
  | { gte: [string, number] }
  | { lt: [string, number] }
  | { lte: [string, number] }
  | { all: TopicCondition[] }
  | { any: TopicCondition[] };

export interface TopicResponseRule {
  condition?: TopicCondition;
  reply: string;
}

export interface TopicDatasetEntry {
  id: string;
  chipLabel?: string;
  displayWord: string;
  isClue?: boolean;
  costMinutes: number;
  words: string[];
  chipCondition?: TopicCondition;
  setFlags?: Record<string, any>;
  responses: TopicResponseRule[];
}

export interface NpcDataset {
  npcName: string;
  openings: {
    default: string;
    stage3?: string;
    stage4?: string;
    revisit?: string;
  };
  fallback: {
    default: string;
    stage3?: string;
  };
  topics: TopicDatasetEntry[];
}

export type NpcTopicsDatabase = Record<string, NpcDataset>;

export interface ChatContext {
  npcId: string;
  flags: Record<string, any>;
  askedTopicIds: string[];
}

export interface ChatTopicChip {
  id: string;
  label: string;
  displayWord: string;
  isClue: boolean;
  asked: boolean;
  costMinutes: number;
}

export interface ChatTurnResult {
  askedWord: string;
  reply: string;
  topicId?: string;
  minutesSpent: number;
  setFlags?: Record<string, any>;
  systemNotes?: string[];
}

/**
 * 外部データセット（public/scenario/npc-topics.json）を元に、
 * 単語ベース（「〇〇について聞く」）の会話と話題チップを制御するサービス。
 */
@Injectable({
  providedIn: 'root',
})
export class NpcChatService {
  private dataset: NpcTopicsDatabase | null = null;

  constructor(
    private http: HttpClient,
    private gameState: GameStateService
  ) {}

  loadDataset(): Observable<NpcTopicsDatabase> {
    if (this.dataset) {
      return of(this.dataset);
    }
    return this.http.get<NpcTopicsDatabase>('scenario/npc-topics.json').pipe(
      tap((data) => {
        this.dataset = data;
      })
    );
  }

  getOpeningMessage(npcId: string, flags: Record<string, any>): string {
    const npc = this.dataset?.[npcId];
    if (!npc) return '何か用かな？';
    if (npcId === 'sa_man' && flags['man_revisit_this_loop'] === true && npc.openings.revisit) {
      return npc.openings.revisit;
    }
    const stage = Number(flags['loop_stage'] || 1);
    if (stage >= 4 && npc.openings.stage4) return npc.openings.stage4;
    if (stage === 3 && npc.openings.stage3) return npc.openings.stage3;
    return npc.openings.default;
  }

  getChips(ctx: ChatContext): ChatTopicChip[] {
    const npc = this.dataset?.[ctx.npcId];
    if (!npc) return [];
    const inBreak = ctx.flags['in_sa_break'] === true;
    const askedSet = new Set(ctx.askedTopicIds);
    return npc.topics
      .filter((t) => t.chipLabel && this.evalCondition(t.chipCondition, ctx.flags))
      .map((t) => ({
        id: t.id,
        label: t.chipLabel!,
        displayWord: t.displayWord,
        isClue: !!t.isClue,
        asked: askedSet.has(t.id),
        costMinutes: inBreak ? t.costMinutes : 0,
      }));
  }

  /** 入力文字列から余計な助詞・記号を取り除いた「単語」を返す */
  cleanWord(rawInput: string): string {
    let s = rawInput.trim();
    s = s.replace(/^[「『"']+|[」』"']+$/g, '').trim();
    s = s.replace(/(について|のこと|とは|って|ですか|かな|は|を)?[？?。!！]*$/g, '').trim();
    return s;
  }

  askByTopicId(ctx: ChatContext, topicId: string): ChatTurnResult {
    const npc = this.dataset?.[ctx.npcId];
    const topic = npc?.topics.find((t) => t.id === topicId);
    if (!npc || !topic) {
      return this.buildFallback(npc, ctx, topicId);
    }
    return this.buildTopicResult(ctx, topic, topic.displayWord);
  }

  askWord(ctx: ChatContext, rawInput: string): ChatTurnResult {
    const npc = this.dataset?.[ctx.npcId];
    const cleaned = this.cleanWord(rawInput);
    if (!npc || !cleaned) {
      return this.buildFallback(npc, ctx, cleaned || rawInput.trim());
    }

    const normInput = this.normalizeForMatch(cleaned);

    // 1. 完全一致を最優先で探索
    for (const topic of npc.topics) {
      const candidates = [topic.displayWord, ...topic.words];
      for (const word of candidates) {
        if (this.normalizeForMatch(word) === normInput) {
          return this.buildTopicResult(ctx, topic, cleaned);
        }
      }
    }

    // 2. 部分一致・キーワード抽出をスコア評価（単語・短いひとこと両方に対応しつつ誤爆を防止）
    let bestTopic: TopicDatasetEntry | null = null;
    let bestScore = 0;

    if (normInput.length >= 2) {
      for (const topic of npc.topics) {
        for (const word of topic.words) {
          const normWord = this.normalizeForMatch(word);
          if (!normWord) continue;

          // 入力されたひとことの中に辞書ワードが含まれる場合（例：「この後暇？」「すごくかわいいね」）
          if (normInput.includes(normWord)) {
            const ratio = normWord.length / normInput.length;
            const ok =
              normWord.length >= 3 ||
              (normWord.length === 2 && ratio >= 0.22) ||
              (normWord === '暇' && normInput.length <= 12);
            if (ok) {
              const score = normWord.length * 12 + ratio * 20;
              if (score > bestScore) {
                bestScore = score;
                bestTopic = topic;
              }
            }
            continue;
          }

          // 短い入力が辞書ワードの一部の場合（誤爆を防ぐため厳しめ）
          if (normWord.length >= 2 && normWord.includes(normInput)) {
            const ratio = normInput.length / normWord.length;
            if (ratio >= 0.5) {
              const score = normInput.length * 10 + ratio * 20;
              if (score > bestScore) {
                bestScore = score;
                bestTopic = topic;
              }
            }
          }
        }
      }
    }

    if (!bestTopic) {
      return this.buildFallback(npc, ctx, cleaned);
    }

    return this.buildTopicResult(ctx, bestTopic, cleaned);
  }

  private buildTopicResult(
    ctx: ChatContext,
    topic: TopicDatasetEntry,
    askedWord: string
  ): ChatTurnResult {
    const inBreak = ctx.flags['in_sa_break'] === true;
    const minutesSpent = inBreak ? (topic.costMinutes >= 0 ? topic.costMinutes : 1) : 0;

    const matchedRule =
      topic.responses.find((r) => !r.condition || this.evalCondition(r.condition, ctx.flags)) ??
      topic.responses[topic.responses.length - 1];

    const systemNotes = this.buildTimerNotes(ctx, minutesSpent);

    return {
      askedWord,
      reply: matchedRule?.reply ?? 'うーん、よく分からないな。',
      topicId: topic.id,
      minutesSpent,
      setFlags: topic.setFlags,
      systemNotes,
    };
  }

  private buildFallback(
    npc: NpcDataset | undefined,
    ctx: ChatContext,
    word: string
  ): ChatTurnResult {
    const stage = Number(ctx.flags['loop_stage'] || 1);
    const template =
      (stage >= 3 ? npc?.fallback.stage3 : undefined) ??
      npc?.fallback.default ??
      '「『{word}』かい？ うーん、それについてはよく知らないなあ」';
    const minutesSpent = ctx.flags['in_sa_break'] === true ? 1 : 0;
    return {
      askedWord: word,
      reply: template.replace(/\{word\}/g, word || 'それ'),
      minutesSpent,
      systemNotes: this.buildTimerNotes(ctx, minutesSpent),
    };
  }

  private buildTimerNotes(ctx: ChatContext, minutesSpent: number): string[] {
    const systemNotes: string[] = [];
    if (ctx.flags['in_sa_break'] !== true || minutesSpent <= 0) {
      return systemNotes;
    }
    const breakDuration = this.gameState.getDepartureInfo(ctx.flags).breakDurationMinutes;
    const currentTimer = Number(ctx.flags['timer'] || 0);
    const prevRem = breakDuration - currentTimer;
    const nextRem = breakDuration - (currentTimer + minutesSpent);
    const warnThreshold = breakDuration <= 15 ? 5 : 10;
    if (prevRem > warnThreshold && nextRem <= warnThreshold) {
      if (ctx.flags['installed_app'] && ctx.flags['seat_registered']) {
        systemNotes.push(
          '📱 男性のスマホと同時に、あなたのスマホからも電子音が鳴った。『出発時間が近づきました。お急ぎください』'
        );
      } else {
        systemNotes.push(
          '📱 ピピピと男性のスマホが鳴り響いた。『出発時間が近づきました。バスの外にいる方はお急ぎください』（あなたのスマホには通知が来ない）'
        );
      }
    }
    return systemNotes;
  }

  private normalizeForMatch(text: string): string {
    // 全角英数を半角へ + 小文字化 + 空白除去 + カタカナをひらがなへ統一
    const halfWidth = text
      .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .replace(/[\s・\-_]+/g, '')
      .toLowerCase();

    return halfWidth.replace(/[\u30a1-\u30f6]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60)
    );
  }

  private evalCondition(cond: TopicCondition | undefined, flags: Record<string, any>): boolean {
    if (!cond) return false;
    if (cond === 'always') return true;
    if (typeof cond === 'string') return flags[cond] === true;
    if (typeof cond === 'object') {
      if ('not' in cond) return !this.evalCondition(cond.not, flags);
      if ('all' in cond) return cond.all.every((c) => this.evalCondition(c, flags));
      if ('any' in cond) return cond.any.some((c) => this.evalCondition(c, flags));
      if ('eq' in cond) return flags[cond.eq[0]] == cond.eq[1];
      if ('gt' in cond) return Number(flags[cond.gt[0]] || 0) > Number(cond.gt[1]);
      if ('gte' in cond) return Number(flags[cond.gte[0]] || 0) >= Number(cond.gte[1]);
      if ('lt' in cond) return Number(flags[cond.lt[0]] || 0) < Number(cond.lt[1]);
      if ('lte' in cond) return Number(flags[cond.lte[0]] || 0) <= Number(cond.lte[1]);
    }
    return false;
  }
}
