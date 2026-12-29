/**
 * public/scenario/scenario.json および npc-topics.json から
 * 人間が編集しやすいファイル（案Cハイブリッド）を書き出すスクリプト。
 *
 * 出力先:
 *   - content/scenario-script.md   （本編シナリオ台本・Googleドキュメント対応）
 *   - content/npc-dialogues.csv    （NPC会話＆キーワード一覧・Googleスプレッドシート/Excel対応）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const scenarioPath = path.join(rootDir, 'public', 'scenario', 'scenario.json');
const npcPath = path.join(rootDir, 'public', 'scenario', 'npc-topics.json');
const contentDir = path.join(rootDir, 'content');

fs.mkdirSync(contentDir, { recursive: true });

const scenario = JSON.parse(fs.readFileSync(scenarioPath, 'utf8'));
const npcTopics = JSON.parse(fs.readFileSync(npcPath, 'utf8'));

function formatConditionNote(cond) {
  if (!cond) return '';
  if (typeof cond === 'string') return cond;
  return JSON.stringify(cond);
}

// ===== 1. 本編シナリオ台本 (content/scenario-script.md) =====
function exportScenarioScript() {
  const lines = [
    '# 『高速バス 22:45発 和歌山行き』本編シナリオ台本',
    '',
    '> このファイルは **Google ドキュメント** またはテキストエディタで編集できます。',
    '> `=== [シーンID] ===` や `タイトル:`、`[本文]`、`[選択肢1]` などの枠線・タグ行は消さず、中の文章だけを自由に書き換えてください。',
    '> 差し込み変数（`{{name}}`, `{{reason}}`, `{{arrival_time}}`, `{{departure_time}}`, `{{wakayama_time}}`, `{{pre_sa_time}}`, `{{break_minutes}}`）はそのまま残してください。',
    '',
  ];

  for (const [id, p] of Object.entries(scenario.passages)) {
    lines.push(`=== [${id}] ===`);
    lines.push(`タイトル: ${p.title ?? ''}`);
    if (p.endingLabel !== undefined) {
      lines.push(`エンディング見出し: ${p.endingLabel}`);
    }

    lines.push('[本文]');
    lines.push(p.text ?? '');

    if (Array.isArray(p.extraTexts)) {
      p.extraTexts.forEach((et, idx) => {
        const note = formatConditionNote(et.conditions);
        lines.push(`[条件追記${idx + 1}] (${note})`);
        lines.push(et.text ?? '');
      });
    }

    if (p.rpPrompt !== undefined) {
      lines.push('[RP問いかけ]');
      lines.push(p.rpPrompt);
    }

    if (p.check) {
      lines.push(`[判定ラベル] (${p.check.stat})`);
      lines.push(p.check.label ?? '');
    }

    if (Array.isArray(p.choices)) {
      p.choices.forEach((c, idx) => {
        const target = c.next || c.modal || (c.nextByCondition ? '条件分岐' : '');
        const extra = c.minEffectiveRem ? ` / 要残り${c.minEffectiveRem}分` : '';
        lines.push(`[選択肢${idx + 1}] (→ ${target}${extra})`);
        lines.push(c.text ?? '');
      });
    }

    if (p.chat) {
      if (p.chat.returnLabel !== undefined) {
        lines.push('[会話終了ボタン]');
        lines.push(p.chat.returnLabel);
      }
      if (p.chat.maxTurnsMessage !== undefined) {
        lines.push('[会話上限メッセージ]');
        lines.push(p.chat.maxTurnsMessage);
      }
      if (p.chat.flirtEndLabel !== undefined) {
        lines.push('[強制終了ボタン]');
        lines.push(p.chat.flirtEndLabel);
      }
      if (p.chat.flirtEndMessage !== undefined) {
        lines.push('[強制終了メッセージ]');
        lines.push(p.chat.flirtEndMessage);
      }
    }

    lines.push('');
  }

  const outPath = path.join(contentDir, 'scenario-script.md');
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  return { outPath, count: Object.keys(scenario.passages).length };
}

// ===== 2. NPC会話＆キーワード一覧 (content/npc-dialogues.csv) =====
const NPC_LABELS = {
  clerk: '窓口係員',
  staff_yamada: '乗り場係員（山田）',
  sa_man: '喫煙所の常連客',
  ai_operator: 'AIみなきち（深夜電話）',
};

function csvEscape(val) {
  const s = val == null ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function exportNpcCsv() {
  const header = [
    'npc_id',
    'npc_name',
    'row_type',
    'key',
    'response_index',
    'condition_note',
    'chip_label',
    'display_word',
    'keywords',
    'reply',
  ];
  const rows = [header];

  for (const [npcId, npc] of Object.entries(npcTopics)) {
    const npcName = NPC_LABELS[npcId] || npcId;

    for (const [key, text] of Object.entries(npc.openings || {})) {
      rows.push([npcId, npcName, 'opening', key, '', `挨拶(${key})`, '', '', '', text]);
    }
    for (const [key, text] of Object.entries(npc.fallback || {})) {
      rows.push([npcId, npcName, 'fallback', key, '', `未一致応答(${key})`, '', '', '', text]);
    }

    for (const topic of npc.topics || []) {
      const responses = topic.responses || [];
      responses.forEach((resp, idx) => {
        const cond = formatConditionNote(resp.condition || (idx === 0 ? topic.chipCondition : ''));
        rows.push([
          npcId,
          npcName,
          'topic',
          topic.id,
          String(idx),
          cond,
          idx === 0 ? (topic.chipLabel ?? '') : '',
          idx === 0 ? (topic.displayWord ?? '') : '',
          idx === 0 ? (topic.words || []).join(' | ') : '',
          resp.reply ?? '',
        ]);
      });
    }
  }

  // Excel で文字化けしないよう UTF-8 BOM 付きで出力
  const csv = '\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n';
  const outPath = path.join(contentDir, 'npc-dialogues.csv');
  fs.writeFileSync(outPath, csv, 'utf8');
  return { outPath, rowCount: rows.length - 1 };
}

const sRes = exportScenarioScript();
const nRes = exportNpcCsv();
console.log(`Exported scenario script: ${sRes.outPath} (${sRes.count} passages)`);
console.log(`Exported NPC dialogues CSV: ${nRes.outPath} (${nRes.rowCount} rows)`);
