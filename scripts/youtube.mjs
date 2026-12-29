// YouTube Data API から、登録チャンネルの新しいロング動画を集める部品。
// 公開リポジトリの記録（ログ）は誰でも見られるので、チャンネル名・動画名・IDは絶対に出力しない。

const API = 'https://www.googleapis.com/youtube/v3/';
const SHORT_MAX_SEC = 180;

async function api(key, path, params) {
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, {
    headers: { 'X-Goog-Api-Key': key },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.ok) return res.json();
  const body = await res.json().catch(() => ({}));
  const err = new Error(`YouTube API HTTP ${res.status} ${body.error?.errors?.[0]?.reason ?? ''}`);
  err.status = res.status;
  throw err;
}

// 全角と半角、大文字と小文字の違いを気にせずに比べる
const plain = (s) => s.normalize('NFKC').toLowerCase();
export const isExcluded = (title, words) => words.some((w) => plain(title).includes(plain(w)));

// Secrets の CHANNELS（1行に1つ）を読む。IDでもURLでも @ハンドル でもよい。
// 後ろに「除く:言葉」と書くと、題名にその言葉が入る動画を外す（いくつかあるときは「、」で区切る）。
export function parseChannels(text) {
  const targets = [];
  const badLines = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    let line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const [address, words = ''] = line.split(/\s*除く[:：]/);
    line = address;
    const exclude = words.split(/[、,]/).map((w) => w.trim()).filter(Boolean);
    try { line = decodeURIComponent(line); } catch { /* % を含むだけの文字列はそのまま使う */ }
    const id = line.match(/UC[\w-]{22}/)?.[0];
    const handle = line.match(/@([^\s/?&]+)/)?.[1];
    const user = line.match(/\/user\/([\w-]+)/)?.[1];
    if (id) targets.push({ target: { id }, exclude });
    else if (handle) targets.push({ target: { forHandle: `@${handle}` }, exclude });
    else if (user) targets.push({ target: { forUsername: user }, exclude });
    else badLines.push(i + 1);
  });
  return { targets, badLines };
}

export async function getChannel(key, target) {
  const { items = [] } = await api(key, 'channels', { part: 'snippet', ...target });
  if (!items[0]) return null;
  const { id, snippet } = items[0];
  return {
    id,
    title: snippet.title,
    icon: snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? '',
  };
}

// 再生リストから、since より新しい動画のIDを集める。リストがなければ null。
async function listIds(key, playlistId, since) {
  const ids = [];
  let pageToken;
  for (let page = 0; page < 4; page++) {
    let body;
    try {
      body = await api(key, 'playlistItems', {
        part: 'contentDetails', playlistId, maxResults: 50, ...(pageToken && { pageToken }),
      });
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
    const items = body.items ?? [];
    const fresh = items.filter((x) => new Date(x.contentDetails.videoPublishedAt ?? 0) >= since);
    ids.push(...fresh.map((x) => x.contentDetails.videoId));
    pageToken = body.nextPageToken;
    if (!pageToken || !fresh.length) break;
  }
  return ids;
}

export function durationSec(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? '');
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

// 1チャンネル分の、まだ取り込んでいないロング動画を返す。
export async function getNewVideos(key, channelId, since, known, exclude = []) {
  const tail = channelId.slice(2);
  // UULF＝ロング動画だけ、UULV＝配信だけ の一覧（YouTubeが公式には案内していない）
  const longs = await listIds(key, `UULF${tail}`, since);
  const lives = await listIds(key, `UULV${tail}`, since);
  let ids = [...(longs ?? []), ...(lives ?? [])];
  // ロング動画の一覧が使えないときは、全部の一覧から3分以下を除く
  const fallback = longs === null;
  if (fallback) ids = [...ids, ...((await listIds(key, `UU${tail}`, since)) ?? [])];
  const trusted = new Set(lives ?? []);
  ids = [...new Set(ids)].filter((id) => !known.has(id));

  const videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const { items = [] } = await api(key, 'videos', {
      part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(','),
    });
    for (const v of items) {
      const sec = durationSec(v.contentDetails?.duration);
      // 配信予定・配信中・公開前は、記録せずに次の日また確かめる
      if (v.snippet.liveBroadcastContent !== 'none' || sec === 0) continue;
      if (v.status?.privacyStatus !== 'public') continue;
      if (isExcluded(v.snippet.title, exclude)) continue;
      if (fallback && !trusted.has(v.id) && sec <= SHORT_MAX_SEC) continue;
      const t = v.snippet.thumbnails ?? {};
      videos.push({
        video_id: v.id,
        channel_id: channelId,
        title: v.snippet.title,
        published_at: v.snippet.publishedAt,
        duration_sec: sec,
        thumbnail: (t.high ?? t.medium ?? t.default)?.url ?? '',
        url: `https://www.youtube.com/watch?v=${v.id}`,
        summary: [],
        key_point: '',
        partial: false,
        status: 'pending',
        retry_count: 0,
        summarized_at: null,
      });
    }
  }
  return { videos, fallback };
}
