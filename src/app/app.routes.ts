// src/app/app.routes.ts
import { isDevMode } from '@angular/core';
import { Routes } from '@angular/router';
import { ScenarioPlayer } from './scenario-player/scenario-player';

// 本編以外は遅延読み込みにして初回バンドルを軽量化
export const routes: Routes = [
  { path: '', component: ScenarioPlayer },
  {
    path: 'debug',
    // 本番ビルドではデバッグ画面（ネタバレ・フラグ操作）を無効化しトップへリダイレクト
    canMatch: [() => isDevMode()],
    loadComponent: () => import('./debug-map/debug-map').then((m) => m.DebugMap),
  },
  {
    path: 'nanki-home',
    loadComponent: () => import('./homepage/homepage').then((m) => m.Homepage),
  },
  {
    path: 'bus-console',
    loadComponent: () => import('./busConsole/busConsole').then((m) => m.BusConsole),
  },
  { path: '**', redirectTo: '' },
];
