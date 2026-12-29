import { Component, Input, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule, DecimalPipe } from '@angular/common';
import { ErrorPopup } from './error-popup/error-popup';
import { Stop } from '../../models/stop.model';
import { Subscription } from 'rxjs';
import { GameStateService, STORAGE_KEYS } from '../../services/game-state.service';
import { AudioService } from '../../services/audio.service';

@Component({
  selector: 'app-timeline',
  standalone: true,
  imports: [FormsModule, DecimalPipe, ErrorPopup, CommonModule],
  templateUrl: './timeline.html',
  styleUrls: ['./timeline.css']
})

export class Timeline implements OnInit, OnDestroy {
  private sub?: Subscription;

  hours = ['02', '03', '04', '05', '06', '07', '08'];
  minutes = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
  private readonly maxAllowedMinutes = this.toOvernightMinutes('08', '00');

  stops = signal<Stop[]>([]);
  // 編集用コピー
  editingStops = signal<Stop[]>([]);

  @Input() nowHour!: string;
  @Input() nowMinute!: string;
  @Input() isLogin!: boolean;

  currentStopIndex: number = 2;

  errorMessage: string | null = null;
  errorIndex: number | null = null;
  errorType: 'error' | 'ok' | null = null;

  // 編集モードフラグ
  isEditing: boolean = false;

  constructor(private gameState: GameStateService, private audio: AudioService) {
    this.stops.set(this.loadStops());
  }

  ngOnInit(): void {
    this.sub = this.gameState.externalChange$.subscribe((key) => {
      if (!key || key === STORAGE_KEYS.STOPS) {
        if (!this.isEditing) {
          this.stops.set(this.loadStops());
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private loadStops(): Stop[] {
    const stored = localStorage.getItem('stops');
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        const initial = this.gameState.getInitialStops();
        localStorage.setItem('stops', JSON.stringify(initial));
        return initial.map(s => ({ ...s }));
      }
    } else {
      const initial = this.gameState.getInitialStops();
      localStorage.setItem('stops', JSON.stringify(initial));
      return initial.map(s => ({ ...s }));
    }
  }

  private toOvernightMinutes(hour: string, minute: string): number {
    const h = parseInt(hour, 10);
    const m = parseInt(minute, 10);
    const adjustedHour = h >= 22 ? h : h + 24;
    return adjustedHour * 60 + m;
  }

  /**
   * 停留所配列の時刻順序をチェック
   * 日付またぎと現在時刻チェックを含む
   */
  private checkTimeOrder(stops: Stop[], nowTotal: number, currentStopIndex: number): { errorIndex: number, errorType: 'error' | 'ok' | null, errorMessage: string | null } {

    for (let i = 0; i < stops.length - 1; i++) {
      const curTotal = this.toOvernightMinutes(stops[i].hour, stops[i].minute);
      const nextTotal = this.toOvernightMinutes(stops[i + 1].hour, stops[i + 1].minute);

      // 前後逆転チェック
      if (nextTotal <= curTotal) {
        return { errorIndex: i + 1, errorType: 'error', errorMessage: `${stops[i + 1].name} の時刻が前の停留所より早い/同じです。` };
      }

      // 現在時刻チェック（今後の停留所が現在時刻より過去または同じでないか）
      if (i >= currentStopIndex && nextTotal <= nowTotal) {
        return { errorIndex: i + 1, errorType: 'error', errorMessage: `${stops[i + 1].name} の時刻が現在時刻より過去（または同じ）です。` };
      }

      // 上限時刻チェック（08:00を超えていないか）
      if (i >= currentStopIndex && nextTotal > this.maxAllowedMinutes) {
        return { errorIndex: i + 1, errorType: 'error', errorMessage: `${stops[i + 1].name} の時刻は 08:00 以内に設定してください。` };
      }
    }

    return { errorIndex: -1, errorType: 'ok', errorMessage: `行程表が更新されました。` };
  }

  getMinutesForStop(stop: Stop): string[] {
    return stop.hour === '08' ? ['00'] : this.minutes;
  }

  onHourChange(stop: Stop, newHour: string) {
    stop.hour = newHour;
    if (newHour === '08' && stop.minute !== '00') {
      stop.minute = '00';
    }
  }

  get saveMinutes(): number {
    return this.gameState.getCalmStatus().consoleSaveMinutes;
  }

  // 編集モード開始
  startEditing() {
    this.isEditing = true;
    const copies = this.stops().map((s, idx) => {
      const copy = { ...s };
      if (idx > this.currentStopIndex && this.toOvernightMinutes(copy.hour, copy.minute) > this.maxAllowedMinutes) {
        copy.hour = '08';
        copy.minute = '00';
      }
      return copy;
    });
    this.editingStops.set(copies);
  }

  async save() {
    const nowTotal = this.toOvernightMinutes(this.nowHour, this.nowMinute);
    const { errorIndex, errorType, errorMessage } = this.checkTimeOrder(this.editingStops(), nowTotal, this.currentStopIndex);

    this.errorIndex = errorIndex;
    this.errorType = errorType;

    if (errorIndex !== -1) {
      this.errorMessage = errorMessage;
      this.audio.playSe('ic_error');
      return;
    }

    this.stops.set(this.editingStops().map(s => ({ ...s })));

    // ストレージへのデータ保存 & シナリオ側フラグへ自動判定結果を同期（通常+3分、焦燥時は+5分）
    localStorage.setItem('stops', JSON.stringify(this.stops()));
    this.gameState.evaluateAndSyncSchedule(this.stops());
    const spent = this.saveMinutes;
    this.gameState.advanceSaTimer(spent);
    this.errorMessage = `行程表が更新されました。`;
    this.audio.playSe('ic_ok');

    this.isEditing = false;
  }

  closeError() {
    this.errorMessage = null;
    this.errorIndex = null;
    this.errorType = null;
  }

  // リセット処理（現在ルートの初期運行スケジュールに戻す）
  reset() {
    const initial = this.gameState.getInitialStops();
    this.editingStops.set(initial.map(s => ({ ...s })));
  }

  // キャンセル
  cancel() {
    this.isEditing = false;
    this.editingStops.set([]);
    this.errorMessage = null;
    this.errorType = null;
  }
}
