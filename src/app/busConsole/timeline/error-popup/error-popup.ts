import { CommonModule } from '@angular/common';
import { Component, Input, Output, EventEmitter } from '@angular/core';

@Component({
  selector: 'app-error-popup',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './error-popup.html',
  styleUrls: ['./error-popup.css']
})
export class ErrorPopup {
  @Input() message: string | null = null;
  @Input() type: 'error' | 'ok' | null = null;
  @Output() closed = new EventEmitter<void>();

  close() {
    this.closed.emit();
  }
}
