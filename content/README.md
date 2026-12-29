# コンテンツ・文章管理ガイド（案C：ハイブリッド運用）

『高速バス 22:45発 和歌山行き』のゲーム内文章・セリフ・キーワードを、**JSONを直接触らずに安全に推敲・管理する** ためのフォルダです。

---

## 1. 管理ファイル一覧（どこに何の文章があるか）

| 対象 | 編集用ファイル | おすすめ編集ツール | 反映先 |
|---|---|---|---|
| **① 本編シナリオ**（全104シーンのタイトル・本文・選択肢・RP問いかけ・判定名） | `content/scenario-script.md` | **Google ドキュメント** / テキストエディタ | `public/scenario/scenario.json` |
| **② NPC会話・キーワード**（4キャラ・79話題・93返答・789語） | `content/npc-dialogues.csv` | **Google スプレッドシート** / Excel | `public/scenario/npc-topics.json` |
| **③ ホームページお知らせ** | `public/news/systemError.md`<br>`public/news/questionnaire.md`<br>`public/news/autonomousDrive.md` | そのままMarkdown編集 | 直接読み込み |
| **④ クレジット・ライセンス** | `public/licenses.md`（管理控え：`docs/licenses.md`） | そのままMarkdown編集 | 直接読み込み |
| **⑤ UI固定文言** | `src/app/scenario-player/scenario-player.html`（ルール等）<br>`src/app/homepage/top/top.html`（HPトップ） | エディタ | アプリ本体 |

---

## 2. 編集時のルール（壊れないコツ）

### 本編台本（`content/scenario-script.md` / Google ドキュメント）
- `=== [シーンID] ===`、`タイトル:`、`[本文]`、`[選択肢1]` などの **見出し・タグ行は消さず**、中の文章だけを書き換えてください。
- 差し込み変数（`{{name}}`, `{{reason}}`, `{{arrival_time}}`, `{{departure_time}}`, `{{wakayama_time}}`, `{{pre_sa_time}}`, `{{break_minutes}}`）はそのまま残してください。
- 分岐先・フラグ・背景画像などのゲームロジックは JSON 側に保持されるため、文章を書き換えても壊れません。

### NPC会話表（`content/npc-dialogues.csv` / Google スプレッドシート）
- 編集してよい列：**`chip_label`**（チップ名・空欄でチップ非表示）、**`display_word`**（話題名）、**`keywords`**（`|` 区切りの反応ワード）、**`reply`**（返答セリフ・セル内改行OK）。
- **`npc_id` / `row_type` / `key` / `response_index`** 列は紐付けキーのため変更しないでください。
- キーワードを同じNPC内の別話題と重複させても、反映時の自動テスト（`npm run test:scenario`）が即座に検出して教えてくれます。

---

## 3. 反映コマンド（ローカル運用）

```bash
# ローカルの content/ を編集したあと JSON へ反映＆自動テスト
npm run content:import

# JSON 側の最新状態から content/ を再生成したいとき
npm run content:export

# Google ドキュメント＆スプレッドシートから最新を取得 → JSON反映 → 自動テスト
npm run content:sync
```

### ローカルから Google Docs / Sheets を同期する設定
プロジェクト直下に `.env.content`（Git管理外）を作成し、2つのURLを貼るだけで `npm run content:sync` が動きます（通常の編集URLでも自動でエクスポートURLへ変換されます）。

```env
GOOGLE_DOC_SCENARIO_URL=https://docs.google.com/document/d/＜ドキュメントID＞/edit
GOOGLE_SHEET_NPC_URL=https://docs.google.com/spreadsheets/d/＜スプレッドシートID＞/edit#gid=0
```

> ※ Docs / Sheets の共有設定は「リンクを知っている全員が閲覧可」にしてください（URL自体は `.env.content` や GitHub Secrets に秘匿するため外部には公開されません）。

---

## 4. トリガーでの自動反映（GitHub Actions ＋ 任意でGASボタン）

1. GitHub リポジトリの **Settings → Secrets and variables → Actions** に以下2つを登録します：
   - `GOOGLE_DOC_SCENARIO_URL`（本編台本 Google ドキュメントのURL）
   - `GOOGLE_SHEET_NPC_URL`（NPC会話 Google スプレッドシートのURL）
2. 反映したいタイミングで **いずれか** を実行します：
   - **方法A（GitHub画面から1クリック）**：GitHub の **Actions → `Sync Content from Google Docs & Sheets` → `Run workflow`** を押す。
   - **方法B（Google Docs / Sheets 上から1クリック）**：[scripts/gas-trigger.gs](../scripts/gas-trigger.gs) を Google ドキュメント／スプレッドシートの「拡張機能 → Apps Script」に貼り付けると、上部メニューに **`🚌 ゲーム反映` → `🚀 シナリオ／会話をWebへ反映`** ボタンが追加されます。
3. ワークフローが自動取得 → JSON反映 → **全整合性テスト（`npm run test:scenario`）** → 本番ビルド検証を実行し、すべて合格した場合のみ自動でコミット＆反映されます（エラーがあれば反映を中止するため、本番サイトが壊れません）。
