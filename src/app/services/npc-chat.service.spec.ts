import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NpcChatService } from './npc-chat.service';

const MOCK_DATASET = {
  sa_man: {
    openings: { default: 'やあ、お兄さん。' },
    fallback: { default: 'それはちょっと分からないな。' },
    topics: [
      {
        id: 'route_time',
        chipLabel: '和歌山までの時間',
        displayWord: '和歌山までの時間',
        costMinutes: 1,
        chipCondition: 'always',
        words: ['所要時間', '時間', '和歌山'],
        responses: [{ reply: 'だいたい4時間くらいだな。' }],
      },
      {
        id: 'console',
        chipLabel: '操作用ディスプレイについて',
        displayWord: '操作用ディスプレイ',
        costMinutes: 1,
        chipCondition: 'checked_console',
        words: ['ディスプレイ', 'コンソール'],
        responses: [{ reply: '前のタッチパネルのことかい？' }],
      },
      {
        id: 'cargo',
        chipLabel: '貨物室の機械について',
        displayWord: '貨物室の機械',
        costMinutes: 1,
        chipCondition: 'checked_cargo',
        words: ['貨物室', '装置', '機械'],
        responses: [{ reply: '床下に何かあったのかい？' }],
      },
      {
        id: 'id_card',
        chipLabel: '社員証について',
        displayWord: '社員証',
        costMinutes: 1,
        chipCondition: 'has_id_card',
        words: ['社員証', '山田'],
        responses: [{ reply: '乗務員の忘れ物じゃないか？' }],
      },
    ],
  },
};

describe('NpcChatService（話題チップ段階開放・単語クレンジング・一致判定）', () => {
  let service: NpcChatService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(NpcChatService);
    httpMock = TestBed.inject(HttpTestingController);

    service.loadDataset().subscribe();
    const req = httpMock.expectOne('scenario/npc-topics.json');
    req.flush(MOCK_DATASET);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('F-2: 助詞や記号をクレンジングして話題に一致させ、未登録語はフォールバック応答を返す', () => {
    expect(service.cleanWord('「貨物室について？」')).toBe('貨物室');
    expect(service.cleanWord('ディスプレイとは？')).toBe('ディスプレイ');

    const hit = service.askWord({ npcId: 'sa_man', flags: { in_sa_break: true }, askedTopicIds: [] }, '「貨物室について？」');
    expect(hit.topicId).toBe('cargo');
    expect(hit.reply).toContain('床下');
    expect(hit.minutesSpent).toBe(1);

    const miss = service.askWord({ npcId: 'sa_man', flags: { in_sa_break: true }, askedTopicIds: [] }, '宇宙人');
    expect(miss.topicId).toBeUndefined();
    expect(miss.reply).toBe('それはちょっと分からないな。');
  });

  it('F-3: 探索フラグに応じて話題チップが段階的に解放される（事前ネタバレなし）', () => {
    const initialChips = service.getChips({ npcId: 'sa_man', flags: {}, askedTopicIds: [] });
    expect(initialChips.map((c) => c.id)).toEqual(['route_time']);

    const afterConsole = service.getChips({
      npcId: 'sa_man',
      flags: { checked_console: true, in_sa_break: true },
      askedTopicIds: [],
    });
    expect(afterConsole.map((c) => c.id)).toEqual(['route_time', 'console']);
    expect(afterConsole[0].costMinutes).toBe(1);

    const afterAll = service.getChips({
      npcId: 'sa_man',
      flags: { checked_console: true, checked_cargo: true, has_id_card: true },
      askedTopicIds: ['route_time'],
    });
    expect(afterAll.map((c) => c.id)).toEqual(['route_time', 'console', 'cargo', 'id_card']);
    expect(afterAll[0].asked).toBeTrue();
    // 休憩外ではコスト0分
    expect(afterAll[0].costMinutes).toBe(0);
  });
});
