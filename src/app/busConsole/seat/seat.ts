import { CommonModule } from '@angular/common';
import { Component, Input, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SeatPopup } from './seat-popup/seat-popup';
import { SeatInfo } from '../../models/seat.model';
import { Subscription } from 'rxjs';
import { EXPLORER_SEAT_POS, GameStateService, STORAGE_KEYS } from '../../services/game-state.service';


@Component({
  selector: 'app-seat',
  standalone: true,
  imports: [CommonModule, FormsModule, SeatPopup],
  templateUrl: './seat.html',
  styleUrl: './seat.css'
})
export class Seat implements OnInit, OnDestroy {
  private sub?: Subscription;

  // 1-C（最前列右・運転手の後ろ）を空席（主人公の席）にする
  random30Names: string[][] = [
    ["タカハシマリエ", "アンドウサクラ", ""],
    ["フジタケン", "スズキメグミ", "マツバラケンタロウ"],
    ["スズキジュンコ", "ワタナベツバサ", "ナカイユキ"],
    ["ヨシダシュンタロウ", "イノウエハルカ", "タカキリョウイチ"],
    ["マカベメグミ", "コマツマユミ", "クボユウコ"],
    ["イシカワケイスケ", "ムロイアイ", "ヤマダナルミ"],
    ["ヨシダヤスシ", "フジタノゾミ", "ナカムラタクミ"],
    ["イトウユウカ", "ババジュンコ", "カワカミヒロミ"],
    ["オクムラタカヒロ", "マツナガクミコ", "ホンダヤスコ"],
    ["キタジマヒロアキ", "タカハシミチヨ", "イナガキユカリ"]
  ];

  SEAT_ROWS = 10;
  SEAT_COLS = 3;
  showSeatPopup = false;

  seats = signal<SeatInfo[][]>(this.createSeatInfoArray(this.loadSeatsName()));
  selectedSeat: SeatInfo | null = null;
  tempName: string = '';

  @Input() isLogin!: boolean;

  constructor(private gameState: GameStateService) { }

  ngOnInit(): void {
    this.sub = this.gameState.externalChange$.subscribe((key) => {
      if (!key || key === STORAGE_KEYS.SEATS) {
        this.seats.set(this.createSeatInfoArray(this.loadSeatsName()));
      }
    });
  }

  private loadSeatsName(): string[][] {
    const stored = localStorage.getItem('seats');
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        localStorage.setItem('seats', JSON.stringify(this.random30Names));
        return this.random30Names.map(row => [...row]);
      }
    } else {
      localStorage.setItem('seats', JSON.stringify(this.random30Names));
      return this.random30Names.map(row => [...row]);
    }
  }

  selectSeat(seat: SeatInfo) {
    if (this.isLogin) {
      this.selectedSeat = seat;
      this.tempName = seat.name ?? '';
      this.showSeatPopup = true;
    }
  }

  cancelSelection() {
    this.selectedSeat = null;
    this.tempName = '';
  }

  isSelected(seat: SeatInfo): boolean {
    return this.selectedSeat === seat;
  }

  get playerName(): string {
    const name = this.gameState.loadCharacter()?.name?.trim();
    return name && name.length > 0 ? name : 'あなた';
  }

  isExplorerSeat(seat: SeatInfo | null): boolean {
    if (!seat) return false;
    return seat.row === EXPLORER_SEAT_POS.row && seat.col === EXPLORER_SEAT_POS.col;
  }

  onSeatSave(updateSeatInfo: SeatInfo) {
    if (this.selectedSeat) {
      this.selectedSeat.name = updateSeatInfo.name ?? '';
    }
    this.showSeatPopup = false;
    this.saveDatabase();
  }

  saveDatabase() {
    const nameMatrix = this.seats().map(row => row.map(seat => seat.name ?? ''));
    localStorage.setItem('seats', JSON.stringify(nameMatrix));
    this.gameState.evaluateAndSyncSeats(nameMatrix);
    const saveMinutes = this.gameState.getCalmStatus().consoleSaveMinutes;
    this.gameState.advanceSaTimer(saveMinutes);
  }

  onSeatCancel() {
    this.showSeatPopup = false;
  }

  createSeatInfoArray(nameArray: string[][]): SeatInfo[][] {
    const seatInfoArray: SeatInfo[][] = [];
    for (let row = 0; row < this.SEAT_ROWS; row++) {
      const seatRow: SeatInfo[] = [];
      for (let col = 0; col < this.SEAT_COLS; col++) {
        seatRow.push({ row, col, name: nameArray[row]?.[col] ?? '' });
      }
      seatInfoArray.push(seatRow);
    }
    return seatInfoArray;
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }
}
