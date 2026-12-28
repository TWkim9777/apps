/**
 * QR 시음 서버 (배합·시음 앱용, 회사 계정에 따로 만드는 프로젝트)
 * 평가자 폰에서 오는 요청은 샘플 이름표(A·B·C 등)만 받아 가고, 배합·도수·다른 사람 평가는 절대 내보내지 않는다.
 * 평가는 '배합·시음 앱 서버' 시트의 '시음' 탭에 기존과 같은 칸으로 쌓인다. 시음회 목록은 '시음회' 탭.
 *
 * 처음 한 번: 처음설정 실행 → 웹 앱으로 배포(실행: 나, 액세스: 모든 사용자)
 */
const 시트ID = ''; // 비워 두면 스크립트 속성 SHEET_ID를 쓴다
const 시음칸 = ['시음ID', '샘플ID', '시음일', '평가자', '쓴맛', '바디', '향', '단맛', '전체', '메모', '기록일시'];
const 시음회칸 = ['세션ID', '제목', '만든날', '상태', '샘플', '만든일시'];
const 열림일수 = 14;
const 최대줄 = 600;

function 처음설정() {
  const p = PropertiesService.getScriptProperties();
  if (시트ID) p.setProperty('SHEET_ID', 시트ID);
  const ss = 책_();
  const t = ss.getSheetByName('시음');
  if (!t) throw new Error("'시음' 탭이 없어요. 시트 주소를 확인해 주세요.");
  const h = t.getRange(1, 1, 1, 시음칸.length).getValues()[0].map(String);
  if (h.join() !== 시음칸.join()) throw new Error("'시음' 탭 칸이 달라요: " + h.join());
  if (!ss.getSheetByName('시음회')) {
    const s = ss.insertSheet('시음회');
    s.getRange(1, 1, 1, 시음회칸.length).setValues([시음회칸]);
    s.setFrozenRows(1);
  }
  if (!p.getProperty('ADMIN_KEY')) p.setProperty('ADMIN_KEY', 난수_(32));
  console.log('연결한 시트: ' + ss.getName());
  console.log('QR 비밀 키: ' + p.getProperty('ADMIN_KEY'));
  console.log('이제 배포 → 새 배포 → 웹 앱(실행: 나, 액세스: 모든 사용자)으로 배포하세요.');
}

function doGet() { return 답_({ ok: true, result: 'QR 시음 서버' }); }

function doPost(e) {
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const a = Array.isArray(b.args) ? b.args : [];
    if (b.guest) {
      if (b.fn === 'info') return 답_({ ok: true, result: 평가정보_(b.guest, a[0]) });
      if (b.fn === 'submit') return 답_({ ok: true, result: 평가저장_(b.guest, a[0]) });
      return 답_({ ok: false, error: '없는 기능이에요.' });
    }
    const key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
    if (!key || b.token !== key) return 답_({ ok: false, auth: true, error: 'QR 비밀 키가 맞지 않아요.' });
    const 기능 = { ping: () => 'ok', list: 목록_, create: 만들기_, setOpen: 열고닫기_, remove: 지우기_ };
    if (!Object.prototype.hasOwnProperty.call(기능, b.fn)) return 답_({ ok: false, error: '없는 기능이에요.' });
    return 답_({ ok: true, result: 기능[b.fn].apply(null, a) });
  } catch (err) {
    return 답_({ ok: false, error: String((err && err.message) || err) });
  }
}

/* ---------- 평가자 ---------- */
function 평가정보_(sid, 기기) {
  const s = 세션_(sid);
  const r = { title: s.title, open: s.open, labels: s.samples.map(x => x.c), mine: null };
  if (/^[a-z0-9]{12,32}$/.test(String(기기 || ''))) {
    const 앞 = 'qr-' + s.id + '-' + 기기 + '-';
    const mine = { who: '', items: {} };
    줄들_('시음').forEach(v => {
      if (String(v[0]).indexOf(앞) !== 0) return;
      const i = +String(v[0]).slice(앞.length), x = s.samples[i];
      if (!x) return;
      mine.who = String(v[3]);
      mine.items[x.c] = { bitter: v[4], body: v[5], aroma: v[6], sweet: v[7], overall: v[8], memo: String(v[9]) };
    });
    if (Object.keys(mine.items).length) r.mine = mine;
  }
  return r;
}

function 평가저장_(sid, p) {
  p = p || {};
  const 기기 = String(p.device || ''), who = String(p.who || '').trim().slice(0, 20);
  if (!/^[a-z0-9]{12,32}$/.test(기기)) throw new Error('다시 열어 주세요.');
  if (!who) throw new Error('이름을 넣어 주세요.');
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const s = 세션_(sid);
    if (!s.open) throw new Error('마감된 시음이에요.');
    const sh = 책_().getSheetByName('시음'), 있던 = {}, 앞 = 'qr-' + s.id + '-';
    let 줄수 = 0;
    줄들_('시음').forEach((v, i) => {
      const id = String(v[0]);
      if (id.indexOf(앞) === 0) { 줄수++; 있던[id] = i + 2; }
    });
    const 날 = 시각_('yyyy-MM-dd'), 지금 = 시각_('yyyy-MM-dd HH:mm'), 새 = [];
    let n = 0;
    s.samples.forEach((x, i) => {
      const v = (p.items || {})[x.c];
      if (!v) return;
      const 점 = ['bitter', 'body', 'aroma', 'sweet', 'overall'].map(k => {
        const m = Number(v[k]);
        return v[k] !== '' && v[k] != null && m >= 1 && m <= 5 && Math.floor(m) === m ? m : '';
      });
      const memo = String(v.memo || '').trim().slice(0, 600);
      const id = 앞 + 기기 + '-' + i;
      if (!memo && 점.every(z => z === '') && !있던[id]) return;
      const row = [id, x.id, 날, 글_(who)].concat(점, [글_(memo), 지금]);
      if (있던[id]) sh.getRange(있던[id], 1, 1, row.length).setValues([row]);
      else 새.push(row);
      n++;
    });
    if (!n) throw new Error('점수나 메모를 하나 이상 넣어 주세요.');
    if (줄수 + 새.length > 최대줄) throw new Error('이 시음은 기록이 가득 찼어요.');
    if (새.length) sh.getRange(sh.getLastRow() + 1, 1, 새.length, 시음칸.length).setValues(새);
    SpreadsheetApp.flush();
    return { saved: n };
  } finally { lock.releaseLock(); }
}

/* ---------- 담당자 ---------- */
function 목록_() { return 줄들_('시음회').filter(v => v[0]).map(풀기_).reverse(); }

function 만들기_(p) {
  p = p || {};
  const title = String(p.title || '').trim().slice(0, 40);
  if (!title) throw new Error('제목을 넣어 주세요.');
  const 있는 = {};
  줄들_('샘플').forEach(v => { 있는[String(v[0])] = 1; });
  const ss = (p.samples || []).map(x => ({ c: String(x.c || '').trim().slice(0, 20), id: String(x.id || '') }));
  if (!ss.length || ss.length > 12) throw new Error('샘플은 1~12개로 골라 주세요.');
  if (ss.some(x => !x.c || !있는[x.id])) throw new Error('샘플을 다시 골라 주세요.');
  if (new Set(ss.map(x => x.c)).size !== ss.length) throw new Error('이름표가 겹쳐요.');
  const id = 난수_(14);
  책_().getSheetByName('시음회').appendRow([id, 글_(title), 시각_('yyyy-MM-dd'), '열림', JSON.stringify(ss), 시각_('yyyy-MM-dd HH:mm')]);
  SpreadsheetApp.flush();
  return id;
}

function 열고닫기_(id, 열기) {
  const i = 줄번호_(id), sh = 책_().getSheetByName('시음회');
  sh.getRange(i, 4).setValue(열기 ? '열림' : '닫힘');
  if (열기) sh.getRange(i, 3).setValue(시각_('yyyy-MM-dd')); // 다시 열면 14일을 새로 센다
  return true;
}

function 지우기_(id) { 책_().getSheetByName('시음회').deleteRow(줄번호_(id)); return true; } // 이미 받은 평가는 남긴다

/* ---------- 공통 ---------- */
function 책_() {
  const id = 시트ID || PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('SHEET_ID가 비어 있어요. 처음설정을 실행해 주세요.');
  return SpreadsheetApp.openById(id);
}
function 줄들_(탭) {
  const sh = 책_().getSheetByName(탭), n = sh ? sh.getLastRow() : 0;
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
}
function 풀기_(v) {
  const d = v[2] instanceof Date ? Utilities.formatDate(v[2], 'Asia/Seoul', 'yyyy-MM-dd') : String(v[2]);
  const 지남 = (Date.now() - new Date(d + 'T00:00:00+09:00').getTime()) / 864e5 > 열림일수;
  let ss = [];
  try { ss = JSON.parse(v[4]); } catch (e) {}
  return { id: String(v[0]), title: String(v[1]), date: d, open: v[3] === '열림' && !지남, samples: ss };
}
function 세션_(id) {
  const v = 줄들_('시음회').filter(r => String(r[0]) === String(id))[0];
  if (!v) throw new Error('없는 시음이에요. QR을 다시 찍어 주세요.');
  return 풀기_(v);
}
function 줄번호_(id) {
  const i = 줄들_('시음회').findIndex(r => String(r[0]) === String(id));
  if (i < 0) throw new Error('없는 시음이에요.');
  return i + 2;
}
/** 수식으로 읽힐 수 있는 글은 글자로만 저장 */
function 글_(t) { return /^[=+\-@']/.test(t) ? "'" + t : t; }
function 시각_(f) { return Utilities.formatDate(new Date(), 'Asia/Seoul', f); }
function 난수_(n) {
  let s = '';
  while (s.length < n) s += Utilities.getUuid().replace(/-/g, '');
  return s.slice(0, n);
}
function 답_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
