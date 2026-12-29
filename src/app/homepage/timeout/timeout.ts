import { Component, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-timeout',
  imports: [CommonModule, RouterModule],
  standalone: true,
  templateUrl: './timeout.html',
  styleUrls: ['./timeout.css', '../homepage.css']
})
export class Timeout {
  @Output() moveToTop = new EventEmitter<void>();

  goHome() {
    this.moveToTop.emit();
  }
}
