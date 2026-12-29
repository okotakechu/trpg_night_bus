/**
 * Google ドキュメント（本編台本）および Google スプレッドシート（NPC会話CSV）から
 * 最新データをダウンロードし、content/ 保存 → JSON反映 → 整合性テストまで一括実行するスクリプト。
 *
 * URL の指定方法（いずれか）:
 *   1. 環境変数: GOOGLE_DOC_SCENARIO_URL, GOOGLE_SHEET_NPC_URL
 *   2. ローカル設定ファイル: .env.content（Git管理外）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envPath = path.join(rootDir, '.env.content');

function loadLocalEnv() {
  if (!fs.existsSync(envPath)) return {};
  const map = {};
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    map[k] = v;
  }
  return map;
}

/** 通常の編集URLを貼っても自動でエクスポートURLへ変換する */
function normalizeGoogleDocExportUrl(url) {
  if (!url) return '';
  if (url.includes('/export?')) return url;
  const m = url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return `https://docs.google.com/document/d/${m[1]}/export?format=txt`;
  return url;
}

function normalizeGoogleSheetExportUrl(url) {
  if (!url) return '';
  if (url.includes('/export?') || url.includes('output=csv')) return url;
  const m = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (m) {
    const gidMatch = url.match(/[?#&]gid=(\d+)/);
    const gidPart = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gidPart}`;
  }
  return url;
}

async function fetchText(url, label) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`${label} の取得に失敗しました (HTTP ${res.status}): 共有設定が「リンクを知っている全員が閲覧可」になっているか確認してください。`);
  }
  const text = await res.text();
  if (text.trim().startsWith('<!DOCTYPE html') || text.includes('accounts.google.com')) {
    throw new Error(`${label} がログイン画面HTMLを返しました。共有設定を「リンクを知っている全員が閲覧可」にしてください。`);
  }
  return text;
}

const localEnv = loadLocalEnv();
const docUrl = normalizeGoogleDocExportUrl(
  process.env.GOOGLE_DOC_SCENARIO_URL || localEnv.GOOGLE_DOC_SCENARIO_URL || ''
);
const sheetUrl = normalizeGoogleSheetExportUrl(
  process.env.GOOGLE_SHEET_NPC_URL || localEnv.GOOGLE_SHEET_NPC_URL || ''
);

if (!docUrl && !sheetUrl) {
  console.error('ERROR: 同期元URLが設定されていません。');
  console.error('環境変数 GOOGLE_DOC_SCENARIO_URL / GOOGLE_SHEET_NPC_URL、または .env.content を設定してください。');
  process.exit(1);
}

fs.mkdirSync(path.join(rootDir, 'content'), { recursive: true });

if (docUrl) {
  console.log('Downloading scenario script from Google Docs...');
  const rawTxt = await fetchText(docUrl, 'Google Docs (本編台本)');
  // Google Docs の export?format=txt は空段落を空行2つ(\r\n\r\n\r\n)として出力するため正規化
  const normalizedTxt = rawTxt
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
  fs.writeFileSync(path.join(rootDir, 'content', 'scenario-script.md'), normalizedTxt, 'utf8');
  console.log('Saved content/scenario-script.md');
}

if (sheetUrl) {
  console.log('Downloading NPC dialogues from Google Sheets...');
  const csv = await fetchText(sheetUrl, 'Google Sheets (NPC会話CSV)');
  const withBom = csv.startsWith('\uFEFF') ? csv : '\uFEFF' + csv;
  fs.writeFileSync(path.join(rootDir, 'content', 'npc-dialogues.csv'), withBom, 'utf8');
  console.log('Saved content/npc-dialogues.csv');
}

console.log('Importing into JSON...');
execSync('node scripts/content-import.mjs', { cwd: rootDir, stdio: 'inherit' });

console.log('Running scenario integrity tests...');
execSync('npm run test:scenario', { cwd: rootDir, stdio: 'inherit' });

console.log('✅ Sync, import, and validation completed successfully!');
