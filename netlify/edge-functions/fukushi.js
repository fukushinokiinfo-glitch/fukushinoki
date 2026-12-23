// 福祉の樹：Netlifyのエッジ機能
// Googleや人がページを開いた時に、Netlifyがシートを読みに行き、求人の中身を書き込んだページを返します。
// ・トップ（/）……求人の一覧を最初から書き込む
// ・求人のページ（/?job=…）……題名・説明・Google向けの求人データ（JobPosting）と、求人の中身を書き込む
// ・事業所のページ（/?org=…）……題名・説明と、その事業所の求人の一覧
// ・エリアのページ（/area/○○.html）……その市町の求人の一覧
// ・/sitemap.xml ……求人ごとのページまで入ったサイトマップ
// 返したページは5分間Netlifyにためておくので、シートを直すと5分ほどで反映されます（アップは要りません）。

const SITE = 'https://fukushi-no-ki.com/';
const SHEET = 'https://docs.google.com/spreadsheets/d/1ckpDZAQ9f8ydxJX8J_1mv8vQkIAm20eoG9S3UVGSMyw/export?format=csv';
const AREAS = { kusatsu: '草津市', moriyama: '守山市', ritto: '栗東市', yasu: '野洲市', otsu: '大津市' };
const CACHE = 'public, durable, s-maxage=300, stale-while-revalidate=86400';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = s => esc(s).replace(/\n/g, '<br>');
const splitMulti = s => String(s || '').split(',').map(t => t.trim()).filter(Boolean);
const todayJST = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

export function parseCSV(text) {
  text = String(text || '').replace(/^﻿/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
export function parseDate(s) {
  s = String(s || '').trim(); if (!s) return '';
  const m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); if (!m) return '';
  return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}
const toNum = s => { const n = parseInt(String(s).replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 65248)).replace(/[^0-9]/g, ''), 10); return isNaN(n) ? null : n; };
const kindOf = v => /ボランティア/.test(v) ? 'volunteer' : /行政|公的|公務|官公庁/.test(v) ? 'gyosei' : '';
// サイト（index.html）と同じ作り方の求人番号
export function jobIdOf(raw) {
  const s = raw.org + '|' + raw.title + '|' + raw.employ;
  let h = 5381; for (let k = 0; k < s.length; k++) { h = ((h << 5) + h + s.charCodeAt(k)) >>> 0; }
  return 'j' + h.toString(36);
}

export function rowsToJobs(rows) {
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => String(h).trim());
  const idx = n => headers.indexOf(n);
  const group = base => headers.map((h, k) => (h === base || new RegExp('^' + base + '[0-9０-９]+$').test(h)) ? k : -1).filter(k => k >= 0);
  const pick = (r, cols) => cols.map(k => (r[k] || '').trim()).filter(Boolean).filter((v, n, a) => a.indexOf(v) === n).join(',');
  const g = { service: group('サービス種別'), qual: group('必要資格'), tags: group('特徴'), shift: group('勤務時間帯') };
  const get = (r, n) => idx(n) >= 0 ? String(r[idx(n)] || '').trim() : '';
  const t = todayJST(), out = [];
  rows.slice(1).forEach(r => {
    if (r.length < 2) return;
    if (idx('公開') >= 0 && get(r, '公開') !== '公開') return;
    const exp = parseDate(get(r, '掲載終了日'));
    if (exp && exp < t) return;
    const raw = {
      corp: get(r, '法人名'), org: get(r, '事業所名'), title: get(r, '求人タイトル'), city: get(r, '市区町村'), address: get(r, '所在地'), area: get(r, '訪問エリア'),
      line: get(r, '路線'), station: get(r, '最寄り駅'), employ: get(r, '雇用形態'), service: pick(r, g.service), shift: pick(r, g.shift), qual: pick(r, g.qual), tags: pick(r, g.tags),
      salType: get(r, '給与形態'), salMin: toNum(get(r, '給与下限')), salMax: toNum(get(r, '給与上限')), salary: get(r, '給与'), salaryDetail: get(r, '給与の詳細'),
      hours: get(r, '勤務時間・シフト'), holiday: get(r, '休日'), desc: get(r, '仕事内容'), require: get(r, '応募資格'), welcome: get(r, '歓迎する資格・経験'),
      benefits: get(r, '待遇・手当'), selection: get(r, '選考の流れ'), intro: get(r, '事業所の紹介'), tel: get(r, '連絡先電話'), web: get(r, 'ホームページ・SNS'),
      posted: parseDate(get(r, '掲載日')), updated: parseDate(get(r, '更新日')), expires: exp, plan: get(r, 'プラン'), visit: get(r, '見学'), day: get(r, '1日の流れ'), hard: get(r, '大変なところ')
    };
    raw.kind = kindOf(get(r, '区分'));
    if (raw.kind === 'volunteer') { if (!raw.salary) raw.salary = '無償（ボランティア）'; if (!raw.employ) raw.employ = 'ボランティア'; }
    if (!raw.title) raw.title = (splitMulti(raw.service)[0] || '求人') + (raw.employ ? '（' + raw.employ + '）' : '');
    raw.success = /成功報酬/.test(raw.plan || '');
    out.push({ raw, id: jobIdOf(raw) });
  });
  return out.sort((a, b) => (a.raw.success ? 1 : 0) - (b.raw.success ? 1 : 0) || (b.raw.posted || '').localeCompare(a.raw.posted || ''));
}

const EMP_MAP = { '正社員': 'FULL_TIME', 'パート': 'PART_TIME', 'アルバイト': 'PART_TIME', '契約社員': 'CONTRACTOR' };
const UNIT_MAP = { '時給': 'HOUR', '日給': 'DAY', '月給': 'MONTH', '年俸': 'YEAR' };
// サイト（index.html）の jobPostingData と同じ中身
export function jobPostingData(j) {
  const r = j.raw;
  if (!r.posted || !r.title || r.kind === 'volunteer') return null;
  const esch = s => esc(s).replace(/\n/g, '<br>');
  const parts = [['仕事内容', r.desc], ['給与', [r.salary, r.salaryDetail].filter(Boolean).join('\n')], ['勤務時間・シフト', r.hours], ['休日', r.holiday],
    ['応募資格', r.require], ['歓迎する資格・経験', r.welcome], ['待遇・手当', r.benefits], ['選考の流れ', r.selection], ['事業所の紹介', r.intro]]
    .filter(p => p[1]).map(p => '<p><b>' + p[0] + '</b><br>' + esch(p[1]) + '</p>').join('');
  const d = {
    '@context': 'https://schema.org/', '@type': 'JobPosting', title: r.title, description: parts || esch(r.title), datePosted: r.posted,
    hiringOrganization: { '@type': 'Organization', name: r.corp || r.org },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: r.city, addressRegion: '滋賀県', addressCountry: 'JP' } },
    directApply: false, identifier: { '@type': 'PropertyValue', name: r.org, value: j.id }
  };
  if (r.address) d.jobLocation.address.streetAddress = r.address;
  if (r.kind === 'gyosei') d.hiringOrganization['@type'] = 'GovernmentOrganization';
  if (/^https?:\/\//i.test(r.web)) d.hiringOrganization.sameAs = r.web;
  if (r.expires) d.validThrough = r.expires + 'T23:59';
  if (EMP_MAP[r.employ]) d.employmentType = EMP_MAP[r.employ];
  if (r.salMin && UNIT_MAP[r.salType]) d.baseSalary = { '@type': 'MonetaryAmount', currency: 'JPY', value: { '@type': 'QuantitativeValue', minValue: r.salMin, maxValue: r.salMax || r.salMin, unitText: UNIT_MAP[r.salType] } };
  return d;
}

// 一覧の1件（サイトのスクリプトが動くと、いつもの見た目に置きかわる）
const cardHTML = j => { const r = j.raw;
  return '<a class="ssr-card" href="/?job=' + j.id + '"><b>' + esc(r.title) + '</b><span>' + esc(r.org) + (r.city ? '・' + esc(r.city) : '') + '</span><span>' + esc([r.salary, r.employ].filter(Boolean).join('　')) + '</span></a>'; };
function detailHTML(j) {
  const r = j.raw, row = (k, v) => v ? '<tr><th>' + k + '</th><td>' + v + '</td></tr>' : '';
  return '<article class="ssr-job" id="ssrJob"><p class="ssr-k">' + esc(splitMulti(r.service).join('・')) + '</p><h1>' + esc(r.title) + '</h1><p class="ssr-org">' + esc(r.org) + (r.corp ? '（' + esc(r.corp) + '）' : '') + '</p>' +
    '<table>' + row('給与', nl([r.salary, r.salaryDetail].filter(Boolean).join('\n'))) + row('雇用形態', esc(r.employ)) + row('勤務地', esc(r.address || r.city)) + row('最寄り駅', esc([r.line, r.station ? r.station + '駅' : ''].filter(Boolean).join(' '))) +
    row('仕事内容', nl(r.desc)) + row('1日の流れ', nl(r.day)) + row('勤務時間・シフト', nl(r.hours)) + row('休日', nl(r.holiday)) + row('応募資格', nl(r.require || splitMulti(r.qual).join('、'))) + row('歓迎する資格・経験', nl(r.welcome)) +
    row('待遇・手当', nl(r.benefits)) + row('選考の流れ', nl(r.selection)) + row('見学', nl(r.visit)) + row('事業所の紹介', nl(r.intro)) + row('この仕事の大変なところ', nl(r.hard)) +
    row('連絡先', r.tel ? '<a href="tel:' + esc(r.tel.replace(/[^0-9+]/g, '')) + '">' + esc(r.tel) + '</a>' : '') + '</table>' +
    '<p class="ssr-n">応募は事業所へ直接どうぞ。福祉の樹は求人情報を載せているだけで、間に入ることはありません。</p></article>';
}
const SSR_CSS = '<style id="ssrCss">.ssr-list{display:grid;gap:10px}.ssr-card{display:block;background:#fff;border:1px solid #DAD4C3;border-radius:6px;padding:14px 16px;color:#25291F;text-decoration:none}.ssr-card b{display:block;font-size:16px;color:#2C4227}.ssr-card span{display:block;font-size:13px;opacity:.8}.ssr-job{background:#fff;border:1px solid #DAD4C3;border-radius:8px;padding:18px;margin:16px 0}.ssr-job h1{font-size:20px;color:#2C4227;margin:4px 0}.ssr-k{font-size:12px;color:#B4703B;margin:0}.ssr-org{margin:0 0 10px;font-size:14px}.ssr-job table{width:100%;border-collapse:collapse;font-size:13.5px}.ssr-job th{width:8em;text-align:left;vertical-align:top;background:#F5F2EA;border:1px solid #DAD4C3;padding:8px}.ssr-job td{border:1px solid #DAD4C3;padding:8px 10px}.ssr-n{font-size:12px;opacity:.75;margin:10px 0 0}</style>';
// サイトのスクリプトが求人を開いたら、最初に書き込んだ求人は消す（同じものが2つ見えないように）
const SSR_JS = '<script>(function(){var b=document.getElementById("modalBg");if(!b||!window.MutationObserver)return;new MutationObserver(function(){var s=document.getElementById("ssrJob");if(s&&(b.classList.contains("open")||getComputedStyle(b).display!=="none"))s.remove();}).observe(b,{attributes:true});})();</script>';

const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate', 'netlify-cdn-cache-control': CACHE };

let LAST_CSV = '';
// 読み込んだ求人の表を、ページの中にも入れておく（ブラウザがもう一度Googleへ取りに行くのを待たずに、すぐ一覧を出せるように）
const csvTag = () => LAST_CSV ? '<script>window.__CSV=' + JSON.stringify(LAST_CSV).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ';</script>\n' : '';
async function loadJobs() {
  for (const url of [SHEET]) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'fukushi-no-ki-edge' } });
      if (!res.ok) continue;
      const text = await res.text();
      if (/^\s*</.test(text) || !/事業所名/.test(text.slice(0, 2000))) continue;
      LAST_CSV = text;
      return rowsToJobs(parseCSV(text));
    } catch (e) { /* 次を試す */ }
  }
  throw new Error('sheet');
}
function setHead(html, title, desc, canonical, ld) {
  html = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + esc(title) + '</title>')
    .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + esc(String(desc).replace(/\s+/g, ' ').slice(0, 120)) + '">')
    .replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + esc(title) + '">')
    .replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + esc(canonical) + '">');
  html = /<link rel="canonical"[^>]*>/.test(html) ? html.replace(/<link rel="canonical"[^>]*>/, '<link rel="canonical" href="' + esc(canonical) + '">') : html.replace('</head>', '<link rel="canonical" href="' + esc(canonical) + '">\n</head>');
  if (ld) html = html.replace('</head>', '<script type="application/ld+json" id="jobPostingData">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>\n</head>');
  return html.replace('</head>', SSR_CSS + '\n</head>');
}
const listInto = (html, list, empty) => html.replace('<div class="results" id="results"></div>', '<div class="results" id="results"><div class="ssr-list">' + (list.length ? list.map(cardHTML).join('') : '<p>' + empty + '</p>') + '</div></div>')
  .replace('<div class="filter-count" id="count"></div>', '<div class="filter-count" id="count">' + list.length + '件の求人</div>');

export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/sitemap.xml') {
    let jobs = []; try { jobs = await loadJobs(); } catch (e) { return; }   // 読めない時は、置いてあるサイトマップのまま
    const t = todayJST();
    const pages = [['', t], ['guide.html', ''], ['rirekisho.html', ''], ['privacy.html', ''], ['terms.html', ''], ...Object.keys(AREAS).map(k => ['area/' + k + '.html', t])];
    const orgs = [...new Set(jobs.filter(j => !j.raw.success).map(j => j.raw.org).filter(Boolean))];
    const urls = pages.concat(jobs.map(j => ['?job=' + j.id, j.raw.updated || j.raw.posted]), orgs.map(o => ['?org=' + encodeURIComponent(o), '']));
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map(([q, d]) => '  <url><loc>' + esc(SITE + q) + '</loc>' + (d ? '<lastmod>' + d + '</lastmod>' : '') + '</url>').join('\n') + '\n</urlset>\n';
    return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'netlify-cdn-cache-control': 'public, durable, s-maxage=3600' } });
  }

  const area = (path.match(/^\/area\/([a-z]+)\.html$/) || [])[1];
  if (path !== '/' && path !== '/index.html' && !area) return;
  // シートの読み込みと、ページ本体の読み込みを同時に行う（待ち時間を短くするため）
  const [jobs, res] = await Promise.all([loadJobs().catch(() => null), context.next()]);
  if (!jobs) return res;   // シートが読めない時は、ふつうのページのまま
  if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return res;
  let html = (await res.text()).replace('</head>', (area ? '' : csvTag()) + '</head>');

  if (area) {
    const city = AREAS[area]; if (!city) return new Response(html, { status: res.status, headers: HTML_HEADERS });
    const list = jobs.filter(j => j.raw.city === city || j.raw.area.includes(city) || j.raw.area.includes(city.replace(/[市町]$/, '')));
    html = html.replace('<div class="jl" id="list"><p class="small">求人を読み込んでいます…</p></div>', '<div class="jl" id="list">' + (list.length ? list.map(j => { const r = j.raw;
      return '<a href="/?job=' + j.id + '"><b>' + esc(r.title) + '</b><span>' + esc(r.org) + '</span><span>' + esc(r.salary) + '　' + esc(r.employ) + '</span></a>'; }).join('') : '<p>いま、' + city + 'の求人は掲載されていません。ほかのエリアの求人もご覧ください。</p>') + '</div>');
    return new Response(html, { headers: HTML_HEADERS });
  }

  const jobId = url.searchParams.get('job'), org = url.searchParams.get('org');
  if (jobId) {
    const j = jobs.find(x => x.id === jobId);
    if (!j) { // 掲載が終わった、または無い求人
      html = html.replace('</head>', '<meta name="robots" content="noindex">\n</head>');
      return new Response(listInto(html, jobs, '今は公開中の求人がありません。'), { status: 404, headers: HTML_HEADERS });
    }
    const r = j.raw;
    html = setHead(html, r.title + '｜' + r.org + '｜福祉の樹', r.org + '（' + (r.city || '滋賀県') + '）の' + r.title + '。' + (r.salary || '') + '。' + (r.desc || ''), SITE + '?job=' + j.id, jobPostingData(j));
    html = html.replace('<div class="results" id="results"></div>', detailHTML(j) + '\n<div class="results" id="results"></div>').replace('</body>', SSR_JS + '\n</body>');
    return new Response(listInto(html, jobs.filter(x => x !== j), ''), { headers: HTML_HEADERS });
  }
  if (org) {
    const list = jobs.filter(x => x.raw.org === org && !x.raw.success);
    if (list.length) {
      const k = list.find(x => x.raw.intro) || list[0], city = k.raw.city || '';
      html = setHead(html, org + 'の求人' + (city ? '（' + city + '）' : '') + '｜福祉の樹', org + (city ? '（滋賀県' + city + '）' : '') + 'の求人' + list.length + '件。' + list.map(x => x.raw.title).slice(0, 3).join('、') + '。' + (k.raw.intro || ''), SITE + '?org=' + encodeURIComponent(org), null);
      return new Response(listInto(html, list, ''), { headers: HTML_HEADERS });
    }
  }
  return new Response(listInto(html.replace('</head>', SSR_CSS + '\n</head>'), jobs, '今は公開中の求人がありません。新しい求人が入ったら、ここに表示されます。'), { headers: HTML_HEADERS });
};

export const config = { path: ['/', '/index.html', '/sitemap.xml', '/area/*'], cache: 'manual' };
