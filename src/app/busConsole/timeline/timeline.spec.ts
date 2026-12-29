import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Timeline } from './timeline';
import { GameStateService } from '../../services/game-state.service';

describe('Timeline（バスコンソール運行スケジュール編集・08:00上限・時間消費）', () => {
  let component: Timeline;
  let fixture: ComponentFixture<Timeline>;
  let gameState: GameStateService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Timeline],
    }).compileComponents();

    gameState = TestBed.inject(GameStateService);
    gameState.saveFlags({ in_sa_break: true, timer: 5, loop_short: false });
    gameState.saveCharacter(gameState.createCharacterFromPreset('balanced'));

    fixture = TestBed.createComponent(Timeline);
    component = fixture.componentInstance;
    component.nowHour = '02';
    component.nowMinute = '50';
    component.isLogin = true;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('C-5: 時の選択肢が02〜08に制限され、08時選択時は分が自動で00分のみになる', () => {
    expect(component.hours).toEqual(['02', '03', '04', '05', '06', '07', '08']);
    expect(component.hours).not.toContain('09');

    const stop = { name: '和歌山駅', hour: '07', minute: '15' };
    expect(component.getMinutesForStop(stop).length).toBe(12);

    component.onHourChange(stop, '08');
    expect(stop.hour).toBe('08');
    expect(stop.minute).toBe('00');
    expect(component.getMinutesForStop(stop)).toEqual(['00']);
  });

  it('C-6: 保存成功時はschedule_fixedを更新し通常3分（焦燥時5分）消費、UIにシステム分数表記を出さない', async () => {
    component.startEditing();
    fixture.detectChanges();

    const saveBtn = (fixture.nativeElement as HTMLElement).querySelector('.tl-btn.primary') as HTMLButtonElement;
    expect(saveBtn?.textContent?.trim()).toBe('保存');

    const edited = component.editingStops();
    edited[3].hour = '03';
    edited[3].minute = '15';
    edited[4].hour = '05';
    edited[4].minute = '10';
    edited[5].hour = '07',
    edited[5].minute = '40';

    await component.save();
    expect(component.errorType).toBe('ok');
    expect(component.errorMessage).toBe('行程表が更新されました。');
    expect(gameState.loadFlags()['schedule_fixed']).toBeTrue();
    expect(gameState.loadFlags()['timer']).toBe(8); // 5 + 3分

    // 焦燥時（冷静さ3）は5分消費
    const char = gameState.loadCharacter()!;
    char.calm = 3;
    gameState.saveCharacter(char);
    component.startEditing();
    await component.save();
    expect(gameState.loadFlags()['timer']).toBe(13); // 8 + 5分
  });

  it('C-6(異常系): 時刻逆転や08:00超過は保存エラーとなり時間を消費しない', async () => {
    component.startEditing();
    const edited = component.editingStops();
    edited[5].hour = '08';
    edited[5].minute = '15';
    await component.save();
    expect(component.errorType).toBe('error');
    expect(component.errorMessage).toContain('08:00');
    expect(gameState.loadFlags()['timer']).toBe(5);
  });

  it('C-7: リセットは現在の初期運行スケジュール(getInitialStops)へ戻る', () => {
    component.startEditing();
    component.editingStops()[4].hour = '05';
    component.editingStops()[4].minute = '30';
    component.reset();
    expect(component.editingStops()).toEqual(gameState.getInitialStops());
  });
});
