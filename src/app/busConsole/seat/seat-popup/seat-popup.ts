import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';

export interface SeatInfo {
  row: number;
  col: number;
  name: string | null;
}

@Component({
  selector: 'app-seat-popup',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './seat-popup.html',
  styleUrl: './seat-popup.css'
})
export class SeatPopup {
  colLabels = ['A', 'B', 'C'];

  @Input() seat!: SeatInfo;
  @Input() playerName: string = 'あなた';
  @Input() isEditableSeat: boolean = false;
  @Output() save = new EventEmitter<SeatInfo>();
  @Output() cancel = new EventEmitter<void>();

  get isRegistered(): boolean {
    return !!(this.seat?.name && this.seat.name.trim().length > 0);
  }

  onRegisterSelf() {
    this.save.emit({ ...this.seat, name: this.playerName });
  }

  onUnregisterSelf() {
    this.save.emit({ ...this.seat, name: '' });
  }

  onCancel() {
    this.cancel.emit();
  }
}
