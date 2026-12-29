import { CommonModule } from '@angular/common';
import { Component, Input, Output, EventEmitter } from '@angular/core';

@Component({
  selector: 'app-login-popup',
  imports: [CommonModule],
  templateUrl: './login-popup.html',
  styleUrl: './login-popup.css'
})
export class LoginPopup {
  @Input() message: string | null = null;
  @Input() type: 'error' | 'login' | 'logout' | 'info' | null = null;
  @Output() closed = new EventEmitter<void>();

  close() {
    this.closed.emit();
  }
}
