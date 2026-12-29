# セットアップ手順

画面のボタンは英語なので、「**英語の表示**（意味）」の形で書いています。
画面の作りは変わることがあります。書いてあるボタンが見つからないときは、無理に進めず Claude に画面の様子を伝えてください。

**大事な約束：APIキーやパスワードは、Claudeのチャットにも、ファイルにも貼らないでください。** 貼ってよいのは、下に書いたGitHubの登録画面だけです。

---

## その1：置き場所とGeminiの準備

### 1. GitHubに置き場所（リポジトリ）を作る
1. ブラウザで https://github.com/new を開く（手帳アプリと同じアカウントでログイン）
2. **Repository name**（名前）に `yt-summary` と入れる
3. **Public**（公開）を選ぶ
4. README などを追加する項目は、すべて**付けない**（空のまま作る）
5. **Create repository**（作成）を押す

### 2. GeminiのAPIキーを作る
APIキーは、プログラムがGeminiを使うための合言葉です。
1. **開発用のGoogleアカウント**で https://aistudio.google.com/apikey を開く
2. **Create API key**（APIキーを作る）を押す
3. プロジェクトを選ぶ画面が出たら、新しく作る（名前は `yt-summary` など）
4. できたキーをコピーする
5. 支払い（Billing）の設定は**しない**。しなければ無料枠のまま使えます

### 3. キーをGitHubに登録する
1. `yt-summary` のページで **Settings**（設定）を押す
2. 左側の **Secrets and variables** → **Actions** を押す
3. **New repository secret**（新しい秘密を登録）を押す
4. **Name** に `GEMINI_API_KEY`、**Secret** にコピーしたキーを貼る
5. **Add secret**（登録）を押す

---

## その2：動画を集める準備

### 4. YouTubeのAPIキーを作る

**はじめに**：Googleに2つ以上ログインしていると、別のアカウントで開くことがあります。画面右上の丸い絵を押して、開発用のアカウントか確かめてください。

1. **開発用のGoogleアカウント**で https://console.cloud.google.com/apis/library/youtube.googleapis.com を開く
2. 画面の上のほうで、プロジェクトが `yt-summary` になっているか確かめる（違えば押して選ぶ）
3. 「**有効にする**」を押す
4. https://console.cloud.google.com/apis/credentials を開く
5. 「**認証情報を作成**」→「**API キー**」を押す
6. 名前は `youtube` など。「**API の制限の選択**」を押し、**YouTube Data API v3** だけに印を付けて「OK」を押す（このキーで他のことができないようにするため）
7. 作成して、キーをコピーする

無料試用や支払いの登録をすすめられても、**登録しない**でください。

### 5. ページを開くパスワードを決める
- **12文字以上**にしてください。短いと、暗号化したデータを破られるおそれがあります（12文字より短いと、アプリは止まります）
- ほかで使っていないものにしてください
- 忘れると中身を開けません。紙やパスワード管理アプリに控えてください

### 6. GitHubに3つ登録する
https://github.com/harukayuuyuu/yt-summary/settings/secrets/actions を開き、**New repository secret** から1つずつ登録します。

| Name（名前） | Secret（中身） |
|---|---|
| `YOUTUBE_API_KEY` | 4で作ったキー |
| `SITE_PASSWORD` | 5で決めたパスワード |
| `CHANNELS` | 登録したいチャンネル。1行に1つ |

`CHANNELS` の書き方：YouTubeでチャンネルのページを開き、上に出るアドレス（URL）をそのまま貼ります。

```
https://www.youtube.com/@channel-a
https://www.youtube.com/@channel-b
```

動画のURLではなく、**チャンネルのページのURL**です。

### 7. 動かす
1. `yt-summary` のページで **Actions** → 左の「毎日の更新」を押す
2. **Run workflow** → 緑の **Run workflow** を押す

最初は10本の要約に、15〜60分ほどかかります。残りは翌日から自動で進みます。

### 困ったとき
- **パスワードを変えたい**：`SITE_PASSWORD` だけを変えると、前のデータを開けず止まります。変える前に Claude に相談してください
- **GitHubから英語のメールが来る**：自動実行が失敗したときに、GitHubが送るものです。止めたいときは https://github.com/settings/notifications の「Actions」で変えられます

---

## その3：ページを使う準備

### 8. ページを公開する（GitHub Pages）
1. https://github.com/harukayuuyuu/yt-summary/settings/pages を開く
2. **Source** は **Deploy from a branch** を選ぶ
3. **Branch** は `main`、その右のフォルダは `/docs` を選び、**Save**（保存）を押す
4. 数分待って https://harukayuuyuu.github.io/yt-summary/ を開き、5で決めたパスワードを入れる

ページの場所は誰でも開けますが、動画の一覧と要約はパスワードがないと読めません。

### 9. スマホのホーム画面に置く
- **iPhone**：Safariでページを開く → 共有ボタン（四角から矢印が出た形）→「**ホーム画面に追加**」
- **Android**：Chromeでページを開く → 右上の「︙」→「**ホーム画面に追加**」

既読と注目の印は、端末ごとに別々に保存されます。iPhoneでは、ホーム画面から開いたときとSafariで開いたときも別になることがあります。いつも同じほうから開いてください。

### 10. 「要約を作り直す」ボタンの設定（使いたい端末だけ）
ボタンを使うには、GitHubのトークン（このアプリ専用の合言葉）が必要です。
1. https://github.com/settings/personal-access-tokens/new を開く
2. **Token name**（名前）に `yt-summary` と入れる
3. **Expiration**（期限）を選ぶ。90日くらいがおすすめ
4. **Repository access** で **Only select repositories** を選び、`yt-summary` **だけ**を選ぶ
5. **Permissions** で **Actions** を追加し、**Read and write** にする。ほかは増やさない
6. **Generate token** を押し、出てきた `github_pat_` で始まる文字をコピーする
7. アプリの「設定」を開き、トークンの欄に貼って「保存する」を押す

- このトークンでは、このアプリの自動実行を動かす・止める・記録を消すことができます。「実行だけ」に絞る方法はGitHubにありません
- 期限が切れたら、同じ手順で作り直します
- 端末をなくしたら https://github.com/settings/personal-access-tokens で、そのトークンを消してください

### チャンネルを増やす・減らす
`CHANNELS` は、登録した中身をあとから見ることができません。変えるときは、残したいものも含めて**全部のURLを書き直します**。
https://github.com/harukayuuyuu/yt-summary/settings/secrets/actions の `CHANNELS` の鉛筆マークから変えられます。

**見なくてよい動画を外す**：URLの後ろに `除く:言葉` と書くと、題名にその言葉が入る動画は並びません。いくつかあるときは「、」で区切ります。

```
https://www.youtube.com/@channel-a 除く:雑談、お知らせ
https://www.youtube.com/@channel-b
```
