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
1. **開発用のGoogleアカウント**で https://console.cloud.google.com/apis/library/youtube.googleapis.com を開く
2. 画面の上のほうで、プロジェクトが `yt-summary` になっているか確かめる（違えば押して選ぶ）
3. 「**有効にする**」を押す
4. https://console.cloud.google.com/apis/credentials を開く
5. 「**認証情報を作成**」→「**API キー**」を押す
6. 名前は `youtube` など。「**API の制限**」で「キーを制限」を選び、**YouTube Data API v3** だけに印を付ける（このキーで他のことができないようにするため）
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

ページの公開、スマホへの追加、作り直しボタンの設定は、次の段階でここに書き足します。
