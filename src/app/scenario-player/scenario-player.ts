import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MarkdownModule } from 'ngx-markdown';
import { Subscription } from 'rxjs';
import { Homepage } from '../homepage/homepage';
import { BusConsole } from '../busConsole/busConsole';
import { NankiApp } from '../nanki-app/nanki-app';
import { NankiCall } from '../nanki-call/nanki-call';
import { ChatTopicChip, NpcChatService } from '../services/npc-chat.service';
import { AudioService, BgmTrack } from '../services/audio.service';
import {
  CalmStatus,
  CHARACTER_PRESETS,
  CharacterPreset,
  CharacterState,
  DEFAULT_REASON,
  ENDING_BADGE_CATALOG,
  EndingBadgeSpec,
  GameStateService,
  PlayLogEntry,
  RpNoteEntry,
  STAT_LABELS,
  StatKey,
  STORAGE_KEYS,
} from '../services/game-state.service';

type Condition =
  | string
  | { not: Condition }
  | { eq: [string, any] }
  | { neq: [string, any] }
  | { gt: [string, number] }
  | { gte: [string, number] }
  | { lt: [string, number] }
  | { lte: [string, number] }
  | { all: Condition[] }
  | { any: Condition[] };

type PassageEffect = {
  set?: Record<string, any>;
  inc?: Record<string, number>;
  hp?: number;
  calm?: number;
};

type ConditionalText = {
  conditions: Condition;
  text: string;
};

type ConditionalNext = {
  conditions?: Condition;
  next: string;
};

type DiceCheck = {
  label: string;
  stat: StatKey | 'calm';
  modifier?: number;
  scaleByFlag?: { flag: string; multiplier: number };
  successNext: string;
  failNext: string;
  successEffects?: PassageEffect;
  failEffects?: PassageEffect;
};

type ModalKind = 'nanki-home' | 'nanki-call' | 'bus-console';

type Choice = {
  text: string;
  next?: string;
  nextByCondition?: ConditionalNext[];
  modal?: ModalKind;
  url?: string;
  newTab?: boolean;
  conditions?: Condition;
  minEffectiveRem?: number;
  setFlags?: Record<string, any>;
  effects?: PassageEffect;
  transition?: 'sleep';
};

type ChatConfig = {
  npcId: string;
  npcName: string;
  returnNext: string;
  returnLabel?: string;
  maxTurns?: number;
  maxTurnsMessage?: string;
  onFinishFlag?: string;
  flirtEndNext?: string;
  flirtEndLabel?: string;
  flirtEndMessage?: string;
};

type ChatMessage = {
  sender: 'player' | 'npc' | 'system';
  text: string;
  minutesSpent?: number;
};

type ScreenEffect = 'tunnel-warp' | 'loop-glitch' | 'shock' | 'shake';

type Passage = {
  id: string;
  title?: string;
  text: string;
  extraTexts?: ConditionalText[];
  rpPrompt?: string;
  choices: Choice[];
  check?: DiceCheck;
  chat?: ChatConfig;
  background?: string;
  characterImage?: string;
  characterAlt?: string;
  screenEffect?: ScreenEffect;
  endingType?: 'true' | 'normal' | 'another' | 'bitter' | 'bad';
  endingLabel?: string;
  onEnter?: PassageEffect;
};

type Scenario = {
  start: string;
  passages: Record<string, Passage>;
};

type RollResult = {
  roll: number;
  target: number;
  success: boolean;
  label: string;
  nextId: string;
  note?: string;
};

type ItemPopup = {
  icon: string;
  badge: string;
  title: string;
  subtitle: string;
  description: string;
  accent: 'cyan' | 'purple';
};

@Component({
  selector: 'app-scenario-player',
  standalone: true,
  imports: [CommonModule, FormsModule, MarkdownModule, Homepage, BusConsole, NankiApp, NankiCall],
  templateUrl: './scenario-player.html',
  styleUrls: ['./scenario-player.css'],
})
export class ScenarioPlayer implements OnInit, OnDestroy {
  scenario: Scenario | null = null;
  loadError: string | null = null;
  currentId: string | null = null;
  flags: Record<string, any> = {};
  history: string[] = [];

  // 主人公ステータス＆キャラ作成
  presets: CharacterPreset[] = CHARACTER_PRESETS;
  statKeys: StatKey[] = ['observation', 'knowledge', 'willpower', 'athletics'];
  statLabels = STAT_LABELS;
  character: CharacterState;
  showCharacterSetup = false;
  draftCharacter: CharacterState;

  // RPメモ（心の声・旅の記録）・バックログ・ルールモーダル・ライセンス・音量設定
  showRpDrawer = false;
  showLogDrawer = false;
  showRulesModal = false;
  showLicenseModal = false;
  licenseMarkdown = '';
  showAudioPopover = false;
  rpNotes: RpNoteEntry[] = [];
  rpNoteDraft = '';
  playLog: PlayLogEntry[] = [];
  logFilter: 'all' | 'scene' | 'chat' = 'all';
  logSearch = '';

  // ダイス結果・ロール演出・内蔵モーダル・入手ポップアップ
  lastRoll: RollResult | null = null;
  isRollingDice = false;
  rollingDiceDisplay: number | null = null;
  rollingDiceTarget = 0;
  private diceRollTimer: ReturnType<typeof setTimeout> | null = null;
  activeModal: ModalKind | null = null;
  phoneTab: 'home' | 'app' | 'call' = 'home';
  activeItemPopup: ItemPopup | null = null;
  private itemPopupQueue: ItemPopup[] = [];
  private pendingNextAfterItemPopup: { id: string; transition?: 'sleep' } | null = null;

  // TRPG自由会話チャット状態
  chatMessages: ChatMessage[] = [];
  askedTopicIds: string[] = [];
  chatInput = '';
  chatTurnsCount = 0;
  chatFlirtStreak = 0;
  chatForcedEndNext: string | null = null;
  chatForcedEndLabel: string | null = null;

  // 到達エンディング記録（周回を跨いで保持）＆背景プリロードキャッシュ
  achievedEndings: string[] = [];
  private preloadedImages = new Set<string>();

  // ネタバレなし結果シェア状態
  includeCharacterNameInShare = true;
  includeReasonInShare = false;
  shareCopied = false;
  readonly canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  private shareCopyTimer: ReturnType<typeof setTimeout> | null = null;

  // 画面演出（シンプルなグリッチ・トンネル歪み・衝撃・眠り演出・背景クロスフェード）
  activeScreenEffect: ScreenEffect | null = null;
  private effectTimer: ReturnType<typeof setTimeout> | null = null;
  sleepPhase: 'closing' | 'opening' | null = null;
  private sleepTimer: ReturnType<typeof setTimeout> | null = null;
  displayedBackground: string | null = null;
  previousBackground: string | null = null;
  bgFading = false;
  private bgFadeTimer: ReturnType<typeof setTimeout> | null = null;

  private subs: Subscription[] = [];
  private onKeydownHandler = (e: KeyboardEvent) => this.onKeydown(e);
  private onFocusHandler = () => this.refreshExternalFlags();

  constructor(
    private http: HttpClient,
    private gameState: GameStateService,
    private npcChat: NpcChatService,
    public audio: AudioService
  ) {
    this.character = this.gameState.loadCharacter() ?? this.gameState.createCharacterFromPreset('balanced');
    this.draftCharacter = this.cloneCharacter(this.character);
  }

  ngOnInit() {
    this.restoreState();
    this.flags = this.gameState.loadFlags();
    this.rpNotes = this.gameState.loadRpNotes();
    this.playLog = this.gameState.loadPlayLog();
    this.achievedEndings = this.gameState.loadAchievedEndings();
    this.npcChat.loadDataset().subscribe({
      next: () => {
        if (this.current?.chat && this.chatMessages.length === 0) {
          this.initChatForCurrentPassage();
        }
      },
      error: (e) => console.error('npc-topics load failed', e),
    });
    this.loadScenario();

    window.addEventListener('keydown', this.onKeydownHandler);
    window.addEventListener('focus', this.onFocusHandler);

    this.subs.push(
      this.gameState.externalChange$.subscribe((key) => {
        if (!key || key === STORAGE_KEYS.FLAGS || key === STORAGE_KEYS.STOPS || key === STORAGE_KEYS.SEATS) {
          this.refreshExternalFlags();
        }
      }),
      this.gameState.flagsUpdated$.subscribe((latest) => {
        this.applySyncedFlags(latest);
      })
    );
  }

  ngOnDestroy() {
    window.removeEventListener('keydown', this.onKeydownHandler);
    window.removeEventListener('focus', this.onFocusHandler);
    this.subs.forEach((s) => s.unsubscribe());
    this.clearScreenEffect();
    this.clearSleepTransition();
    this.clearDiceRoll();
    if (this.bgFadeTimer) {
      clearTimeout(this.bgFadeTimer);
      this.bgFadeTimer = null;
    }
    if (this.shareCopyTimer) {
      clearTimeout(this.shareCopyTimer);
      this.shareCopyTimer = null;
    }
  }

  loadScenario() {
    this.loadError = null;
    this.http.get<Scenario>('scenario/scenario.json').subscribe({
      next: (data) => {
        this.scenario = data;
        const hasValidSavedState = !!(this.currentId && this.scenario.passages[this.currentId]);
        if (!hasValidSavedState || this.currentId === this.scenario.start) {
          this.start();
        } else {
          if (!this.history.length && this.currentId) {
            this.history = [this.currentId];
          }
          if (this.character.calm <= 0 && !this.isMadnessImmunePassage(this.currentId)) {
            this.navigateTo(
              this.currentId === 'ending_bad_intro' || this.currentId === 'ending_bad_approach'
                ? 'madness_bad_pier'
                : 'madness_collapse'
            );
            return;
          }
          this.syncBackground(false);
          this.initChatForCurrentPassage();
          this.syncBgmForCurrentPassage();
          this.preloadNextBackgrounds();
          if (this.current?.endingType && this.currentId) {
            this.achievedEndings = this.gameState.recordAchievedEnding(this.currentId);
          }
        }
      },
      error: (e) => {
        console.error('scenario load failed', e);
        this.loadError = 'シナリオデータの読み込みに失敗しました。';
      },
    });
  }

  start() {
    if (!this.scenario) return;
    this.gameState.resetAll(true);
    this.flags = {};
    this.rpNotes = [];
    this.playLog = [];
    this.askedTopicIds = [];
    this.chatMessages = [];
    this.currentId = this.scenario.start;
    this.history = [this.currentId];
    this.lastRoll = null;
    this.clearDiceRoll();
    this.activeModal = null;
    this.activeItemPopup = null;
    this.itemPopupQueue = [];
    this.pendingNextAfterItemPopup = null;
    this.showCharacterSetup = false;
    this.showLogDrawer = false;
    this.showRulesModal = false;
    this.clearSleepTransition();
    this.saveState();
    if (this.current) this.applyEffect(this.current.onEnter);
    this.syncBackground(false);
    this.syncBgmForCurrentPassage();
    this.preloadNextBackgrounds();
    this.scrollToTop();
  }

  get current(): Passage | null {
    if (!this.scenario || !this.currentId) return null;
    return this.scenario.passages[this.currentId] || null;
  }

  get isTopScreen(): boolean {
    return !this.currentId || this.currentId === this.scenario?.start;
  }

  get renderedText(): string {
    if (!this.current) return '';
    const parts: string[] = [];
    if (this.current.text) parts.push(this.current.text);
    if (Array.isArray(this.current.extraTexts)) {
      for (const extra of this.current.extraTexts) {
        if (this.evaluateCondition(extra.conditions) && extra.text) {
          parts.push(extra.text);
        }
      }
    }
    const combined = parts.join('\n\n');
    return this.interpolateText(combined);
  }

  get renderedRpPrompt(): string | null {
    if (!this.current?.rpPrompt) return null;
    return this.interpolateText(this.current.rpPrompt);
  }

  formatChoiceText(text: string): string {
    return this.interpolateText(text);
  }

  private interpolateText(text: string): string {
    const name = this.character.name?.trim() || 'あなた';
    const reason = this.character.reason?.trim() || DEFAULT_REASON;
    const arrInfo = this.gameState.getSaArrivalInfo(this.flags);
    const depInfo = this.gameState.getDepartureInfo(this.flags);
    const wakayamaJp = this.gameState.getWakayamaArrivalJpText(this.flags);
    return text
      .replace(/\{\{name\}\}/g, name)
      .replace(/\{\{reason\}\}/g, reason)
      .replace(/\{\{arrival_time\}\}/g, arrInfo.jpText)
      .replace(/\{\{pre_sa_time\}\}/g, arrInfo.preSaJpText)
      .replace(/\{\{departure_time\}\}/g, depInfo.jpText)
      .replace(/\{\{break_minutes\}\}/g, String(depInfo.breakDurationMinutes))
      .replace(/\{\{wakayama_time\}\}/g, wakayamaJp);
  }

  get visibleChoices(): Choice[] {
    if (!this.current) return [];
    return this.current.choices.filter((choice) => this.evaluateCondition(choice.conditions));
  }

  get currentBackground(): string | null {
    const bg = this.current?.background || null;
    return this.resolveUrl(bg);
  }

  get currentCharacterImage(): string | null {
    const ch = this.current?.characterImage || null;
    return this.resolveUrl(ch);
  }

  get remainingBreakMinutes(): number | null {
    return this.gameState.getRemainingBreakMinutes(this.flags);
  }

  get currentSaClockText(): string {
    const clock = this.gameState.getCurrentSaClock(this.flags);
    return `${clock.hour}:${clock.minute}`;
  }

  get departureClockText(): string {
    return this.gameState.getDepartureInfo(this.flags).clockText;
  }

  get breakProgressPercent(): number {
    const rem = this.remainingBreakMinutes;
    if (rem === null) return 0;
    const duration = this.gameState.getDepartureInfo(this.flags).breakDurationMinutes || 30;
    return Math.min(100, Math.max(0, Math.round((rem / duration) * 100)));
  }

  get breakUrgency(): 'normal' | 'warn' | 'critical' {
    const rem = this.remainingBreakMinutes;
    if (rem === null) return 'normal';
    if (rem <= 5) return 'critical';
    if (rem <= 10) return 'warn';
    return 'normal';
  }

  get effectiveLoopNumber(): number {
    const count = Number(this.flags['loop_count'] || 0);
    if (count <= 0) return 0;
    return this.flags['loop_short'] && count >= 2 ? count + 1 : count;
  }

  get maxLoopsDisplay(): number {
    return this.flags['loop_short'] ? 4 : 5;
  }

  get mainEndingBadges(): Array<EndingBadgeSpec & { unlocked: boolean }> {
    return ENDING_BADGE_CATALOG.filter((e) => !e.secret).map((e) => ({
      ...e,
      unlocked: this.achievedEndings.includes(e.id),
    }));
  }

  get unlockedSecretEndingBadges(): EndingBadgeSpec[] {
    return ENDING_BADGE_CATALOG.filter((e) => e.secret && this.achievedEndings.includes(e.id));
  }

  get mainAchievedCount(): number {
    return this.mainEndingBadges.filter((b) => b.unlocked).length;
  }

  get hasAnyAchievedEnding(): boolean {
    return this.achievedEndings.length > 0;
  }

  get endingLabel(): string {
    if (this.current?.endingLabel) return this.current.endingLabel;
    switch (this.current?.endingType) {
      case 'true':
        return 'TRUE END — 夜明けの和歌山へ';
      case 'normal':
        return 'NORMAL END — 途中下車';
      case 'another':
        return 'ANOTHER END — 運行停止・異界の回収';
      case 'bitter':
        return 'BITTER END — 九死に一生';
      case 'bad':
        return 'BAD END — 漆黒の海へ';
      default:
        return '';
    }
  }

  get hasCustomCharacterName(): boolean {
    const name = this.character.name?.trim();
    return !!name && name !== 'あなた';
  }

  get hasCustomReason(): boolean {
    return !!this.character.reason?.trim();
  }

  /** ネタバレ要素（展開・ループ回数・エンド副題・体力／冷静さなど）を含まないシェア用本文 */
  get spoilerFreeShareBody(): string {
    const endTag = this.getSpoilerFreeEndingTag();
    const lines: string[] = ['『高速バス 22:45発 和歌山行き』をプレイしました！'];
    const showName = this.includeCharacterNameInShare && this.hasCustomCharacterName;
    const showReason = this.includeReasonInShare && this.hasCustomReason;
    if (showName && showReason) {
      lines.push(`主人公：${this.character.name.trim()}（${this.character.reason.trim()}）`);
    } else if (showName) {
      lines.push(`主人公：${this.character.name.trim()}`);
    } else if (showReason) {
      lines.push(`向かう理由：${this.character.reason.trim()}`);
    }
    lines.push(`到達エンディング：${endTag}`);
    lines.push('#高速バス2245');
    return lines.join('\n');
  }

  get shareUrl(): string {
    if (typeof document === 'undefined') return '';
    try {
      const url = new URL(document.baseURI);
      url.search = '';
      url.hash = '';
      return url.toString();
    } catch {
      return typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
    }
  }

  get spoilerFreeShareText(): string {
    const url = this.shareUrl;
    return url ? `${this.spoilerFreeShareBody}\n${url}` : this.spoilerFreeShareBody;
  }

  private getSpoilerFreeEndingTag(): string {
    switch (this.current?.endingType) {
      case 'true':
        return '【TRUE END】';
      case 'normal':
        return '【NORMAL END】';
      case 'another':
        return '【ANOTHER END】';
      case 'bitter':
        return '【BITTER END】';
      case 'bad':
        return '【BAD END】';
      default:
        return '【クリア】';
    }
  }

  shareToX() {
    const params = new URLSearchParams({
      text: this.spoilerFreeShareBody,
    });
    if (this.shareUrl) {
      params.set('url', this.shareUrl);
    }
    window.open(`https://x.com/intent/tweet?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

  async copyShareResult() {
    const text = this.spoilerFreeShareText;
    let copied = false;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      this.shareCopied = true;
      if (this.shareCopyTimer) clearTimeout(this.shareCopyTimer);
      this.shareCopyTimer = setTimeout(() => {
        this.shareCopied = false;
        this.shareCopyTimer = null;
      }, 2500);
    }
  }

  async nativeShareResult() {
    if (!this.canNativeShare) return;
    try {
      await navigator.share({
        title: '高速バス 22:45発 和歌山行き',
        text: this.spoilerFreeShareBody,
        url: this.shareUrl || undefined,
      });
    } catch {
      // ユーザーによるキャンセル等は無視
    }
  }

  // ===== 主人公設定 =====
  openCharacterSetup() {
    this.draftCharacter = this.cloneCharacter(this.character);
    this.showCharacterSetup = true;
  }

  selectPreset(presetId: string) {
    this.draftCharacter = this.gameState.createCharacterFromPreset(
      presetId,
      this.draftCharacter.name,
      this.draftCharacter.reason,
      this.draftCharacter.personality
    );
  }

  toggleRpDrawer() {
    this.showRpDrawer = !this.showRpDrawer;
    if (this.showRpDrawer) {
      this.showRulesModal = false;
      this.showLogDrawer = false;
      this.showAudioPopover = false;
    }
  }

  toggleLogDrawer() {
    this.showLogDrawer = !this.showLogDrawer;
    if (this.showLogDrawer) {
      this.showRpDrawer = false;
      this.showRulesModal = false;
      this.showAudioPopover = false;
      this.scrollLogDrawerToBottom();
    }
  }

  toggleRulesModal() {
    this.showRulesModal = !this.showRulesModal;
    if (this.showRulesModal) {
      this.showRpDrawer = false;
      this.showLogDrawer = false;
      this.showAudioPopover = false;
    }
  }

  openRulesModal() {
    this.showRulesModal = true;
    this.showRpDrawer = false;
    this.showLogDrawer = false;
    this.showAudioPopover = false;
  }

  closeRulesModal() {
    this.showRulesModal = false;
  }

  openLicenseModal() {
    this.showLicenseModal = true;
    this.showRpDrawer = false;
    this.showLogDrawer = false;
    this.showRulesModal = false;
    this.showAudioPopover = false;
    if (!this.licenseMarkdown) {
      this.http.get('licenses.md', { responseType: 'text' }).subscribe({
        next: (md) => {
          this.licenseMarkdown = md;
        },
        error: () => {
          this.licenseMarkdown = 'ライセンス情報の読み込みに失敗しました。';
        },
      });
    }
  }

  closeLicenseModal() {
    this.showLicenseModal = false;
  }

  toggleAudioPopover() {
    this.showAudioPopover = !this.showAudioPopover;
    if (this.showAudioPopover) {
      this.showRpDrawer = false;
      this.showLogDrawer = false;
      this.showRulesModal = false;
    }
  }

  toggleMute() {
    this.audio.toggleMute();
  }

  onBgmVolumeChange(event: Event) {
    const val = Number((event.target as HTMLInputElement).value);
    this.audio.setBgmVolume(val / 100);
  }

  onSeVolumeChange(event: Event) {
    const val = Number((event.target as HTMLInputElement).value);
    this.audio.setSeVolume(val / 100);
  }

  testSeSound() {
    this.audio.playSe('chime');
  }

  get filteredPlayLog(): PlayLogEntry[] {
    const q = this.logSearch.trim().toLowerCase();
    return this.playLog.filter((entry) => {
      if (this.logFilter === 'scene') {
        if (entry.kind === 'chat-player' || entry.kind === 'chat-npc' || entry.kind === 'chat-system') {
          return false;
        }
      } else if (this.logFilter === 'chat') {
        if (entry.kind !== 'chat-player' && entry.kind !== 'chat-npc' && entry.kind !== 'chat-system') {
          return false;
        }
      }
      if (!q) return true;
      const hay = `${entry.sceneTitle || ''} ${entry.speaker || ''} ${entry.text || ''} ${entry.meta || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  private appendPlayLog(entry: PlayLogEntry) {
    const text = entry.text?.trim();
    if (!text) return;
    // 直前のシーン記録と完全一致する場合は重複記録を抑止（sa_hub 往復など）
    if (entry.kind === 'scene') {
      const lastScene = [...this.playLog].reverse().find((e) => e.kind === 'scene');
      if (lastScene && lastScene.sceneTitle === entry.sceneTitle && lastScene.text === text) {
        return;
      }
    }
    this.playLog = [...this.playLog, { ...entry, text }];
    if (this.playLog.length > 200) {
      this.playLog = this.playLog.slice(-200);
    }
    this.gameState.savePlayLog(this.playLog);
  }

  private scrollLogDrawerToBottom() {
    setTimeout(() => {
      const el = document.querySelector('.play-log-list');
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }

  addRpNote() {
    const text = this.rpNoteDraft.trim();
    if (!text) return;
    const scene = this.current?.title || '旅の途中';
    this.rpNotes = [...this.rpNotes, { scene, text }];
    this.gameState.saveRpNotes(this.rpNotes);
    this.rpNoteDraft = '';
  }

  adjustDraftStat(stat: StatKey, delta: number) {
    const nextVal = this.draftCharacter.stats[stat] + delta;
    this.draftCharacter.stats[stat] = Math.min(85, Math.max(30, nextVal));
  }

  randomizeDraftStats() {
    const base = 40;
    const pool = 100; // 合計260前後になるよう配分
    const weights = this.statKeys.map(() => Math.random() + 0.35);
    const sum = weights.reduce((a, b) => a + b, 0);
    this.statKeys.forEach((key, idx) => {
      const raw = base + Math.round(((weights[idx] / sum) * pool) / 5) * 5;
      this.draftCharacter.stats[key] = Math.min(85, Math.max(35, raw));
    });
    this.draftCharacter.hp = 10;
    this.draftCharacter.maxHp = 10;
    this.draftCharacter.calm = 10;
    this.draftCharacter.maxCalm = 10;
  }

  confirmCharacterAndStart() {
    this.character = this.cloneCharacter(this.draftCharacter);
    this.character.name = this.character.name?.trim() || 'あなた';
    this.character.reason = this.character.reason?.trim() || '';
    this.character.personality = this.character.personality?.trim() || '';
    this.character.hp = this.character.maxHp;
    this.character.calm = this.character.maxCalm;
    this.showCharacterSetup = false;
    this.showRpDrawer = false;
    this.showLogDrawer = false;
    this.showRulesModal = false;

    // トップから新規開始する際はブラウザの保存キャッシュを完全クリアしてから本編開始
    this.gameState.resetAll(false);
    this.gameState.saveCharacter(this.character);
    this.flags = {};
    this.rpNotes = [];
    this.playLog = [];
    this.logFilter = 'all';
    this.logSearch = '';
    this.askedTopicIds = [];
    this.chatMessages = [];
    this.lastRoll = null;
    this.clearDiceRoll();
    this.activeModal = null;
    this.activeItemPopup = null;
    this.itemPopupQueue = [];
    this.pendingNextAfterItemPopup = null;
    this.history = [this.scenario?.start || 'top'];
    this.gameState.saveFlags(this.flags);
    this.navigateTo('intro0');
  }

  cancelCharacterSetup() {
    this.showCharacterSetup = false;
  }

  // ===== ダイス判定 =====
  get calmStatus(): CalmStatus {
    return this.gameState.getCalmStatus(this.character.calm);
  }

  getCheckTarget(check: DiceCheck): number {
    let base =
      check.stat === 'calm'
        ? Math.min(90, Math.max(20, this.character.calm * 8))
        : this.character.stats[check.stat];

    if (check.modifier) base += check.modifier;
    if (check.scaleByFlag) {
      const flagVal = Number(this.flags[check.scaleByFlag.flag] || 0);
      base += flagVal * check.scaleByFlag.multiplier;
    }
    // 冷静さ低下による段階的ペナルティ（動揺 -10% / 焦燥 -20% / 狂気は即BAD直行）
    if (check.stat !== 'calm') {
      base += this.calmStatus.dicePenalty;
    }
    return Math.min(95, Math.max(10, Math.round(base)));
  }

  getCheckStatName(check: DiceCheck): string {
    return check.stat === 'calm' ? '冷静さ' : this.statLabels[check.stat];
  }

  performCheck(check: DiceCheck) {
    if (this.lastRoll || this.isRollingDice) return;
    const target = this.getCheckTarget(check);
    const roll = Math.floor(Math.random() * 100) + 1;

    this.isRollingDice = true;
    this.rollingDiceTarget = target;
    let prev = Math.floor(Math.random() * 100) + 1;
    this.rollingDiceDisplay = prev;
    this.audio.playSe('dice_tick');

    // 徐々に減速しながら出目が確定する軽量リール演出（合計約0.44秒）
    const frameDelays = [45, 50, 60, 75, 95, 115];
    let step = 0;

    const tick = () => {
      if (step < frameDelays.length) {
        let next = Math.floor(Math.random() * 100) + 1;
        if (next === prev) next = (next % 100) + 1;
        prev = next;
        this.rollingDiceDisplay = next;
        this.audio.playSe('dice_tick');
        this.diceRollTimer = setTimeout(tick, frameDelays[step++]);
        return;
      }
      this.diceRollTimer = null;
      this.isRollingDice = false;
      this.rollingDiceDisplay = null;
      this.finalizeCheck(check, roll, target);
    };

    this.diceRollTimer = setTimeout(tick, 40);
  }

  private finalizeCheck(check: DiceCheck, roll: number, target: number) {
    const success = roll <= target;

    const effects = success ? check.successEffects : check.failEffects;
    const notes: string[] = [];
    if (effects?.hp) {
      notes.push(`体力 ${effects.hp > 0 ? '+' : ''}${effects.hp}`);
    }
    if (effects?.calm) {
      notes.push(`冷静さ ${effects.calm > 0 ? '+' : ''}${effects.calm}`);
    }
    this.applyEffect(effects);

    let nextId = success ? check.successNext : check.failNext;
    if (this.character.calm <= 0 && !this.isMadnessImmunePassage(this.currentId)) {
      nextId =
        this.currentId === 'ending_bad_intro' || this.currentId === 'ending_bad_approach'
          ? 'madness_bad_pier'
          : 'madness_collapse';
      notes.push('冷静さが尽きた……（狂気）');
    }

    this.lastRoll = {
      roll,
      target,
      success,
      label: check.label,
      nextId,
      note: notes.length ? notes.join(' / ') : undefined,
    };
    this.audio.playSe(success ? 'dice_success' : 'dice_fail');

    this.appendPlayLog({
      kind: 'dice',
      sceneTitle: this.current?.title || '',
      text: `${check.label}（${this.getCheckStatName(check)}）`,
      meta: `出目 ${roll} / ${target} → ${success ? '成功' : '失敗'}${notes.length ? '（' + notes.join(' / ') + '）' : ''}`,
    });
  }

  private clearDiceRoll() {
    if (this.diceRollTimer) {
      clearTimeout(this.diceRollTimer);
      this.diceRollTimer = null;
    }
    this.isRollingDice = false;
    this.rollingDiceDisplay = null;
  }

  proceedAfterRoll() {
    if (!this.lastRoll) return;
    const nextId = this.lastRoll.nextId;
    this.lastRoll = null;
    this.navigateTo(nextId);
  }

  // ===== 内蔵モーダル（HP・バスコンソール） =====
  openModal(modal: ModalKind) {
    this.showAudioPopover = false;
    if (modal === 'nanki-home') {
      this.phoneTab = 'home';
      this.activeModal = 'nanki-home';
      this.audio.playSe('phone_notify');
      return;
    }
    if (modal === 'nanki-call') {
      this.phoneTab = 'call';
      this.activeModal = 'nanki-home';
      this.audio.playSe('phone_notify');
      return;
    }
    if (modal === 'bus-console' && !this.flags['opened_bus_console']) {
      this.applyFlags({ opened_bus_console: true });
    }
    this.audio.playSe('click');
    this.activeModal = modal;
  }

  openPhone(tab: 'home' | 'app' | 'call' = 'home') {
    this.showAudioPopover = false;
    if (tab === 'app' && !this.flags['installed_app']) {
      this.phoneTab = 'home';
    } else {
      this.phoneTab = tab;
    }
    this.activeModal = 'nanki-home';
    this.audio.playSe('phone_notify');
  }

  get phoneClockText(): string {
    if (this.flags['in_sa_break']) {
      return this.currentSaClockText;
    }
    if ((this.flags['loop_count'] || 0) >= 1) {
      return this.currentSaClockText;
    }
    if (this.currentId && this.currentId.startsWith('bus_stop')) {
      return this.flags['loop_short'] ? '23:10' : '23:00';
    }
    if (this.currentId && this.currentId.startsWith('bus_center')) {
      return '22:30';
    }
    return '22:15';
  }

  closeModal() {
    this.activeModal = null;
    this.gameState.syncScheduleStatusFromStorage();
    this.refreshExternalFlags();
  }

  get activeModalTitle(): string {
    if (this.activeModal === 'nanki-home') return '南紀交通 ホームページ';
    if (this.activeModal === 'bus-console') return 'バス運行管理システム';
    return '';
  }

  // ===== TRPG自由会話チャット =====
  readonly trackChipById = (_index: number, chip: ChatTopicChip) => chip.id;

  get chatChips(): ChatTopicChip[] {
    const cfg = this.current?.chat;
    if (!cfg) return [];
    return this.npcChat.getChips({
      npcId: cfg.npcId,
      flags: this.flags,
      askedTopicIds: this.askedTopicIds,
    });
  }

  /** アプリ導入かつ車内システムの座席表に登録済みなら発車リマインダーが有効 */
  get hasActiveAppReminder(): boolean {
    return this.flags['installed_app'] === true && this.flags['seat_registered'] === true;
  }

  get isChatTimeUp(): boolean {
    const rem = this.remainingBreakMinutes;
    if (rem === null) return false;
    // アプリ導入＋座席登録時は発車リマインダーによりギリギリ（残り2分）まで会話可能
    return rem <= (this.hasActiveAppReminder ? 2 : 5);
  }

  get isChatTurnLimitReached(): boolean {
    const max = this.current?.chat?.maxTurns;
    return typeof max === 'number' && this.chatTurnsCount >= max;
  }

  get isChatEnded(): boolean {
    return !!this.chatForcedEndNext || this.isChatTurnLimitReached;
  }

  get isChatLocked(): boolean {
    return this.isChatTimeUp || this.isChatEnded;
  }

  private initChatForCurrentPassage() {
    const cfg = this.current?.chat;
    this.chatInput = '';
    this.chatTurnsCount = 0;
    this.chatFlirtStreak = 0;
    this.chatForcedEndNext = null;
    this.chatForcedEndLabel = null;
    if (!cfg) {
      this.chatMessages = [];
      return;
    }
    this.askedTopicIds = [];
    const opening = this.npcChat.getOpeningMessage(cfg.npcId, this.flags);
    this.chatMessages = [
      {
        sender: 'npc',
        text: opening,
      },
    ];
    this.appendPlayLog({
      kind: 'chat-npc',
      sceneTitle: this.current?.title || cfg.npcName,
      speaker: cfg.npcName,
      text: opening,
    });
    this.scrollChatToBottom();
    this.focusChatInput();
  }

  sendChatChip(chip: ChatTopicChip) {
    const cfg = this.current?.chat;
    if (!cfg || this.isChatLocked) return;

    const spoken = `「${chip.displayWord}」について聞く`;
    this.chatMessages.push({ sender: 'player', text: spoken });
    this.appendPlayLog({
      kind: 'chat-player',
      sceneTitle: this.current?.title || cfg.npcName,
      speaker: this.character.name || 'あなた',
      text: spoken,
    });
    const res = this.npcChat.askByTopicId(
      {
        npcId: cfg.npcId,
        flags: { ...this.flags, _flirt_streak: this.chatFlirtStreak },
        askedTopicIds: this.askedTopicIds,
      },
      chip.id
    );
    this.applyChatResponse(res);
  }

  sendChatWord() {
    const cfg = this.current?.chat;
    const raw = this.chatInput.trim().replace(/^[「『"']+|[」』"']+$/g, '').trim();
    const cleaned = this.npcChat.cleanWord(raw);
    if (!cfg || !raw) return;
    if (this.isChatLocked) return;

    this.chatInput = '';
    const spoken = `「${raw}」`;
    this.chatMessages.push({ sender: 'player', text: spoken });
    this.appendPlayLog({
      kind: 'chat-player',
      sceneTitle: this.current?.title || cfg.npcName,
      speaker: this.character.name || 'あなた',
      text: spoken,
    });
    const res = this.npcChat.askWord(
      {
        npcId: cfg.npcId,
        flags: { ...this.flags, _flirt_streak: this.chatFlirtStreak },
        askedTopicIds: this.askedTopicIds,
      },
      cleaned || raw
    );
    this.applyChatResponse(res);
    this.focusChatInput();
  }

  exitChat() {
    if (this.chatForcedEndNext) {
      const target = this.chatForcedEndNext;
      this.chatForcedEndNext = null;
      this.chatForcedEndLabel = null;
      this.navigateTo(target);
      return;
    }
    const cfg = this.current?.chat;
    if (!cfg) return;
    this.navigateTo(cfg.returnNext);
  }

  private applyChatResponse(res: {
    reply: string;
    topicId?: string;
    minutesSpent: number;
    setFlags?: Record<string, any>;
    systemNotes?: string[];
  }) {
    if (res.topicId && !this.askedTopicIds.includes(res.topicId)) {
      this.askedTopicIds.push(res.topicId);
    }
    if (res.minutesSpent > 0) {
      this.applyEffect({ inc: { timer: res.minutesSpent } });
    }
    if (res.setFlags) {
      this.applyFlags(res.setFlags);
    }
    this.chatMessages.push({
      sender: 'npc',
      text: res.reply,
      minutesSpent: res.minutesSpent,
    });
    const chatCfg = this.current?.chat;
    if (chatCfg) {
      this.appendPlayLog({
        kind: 'chat-npc',
        sceneTitle: this.current?.title || chatCfg.npcName,
        speaker: chatCfg.npcName,
        text: res.reply,
        meta: res.minutesSpent > 0 ? `-${res.minutesSpent}分` : undefined,
      });
    }
    if (res.systemNotes?.length) {
      for (const note of res.systemNotes) {
        this.chatMessages.push({ sender: 'system', text: note });
        this.appendPlayLog({
          kind: 'chat-system',
          sceneTitle: this.current?.title || '',
          text: note,
        });
      }
    }
    if (res.topicId === 'flirt') {
      this.chatFlirtStreak++;
    }

    const cfg = this.current?.chat;
    if (cfg?.flirtEndNext && this.chatFlirtStreak >= 3) {
      this.chatForcedEndNext = cfg.flirtEndNext;
      this.chatForcedEndLabel = cfg.flirtEndLabel || '次へ進む';
      if (cfg.flirtEndMessage) {
        this.chatMessages.push({ sender: 'system', text: cfg.flirtEndMessage });
      }
      this.scrollChatToBottom();
      return;
    }

    if (this.isChatTimeUp) {
      this.chatMessages.push({
        sender: 'system',
        text: `⏱️ まもなく発車時刻（${this.departureClockText}）です。そろそろバスへ戻らなければ！`,
      });
    }
    if (res.topicId !== 'flirt') {
      this.chatTurnsCount++;
    }
    if (cfg && this.isChatTurnLimitReached) {
      if (cfg.onFinishFlag) {
        this.applyFlags({ [cfg.onFinishFlag]: true });
      }
      if (cfg.maxTurnsMessage) {
        this.chatMessages.push({ sender: 'system', text: cfg.maxTurnsMessage });
      }
    }
    this.scrollChatToBottom();
  }

  private scrollChatToBottom() {
    setTimeout(() => {
      const el = document.querySelector('.chat-log');
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }

  private focusChatInput() {
    if (this.isChatLocked) return;
    setTimeout(() => {
      if (this.isChatLocked) return;
      const input = document.querySelector('.chat-input-form input') as HTMLInputElement | null;
      if (input && !input.disabled) {
        input.focus();
      }
    }, 45);
  }

  // ===== 選択肢・遷移 =====
  isChoiceTimeShort(choice: Choice): boolean {
    if (typeof choice.minEffectiveRem !== 'number') return false;
    return this.getNumericFlag('effective_rem') < choice.minEffectiveRem;
  }

  getChoiceShortcutNumber(choice: Choice): number | null {
    if (this.isChoiceTimeShort(choice)) return null;
    let num = 0;
    for (const c of this.visibleChoices) {
      if (!this.isChoiceTimeShort(c)) {
        num++;
        if (c === choice) return num;
      }
    }
    return null;
  }

  getChoiceDisabledReason(choice: Choice): string | null {
    if (!this.isChoiceTimeShort(choice)) return null;
    return '発車前に席へ戻る余裕が足りないため選択できません';
  }

  chooseChoice(choice: Choice) {
    if (!this.scenario || this.sleepPhase === 'closing') return;
    if (!this.evaluateCondition(choice.conditions)) return;
    if (this.isChoiceTimeShort(choice)) return;
    this.showAudioPopover = false;
    if (!choice.modal) {
      this.audio.playSe('click');
    }

    // タイトル画面の「はじめる」は主人公設定画面を挟む
    if (this.isTopScreen && choice.next === 'intro0') {
      this.openCharacterSetup();
      return;
    }

    if (choice.setFlags) this.applyFlags(choice.setFlags);
    if (choice.effects) this.applyEffect(choice.effects);

    if (choice.modal) {
      this.openModal(choice.modal);
      return;
    }

    if (choice.url) {
      const normalized = choice.url.replace(/^\/+/, '').replace(/\.html$/i, '');
      if (normalized === 'nanki-home' || normalized === 'bus-console') {
        this.openModal(normalized);
        return;
      }
      try {
        const resolved = this.resolveUrl(choice.url) || choice.url;
        if (choice.newTab) {
          const w = window.open(resolved, '_blank');
          if (w) {
            try {
              (w as any).opener = null;
            } catch {
              // ignore
            }
          }
        } else {
          window.location.href = resolved;
        }
      } catch (e) {
        console.error('failed to open url', e);
      }
      return;
    }

    const nextId = this.resolveNextId(choice);
    if (!nextId) return;
    if (this.currentId && this.currentId !== 'top' && this.currentId !== 'how_to_play') {
      this.appendPlayLog({
        kind: 'choice',
        sceneTitle: this.current?.title || '',
        text: this.formatChoiceText(choice.text),
      });
    }
    if (this.activeItemPopup) {
      this.pendingNextAfterItemPopup = { id: nextId, transition: choice.transition };
      return;
    }
    if (choice.transition === 'sleep') {
      this.startSleepTransition(nextId);
      return;
    }
    this.navigateTo(nextId);
  }

  private startSleepTransition(nextId: string) {
    this.clearSleepTransition();
    this.sleepPhase = 'closing';
    this.sleepTimer = setTimeout(() => {
      this.navigateTo(nextId, false);
      this.sleepPhase = 'opening';
      this.sleepTimer = setTimeout(() => {
        this.sleepPhase = null;
        this.sleepTimer = null;
      }, 850);
    }, 1150);
  }

  private clearSleepTransition() {
    if (this.sleepTimer) {
      clearTimeout(this.sleepTimer);
      this.sleepTimer = null;
    }
    this.sleepPhase = null;
  }

  private syncBackground(animate = true) {
    const nextBg = this.currentBackground;
    if (nextBg === this.displayedBackground) return;
    if (this.bgFadeTimer) {
      clearTimeout(this.bgFadeTimer);
      this.bgFadeTimer = null;
    }
    if (!animate || !this.displayedBackground) {
      this.previousBackground = null;
      this.displayedBackground = nextBg;
      this.bgFading = false;
      return;
    }
    this.previousBackground = this.displayedBackground;
    this.displayedBackground = nextBg;
    this.bgFading = true;
    this.bgFadeTimer = setTimeout(() => {
      this.bgFading = false;
      this.previousBackground = null;
      this.bgFadeTimer = null;
    }, 460);
  }

  private resolveNextId(choice: Choice): string | null {
    if (Array.isArray(choice.nextByCondition)) {
      this.gameState.syncScheduleStatusFromStorage();
      this.refreshExternalFlags();
      for (const branch of choice.nextByCondition) {
        if (!branch.conditions || this.evaluateCondition(branch.conditions)) {
          return branch.next;
        }
      }
    }
    return choice.next || null;
  }

  private isMadnessImmunePassage(id: string | null): boolean {
    if (!id) return true;
    return (
      id === 'top' ||
      id === 'how_to_play' ||
      id.startsWith('madness_') ||
      id.startsWith('ending_true') ||
      id.startsWith('ending_normal') ||
      id.startsWith('ending_destroy') ||
      id.startsWith('ending_flirt') ||
      id.startsWith('ending_bad_sink') ||
      id.startsWith('ending_bad_jump_survive') ||
      id.startsWith('ending_bad_early_survive')
    );
  }

  private navigateTo(nextId: string, animateBg = true) {
    if (!this.scenario || !this.scenario.passages[nextId]) {
      console.error('invalid next id', nextId);
      return;
    }
    this.currentId = nextId;
    this.history.push(nextId);
    this.lastRoll = null;
    this.clearDiceRoll();
    this.activeModal = null;
    this.showLogDrawer = false;
    this.showRulesModal = false;
    this.saveState();
    const np = this.scenario.passages[nextId];
    if (np) this.applyEffect(np.onEnter);
    if (this.character.calm <= 0 && !this.isMadnessImmunePassage(nextId)) {
      this.navigateTo('madness_collapse', animateBg);
      return;
    }
    this.syncBackground(animateBg);
    this.triggerScreenEffect(np?.screenEffect);
    this.initChatForCurrentPassage();
    this.syncBgmForCurrentPassage();
    this.preloadNextBackgrounds();
    if (np?.endingType) {
      this.achievedEndings = this.gameState.recordAchievedEnding(nextId);
    }
    if (nextId === 'sa_arrive_1' || nextId === 'bus_stop4' || nextId === 'ending_true_2') {
      this.audio.playSe('chime');
    }
    if (np && nextId !== 'top' && nextId !== 'how_to_play' && !np.chat) {
      this.appendPlayLog({
        kind: 'scene',
        sceneTitle: np.title || '',
        text: this.renderedText,
        meta: this.flags['in_sa_break'] ? `現在 ${this.currentSaClockText}` : undefined,
      });
    }
    this.scrollToTop();
  }

  clearScreenEffect() {
    if (this.effectTimer) {
      clearTimeout(this.effectTimer);
      this.effectTimer = null;
    }
    this.activeScreenEffect = null;
  }

  private triggerScreenEffect(effect: ScreenEffect | undefined) {
    this.clearScreenEffect();
    if (!effect) return;
    this.activeScreenEffect = effect;

    if (effect === 'loop-glitch' || effect === 'tunnel-warp') {
      this.audio.playSe('glitch');
    } else if (effect === 'shock' || effect === 'shake') {
      this.audio.playSe('shock');
    }

    const durationMap: Record<ScreenEffect, number> = {
      'loop-glitch': 680,
      'tunnel-warp': 950,
      shock: 650,
      shake: 520,
    };
    this.effectTimer = setTimeout(() => this.clearScreenEffect(), durationMap[effect]);
  }

  private syncBgmForCurrentPassage() {
    this.audio.playBgm(this.resolveBgmForPassage(this.currentId));
  }

  private resolveBgmForPassage(id: string | null): BgmTrack {
    if (!id) return 'night_city';
    if (id.startsWith('ending_true')) return 'dawn_true';
    if (
      id.startsWith('ending_normal') ||
      id.startsWith('ending_flirt') ||
      id.startsWith('ending_bad_jump_survive') ||
      id === 'ending_bad_early_survive' ||
      id === 'ending_destroy_3' ||
      id === 'ending_destroy_final'
    ) {
      return 'epilogue_melancholy';
    }
    if (
      id.startsWith('madness_') ||
      id.startsWith('ending_bad') ||
      id.startsWith('ending_destroy') ||
      id === 'cargo_destroy_confirm' ||
      id.startsWith('depart_4') ||
      id === 'sa_arrive_5' ||
      id === 'sa_outside_empty'
    ) {
      return 'crisis_horror';
    }
    if (
      id === 'top' ||
      id === 'how_to_play' ||
      id.startsWith('intro') ||
      id.startsWith('bus_center') ||
      id === 'bus_stop0' ||
      id === 'bus_stop1' ||
      id === 'bus_stop2' ||
      id === 'bus_stop3' ||
      id === 'bus_stop_staff_chat'
    ) {
      return 'night_city';
    }
    const stage = Number(this.flags['loop_stage'] || 1);
    if (stage >= 5) return 'crisis_horror';
    if (
      stage >= 3 ||
      id.startsWith('sa_arrive_3') ||
      id === 'sa_arrive_4' ||
      id === 'depart_2' ||
      id.startsWith('depart_3') ||
      id.startsWith('cargo_') ||
      id.startsWith('driver_seat') ||
      id.startsWith('memory_fog')
    ) {
      return 'loop_tension';
    }
    return 'night_bus';
  }

  goBack() {
    if (this.history.length <= 1) return;
    this.history.pop();
    const prev = this.history[this.history.length - 1] || this.scenario?.start || null;
    this.currentId = prev;
    this.lastRoll = null;
    this.clearDiceRoll();
    this.activeModal = null;
    this.showRulesModal = false;
    this.saveState();
    this.scrollToTop();
  }

  /** 同じ主人公のまま最初から即座に2周目を開始（キャラ作成画面をスキップ） */
  replayWithSameCharacter() {
    this.audio.playSe('click');
    this.beginFreshRunWithCurrentCharacter('intro0', {});
  }

  /** 同じ主人公のまま1回目の浜松SA到着（通常・残り30分）から再挑戦 */
  replayFromHamamatsuSa() {
    this.audio.playSe('click');
    this.beginFreshRunWithCurrentCharacter('sa_arrive_1', {
      tried_home: true,
      booked_ticket: true,
      heard_delay: true,
      helped_tourists: true,
      loop_short: false,
      loop_count: 1,
      loop_stage: 1,
      timer: 0,
      in_sa_break: true,
    });
  }

  private beginFreshRunWithCurrentCharacter(startPassageId: string, initialFlags: Record<string, any>) {
    this.character.hp = this.character.maxHp;
    this.character.calm = this.character.maxCalm;
    this.gameState.resetAll(true);
    this.gameState.saveCharacter(this.character);
    this.flags = { ...initialFlags };
    this.rpNotes = [];
    this.playLog = [];
    this.logFilter = 'all';
    this.logSearch = '';
    this.askedTopicIds = [];
    this.chatMessages = [];
    this.lastRoll = null;
    this.clearDiceRoll();
    this.activeModal = null;
    this.activeItemPopup = null;
    this.itemPopupQueue = [];
    this.pendingNextAfterItemPopup = null;
    this.showRpDrawer = false;
    this.showLogDrawer = false;
    this.showRulesModal = false;
    this.showAudioPopover = false;
    this.shareCopied = false;
    this.history = [this.scenario?.start || 'top'];
    this.gameState.saveFlags(this.flags);
    this.navigateTo(startPassageId);
  }

  /** 現在のシーンから遷移し得る次シーンの背景画像・立ち絵をバックグラウンドで先読み */
  private preloadNextBackgrounds() {
    if (typeof Image === 'undefined' || !this.scenario || !this.current) return;
    const nextIds = new Set<string>();
    const p = this.current;
    for (const c of p.choices || []) {
      if (c.next) nextIds.add(c.next);
      for (const b of c.nextByCondition || []) {
        if (b.next) nextIds.add(b.next);
      }
    }
    if (p.check) {
      if (p.check.successNext) nextIds.add(p.check.successNext);
      if (p.check.failNext) nextIds.add(p.check.failNext);
    }
    if (p.chat) {
      if (p.chat.returnNext) nextIds.add(p.chat.returnNext);
      if (p.chat.flirtEndNext) nextIds.add(p.chat.flirtEndNext);
    }

    const urls = new Set<string>();
    if (p.background) urls.add(p.background);
    if (p.characterImage) urls.add(p.characterImage);
    for (const id of nextIds) {
      const target = this.scenario.passages[id];
      if (!target) continue;
      if (target.background) urls.add(target.background);
      if (target.characterImage) urls.add(target.characterImage);
    }

    for (const raw of urls) {
      const resolved = this.resolveUrl(raw) || raw;
      if (this.preloadedImages.has(resolved)) continue;
      this.preloadedImages.add(resolved);
      const img = new Image();
      img.decoding = 'async';
      img.src = resolved;
    }
  }

  reset() {
    this.gameState.resetAll(true);
    this.flags = {};
    this.rpNotes = [];
    this.playLog = [];
    this.showRpDrawer = false;
    this.showLogDrawer = false;
    this.showRulesModal = false;
    this.shareCopied = false;
    if (this.shareCopyTimer) {
      clearTimeout(this.shareCopyTimer);
      this.shareCopyTimer = null;
    }
    this.character.hp = this.character.maxHp;
    this.character.calm = this.character.maxCalm;
    this.gameState.saveCharacter(this.character);
    this.start();
  }

  // ===== フラグ・効果・条件評価 =====
  private applyEffect(effect?: PassageEffect) {
    if (!effect) return;
    if (effect.set) this.applyFlags(effect.set);
    if (effect.inc) {
      for (const k of Object.keys(effect.inc)) {
        const v = Number(effect.inc[k]) || 0;
        this.flags[k] = (Number(this.flags[k]) || 0) + v;
      }
      this.gameState.saveFlags(this.flags);
    }
    if (typeof effect.hp === 'number') {
      this.character.hp = Math.max(0, Math.min(this.character.maxHp, this.character.hp + effect.hp));
      this.gameState.saveCharacter(this.character);
    }
    if (typeof effect.calm === 'number') {
      this.character.calm = Math.max(0, Math.min(this.character.maxCalm, this.character.calm + effect.calm));
      this.gameState.saveCharacter(this.character);
    }
  }

  private applyFlags(obj: Record<string, any>) {
    const newlyGotIdCard = obj['has_id_card'] === true && this.flags['has_id_card'] !== true;
    const newlyInstalledApp = obj['installed_app'] === true && this.flags['installed_app'] !== true;

    for (const k of Object.keys(obj)) {
      this.flags[k] = obj[k];
    }
    this.gameState.saveFlags(this.flags);

    if (newlyGotIdCard) {
      this.enqueueItemPopup({
        icon: '🪪',
        badge: 'ITEM ACQUIRED',
        title: '社員証を手に入れた',
        subtitle: '乗務員・山田太郎のIC社員証',
        description: '所持品に追加されました（画面上部のバーに表示されます）。',
        accent: 'cyan',
      });
      this.appendPlayLog({
        kind: 'item',
        sceneTitle: this.current?.title || '',
        text: '🪪 社員証（乗務員・山田太郎のIC社員証）を手に入れた',
      });
    }
    if (newlyInstalledApp) {
      this.enqueueItemPopup({
        icon: '📱',
        badge: 'APP INSTALLED',
        title: '南紀交通アプリをインストールした',
        subtitle: '南紀交通 公式アプリ',
        description: '画面上部の「📱 スマホ」または「📱 南紀交通アプリ」からいつでも開けます。',
        accent: 'purple',
      });
      this.appendPlayLog({
        kind: 'item',
        sceneTitle: this.current?.title || '',
        text: '📱 南紀交通アプリをインストールした',
      });
    }
  }

  private enqueueItemPopup(popup: ItemPopup) {
    this.audio.playSe('item_get');
    if (!this.activeItemPopup) {
      this.activeItemPopup = popup;
    } else {
      this.itemPopupQueue.push(popup);
    }
  }

  closeItemPopup() {
    this.activeItemPopup = this.itemPopupQueue.shift() || null;
    if (!this.activeItemPopup && this.pendingNextAfterItemPopup) {
      const pending = this.pendingNextAfterItemPopup;
      this.pendingNextAfterItemPopup = null;
      if (pending.transition === 'sleep') {
        this.startSleepTransition(pending.id);
      } else {
        this.navigateTo(pending.id);
      }
    }
  }

  private refreshExternalFlags() {
    this.applySyncedFlags(this.gameState.loadFlags());
  }

  private applySyncedFlags(latest: Record<string, any>) {
    this.flags = { ...latest };
  }

  private getNumericFlag(key: string): number {
    if (key === 'remaining_min') {
      return this.remainingBreakMinutes ?? 0;
    }
    if (key === 'effective_rem') {
      const rem = this.remainingBreakMinutes ?? 0;
      return rem + (this.hasActiveAppReminder ? 5 : 0);
    }
    if (key === 'calm_val') {
      return this.character.calm;
    }
    return Number(this.flags[key] || 0);
  }

  evaluateCondition(cond?: Condition): boolean {
    if (!cond) return true;
    if (typeof cond === 'string') return this.flags[cond] === true;
    if (typeof cond === 'object') {
      if ('not' in cond) return !this.evaluateCondition(cond.not);
      if ('all' in cond) return cond.all.every((c) => this.evaluateCondition(c));
      if ('any' in cond) return cond.any.some((c) => this.evaluateCondition(c));
      if ('eq' in cond) return this.flags[cond.eq[0]] == cond.eq[1];
      if ('neq' in cond) return this.flags[cond.neq[0]] != cond.neq[1];
      if ('gt' in cond) return this.getNumericFlag(cond.gt[0]) > Number(cond.gt[1]);
      if ('gte' in cond) return this.getNumericFlag(cond.gte[0]) >= Number(cond.gte[1]);
      if ('lt' in cond) return this.getNumericFlag(cond.lt[0]) < Number(cond.lt[1]);
      if ('lte' in cond) return this.getNumericFlag(cond.lte[0]) <= Number(cond.lte[1]);
    }
    return false;
  }

  private onKeydown(e: KeyboardEvent) {
    if (this.sleepPhase === 'closing') {
      e.preventDefault();
      return;
    }
    if (this.activeItemPopup) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.closeItemPopup();
      }
      return;
    }
    if (this.activeModal) {
      if (e.key === 'Escape') {
        this.closeModal();
      }
      return;
    }
    if (this.showRulesModal) {
      if (e.key === 'Escape') {
        this.showRulesModal = false;
      }
      return;
    }
    if (this.showLicenseModal) {
      if (e.key === 'Escape') {
        this.showLicenseModal = false;
      }
      return;
    }
    if (this.showLogDrawer) {
      if (e.key === 'Escape') {
        this.showLogDrawer = false;
      }
      return;
    }
    if (this.showAudioPopover) {
      if (e.key === 'Escape') {
        this.showAudioPopover = false;
      }
      return;
    }
    if (this.showRpDrawer) {
      if (e.key === 'Escape') {
        this.showRpDrawer = false;
      }
      return;
    }
    if (!this.current || this.showCharacterSetup || this.current.chat) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;

    const target = e.target as HTMLElement | null;
    const isInteractiveTarget = !!(
      target && ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    );

    if (e.key === 'Enter' && !isInteractiveTarget) {
      if (this.isRollingDice) return;
      if (this.lastRoll) {
        this.proceedAfterRoll();
        return;
      }
      if (this.current.check) {
        this.performCheck(this.current.check);
        return;
      }
      const first = this.visibleChoices.find((c) => !this.isChoiceTimeShort(c));
      if (first) this.chooseChoice(first);
    }

    if (
      /^[1-9]$/.test(e.key) &&
      !this.current.check &&
      !(target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    ) {
      const idx = Number(e.key) - 1;
      const enabledChoices = this.visibleChoices.filter((c) => !this.isChoiceTimeShort(c));
      const choice = enabledChoices[idx];
      if (choice) this.chooseChoice(choice);
    }
  }

  private saveState() {
    this.gameState.saveState({ currentId: this.currentId, history: this.history });
  }

  private restoreState() {
    const st = this.gameState.loadState();
    this.currentId = st.currentId;
    this.history = st.history;
  }

  private cloneCharacter(c: CharacterState): CharacterState {
    return {
      ...c,
      stats: { ...c.stats },
    };
  }

  private scrollToTop() {
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore
    }
  }

  private resolveUrl(path?: string | null): string | null {
    if (!path) return null;
    const trimmed = path.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed) || /^\/\//.test(trimmed)) return trimmed;

    let candidate = trimmed.replace(/^\/+/, '');
    if (/\.html$/i.test(candidate)) {
      candidate = candidate.replace(/\.html$/i, '');
    }

    try {
      return new URL(candidate, document.baseURI).toString();
    } catch {
      return candidate;
    }
  }
}
