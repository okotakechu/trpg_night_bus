import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { Stop } from '../models/stop.model';

export type StatKey = 'observation' | 'knowledge' | 'willpower' | 'athletics';

export interface CharacterState {
  presetId: string;
  name: string;
  reason: string;
  personality: string;
  hp: number;
  maxHp: number;
  calm: number;
  maxCalm: number;
  stats: Record<StatKey, number>;
}

export interface CalmStatus {
  level: 'normal' | 'shaken' | 'panic' | 'breakdown';
  label: string;
  dicePenalty: number;
  consoleSaveMinutes: number;
}

export interface RpNoteEntry {
  scene: string;
  text: string;
}

export interface PlayLogEntry {
  kind: 'scene' | 'choice' | 'dice' | 'chat-player' | 'chat-npc' | 'chat-system' | 'item';
  sceneTitle: string;
  speaker?: string;
  text: string;
  meta?: string;
}

export const DEFAULT_REASON = 'どうしても外せない用事';

export interface CharacterPreset {
  id: string;
  label: string;
  description: string;
  hp: number;
  calm: number;
  stats: Record<StatKey, number>;
}

export const STAT_LABELS: Record<StatKey, string> = {
  observation: '観察力',
  knowledge: '知識',
  willpower: '精神力',
  athletics: '身体能力',
};

export const CHARACTER_PRESETS: CharacterPreset[] = [
  {
    id: 'balanced',
    label: 'バランス型（会社員）',
    description: '状況判断と行動力のバランスが取れた標準タイプ。',
    hp: 10,
    calm: 10,
    stats: { observation: 65, knowledge: 65, willpower: 65, athletics: 60 },
  },
  {
    id: 'analyst',
    label: '観察・知識型（記者・研究者）',
    description: '違和感や手がかりに気づきやすいが、体力面はやや控えめ。',
    hp: 9,
    calm: 11,
    stats: { observation: 80, knowledge: 75, willpower: 55, athletics: 45 },
  },
  {
    id: 'tough',
    label: '直感・タフ型（旅行者）',
    description: 'トラブルや極限状況に強い、粘り強いタイプ。',
    hp: 12,
    calm: 10,
    stats: { observation: 60, knowledge: 50, willpower: 75, athletics: 75 },
  },
];

export interface ScenarioSavedState {
  currentId: string | null;
  history: string[];
}

export const STORAGE_KEYS = {
  STATE: 'scenario-player-state',
  FLAGS: 'scenario-player-flags',
  CHARACTER: 'scenario-player-character',
  RP_NOTES: 'scenario-player-rp-notes',
  PLAY_LOG: 'scenario-player-play-log',
  ACHIEVED_ENDINGS: 'scenario-player-achieved-endings',
  AUDIO_SETTINGS: 'scenario-player-audio-settings',
  STOPS: 'stops',
  SEATS: 'seats',
  LOGIN_ENABLE: 'loginEnable',
  ROUTE_UPDATE: 'routeUpdate',
} as const;

export interface EndingBadgeSpec {
  id: string;
  category: 'true' | 'normal' | 'another' | 'bitter' | 'bad' | 'secret';
  icon: string;
  label: string;
  secret?: boolean;
}

export const ENDING_BADGE_CATALOG: EndingBadgeSpec[] = [
  { id: 'ending_true_final', category: 'true', icon: '🌅', label: 'TRUE END' },
  { id: 'ending_normal_final', category: 'normal', icon: '🚌', label: 'NORMAL END' },
  { id: 'ending_destroy_final', category: 'another', icon: '⚡', label: 'ANOTHER END' },
  { id: 'ending_bad_jump_survive_final', category: 'bitter', icon: '🏥', label: 'BITTER END' },
  { id: 'ending_bad_sink_final', category: 'bad', icon: '🌊', label: 'BAD END' },
  { id: 'ending_flirt_clerk_final', category: 'secret', icon: '✨', label: 'EXTRA #1', secret: true },
  { id: 'ending_flirt_man_final', category: 'secret', icon: '✨', label: 'EXTRA #2', secret: true },
];

export const EXPLORER_SEAT_POS = { row: 0, col: 2 } as const; // 1-C（最前列右・運転手の後ろ）

@Injectable({
  providedIn: 'root',
})
export class GameStateService implements OnDestroy {
  private externalChangeSubject = new Subject<string | null>();
  readonly externalChange$ = this.externalChangeSubject.asObservable();

  private flagsUpdatedSubject = new Subject<Record<string, any>>();
  readonly flagsUpdated$ = this.flagsUpdatedSubject.asObservable();

  private storageListener = (event: StorageEvent) => {
    this.ngZone.run(() => {
      this.externalChangeSubject.next(event.key);
    });
  };

  constructor(private ngZone: NgZone) {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.storageListener);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListener);
    }
  }

  createCharacterFromPreset(
    presetId: string,
    customName?: string,
    customReason?: string,
    customPersonality?: string
  ): CharacterState {
    const preset = CHARACTER_PRESETS.find((p) => p.id === presetId) ?? CHARACTER_PRESETS[0];
    return {
      presetId: preset.id,
      name: customName?.trim() || 'あなた',
      reason: customReason?.trim() || '',
      personality: customPersonality?.trim() || '',
      hp: preset.hp,
      maxHp: preset.hp,
      calm: preset.calm,
      maxCalm: preset.calm,
      stats: { ...preset.stats },
    };
  }

  loadState(): ScenarioSavedState {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STATE);
      if (!raw) return { currentId: null, history: [] };
      const parsed = JSON.parse(raw);
      return {
        currentId: typeof parsed.currentId === 'string' ? parsed.currentId : null,
        history: Array.isArray(parsed.history) ? parsed.history : [],
      };
    } catch {
      return { currentId: null, history: [] };
    }
  }

  saveState(state: ScenarioSavedState): void {
    try {
      localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }

  loadFlags(): Record<string, any> {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.FLAGS);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  saveFlags(flags: Record<string, any>): void {
    try {
      localStorage.setItem(STORAGE_KEYS.FLAGS, JSON.stringify(flags));
      this.syncConsoleFromFlags(flags);
      this.flagsUpdatedSubject.next({ ...flags });
    } catch {
      // ignore storage errors
    }
  }

  patchFlags(patch: Record<string, any>): Record<string, any> {
    const merged = { ...this.loadFlags(), ...patch };
    this.saveFlags(merged);
    return merged;
  }

  loadCharacter(): CharacterState | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CHARACTER);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.stats) return null;
      return {
        reason: '',
        personality: '',
        ...parsed,
      } as CharacterState;
    } catch {
      return null;
    }
  }

  saveCharacter(character: CharacterState): void {
    try {
      localStorage.setItem(STORAGE_KEYS.CHARACTER, JSON.stringify(character));
    } catch {
      // ignore storage errors
    }
  }

  loadRpNotes(): RpNoteEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.RP_NOTES);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveRpNotes(notes: RpNoteEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.RP_NOTES, JSON.stringify(notes));
    } catch {
      // ignore storage errors
    }
  }

  loadPlayLog(): PlayLogEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PLAY_LOG);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  savePlayLog(entries: PlayLogEntry[]): void {
    try {
      const trimmed = entries.length > 200 ? entries.slice(-200) : entries;
      localStorage.setItem(STORAGE_KEYS.PLAY_LOG, JSON.stringify(trimmed));
    } catch {
      // ignore storage errors
    }
  }

  /** 冷静さの現在値に応じた段階的なペナルティ状態を返す */
  getCalmStatus(calm?: number): CalmStatus {
    const val = typeof calm === 'number' ? calm : (this.loadCharacter()?.calm ?? 10);
    if (val <= 0) {
      return { level: 'breakdown', label: '狂気', dicePenalty: -30, consoleSaveMinutes: 5 };
    }
    if (val <= 3) {
      return { level: 'panic', label: '焦燥', dicePenalty: -20, consoleSaveMinutes: 5 };
    }
    if (val <= 6) {
      return { level: 'shaken', label: '動揺', dicePenalty: -10, consoleSaveMinutes: 3 };
    }
    return { level: 'normal', label: '', dicePenalty: 0, consoleSaveMinutes: 3 };
  }

  /** 外国人対応の遅れ(loop_short)に応じた初期運行スケジュールを返す（遅れた場合は発車時刻03:15据え置きで休憩10分短縮→20分） */
  getInitialStops(flags?: Record<string, any>): Stop[] {
    const f = flags ?? this.loadFlags();
    if (f['loop_short'] === true) {
      return [
        { name: '新宿バスターミナル', hour: '23', minute: '10' },
        { name: '粟ヶ岳トンネル', hour: '02', minute: '25' },
        { name: '浜松サービスエリア着', hour: '02', minute: '55' },
        { name: '浜松サービスエリア発', hour: '03', minute: '15' },
        { name: '鈴鹿トンネル', hour: '04', minute: '00' },
        { name: '和歌山駅', hour: '07', minute: '15' },
      ];
    }
    return [
      { name: '新宿バスターミナル', hour: '23', minute: '00' },
      { name: '粟ヶ岳トンネル', hour: '02', minute: '15' },
      { name: '浜松サービスエリア着', hour: '02', minute: '45' },
      { name: '浜松サービスエリア発', hour: '03', minute: '15' },
      { name: '鈴鹿トンネル', hour: '04', minute: '00' },
      { name: '和歌山駅', hour: '07', minute: '15' },
    ];
  }

  /** 外国人対応の遅れ(loop_short)に応じた浜松SAの実際の到着時刻・初期発車時刻・標準休憩時間情報を返す */
  getSaArrivalInfo(flags?: Record<string, any>): {
    hour: string;
    minute: string;
    totalMinutes: number;
    jpText: string;
    preSaJpText: string;
    defaultDepHour: string;
    defaultDepMinute: string;
    defaultWakayamaHour: string;
    defaultWakayamaMinute: string;
    defaultBreakMinutes: number;
  } {
    const f = flags ?? this.loadFlags();
    if (f['loop_short'] === true) {
      return {
        hour: '02',
        minute: '55',
        totalMinutes: 2 * 60 + 55,
        jpText: '2時55分',
        preSaJpText: '2時40分',
        defaultDepHour: '03',
        defaultDepMinute: '15',
        defaultWakayamaHour: '07',
        defaultWakayamaMinute: '15',
        defaultBreakMinutes: 20,
      };
    }
    return {
      hour: '02',
      minute: '45',
      totalMinutes: 2 * 60 + 45,
      jpText: '2時45分',
      preSaJpText: '2時30分',
      defaultDepHour: '03',
      defaultDepMinute: '15',
      defaultWakayamaHour: '07',
      defaultWakayamaMinute: '15',
      defaultBreakMinutes: 30,
    };
  }

  /** 保存済みの運行スケジュールを読み込む */
  loadStops(): Stop[] | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STOPS);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length >= 6 ? (parsed as Stop[]) : null;
    } catch {
      return null;
    }
  }

  /** 現在の浜松SA発車時刻（分・表示文字列）と到着からの休憩総分数（通常30分／遅延時20分）を返す */
  getDepartureInfo(flags?: Record<string, any>): {
    hour: string;
    minute: string;
    clockText: string;
    jpText: string;
    breakDurationMinutes: number;
  } {
    const arrInfo = this.getSaArrivalInfo(flags);
    const stops = this.loadStops();
    const dep = stops?.[3];
    const hour = dep?.hour ? String(dep.hour).padStart(2, '0') : arrInfo.defaultDepHour;
    const minute = dep?.minute ? String(dep.minute).padStart(2, '0') : arrInfo.defaultDepMinute;
    const arrMin = this.toOvernightMinutes(arrInfo.hour, arrInfo.minute);
    const depMin = this.toOvernightMinutes(hour, minute);
    const breakDurationMinutes =
      !Number.isNaN(depMin) && depMin > arrMin ? depMin - arrMin : arrInfo.defaultBreakMinutes;
    return {
      hour,
      minute,
      clockText: `${hour}:${minute}`,
      jpText: `${parseInt(hour, 10)}時${minute}分`,
      breakDurationMinutes,
    };
  }

  /** 和歌山駅到着予定時刻の日本語表記を返す */
  getWakayamaArrivalJpText(flags?: Record<string, any>): string {
    const arrInfo = this.getSaArrivalInfo(flags);
    const stops = this.loadStops();
    const arr = stops?.[5];
    const hour = arr?.hour ? String(arr.hour).padStart(2, '0') : arrInfo.defaultWakayamaHour;
    const minute = arr?.minute ? String(arr.minute).padStart(2, '0') : arrInfo.defaultWakayamaMinute;
    return `${parseInt(hour, 10)}時${minute}分`;
  }

  /** 浜松SA休憩中の現在時刻（実際のSA到着時刻起点 + timer分）を返す */
  getCurrentSaClock(flags?: Record<string, any>): { hour: string; minute: string } {
    const f = flags ?? this.loadFlags();
    const arrInfo = this.getSaArrivalInfo(f);
    const elapsed = Number(f['timer'] || 0);
    const maxBreak = this.getDepartureInfo(f).breakDurationMinutes;
    const totalMinutes = arrInfo.totalMinutes + Math.min(maxBreak, Math.max(0, elapsed));
    return {
      hour: String(Math.floor(totalMinutes / 60)).padStart(2, '0'),
      minute: String(totalMinutes % 60).padStart(2, '0'),
    };
  }

  /** 休憩中の残り時間（発車時刻 - 現在時刻）を返す */
  getRemainingBreakMinutes(flags?: Record<string, any>): number | null {
    const f = flags ?? this.loadFlags();
    if (!f['in_sa_break']) return null;
    const elapsed = Number(f['timer'] || 0);
    const breakDuration = this.getDepartureInfo(f).breakDurationMinutes;
    return Math.max(0, breakDuration - elapsed);
  }

  /** 休憩中であれば経過時間を加算（上限は発車時刻まで） */
  advanceSaTimer(minutes: number): void {
    const f = this.loadFlags();
    if (!f['in_sa_break'] || minutes <= 0) return;
    const current = Number(f['timer'] || 0);
    const maxBreak = this.getDepartureInfo(f).breakDurationMinutes;
    const next = Math.min(maxBreak, current + minutes);
    if (next !== current) {
      this.patchFlags({ timer: next });
    }
  }

  /** シナリオ側フラグをバスコンソール用 localStorage キーへ同期 */
  syncConsoleFromFlags(flags: Record<string, any>): void {
    try {
      if (flags['has_id_card'] === true) {
        localStorage.setItem(STORAGE_KEYS.LOGIN_ENABLE, JSON.stringify(true));
      } else {
        localStorage.removeItem(STORAGE_KEYS.LOGIN_ENABLE);
      }
      if (flags['route_updated'] === true) {
        localStorage.setItem(STORAGE_KEYS.ROUTE_UPDATE, JSON.stringify(true));
      } else {
        localStorage.removeItem(STORAGE_KEYS.ROUTE_UPDATE);
      }
    } catch {
      // ignore storage errors
    }
  }

  /**
   * 運行スケジュールが True エンド条件を満たすか検証し、flags.schedule_fixed に反映する。
   * 条件:
   * - 全停留所の時刻が昇順
   * - 浜松SA発(index 3) > 浜松SA着の実際の到着時刻(通常02:45 / 遅延時02:55)
   * - 浜松SA発(index 3) -> 鈴鹿トンネル(index 4) >= 1時間45分(105分)
   * - 鈴鹿トンネル(index 4) -> 和歌山駅(index 5) >= 2時間15分(135分)
   * - 和歌山駅(index 5) <= 08:00
   */
  evaluateAndSyncSchedule(stops: Stop[]): boolean {
    const isFixed = this.isScheduleTrueEndingValid(stops);
    this.patchFlags({ schedule_fixed: isFixed });
    return isFixed;
  }

  /** 保存済みの stops から schedule_fixed を再評価して同期する */
  syncScheduleStatusFromStorage(): boolean {
    const stops = this.loadStops();
    if (!stops) return false;
    return this.evaluateAndSyncSchedule(stops);
  }

  isScheduleTrueEndingValid(stops: Stop[]): boolean {
    if (!Array.isArray(stops) || stops.length < 6) return false;

    const times = stops.map((s) => this.toOvernightMinutes(s.hour, s.minute));
    for (let i = 0; i < times.length - 1; i++) {
      if (Number.isNaN(times[i]) || Number.isNaN(times[i + 1])) return false;
      if (times[i + 1] <= times[i]) return false;
    }

    const hamamatsuDep = times[3];
    const suzuka = times[4];
    const wakayama = times[5];

    const arrInfo = this.getSaArrivalInfo();
    const arrivalAtSa = this.toOvernightMinutes(arrInfo.hour, arrInfo.minute);
    const maxArrival = this.toOvernightMinutes('08', '00'); // 08:00

    return (
      hamamatsuDep > arrivalAtSa &&
      suzuka - hamamatsuDep >= 105 &&
      wakayama - suzuka >= 135 &&
      wakayama <= maxArrival
    );
  }

  /** 座席表で探索者の席(1-C)に名前が登録されたか判定し、flags.seat_registered に反映 */
  evaluateAndSyncSeats(seatNames: string[][]): boolean {
    const explorerSeat = seatNames?.[EXPLORER_SEAT_POS.row]?.[EXPLORER_SEAT_POS.col] ?? '';
    const registered = explorerSeat.trim().length > 0;
    this.patchFlags({ seat_registered: registered });
    return registered;
  }

  loadAchievedEndings(): string[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ACHIEVED_ENDINGS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  recordAchievedEnding(passageId: string): string[] {
    // 飛び降り致命傷BAD ENDも既存のBAD ENDバッジとして記録する
    const normalizedId =
      passageId === 'ending_bad_jump_fatal_final' ? 'ending_bad_sink_final' : passageId;
    const valid = ENDING_BADGE_CATALOG.some((e) => e.id === normalizedId);
    const current = this.loadAchievedEndings();
    if (!valid || current.includes(normalizedId)) return current;
    const next = [...current, normalizedId];
    try {
      localStorage.setItem(STORAGE_KEYS.ACHIEVED_ENDINGS, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    return next;
  }

  resetAll(keepCharacter = false, clearAchievements = false): void {
    try {
      const savedChar = keepCharacter ? localStorage.getItem(STORAGE_KEYS.CHARACTER) : null;
      const savedEndings = clearAchievements ? null : localStorage.getItem(STORAGE_KEYS.ACHIEVED_ENDINGS);
      const savedAudio = localStorage.getItem(STORAGE_KEYS.AUDIO_SETTINGS);
      localStorage.clear();
      try {
        sessionStorage.clear();
      } catch {
        // ignore sessionStorage errors
      }
      if (keepCharacter && savedChar !== null) {
        localStorage.setItem(STORAGE_KEYS.CHARACTER, savedChar);
      }
      if (!clearAchievements && savedEndings !== null) {
        localStorage.setItem(STORAGE_KEYS.ACHIEVED_ENDINGS, savedEndings);
      }
      if (savedAudio !== null) {
        localStorage.setItem(STORAGE_KEYS.AUDIO_SETTINGS, savedAudio);
      }
      this.flagsUpdatedSubject.next({});
      this.externalChangeSubject.next(null);
    } catch {
      // ignore storage errors
    }
  }

  private toOvernightMinutes(hourStr: string, minuteStr: string): number {
    const h = parseInt(hourStr, 10);
    const m = parseInt(minuteStr, 10);
    if (Number.isNaN(h) || Number.isNaN(m)) return Number.NaN;
    const adjustedHour = h >= 22 ? h : h + 24;
    return adjustedHour * 60 + m;
  }
}
