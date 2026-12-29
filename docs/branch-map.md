# シナリオ全体分岐表・デバッグガイド

- **デバッグ用インタラクティブ画面**：開発サーバー起動中に `http://localhost:4200/debug` を開くと、全 104 シーンの検索・詳細閲覧・冷静さ増減確認・フラグ編集・ワンクリックジャンプが利用できます。
- **キャッシュ完全リセット**：`http://localhost:4200/gm-setting`（または `/debug` 右上の「全リセット」）。

---

## 1. 全体マクロフロー

```mermaid
flowchart TD
  Top["top / タイトル・主人公作成"] --> Intro["intro0〜intro1<br/>HP予約障害を確認"]
  Intro --> Center["bus_center0〜1<br/>新宿バスセンター窓口予約<br/>(任意: 窓口係員と会話)"]
  Center --> Stop0["bus_stop0〜1<br/>乗り場・着席（アプリ導入可）<br/>(任意: 乗務員と会話)"]
  Stop0 --> Tourist{"bus_stop2<br/>外国人観光客トラブル"}
  Tourist -->|"助ける + 判定成功"| NormalDelay["bus_stop3-2<br/>定刻寄り出発 23:00<br/>(loop_short = false / 休憩30分)"]
  Tourist -->|"無視 or 判定失敗"| ShortDelay["bus_stop3_wait / 3-3<br/>10分遅延出発 23:10<br/>(loop_short = true / 休憩20分)"]
  NormalDelay --> DepartShinjuku["bus_stop4〜7<br/>出発アナウンス・走行"]
  ShortDelay --> DepartShinjuku
  DepartShinjuku --> SA1["sa_arrive_1<br/>浜松SA到着 (1周目)"]
  SA1 --> Hub["sa_hub<br/>浜松SA 休憩ハブ"]

  Hub -->|"外へ出る (-5分)"| Outside["sa_outside_man / empty<br/>喫煙所の常連客と会話 (1分/回)"]
  Outside --> Hub
  Hub -->|"車内探索"| Inside["bus_inside_hub<br/>操作盤 / 運転席 / 貨物室 / 自席"]
  Inside --> Hub
  Hub -->|"深呼吸 (-5分, calm<=6)"| Breathe["sa_breathe (calm +2)"]
  Breathe --> Hub
  Hub -->|"電話 (-1分/回)"| Call["AIオペレーターみなきち"]
  Call --> Hub
  Hub -->|"途中下車 (2周目〜 or 操作盤済)"| GetOff["confirm_get_off"]
  GetOff -->|"降りる"| EndNormal["🏁 NORMAL END<br/>途中下車・翌夜のニュース"]
  Inside -->|"貨物室で装置を破壊成功"| EndDestroy["🏁 ANOTHER END<br/>運行停止・異界の回収"]
  Hub -->|"出発時刻を待つ"| Router{"sa_hub 出発分岐"}

  Router -->|"schedule_fixed == true"| EndTrue["🏁 TRUE END<br/>夜明けの和歌山へ"]
  Router -->|"loop_stage >= 5"| BadIntro["ending_bad_intro<br/>伊良湖港へ暴走"]
  BadIntro -->|"calm == 0 (狂気)"| MadnessPier["madness_bad_pier<br/>飛び降り不可"]
  MadnessPier --> EndBad["🏁 BAD END<br/>漆黒の海へ"]
  BadIntro -->|"飛び降り判定 成功"| EndSurvive["🏁 BITTER END<br/>九死に一生"]
  BadIntro -->|"飛び降り失敗 or 待機"| EndBad
  Router -->|"loop_stage 1〜4"| LoopEv["depart_1〜4<br/>周回ごとの異変・巻き戻り"]
  LoopEv -->|"本編中に calm == 0 (狂気)"| Madness["madness_collapse<br/>行動不能・暴走バスで海へ"]
  Madness --> EndBad
  LoopEv -->|"seat_registered && !memory_recovered"| Fog["memory_fog_check<br/>失敗で timer=15"]
  Fog --> NextSA["sa_arrive_2〜5"]
  LoopEv -->|"通常"| NextSA
  NextSA --> Hub
```

---

## 2. 5つのエンディング到達条件一覧

| エンディング | 区分 | 終端シーンID | 到達条件 |
|---|---|---|---|
| **夜明けの和歌山へ** | TRUE END | `ending_true_final` | 社員証(`has_id_card`)でバスコンソールへログインし、行程表を条件通りに修正・保存（`schedule_fixed = true`）して出発する。<br>※条件：①単調増加 ②浜松SA発 > 浜松SA着 ③浜松SA発→鈴鹿 ≧ 1時間45分 ④鈴鹿→和歌山 ≧ 2時間15分 ⑤和歌山着 ≦ 08:00 |
| **途中下車（翌夜のニュース）** | NORMAL END | `ending_normal_final` | 2周目以降、または操作用ディスプレイ確認済み(`checked_console`)の状態で `sa_hub` → `confirm_get_off` からバスを降りる |
| **運行停止・異界の回収** | ANOTHER END | `ending_destroy_final` | `bus_inside_hub` → 貨物室で装置発見(`cargo_check_tech`) → `cargo_destroy_confirm` → 身体能力判定(`athletics`)に成功し装置を破壊する |
| **九死に一生** | BITTER END | `ending_bad_jump_survive_final` | 5周目(`loop_stage >= 5`)に出発 → `ending_bad_intro` 通過後も `calm >= 1` を維持し、`ending_bad_choice` で飛び降り判定(`athletics -15%`)に成功する |
| **漆黒の海へ** | BAD END | `ending_bad_sink_final` | ①5周目暴走で座席にしがみつく／飛び降り判定に失敗する、または ②**本編中・暴走中に冷静さ(`calm`)が `0`（狂気）になり行動不能となる**（`madness_collapse` / `madness_bad_pier` 経由で自動直行） |

---

## 3. 冷静さ（`calm`）の仕様・増減一覧・バランス目安

### 3.1 段階ステータスと狂気（BAD END直行）ルール
初期値：バランス型 `10` ／ 観察・知識型 `11` ／ 直感・タフ型 `10`

| 冷静さ | 状態 | ダイス補正 | コンソール保存消費 | 挙動・演出 |
|---|---|---|---|---|
| 7〜11 | 平常 | なし | 3分 | 通常状態 |
| 4〜6 | **動揺** | `-10%` | 3分 | `sa_hub` に「深呼吸して気持ちを落ち着ける（5分・冷静さ+2）」が出現 |
| 1〜3 | **焦燥** | `-20%` | **5分** | 画面周辺に赤いビネット演出。次の減少で狂気の危険あり |
| **0** | **狂気** | 行動不能 | - | **自動的に BAD END へ直行**（通常シーン→`madness_collapse`→`ending_bad_sink`、`ending_bad_intro`→`madness_bad_pier`→`ending_bad_sink`）。<br>※`ending_destroy_2`（すでにバス停止後）のみ対象外で `ending_destroy_3_fail` へ進行。 |

### 3.2 全シーンの冷静さ増減一覧

| シーンID | タイトル | 冷静さ増減 | 発生タイミング・備考 |
|---|---|---|---|
| `cargo_check_tech` | 謎の装置 | 入場時 -1 | 貨物室で装置を発見した際（任意・初回のみ） |
| `memory_fog_check` | 霞む記憶 | 判定(willpower): 成功 0 / 失敗 -1 | 座席1-C登録後の次ループ入場時（任意・1回のみ） |
| `sa_arrive_2` | あり得ない時刻 | 判定(calm): 成功 0 / 失敗 -2 | 2周目浜松SA到着（睡眠ルート・初回ループ認識） |
| `sa_arrive_2_awake` | 再びの浜松SA | 判定(calm): 成功 0 / 失敗 -2 | 2周目浜松SA到着（覚醒ルート・初回ループ認識） |
| `depart_3` | 浜松SA発（危険運転） | 判定(calm): 成功 0 / 失敗 -2 | 3周目出発時の危険運転 |
| `sa_arrive_4` | 浜松SA到着 | 入場時 -1 | 4周目浜松SA到着（無条件減少） |
| `depart_4_after_dodge` | 正面衝突の瞬間 | 判定(calm): 成功 -1 / 失敗 -2 | 4周目山道トンネルでの正面衝突寸前 |
| `sa_arrive_5` | 静まり返った浜松SA | 入場時 -1 | 5周目浜松SA到着（無条件減少） |
| `ending_bad_intro` | 計画外のルート | - | 5周目伊良湖港への暴走中（0になると飛び降り不可→`madness_bad_pier`直行） |
| `ending_destroy_2` | 裂ける空間 | 判定(calm): 成功 -1 / 失敗 -3 | 貨物室破壊後の異形遭遇（※すでにバス停止済みのため狂気BAD直行の対象外） |
| `sa_breathe` | 一息つく | 入場時 +2 | 浜松SA休憩ハブで深呼吸（5分消費・`calm <= 6` で出現） |

### 3.3 周回ごとの冷静さ推移シミュレーション（初期値 `10`・深呼吸なしの場合）

| パターン | 2周目終了時 | 3周目終了時 | 4周目出発後 | 5周目到着時 | 5周目暴走判定後 | 備考 |
|---|---|---|---|---|---|---|
| **ベスト（全判定成功＋貨物室あり）** | `9` | `9` | `7` | `6` (動揺) | `6` | 余裕を持って生還・飛び降り可能 |
| **平均（半数ほど失敗＋貨物室あり）** | `7` | `7` | `4` (動揺) | `3` (焦燥) | `1`〜`3` | 終盤に焦燥演出。深呼吸1回で安定 |
| **最悪（全失敗＋貨物室＋記憶の霧失敗）** | `6` (動揺) | `4` (動揺) | `1` (焦燥) | **`0` (狂気BAD)** | - | 2〜3周目での即死はなし。4周目までに深呼吸1回すれば5周目まで耐えられる |

---

## 4. 周回（ループ）＆遅延ペナルティの仕様

| 項目 | 通常ルート (`loop_short = false`) | 遅延ルート (`loop_short = true`) |
|---|---|---|
| 新宿発 → 浜松SA着 | `23:00` → `02:45` | `23:10` → `02:55`（10分遅れ） |
| 浜松SA 初期発車時刻 | `03:15` | `03:15`（据え置き） |
| 浜松SA 初期休憩時間 | **30分** | **20分**（10分短縮） |
| 1周目→2周目遷移時の `loop_stage` | `1 → 2`（計4回探索後に5周目暴走） | `1 → 3`（2周目演出後、段階が1つ早く進む） |
| 座席表 `1-C` 登録 (`seat_registered`) | アプリ導入済みなら通知解放・残り時間マージン `+5分`。ただし次ループ入場時に**1度だけ** `memory_fog_check`（精神力判定・失敗で15分経過＆冷静さ-1）が発生 | 同左 |

---

## 5. 主要フラグ一覧

| フラグ名 | 型 | 設定される主な場所 | 参照される主な場所 |
|---|---|---|---|
| `loop_short` | boolean | `bus_stop3_wait`, `bus_stop3-2`, `bus_stop3-3` | 初期ダイヤ(`02:55着/20分休憩`), `depart_1` 遷移時の `loop_stage` 進行 |
| `loop_count` | number | `sa_arrive_1` (=1), `depart_1〜4` (+1) | HUD周回数表示、`memory_fog_check` の難易度補正(`-10% × loop_count`) |
| `loop_stage` | number | `sa_arrive_1` (=1), `depart_1〜4` (2〜5) | `depart_router` の分岐、`sa_outside_empty`(>=5)、`confirm_get_off`(>=2) |
| `loop_realized` | boolean | `sa_arrive_2`, `depart_1_awake_reveal`, `memory_fog_fail` 等 | HUD周回数バッジ表示、NPC会話・電話チップ解放 |
| `in_sa_break` | boolean | `sa_arrive_1〜5` (true), 出発・破壊・狂気時 (false) | HUD休憩タイマー表示、会話の1分経過判定 |
| `timer` | number | 各探索・会話・コンソール保存で加算、到着時 `0` リセット | 残り時間・現在時刻表示、行動可能条件(`effective_rem`) |
| `has_id_card` | boolean | `driver_seat_ok`, `depart_4_after_dodge` | バスコンソールICカードログイン、入手ポップアップ |
| `installed_app` | boolean | `bus_stop1-1`, `bus_seat_check` | スマホ「アプリ」タブ解放、`seat_registered` と併用で通知＆+5分猶予 |
| `seat_registered` | boolean | バスコンソール座席表 `1-C` 登録 | アプリの運行状況・通知解放、`memory_fog_check` トリガー |
| `checked_console` | boolean | `bus_console_scene` | `confirm_get_off` 解放、NPC会話チップ解放 |
| `checked_cargo` | boolean | `cargo_check_tech` | `cargo_destroy_confirm` 解放、NPC会話チップ解放 |
| `route_updated` | boolean | `sa_arrive_5`, `depart_4_after_dodge` | バスコンソール「全ルート確認」が伊良湖港ルートへ変化 |
| `schedule_fixed` | boolean | バスコンソール行程表保存（条件達成時） | `depart_router` → `ending_true` 分岐 |

---

## 6. 全 104 シーン分岐・遷移一覧表

| シーンID | タイトル | 入場時効果 (`onEnter`) | 冷静さ増減 | 判定・選択肢・遷移先 | エンディング |
|---|---|---|---|---|---|
| `top` | 高速バス 22:45発 和歌山行き | - | - | `intro0`<br>`how_to_play` | - |
| `how_to_play` | 遊び方・ロールプレイのヒント | - | - | `top` | - |
| `intro0` | 導入 | - | - | `intro1` | - |
| `intro1` | 導入 | - | - | 📱`nanki-home`<br>`bus_center0` [tried_home] | - |
| `bus_center0` | 新宿バスセンター | - | - | `bus_center1` | - |
| `bus_center1` | 新宿バスセンター | booked_ticket=true, heard_delay=true | - | `bus_center_chat`<br>`bus_stop0` | - |
| `bus_stop0` | バス乗り場 | - | - | `bus_stop1-1`<br>`bus_stop1-2`<br>`bus_stop_staff_chat` [!staff_chat_done] | - |
| `bus_stop1-1` | バス座席 | - | - | `bus_stop2`<br>`bus_stop2` | - |
| `bus_stop1-2` | 車内の様子 | - | - | `bus_stop2` | - |
| `bus_stop2` | 出発時刻 | - | - | `bus_stop3-1`<br>`bus_stop3_wait` | - |
| `bus_stop3_wait` | 出発の遅れ | loop_short=true | - | `bus_stop4` | - |
| `bus_stop3-1` | 乗り場のトラブル | - | - | 🎲knowledge 成功→`bus_stop3-2` / 失敗→`bus_stop3-3` | - |
| `bus_stop3-2` | 誤乗の案内 | loop_short=false, helped_tourists=true | - | `bus_stop4` | - |
| `bus_stop3-3` | すれ違い | loop_short=true | - | `bus_stop4` | - |
| `bus_stop4` | 出発アナウンス | - | - | 🎲knowledge 成功→`bus_stop6-1` / 失敗→`bus_stop6-2` | - |
| `bus_stop6-1` | 出発 | - | - | `bus_stop7` | - |
| `bus_stop6-2` | 出発 | - | - | `bus_stop7` | - |
| `bus_stop7` | 夜行バスの走行 | - | - | `sa_arrive_1` | - |
| `sa_arrive_1` | 浜松SA到着 | loop_count=1, loop_stage=1, timer=0, in_sa_break=true, talked_man_this_loop=false | - | `sa_hub` | - |
| `memory_fog_check` | 霞む記憶 | - | 判定(willpower): 成功 0 / 失敗 -1 | 🎲willpower 成功→`memory_fog_ok` / 失敗→`memory_fog_fail` | - |
| `memory_fog_ok` | 記憶の回復 | memory_recovered=true | - | 分岐(loop_count==2:`sa_arrive_2` / loop_stage==2:`sa_arrive_2` / loop_stage==3:`sa_arrive_3` / loop_stage==4:`sa_arrive_4` / 他:`sa_arrive_5`) | - |
| `memory_fog_fail` | 失われた時間 | timer=15, in_sa_break=true, talked_man_this_loop=false, loop_realized=true | - | `sa_hub` | - |
| `sa_arrive_2` | あり得ない時刻 | timer=0, in_sa_break=true, talked_man_this_loop=false, loop_realized=true | 判定(calm): 成功 0 / 失敗 -2 | 🎲calm 成功→`sa_arrive_2_calm` / 失敗→`sa_arrive_2_panic` | - |
| `sa_arrive_2_calm` | 異常な繰り返し | - | - | `sa_hub` | - |
| `sa_arrive_2_panic` | 動揺 | - | - | `sa_outside_man` | - |
| `sa_arrive_3` | 浜松SA到着 | loop_stage=3, timer=0, in_sa_break=true, talked_man_this_loop=false, loop_realized=true | - | 🎲observation 成功→`sa_arrive_3_notice` / 失敗→`sa_hub` | - |
| `sa_arrive_3_notice` | 減っていく降車客 | noticed_fewer=true | - | `sa_hub` | - |
| `sa_arrive_4` | 浜松SA到着 | timer=0, in_sa_break=true, talked_man_this_loop=false, loop_realized=true, 冷静さ-1 | 入場時 -1 | `sa_hub` | - |
| `sa_arrive_5` | 静まり返った浜松SA | timer=0, in_sa_break=true, talked_man_this_loop=false, route_updated=true, loop_realized=true, 冷静さ-1 | 入場時 -1 | `sa_hub` | - |
| `sa_hub` | 浜松サービスエリア（休憩時間） | - | - | 分岐(loop_stage>=5:`sa_outside_empty` / 他:`sa_outside_intro`) (-5分)<br>`bus_inside_hub`<br>`sa_breathe` [calm_val<=6]<br>📱`nanki-call`<br>分岐(schedule_fixed:`ending_true` / loop_stage>=5:`ending_bad_intro` / loop_stage==1:`depart_1` / loop_stage==2:`depart_2` / loop_stage==3:`depart_3` / 他:`depart_4`)<br>`confirm_get_off` [(loop_stage>=2 \|\| checked_console)] | - |
| `sa_outside_empty` | 無人の喫煙所 | - | - | `sa_traffic_board`<br>`sa_hub` | - |
| `sa_traffic_board` | 道路交通情報板 | - | - | 分岐(loop_stage>=5:`sa_outside_empty` / 他:`sa_outside_intro`)<br>`sa_hub` | - |
| `sa_outside_intro` | コンビニ横の喫煙所 | - | - | `sa_outside_man` [!talked_man_this_loop]<br>`sa_outside_man` [talked_man_this_loop]<br>`sa_traffic_board`<br>`sa_hub` | - |
| `sa_outside_man` | 喫煙所の常連客との会話 | met_sa_man=true, talked_man_this_loop=true | - | 💬喫煙所の常連客 終了→`sa_hub` | - |
| `bus_inside_hub` | バス内部の探索 | - | - | `bus_console_scene` (-5分)<br>`driver_seat_check` [!has_id_card]<br>`cargo_check_spot` [!checked_cargo]<br>`cargo_destroy_confirm` [checked_cargo]<br>`bus_seat_check` [!installed_app]<br>`sa_hub` | - |
| `bus_console_scene` | 操作用ディスプレイ | checked_console=true | - | 📱`bus-console`<br>`console_analyze_check` [(opened_bus_console && !noticed_schedule_bug && calm_val>=1)]<br>`bus_inside_hub`<br>`sa_hub` | - |
| `console_analyze_check` | 運行スケジュールの確認 | timer+=5 | - | 🎲knowledge 成功→`console_analyze_ok` / 失敗→`console_analyze_fail` | - |
| `console_analyze_ok` | 不自然な行程表 | noticed_schedule_bug=true | - | `bus_console_scene` | - |
| `console_analyze_fail` | 行程表の確認 | - | - | `bus_console_scene` | - |
| `driver_seat_check` | 無人の運転席 | timer+=10 | - | 🎲observation 成功→`driver_seat_ok` / 失敗→`driver_seat_fail` | - |
| `driver_seat_ok` | 落ちていた社員証 | - | - | `bus_inside_hub` | - |
| `driver_seat_fail` | 見つからず | - | - | `bus_inside_hub` | - |
| `cargo_check_spot` | バスの貨物室 | visited_cargo=true, timer+=10 | - | 🎲observation 成功→`cargo_check_tech` / 失敗→`cargo_check_fail` | - |
| `cargo_check_tech` | 謎の装置 | 冷静さ-1 | 入場時 -1 | 🎲knowledge 成功→`cargo_tech_ok` / 失敗→`cargo_tech_fail` | - |
| `cargo_tech_ok` | 走行用ではない装置 | checked_cargo=true | - | `cargo_destroy_confirm`<br>`bus_inside_hub` | - |
| `cargo_tech_fail` | 正体不明の機械 | checked_cargo=true | - | `cargo_destroy_confirm`<br>`bus_inside_hub` | - |
| `cargo_check_fail` | 貨物室 | - | - | `bus_inside_hub` | - |
| `confirm_get_off` | 途中下車の確認 | - | - | `ending_normal`<br>`sa_hub` | - |
| `depart_1` | 浜松SA発 | - | - | `depart_1_stay_awake_check`<br>`depart_1_sleep` | - |
| `depart_1_stay_awake_check` | 眠気との戦い | - | - | 🎲willpower 成功→`depart_1_awake_spot` / 失敗→`depart_1_sleep` | - |
| `depart_1_awake_spot` | 長いトンネル | - | - | 🎲observation 成功→`depart_1_awake_reveal` / 失敗→`depart_1_sleep` | - |
| `depart_1_awake_reveal` | あり得ない標識 | saw_loop_mechanism=true, loop_realized=true | - | 分岐((seat_registered && !memory_recovered):`memory_fog_check` / 他:`sa_arrive_2_awake`) [!loop_short]<br>分岐((seat_registered && !memory_recovered):`memory_fog_check` / 他:`sa_arrive_2_awake`) [loop_short] | - |
| `depart_1_sleep` | 深い眠り | - | - | 分岐((seat_registered && !memory_recovered):`memory_fog_check` / 他:`loop_first_wake`) [!loop_short]<br>分岐((seat_registered && !memory_recovered):`memory_fog_check` / 他:`loop_first_wake`) [loop_short] | - |
| `depart_2` | 浜松SA発（加速するバス） | loop_stage=3, loop_count+=1 | - | 分岐((seat_registered && !memory_recovered):`memory_fog_check` / 他:`sa_arrive_3`) | - |
| `depart_3` | 浜松SA発（危険運転） | loop_stage=4, loop_count+=1 | 判定(calm): 成功 0 / 失敗 -2 | 🎲calm 成功→`depart_3_next` / 失敗→`depart_3_next` | - |
| `depart_3_next` | 闇の向こう | - | - | 分岐((seat_registered && !memory_recovered):`memory_fog_check` / 他:`sa_arrive_4`) | - |
| `depart_4` | 浜松SA発（山道への暴走） | - | - | 🎲athletics 成功→`depart_4_after_dodge` / 失敗→`depart_4_hit` | - |
| `depart_4_hit` | 衝撃 | - | - | `depart_4_after_dodge` | - |
| `depart_4_after_dodge` | 正面衝突の瞬間 | loop_stage=5, route_updated=true, loop_count+=1 | 判定(calm): 成功 -1 / 失敗 -2 | 🎲calm 成功→`depart_4_end` / 失敗→`depart_4_end` | - |
| `depart_4_end` | 再びの高速道路 | - | - | 分岐((seat_registered && !memory_recovered):`memory_fog_check` / 他:`sa_arrive_5`) | - |
| `ending_true` | 静かな発車 | - | - | `ending_true_2` | - |
| `ending_true_2` | 夜明けの目覚め | - | - | `ending_true_3` | - |
| `ending_true_3` | 朝の和歌山駅前 | - | - | `ending_true_final` | - |
| `ending_true_final` | 夜明けの和歌山へ | - | - | 🏁 終端 | TRUE |
| `ending_normal` | 走り去るテールランプ | - | - | `ending_normal_2` | - |
| `ending_normal_2` | 届かなかった朝8時 | - | - | `ending_normal_final` | - |
| `ending_normal_final` | 翌夜のニュース | - | - | 🏁 終端 | NORMAL |
| `ending_bad_intro` | 計画外のルート | - | - | 🎲knowledge 成功→`ending_bad_deduce_ok` / 失敗→`ending_bad_deduce_fail` | - |
| `ending_bad_deduce_ok` | 行き止まりの予感 | - | - | `ending_bad_early_jump_check`<br>`ending_bad_approach` | - |
| `ending_bad_early_jump_check` | 路肩への脱出 | - | - | 🎲athletics 成功→`ending_bad_early_survive` / 失敗→`ending_bad_early_jump_fail` | - |
| `ending_bad_early_survive` | 夜の路肩で | - | - | `ending_bad_jump_survive_final` | - |
| `ending_bad_early_jump_fail` | 逃した好機 | - | - | `ending_bad_approach` | - |
| `ending_bad_deduce_fail` | 見知らぬ闇へ | - | - | `ending_bad_approach` | - |
| `ending_bad_approach` | 途切れた道の先 | - | 判定(calm): 成功 0 / 失敗 -2 | 🎲calm 成功→`ending_bad_choice` / 失敗→`ending_bad_choice` | - |
| `ending_bad_choice` | 伊良湖港の桟橋 | - | - | `ending_bad_jump_check`<br>`ending_bad_sink` | - |
| `ending_bad_jump_check` | 決死の飛び降り | - | - | 🎲athletics 成功→`ending_bad_jump_survive` / 失敗→`ending_bad_sink` | - |
| `ending_bad_jump_survive` | 桟橋の上へ | - | - | `ending_bad_jump_survive_2` | - |
| `ending_bad_jump_survive_2` | 呑み込まれる車体 | - | - | `ending_bad_jump_survive_final` | - |
| `ending_bad_jump_survive_final` | 九死に一生 | - | - | 🏁 終端 | BITTER END — 九死に一生 |
| `ending_bad_sink` | 海への突入 | - | - | `ending_bad_sink_2` | - |
| `ending_bad_sink_2` | 沈みゆく暗黒 | - | - | `ending_bad_sink_final` | - |
| `ending_bad_sink_final` | 漆黒の海へ | - | - | 🏁 終端 | BAD |
| `loop_first_wake` | 減速の気配 | - | - | `sa_arrive_2` | - |
| `sa_arrive_2_awake` | 再びの浜松SA | timer=0, in_sa_break=true, talked_man_this_loop=false, loop_realized=true | 判定(calm): 成功 0 / 失敗 -2 | 🎲calm 成功→`sa_arrive_2_calm` / 失敗→`sa_arrive_2_panic` | - |
| `sa_breathe` | 一息つく | timer+=5, 冷静さ+2 | 入場時 +2 | `sa_hub` | - |
| `bus_center_chat` | 窓口係員との会話 | - | - | 💬窓口係員 終了→`bus_stop0` | - |
| `bus_stop_staff_chat` | 乗務員との会話 | - | - | 💬乗務員 終了→`bus_stop0` | - |
| `bus_seat_check` | 自席（1-C）のまわり | timer+=5 | - | `bus_inside_hub`<br>`bus_inside_hub` | - |
| `cargo_destroy_confirm` | 装置の破壊 | - | - | `cargo_destroy_check` (-5分)<br>`bus_inside_hub` | - |
| `cargo_destroy_check` | 中枢部への一撃 | - | - | 🎲athletics 成功→`ending_destroy_1` / 失敗→`cargo_destroy_fail` | - |
| `cargo_destroy_fail` | 頑丈な筐体 | - | - | `cargo_destroy_check` (-5分)<br>`bus_inside_hub` | - |
| `ending_destroy_1` | 沈黙する車体 | in_sa_break=false | - | `ending_destroy_2` | - |
| `ending_destroy_2` | 裂ける空間 | - | 判定(calm): 成功 -1 / 失敗 -3 | 🎲calm 成功→`ending_destroy_3_ok` / 失敗→`ending_destroy_3_fail` | - |
| `ending_destroy_3_ok` | 淡々とした回収 | - | - | `ending_destroy_final` | - |
| `ending_destroy_3_fail` | 凍りつく意識 | - | - | `ending_destroy_final` | - |
| `ending_destroy_final` | 動かないバスと、裂け目の記憶 | - | - | 🏁 終端 | ANOTHER END — 運行停止・異界の回収 |
| `madness_collapse` | 崩れ落ちる理性 | in_sa_break=false | - | `ending_bad_sink` | - |
| `madness_bad_pier` | 凍りつく理性 | in_sa_break=false | - | `ending_bad_sink` | - |
| `ending_flirt_clerk` | 夢中になりすぎた代償 | - | - | `ending_flirt_clerk_2` | - |
| `ending_flirt_clerk_2` | 空っぽの乗り場 | - | - | `ending_flirt_clerk_final` | - |
| `ending_flirt_clerk_final` | 思わぬ命拾い？ | - | - | 🏁 終端 | NORMAL END — 恋は盲目（乗り遅れ） |
| `ending_flirt_man` | 響き渡る通報 | in_sa_break=false | - | `ending_flirt_man_2` | - |
| `ending_flirt_man_2` | 置いていかれた夜 | - | - | `ending_flirt_man_final` | - |
| `ending_flirt_man_final` | 事情聴取の果てに | - | - | 🏁 終端 | NORMAL END — 事情聴取の果てに |
