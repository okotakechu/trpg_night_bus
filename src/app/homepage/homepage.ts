import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Top } from "./top/top";
import { Timeout } from './timeout/timeout';
import { GameStateService } from '../services/game-state.service';

@Component({
  selector: 'app-homepage',
  imports: [CommonModule, Top, Timeout],
  templateUrl: './homepage.html',
  styleUrl: './homepage.css'
})
export class Homepage {
  activeTab: 'home' | 'timeout' = 'home';
  pendingScrollId: string | null = null;
  isMenuOpen = false;

  constructor(private gameState: GameStateService) { }

  toggleMenu() {
    this.isMenuOpen = !this.isMenuOpen;
  }

  closeMenu() {
    this.isMenuOpen = false;
  }

  goToSection(sectionId: string) {
    this.isMenuOpen = false;
    if (this.activeTab === 'timeout') {
      this.activeTab = 'home';
      this.pendingScrollId = sectionId;
    } else {
      this.moveToSection(sectionId);
    }
  }

  moveToSection(sectionId: string) {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  moveToTimeout() {
    this.isMenuOpen = false;
    this.activeTab = 'timeout';
    this.gameState.patchFlags({ tried_home: true });
  }

  moveToTop() {
    this.isMenuOpen = false;
    this.activeTab = 'home';
  }

  onChildInit() {
    setTimeout(() => {
      if (this.pendingScrollId) {
        this.moveToSection(this.pendingScrollId);
      }
      this.pendingScrollId = null;
    }, 50);
  }
}

