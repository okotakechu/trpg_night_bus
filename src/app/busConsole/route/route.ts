import { CommonModule } from '@angular/common';
import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { GameStateService, STORAGE_KEYS } from '../../services/game-state.service';

@Component({
  selector: 'app-route',
  imports: [CommonModule],
  templateUrl: './route.html',
  styleUrl: './route.css'
})
export class Route implements OnInit, OnDestroy {
  @Input() embedded: boolean = false;
  private sub?: Subscription;
  routeUpdate: boolean = false;

  constructor(private gameState: GameStateService) {}

  async ngOnInit() {
    await this.checkRouteUpdate();

    this.sub = this.gameState.externalChange$.subscribe((key) => {
      if (!key || key === STORAGE_KEYS.ROUTE_UPDATE || key === STORAGE_KEYS.FLAGS) {
        this.checkRouteUpdate();
      }
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  async checkRouteUpdate(): Promise<void> {
    const flags = this.gameState.loadFlags();
    if (this.embedded) {
      this.routeUpdate = flags['route_updated'] === true;
      return;
    }
    if (flags['route_updated'] === true) {
      this.routeUpdate = true;
      return;
    }
    const stored = localStorage.getItem(STORAGE_KEYS.ROUTE_UPDATE);
    if (stored) {
      try {
        this.routeUpdate = JSON.parse(stored) === true;
      } catch {
        this.routeUpdate = false;
      }
    } else {
      this.routeUpdate = false;
    }
  }
}
