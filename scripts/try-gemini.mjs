// 段階2のお試し用。確認が終わったら消す。
// 確かめること：①YouTubeのURLを要約できるか ②「前半だけ」の指定が効くか ③45分ぶんが無料枠に入るか
import { readFile } from 'node:fs/promises';

const key = process.env.GEMINI_API_KEY;
if (!key) { console.log('GEMINI_API_KEY が登録されていません。'); process.exit(1); }

const { inputs = {} } = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
const model = (inputs.model || '').trim();
if (!/^[\w.-]+$/.test(model)) { console.log('モデル名の形が正しくありません。'); process.exit(1); }

const videoUrl = (text = '') => {
  const id = text.match(/(?:v=|youtu\.be\/|\/live\/)([\w-]{11})/)?.[1];
  return id && `https://www.youtube.com/watch?v=${id}`;
};
const shortUrl = videoUrl(inputs.short_url);
const longUrl = videoUrl(inputs.long_url);
if (!shortUrl || !longUrl) { console.log('動画のURLを読み取れませんでした。'); process.exit(1); }

const PROMPT = 'この動画を見ていない人のために、日本語で要約してください。'
  + 'summary は3〜5個の短い文、key_point は一番重要なポイントを1文で書いてください。'
  + '動画で実際に話された内容・映った内容だけを書き、推測で補わないでください。';

async function ask(label, uri, endSec) {
  console.log(`\n=== ${label} ===`);
  const video = { fileData: { fileUri: uri } };
  if (endSec) video.videoMetadata = { startOffset: '0s', endOffset: `${endSec}s` };
  const started = Date.now();
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(280_000),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [video, { text: PROMPT }] }],
          generationConfig: {
            mediaResolution: 'MEDIA_RESOLUTION_LOW',
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                summary: { type: 'ARRAY', items: { type: 'STRING' } },
                key_point: { type: 'STRING' },
              },
              required: ['summary', 'key_point'],
            },
          },
        }),
      });
    console.log(`かかった時間：${Math.round((Date.now() - started) / 1000)}秒 / HTTP ${res.status}`);
    const body = await res.json();
    if (!res.ok) {
      // プロジェクト番号などは伏せて出す
      console.log('失敗：', String(body.error?.message ?? '').replace(/projects?[/: ]+[\w-]+/gi, 'project/***'));
      for (const d of body.error?.details ?? []) {
        for (const v of d.violations ?? []) console.log('上限：', v.quotaId, v.quotaValue);
        if (d.retryDelay) console.log('待ち時間の目安：', d.retryDelay);
      }
      return null;
    }
    const u = body.usageMetadata ?? {};
    console.log(`使用量：入力 ${u.promptTokenCount} / 出力 ${u.candidatesTokenCount} / 思考 ${u.thoughtsTokenCount ?? 0}`);
    console.log('内訳：', JSON.stringify(u.promptTokensDetails ?? []));
    const answer = body.candidates?.[0];
    console.log('終わり方：', answer?.finishReason ?? JSON.stringify(body.promptFeedback));
    const text = (answer?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
    const out = JSON.parse(text);
    out.summary.forEach((line) => console.log('・', line));
    console.log('★', out.key_point);
    return u.promptTokenCount;
  } catch (e) {
    console.log('失敗：', e.name, e.message);
    return null;
  }
}

const pause = () => new Promise((r) => setTimeout(r, 65_000)); // 1分あたりの上限をさける

console.log('モデル：', model);
const whole = await ask('① 短い動画を全部', shortUrl);
await pause();
const clipped = await ask('② 同じ動画の最初の60秒だけ', shortUrl, 60);
await pause();
const long = await ask('③ 長い動画の前半45分だけ', longUrl, 45 * 60);

console.log('\n=== まとめ ===');
console.log('① URLの要約：', whole ? 'できた' : 'できなかった');
console.log('② 前半だけの指定：', !(whole && clipped) ? '判定できない'
  : clipped < whole * 0.7 ? '効いている（使用量が減った）' : '効いていない可能性（使用量が減っていない）');
console.log('③ 長い動画の前半45分：', long ? 'できた' : 'できなかった');
if (!whole || !clipped || !long) process.exitCode = 1;
