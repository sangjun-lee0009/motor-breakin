// 웹 브라우저용 블루투스 연결 (안드로이드 앱의 Native 객체와 같은 모양). 규격 = motor_breakin_dial/통신규격.md
'use strict';
window.Native = (() => {
  const U = n => `7d6b000${n}-5b1e-4c7a-9f3d-2b8e4d424b31`;
  const SVC = U(1), CMD = U(2), STAT = U(3), FW = U(4), REPLY = U(5);
  const FW_WINDOW = 8192, CHUNK = 240, MAX = { pano: 0x140000, dial: 0x330000 };
  const enc = new TextEncoder(), dec = new TextDecoder(), sleep = ms => new Promise(r => setTimeout(r, ms));
  const call = (f, ...a) => window[f] && window[f](...a);
  const found = {};
  let dev = null, ch = null, want = false, gen = 0, chain = Promise.resolve(), fw = null, lock = null;

  // ---------------------------------------------------------- 찾기: 브라우저가 기기 선택 창을 띄운다
  function note(s) { const b = document.getElementById('devList'); b.textContent = ''; const d = document.createElement('div'); d.className = 'dim'; d.textContent = s; b.appendChild(d); }
  function unsupported() {
    if (navigator.bluetooth) return '';
    if (!window.isSecureContext) return 'https 주소로 열어야 블루투스를 쓸 수 있습니다';
    if (/iPhone|iPad/.test(navigator.userAgent)) return '아이폰 사파리·크롬은 블루투스를 지원하지 않습니다. 앱스토어의 Bluefy 브라우저로 이 주소를 열어 주세요';
    return '이 브라우저는 블루투스를 지원하지 않습니다. 안드로이드/PC의 크롬이나 엣지로 열어 주세요';
  }
  async function scan() {
    const u = unsupported();
    if (u) { note(u); return; }
    note('브라우저가 띄운 창에서 MOTOR-BREAKIN을 고르세요');
    try {
      const d = await navigator.bluetooth.requestDevice({ filters: [{ services: [SVC] }, { namePrefix: 'MOTOR-BREAKIN' }], optionalServices: [SVC] });
      found[d.id] = d;
      note('');
      call('onDev', d.name || 'MOTOR-BREAKIN', d.id, null);
      pickDev(d.id);                                       // 고른 기기로 바로 진행 (번호가 저장돼 있으면 자동 연결)
    } catch (e) {
      note(e.name === 'NotFoundError' ? '선택하지 않았습니다. "다시 찾기"를 누르세요 (블루투스가 켜져 있는지 확인)' : '찾기 실패: ' + e.message);
    }
  }

  // ---------------------------------------------------------- 막혔을 때 원인을 화면에 표시
  const VER = 2;
  let nReply = 0, nStat = 0, sentOk = 0, sendErr = '';
  function banner(s) {
    let b = document.getElementById('webNote');
    if (!b) { b = document.createElement('div'); b.id = 'webNote'; b.className = 'err'; b.style.margin = '10px 12px 0'; const m = document.querySelector('main'); m.parentNode.insertBefore(b, m); }
    b.textContent = s; b.classList.toggle('hide', !s);
  }
  const diag = () => ` [웹${VER} · 보냄 ${sentOk} · 응답 ${nReply} · 상태 ${nStat}${sendErr ? ' · ' + sendErr : ''}]`;
  async function watchAuth(g) {                            // 다이얼 답이 없으면 번호를 다시 보내고, 그래도 없으면 알린다
    for (let i = 0; i < 4; i++) {
      await sleep(2000);
      if (g !== gen || !ch) return;
      if (st.auth) { await sleep(3000); if (g === gen && ch && !st.stat) banner('인증은 됐지만 상태 값이 오지 않습니다.' + diag()); return; }
      if (i < 3) send('auth ' + document.getElementById('pin').value.trim());
    }
    if (g === gen && ch && !st.auth) banner('다이얼이 답하지 않습니다. 휴대폰 앱의 연결을 끊고 이 페이지를 새로고침한 뒤 다시 연결해 주세요.' + diag());
  }
  function onStatBytes(v) {
    nStat++;
    const s = dec.decode(v);
    try { JSON.parse(s); } catch (e) { banner(`이 브라우저에서는 상태 값이 잘려서 옵니다 (${v.byteLength}바이트).` + diag()); return; }
    banner('');
    call('onStat', s);
  }

  // ---------------------------------------------------------- 연결
  const limit = (p, ms, why) => Promise.race([p, sleep(ms).then(() => { throw new Error(why); })]);
  async function open(g) {
    const s = await dev.gatt.connect();
    if (g !== gen) throw new Error('취소');
    const v = await s.getPrimaryService(SVC), c = {};
    for (const [k, id] of [['cmd', CMD], ['fw', FW], ['reply', REPLY], ['stat', STAT]]) c[k] = await v.getCharacteristic(id);
    c.reply.oncharacteristicvaluechanged = e => { if (g === gen) { nReply++; line(dec.decode(e.target.value)); } };
    c.stat.oncharacteristicvaluechanged = e => { if (g === gen) onStatBytes(e.target.value); };
    await c.reply.startNotifications();
    await c.stat.startNotifications();
    if (g !== gen) throw new Error('취소');
    return c;
  }
  async function tryOpen() {
    const g = ++gen;
    chain = Promise.resolve();
    try {
      const c = await limit(open(g), 15000, '연결 시간 초과');
      nReply = nStat = sentOk = 0; sendErr = '';
      ch = c; keepOn(); call('onConn', 2, '연결됨'); watchAuth(g);
      return true;
    } catch (e) {
      if (g === gen) { gen++; try { dev.gatt.disconnect(); } catch (x) {} }
      call('onLog', '연결 실패: ' + e.message);
      return false;
    }
  }
  async function connect(id) {
    if (!found[id]) { note('"다시 찾기"를 눌러 기기를 골라 주세요'); return; }
    close();
    dev = found[id]; want = true;
    const w = dev;
    dev.ongattserverdisconnected = () => { if (w === dev) lost(); };
    call('onConn', 1, '연결 중');
    if (!await tryOpen() && want && w === dev) { want = false; call('onConn', 0, '연결하지 못했습니다'); }
  }
  let retrying = false;
  async function lost() {                                  // 끊기면 직접 끊을 때까지 계속 다시 연결
    if (!want || !ch || retrying) return;
    ch = null; gen++;
    if (fw) { fw = null; call('onFw', 0, '전송 중 연결이 끊겼습니다'); }
    call('onConn', 0, '연결 끊김');
    call('onConn', 1, '다시 연결 중');
    retrying = true;
    const w = dev;
    while (want && w === dev && !ch) { await sleep(1500); if (want && w === dev) await tryOpen(); }
    retrying = false;
    if (want && ch && !dev.gatt.connected) lost();
  }
  function close() {
    want = false; gen++; ch = null; fw = null; banner('');
    if (dev) try { dev.gatt.disconnect(); } catch (e) {}
    if (lock) { lock.release().catch(() => {}); lock = null; }
  }
  function disconnect() { close(); call('onConn', 0, '끊음'); }

  async function keepOn() {                                // 연결 중에는 화면이 꺼지지 않게
    try { if (navigator.wakeLock && ch && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  document.addEventListener('visibilitychange', keepOn);

  // ---------------------------------------------------------- 보내기 (한 번에 하나씩)
  const write = (c, f, data) => c[f] ? c[f](data) : c.writeValue(data);   // 오래된 브라우저에는 writeValue만 있다
  function put(k, data) {
    const g = gen;
    chain = chain.then(async () => {
      for (let i = 0; i < 5 && g === gen && ch; i++) {
        try { await write(k === 'fw' ? ch.fw : ch.cmd, k === 'fw' ? 'writeValueWithoutResponse' : 'writeValueWithResponse', data); sentOk++; sendErr = ''; return; }
        catch (e) { sendErr = e.message; if (i === 4) call('onLog', '보내기 실패: ' + e.message); await sleep(40); }
      }
    });
    return chain;
  }
  function send(s) { if (ch) put('cmd', enc.encode(s)); }

  // ---------------------------------------------------------- 펌웨어
  function tag(d) {
    const s = new TextDecoder('latin1').decode(d), m = /FWTAG:((?:PANO|DIAL):[0-9]+(?:\.[0-9]+)*);/.exec(s);
    return m && m[1];
  }
  function check(kind, d) {
    if (d.length < 1024 || d[0] !== 0xE9) return 'ESP32 펌웨어(.bin) 파일이 아닙니다';
    const t = tag(d);
    if (!t) return '모터 길들이기용 펌웨어가 아닙니다';
    if (kind === 'pano' && !t.startsWith('PANO:')) return '파노체커용 파일이 아닙니다 (다이얼용입니다)';
    if (kind === 'dial' && !t.startsWith('DIAL:')) return '다이얼용 파일이 아닙니다 (파노체커용입니다)';
    if (d.length > MAX[kind]) return '파일이 저장 공간보다 큽니다';
    return '';
  }
  function crc32(d) {
    let c = ~0;
    for (let i = 0; i < d.length; i++) { c ^= d[i]; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; }
    return (~c) >>> 0;
  }
  function startFw(kind, d) {
    const err = check(kind, d);
    if (err) { call('onFw', 0, err); return; }
    if (!ch) { call('onFw', 0, '다이얼에 연결되지 않았습니다'); return; }
    call('onLog', `펌웨어 ${tag(d)} ${d.length} 바이트`);
    const f = fw = { kind, d, sent: 0, acked: 0, on: false, t: Date.now() };
    send(`fw ${kind} ${d.length} ${crc32(d).toString(16).padStart(8, '0')}`);
    const w = setInterval(() => {
      if (fw !== f) { clearInterval(w); return; }
      if (Date.now() - f.t > 10000) { fw = null; send('fwabort'); call('onFw', 0, '다이얼 응답이 없어 취소했습니다'); }
    }, 1000);
  }
  function pump() {
    const f = fw;
    while (f && f.on && f.sent < f.d.length && f.sent - f.acked < FW_WINDOW) {
      const n = Math.min(CHUNK, f.d.length - f.sent, FW_WINDOW - (f.sent - f.acked));
      put('fw', f.d.slice(f.sent, f.sent + n));
      f.sent += n;
    }
  }
  function line(s) {
    if (fw) {
      if (s === 'ok fw') { fw.on = true; fw.t = Date.now(); pump(); return; }
      if (s.startsWith('fwack ')) {
        fw.acked = parseInt(s.slice(6), 10) || fw.acked; fw.t = Date.now();
        call('onFw', Math.floor(100 * fw.acked / fw.d.length), fw.kind === 'pano' ? '파노 펌웨어를 다이얼에 저장 중' : '다이얼 펌웨어 전송 중');
        if (fw.acked >= fw.d.length) { fw = null; send('fwend'); } else pump();
        return;
      }
      if (s.startsWith('err')) { fw = null; call('onFw', 0, '다이얼이 거부했습니다: ' + s); }
    }
    call('onLine', s);
  }
  async function sendFw(kind, src) {
    if (src === 'file') {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = '.bin';
      i.onchange = async () => { if (i.files[0]) startFw(kind, new Uint8Array(await i.files[0].arrayBuffer())); };
      i.oncancel = () => call('onFw', 0, '파일 선택 취소');
      i.click();
      return;
    }
    call('onFw', 0, '웹 버전에는 펌웨어가 없습니다. 파일을 선택해 주세요');
  }
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  return { scan, stopScan() {}, connect, disconnect, send, fwInfo: () => JSON.stringify(window.FW_INFO || {}), sendFw };
})();
