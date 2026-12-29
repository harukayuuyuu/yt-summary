# 動画の要約

登録したYouTubeチャンネルの新しいロング動画を、1日1回自動で集めて要約し、パスワード付きの自分専用ページに並べるアプリです。通知は出しません。

## しくみ

```
毎朝（GitHub Actions）
  YouTubeから新着を集める → Geminiで要約する → 暗号化して保存（docs/data.enc）
                                                      ↓
スマホ・PC（GitHub Pages） ← パスワードで開く ← データを読む
```

- 実行はGitHubの混み具合で遅れたり、まれに抜けたりします。抜けた分は次の日に拾います
- 1回に要約するのは10本まで、動画の長さの合計で7時間までです。残りは次の日に進みます
- 1時間を超える動画は、前半約45分だけを要約します
- 要約はAIが作るので、間違うことがあります。大事なことは動画で確かめてください

## 秘密の守り方

- APIキー、パスワード、チャンネル一覧は、GitHubのSecrets（秘密の保管場所）だけに置きます
- 動画の一覧と要約は暗号化して保存します。暗号化したファイル自体は誰でもダウンロードできるので、パスワードは12文字以上にします
- 既読、注目、作り直し用のトークンは、使っている端末の中だけに保存します
- Geminiの無料枠では、送った内容がGoogleのサービス改善に使われることがあります。送るのは公開動画のURLです

## ファイル

| 場所 | 役割 |
|---|---|
| `docs/index.html`・`app.js`・`style.css` | ページ |
| `docs/manifest.json`・`icon-*.png` | ホーム画面に置くための設定とアイコン |
| `docs/crypto.js` | 暗号化する・開ける部品（ページと自動実行で共用） |
| `docs/data.enc`・`status.json` | 暗号化したデータと、最後に更新した時刻（自動で作られる） |
| `scripts/run.mjs` | 全体の流れ |
| `scripts/youtube.mjs`・`gemini.mjs` | 動画を集める・要約する |
| `scripts/save.sh` | 結果をGitHubに保存する |
| `scripts/test-crypto.mjs` | 暗号化のテスト |
| `.github/workflows/daily.yml` | 毎日の更新 |
| `.github/workflows/resummarize.yml` | 要約の作り直し |

設定のしかたは [SETUP.md](SETUP.md)、仕様は [SPEC.md](SPEC.md)、変更の記録は [CHANGELOG.md](CHANGELOG.md) にあります。
