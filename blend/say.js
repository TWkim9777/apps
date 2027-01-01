/* 말한 한 줄 → 프로젝트·차수·샘플로 나누기 (AI 없이 되는 부분).
   순서: 이름 → 몇 종 → 샘플 이름들. 예) 청담 맥주 4종 기존 필터링한거 필터링안한거 탱크 */
(function (root) {
  var NATIVE = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
  var SINO = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10, 십일: 11, 십이: 12 };
  var TAIL = '(이고|인데|이야|이에요|입니다|으로|은|는|이)?(?=[\\s,]|$)';
  var LOOSE = /에서|받은|받아|마신|가져온|줬|앞에|뒤에|앞의|뒤의|나머지|처음|마지막|하나는|둘은|개는|이래|래$|라고|같은|말고|빼고/;
  var MAX = 12;
  function alt(m) { return Object.keys(m).sort(function (a, b) { return b.length - a.length; }).join('|'); }
  /** 띄어쓰기·대소문자·기호 차이는 같은 이름으로 본다 */
  function key(s) { return String(s || '').toLowerCase().replace(/[\s\-_.·'’"]/g, ''); }

  /** '4종', '4 종', '네 종', '네종', '사종', '네 가지' 자리를 모두 찾는다 */
  function counts(t) {
    var out = [], m, re;
    re = new RegExp('(^|[\\s,])(\\d{1,2})\\s*(종류|종|가지|개)' + TAIL, 'g');
    while ((m = re.exec(t))) { out.push({ at: m.index + m[1].length, end: re.lastIndex, n: +m[2] }); }
    re = new RegExp('(^|[\\s,])(' + alt(NATIVE) + ')\\s*(종류|종|가지|개)' + TAIL, 'g');
    while ((m = re.exec(t))) { out.push({ at: m.index + m[1].length, end: re.lastIndex, n: NATIVE[m[2]], saison: /^[\s,]?세종$/.test(m[0]) }); }
    re = new RegExp('(^|[\\s,])(' + alt(SINO) + ')(종류|종)' + TAIL, 'g');
    while ((m = re.exec(t))) { out.push({ at: m.index + m[1].length, end: re.lastIndex, n: SINO[m[2]] }); }
    return out.sort(function (a, b) { return a.at - b.at; }).filter(function (x) { return x.n > 0 && t.slice(0, x.at).replace(/[\s,]/g, ''); });
  }

  var ABV = /^(\d+(?:\.\d+)?)도$/;
  function words(t) { return t.split(/\s+/).filter(Boolean); }
  /** '필터링 안 한 거'처럼 띄어 적힌 말을 한 이름으로 붙인다 */
  function glue(w, num) {
    var out = [], open = false;
    w.forEach(function (x, i) {
      var back = /^((안|못|덜)?(한|된|했던|하는)(거|것|꺼|건)?|거|것|꺼|건)$/.test(x) || (/^(안|못|덜)$/.test(x) && /^(한|된|했|하|거른|걸)/.test(w[i + 1] || '')) || (num && /^\d{1,3}(번|호)?$/.test(x));
      if (out.length && !ABV.test(x) && !ABV.test(out[out.length - 1]) && (back || open)) out[out.length - 1] += ' ' + x;
      else out.push(x);
      open = /^(안|못|덜)$/.test(x) && back;
    });
    return out;
  }
  function pair(list) {
    var s = [], loose = [];
    list.forEach(function (x) {
      var m = ABV.exec(x);
      if (!m) s.push({ name: x, abv: '' });
      else { loose.push(+m[1]); if (s.length && s[s.length - 1].abv === '') s[s.length - 1].abv = +m[1]; }
    });
    return { s: s, abv: loose };
  }
  function numbered(n) { var r = []; for (var i = 1; i <= n; i++) r.push({ name: i + '번', abv: '' }); return r; }

  function names(rest, n) {
    var all = null;
    rest = rest.replace(/(^|\s)(?:전부|모두|둘\s*다|다)\s+(\d+(?:\.\d+)?도)(?=[\s,]|$)/, function (_, a, b) { all = parseFloat(b); return a; }).trim();
    var r, sep = /[,\n/]|\s그리고\s/.test(rest);
    if (sep) {
      var one = rest.split(/[,\n/]|\s그리고\s/).map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) {
        var a = '', nm = words(x).filter(function (w) { var m = ABV.exec(w); if (m) a = +m[1]; return !m; }).join(' ');
        return { name: nm, abv: a };
      });
      if (one.every(function (x) { return !x.name; })) r = { s: [], abv: one.map(function (x) { return x.abv; }) };
      else r = { s: one.filter(function (x) { return x.name; }), abv: one.map(function (x) { return x.abv; }).filter(function (x) { return x !== ''; }) };
    } else {
      var w = words(rest).map(function (x, i, a) { return i < a.length - 1 ? x.replace(/^(.{2,}?)(이랑|랑|하고)$/, '$1') : x; });
      var tries = [pair(glue(w)), pair(glue(w, true)), pair(w)];
      r = tries.filter(function (x) { return n && x.s.length === n; })[0] || tries[0];
    }
    if (n && !r.s.length) r.s = numbered(n);
    if (r.abv.length === r.s.length && r.abv.length) r.s.forEach(function (x, i) { x.abv = r.abv[i]; });
    if (all !== null) r.s.forEach(function (x) { x.abv = all; });
    r.sep = sep;
    return r;
  }

  function near(p, projs) {
    var k = key(p); if (k.length < 3) return '';
    var hit = projs.filter(function (x) { var q = key(x); return q !== k && (q.indexOf(k) === 0 || k.indexOf(q) === 0 || (k.length >= 5 && dist1(k, q))); });
    return hit.length === 1 ? hit[0] : '';
  }
  function dist1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  }

  /** 답: project, round(말했을 때만), n, samples, known, suggest, note(저장은 됨), issue(저장 안 됨), ai(AI에 보낼 것) */
  function parse(text, projs) {
    projs = projs || [];
    var t = String(text || '').replace(/\s*[.!?]+\s*$/, '').replace(/[.]\s+/g, ', ').replace(/[，、]/g, ',').replace(/[ \t]+/g, ' ').trim();
    t = t.replace(/\s*(추가|등록|저장|입력|기록)?\s*(해\s?줘|넣어\s?줘|할게)$/, '').replace(/(\d+종류?)\s*(추가|등록|저장)$/, '$1');
    t = t.replace(/도수\s*(?=\d)/g, '').replace(/(\d+(?:\.\d+)?)\s*(도|%|퍼센트|프로)(?=[\s,]|$)/g, '$1도');
    if (!t) return null;
    var r = { project: '', round: null, n: null, samples: [], known: false, suggest: '', note: '', issue: '', ai: null };
    function takeRound(s, first) {
      return s.replace(new RegExp((first ? '^\\s*()' : '(^|\\s)') + '(\\d{1,3}|' + alt(SINO) + ')(\\s?)차(?=[\\s,]|$)'), function (m, a, b, sp) {
        if (!/\d/.test(b) && sp) return m;
        r.round = SINO[b] || +b; return ' ';
      });
    }
    var cs = counts(t), c;
    if (cs.length > 1) cs = cs.filter(function (x) { return !x.saison; }).concat(cs.filter(function (x) { return x.saison; }));
    c = cs[0];
    if (c && c.saison) { // '세종'은 맥주 이름(세종 에일)일 수도 있다
      var left = words(t.slice(c.end));
      if (left.length && left.length < 3) c = null;
    }
    var head, rest;
    if (c) { head = t.slice(0, c.at); rest = t.slice(c.end).replace(/^[\s,]+/, ''); r.n = c.n; }
    else { // 몇 종인지 안 말했어도, 이미 있는 프로젝트로 시작하면 그 뒤를 샘플 이름으로 본다
      var w = words(t.replace(/,/g, ' , ')), hit = 0;
      for (var i = w.length; i > 0 && !hit; i--) { var k = key(w.slice(0, i).join('')); if (projs.some(function (p) { return key(p) === k; })) hit = i; }
      head = hit ? w.slice(0, hit).join(' ') : t; rest = hit ? w.slice(hit).join(' ').replace(/ , /g, ', ').replace(/^[\s,]+/, '') : '';
    }
    head = takeRound(head); if (r.round === null) rest = takeRound(rest, true).trim();
    var ha = []; head = head.replace(/(^|\s)(\d+(?:\.\d+)?)도(?=[\s,]|$)/g, function (_, a, b) { ha.push(+b); return a; });
    head = head.replace(/[\s,]+/g, ' ').trim().replace(/\s*(샘플|시음)$/, '').trim();
    var same = projs.filter(function (p) { return key(p) === key(head); })[0];
    r.project = same || head; r.known = !!same; if (!same) r.suggest = near(head, projs);
    if (!c && /^(\d{1,2}|[가-힣]{1,2})\s*(종류|종|가지|개)$/.test(head) && !same) r.project = '';
    if (!r.project) { r.issue = '프로젝트 이름을 먼저 말해 주세요.'; return r; }

    if (r.n && r.n > MAX) { r.issue = '한 번에 ' + MAX + '종까지만 돼요.'; return r; }
    var looseHead = !same && LOOSE.test(head), looseRest = LOOSE.test(rest);
    var g = names(rest, r.n); r.samples = g.s;
    if (!r.n) {
      if (!r.samples.length) r.samples = numbered(1);
      if (!same) { r.note = '몇 종인지 못 들어서 1종으로 잡았어요'; if (words(head).length >= 4) looseHead = true; }
    }
    if (ha.length === 1) r.samples.forEach(function (x) { if (x.abv === '') x.abv = ha[0]; });
    else if (ha.length && ha.length === r.samples.length) r.samples.forEach(function (x, j) { x.abv = ha[j]; });
    var got = r.samples.length;
    if (r.n && got !== r.n) r.issue = r.n + '종인데 ' + got + '개' + (got < r.n ? '만' : '로') + ' 들렸어요.';
    if (looseHead) r.ai = { full: true, text: t };
    else if (looseRest || (r.n && got > r.n && !g.sep)) r.ai = { full: false, text: rest, n: r.n || 0 };
    if (r.samples.length > MAX && !r.issue) r.issue = '한 번에 ' + MAX + '종까지만 돼요.';
    if (!r.issue) r.issue = check(r.samples);
    return r;
  }
  function check(list) {
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var k = key(list[i].name);
      if (seen[k]) return '샘플명 "' + list[i].name + '"이(가) 겹쳐요.'; seen[k] = 1;
      if (list[i].abv !== '' && !(list[i].abv >= 0 && list[i].abv <= 70)) return '도수 ' + list[i].abv + '%가 이상해요.';
    }
    return '';
  }

  /** 이미 있는 프로젝트 이름은 가려서 보낸다 → {text, map} */
  function mask(text, projs) {
    var map = {};
    projs.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (p, i) {
      var k = key(p); if (k.length < 2) return;
      var re = new RegExp(k.split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join("[\\s\\-_.·'’\"]*"), 'gi');
      var tag = '[P' + (i + 1) + ']';
      text = text.replace(re, function () { map[tag] = p; return tag; });
    });
    return { text: text, map: map };
  }
  /** AI 답을 그대로 믿지 않고, 말한 글에 있는 것만 받아들인다 */
  function merge(r, a, text, map, projs) {
    var o = Object.assign({}, r, { ai: null, note: '', issue: '', byAi: true }), list = a && Array.isArray(a.samples) ? a.samples : [];
    var src = key(text), nums = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (r.ai.full) {
      var p = String(a.project || '').trim(); Object.keys(map).forEach(function (t) { p = p.split(t).join(map[t]); });
      if (!p || (key(p) && !Object.keys(map).some(function (t) { return key(map[t]) === key(p); }) && src.indexOf(key(p)) < 0)) { o.issue = '프로젝트 이름을 못 알아들었어요.'; p = r.project; }
      var same = projs.filter(function (x) { return key(x) === key(p); })[0];
      o.project = same || p; o.known = !!same; o.suggest = same ? '' : near(p, projs);
      var rd = Number(a.round); o.round = r.round !== null ? r.round : (rd >= 1 && nums.indexOf(rd) >= 0 && /차/.test(text) ? rd : null);
    }
    var odd = false;
    o.samples = list.slice(0, MAX + 1).map(function (x, i) {
      var nm = String(x && x.name || '').trim(); if (!nm) nm = (i + 1) + '번';
      if (!/^\d{1,2}번$/.test(nm) && src.indexOf(key(nm)) < 0) odd = true;
      var v = x && x.abv !== null && x.abv !== '' && x.abv !== undefined ? Number(x.abv) : NaN;
      return { name: nm, abv: nums.indexOf(v) >= 0 ? v : '' };
    });
    if (!o.issue && !o.samples.length) o.issue = '샘플을 못 알아들었어요.';
    if (!o.issue && o.samples.length > MAX) o.issue = '한 번에 ' + MAX + '종까지만 돼요.';
    if (!o.issue && r.n && !r.ai.full && o.samples.length !== r.n) o.issue = r.n + '종인데 ' + o.samples.length + '개로 나뉘었어요.';
    if (!o.issue) o.issue = check(o.samples);
    if (!o.issue && r.ai.full && r.n && r.n !== o.samples.length) o.note = r.n + '종으로 들렸는데 ' + o.samples.length + '개로 나뉘었어요. 확인해 주세요';
    if (!o.issue && odd) o.note = '말한 것과 다른 이름이 있어요. 확인해 주세요';
    return o;
  }
  var api = { parse: parse, mask: mask, merge: merge, key: key };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SAY = api;
})(this);
