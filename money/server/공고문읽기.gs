// 공고문 PDF에서 납부 조건을 읽어 가계부 앱 '이 집 살 수 있나' 링크 만들기 (분양공고.gs가 부름)
// AI를 쓰지 않고, 가격표의 숫자가 합계·비율·날짜 수까지 모두 맞을 때만 값을 넣는다. 하나라도 안 맞으면 그 칸은 비운다.
// 링크에는 공고 내용만 들어간다(내 자산 금액 없음). 드라이브 권한은 쓰지 않는다.

const GN_APP = 'https://twkim9777.github.io/apps/money/';
const GN_MAX_PAGES = 40;   // 앞에서부터 이만큼까지만 가격표를 찾음

// 공고 한 건 → { ok, lines: 납부 조건 설명, link, why }
function noticeInfo_(r, types) {
  const out = { ok: false, lines: [], link: '', why: '' };
  let t = null;
  try {
    const page = UrlFetchApp.fetch(r.PBLANC_URL, { muteHttpExceptions: true });
    const m = page.getContentText('UTF-8').replace(/&amp;/g, '&').match(/(?:https?:)?\/\/static\.applyhome\.co\.kr\/ai\/aia\/getAtchmnfl\.do\?[^"'\s<>)]+/);
    if (!m) throw new Error(/apply\.lh\.or\.kr/.test(page.getContentText('UTF-8')) ? '공고문이 LH청약플러스에 있음' : '공고 화면에서 공고문 링크를 못 찾음');
    const res = UrlFetchApp.fetch(m[0].replace(/^(?:https?:)?\/\//, 'https://'), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('공고문 받기 실패 ' + res.getResponseCode());
    t = readTerms_(res.getBlob().getDataAsString('ISO-8859-1'), types.map(x => x.p));
    if (!t.ok) out.why = t.why;
  } catch (e) { out.why = String(e && e.message || e).slice(0, 80); }
  const T = t && t.ok ? t : {};
  const ym = /^(\d{4})(\d{2})$/.exec(String(r.MVN_PREARNGE_YM || ''));
  const ymd = d => d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  const D = { v: 1, n: r.HOUSE_NM, u: r.PBLANC_URL, t: types.map(x => [x.k, x.p]) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(r.CNTRCT_CNCLS_BGNDE || '')) D.cd = r.CNTRCT_CNCLS_BGNDE;
  if (ym) D.md = ymd(new Date(+ym[1], +ym[2], 0));   // 입주 예정은 달까지만 나와서 그 달 말일로 둠
  if (t && t.ok) { D.c = T.c; D.m = T.m; D.d = T.dates; if (T.kind === '무이자') D.r = 0; if (T.loan) D.l = T.loan; else if (T.self) D.s = 1;
    if (T.c1) { D.c1 = T.c1; if (T.c2) D.c2 = T.c2; else if (D.cd) { const p = D.cd.split('-'); D.c2 = ymd(new Date(+p[0], +p[1] - 1, +p[2] + T.days)); } } }
  out.ok = !!(t && t.ok);
  if (out.ok) {
    out.lines.push('납부(공고문 ' + T.page + '쪽): 계약금 ' + T.c + '%' + (T.c1 ? '(1차 ' + T.c1 / 10000 + '만원)' : '') +
      (T.m ? ' / 중도금 ' + T.m + '% ' + T.dates.length + '회(' + T.dates[0].slice(0, 10) + (T.dates.length > 1 ? '~' + T.dates[T.dates.length - 1].slice(0, 10) : '') + ')' : ' / 중도금 없음') + ' / 잔금 ' + T.j + '%');
    if (T.m) out.lines.push('중도금 이자: ' + ({ 후불제: '후불제(입주 때 한꺼번에)', 유이자: '유이자(입주 전부터 냄)', 무이자: '무이자' }[T.kind] || '공고문에서 확인 필요') + (T.loan && T.loan < T.m ? ' / 대출은 분양가의 ' + T.loan + '%까지' : '') + (T.self ? ' / 직접 내야 하는 회차 있음' : ''));
  }
  if (types.length) out.link = GN_APP + '#d=' + Utilities.base64EncodeWebSafe(JSON.stringify(D), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return out;
}

// 가격표에서 계약금·중도금·잔금 찾기. raw = PDF를 ISO-8859-1 글자로 읽은 것, tops = 청약홈 API의 주택형별 최고가(만원)
function readTerms_(raw, tops) {
  const pdf = pdfOpen_(raw), n = Math.min(pdf.pages.length, GN_MAX_PAGES);
  const flat = i => i < pdf.pages.length ? pdf.text(i).join('\n').replace(/[ \t\u00a0]/g, '') : '';
  let chars = 0, best = '가격표를 못 찾음';
  for (let i = 0; i < n; i++) {
    const f = flat(i); chars += f.length;
    if (!/계약금/.test(f) || !/잔금/.test(f)) continue;
    const t = termsOnPage_(pdf.text(i));
    if (!t) continue;
    if (!t.ok) { best = (i + 1) + '쪽 ' + t.why; continue; }
    // 청약홈 API 최고가가 이 표(이어지는 쪽까지)에 있어야 같은 공고의 가격표
    let near = ''; for (let j = i; j < i + 5; j++) near += flat(j);
    const won = p => String(Math.round(p * 1e4 / t.unit)).replace(/\B(?=(\d{3})+$)/g, ',');
    if (tops.length && !tops.some(p => near.indexOf(won(p)) >= 0)) { best = (i + 1) + '쪽 청약홈 최고가가 표에 없음'; continue; }
    t.page = i + 1;
    // 중도금 이자 방식과 대출 알선 한도(분양가의 몇 %)
    if (t.m) for (let j = i; j < Math.min(pdf.pages.length, 70) && !(t.kind && t.loan); j++) {
      const x = flat(j).replace(/\n/g, '');
      if (!t.kind) t.kind = /이자후불제/.test(x) ? '후불제' : /중도금(대출)?(전액)?(이자)?무이자|무이자(중도금|조건|융자)/.test(x) ? '무이자' : /중도금.{0,20}유이자/.test(x) ? '유이자' : '';
      const l = !t.loan && /(?:공급|분양)(?:대금|금액|가격)의(?:중도금)?(\d{2})%(?:\([^)]{0,20}\))?범위/.exec(x); if (l && +l[1] <= t.m) t.loan = +l[1];
    }
    return t;
  }
  return { ok: false, why: chars < 200 ? '글자를 못 읽음(그림으로 된 공고문)' : best };
}

// 한 쪽의 가격표. 칸 나누기는 숫자로 하고, 나온 비율이 표 머리에 적혀 있는지로 확인
function termsOnPage_(lines) {
  const no = why => ({ ok: false, why: why }), sum = a => a.reduce((x, y) => x + y, 0), near = (a, b, t) => Math.abs(a - b) <= t;
  // 1) 가격 줄: 앞은 대지비+건축비(+부가세)=계, 뒤(계약금·중도금·잔금)를 더해도 계
  const byLen = {}, seen = {};
  lines.forEach((ln, li) => {
    const a = (ln.match(/\d{1,3}(?:,\d{3})+/g) || []).map(x => +x.replace(/,/g, ''));
    for (let s = 0; s < 3 && s + 3 <= a.length; s++) {   // 앞에 다른 숫자가 끼면 하나씩 버려 봄
      const b = a.slice(s);
      for (let k = 3; k >= 0; k--) {
        if (k === 1 || k >= b.length - 2 || (k && sum(b.slice(0, k)) !== b[k])) continue;
        const rest = b.slice(k + 1);
        if (near(sum(rest), b[k], 10)) { (byLen[rest.length] = byLen[rest.length] || []).push({ tot: b[k], rest: rest, li: li }); return; }
      }
    }
  });
  const len = +Object.keys(byLen).sort((x, y) => byLen[y].length - byLen[x].length)[0]; if (!len) return null;
  const rows = byLen[len], max = Math.max.apply(null, rows.map(r => r.tot)), unit = max >= 1e7 ? 1 : max >= 1e5 ? 1e3 : 1e4;   // 원 / 천원 / 만원
  // 2) 표 머리(표 제목이나 단위 줄 아래)
  let top = Math.max(0, rows[0].li - 14);
  for (let i = top; i < rows[0].li; i++) if (/■|□|단\s*위/.test(lines[i])) top = i;
  if (/기존|변경\s*전/.test(lines.slice(Math.max(0, top - 2), rows[0].li).join(''))) return no('정정 전 표');
  const hl = lines.slice(top, rows[0].li + 2), head = hl.join('\n').replace(/[ \t\u00a0]/g, ''), dates = [];
  hl.forEach(l => (l.match(/(?:20\d{2}|[‘'’`]\s?\d{2})\s?[.\-\/년]\s?\d{1,2}\s?[.\-\/월]\s?\d{1,2}(?!\d)/g) || []).forEach(x => {
    const p = x.match(/\d+/g).map(Number), y = p[0] < 100 ? 2000 + p[0] : p[0], d = new Date(y, p[1] - 1, p[2]);
    if (d.getMonth() !== p[1] - 1 || d.getDate() !== p[2]) return;
    const s = y + '-' + ('0' + p[1]).slice(-2) + '-' + ('0' + p[2]).slice(-2); if (!seen[s]) { seen[s] = 1; dates.push(s); }
  }));
  dates.sort();
  // 3) 계약금 nc칸 + 중도금 nm칸 + 잔금 nj칸 중에서, 모든 줄의 비율이 같고 그 비율이 표 머리에 적힌 것만
  const pcts = {}; (head.match(/\d{1,3}(?:\.\d+)?(?=%)/g) || []).forEach(x => { pcts[+x] = 1; });
  const rate = (i, j) => {   // 그 칸들의 합이 모든 줄에서 같은 비율이면 그 비율
    const p = Math.round(sum(rows[0].rest.slice(i, j)) / rows[0].tot * 1000) / 10;
    return rows.every(r => near(sum(r.rest.slice(i, j)), r.tot * p / 100, Math.max(10 / unit, r.tot * 0.0006))) ? p : null;
  };
  const found = [];
  for (let nc = 1; nc <= 2; nc++) for (let nj = 1; nj <= 2; nj++) {
    const nm = len - nc - nj; if (nm < 0) continue;
    const c = rate(0, nc), m = nm ? rate(nc, nc + nm) : 0, j = rate(len - nj, len);
    if (c == null || m == null || j == null || !pcts[c] || !pcts[j] || (nm && !pcts[m]) || !near(c + m + j, 100, 0.01) || c > 30 || (nm > 0) !== /중도금/.test(head)) continue;
    // 중도금 날짜: 회차 수와 같거나, 하나 더 많으면 첫 날짜는 계약금 2차, 하나뿐이면 모두 그날
    let md = null, c2 = '';
    if (!nm) md = []; else if (dates.length === nm) md = dates; else if (dates.length === nm + 1 && nc === 2) { md = dates.slice(1); c2 = dates[0]; } else if (dates.length === 1) md = dates;
    if (!md) { found.push({ bad: '중도금 납부일이 ' + nm + '회와 안 맞음(' + dates.length + '개 읽음)' }); continue; }
    let ps = null;
    if (nm > 1 && md.length === nm) { ps = []; for (let i = 0; i < nm; i++) ps.push(rate(nc + i, nc + i + 1)); if (ps.some(x => x == null)) { found.push({ bad: '중도금 회차 비율이 줄마다 다름' }); continue; } if (ps.every(x => x === ps[0])) ps = null; }
    found.push({ c: c, m: m, j: j, nc: nc, md: md, ps: ps, c2: c2 });
  }
  const good = found.filter(x => !x.bad);
  if (!good.length) return no(found.length ? found[0].bad : '금액이 표 머리의 비율과 안 맞음');
  if (good.length > 1) return no('칸을 한 가지로 못 나눔');
  const g = good[0], out = { ok: true, unit: unit, c: g.c, m: g.m, j: g.j, dates: g.md.map((d, i) => g.ps ? d + ' ' + g.ps[i] + '%' : d), rows: rows.length, c1: 0, c2: '', days: 0, kind: '', loan: 0, self: /자납/.test(head) };
  if (g.nc === 2) {   // 1차 정액 + 나머지. 정액이 아니거나 2차 기한을 모르면 계약일에 전부 내는 것으로 둠(더 엄격한 쪽)
    const a = rows[0].rest[0], dd = /(\d{1,2})일이내/.exec(head);
    const flatAmt = rows.every(r => r.rest[0] === a) && (rows.some(r => r.tot !== rows[0].tot) || (a * unit) % 1e6 === 0);
    if (g.c2) out.c2 = g.c2; else if (dd) out.days = +dd[1]; else if (/1개월이내/.test(head)) out.days = 30;
    if (flatAmt && (out.c2 || out.days)) out.c1 = a * unit; else { out.c2 = ''; out.days = 0; }
  }
  return out;
}

/* ───── PDF 글자 읽기 ───── */
function pdfOpen_(raw) {
  if (raw.slice(0, 5) !== '%PDF-') throw new Error('PDF가 아님');
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(raw)) throw new Error('암호가 걸린 공고문');
  const at = {}, inl = {}, cache = {}; let m;
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  while ((m = re.exec(raw))) at[m[1]] = m.index + m[0].length;
  const dictEnd = (s, i) => {   // s[i]가 '<<' 로 시작할 때 끝 위치
    let d = 0;
    for (; i < s.length; i++) {
      if (s[i] === '(') { for (let p = 1; p && ++i < s.length;) { if (s[i] === '\\') i++; else if (s[i] === '(') p++; else if (s[i] === ')') p--; } }
      else if (s[i] === '<' && s[i + 1] === '<') { d++; i++; }
      else if (s[i] === '>' && s[i + 1] === '>') { d--; i++; if (!d) return i + 1; }
    }
    return s.length;
  };
  const body = id => {
    if (inl[id] != null) return inl[id];
    if (at[id] == null) return '';
    const i = at[id], k = raw.slice(i, i + 40).search(/\S/);
    if (raw.substr(i + k, 2) === '<<') return raw.slice(i + k, dictEnd(raw, i + k));
    return raw.slice(i, Math.min(raw.length, raw.indexOf('endobj', i)));
  };
  const deref = v => { const r = /^\s*(\d+)\s+\d+\s+R\b/.exec(v || ''); return r ? body(r[1]) : v || ''; };
  // 사전에서 키 값 하나(글자 그대로)
  const get = (d, key) => {
    let i = d.indexOf('<<'); if (i < 0) return ''; i += 2;
    while (i < d.length) {
      const c = d[i];
      if (c === '>' && d[i + 1] === '>') return '';
      if (c !== '/') { i++; continue; }
      const nm = /^\/[^\s\/<>\[\]()]*/.exec(d.slice(i, i + 80))[0]; i += nm.length;
      while (/\s/.test(d[i] || '')) i++;
      const st = i;
      if (d[i] === '<' && d[i + 1] === '<') i = dictEnd(d, i);
      else if (d[i] === '[') { let p = 0; do { if (d[i] === '[') p++; else if (d[i] === ']') p--; i++; } while (p && i < d.length); }
      else if (d[i] === '(') { let p = 0; do { if (d[i] === '\\') i++; else if (d[i] === '(') p++; else if (d[i] === ')') p--; i++; } while (p && i < d.length); }
      else if (d[i] === '<') i = d.indexOf('>', i) + 1;
      else { const v = /^(\d+\s+\d+\s+R\b|\/?[^\s\/<>\[\]()]+)/.exec(d.slice(i, i + 120)); i += v ? v[0].length : 1; }
      if (nm === '/' + key) return d.slice(st, i);
    }
    return '';
  };
  const stream = id => {
    if (at[id] == null) return '';
    const d = body(id); let s = raw.indexOf('stream', at[id] + d.length - 2); if (s < 0) return '';
    s += 6; if (raw[s] === '\r') s++; if (raw[s] === '\n') s++;
    const len = parseInt(deref(get(d, 'Length')), 10);
    let e = len > 0 && /^\s*endstream/.test(raw.substr(s + len, 14)) ? s + len : raw.indexOf('endstream', s);
    const f = get(d, 'Filter');
    if (/FlateDecode/.test(f)) return inflate_(raw, s + 2, e);
    return f && f !== '[]' ? '' : raw.slice(s, e);
  };
  Object.keys(at).forEach(id => {   // 묶음 객체(ObjStm)
    if (raw.slice(at[id], at[id] + 300).indexOf('/ObjStm') < 0) return;
    const d = body(id); if (!/ObjStm/.test(get(d, 'Type'))) return;
    const s = stream(id), first = parseInt(deref(get(d, 'First')), 10), h = s.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i + 1 < h.length; i += 2) if (at[h[i]] == null) inl[h[i]] = s.slice(first + h[i + 1], i + 3 < h.length ? first + h[i + 3] : s.length).trim();
  });
  const ids = v => (v.match(/\d+\s+\d+\s+R/g) || []).map(x => x.split(/\s+/)[0]);
  // 쪽 순서
  const pages = [], seen = {};
  const walk = (id, res) => {
    if (seen[id]) return; seen[id] = 1;
    const d = body(id), r = get(d, 'Resources') || res, kids = get(d, 'Kids');
    if (kids) ids(deref(kids)).forEach(k => walk(k, r)); else if (/\/Page\b/.test(get(d, 'Type'))) pages.push({ d: d, res: r });
  };
  let root = ''; Object.keys(at).concat(Object.keys(inl)).forEach(id => { const d = body(id); if (d.length < 5000 && /^\/Catalog/.test(get(d, 'Type'))) root = d; });
  const pr = ids(get(root, 'Pages'))[0]; if (!pr) throw new Error('PDF 쪽 정보를 못 읽음');
  walk(pr, '');
  const font = ref => {
    if (cache[ref]) return cache[ref];
    const d = deref(ref), two = /Type0/.test(get(d, 'Subtype')), f = { two: two, map: {}, w: {}, dw: two ? 1000 : 500, bad: false };
    const tu = ids(get(d, 'ToUnicode'))[0];
    if (tu) {
      const s = stream(tu), u = h => { let o = ''; for (let i = 0; i + 3 < h.length + 0 || i + 4 <= h.length; i += 4) o += String.fromCharCode(parseInt(h.substr(i, 4), 16)); return o; };
      (s.match(/beginbfchar[\s\S]*?endbfchar/g) || []).forEach(b => { const r = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f\s]+)>/g; let x; while ((x = r.exec(b))) f.map[parseInt(x[1], 16)] = u(x[2].replace(/\s/g, '')); });
      (s.match(/beginbfrange[\s\S]*?endbfrange/g) || []).forEach(b => { const r = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f\s]+)>|\[([^\]]*)\])/g; let x;
        while ((x = r.exec(b))) { const a = parseInt(x[1], 16), z = Math.min(parseInt(x[2], 16), a + 65535);
          if (x[3]) { const h = x[3].replace(/\s/g, ''), hd = u(h.slice(0, -4)), l = parseInt(h.slice(-4), 16); for (let i = a; i <= z; i++) f.map[i] = hd + String.fromCharCode(l + i - a); }
          else (x[4].match(/<([0-9A-Fa-f]+)>/g) || []).forEach((h, i) => { f.map[a + i] = u(h.slice(1, -1)); }); } });
    } else f.bad = two;
    if (two) {
      const df = deref('' + (ids(deref(get(d, 'DescendantFonts')))[0] || '') + ' 0 R'), dw = parseFloat(get(df, 'DW')); if (dw >= 0) f.dw = dw;
      const W = deref(get(df, 'W')).replace(/^\s*\[/, ''), r = /(\d+)\s*\[([^\]]*)\]|(\d+)\s+(\d+)\s+([\d.]+)/g; let x;
      while ((x = r.exec(W))) { if (x[2] != null) x[2].trim().split(/\s+/).forEach((v, i) => { f.w[+x[1] + i] = +v; }); else for (let i = +x[3]; i <= +x[4] && i < +x[3] + 65536; i++) f.w[i] = +x[5]; }
    } else { const fc = parseInt(deref(get(d, 'FirstChar')), 10) || 0; (deref(get(d, 'Widths')).match(/[\d.]+/g) || []).forEach((v, i) => { f.w[fc + i] = +v; }); }
    return (cache[ref] = f);
  };
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  const run = (src, res, ctm, put, depth) => {
    const R = deref(res), fonts = deref(get(R, 'Font')), xo = deref(get(R, 'XObject')), I = [1, 0, 0, 1, 0, 0];
    let st = [], g = { m: ctm, f: null, fs: 1, tc: 0, tw: 0, tz: 1, tl: 0 }, tm = I, lm = I, op = [];
    const show = s => {
      const f = g.f; if (!f) return; const step = f.two ? 2 : 1;
      for (let i = 0; i + step <= s.length; i += step) {
        const c = step === 2 ? s.charCodeAt(i) * 256 + s.charCodeAt(i + 1) : s.charCodeAt(i), w = (f.w[c] != null ? f.w[c] : f.dw) / 1000;
        const M = mul(tm, g.m), adv = (w * g.fs + g.tc + (step === 1 && c === 32 ? g.tw : 0)) * g.tz, ch = f.map[c] != null ? f.map[c] : f.two ? '' : String.fromCharCode(c);
        if (ch) put(M[4], M[5], Math.abs(w * g.fs * g.tz * Math.sqrt(M[0] * M[0] + M[1] * M[1])), Math.abs(g.fs) * Math.sqrt(M[2] * M[2] + M[3] * M[3]), ch);
        tm = mul([1, 0, 0, 1, adv, 0], tm);
      }
    };
    const nl = (x, y) => { lm = mul([1, 0, 0, 1, x, y], lm); tm = lm; };
    const esc = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
    const tk = /\((?:[^()\\]|\\[\s\S])*\)|<[0-9A-Fa-f\s]*>|<<|>>|\[|\]|\/[^\s\/<>\[\]()]*|[+\-]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+[01]?|\(/g; let x;
    const str = t => t[0] === '<' ? (h => { let o = ''; if (h.length % 2) h += '0'; for (let i = 0; i < h.length; i += 2) o += String.fromCharCode(parseInt(h.substr(i, 2), 16)); return o; })(t.slice(1, -1).replace(/\s/g, ''))
      : t.slice(1, -1).replace(/\\(\r\n|[0-7]{1,3}|[\s\S])/g, (a, e) => /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8) & 255) : /^[\r\n]/.test(e) ? '' : esc[e] || e);
    while ((x = tk.exec(src))) {
      let t = x[0];
      if (t === '(') { let i = x.index + 1, p = 1; for (; p && i < src.length; i++) { if (src[i] === '\\') i++; else if (src[i] === '(') p++; else if (src[i] === ')') p--; } t = src.slice(x.index, i); tk.lastIndex = i; }   // 괄호가 겹친 글자
      const c0 = t[0];
      if (c0 === '(' || (c0 === '<' && t !== '<<') || c0 === '/' || c0 === '[' || c0 === ']' || /[\d.+\-]/.test(c0) || t === '<<' || t === '>>') { op.push(t); if (op.length > 20000) op = []; continue; }
      const n = i => parseFloat(op[op.length - i]) || 0;
      switch (t) {
        case 'q': st.push(Object.assign({}, g)); break;
        case 'Q': if (st.length) g = st.pop(); break;
        case 'cm': g.m = mul([n(6), n(5), n(4), n(3), n(2), n(1)], g.m); break;
        case 'BT': tm = lm = I; break;
        case 'Tf': { const r = get(fonts, (op[op.length - 2] || '').slice(1)); g.f = r ? font(r) : null; g.fs = n(1); break; }
        case 'Tc': g.tc = n(1); break; case 'Tw': g.tw = n(1); break; case 'Tz': g.tz = n(1) / 100; break; case 'TL': g.tl = n(1); break;
        case 'Td': nl(n(2), n(1)); break; case 'TD': g.tl = -n(1); nl(n(2), n(1)); break; case 'T*': nl(0, -g.tl); break;
        case 'Tm': tm = lm = [n(6), n(5), n(4), n(3), n(2), n(1)]; break;
        case 'Tj': if (op.length) show(str(op[op.length - 1])); break;
        case "'": nl(0, -g.tl); if (op.length) show(str(op[op.length - 1])); break;
        case '"': g.tw = n(3); g.tc = n(2); nl(0, -g.tl); if (op.length) show(str(op[op.length - 1])); break;
        case 'TJ': op.forEach(a => { if (a[0] === '(' || (a[0] === '<' && a !== '<<')) show(str(a)); else if (/^[+\-\d.]/.test(a)) tm = mul([1, 0, 0, 1, -a / 1000 * g.fs * g.tz, 0], tm); }); break;
        case 'Do': { const r = ids(get(xo, (op[op.length - 1] || '').slice(1)))[0];
          if (r && depth < 4) { const d = body(r); if (/Form/.test(get(d, 'Subtype'))) { const mm = (get(d, 'Matrix').match(/[+\-\d.]+/g) || [1, 0, 0, 1, 0, 0]).map(Number); run(stream(r), get(d, 'Resources') || res, mul(mm, g.m), put, depth + 1); } } break; }
        case 'BI': { const e = src.indexOf('EI', tk.lastIndex); if (e > 0) tk.lastIndex = e + 2; break; }
      }
      op = [];
    }
  };
  return { pages: pages, text: i => {
    const p = pages[i]; if (p.lines) return p.lines;
    const cs = []; let ct = get(p.d, 'Contents'); const one = ids(ct); if (one.length === 1 && at[one[0]] != null && raw.slice(at[one[0]], at[one[0]] + 400).indexOf('stream') < 0) ct = body(one[0]);
    run(ids(ct).map(stream).join('\n'), p.res, [1, 0, 0, 1, 0, 0], (x, y, w, h, c) => cs.push({ x: x, y: y, w: w, h: h, c: c }), 0);
    cs.sort((a, b) => b.y - a.y || a.x - b.x);
    const L = []; let cur = null;
    cs.forEach(c => { if (!cur || Math.abs(cur.y - c.y) > Math.max(1.2, c.h * 0.3)) L.push(cur = { y: c.y, a: [] }); cur.a.push(c); });
    return (p.lines = L.map(l => { l.a.sort((a, b) => a.x - b.x); let s = '', e = null; l.a.forEach(c => { if (e != null && c.x < e - c.w * 0.7 && s.slice(-1) === c.c) return; if (e != null && c.x - e > c.h * 0.18) s += ' '; s += c.c; e = c.x + c.w; }); return s; }));
  } };
}

// 압축 풀기(zlib의 deflate 부분)
function inflate_(s, p, end) {
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let buf = 0, cnt = 0, out = new Uint8Array(1 << 16), o = 0;
  const bits = n => { while (cnt < n) { if (p >= end) throw new Error('압축이 끊김'); buf |= (s.charCodeAt(p++) & 255) << cnt; cnt += 8; } const v = buf & ((1 << n) - 1); buf >>>= n; cnt -= n; return v; };
  const tree = ls => { const c = new Uint16Array(16), of = new Uint16Array(16), sy = []; ls.forEach(l => c[l]++); c[0] = 0; for (let i = 1; i < 16; i++) of[i] = of[i - 1] + c[i - 1]; ls.forEach((l, i) => { if (l) sy[of[l]++] = i; }); return { c: c, s: sy }; };
  const sym = t => { let code = 0, first = 0, ix = 0; for (let l = 1; l < 16; l++) { code |= bits(1); const n = t.c[l]; if (code - n < first) return t.s[ix + code - first]; ix += n; first = (first + n) << 1; code <<= 1; } throw new Error('압축 오류'); };
  const room = n => { if (o + n > out.length) { const b = new Uint8Array(Math.max(out.length * 2, o + n)); b.set(out); out = b; } };
  for (let last = 0; !last;) {
    last = bits(1); const ty = bits(2);
    if (ty === 0) { buf = cnt = 0; const n = (s.charCodeAt(p) & 255) | (s.charCodeAt(p + 1) & 255) << 8; p += 4; room(n); for (let i = 0; i < n; i++) out[o++] = s.charCodeAt(p++); continue; }
    if (ty === 3) throw new Error('압축 오류');
    let lt, dt;
    if (ty === 1) { const a = []; for (let i = 0; i < 288; i++) a.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8); lt = tree(a); dt = tree(new Array(30).fill(5)); }
    else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Array(19).fill(0), od = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      for (let i = 0; i < nc; i++) cl[od[i]] = bits(3);
      const ct = tree(cl), a = [];
      while (a.length < nl + nd) { const v = sym(ct); if (v < 16) a.push(v); else { const k = v === 16 ? a[a.length - 1] : 0; let r = v === 16 ? 3 + bits(2) : v === 17 ? 3 + bits(3) : 11 + bits(7); while (r--) a.push(k); } }
      lt = tree(a.slice(0, nl)); dt = tree(a.slice(nl));
    }
    for (;;) {
      const v = sym(lt); if (v === 256) break;
      if (v < 256) { room(1); out[o++] = v; continue; }
      const len = LB[v - 257] + bits(LE[v - 257]), ds = sym(dt), dist = DB[ds] + bits(DE[ds]); room(len);
      for (let i = 0; i < len; i++, o++) out[o] = out[o - dist];
    }
  }
  const parts = []; for (let i = 0; i < o; i += 8192) parts.push(String.fromCharCode.apply(null, out.subarray(i, Math.min(o, i + 8192))));
  return parts.join('');
}

/* ───── 분양공고.gs에서 부르는 것 ───── */
// 주택형별 최고가: [{ k: '59A', p: 43950(만원) }]
function byTypes_(r) {
  const fn = r._kind === '일반' ? 'getAPTLttotPblancMdl' : 'getRemndrLttotPblancMdl';
  try {
    const key = PropertiesService.getScriptProperties().getProperty('BY_API_KEY');
    const url = BY_BASE + fn + '?page=1&perPage=50&returnType=JSON&' + encodeURIComponent('cond[HOUSE_MANAGE_NO::EQ]') + '=' + r.HOUSE_MANAGE_NO + '&serviceKey=' + encodeURIComponent(key);
    const data = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText()).data || [], by = {};
    data.filter(m => !m.PBLANC_NO || !r.PBLANC_NO || String(m.PBLANC_NO) === String(r.PBLANC_NO)).forEach(m => {
      const h = /^0*(\d+)(?:\.\d+)?\s*(.*)$/.exec(String(m.HOUSE_TY || '').trim()), amt = Number(String(m.LTTOT_TOP_AMOUNT || 0).replace(/,/g, ''));
      if (h && amt > 0) by[h[1] + h[2]] = Math.max(by[h[1] + h[2]] || 0, amt);
    });
    return Object.keys(by).sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || (a < b ? -1 : 1)).map(k => ({ k: k, p: by[k] }));
  } catch (e) { return []; }
}

// 새 공고마다 정기알림 봇으로 판정 링크 보내기. 여기서 실패해도 분양 확인 자체는 끝난 뒤라 영향이 없다
function sendNoticeLinks_(infos) {
  infos.forEach(x => {
    if (!x.info.link) return;
    try {
      faSend(['[자금 판정] ' + x.r.HOUSE_NM].concat(x.info.ok ? x.info.lines : ['납부 조건을 못 읽었어요(' + x.info.why + '). 공고문을 보고 그 칸만 채워 주세요.'], ['누르면 가계부에 채워져요', x.info.link]).join('\n'));
    } catch (e) { Logger.log('판정 링크 못 보냄: ' + e); }
  });
}

// 시험: 최근 공고(전국)를 읽어 보고 로그만 남김. 알림·기록 없음
function testNotices() {
  const from = Utilities.formatDate(new Date(Date.now() - 45 * 86400000), 'Asia/Seoul', 'yyyy-MM-dd'), t0 = Date.now(); let ok = 0, n = 0;
  byGet('getAPTLttotPblancDetail', from).slice(0, 25).forEach(r => {
    if (Date.now() - t0 > 270000) return;
    r._kind = '일반'; const ty = byTypes_(r), s = Date.now(), i = noticeInfo_(r, ty); n++; if (i.ok) ok++;
    Logger.log((i.ok ? 'O ' : 'X ') + r.HOUSE_MANAGE_NO + ' ' + r.HOUSE_NM + ' | ' + ty.length + '형 | ' + (i.ok ? i.lines.join(' | ') : i.why) + ' | ' + (Date.now() - s) + 'ms');
  });
  Logger.log('읽음 ' + ok + '/' + n);
}
