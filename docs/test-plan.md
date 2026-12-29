# テスト観点・検証仕様書

本ドキュメントは、『高速バス 22:45発 和歌山行き』の全ギミック・分岐・UI仕様について、**自動テストおよび手動／ブラウザ検証で確認すべき観点**をまとめたものです。今後の改修時に意図しないデグレード（先祖返り・ネタバレ漏れ・進行不能）を防ぐための基準として利用します。

---

## テストの実行方法

プロジェクトルート（`coc-night-bus/`）で以下のコマンドを実行します。

```bash
# 1. シナリオ・会話データ・アセット・情報開示ポリシーの高速整合性テスト（Node組込テストランナー・約0.2秒）
npm run test:scenario

# 2. Angular ユニットテスト（サービス・コンソール・プレイヤーのロジック検証・Headless Chrome）
npm run test:ci

# 3. すべて一括実行（データ検証 ＋ Angular単体テスト ＋ 型チェック）
npm run test:all
```

---

## テスト観点一覧

### A. シナリオデータ整合性・全分岐到達性（`tests/scenario-integrity.test.mjs`）

| ID | 観点 | 期待される動作 | 自動化 |
|---|---|---|---|
| A-1 | JSON構文・開始ノード | `public/scenario/scenario.json` が有効なJSONであり、`start`（`top`）が `passages` に存在する | ✅ Node |
| A-2 | 全遷移先リンク整合性 | 全パッセージの `choices[].next`・`nextByCondition[].next`・`check.successNext/failNext`・`chat.returnNext/flirtEndNext` がすべて実在するパッセージIDを指している | ✅ Node |
| A-3 | 到達不能・行き止まりゼロ | `top` から全パッセージが到達可能であり、`endingType` を持たない通常パッセージに行き止まり（選択肢・判定・チャットがすべて空）が存在しない | ✅ Node |
| A-4 | 全7エンディング到達性 | `TRUE` / `NORMAL` / `ANOTHER` / `BITTER` / `BAD` および隠し2種（`ending_flirt_clerk_final`, `ending_flirt_man_final`）の計7終端がすべて定義・到達可能である | ✅ Node |
| A-5 | 画像アセット実在チェック | 全パッセージの `background`・`characterImage` が `public/` 配下に実在ファイルとして存在する | ✅ Node |
| A-6 | テンプレート変数チェック | `{{...}}` プレースホルダがすべて対応済みの変数名（`name`, `reason`, `arrival_time`, `pre_sa_time`, `departure_time`, `break_minutes`, `wakayama_time`）のみを使用している | ✅ Node |
| A-7 | 浜松いなさJCT分割＆先行脱出分岐 | `ending_bad_intro` に知識判定があり、成功で `ending_bad_deduce_ok` → 路肩脱出（`ending_bad_early_jump_check`）→ 生還（`ending_bad_early_survive` → BITTER END）または失敗（`ending_bad_early_jump_fail` → `ending_bad_approach`）へ正しく接続している | ✅ Node |
| A-8 | SA道路交通情報板の接続 | `sa_outside_intro`・`sa_outside_empty` から `sa_traffic_board` へ遷移でき、掲示板に `豊田JCT`・`四日市JCT`・`土山IC`・`草津JCT`・`和歌山方面` の案内があり、元の場所および `sa_hub` へ戻れる | ✅ Node |

---

### B. 情報開示ポリシー（ネタバレ防止）検証（`tests/scenario-integrity.test.mjs` / `scenario-player.spec.ts`）

| ID | 観点 | 期待される動作 | 自動化 |
|---|---|---|---|
| B-1 | 社員証ポップアップの後出し | `driver_seat_ok`・`depart_4_after_dodge` の `onEnter` に `has_id_card: true` が設定されておらず、説明文を読んだあとの選択肢操作で付与される | ✅ Node |
| B-2 | 行程表確認の段階開示 | `bus_console_scene` の「行程表の通過時刻を確認する」は `opened_bus_console`（一度画面操作した後）を必須条件に持つ | ✅ Node |
| B-3 | 1周目SAの発車間近警告抑止 | `sa_hub` の発車間近警告 `extraTexts` は `loop_stage >= 2` を条件に持ち、1周目には表示されない | ✅ Node |
| B-4 | 途中下車確認の中立性 | `confirm_get_off` に未観測の結末や過剰な感情押し付け（「諦めるわけにはいかない」「最悪の結末」等）が含まれない | ✅ Node |
| B-5 | ネタバレなしシェア文面 | `spoilerFreeShareBody` に「体力」「冷静さ」「ループ」「イス人」「海」「転落」等のネタバレ語句を含まず、カテゴリタグのみを出力する | ✅ Unit |
| B-6 | 到達エンディングバッジの秘匿性 | 未到達メイン枠は `🔒 ???` で表示され、隠しエンド枠（`EXTRA #1 / #2`）は到達するまで一覧に表示されない | ✅ Unit |

---

### C. 運行スケジュール判定・時刻計算・バスコンソール（`game-state.service.spec.ts` / `timeline.spec.ts`）

| ID | 観点 | 期待される動作 | 自動化 |
|---|---|---|---|
| C-1 | 初期ダイヤのループ判定 | 通常（`02:45着 / 03:15発 / 04:00鈴鹿 / 07:15和歌山`）および遅延時（`02:55着 / 03:15発`）の初期ダイヤはいずれも `schedule_fixed = false` となる | ✅ Unit |
| C-2 | TRUE END 正解境界値 | `浜松発 > SA着`、`鈴鹿 - 浜松発 >= 105分`、`和歌山 - 鈴鹿 >= 135分`、`和歌山 <= 08:00` の境界値（104分NG / 105分OK、134分NG / 135分OK、08:00 OK / 08:05 NG）が厳密に判定される | ✅ Unit |
| C-3 | 出発時刻前倒し＆休憩時間連動 | 浜松SA発を `03:00` 等へ変更すると `getDepartureInfo().breakDurationMinutes` および `getRemainingBreakMinutes()` が動的に再計算される | ✅ Unit |
| C-4 | 10分遅延ルート（`loop_short`） | `loop_short = true` 時、到着 `02:55`・初期休憩 `20分` となり、`02:55` 以前の浜松SA発は `false` となる | ✅ Unit |
| C-5 | 時刻設定上限 `08:00` 制御 | `Timeline` の時プルダウンは `02時`〜`08時` のみで、`08時` 選択時は分が自動で `00分` にスナップされ、分プルダウンも `00分` のみになる | ✅ Unit |
| C-6 | 保存時の時間消費と機器UI表現 | 保存成功時は通常3分（焦燥時5分）がタイマーへ加算され、エラー時は加算されない。保存完了メッセージ・ボタン表記にゲームシステム上の所要分数は露出しない | ✅ Unit |
| C-7 | リセットボタンの戻り先 | 編集モードの「初期値に戻す」は固定定刻ではなく `gameState.getInitialStops()` へ戻る | ✅ Unit |
| C-8 | コンソール認証同期 | `has_id_card = false` ではログイン拒否、`true` で山田太郎としてログイン成功 | ✅ Unit |

---

### D. 座席登録・南紀交通アプリ・記憶の霧ギミック（`game-state.service.spec.ts` / `scenario-player.spec.ts`）

| ID | 観点 | 期待される動作 | 自動化 |
|---|---|---|---|
| D-1 | 座席 `1-C` 登録同期 | 座席表の `1-C`（row 0, col 2）に名前を入れると `seat_registered = true`、空欄にすると `false` になる | ✅ Unit |
| D-2 | アプリ発車リマインダー条件 | `installed_app` と `seat_registered` の **両方** が `true` のときのみ `hasActiveAppReminder = true`（`effective_rem` が +5分、チャット終了閾値が残り2分へ緩和）となる | ✅ Unit |
| D-3 | 記憶の霧イベント分岐 | `depart_1_sleep` / `depart_2` / `depart_3_next` / `depart_4_end` から `seat_registered && !memory_recovered` で `memory_fog_check` へ分岐する | ✅ Node |

---

### E. 冷静さペナルティ・狂気自動BAD END（`game-state.service.spec.ts` / `scenario-player.spec.ts`）

| ID | 観点 | 期待される動作 | 自動化 |
|---|---|---|---|
| E-1 | 冷静さ段階ペナルティ | `7〜10`: 通常（0% / 3分）、`4〜6`: 動揺（-10% / 3分）、`1〜3`: 焦燥（-20% / 5分）、`0`: 狂気（-30% / 5分） | ✅ Unit |
| E-2 | 判定目標値への反映 | 冷静さ判定（`stat: 'calm'`）自身にはペナルティを重複適用せず、他技能判定にのみペナルティを加算し `10〜95%` にクランプする | ✅ Unit |
| E-3 | 冷静さ0での自動狂気遷移 | 判定失敗や入場時効果で冷静さが0になると、通常シーンでは `madness_collapse`、`ending_bad_intro` / `ending_bad_approach` では `madness_bad_pier` へ強制遷移する | ✅ Unit |
| E-4 | 狂気遷移の免疫シーン | `ending_destroy_*`・他エンディング・`top`・`how_to_play` では冷静さ0でも強制遷移しない | ✅ Unit |

---

### F. NPC会話データ・自由入力・上限・隠しエンド（`tests/scenario-integrity.test.mjs` / `npc-chat.service.spec.ts`）

| ID | 観点 | 期待される動作 | 自動化 |
|---|---|---|---|
| F-1 | キーワード重複（衝突）ゼロ | 全4NPC（`clerk`, `staff_yamada`, `sa_man`, `ai_operator`）で正規化後の登録キーワード重複が 0 件である | ✅ Node |
| F-2 | 入力クレンジング＆一致精度 | 「〇〇について？」「『和歌山』は？」等の助詞・記号を除去して正しく話題にマッチし、未登録語は自然なフォールバック応答を返す | ✅ Unit |
| F-3 | 話題チップの段階追加 | `checked_cargo` で貨物室チップ、`checked_console` で操作用ディスプレイチップ、`has_id_card` で社員証チップが解放される | ✅ Unit |
| F-4 | ターン上限＆ナンパ3回分岐 | `bus_center_chat` / `bus_stop_staff_chat` は `maxTurns: 3` で終了状態になり、`clerk` / `sa_man` で累計3回のナンパ発言で隠しエンドへ強制誘導される | ✅ Unit |
| F-5 | AIオペレーターの営業時間 | `ai_operator` の有人対応時間が `9:00〜20:00` に統一されており、`ホテル` 等の不適切ワードが含まれない | ✅ Node |

---

### G. 永続化・リセット保護・時間不足UI・演出制御（`game-state.service.spec.ts` / `scenario-player.spec.ts`）

| ID | 観点 | 期待される動作 | 自動化 |
|---|---|---|---|
| G-1 | 通常リセットでの記録保護 | `resetAll(false, false)` 実行後、進行フラグ・コンソール設定は消去されるが、`ACHIEVED_ENDINGS` と `AUDIO_SETTINGS` は保持される | ✅ Unit |
| G-2 | デバッグ全リセット | `resetAll(false, true)` 実行後、`ACHIEVED_ENDINGS` を含め初期状態に完全クリアされる | ✅ Unit |
| G-3 | 時間不足グレーアウト＆連番 | `effective_rem < minEffectiveRem` の選択肢は `isChoiceTimeShort = true` で実行不可となり、ショートカット番号（1〜）は選択可能な項目のみへ連番付与される | ✅ Unit |
| G-4 | ポップアップ保留遷移 | 選択肢の `setFlags` でアイテム／アプリ入手ポップアップが開いた際、即座に遷移せず `closeItemPopup()` 呼び出し時に次シーンへ遷移する | ✅ Unit |
| G-5 | 2周目リプレイ導線 | `replayWithSameCharacter()` は同じ主人公（HP/冷静さ全快）で `intro0` へ、`replayFromHamamatsuSa()` は `sa_arrive_1`（残り30分・アイテム未所持）へ即遷移する | ✅ Unit |
| G-6 | シーン別BGMマッピング | 導入→`night_city`、通常SA→`night_bus`、3〜4周目→`loop_tension`、5周目/暴走/破壊→`crisis_horror`、TRUE→`dawn_true`、NORMAL/BITTER→`epilogue_melancholy` へ正しく対応 | ✅ Unit |

---

### H. ブラウザ実機（E2E）確認項目

| ID | 観点 | 確認ポイント |
|---|---|---|
| H-1 | タイトル・主人公設定・スマホHP | タイトル表示、主人公設定、スマホ枠内の南紀交通HP（追従ヘッダー・メニュー・時刻表・お知らせモーダル・メンテ画面）に崩れ・横はみ出しがないこと |
| H-2 | 会話UI・チップクリック・連続フォーカス | 窓口係員・常連客・AI電話でチップが確実に押せ、自由入力送信後に入力欄へ自動フォーカスが戻ること |
| H-3 | ダイスロール演出・バックログ・ルール・音量 | ダイス回転→確定→ログ1件記録、ルールモーダル表示、音量スライダー・ミュート切替がエラーなく動くこと |
| H-4 | バスコンソール全画面 | ダーク車載OS UI・IC認証・`08:00`上限編集・ルート地図の4 JCT/ICラベル重なりなし・座席1-C登録が正常動作すること |
| H-5 | `/debug` 画面レイアウト＆全リセット | 2カラム・1カラム双方でサイドバーがマップに覆い被さらず、`🗑️ 全リセット` で到達エンディング記録も消えること |
| H-6 | コンソール＆ネットワーク健全性 | 一連の操作を通じて JS コンソールエラー 0 件・HTTP 4xx/5xx ネットワーク失敗 0 件であること |
