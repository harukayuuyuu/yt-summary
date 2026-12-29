import { deriveKey, encrypt, decrypt } from './crypto.js';

// ---- 端末に保存するもの（手帳アプリと混ざらないよう、頭に ytsum_ を付ける） ----
const load = (name, empty) => {
  try { return JSON.parse(localStorage.getItem(`ytsum_${name}`)) ?? empty; } catch { return empty; }
};
const save = (name, value) => {
  try { localStorage.setItem(`ytsum_${name}`, JSON.stringify(value)); return true; }
  catch { toast('この端末に保存できませんでした。'); return false; }
};
const forget = (name) => localStorage.removeItem(`ytsum_${name}`);

const read = new Set(load('read', []));
const star = new Set(load('star', []));
const redo = load('redo', {}); // 作り直しを頼んだ動画 → 頼んだ時刻

const app = document.getElementById('app');
let box = null;    // 暗号化されたままのデータ
let key = null;    // パスワードから作った鍵
let data = null;   // 開いた中身
let status = {};
let filter = newFilter();
let shown = 30;

function newFilter() {
  return { period: 'all', from: '', to: '', word: '', unread: false };
}

// ---- 部品 ----
// 動画の題名などは必ず文字として入れる（プログラムとして動かないように）
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 6000);
}

const https = (url) => (/^https:\/\//.test(url ?? '') ? url : undefined);

// 日付はいつも日本時間で扱う
const jst = (time) => new Date(new Date(time).getTime() + 9 * 3600_000).toISOString();
const dayOf = (time) => jst(time).slice(0, 10);
const showDay = (time) => { const [y, m, d] = dayOf(time).split('-').map(Number); return `${y}年${m}月${d}日`; };
const showTime = (time) => `${showDay(time)} ${jst(time).slice(11, 16)}`;
function showLength(sec) {
  const hh = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

// ---- データを読む ----
async function fetchBox() {
  const [d, s] = await Promise.all([
    fetch('data.enc', { cache: 'no-store' }),
    fetch('status.json', { cache: 'no-store' }).catch(() => null),
  ]);
  if (d.status === 404) return null;
  if (!d.ok) throw new Error('data');
  if (s?.ok) status = await s.json().catch(() => ({}));
  return d.json();
}

async function refresh() {
  try {
    const next = await fetchBox();
    if (next) { data = await decrypt(next, key); box = next; }
    settleRedo();
    render();
    toast('最新の内容にしました。');
  } catch {
    toast('読み込めませんでした。電波のよい所で、もう一度試してください。');
  }
}

// 頼んだ作り直しが終わっていたら、印を消す
function settleRedo() {
  for (const [id, asked] of Object.entries(redo)) {
    const v = data.videos.find((x) => x.video_id === id);
    const done = Math.max(Date.parse(v?.summarized_at) || 0, Date.parse(v?.redo_failed_at) || 0);
    if (!v || done > asked || Date.now() - asked > 24 * 3600_000) delete redo[id];
  }
  save('redo', redo);
}

// ---- パスワード画面 ----
function lockScreen() {
  const input = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password' });
  const remember = h('input', { type: 'checkbox' });
  const message = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'primary', type: 'submit' }, '開く');
  const form = h('form', {
    class: 'stack',
    onsubmit: async (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      button.disabled = true;
      button.textContent = '開いています…';
      message.textContent = '';
      try {
        const k = await deriveKey(input.value.trim(), box.salt, box.iterations);
        data = await decrypt(box, k);
        key = k;
        const kept = { salt: box.salt, key: k };
        // 覚えない場合も、この画面を閉じるまでは再読み込みで聞き直さない
        sessionStorage.setItem('ytsum_key', JSON.stringify(kept));
        if (remember.checked) save('key', kept);
        settleRedo();
        render();
      } catch {
        message.textContent = 'パスワードが違います';
        button.disabled = false;
        button.textContent = '開く';
        input.select();
      }
    },
  },
  h('label', { for: 'pw' }, 'パスワード'), input,
  h('label', { class: 'check' }, remember, 'この端末で覚える'),
  h('p', { class: 'note' }, 'ほかの人も使う端末では、覚えさせないでください。'),
  button, message);
  app.replaceChildren(h('h1', {}, '動画の要約'), form);
  input.focus();
}

// ---- 画面の切りかえ ----
const go = (hash) => { location.hash = hash; };
const unreadOf = (videos) => videos.filter((v) => !read.has(v.video_id)).length;

function render() {
  if (!data) return;
  const [, page, id] = location.hash.split('/');
  if (page === 'c' && data.channels.some((c) => c.id === id)) listScreen(id);
  else if (page === 'star') listScreen(null);
  else if (page === 'settings') settingsScreen();
  else topScreen();
}

function topScreen() {
  const channels = data.channels.map((c) => {
    const n = unreadOf(data.videos.filter((v) => v.channel_id === c.id));
    return h('button', { class: 'channel', onclick: () => go(`#/c/${c.id}`) },
      https(c.icon) ? h('img', { src: c.icon, alt: '' }) : h('span', { class: 'mark' }, '▶'),
      h('span', { class: 'name' }, c.title),
      h('span', { class: n ? 'count new' : 'count', 'aria-label': `未読 ${n} 本` }, String(n)));
  });
  const stars = data.videos.filter((v) => star.has(v.video_id)).length;
  app.replaceChildren(...[
    h('div', { class: 'bar' }, h('h1', {}, '動画の要約'), h('button', { onclick: refresh }, '更新')),
    h('p', { class: 'note' }, status.checked_at ? `最終更新：${showTime(status.checked_at)}` : '最終更新：まだありません'),
    status.youtube_problem && h('p', { class: 'error' }, '前回、読み取れなかったチャンネルがあります。'),
    status.gemini_problem && h('p', { class: 'error' }, '前回、要約ができませんでした。Geminiのキーやモデルの確認が必要です。'),
    h('div', { class: 'stack' }, channels,
      h('button', { class: 'channel', onclick: () => go('#/star') },
        h('span', { class: 'mark' }, '★'),
        h('span', { class: 'name' }, '注目'),
        h('span', { class: 'count', 'aria-label': `注目 ${stars} 本` }, String(stars)))),
    h('button', { onclick: () => go('#/settings') }, '設定'),
  ].filter(Boolean));
}

// ---- 一覧（チャンネル・注目） ----
function periodRange() {
  const today = dayOf(Date.now());
  const [y, m, d] = today.split('-').map(Number);
  const day = (yy, mm, dd) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
  switch (filter.period) {
    case 'week': return [day(y, m, d - (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7), today];
    case 'month': return [day(y, m, 1), today];
    case 'last': return [day(y, m - 1, 1), day(y, m, 0)];
    case 'range': return [filter.from || '0000', filter.to || '9999'];
    default: return ['0000', '9999'];
  }
}

const plain = (s) => s.normalize('NFKC').toLowerCase();

function pick(videos) {
  const [from, to] = periodRange();
  const words = plain(filter.word).split(/\s+/).filter(Boolean);
  return videos.filter((v) => {
    const day = dayOf(v.published_at);
    if (day < from || day > to) return false;
    if (filter.unread && read.has(v.video_id)) return false;
    const text = plain([v.title, ...v.summary, v.key_point].join('\n'));
    return words.every((w) => text.includes(w));
  });
}

function listScreen(channelId) {
  const channel = data.channels.find((c) => c.id === channelId);
  const videos = data.videos.filter((v) => (channel ? v.channel_id === channelId : star.has(v.video_id)));
  const list = h('div', { class: 'stack' });
  const count = h('p', { class: 'note', role: 'status' });

  const draw = () => {
    const hit = pick(videos);
    count.textContent = `${hit.length} 本`;
    list.replaceChildren(...hit.slice(0, shown).map((v) => card(v, !channel)));
    if (!hit.length) {
      list.append(h('p', {}, videos.length ? '条件に合う動画はありません。'
        : channel ? '動画はまだありません。' : '注目を付けた動画はまだありません。'));
    }
    if (hit.length > shown) {
      list.append(h('button', { onclick: () => { shown += 30; draw(); } }, `もっと見る（残り ${hit.length - shown} 本）`));
    }
  };
  const change = () => { shown = 30; draw(); };

  const dates = h('div', { class: 'dates', hidden: filter.period !== 'range' },
    h('input', { type: 'date', value: filter.from, 'aria-label': '開始日', onchange: (e) => { filter.from = e.target.value; change(); } }),
    '〜',
    h('input', { type: 'date', value: filter.to, 'aria-label': '終了日', onchange: (e) => { filter.to = e.target.value; change(); } }));
  const periods = [['all', 'すべて'], ['week', '今週'], ['month', '今月'], ['last', '先月'], ['range', '期間を指定']];
  const chips = periods.map(([value, label]) => h('button', {
    class: filter.period === value ? 'on' : '',
    'aria-pressed': String(filter.period === value),
    onclick: () => {
      filter.period = value;
      chips.forEach((c, i) => {
        c.classList.toggle('on', periods[i][0] === value);
        c.setAttribute('aria-pressed', String(periods[i][0] === value));
      });
      dates.hidden = value !== 'range';
      change();
    },
  }, label));

  app.replaceChildren(
    h('div', { class: 'bar' },
      h('button', { onclick: () => go('#/') }, '← もどる'),
      h('button', { onclick: refresh }, '更新')),
    h('h1', {}, channel ? channel.title : '★ 注目'),
    h('div', { class: 'filters' },
      h('div', { class: 'chips' }, chips), dates,
      h('input', { type: 'search', value: filter.word, placeholder: 'キーワードで探す', 'aria-label': 'キーワード', oninput: (e) => { filter.word = e.target.value; change(); } }),
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: filter.unread, onchange: (e) => { filter.unread = e.target.checked; change(); } }),
        '未読だけ表示')),
    count, list);
  draw();
}

function flip(set, name, id) {
  if (set.has(id)) set.delete(id); else set.add(id);
  save(name, [...set]);
}

function card(v, showChannel) {
  const id = v.video_id;
  const unread = !read.has(id);
  const starred = star.has(id);
  // 押したカードだけを描き直す（一覧の位置がずれないように）
  const again = () => {
    const focus = el.contains(document.activeElement) ? document.activeElement.dataset.act : null;
    const next = card(v, showChannel);
    el.replaceWith(next);
    if (focus) next.querySelector(`[data-act="${focus}"]`)?.focus();
  };
  const channel = showChannel && data.channels.find((c) => c.id === v.channel_id);

  let content;
  if (v.status === 'ok') {
    content = [
      h('p', { class: 'key' }, h('small', {}, '一番重要なポイント'), v.key_point),
      h('ul', {}, v.summary.map((s) => h('li', {}, s))),
    ];
  } else if (v.status === 'failed') content = [h('p', { class: 'error' }, '要約できませんでした')];
  else content = [h('p', { class: 'note' }, '要約の順番待ちです。毎朝の更新で、順番に作ります。')];

  const link = { href: https(v.url), target: '_blank', rel: 'noopener noreferrer' };
  const el = h('article', { class: unread ? 'card unread' : 'card' },
    h('a', { class: 'thumb', ...link, tabindex: '-1', 'aria-hidden': 'true' },
      https(v.thumbnail) && h('img', { src: v.thumbnail, alt: '', loading: 'lazy' }),
      h('span', { class: 'len' }, showLength(v.duration_sec))),
    h('div', { class: 'body' },
      h('div', { class: 'meta' },
        unread && h('span', { class: 'badge' }, '未読'),
        h('span', {}, showDay(v.published_at)),
        h('span', {}, `長さ ${showLength(v.duration_sec)}`),
        channel && h('span', {}, channel.title),
        v.partial && v.status === 'ok' && h('span', { class: 'badge half' }, '前半のみの要約')),
      h('h2', {}, v.title),
      content,
      v.redo_failed_at && !redo[id] && h('p', { class: 'note' }, `作り直せませんでした（${showTime(v.redo_failed_at)}）`),
      h('div', { class: 'actions' },
        h('a', { class: 'btn wide', ...link }, '▶ YouTubeで見る'),
        h('button', { 'data-act': 'read', onclick: () => { flip(read, 'read', id); again(); } }, unread ? '既読にする' : '未読に戻す'),
        h('button', {
          'data-act': 'star', class: starred ? 'star on' : 'star', 'aria-pressed': String(starred),
          onclick: () => { flip(star, 'star', id); again(); },
        }, starred ? '★ 注目中' : '☆ 注目'),
        h('button', { 'data-act': 'redo', class: 'redo', disabled: Boolean(redo[id]), onclick: () => askRedo(v, again) },
          redo[id] ? '作り直しを依頼中（数分後に「更新」）' : '要約を作り直す'))));
  return el;
}

// ---- 作り直し ----
async function askRedo(v, again) {
  const token = load('token', '');
  if (!token) {
    toast('作り直しを使うには、最初に1回だけ設定が必要です。');
    go('#/settings');
    return;
  }
  if (!confirm('この動画の要約を作り直しますか？')) return;
  const id = v.video_id;
  redo[id] = Date.now();
  again();
  let message;
  try {
    // https://（持ち主）.github.io/（リポジトリ名）/ から、送り先を決める
    const owner = location.hostname.split('.')[0];
    const repo = location.pathname.split('/')[1];
    // 実行の記録は公開されるので、どの動画かは暗号化して送る
    const request = JSON.stringify(await encrypt({ video_id: id }, key, box.salt, box.iterations));
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/resummarize.yml/dispatches`, {
      method: 'POST',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ref: 'main', inputs: { request } }),
    });
    if (res.ok) {
      save('redo', redo);
      toast('作り直しを依頼しました。数分後に再読み込みしてください');
      return;
    }
    message = res.status === 401 ? 'トークンの期限が切れたか、間違っています。設定から入れ直してください。'
      : [403, 404].includes(res.status) ? 'トークンの権限が足りません。設定の手順を確かめてください。'
        : `依頼できませんでした（${res.status}）。少し待って試してください。`;
  } catch {
    message = '依頼できませんでした。電波のよい所で、もう一度試してください。';
  }
  delete redo[id];
  render();
  toast(message);
}

// ---- 設定 ----
function settingsScreen() {
  const has = Boolean(load('token', ''));
  const input = h('input', { type: 'password', id: 'tk', autocomplete: 'off' });
  app.replaceChildren(
    h('button', { onclick: () => go('#/') }, '← もどる'),
    h('h1', {}, '設定'),
    h('div', { class: 'stack' },
      h('h2', {}, '「要約を作り直す」ボタンの準備'),
      h('p', {}, has ? 'この端末では設定済みです。' : 'この端末ではまだ設定していません。GitHubで作った専用のトークン（合言葉）を、最初に1回だけ入れてください。'),
      h('p', { class: 'note' }, 'トークンは、この端末の中だけに保存します。作り方は SETUP.md に書いてあります。'),
      h('form', {
        class: 'stack',
        onsubmit: (e) => {
          e.preventDefault();
          const value = input.value.trim();
          if (!value.startsWith('github_pat_')) { toast('「github_pat_」で始まるトークンを入れてください。'); return; }
          if (save('token', value)) { settingsScreen(); toast('保存しました。'); }
        },
      },
      h('label', { for: 'tk' }, has ? '新しいトークンに入れかえる' : 'トークン'), input,
      h('button', { class: 'primary', type: 'submit' }, '保存する')),
      has && h('button', { onclick: () => { forget('token'); settingsScreen(); toast('トークンを消しました。'); } }, 'トークンをこの端末から消す')),
    h('div', { class: 'stack' },
      h('h2', {}, 'この端末をロックする'),
      h('p', { class: 'note' }, '次に開くとき、パスワードを聞くようにします。既読と注目の印は残ります。'),
      h('button', {
        onclick: () => {
          forget('key');
          sessionStorage.removeItem('ytsum_key');
          location.hash = '';
          location.reload();
        },
      }, 'ロックする')));
}

// ---- 始まり ----
window.addEventListener('hashchange', () => { filter = newFilter(); shown = 30; render(); scrollTo(0, 0); });

async function start() {
  try {
    box = await fetchBox();
  } catch {
    app.replaceChildren(h('h1', {}, '動画の要約'), h('p', {}, '読み込めませんでした。電波のよい所で、もう一度試してください。'),
      h('button', { class: 'primary', onclick: () => location.reload() }, 'もう一度読み込む'));
    return;
  }
  if (!box) {
    app.replaceChildren(h('h1', {}, '動画の要約'), h('p', {}, 'まだデータがありません。最初の自動更新が終わるまでお待ちください。'));
    return;
  }
  let kept = load('key', null);
  try { kept ??= JSON.parse(sessionStorage.getItem('ytsum_key')); } catch { /* なければ聞く */ }
  if (kept?.salt === box.salt) {
    try {
      data = await decrypt(box, kept.key);
      key = kept.key;
      settleRedo();
      render();
      return;
    } catch { /* 鍵が古いときは聞き直す */ }
  }
  lockScreen();
}
start();
