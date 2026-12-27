#!/usr/bin/env bash
# 暗号化したデータとチェック時刻だけをコミットする
set -euo pipefail
for f in docs/data.enc docs/status.json; do
  if [ -f "$f" ]; then git add "$f"; fi
done
if git diff --cached --quiet; then
  echo '変わったところはありません。'
  exit 0
fi
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git commit -q -m '自動更新'
git pull -q --rebase origin main
git push -q origin HEAD:main
echo '保存しました。'
