/* ───────────── 저녁 운동 알림 (폰 앱 알림) ─────────────
 * 5분마다 도는 트리거가 remindWorkout 을 부르고, 저녁 6시 20분이 지났는데
 * 그날 운동 기록이 없으면 폰에 신호만 한 번 보냅니다. 문구와 그림은 앱의 sw.js 가 띄웁니다.
 * 서명 키(PUSH_KEY)와 폰 주소(PUSH_SUBS)는 스크립트 속성에만 둡니다.
 */
const REMIND_FROM = '18:20', REMIND_TO = '18:50';   // 6시 20분에 못 보냈으면 50분까지 다시 해 봄
const PUSH_SITE = 'https://twkim9777.github.io/apps/workout/';
const PUSH_HOSTS = /^https:\/\/(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)\//;

function remindWorkout() {
  const kst = new Date(Date.now() + 9 * 3600e3).toISOString();   // 한국 시간
  const today = kst.slice(0, 10), hm = kst.slice(11, 16);
  if (hm < REMIND_FROM || hm >= REMIND_TO) return '시간 아님';
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('PUSH_LAST') === today) return '오늘은 끝남';
  const subs = pushSubs_();
  if (!subs.length) return '알림 받을 폰 없음';
  if (loggedOn_(today)) { props.setProperty('PUSH_LAST', today); return '오늘 운동함'; }
  const codes = subs.map(sendPush_);
  if (codes.some(c => c >= 200 && c < 300)) props.setProperty('PUSH_LAST', today);
  const dead = subs.filter((_, i) => codes[i] === 404 || codes[i] === 410);
  if (dead.length) savePushSubs_(subs.filter(s => !dead.includes(s)));
  const out = '보냄: ' + codes.join(', ');
  Logger.log(out);
  return out;
}

function loggedOn_(day) {
  const sheet = getOrCreateSheet_(), last = sheet.getLastRow();
  if (last < 2) return false;
  const n = Math.min(30, last - 1);
  return sheet.getRange(last - n + 1, 2, n, 1).getValues().some(r => normalizeDateStr_(r[0]) === day);
}

/* 앱이 부르는 것 */
function getPushKey() { return pushKey_().pub; }

function savePush(endpoint, test) {
  const url = String(endpoint || '');
  if (!PUSH_HOSTS.test(url) || url.length > 1000) throw new Error('알림 주소가 이상해요.');
  savePushSubs_(pushSubs_().filter(s => s !== url).concat(url).slice(-3));
  if (!test) return { ok: true };
  const code = sendPush_(url);
  if (code < 200 || code >= 300) throw new Error('알림을 못 보냈어요 (' + code + ')');
  return { ok: true, code: code };
}

function pushSubs_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('PUSH_SUBS')) || []; } catch (e) { return []; }
}
function savePushSubs_(list) { PropertiesService.getScriptProperties().setProperty('PUSH_SUBS', JSON.stringify(list)); }

function sendPush_(url) {
  const key = pushKey_();
  const jwt = pushJwt_(key.priv, url.match(/^https:\/\/[^\/]+/)[0]);
  const res = UrlFetchApp.fetch(url, {
    method: 'post', muteHttpExceptions: true, payload: '',
    headers: { TTL: '3600', Urgency: 'high', Authorization: 'vapid t=' + jwt + ', k=' + key.pub }
  });
  const code = res.getResponseCode();
  if (code >= 300) Logger.log('알림 서버 답 ' + code + ': ' + res.getContentText().slice(0, 200));
  return code;
}

/* 서명 키: 처음 한 번 만들어 스크립트 속성에 둠. 바꾸면 폰에서 알림을 다시 켜야 함 */
function pushKey_() {
  const props = PropertiesService.getScriptProperties(), old = props.getProperty('PUSH_KEY');
  if (old) return JSON.parse(old);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const again = props.getProperty('PUSH_KEY');
    if (again) return JSON.parse(again);
    const seed = [1, 2, 3, 4].map(() => Utilities.getUuid()).join('');
    const d = big_(sha256_(seed)) % (P256.n - B1) + B1, q = mul_(d);
    const key = { priv: d.toString(16), pub: b64url_([4].concat(bytes_(q[0]), bytes_(q[1]))) };
    props.setProperty('PUSH_KEY', JSON.stringify(key));
    return key;
  } finally { lock.releaseLock(); }
}

/* ES256 서명 (Apps Script에 없는 기능이라 직접 계산) */
// 편집기가 1n 같은 표기를 못 읽어서 이름으로 둠
const [B0, B1, B2, B3, B4, B8] = [0, 1, 2, 3, 4, 8].map(v => BigInt(v));
const P256 = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  g: [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
      BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')]
};
const mod_ = (a, m) => { const r = a % m; return r < B0 ? r + m : r; };
function inv_(a, m) {
  let r0 = m, r1 = mod_(a, m), t0 = B0, t1 = B1;
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; }
  return mod_(t0, m);
}
function dbl_(P) {
  const m = P256.p, [X, Y, Z] = P;
  if (!Y) return [B0, B1, B0];
  const YY = Y * Y % m, S = B4 * X * YY % m, ZZ = Z * Z % m, M = B3 * mod_(X - ZZ, m) * (X + ZZ) % m;
  const X3 = mod_(M * M - B2 * S, m);
  return [X3, mod_(M * (S - X3) - B8 * YY * YY, m), B2 * Y * Z % m];
}
function add_(P, Q) {
  const m = P256.p;
  if (!P[2]) return Q;
  if (!Q[2]) return P;
  const [X1, Y1, Z1] = P, [X2, Y2, Z2] = Q, A = Z1 * Z1 % m, B = Z2 * Z2 % m;
  const U1 = X1 * B % m, S1 = Y1 * Z2 * B % m, H = mod_(X2 * A - U1, m), R = mod_(Y2 * Z1 * A - S1, m);
  if (!H) return R ? [B0, B1, B0] : dbl_(P);
  const HH = H * H % m, HHH = H * HH % m, V = U1 * HH % m, X3 = mod_(R * R - HHH - B2 * V, m);
  return [X3, mod_(R * (V - X3) - S1 * HHH, m), H * Z1 * Z2 % m];
}
function mul_(k) {
  let R = [B0, B1, B0], P = [P256.g[0], P256.g[1], B1];
  for (; k; k >>= B1) { if (k & B1) R = add_(R, P); P = dbl_(P); }
  const zi = inv_(R[2], P256.p), z2 = zi * zi % P256.p;
  return [R[0] * z2 % P256.p, R[1] * z2 * zi % P256.p];
}
const bytes_ = v => v.toString(16).padStart(64, '0').match(/../g).map(h => parseInt(h, 16));
const big_ = b => BigInt('0x' + b.map(x => (x & 255).toString(16).padStart(2, '0')).join(''));
const signed_ = b => b.map(x => x > 127 ? x - 256 : x);   // Apps Script 바이트는 -128~127
const sha256_ = s => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
const b64url_ = v => Utilities.base64EncodeWebSafe(typeof v === 'string' ? v : signed_(v)).replace(/=+$/, '');

function pushJwt_(privHex, aud) {
  const text = b64url_('{"typ":"JWT","alg":"ES256"}') + '.' +
    b64url_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH_SITE }));
  const n = P256.n, d = BigInt('0x' + privHex), z = big_(sha256_(text));
  for (let i = 0; ; i++) {
    // 같은 글에는 늘 같은 난수가 나오게 키와 글에서 만듦(난수가 겹쳐 키가 새는 일을 막음)
    const k = big_(Utilities.computeHmacSha256Signature(signed_(bytes_(z).concat(i)), signed_(bytes_(d)))) % n;
    if (!k) continue;
    const r = mul_(k)[0] % n, s = inv_(k, n) * (z + r * d) % n;
    if (r && s) return text + '.' + b64url_(bytes_(r).concat(bytes_(s)));
  }
}
