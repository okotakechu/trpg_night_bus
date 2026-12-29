# 高速バス 22:45発 和歌山行き（Webゲームブック）

完全自動運転の夜行高速バスを舞台にした、1人用ロールプレイ・ミステリー Webゲームブック（Angular 19）。

## 主なコマンド

```bash
# 開発サーバー起動 (http://localhost:4200/)
npm start

# 本番ビルド
npm run build

# 全自動テスト実行（シナリオ整合性 + Angular単体テスト + 型チェック）
npm run test:all

# コンテンツ管理（Googleドキュメント / スプレッドシート同期）
npm run content:export   # JSON → content/ へ書き出し
npm run content:import   # content/ → JSON へ反映＋整合性テスト
npm run content:sync     # Google Drive から取得 → 反映＋テスト
```

## 主なディレクトリ構成

- `src/app/scenario-player/` — ゲームブック本編プレイヤー
- `src/app/busConsole/` — 車内運行管理ディスプレイ（スケジュール・ルート・座席表・ICカード認証）
- `src/app/homepage/` — 南紀交通ホームページ
- `src/app/nanki-app/` — 南紀交通アプリ
- `src/app/nanki-call/` — 南紀交通 電話問い合わせ（AIオペレーター）
- `src/app/debug-map/` — 開発・デバッグ用シーンマップ（`/debug`）
- `src/app/services/` — 状態管理・NPC会話・Web Audio BGM/SE
- `public/scenario/` — シナリオJSON・NPC会話JSON・背景/立ち絵画像
- `content/` & `scripts/` — Googleドキュメント／スプレッドシート連携用の台本・CSV・同期スクリプト（詳細は [content/README.md](content/README.md)）
- `tests/` — シナリオ分岐・ポリシー・整合性自動テスト
- `docs/` — 分岐マップ・テスト計画・公開チェックリスト・情報開示ポリシー
