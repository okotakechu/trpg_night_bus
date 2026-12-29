import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { Route } from './route/route';
import { Seat } from './seat/seat';
import { Timeline } from './timeline/timeline';
import { LoginPopup } from './login-popup/login-popup';
import { NgIf } from '@angular/common';
import { Subscription } from 'rxjs';
import { GameStateService, STORAGE_KEYS } from '../services/game-state.service';
import { AudioService } from '../services/audio.service';

@Component({
  selector: 'busConsole-root',
  standalone: true,
  imports: [Timeline, Route, Seat, LoginPopup, NgIf],
  templateUrl: './busConsole.html',
  styleUrl: './busConsole.css'
})
export class BusConsole implements OnInit, OnDestroy {
  @Input() embedded: boolean = false;
  private subscription: Subscription[] = [];

  nowHour: string = '03';
  nowMinute: string = '10';
  currentPosition: string = '浜松サービスエリア';
  isLogin: boolean = false;
  type: 'error' | 'login' | 'logout' | 'info' | null = null;
  message: string | null = null;
  userName: string = '未ログイン';

  activeTab: 'timeline' | 'route' | 'seat' = 'timeline';

  loginEnable: boolean = false;

  constructor(
    private gameState: GameStateService,
    private audio: AudioService
  ) {}

  ngOnInit() {
    this.checkLoginEnable();
    this.syncCurrentClock();

    // シナリオ側のフラグ変更をリアルタイムに反映
    this.subscription.push(
      this.gameState.externalChange$.subscribe((key) => {
        if (!key || key === STORAGE_KEYS.LOGIN_ENABLE || key === STORAGE_KEYS.FLAGS) {
          this.checkLoginEnable();
          this.syncCurrentClock();
          if (!this.loginEnable && this.isLogin) {
            this.isLogin = false;
            this.userName = '未ログイン';
          }
        }
        if (key === STORAGE_KEYS.ROUTE_UPDATE) {
          const updated = localStorage.getItem(STORAGE_KEYS.ROUTE_UPDATE) === 'true';
          if (updated) {
            this.type = 'info';
            this.message = '最適なルートに変更しました';
          }
        }
      }),
      this.gameState.flagsUpdated$.subscribe((latest) => {
        this.syncCurrentClock(latest);
      })
    );
  }

  private syncCurrentClock(flags?: Record<string, any>): void {
    const f = flags ?? this.gameState.loadFlags();
    if (f['in_sa_break']) {
      const clock = this.gameState.getCurrentSaClock(f);
      this.nowHour = clock.hour;
      this.nowMinute = clock.minute;
    } else {
      this.nowHour = '03';
      this.nowMinute = '10';
    }
  }

  checkLoginEnable(): void {
    const flags = this.gameState.loadFlags();
    if (this.embedded) {
      this.loginEnable = flags['has_id_card'] === true;
      return;
    }
    if (flags['has_id_card'] === true) {
      this.loginEnable = true;
      return;
    }
    const stored = localStorage.getItem(STORAGE_KEYS.LOGIN_ENABLE);
    if (stored) {
      try {
        this.loginEnable = JSON.parse(stored) === true;
      } catch {
        this.loginEnable = false;
      }
    } else {
      this.loginEnable = false;
    }
  }

  login() {
    this.checkLoginEnable();
    if (this.loginEnable) {
      if (!this.isLogin) {
        this.userName = '山田太郎';
        this.type = 'login';
        this.isLogin = true;
        this.message = 'ログインしました';
        this.audio.playSe('ic_ok');
      }
    } else {
      this.type = 'error';
      this.message = '認証エラー：社員証を読み取れません';
      this.audio.playSe('ic_error');
    }
  }

  logout() {
    if (this.isLogin) {
      this.userName = '未ログイン';
      this.type = 'logout';
      this.isLogin = false;
      this.message = 'ログアウトしました';
      this.audio.playSe('click');
    }
  }

  closePopup() {
    this.type = null;
    this.message = null;
  }

  ngOnDestroy(): void {
    this.subscription.forEach(sub => sub.unsubscribe());
  }
}
