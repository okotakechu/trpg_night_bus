/**
 * 編集済みの content/scenario-script.md および content/npc-dialogues.csv を読み込み、
 * public/scenario/scenario.json と public/scenario/npc-topics.json の文章・キーワード部分のみを安全に更新する。
 *
 * - 分岐構造(next/conditions)・フラグ(onEnter/setFlags)・背景・効果などのロジックは一切変更しない。
 * - Googleドキュメントのエクスポート差分（BOM・CRLF・末尾空白）を吸収して堅牢にパースする。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const scenarioPath = path.join(rootDir, 'public', 'scenario', 'scenario.json');
const npcPath = path.join(rootDir, 'public', 'scenario', 'npc-topics.json');
const scriptPath = path.join(rootDir, 'content', 'scenario-script.md');
const csvPath = path.join(rootDir, 'content', 'npc-dialogues.csv');

function normalizeText(raw) {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

// ===== 1. 台本Markdown → scenario.json 反映 =====
function parseScenarioScript(raw) {
  const lines = normalizeText(raw).split('\n');
  const parsed = new Map();

  let curId = null;
  let curObj = null;
  let activeField = null;
  let buffer = [];

  const flushField = () => {
    if (!curObj || !activeField) return;
    // 末尾の余分な空行1つ（次シーン区切り）だけ除去しつつ、段落間の空行はそのまま保持
    while (buffer.length > 0 && buffer[buffer.length - 1] === '') {
      buffer.pop();
    }
    const val = buffer.join('\n').replace(/\n{3,}/g, '\n\n');
    if (activeField.kind === 'text') curObj.text = val;
    else if (activeField.kind === 'rpPrompt') curObj.rpPrompt = val;
    else if (activeField.kind === 'checkLabel') curObj.checkLabel = val;
    else if (activeField.kind === 'extraText') curObj.extraTexts[activeField.index] = val;
    else if (activeField.kind === 'choice') curObj.choices[activeField.index] = val;
    else if (activeField.kind === 'chatReturnLabel') curObj.chatReturnLabel = val;
    else if (activeField.kind === 'chatMaxTurnsMessage') curObj.chatMaxTurnsMessage = val;
    else if (activeField.kind === 'chatFlirtEndLabel') curObj.chatFlirtEndLabel = val;
    else if (activeField.kind === 'chatFlirtEndMessage') curObj.chatFlirtEndMessage = val;

    activeField = null;
    buffer = [];
  };

  for (const line of lines) {
    const sceneMatch = line.match(/^===\s*\[([^\]]+)\]\s*===\s*$/);
    if (sceneMatch) {
      flushField();
      curId = sceneMatch[1].trim();
      curObj = { extraTexts: {}, choices: {} };
      parsed.set(curId, curObj);
      continue;
    }

    if (!curObj) continue;

    // フィールド切替行（タグ行）を判定
    if (!activeField) {
      const titleMatch = line.match(/^タイトル:\s*(.*)$/);
      if (titleMatch) {
        curObj.title = titleMatch[1].trim();
        continue;
      }
      const endLabelMatch = line.match(/^エンディング見出し:\s*(.*)$/);
      if (endLabelMatch) {
        curObj.endingLabel = endLabelMatch[1].trim();
        continue;
      }
    }

    if (/^\[本文\]\s*$/.test(line)) {
      flushField();
      activeField = { kind: 'text' };
      continue;
    }
    const extraMatch = line.match(/^\[条件追記(\d+)\]/);
    if (extraMatch) {
      flushField();
      activeField = { kind: 'extraText', index: Number(extraMatch[1]) - 1 };
      continue;
    }
    if (/^\[RP問いかけ\]\s*$/.test(line)) {
      flushField();
      activeField = { kind: 'rpPrompt' };
      continue;
    }
    if (/^\[判定ラベル\]/.test(line)) {
      flushField();
      activeField = { kind: 'checkLabel' };
      continue;
    }
    const choiceMatch = line.match(/^\[選択肢(\d+)\]/);
    if (choiceMatch) {
      flushField();
      activeField = { kind: 'choice', index: Number(choiceMatch[1]) - 1 };
      continue;
    }
    if (/^\[会話終了ボタン\]\s*$/.test(line)) {
      flushField();
      activeField = { kind: 'chatReturnLabel' };
      continue;
    }
    if (/^\[会話上限メッセージ\]\s*$/.test(line)) {
      flushField();
      activeField = { kind: 'chatMaxTurnsMessage' };
      continue;
    }
    if (/^\[強制終了ボタン\]\s*$/.test(line)) {
      flushField();
      activeField = { kind: 'chatFlirtEndLabel' };
      continue;
    }
    if (/^\[強制終了メッセージ\]\s*$/.test(line)) {
      flushField();
      activeField = { kind: 'chatFlirtEndMessage' };
      continue;
    }

    if (activeField) {
      buffer.push(line);
    }
  }
  flushField();

  return parsed;
}

function importScenarioScript() {
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Missing ${scriptPath}. Run "npm run content:export" first.`);
  }
  const scenario = JSON.parse(fs.readFileSync(scenarioPath, 'utf8'));
  const parsed = parseScenarioScript(fs.readFileSync(scriptPath, 'utf8'));

  if (parsed.size === 0) {
    throw new Error('Parsed 0 passages from content/scenario-script.md. Check file format.');
  }

  let updatedFields = 0;
  for (const [id, p] of Object.entries(scenario.passages)) {
    const edited = parsed.get(id);
    if (!edited) {
      throw new Error(`Passage [${id}] is missing in content/scenario-script.md!`);
    }

    const applyStr = (obj, key, nextVal) => {
      if (nextVal !== undefined && obj[key] !== nextVal) {
        obj[key] = nextVal;
        updatedFields++;
      }
    };

    applyStr(p, 'title', edited.title);
    if (p.endingLabel !== undefined) applyStr(p, 'endingLabel', edited.endingLabel);
    applyStr(p, 'text', edited.text);
    if (p.rpPrompt !== undefined) applyStr(p, 'rpPrompt', edited.rpPrompt);
    if (p.check) applyStr(p.check, 'label', edited.checkLabel);

    if (Array.isArray(p.extraTexts)) {
      p.extraTexts.forEach((et, idx) => {
        applyStr(et, 'text', edited.extraTexts[idx]);
      });
    }
    if (Array.isArray(p.choices)) {
      p.choices.forEach((c, idx) => {
        applyStr(c, 'text', edited.choices[idx]);
      });
    }
    if (p.chat) {
      if (p.chat.returnLabel !== undefined) applyStr(p.chat, 'returnLabel', edited.chatReturnLabel);
      if (p.chat.maxTurnsMessage !== undefined) applyStr(p.chat, 'maxTurnsMessage', edited.chatMaxTurnsMessage);
      if (p.chat.flirtEndLabel !== undefined) applyStr(p.chat, 'flirtEndLabel', edited.chatFlirtEndLabel);
      if (p.chat.flirtEndMessage !== undefined) applyStr(p.chat, 'flirtEndMessage', edited.chatFlirtEndMessage);
    }
  }

  fs.writeFileSync(scenarioPath, JSON.stringify(scenario, null, 2) + '\n', 'utf8');
  return { passages: parsed.size, updatedFields };
}

// ===== 2. RFC4180 準拠 CSV パーサ（セル内改行・引用符対応） =====
function parseCsv(raw) {
  const text = normalizeText(raw);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function importNpcCsv() {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Missing ${csvPath}. Run "npm run content:export" first.`);
  }
  const npcTopics = JSON.parse(fs.readFileSync(npcPath, 'utf8'));
  const rows = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  if (rows.length < 2) {
    throw new Error('content/npc-dialogues.csv has no data rows.');
  }

  const header = rows[0].map((h) => h.trim());
  const col = (name) => {
    const idx = header.indexOf(name);
    if (idx === -1) throw new Error(`Missing required CSV column "${name}"`);
    return idx;
  };

  const iNpc = col('npc_id');
  const iType = col('row_type');
  const iKey = col('key');
  const iRespIdx = col('response_index');
  const iChip = col('chip_label');
  const iDisplay = col('display_word');
  const iKeywords = col('keywords');
  const iReply = col('reply');

  let updatedFields = 0;

  for (let r = 1; r < rows.length; r++) {
    const line = rows[r];
    const npcId = (line[iNpc] || '').trim();
    const rowType = (line[iType] || '').trim();
    const key = (line[iKey] || '').trim();
    const reply = line[iReply] ?? '';

    const npc = npcTopics[npcId];
    if (!npc) {
      throw new Error(`Row ${r + 1}: unknown npc_id "${npcId}"`);
    }

    if (rowType === 'opening') {
      if (npc.openings && key in npc.openings && npc.openings[key] !== reply) {
        npc.openings[key] = reply;
        updatedFields++;
      }
    } else if (rowType === 'fallback') {
      if (npc.fallback && key in npc.fallback && npc.fallback[key] !== reply) {
        npc.fallback[key] = reply;
        updatedFields++;
      }
    } else if (rowType === 'topic') {
      const topic = (npc.topics || []).find((t) => t.id === key);
      if (!topic) {
        throw new Error(`Row ${r + 1}: unknown topic id "${key}" for NPC "${npcId}"`);
      }
      const respIdx = Number(line[iRespIdx] || 0);
      if (!topic.responses?.[respIdx]) {
        throw new Error(`Row ${r + 1}: invalid response_index ${respIdx} for ${npcId}/${key}`);
      }
      if (topic.responses[respIdx].reply !== reply) {
        topic.responses[respIdx].reply = reply;
        updatedFields++;
      }
      if (respIdx === 0) {
        const chipLabel = (line[iChip] ?? '').trim();
        if (chipLabel) {
          if (topic.chipLabel !== chipLabel) {
            topic.chipLabel = chipLabel;
            updatedFields++;
          }
        } else if (topic.chipLabel !== undefined) {
          delete topic.chipLabel;
          updatedFields++;
        }

        const displayWord = (line[iDisplay] ?? '').trim();
        if (displayWord && topic.displayWord !== displayWord) {
          topic.displayWord = displayWord;
          updatedFields++;
        }

        const rawKw = line[iKeywords] ?? '';
        const nextWords = rawKw
          .split(/[|｜]/)
          .map((w) => w.trim())
          .filter(Boolean);
        // 重複を除いて順序維持
        const deduped = [...new Set(nextWords)];
        if (JSON.stringify(topic.words || []) !== JSON.stringify(deduped)) {
          topic.words = deduped;
          updatedFields++;
        }
      }
    }
  }

  fs.writeFileSync(npcPath, JSON.stringify(npcTopics, null, 2) + '\n', 'utf8');
  return { rows: rows.length - 1, updatedFields };
}

const sRes = importScenarioScript();
const nRes = importNpcCsv();
console.log(`Imported scenario script: ${sRes.passages} passages (${sRes.updatedFields} fields updated)`);
console.log(`Imported NPC CSV: ${nRes.rows} rows (${nRes.updatedFields} fields updated)`);
