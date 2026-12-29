import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BusConsole } from './busConsole';
import { GameStateService } from '../services/game-state.service';

describe('BusConsole（ICカード認証同期）', () => {
  let component: BusConsole;
  let fixture: ComponentFixture<BusConsole>;
  let gameState: GameStateService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [BusConsole],
      providers: [provideRouter([])],
    }).compileComponents();

    gameState = TestBed.inject(GameStateService);
    fixture = TestBed.createComponent(BusConsole);
    component = fixture.componentInstance;
    component.embedded = true;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('C-8: 社員証なしでは認証エラー、社員証ありで山田太郎としてログイン・ログアウトできる', () => {
    component.login();
    expect(component.isLogin).toBeFalse();
    expect(component.type).toBe('error');

    gameState.saveFlags({ has_id_card: true });
    component.login();
    expect(component.isLogin).toBeTrue();
    expect(component.userName).toBe('山田太郎');
    expect(component.type).toBe('login');

    component.logout();
    expect(component.isLogin).toBeFalse();
    expect(component.userName).toBe('未ログイン');
  });
});
