// 全体の流れ。
//   node scripts/run.mjs daily  … 新着を集めて要約する（毎日の自動実行）
//   node scripts/run.mjs redo   … 1本だけ要約を作り直す
import { readFile, writeFile } from 'node:fs/promises';
import { deriveKey, encrypt, decrypt, newSalt } from '../docs/crypto.js';
import { parseChannels, getChannel, getNewVideos, isExcluded } from './youtube.mjs';
import { createGemini, STYLE } from './gemini.mjs';

const DATA = 'docs/data.enc';
const STATUS = 'docs/status.json';
const MAX_VIDEOS = 10;           // 1回に要約する本数
const BUDGET_SEC = 7 * 3600;     // 1回に要約する長さの合計（無料枠は1日8時間）
const RUN_LIMIT_MS = 75 * 60_000; // これを過ぎたら新しい要約を始めない
const MAX_RETRY = 3;
const DAYS_BACK = 31;

// 画面に出してよい、中身を含まないエラー
class SetupError extends Error {}

const env = (name) => {
  const v = (process.env[name] ?? '').trim();
  if (!v) throw new SetupError(`Secrets の ${name} が登録されていません。`);
  return v;
};

async function openData(password) {
  let text;
  try {
    text = await readFile(DATA, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const salt = newSalt();
    return { data: { channels: [], videos: [] }, salt, key: await deriveKey(password, salt) };
  }
  const box = JSON.parse(text);
  const key = await deriveKey(password, box.salt, box.iterations);
  try {
    return { data: await decrypt(box, key), salt: box.salt, key };
  } catch {
    // 開けないまま続けると、今までのデータを消してしまうので必ず止める
    throw new SetupError('保存データを開けません。SITE_PASSWORD が前と違うようです。');
  }
}

const saveData = async ({ data, key, salt }) =>
  writeFile(DATA, JSON.stringify(await encrypt(data, key, salt)));

const gemini = (budgetSec) => createGemini({
  key: env('GEMINI_API_KEY'),
  main: process.env.GEMINI_MODEL_MAIN || 'gemini-3.8-flash',
  lite: process.env.GEMINI_MODEL_LITE || 'gemini-3.5-flash-lite',
  budgetSec,
});

function applyOk(video, r) {
  Object.assign(video, {
    summary: r.summary, key_point: r.key_point, partial: r.partial, model: r.model, style: STYLE,
    status: 'ok', retry_count: 0, summarized_at: new Date().toISOString(),
  });
  delete video.redo_failed_at;
}

// 新しい動画を data に足す。うまくいかなかったチャンネルの数を返す。
async function collect(data, key) {
  const { targets, badLines } = parseChannels(env('CHANNELS'));
  if (badLines.length) console.log(`CHANNELS の ${badLines.join('、')} 行目を読み取れません。`);
  if (!targets.length) throw new SetupError('CHANNELS に読み取れるチャンネルがありません。');

  const since = new Date(Date.now() - DAYS_BACK * 86400_000);
  const known = new Set(data.videos.map((v) => v.video_id));
  const current = [];
  let problems = badLines.length;
  for (const [i, { target, exclude }] of targets.entries()) {
    try {
      const channel = await getChannel(key, target);
      if (!channel) throw new Error('チャンネルが見つかりません');
      if (current.some((c) => c.id === channel.id)) continue;
      current.push(channel);
      // 前に取り込んだ動画も、外す言葉に当てはまれば一覧から消す
      const count = data.videos.length;
      data.videos = data.videos.filter((v) => v.channel_id !== channel.id || !isExcluded(v.title, exclude));
      const removed = count - data.videos.length;
      const { videos, fallback } = await getNewVideos(key, channel.id, since, known, exclude);
      for (const v of videos) { data.videos.push(v); known.add(v.video_id); }
      console.log(`チャンネル${i + 1}：新着 ${videos.length} 本${fallback ? '（3分以下を除く方法に切りかえ）' : ''}${removed ? `、外した動画 ${removed} 本` : ''}`);
    } catch (e) {
      problems++;
      console.log(`チャンネル${i + 1}：取得できませんでした（${e.message}）`);
    }
  }
  if (!current.length) throw new SetupError('どのチャンネルも取得できませんでした。YOUTUBE_API_KEY と CHANNELS を確かめてください。');

  // 今回読めなかったチャンネルや登録から外したチャンネルも、動画があるうちは名前を残す
  const old = data.channels.filter((c) =>
    !current.some((x) => x.id === c.id) && data.videos.some((v) => v.channel_id === c.id));
  data.channels = [...current, ...old];
  data.videos.sort((a, b) => b.published_at.localeCompare(a.published_at));
  return problems;
}

// チャンネルごとに1本ずつ順番に並べる（動画の多いチャンネルだけが先に進まないように）
function takeTurns(videos) {
  const ids = [...new Set(videos.map((v) => v.channel_id))];
  const groups = ids.map((id) => videos.filter((v) => v.channel_id === id));
  const longest = Math.max(0, ...groups.map((g) => g.length));
  return Array.from({ length: longest }, (_, i) => groups.map((g) => g[i]).filter(Boolean)).flat();
}

async function daily() {
  const started = Date.now();
  const store = await openData(password());
  const { data } = store;
  const before = JSON.stringify(data);

  const problems = await collect(data, env('YOUTUBE_API_KEY'));
  const ai = gemini(BUDGET_SEC);

  // まだ要約のないもの（新しい順、失敗回数の少ないものから）→ 前の書き方の要約の作り直し
  const todo = [
    ...takeTurns(data.videos
      .filter((v) => v.status === 'pending' || (v.status === 'failed' && v.retry_count < MAX_RETRY))
      .sort((a, b) => a.retry_count - b.retry_count)),
    ...takeTurns(data.videos.filter((v) => v.status === 'ok' && v.style !== STYLE && v.retry_count < MAX_RETRY)),
  ];
  // 途中で止まっても結果が残るように、1本ごとに保存する
  if (JSON.stringify(data) !== before) await saveData(store);

  let ok = 0;
  let stopped = null;
  for (const [i, video] of todo.slice(0, MAX_VIDEOS).entries()) {
    if (Date.now() - started > RUN_LIMIT_MS) { console.log('時間が長くなったので、残りは次回にします。'); break; }
    console.log(`要約 ${i + 1}本目`);
    const r = await ai.summarize(video);
    if (r.kind === 'stop') { stopped = r.reason; break; }
    if (r.kind === 'later') continue;
    if (r.kind === 'ok') { applyOk(video, r); ok++; }
    else {
      // 前の要約があれば、それは消さない
      if (video.status !== 'ok') video.status = 'failed';
      video.retry_count++;
    }
    await saveData(store);
  }

  const waiting = data.videos.filter((v) => v.status === 'pending').length;
  const oldStyle = data.videos.filter((v) => v.status === 'ok' && v.style !== STYLE).length;
  console.log(`今回の要約：${ok} 本 / 要約待ち：${waiting} 本 / 前の書き方のまま：${oldStyle} 本`);
  if (stopped) console.log(`Gemini を続けられないため止めました（${stopped}）`);

  await writeFile(STATUS, `${JSON.stringify({
    checked_at: new Date().toISOString(),
    youtube_problem: problems > 0,
    gemini_problem: stopped === 'auth' || stopped === 'nomodel',
  })}\n`);
}

async function redo() {
  const store = await openData(password());
  // 依頼の中身（動画ID）は、ページ側で暗号化されて届く
  const event = JSON.parse(await readFile(env('GITHUB_EVENT_PATH'), 'utf8'));
  let id;
  try {
    id = (await decrypt(JSON.parse(event.inputs.request), store.key)).video_id;
  } catch {
    throw new SetupError('依頼を読み取れませんでした。');
  }
  const video = store.data.videos.find((v) => v.video_id === id);
  if (!video) throw new SetupError('依頼された動画が保存データにありません。');

  const r = await gemini().summarize(video);
  if (r.kind === 'ok') applyOk(video, r);
  else {
    // 前の要約が残っていれば、それは消さない
    video.redo_failed_at = new Date().toISOString();
    if (video.status !== 'ok' && r.kind === 'failed') video.status = 'failed';
  }
  await saveData(store);
  console.log(r.kind === 'ok' ? '作り直しました。' : '作り直せませんでした。');
}

function password() {
  const p = env('SITE_PASSWORD');
  // 暗号化したデータは誰でもダウンロードできるので、短いパスワードは使わせない
  if (p.length < 12) throw new SetupError('SITE_PASSWORD の決まり（12文字以上）を満たしていません。');
  return p;
}

try {
  const mode = process.argv[2];
  if (mode === 'daily') await daily();
  else if (mode === 'redo') await redo();
  else throw new SetupError('daily か redo を指定してください。');
} catch (e) {
  // 想定外のエラーは、中身がもれないように種類だけを出す
  console.log('止まりました：', e instanceof SetupError ? e.message : e.name);
  if (!(e instanceof SetupError)) {
    // 場所（ファイル名と行番号）だけを出す
    console.log(String(e.stack).split('\n').filter((l) => /^\s+at /.test(l)).join('\n'));
  }
  process.exitCode = 1;
}
