import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideMarkdown } from 'ngx-markdown';
import { ScenarioPlayer } from './scenario-player';
import { GameStateService } from '../services/game-state.service';
import { AudioService } from '../services/audio.service';

const MINI_SCENARIO = {
  start: 'top',
  passages: {
    top: { id: 'top', title: 'タイトル', text: 'intro', choices: [{ text: 'はじめる', next: 'intro0' }] },
    intro0: { id: 'intro0', title: '導入', text: '導入文', choices: [] },
    sa_arrive_1: {
      id: 'sa_arrive_1',
      title: '浜松SA到着',
      text: '浜松到着',
      onEnter: { set: { timer: 0, in_sa_break: true, loop_count: 1, loop_stage: 1 } },
      choices: [{ text: '行動を選ぶ', next: 'sa_hub' }],
    },
    sa_hub: {
      id: 'sa_hub',
      title: '浜松SA',
      text: '休憩時間',
      choices: [
        { text: '運転席（10分）', next: 'driver_seat_ok', minEffectiveRem: 15 },
        { text: 'ディスプレイ（5分）', next: 'bus_console_scene', minEffectiveRem: 10 },
        { text: '出発を待つ', next: 'ending_true_final' },
      ],
    },
    driver_seat_ok: {
      id: 'driver_seat_ok',
      title: '落ちていた社員証',
      text: '山田太郎の社員証だ',
      choices: [{ text: '社員証を取る', next: 'sa_hub', setFlags: { has_id_card: true } }],
    },
    bus_console_scene: {
      id: 'bus_console_scene',
      title: '操作用ディスプレイ',
      text: 'ディスプレイ',
      choices: [{ text: '戻る', next: 'sa_hub' }],
    },
    bus_center_chat: {
      id: 'bus_center_chat',
      title: '窓口係員との会話',
      text: '',
      chat: {
        npcId: 'clerk',
        npcName: '窓口係員',
        returnNext: 'sa_hub',
        maxTurns: 3,
        flirtEndNext: 'ending_flirt_clerk_final',
      },
      choices: [],
    },
    check_scene: {
      id: 'check_scene',
      title: '危険判定',
      text: '判定シーン',
      check: {
        label: '恐怖に耐える',
        stat: 'calm',
        successNext: 'sa_hub',
        failNext: 'sa_hub',
        failEffects: { calm: -10 },
      },
      choices: [],
    },
    ending_bad_intro: {
      id: 'ending_bad_intro',
      title: '計画外のルート',
      text: '暴走',
      check: {
        label: '死の確信に抗う',
        stat: 'calm',
        successNext: 'ending_bad_sink_final',
        failNext: 'ending_bad_sink_final',
        failEffects: { calm: -10 },
      },
      choices: [],
    },
    madness_collapse: { id: 'madness_collapse', title: '狂気', text: '狂気', choices: [] },
    madness_bad_pier: { id: 'madness_bad_pier', title: '凍りつく理性', text: '桟橋狂気', choices: [] },
    ending_true_final: { id: 'ending_true_final', title: '夜明けの和歌山へ', endingType: 'true', text: 'TRUE', choices: [] },
    ending_destroy_final: {
      id: 'ending_destroy_final',
      title: '運行停止',
      endingType: 'another',
      endingLabel: 'ANOTHER END — 運行停止・異界の回収',
      text: '破壊',
      choices: [],
    },
    ending_bad_sink_final: { id: 'ending_bad_sink_final', title: '漆黒の海へ', endingType: 'bad', text: 'BAD', choices: [] },
    hp_zero_pier_check: {
      id: 'hp_zero_pier_check',
      title: '限界の一線',
      text: '桟橋踏みとどまり',
      check: {
        label: '踏みとどまる',
        stat: 'willpower',
        successNext: 'ending_true_final',
        failNext: 'ending_bad_jump_fatal',
        successEffects: { hp: 1 },
      },
      choices: [],
    },
    ending_bad_jump_check: {
      id: 'ending_bad_jump_check',
      title: '決死の飛び降り',
      text: '飛び降りる',
      check: {
        label: '受け身を取って飛び降りる',
        stat: 'athletics',
        successNext: 'ending_true_final',
        failNext: 'ending_bad_sink_final',
        successEffects: { hp: -5 },
        failEffects: { hp: -8 },
      },
      choices: [],
    },
    ending_bad_jump_fatal: {
      id: 'ending_bad_jump_fatal',
      title: '届かなかった生還',
      text: '致命傷',
      choices: [{ text: '目を閉じる', next: 'ending_bad_jump_fatal_final' }],
    },
    ending_bad_jump_fatal_final: {
      id: 'ending_bad_jump_fatal_final',
      title: '尽きた体力',
      endingType: 'bad',
      endingLabel: 'BAD END — 尽きた体力',
      text: '尽きた体力',
      choices: [],
    },
    ending_flirt_clerk_final: { id: 'ending_flirt_clerk_final', title: '恋は盲目', endingType: 'normal', text: 'FLIRT', choices: [] },
  },
};

const MINI_TOPICS = {
  clerk: {
    openings: { default: 'いらっしゃいませ。' },
    fallbacks: ['わかりかねます。'],
    topics: [
      { id: 'info', displayWord: '遅れ', words: ['遅れ'], costMinutes: 0, responses: [{ reply: '30分遅れです。' }] },
      { id: 'flirt', displayWord: 'デート', words: ['デート', 'かわいい'], costMinutes: 0, responses: [{ reply: '困ります！' }] },
    ],
  },
};

describe('ScenarioPlayer（全ギミック統合テスト）', () => {
  let component: ScenarioPlayer;
  let fixture: ComponentFixture<ScenarioPlayer>;
  let httpMock: HttpTestingController;
  let gameState: GameStateService;
  let audioSpy: jasmine.SpyObj<AudioService>;

  beforeEach(async () => {
    localStorage.clear();
    audioSpy = jasmine.createSpyObj<AudioService>('AudioService', ['playBgm', 'playSe', 'toggleMute', 'setBgmVolume', 'setSeVolume'], {
      muted: false,
      bgmVolume: 0.45,
      seVolume: 0.6,
    });

    await TestBed.configureTestingModule({
      imports: [ScenarioPlayer],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMarkdown(),
        { provide: AudioService, useValue: audioSpy },
      ],
    }).compileComponents();

    gameState = TestBed.inject(GameStateService);
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ScenarioPlayer);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne('scenario/npc-topics.json').flush(MINI_TOPICS);
    httpMock.expectOne('scenario/scenario.json').flush(MINI_SCENARIO);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('B-5 & B-6: シェア文面にネタバレ語句を含まず、未到達エンディングは🔒???で隠しエンドは未到達時非表示', () => {
    (component as any).navigateTo('ending_destroy_final');
    const share = component.spoilerFreeShareBody;
    expect(share).toContain('【ANOTHER END】');
    expect(share).not.toContain('体力');
    expect(share).not.toContain('冷静さ');
    expect(share).not.toContain('異界');
    expect(share).not.toContain('イス');
    expect(share).not.toContain('ループ');

    expect(component.mainAchievedCount).toBe(1);
    expect(component.mainEndingBadges.filter((b) => b.unlocked).map((b) => b.id)).toEqual(['ending_destroy_final']);
    expect(component.unlockedSecretEndingBadges.length).toBe(0);
  });

  it('D-2 & G-3: アプリ＋座席登録で残り時間が+5分扱いになり、時間不足の選択肢はグレーアウト＆連番スキップされる', () => {
    (component as any).navigateTo('sa_hub');
    component.flags = { in_sa_break: true, timer: 18, loop_short: false }; // 残り12分
    gameState.saveFlags(component.flags);

    const choices = component.visibleChoices;
    // 運転席(minEffectiveRem:15)は時間不足、ディスプレイ(10)・出発を待つは有効
    expect(component.isChoiceTimeShort(choices[0])).toBeTrue();
    expect(component.isChoiceTimeShort(choices[1])).toBeFalse();
    expect(component.isChoiceTimeShort(choices[2])).toBeFalse();
    expect(component.getChoiceShortcutNumber(choices[0])).toBeNull();
    expect(component.getChoiceShortcutNumber(choices[1])).toBe(1);
    expect(component.getChoiceShortcutNumber(choices[2])).toBe(2);

    // クリックしても遷移しない
    component.chooseChoice(choices[0]);
    expect(component.currentId).toBe('sa_hub');

    // アプリ＋座席1-C登録が揃うと effective_rem = 12 + 5 = 17 >= 15 となり選択可能に！
    component.flags = { ...component.flags, installed_app: true, seat_registered: true };
    expect(component.hasActiveAppReminder).toBeTrue();
    expect(component.isChoiceTimeShort(choices[0])).toBeFalse();
    expect(component.getChoiceShortcutNumber(choices[0])).toBe(1);
  });

  it('E-2 & E-3 & E-4: 冷静さペナルティの目標値反映・冷静さ0の自動狂気遷移・免疫シーン制御', () => {
    component.character.calm = 3; // 焦燥(-20%)
    component.character.stats.observation = 65;
    // 技能判定には-20%適用
    expect(component.getCheckTarget({ label: '観察', stat: 'observation', successNext: 'sa_hub', failNext: 'sa_hub' })).toBe(45);
    // 冷静さ判定自身にはペナルティ重複しない (calm 3 * 8 = 24)
    expect(component.getCheckTarget({ label: '冷静', stat: 'calm', successNext: 'sa_hub', failNext: 'sa_hub' })).toBe(24);

    // 通常シーンで冷静さ0 -> madness_collapse
    (component as any).navigateTo('check_scene');
    (component as any).finalizeCheck(component.current!.check!, 99, 30);
    expect(component.character.calm).toBe(0);
    expect(component.lastRoll?.nextId).toBe('madness_collapse');

    // ending_bad_intro で冷静さ0 -> madness_bad_pier
    component.character.calm = 3;
    component.lastRoll = null;
    (component as any).navigateTo('ending_bad_intro');
    (component as any).finalizeCheck(component.current!.check!, 99, 30);
    expect((component.lastRoll as { nextId: string } | null)?.nextId).toBe('madness_bad_pier');

    // 免疫シーン(ending_destroy_final)は冷静さ0でも強制遷移しない
    component.character.calm = 0;
    (component as any).navigateTo('ending_destroy_final');
    expect(component.currentId).toBe('ending_destroy_final');
  });

  it('F-4: 窓口会話は3回ターン上限で終了し、ナンパ累計3回で隠しエンドへ強制誘導される', () => {
    (component as any).navigateTo('bus_center_chat');
    component.chatInput = '遅れ';
    component.sendChatWord();
    component.chatInput = '遅れ';
    component.sendChatWord();
    expect(component.isChatEnded).toBeFalse();
    component.chatInput = '遅れ';
    component.sendChatWord();
    expect(component.isChatTurnLimitReached).toBeTrue();
    expect(component.isChatEnded).toBeTrue();

    // ナンパ累計3回で強制エンド
    (component as any).navigateTo('bus_center_chat');
    for (let i = 0; i < 3; i++) {
      component.chatInput = 'デート';
      component.sendChatWord();
    }
    expect(component.chatForcedEndNext).toBe('ending_flirt_clerk_final');
    component.exitChat();
    expect(component.currentId).toBe('ending_flirt_clerk_final');
  });

  it('G-4: アイテム入手ポップアップが出たときは即遷移せず、ポップアップを閉じた瞬間に次シーンへ遷移する', () => {
    (component as any).navigateTo('driver_seat_ok');
    expect(component.activeItemPopup).toBeNull();

    component.chooseChoice(component.visibleChoices[0]);
    expect(component.activeItemPopup).not.toBeNull();
    expect(component.activeItemPopup?.title).toContain('社員証');
    // まだ driver_seat_ok に留まっている
    expect(component.currentId).toBe('driver_seat_ok');

    component.closeItemPopup();
    expect(component.activeItemPopup).toBeNull();
    expect(component.currentId).toBe('sa_hub');
  });

  it('G-5 & G-6: 2周目リプレイ導線（同じ主人公で最初から・全フラグリセット）とシーン別BGMマッピングが正しく動く', () => {
    component.character.name = '霧島';
    component.character.hp = 4;
    component.character.calm = 2;
    component.flags = { loop_stage: 2, installed_app: true, has_id_card: true, opened_home: true };
    (component as any).navigateTo('ending_true_final');
    fixture.detectChanges();
    expect(audioSpy.playBgm).toHaveBeenCalledWith('dawn_true');
    expect(fixture.nativeElement.querySelector('.replay-sa-btn')).toBeNull();

    component.replayWithSameCharacter();
    expect(component.currentId).toBe('intro0');
    expect(component.character.name).toBe('霧島');
    expect(component.character.hp).toBe(component.character.maxHp);
    expect(component.character.calm).toBe(component.character.maxCalm);
    expect(component.flags).toEqual({});
    expect(component.achievedEndings).toContain('ending_true_final');
    expect(audioSpy.playBgm).toHaveBeenCalledWith('night_city');
  });

  it('E-4: 伊良湖港桟橋飛び降り成功でHP0になった時のみ踏みとどまり判定（成功でHP1復帰／失敗で致命傷BAD）、失敗時はそのまま海転落BADへ進む', () => {
    // 1. 桟橋飛び降り成功でHP0 → hp_zero_pier_check → 成功でHP1復帰
    component.character.hp = 4;
    component.character.calm = 10;
    (component as any).navigateTo('ending_bad_jump_check');
    (component as any).finalizeCheck(component.current!.check!, 10, 45);
    expect(component.character.hp).toBe(0);
    expect(component.lastRoll?.nextId).toBe('hp_zero_pier_check');

    (component as any).navigateTo('hp_zero_pier_check');
    (component as any).finalizeCheck(component.current!.check!, 10, 65);
    expect(component.character.hp).toBe(1);
    expect(component.lastRoll?.nextId).toBe('ending_true_final');

    // 2. 踏みとどまり判定失敗 → ending_bad_jump_fatal → BAD ENDバッジ記録
    component.character.hp = 0;
    (component as any).navigateTo('hp_zero_pier_check');
    (component as any).finalizeCheck(component.current!.check!, 95, 65);
    expect(component.character.hp).toBe(0);
    expect(component.lastRoll?.nextId).toBe('ending_bad_jump_fatal');

    (component as any).navigateTo('ending_bad_jump_fatal_final');
    expect(component.achievedEndings).toContain('ending_bad_sink_final');

    // 3. 桟橋飛び降り失敗でHP0 → 踏みとどまり判定なしでそのまま海転落(failNext)へ
    component.character.hp = 6;
    (component as any).navigateTo('ending_bad_jump_check');
    (component as any).finalizeCheck(component.current!.check!, 95, 45);
    expect(component.character.hp).toBe(0);
    expect(component.lastRoll?.nextId).toBe('ending_bad_sink_final');
  });
});
