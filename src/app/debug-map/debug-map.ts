import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import {
  CharacterState,
  GameStateService,
  STAT_LABELS,
  StatKey,
  STORAGE_KEYS,
} from '../services/game-state.service';
import { Stop } from '../models/stop.model';

interface DebugChoice {
  text: string;
  next?: string;
  nextByCondition?: Array<{ conditions?: any; next: string }>;
  conditions?: any;
  effects?: any;
  setFlags?: Record<string, any>;
  modal?: string;
}

interface DebugPassage {
  id: string;
  title?: string;
  text: string;
  extraTexts?: Array<{ conditions?: any; text: string }>;
  rpPrompt?: string;
  endingType?: 'true' | 'normal' | 'another' | 'bitter' | 'bad';
  endingLabel?: string;
  background?: string;
  characterImage?: string;
  screenEffect?: string;
  onEnter?: any;
  check?: {
    label: string;
    stat: string;
    modifier?: number;
    scaleByFlag?: { flag: string; multiplier: number };
    successNext: string;
    failNext: string;
    successEffects?: any;
    failEffects?: any;
  };
  chat?: {
    npcId: string;
    npcName: string;
    returnNext: string;
    returnLabel?: string;
  };
  choices: DebugChoice[];
}

interface ScenarioData {
  start: string;
  passages: Record<string, DebugPassage>;
}

interface TransitionEdge {
  to: string;
  kind: 'choice' | 'check-ok' | 'check-fail' | 'cond' | 'chat' | 'modal';
  label: string;
  conditionText?: string;
  timeCost?: number;
}

interface PhaseGroup {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  passages: DebugPassage[];
}

interface DebugPreset {
  id: string;
  icon: string;
  label: string;
  description: string;
  targetId: string;
  flags: Record<string, any>;
  calm?: number;
  hp?: number;
  stopsOverride?: 'default' | 'true_fixed';
}

@Component({
  selector: 'app-debug-map',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './debug-map.html',
  styleUrls: ['./debug-map.css'],
})
export class DebugMap implements OnInit {
  scenario: ScenarioData | null = null;
  loadError: string | null = null;

  searchQuery = '';
  activeFilter: 'all' | 'check' | 'ending' | 'chat' | 'modal' | 'effect' = 'all';
  selectedId: string | null = null;
  highlightedId: string | null = null;
  statusMessage: string | null = null;

  // 編集中の状態
  currentSavedId: string | null = null;
  character: CharacterState;
  flags: Record<string, any> = {};

  readonly statKeys: StatKey[] = ['observation', 'knowledge', 'willpower', 'athletics'];
  readonly statLabels = STAT_LABELS;

  readonly boolFlagDefs: Array<{ key: string; label: string; group: string }> = [
    { key: 'in_sa_break', label: '浜松SA休憩中 (in_sa_break)', group: '進行' },
    { key: 'loop_short', label: '10分遅延・休憩20分 (loop_short)', group: '進行' },
    { key: 'loop_realized', label: 'ループ認識済み (loop_realized)', group: '進行' },
    { key: 'memory_recovered', label: '記憶回復済み (memory_recovered)', group: '進行' },
    { key: 'has_id_card', label: '社員証所持 (has_id_card)', group: 'アイテム' },
    { key: 'installed_app', label: '南紀交通アプリ導入 (installed_app)', group: 'アイテム' },
    { key: 'seat_registered', label: '座席1-C登録済 (seat_registered)', group: 'コンソール' },
    { key: 'checked_console', label: 'ディスプレイ確認済 (checked_console)', group: '探索' },
    { key: 'checked_cargo', label: '貨物室確認済 (checked_cargo)', group: '探索' },
    { key: 'route_updated', label: '最適ルート変更済 (route_updated)', group: 'コンソール' },
    { key: 'schedule_fixed', label: 'TRUE条件達成 (schedule_fixed)', group: 'コンソール' },
    { key: 'talked_man_this_loop', label: '今周回・常連客会話済', group: '探索' },
  ];

  readonly presets: DebugPreset[] = [
    {
      id: 'sa1_normal',
      icon: '🚌',
      label: '浜松SA 1周目（通常30分）',
      description: '02:45着 / 03:15発 / 残り30分',
      targetId: 'sa_hub',
      flags: { loop_count: 1, loop_stage: 1, timer: 0, in_sa_break: true, loop_short: false },
      calm: 10,
      hp: 10,
      stopsOverride: 'default',
    },
    {
      id: 'sa1_short',
      icon: '⏱️',
      label: '浜松SA 1周目（遅延20分）',
      description: '02:55着 / 03:15発 / 残り20分',
      targetId: 'sa_arrive_1',
      flags: { loop_count: 1, loop_stage: 1, timer: 0, in_sa_break: true, loop_short: true },
      calm: 10,
      hp: 10,
      stopsOverride: 'default',
    },
    {
      id: 'loop1_reveal',
      icon: '🔁',
      label: '初回ループ体験（眠る直前）',
      description: 'depart_1_sleep → 減速の気配 → あり得ない時刻',
      targetId: 'depart_1_sleep',
      flags: { loop_count: 1, loop_stage: 1, timer: 0, in_sa_break: false, loop_short: false },
      calm: 10,
      hp: 10,
      stopsOverride: 'default',
    },
    {
      id: 'console_ready',
      icon: '🪪',
      label: 'コンソール検証（社員証あり）',
      description: 'bus_console_scene / 残り25分 / アプリ導入済',
      targetId: 'bus_console_scene',
      flags: {
        loop_count: 2,
        loop_stage: 2,
        loop_realized: true,
        timer: 5,
        in_sa_break: true,
        has_id_card: true,
        installed_app: true,
        checked_console: true,
      },
      calm: 8,
      hp: 10,
      stopsOverride: 'default',
    },
    {
      id: 'cargo_destroy',
      icon: '💣',
      label: '貨物室・装置破壊ルート',
      description: 'cargo_destroy_confirm / 残り15分',
      targetId: 'cargo_destroy_confirm',
      flags: {
        loop_count: 2,
        loop_stage: 2,
        loop_realized: true,
        timer: 15,
        in_sa_break: true,
        checked_cargo: true,
      },
      calm: 8,
      hp: 10,
      stopsOverride: 'default',
    },
    {
      id: 'true_ready',
      icon: '🌅',
      label: 'TRUE END直前（修正済）',
      description: 'sa_hub → 出発を待つ → ending_true へ直行',
      targetId: 'sa_hub',
      flags: {
        loop_count: 2,
        loop_stage: 2,
        loop_realized: true,
        timer: 10,
        in_sa_break: true,
        has_id_card: true,
        checked_console: true,
        schedule_fixed: true,
      },
      calm: 8,
      hp: 10,
      stopsOverride: 'true_fixed',
    },
    {
      id: 'bad_loop5',
      icon: '🌊',
      label: '5周目（BADルート直前）',
      description: 'sa_arrive_5 → 最適ルート変更済',
      targetId: 'sa_arrive_5',
      flags: {
        loop_count: 5,
        loop_stage: 5,
        loop_realized: true,
        timer: 0,
        in_sa_break: true,
        route_updated: true,
      },
      calm: 4,
      hp: 8,
      stopsOverride: 'default',
    },
    {
      id: 'calm_panic',
      icon: '🧠',
      label: '冷静さ低下テスト（焦燥）',
      description: 'calm=2 / 休憩ハブ（赤ビネット・深呼吸回復確認）',
      targetId: 'sa_hub',
      flags: {
        loop_count: 3,
        loop_stage: 3,
        loop_realized: true,
        timer: 5,
        in_sa_break: true,
        checked_console: true,
      },
      calm: 2,
      hp: 7,
      stopsOverride: 'default',
    },
    {
      id: 'calm_madness',
      icon: '🌀',
      label: '狂気BAD直行テスト（calm=1→0）',
      description: 'depart_4_end → 浜松SA到着でcalm=0になり狂気BADへ',
      targetId: 'depart_4_end',
      flags: {
        loop_count: 5,
        loop_stage: 5,
        loop_realized: true,
        timer: 0,
        in_sa_break: false,
        route_updated: true,
      },
      calm: 1,
      hp: 8,
      stopsOverride: 'default',
    },
  ];

  // キャッシュされたグラフ情報
  private edgesOutMap: Record<string, TransitionEdge[]> = {};
  private edgesInMap: Record<string, Array<{ from: string; label: string }>> = {};
  phaseGroups: PhaseGroup[] = [];

  constructor(
    private http: HttpClient,
    private gameState: GameStateService,
    private router: Router
  ) {
    this.character =
      this.gameState.loadCharacter() ??
      this.gameState.createCharacterFromPreset('balanced', 'デバッグ太郎', '大切な仕事のため');
  }

  ngOnInit(): void {
    this.syncFromStorage();
    this.http.get<ScenarioData>('scenario/scenario.json').subscribe({
      next: (data) => {
        this.scenario = data;
        this.buildGraph();
        if (this.currentSavedId && data.passages[this.currentSavedId]) {
          this.selectedId = this.currentSavedId;
        } else {
          this.selectedId = data.start;
        }
      },
      error: (e) => {
        console.error('Failed to load scenario.json', e);
        this.loadError = 'scenario.json の読み込みに失敗しました。';
      },
    });
  }

  syncFromStorage(): void {
    const state = this.gameState.loadState();
    this.currentSavedId = state.currentId;
    this.flags = { ...this.gameState.loadFlags() };
    const loadedChar = this.gameState.loadCharacter();
    if (loadedChar) {
      this.character = { ...loadedChar, stats: { ...loadedChar.stats } };
    }
  }

  private buildGraph(): void {
    if (!this.scenario) return;
    const passages = Object.values(this.scenario.passages);
    this.edgesOutMap = {};
    this.edgesInMap = {};

    for (const p of passages) {
      this.edgesOutMap[p.id] = [];
      this.edgesInMap[p.id] = [];
    }

    for (const p of passages) {
      const outs = this.edgesOutMap[p.id];

      if (p.check) {
        outs.push({
          to: p.check.successNext,
          kind: 'check-ok',
          label: `成功: ${p.check.label}`,
        });
        outs.push({
          to: p.check.failNext,
          kind: 'check-fail',
          label: `失敗: ${p.check.label}`,
        });
      }

      if (p.chat) {
        outs.push({
          to: p.chat.returnNext,
          kind: 'chat',
          label: `会話終了 (${p.chat.npcName})`,
        });
      }

      for (const c of p.choices || []) {
        const timeCost = Number(c.effects?.inc?.timer || 0) || undefined;
        const condText = c.conditions ? this.formatCondition(c.conditions) : undefined;
        if (c.modal) {
          outs.push({
            to: '',
            kind: 'modal',
            label: `モーダル: ${c.modal}（${c.text}）`,
            conditionText: condText,
            timeCost,
          });
        }
        if (c.next) {
          outs.push({
            to: c.next,
            kind: 'choice',
            label: c.text,
            conditionText: condText,
            timeCost,
          });
        }
        if (Array.isArray(c.nextByCondition)) {
          for (const branch of c.nextByCondition) {
            const bCond = branch.conditions ? this.formatCondition(branch.conditions) : 'それ以外';
            outs.push({
              to: branch.next,
              kind: 'cond',
              label: `${c.text}`,
              conditionText: condText ? `${condText} かつ ${bCond}` : bCond,
              timeCost,
            });
          }
        }
      }

      for (const edge of outs) {
        if (edge.to && this.edgesInMap[edge.to]) {
          this.edgesInMap[edge.to].push({ from: p.id, label: edge.label });
        }
      }
    }

    // フェーズ分類
    const buckets: Record<string, DebugPassage[]> = {
      intro: [],
      sa_arrive: [],
      sa_explore: [],
      depart: [],
      end_true: [],
      end_normal: [],
      end_bad: [],
    };

    for (const p of passages) {
      const id = p.id;
      if (id.startsWith('ending_true')) {
        buckets['end_true'].push(p);
      } else if (id.startsWith('ending_bad') || id.startsWith('madness_')) {
        buckets['end_bad'].push(p);
      } else if (
        id.startsWith('ending_normal') ||
        id.startsWith('ending_destroy') ||
        id.startsWith('ending_flirt')
      ) {
        buckets['end_normal'].push(p);
      } else if (id.startsWith('depart_')) {
        buckets['depart'].push(p);
      } else if (
        id.startsWith('sa_arrive') ||
        id.startsWith('memory_fog') ||
        id === 'loop_first_wake'
      ) {
        buckets['sa_arrive'].push(p);
      } else if (
        id === 'sa_hub' ||
        id.startsWith('sa_outside') ||
        id === 'sa_breathe' ||
        id.startsWith('bus_inside') ||
        id.startsWith('bus_console') ||
        id.startsWith('console_') ||
        id.startsWith('driver_seat') ||
        id.startsWith('cargo_') ||
        id.startsWith('bus_seat') ||
        id === 'confirm_get_off'
      ) {
        buckets['sa_explore'].push(p);
      } else {
        buckets['intro'].push(p);
      }
    }

    this.phaseGroups = [
      {
        id: 'intro',
        title: '1. 導入・新宿パート',
        subtitle: 'タイトル〜HP予約障害〜窓口〜乗り場〜外国人対応（遅延分岐）〜出発',
        accent: 'blue',
        passages: buckets['intro'],
      },
      {
        id: 'sa_arrive',
        title: '2. 浜松SA到着・ループ認識・記憶の霧',
        subtitle: '1〜5周目の浜松SA到着演出、初回ループ覚醒、座席登録時の記憶の霧判定',
        accent: 'purple',
        passages: buckets['sa_arrive'],
      },
      {
        id: 'sa_explore',
        title: '3. 浜松SA 休憩ハブ・車内／SA探索',
        subtitle: '常連客会話・コンソール・運転席（社員証）・貨物室（装置発見＆破壊）・自席・深呼吸・途中下車',
        accent: 'teal',
        passages: buckets['sa_explore'],
      },
      {
        id: 'depart',
        title: '4. 出発・周回ごとの異変',
        subtitle: 'sa_hubの出発からTRUE/BAD/各周回イベント（1〜4周目）への分岐',
        accent: 'amber',
        passages: buckets['depart'],
      },
      {
        id: 'end_true',
        title: '5. TRUE END（夜明けの和歌山へ）',
        subtitle: '行程表修正条件を満たした状態で出発',
        accent: 'emerald',
        passages: buckets['end_true'],
      },
      {
        id: 'end_normal',
        title: '6. NORMAL / ANOTHER END（途中下車／運行停止・装置破壊）',
        subtitle: '浜松SAで下車（NORMAL END）、または貨物室の装置を破壊して異界の回収を目撃（ANOTHER END）',
        accent: 'sky',
        passages: buckets['end_normal'],
      },
      {
        id: 'end_bad',
        title: '7. BITTER / BAD END（5周目・伊良湖港／狂気）',
        subtitle: '5周目暴走（飛び降り成功でBITTER END／失敗でBAD END）および冷静さ0（狂気）によるBAD END直行',
        accent: 'rose',
        passages: buckets['end_bad'],
      },
    ];
  }

  get filteredPhaseGroups(): PhaseGroup[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.phaseGroups
      .map((g) => ({
        ...g,
        passages: g.passages.filter((p) => this.matchesFilter(p, q)),
      }))
      .filter((g) => g.passages.length > 0);
  }

  get totalPassageCount(): number {
    return this.scenario ? Object.keys(this.scenario.passages).length : 0;
  }

  get visiblePassageCount(): number {
    return this.filteredPhaseGroups.reduce((sum, g) => sum + g.passages.length, 0);
  }

  get selectedPassage(): DebugPassage | null {
    if (!this.scenario || !this.selectedId) return null;
    return this.scenario.passages[this.selectedId] || null;
  }

  private matchesFilter(p: DebugPassage, q: string): boolean {
    if (this.activeFilter === 'check' && !p.check) return false;
    if (this.activeFilter === 'ending' && !p.endingType && !p.id.startsWith('ending_')) return false;
    if (this.activeFilter === 'chat' && !p.chat) return false;
    if (this.activeFilter === 'modal' && !(p.choices || []).some((c) => !!c.modal)) return false;
    if (this.activeFilter === 'effect' && !p.screenEffect) return false;

    if (!q) return true;
    const hay = [
      p.id,
      p.title || '',
      p.text || '',
      p.endingLabel || '',
      p.check?.label || '',
      ...(p.choices || []).map((c) => c.text),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  }

  getCalmDeltaLabel(p: DebugPassage): string | null {
    const parts: string[] = [];
    if (typeof p.onEnter?.calm === 'number') {
      parts.push(`${p.onEnter.calm > 0 ? '+' : ''}${p.onEnter.calm}`);
    }
    const ok = p.check?.successEffects?.calm;
    const ng = p.check?.failEffects?.calm;
    if (typeof ok === 'number' || typeof ng === 'number') {
      const okStr = typeof ok === 'number' ? `成功${ok > 0 ? '+' : ''}${ok}` : '';
      const ngStr = typeof ng === 'number' ? `失敗${ng > 0 ? '+' : ''}${ng}` : '';
      parts.push([okStr, ngStr].filter(Boolean).join('/'));
    }
    return parts.length ? parts.join(' ') : null;
  }

  getEdgesOut(id: string): TransitionEdge[] {
    return this.edgesOutMap[id] || [];
  }

  getEdgesIn(id: string): Array<{ from: string; label: string }> {
    return this.edgesInMap[id] || [];
  }

  getPassageTitle(id: string): string {
    return this.scenario?.passages[id]?.title || id;
  }

  selectPassage(id: string, scrollIntoView = false): void {
    if (!id || !this.scenario?.passages[id]) return;
    this.selectedId = id;
    this.highlightedId = id;
    if (scrollIntoView) {
      setTimeout(() => {
        const el = document.getElementById(`node-${id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 30);
    }
  }

  scrollToPhase(phaseId: string): void {
    const el = document.getElementById(`phase-${phaseId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  formatCondition(cond: any): string {
    if (!cond) return '';
    if (typeof cond === 'string') return cond;
    if (typeof cond === 'object') {
      if ('not' in cond) return `!${this.formatCondition(cond.not)}`;
      if ('all' in cond) return `(${cond.all.map((c: any) => this.formatCondition(c)).join(' && ')})`;
      if ('any' in cond) return `(${cond.any.map((c: any) => this.formatCondition(c)).join(' || ')})`;
      if ('eq' in cond) return `${cond.eq[0]} == ${cond.eq[1]}`;
      if ('neq' in cond) return `${cond.neq[0]} != ${cond.neq[1]}`;
      if ('gte' in cond) return `${cond.gte[0]} >= ${cond.gte[1]}`;
      if ('lte' in cond) return `${cond.lte[0]} <= ${cond.lte[1]}`;
      if ('gt' in cond) return `${cond.gt[0]} > ${cond.gt[1]}`;
      if ('lt' in cond) return `${cond.lt[0]} < ${cond.lt[1]}`;
    }
    return JSON.stringify(cond);
  }

  formatOnEnter(onEnter: any): string {
    if (!onEnter) return '';
    const parts: string[] = [];
    if (onEnter.set) {
      for (const [k, v] of Object.entries(onEnter.set)) {
        parts.push(`${k}=${JSON.stringify(v)}`);
      }
    }
    if (onEnter.inc) {
      for (const [k, v] of Object.entries(onEnter.inc)) {
        parts.push(`${k}+=${v}`);
      }
    }
    if (typeof onEnter.hp === 'number') parts.push(`体力 ${onEnter.hp > 0 ? '+' : ''}${onEnter.hp}`);
    if (typeof onEnter.calm === 'number') parts.push(`冷静さ ${onEnter.calm > 0 ? '+' : ''}${onEnter.calm}`);
    return parts.join(', ');
  }

  // ===== 状態操作＆ジャンプ =====
  getNumericFlag(key: string, fallback = 0): number {
    const val = Number(this.flags[key]);
    return Number.isNaN(val) ? fallback : val;
  }

  setNumericFlag(key: string, value: any): void {
    const num = Number(value);
    this.flags = { ...this.flags, [key]: Number.isNaN(num) ? 0 : num };
  }

  toggleBoolFlag(key: string): void {
    this.flags = { ...this.flags, [key]: !this.flags[key] };
  }

  saveCurrentEdits(): void {
    this.gameState.saveCharacter(this.character);
    this.gameState.saveFlags(this.flags);
    this.flashStatus('ステータス・フラグを保存しました。');
  }

  jumpToPassage(targetId: string, customStops?: 'default' | 'true_fixed'): void {
    if (!this.scenario?.passages[targetId]) return;

    const nextFlags: Record<string, any> = { ...this.flags };

    // SA探索系へ直接ジャンプする場合、最低限のループ状態を補完してすぐ遊べるようにする
    const isSaScene =
      targetId === 'sa_hub' ||
      targetId.startsWith('sa_outside') ||
      targetId === 'sa_breathe' ||
      targetId.startsWith('bus_inside') ||
      targetId.startsWith('bus_console') ||
      targetId.startsWith('console_') ||
      targetId.startsWith('driver_seat') ||
      targetId.startsWith('cargo_') ||
      targetId.startsWith('bus_seat') ||
      targetId === 'confirm_get_off';

    if (isSaScene) {
      if (!nextFlags['loop_count']) nextFlags['loop_count'] = 1;
      if (!nextFlags['loop_stage']) nextFlags['loop_stage'] = nextFlags['loop_count'];
      if (nextFlags['in_sa_break'] === undefined) nextFlags['in_sa_break'] = true;
      if (nextFlags['timer'] === undefined) nextFlags['timer'] = 0;
    }

    this.flags = nextFlags;
    this.gameState.saveCharacter(this.character);
    this.gameState.saveFlags(this.flags);

    if (customStops === 'true_fixed') {
      const fixedStops: Stop[] = [
        { name: '新宿バスターミナル', hour: '23', minute: '00' },
        { name: '粟ヶ岳トンネル', hour: '02', minute: '15' },
        { name: '浜松サービスエリア着', hour: '02', minute: '45' },
        { name: '浜松サービスエリア発', hour: '03', minute: '15' },
        { name: '鈴鹿トンネル', hour: '05', minute: '00' },
        { name: '和歌山駅', hour: '07', minute: '15' },
      ];
      localStorage.setItem(STORAGE_KEYS.STOPS, JSON.stringify(fixedStops));
    } else if (customStops === 'default') {
      localStorage.removeItem(STORAGE_KEYS.STOPS);
    }

    this.gameState.saveState({
      currentId: targetId,
      history: ['top', targetId],
    });
    this.currentSavedId = targetId;
    this.router.navigateByUrl('/');
  }

  applyPresetAndJump(preset: DebugPreset): void {
    this.gameState.resetAll(true);
    this.character = {
      ...this.character,
      name: this.character.name?.trim() || 'デバッグ太郎',
      reason: this.character.reason?.trim() || '大切な仕事のため',
      hp: preset.hp ?? this.character.maxHp,
      calm: preset.calm ?? this.character.maxCalm,
    };
    this.flags = { ...preset.flags };
    this.jumpToPassage(preset.targetId, preset.stopsOverride);
  }

  resetAllState(): void {
    this.gameState.resetAll(false, true);
    this.character = this.gameState.createCharacterFromPreset(
      'balanced',
      'デバッグ太郎',
      '大切な仕事のため'
    );
    this.flags = {};
    this.currentSavedId = 'top';
    this.flashStatus('全セーブデータ・到達エンディング記録・キャッシュをリセットしました。');
  }

  private flashStatus(msg: string): void {
    this.statusMessage = msg;
    setTimeout(() => {
      if (this.statusMessage === msg) {
        this.statusMessage = null;
      }
    }, 3000);
  }
}
