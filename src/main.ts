import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';

import { provideRouter } from '@angular/router';

// ★ ルーティングファイルをインポート
import { routes } from './app/app.routes'; 
import { provideHttpClient } from '@angular/common/http';
import { provideMarkdown } from 'ngx-markdown';

bootstrapApplication(App, {
  providers: [
    provideRouter(routes), // ★ ルーティング設定をプロバイダーに追加
    provideHttpClient(),
    provideMarkdown()
  ],
}).catch(err => console.error(err));