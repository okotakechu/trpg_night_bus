import { TestBed } from '@angular/core/testing';
import { GameStateService, STORAGE_KEYS } from './game-state.service';
import { Stop } from '../models/stop.model';

describe('GameStateService（スケジュール判定・冷静さ・座席・永続化）', () => {
  let service: GameStateService;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(GameStateService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  function makeStops(depH: string, depM: string, suzukaH: string, suzukaM: string, wakayamaH: string, wakayamaM: string, delayed = false): Stop[] {
    return [
      { name: '新宿バスターミナル', hour: '23', minute: delayed ? '10' : '00' },
      { name: '粟ヶ岳トンネル', hour: '02', minute: delayed ? '25' : '15' },
      { name: '浜松サービスエリア着', hour: '02', minute: delayed ? '55' : '45' },
      { name: '浜松サービスエリア発', hour: depH, minute: depM },
      { name: '鈴鹿トンネル', hour: suzukaH, minute: suzukaM },
      { name: '和歌山駅', hour: wakayamaH, minute: wakayamaM },
    ];
  }

  it('C-1: 初期運行スケジュール（通常・遅延とも）はTRUE条件を満たさない', () => {
    expect(service.isScheduleTrueEndingValid(service.getInitialStops({ loop_short: false }))).toBeFalse();
    service.saveFlags({ loop_short: true });
    expect(service.isScheduleTrueEndingValid(service.getInitialStops({ loop_short: true }))).toBeFalse();
  });

  it('C-2: TRUE END条件の境界値（105分 / 135分 / 08:00上限）を厳密に判定する', () => {
    service.saveFlags({ loop_short: false });

    // ちょうど下限（+1:45, +2:15, 07:15着） -> OK
    expect(service.isScheduleTrueEndingValid(makeStops('03', '15', '05', '00', '07', '15'))).toBeTrue();
    // 浜松→鈴鹿が104分（1分不足） -> NG
    expect(service.isScheduleTrueEndingValid(makeStops('03', '15', '04', '59', '07', '15'))).toBeFalse();
    // 鈴鹿→和歌山が134分（1分不足） -> NG
    expect(service.isScheduleTrueEndingValid(makeStops('03', '15', '05', '00', '07', '14'))).toBeFalse();
    // 和歌山着ちょうど08:00（+2:15, +2:30） -> OK
    expect(service.isScheduleTrueEndingValid(makeStops('03', '15', '05', '30', '08', '00'))).toBeTrue();
    // 和歌山着08:05（上限超過） -> NG
    expect(service.isScheduleTrueEndingValid(makeStops('03', '15', '05', '30', '08', '05'))).toBeFalse();
  });

  it('C-3: 浜松SA発を前倒し(03:00)してもTRUE判定・休憩残り時間が正しく連動する', () => {
    service.saveFlags({ loop_short: false, in_sa_break: true, timer: 5 });
    const earlyStops = makeStops('03', '00', '04', '45', '07', '00');
    localStorage.setItem(STORAGE_KEYS.STOPS, JSON.stringify(earlyStops));

    expect(service.isScheduleTrueEndingValid(earlyStops)).toBeTrue();
    expect(service.getDepartureInfo().breakDurationMinutes).toBe(15);
    expect(service.getRemainingBreakMinutes()).toBe(10);
  });

  it('C-4: 外国人対応遅延(loop_short=true)時は02:55着・休憩20分となり、02:55以前の出発は無効', () => {
    service.saveFlags({ loop_short: true, in_sa_break: true, timer: 0 });
    expect(service.getSaArrivalInfo().jpText).toBe('2時55分');
    expect(service.getDepartureInfo().breakDurationMinutes).toBe(20);
    expect(service.getRemainingBreakMinutes()).toBe(20);

    // 02:55着に対して02:55発はNG、03:00発ならOK
    expect(service.isScheduleTrueEndingValid(makeStops('02', '55', '04', '45', '07', '15', true))).toBeFalse();
    expect(service.isScheduleTrueEndingValid(makeStops('03', '00', '04', '45', '07', '00', true))).toBeTrue();
  });

  it('D-1: 座席1-C(row 0, col 2)への名前登録・解除が flags.seat_registered に同期される', () => {
    const seats = [
      ['田中', '佐藤', '高橋'],
      ['鈴木', '伊藤', '渡辺'],
    ];
    expect(service.evaluateAndSyncSeats(seats)).toBeTrue();
    expect(service.loadFlags()['seat_registered']).toBeTrue();

    seats[0][2] = '   ';
    expect(service.evaluateAndSyncSeats(seats)).toBeFalse();
    expect(service.loadFlags()['seat_registered']).toBeFalse();
  });

  it('E-1: 冷静さの段階ペナルティ（通常/動揺/焦燥/狂気）が仕様通り返る', () => {
    expect(service.getCalmStatus(10)).toEqual({ level: 'normal', label: '', dicePenalty: 0, consoleSaveMinutes: 3 });
    expect(service.getCalmStatus(7)).toEqual({ level: 'normal', label: '', dicePenalty: 0, consoleSaveMinutes: 3 });
    expect(service.getCalmStatus(6)).toEqual({ level: 'shaken', label: '動揺', dicePenalty: -10, consoleSaveMinutes: 3 });
    expect(service.getCalmStatus(4)).toEqual({ level: 'shaken', label: '動揺', dicePenalty: -10, consoleSaveMinutes: 3 });
    expect(service.getCalmStatus(3)).toEqual({ level: 'panic', label: '焦燥', dicePenalty: -20, consoleSaveMinutes: 5 });
    expect(service.getCalmStatus(1)).toEqual({ level: 'panic', label: '焦燥', dicePenalty: -20, consoleSaveMinutes: 5 });
    expect(service.getCalmStatus(0)).toEqual({ level: 'breakdown', label: '狂気', dicePenalty: -30, consoleSaveMinutes: 5 });
  });

  it('G-1 & G-2: 通常リセットでは到達エンディングと音量設定を保持し、デバッグ全リセットでは到達記録も消去する', () => {
    service.recordAchievedEnding('ending_true_final');
    localStorage.setItem(STORAGE_KEYS.AUDIO_SETTINGS, JSON.stringify({ muted: true, bgmVolume: 0.2, seVolume: 0.5 }));
    service.saveFlags({ has_id_card: true, schedule_fixed: true });

    // 通常リセット（周回やり直し）
    service.resetAll(false, false);
    expect(service.loadFlags()).toEqual({});
    expect(localStorage.getItem(STORAGE_KEYS.LOGIN_ENABLE)).toBeNull();
    expect(service.loadAchievedEndings()).toEqual(['ending_true_final']);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.AUDIO_SETTINGS) || '{}').muted).toBeTrue();

    // デバッグ全リセット
    service.resetAll(false, true);
    expect(service.loadAchievedEndings()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.AUDIO_SETTINGS) || '{}').muted).toBeTrue();
  });
});
