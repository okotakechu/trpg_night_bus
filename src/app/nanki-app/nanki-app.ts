import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { GameStateService } from '../services/game-state.service';

interface AppNotification {
  time: string;
  title: string;
  body: string;
  severity?: 'normal' | 'warn' | 'alert';
}

@Component({
  selector: 'app-nanki-app',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './nanki-app.html',
  styleUrl: './nanki-app.css',
})
export class NankiApp implements OnInit, OnDestroy {
  flags: Record<string, any> = {};
  private subs: Subscription[] = [];

  constructor(private gameState: GameStateService) {}

  ngOnInit(): void {
    this.refresh();
    this.subs.push(
      this.gameState.flagsUpdated$.subscribe((latest) => {
        this.flags = { ...latest };
      }),
      this.gameState.externalChange$.subscribe(() => {
        this.refresh();
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  private refresh(): void {
    this.flags = this.gameState.loadFlags();
  }

  get inSaBreak(): boolean {
    return this.flags['in_sa_break'] === true;
  }

  get seatRegistered(): boolean {
    return this.flags['seat_registered'] === true;
  }

  get currentClockText(): string {
    if (this.inSaBreak) {
      const c = this.gameState.getCurrentSaClock(this.flags);
      return `${c.hour}:${c.minute}`;
    }
    return this.flags['loop_short'] ? '23:10' : '23:00';
  }

  get arrivalClockText(): string {
    const a = this.gameState.getSaArrivalInfo(this.flags);
    return `${a.hour}:${a.minute}`;
  }

  get departureClockText(): string {
    return this.gameState.getDepartureInfo(this.flags).clockText;
  }

  get wakayamaClockText(): string {
    const stops = this.gameState.loadStops();
    if (stops?.[5]) {
      return `${String(stops[5].hour).padStart(2, '0')}:${String(stops[5].minute).padStart(2, '0')}`;
    }
    const a = this.gameState.getSaArrivalInfo(this.flags);
    return `${a.defaultWakayamaHour}:${a.defaultWakayamaMinute}`;
  }

  get remainingMinutes(): number | null {
    return this.gameState.getRemainingBreakMinutes(this.flags);
  }

  get isScheduleEdited(): boolean {
    const stops = this.gameState.loadStops();
    if (!stops || stops.length < 6) return false;
    const init = this.gameState.getInitialStops(this.flags);
    return stops.some((s, i) => s.hour !== init[i]?.hour || s.minute !== init[i]?.minute);
  }

  get notifications(): AppNotification[] {
    const list: AppNotification[] = [];

    if (this.seatRegistered) {
      const arrClock = this.arrivalClockText;
      const depClock = this.departureClockText;
      const wakaClock = this.wakayamaClockText;
      const loopCount = Number(this.flags['loop_count'] || 0);
      const realized = this.flags['loop_realized'] === true;

      if (this.flags['route_updated'] === true) {
        list.push({
          time: arrClock,
          title: '【重要】運行ルート変更のお知らせ',
          body: 'システムにより最適なルートへ再設定されました。',
          severity: 'alert',
        });
      }

      if (this.isScheduleEdited) {
        list.push({
          time: this.currentClockText,
          title: '運行スケジュールが更新されました',
          body: `浜松SA発 ${depClock} ／ 和歌山駅着予定 ${wakaClock}`,
          severity: 'normal',
        });
      }

      const visibleArrivals = loopCount >= 2 && realized ? loopCount : loopCount >= 1 ? 1 : 0;
      for (let i = 0; i < visibleArrivals; i++) {
        list.push({
          time: arrClock,
          title: '浜松サービスエリアに到着しました',
          body: `発車予定時刻：${depClock}（発車直前にリマインド通知します）`,
          severity: i > 0 ? 'warn' : 'normal',
        });
      }

      list.push({
        time: this.currentClockText,
        title: 'ご乗車便（1-C席）を連携しました',
        body: 'リアルタイム運行状況と発車リマインダー通知が有効になりました。',
        severity: 'normal',
      });
    }

    list.push({
      time: this.flags['loop_short'] ? '23:05' : '22:55',
      title: '南紀交通アプリをインストールしました',
      body: this.seatRegistered
        ? 'ご乗車便の運行通知をお届けします。'
        : '現在ご乗車便が未登録のため、リアルタイム通知は停止中です。',
      severity: 'normal',
    });

    return list;
  }
}
