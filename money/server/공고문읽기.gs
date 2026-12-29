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
    if (page.getResponseCode() !== 200 || !m) throw new Error('공고 화면에서 공고문 링크를 못 찾음');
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
  if (t && t.ok) { D.c = T.c; if (T.c1) D.c1 = T.c1; D.m = T.m; D.d = T.dates; if (T.free) D.r = 0; }
  out.ok = !!(t && t.ok);
  if (out.ok) {
    out.lines.push('납부(공고문 ' + T.page + '쪽): 계약금 ' + T.c + '%' + (T.c1 ? '(1차 ' + T.c1 / 10000 + '만원)' : '') +
      (T.m ? ' / 중도금 ' + T.m + '% ' + T.dates.length + '회(' + T.dates[0] + '~' + T.dates[T.dates.length - 1] + ')' : ' / 중도금 없음') + ' / 잔금 ' + T.j + '%');
    if (T.m) out.lines.push('중도금 이자: ' + (T.free ? '무이자' : T.later ? '후불제' : '공고문에서 확인 필요'));
  }
  if (types.length) out.link = GN_APP + '#d=' + Utilities.base64EncodeWebSafe(JSON.stringify(D), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return out;
}

// 가격표에서 계약금·중도금·잔금 찾기. raw = PDF를 ISO-8859-1 글자로 읽은 것, tops = 청약홈 API의 주택형별 최고가(만원)
function readTerms_(raw, tops) {
  const no = why => ({ ok: false, why: why });
  const pdf = pdfOpen_(raw), n = Math.min(pdf.pages.length, GN_MAX_PAGES);
  let chars = 0, best = '가격표를 못 찾음', all = '';
  for (let i = 0; i < n; i++) {
    const lines = pdf.text(i), flat = lines.join('\n').replace(/[ \t]/g, '');
    chars += flat.length; all += flat;
    if (!/계약금/.test(flat) || !/잔금/.test(flat) || !/(공급금액|분양금액|분양가|공급가격)/.test(flat)) continue;
    const t = termsOnPage_(lines, tops);
    if (!t) continue;
    if (!t.ok) { best = (i + 1) + '쪽 ' + t.why; continue; }
    t.page = i + 1;
    for (let j = i + 1; j < Math.min(pdf.pages.length, i + 4); j++) all += pdf.text(j).join('').replace(/[ \t]/g, '');
    t.later = /이자후불제/.test(all);
    t.free = !t.later && /중도금(대출)?(전액)?(이자)?무이자|무이자(중도금|조건|융자)/.test(all);
    return t;
  }
  return no(chars < 200 ? '글자를 못 읽음(그림으로 된 공고문)' : best);
}

function termsOnPage_(lines, tops) {
  const num = s => +s.replace(/,/g, ''), near = (a, b, tol) => Math.abs(a - b) <= tol;
  // 1) 가격 줄: 앞은 대지비+건축비(+부가세)=계, 뒤는 계약금·중도금·잔금을 더하면 계
  const rows = [], first = [];
  lines.forEach((ln, li) => {
    let a = (ln.match(/\d{1,3}(?:,\d{3})+/g) || []).map(num);
    if (a.length < 3) return;
    for (let s = 0; s < 3 && s < a.length - 2; s++) {   // 앞에 세대수 같은 숫자가 끼면 하나씩 버려 봄
      const b = a.slice(s);
      for (let k = 1; k <= 3 && k < b.length - 1; k++) {
        const tot = b[k], pre = b.slice(0, k).reduce((x, y) => x + y, 0), rest = b.slice(k + 1);
        if (k > 1 && pre !== tot) continue;
        if (k === 1 && pre !== tot) continue;
        if (rest.length >= 2 && near(rest.reduce((x, y) => x + y, 0), tot, 10)) { rows.push({ tot: tot, rest: rest }); first.push(li); return; }
      }
      const tot = b[0], rest = b.slice(1);   // 계만 있고 대지비·건축비가 없는 표
      if (rest.length >= 2 && near(rest.reduce((x, y) => x + y, 0), tot, 10)) { rows.push({ tot: tot, rest: rest }); first.push(li); return; }
    }
  });
  if (!rows.length) return null;
  const unit = Math.max.apply(null, rows.map(r => r.tot)) < 1e7 ? (Math.max.apply(null, rows.map(r => r.tot)) < 1e6 ? 1e4 : 1e3) : 1;   // 원 / 천원 / 만원
  const len = rows[0].rest.length;
  if (rows.some(r => r.rest.length !== len)) return { ok: false, why: '가격표 줄마다 칸 수가 다름' };
  // 2) 표 머리: 비율과 납부일
  const head = lines.slice(Math.max(0, first[0] - 14), first[0] + 1).concat(lines.slice(first[0] + 1, first[0] + 3)).join('\n').replace(/[ \t]/g, '');
  const pct = w => { const m = new RegExp(w + '[(（]?(?:총|합계)?(\\d{1,3}(?:\\.\\d+)?)%').exec(head); return m ? +m[1] : null; };
  const c = pct('계약금'), j = pct('잔금'); let mp = pct('중도금');
  if (c == null || j == null) return { ok: false, why: '표 머리에서 비율을 못 읽음' };
  if (mp == null && near(c + j, 100, 0.01)) mp = 0;
  if (mp == null || !near(c + mp + j, 100, 0.01)) return { ok: false, why: '비율 합이 100%가 아님' };
  const dates = [];
  (head.match(/(?:20)?\d{2}[.\-년\/]\d{1,2}[.\-월\/]\d{1,2}(?!\d)/g) || []).forEach(x => {
    const p = x.split(/[.\-년월\/]/).map(Number), y = p[0] < 100 ? 2000 + p[0] : p[0], d = new Date(y, p[1] - 1, p[2]);
    if (y > 2020 && d.getMonth() === p[1] - 1 && d.getDate() === p[2]) { const s = y + '-' + ('0' + p[1]).slice(-2) + '-' + ('0' + p[2]).slice(-2); if (dates.indexOf(s) < 0) dates.push(s); }
  });
  dates.sort();
  // 3) 칸 나누기: 뒤에서 잔금 → 중도금(날짜 수만큼) → 나머지는 계약금. 모든 줄에서 비율이 맞아야 함
  const nm = mp ? dates.length : 0, nc = len - 1 - nm;
  if (mp && !nm) return { ok: false, why: '중도금 납부일을 못 읽음' };
  if (nc < 1 || nc > 3) return { ok: false, why: '중도금 날짜 수와 칸 수가 안 맞음' };
  const sum = a => a.reduce((x, y) => x + y, 0);
  for (const r of rows) {
    const tol = Math.max(10 / unit, r.tot * 0.0006);   // 끝자리 맞춤 허용
    if (!near(sum(r.rest.slice(0, nc)), r.tot * c / 100, tol) || !near(sum(r.rest.slice(nc, nc + nm)), r.tot * mp / 100, tol) || !near(r.rest[len - 1], r.tot * j / 100, tol))
      return { ok: false, why: '금액이 표시된 비율과 안 맞음' };
    if (nm && r.rest.slice(nc, nc + nm).some(x => !near(x, r.tot * mp / 100 / nm, tol))) return { ok: false, why: '중도금 회차 금액이 서로 다름' };
  }
  // 4) 청약홈 API 최고가가 이 표에 있어야 같은 공고·같은 표
  const tots = rows.map(r => r.tot * unit);
  if (tops.length && !tops.some(p => tots.some(t => near(t, p * 1e4, 1e4)))) return { ok: false, why: '청약홈 최고가와 표의 금액이 다름' };
  let c1 = 0;
  if (nc === 2) {
    const a = rows[0].rest[0];
    if (rows.every(r => r.rest[0] === a) && new Set(tots).size > 1) c1 = a * unit;   // 1차가 정액
    else if (rows.length && new Set(tots).size === 1 && /정액/.test(head)) c1 = a * unit;
    else return { ok: false, why: '계약금 1차가 정액이 아님' };
    if (!/30일/.test(head)) return { ok: false, why: '계약금 2차 납부일을 못 읽음' };
  } else if (nc === 3) return { ok: false, why: '계약금이 3번 이상으로 나뉨' };
  return { ok: true, c: c, c1: c1, m: mp, j: j, dates: dates, rows: rows.length };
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
