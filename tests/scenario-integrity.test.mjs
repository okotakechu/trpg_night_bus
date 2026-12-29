import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

const scenario = JSON.parse(
  fs.readFileSync(path.join(publicDir, 'scenario', 'scenario.json'), 'utf8')
);
const npcTopics = JSON.parse(
  fs.readFileSync(path.join(publicDir, 'scenario', 'npc-topics.json'), 'utf8')
);

const passages = scenario.passages;
const passageIds = Object.keys(passages);

function collectOutgoingIds(p) {
  const out = [];
  for (const c of p.choices || []) {
    if (c.next) out.push(c.next);
    for (const b of c.nextByCondition || []) {
      if (b.next) out.push(b.next);
    }
  }
  if (p.check) {
    if (p.check.successNext) out.push(p.check.successNext);
    if (p.check.failNext) out.push(p.check.failNext);
  }
  if (p.chat) {
    if (p.chat.returnNext) out.push(p.chat.returnNext);
    if (p.chat.flirtEndNext) out.push(p.chat.flirtEndNext);
  }
  return out;
}

describe('A. シナリオデータ整合性・全分岐到達性', () => {
  it('A-1: 開始ノード(top)が存在し、全パッセージのidキーが一致している', () => {
    assert.equal(scenario.start, 'top');
    assert.ok(passages[scenario.start], 'start passage must exist');
    for (const [key, p] of Object.entries(passages)) {
      assert.equal(p.id, key, `passage key ${key} must match p.id ${p.id}`);
    }
  });

  it('A-2: すべての遷移先IDが実在するパッセージを指している', () => {
    for (const [id, p] of Object.entries(passages)) {
      for (const target of collectOutgoingIds(p)) {
        assert.ok(passages[target], `${id} -> missing target passage "${target}"`);
      }
    }
  });

  it('A-3: topから全パッセージへ到達可能（狂気強制遷移含む）で、非エンディングの行き止まりがない', () => {
    const visited = new Set();
    const queue = [scenario.start];
    // 冷静さ0・桟橋飛び降り成功時の体力0によるシステム強制遷移先も到達ルートに含める
    const systemForcedTargets = [
      'madness_collapse',
      'madness_bad_pier',
      'hp_zero_pier_check',
    ];
    for (const id of systemForcedTargets) {
      if (passages[id]) queue.push(id);
    }

    while (queue.length > 0) {
      const cur = queue.shift();
      if (visited.has(cur)) continue;
      visited.add(cur);
      const p = passages[cur];
      for (const next of collectOutgoingIds(p)) {
        if (!visited.has(next)) queue.push(next);
      }
    }

    const unreachable = passageIds.filter((id) => !visited.has(id));
    assert.deepEqual(unreachable, [], `Unreachable passages found: ${unreachable.join(', ')}`);

    for (const [id, p] of Object.entries(passages)) {
      if (p.endingType) continue;
      const hasWayOut =
        (p.choices && p.choices.length > 0) || Boolean(p.check) || Boolean(p.chat);
      assert.ok(hasWayOut, `Non-ending passage "${id}" has no choices, check, or chat`);
    }
  });

  it('A-4: 全7エンディングが正しく定義されている', () => {
    const expectedEndings = {
      ending_true_final: 'true',
      ending_normal_final: 'normal',
      ending_destroy_final: 'another',
      ending_bad_jump_survive_final: 'bitter',
      ending_bad_sink_final: 'bad',
      ending_bad_jump_fatal_final: 'bad',
      ending_flirt_clerk_final: 'normal',
      ending_flirt_man_final: 'normal',
    };
    for (const [id, type] of Object.entries(expectedEndings)) {
      assert.ok(passages[id], `Ending passage ${id} must exist`);
      assert.equal(passages[id].endingType, type, `${id} endingType mismatch`);
    }
  });

  it('A-5: 全パッセージの背景画像・立ち絵ファイルが public/ に実在する', () => {
    for (const [id, p] of Object.entries(passages)) {
      for (const imgPath of [p.background, p.characterImage]) {
        if (!imgPath) continue;
        const rel = imgPath.replace(/^\/+/, '');
        const full = path.join(publicDir, rel);
        assert.ok(fs.existsSync(full), `${id} references missing asset: ${imgPath}`);
      }
    }
  });

  it('A-6: テンプレート変数 {{...}} がすべて対応済みのキーのみを使用している', () => {
    const allowed = new Set([
      'name',
      'reason',
      'arrival_time',
      'pre_sa_time',
      'departure_time',
      'break_minutes',
      'wakayama_time',
    ]);
    const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
    for (const [id, p] of Object.entries(passages)) {
      const str = JSON.stringify(p);
      let m;
      while ((m = regex.exec(str)) !== null) {
        assert.ok(allowed.has(m[1]), `${id} uses unsupported template placeholder {{${m[1]}}}`);
      }
    }
  });

  it('A-7: 浜松いなさJCT分割＆知識判定による先行脱出ルートが正しく接続している', () => {
    const intro = passages.ending_bad_intro;
    assert.equal(intro.check?.stat, 'knowledge');
    assert.equal(intro.check?.successNext, 'ending_bad_deduce_ok');
    assert.equal(intro.check?.failNext, 'ending_bad_deduce_fail');
    assert.equal(passages.ending_bad_early_jump_check.check?.stat, 'athletics');
    assert.equal(passages.ending_bad_early_jump_check.check?.successNext, 'ending_bad_early_survive');
    assert.equal(passages.ending_bad_early_jump_check.check?.failNext, 'ending_bad_early_jump_fail');
    assert.equal(passages.ending_bad_early_survive.choices[0].next, 'ending_bad_jump_survive_final');
    assert.equal(passages.ending_bad_early_jump_fail.choices[0].next, 'ending_bad_approach');
  });

  it('A-8: SA道路交通情報板が外探索から到達でき、対応5地点を含んでいる', () => {
    assert.ok(passages.sa_outside_intro.choices.some((c) => c.next === 'sa_traffic_board'));
    assert.ok(passages.sa_outside_empty.choices.some((c) => c.next === 'sa_traffic_board'));
    const boardText = passages.sa_traffic_board.text;
    for (const point of ['豊田JCT', '四日市JCT', '土山IC', '草津JCT', '和歌山方面']) {
      assert.ok(boardText.includes(point), `sa_traffic_board missing "${point}"`);
    }
  });

  it('A-9: 貨物室装置破壊は3回失敗で打ち切りとなり、以降は破壊選択肢が非表示になる', () => {
    const destroyCheck = passages.cargo_destroy_check;
    assert.equal(destroyCheck.check?.failEffects?.inc?.cargo_destroy_attempts, 1);

    const failPassage = passages.cargo_destroy_fail;
    const retryChoice = failPassage.choices.find((c) => c.next === 'cargo_destroy_check');
    assert.deepEqual(retryChoice?.conditions, { lt: ['cargo_destroy_attempts', 3] });
    assert.ok(
      (failPassage.extraTexts || []).some(
        (e) =>
          JSON.stringify(e.conditions) === JSON.stringify({ gte: ['cargo_destroy_attempts', 3] }) &&
          e.text.includes('破壊することはできない')
      )
    );

    const insideChoice = passages.bus_inside_hub.choices.find((c) => c.next === 'cargo_destroy_confirm');
    assert.deepEqual(insideChoice?.conditions, {
      all: ['checked_cargo', { lt: ['cargo_destroy_attempts', 3] }],
    });
  });
});

describe('B. 情報開示ポリシー（ネタバレ防止）検証', () => {
  it('B-1: 社員証は入場時(onEnter)ではなく説明後の選択肢操作で入手する', () => {
    assert.notEqual(passages.driver_seat_ok.onEnter?.set?.has_id_card, true);
    assert.ok(
      passages.driver_seat_ok.choices.some((c) => c.setFlags?.has_id_card === true),
      'driver_seat_ok must grant has_id_card on choice click'
    );
    assert.notEqual(passages.depart_4_after_dodge.onEnter?.set?.has_id_card, true);
    assert.ok(
      passages.depart_4_end.choices.some((c) => c.setFlags?.has_id_card === true),
      'depart_4_end must grant has_id_card on choice click'
    );
  });

  it('B-2: 行程表の通過時刻確認は一度ディスプレイを操作(opened_bus_console)した後にのみ表示される', () => {
    const openChoice = passages.bus_console_scene.choices.find((c) => c.modal === 'bus-console');
    assert.equal(openChoice?.setFlags?.opened_bus_console, true);
    const analyzeChoice = passages.bus_console_scene.choices.find(
      (c) => c.next === 'console_analyze_check'
    );
    const condStr = JSON.stringify(analyzeChoice?.conditions);
    assert.ok(condStr.includes('opened_bus_console'), 'console_analyze_check must require opened_bus_console');
  });

  it('B-3: 1周目の浜松SA(sa_hub)では発車間近警告文を表示しない条件になっている', () => {
    const warning = (passages.sa_hub.extraTexts || []).find((e) =>
      e.text.includes('出発時刻')
    );
    assert.ok(warning, 'sa_hub departure warning extraText should exist');
    assert.ok(
      JSON.stringify(warning.conditions).includes('"loop_stage",2'),
      'sa_hub departure warning must require loop_stage >= 2'
    );
  });

  it('B-4: confirm_get_off に未観測結末や過剰な感情押し付け表現が含まれない', () => {
    const str = JSON.stringify(passages.confirm_get_off);
    assert.ok(!str.includes('諦めるわけにはいかない'));
    assert.ok(!str.includes('最悪の結末'));
    assert.ok(!str.includes('得体の知れない不安'));
  });
});

describe('D-3. 記憶の霧イベント分岐整合性', () => {
  it('各周回出発後の戻りで seat_registered && !memory_recovered が memory_fog_check へ分岐する', () => {
    for (const id of ['depart_1_sleep', 'depart_1_awake_reveal', 'depart_2', 'depart_3_next', 'depart_4_end']) {
      const str = JSON.stringify(passages[id].choices);
      assert.ok(str.includes('memory_fog_check'), `${id} must branch to memory_fog_check`);
      assert.ok(str.includes('seat_registered'), `${id} must check seat_registered`);
    }
  });
});

describe('F. NPC会話データ整合性（npc-topics.json）', () => {
  const normalize = (w) =>
    String(w || '')
      .trim()
      .toLowerCase()
      .replace(/[\s　・\-ー－_'"「」『』()（）?!？！。、,]/g, '');

  it('F-1: 全4NPCで登録キーワードの正規化重複（衝突）が0件である', () => {
    for (const npcId of ['clerk', 'staff_yamada', 'sa_man', 'ai_operator']) {
      const npc = npcTopics[npcId];
      assert.ok(npc && Array.isArray(npc.topics), `NPC ${npcId} must exist`);
      const seen = new Map();
      const collisions = [];
      for (const topic of npc.topics) {
        const words = new Set([topic.displayWord, ...(topic.words || [])].map(normalize).filter(Boolean));
        for (const w of words) {
          if (seen.has(w)) {
            collisions.push(`${npcId}: "${w}" in ${seen.get(w)} & ${topic.id}`);
          } else {
            seen.set(w, topic.id);
          }
        }
      }
      assert.deepEqual(collisions, [], `Keyword collisions found:\n${collisions.join('\n')}`);
    }
  });

  it('F-5: AIオペレーターの有人営業時間が9:00〜20:00で、禁止ワード(ホテル)が存在しない', () => {
    const raw = JSON.stringify(npcTopics);
    assert.ok(raw.includes('9:00〜20:00'), 'AI operator hours should be 9:00〜20:00');
    assert.ok(!raw.includes('"ホテル"'), 'Removed word "ホテル" must not reappear');
  });
});

describe('L. ライセンス・クレジット表記ファイル整合性', () => {
  it('L-1: public/licenses.md が存在し、主要ライブラリおよび権利表記を含む', () => {
    const licensePath = path.join(publicDir, 'licenses.md');
    assert.ok(fs.existsSync(licensePath), 'public/licenses.md must exist');
    const txt = fs.readFileSync(licensePath, 'utf8');
    for (const token of ['Call of Cthulhu', 'Angular', 'RxJS', 'Marked', 'ngx-markdown', 'tslib', 'MIT License', 'Apache License']) {
      assert.ok(txt.includes(token), `licenses.md missing "${token}"`);
    }
  });
});
