/**
 * Google ドキュメント / Google スプレッドシートの「拡張機能 → Apps Script」に貼り付けると、
 * 上部メニューに「🚌 ゲーム反映 → 🚀 シナリオ／会話をWebへ反映」ボタンが追加されます。
 *
 * 事前設定（Apps Script の「プロジェクトの設定 → スクリプト プロパティ」に追加）:
 *   GITHUB_OWNER : GitHubのユーザー名（例: okotakechu）
 *   GITHUB_REPO  : リポジトリ名（例: coc-night-bus）
 *   GITHUB_TOKEN : GitHub Personal Access Token（権限: repo または Contents: Read & Write）
 */
function onOpen() {
  const ui = getUi_();
  ui.createMenu('🚌 ゲーム反映')
    .addItem('🚀 シナリオ／会話をWebへ反映', 'triggerGitHubContentSync')
    .addToUi();
}

function getUi_() {
  try {
    return DocumentApp.getUi();
  } catch (e) {
    return SpreadsheetApp.getUi();
  }
}

function triggerGitHubContentSync() {
  const ui = getUi_();
  const props = PropertiesService.getScriptProperties();
  const owner = props.getProperty('GITHUB_OWNER');
  const repo = props.getProperty('GITHUB_REPO');
  const token = props.getProperty('GITHUB_TOKEN');

  if (!owner || !repo || !token) {
    ui.alert('設定不足', 'スクリプト プロパティに GITHUB_OWNER / GITHUB_REPO / GITHUB_TOKEN を設定してください。', ui.ButtonSet.OK);
    return;
  }

  const confirm = ui.alert(
    'Webへ反映しますか？',
    '現在のGoogleドキュメント／スプレッドシートの内容をGitHubへ同期し、自動テスト通過後に公開反映します。',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  const url = 'https://api.github.com/repos/' + owner + '/' + repo + '/dispatches';
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
    },
    payload: JSON.stringify({ event_type: 'sync-content' }),
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() === 204) {
    ui.alert('反映を開始しました', 'GitHub Actions で自動同期・テストを実行中です。数分後にWebへ反映されます。', ui.ButtonSet.OK);
  } else {
    ui.alert('エラー (HTTP ' + res.getResponseCode() + ')', res.getContentText(), ui.ButtonSet.OK);
  }
}
