// 웹 전용 가상 기기: 주소 뒤에 #demo 가 붙으면 블루투스 대신 이 가짜 다이얼에 연결한다. 통신 규격의 값만 흉내 낸 것으로 실제 펌웨어 코드는 없다
'use strict';
(() => {
  const go = on => { location.hash = on ? '#demo' : ''; location.reload(); };
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h) e.innerHTML = h; return e; };
  if (!DEMO) {                                             // 실제 연결 화면: 체험으로 가는 입구만 넣는다
    const c = el('div', 'card', '<b style="font-size:15px;margin:0 0 4px">기기가 없으신가요?</b><div class="dim">가상 다이얼과 가상 모터로 모든 화면을 써볼 수 있습니다.</div><div class="btns col" style="margin-bottom:0"><button class="primary">가상 기기로 써보기</button></div>');
    c.id = 'demoIn'; c.querySelector('button').onclick = () => go(true);
    document.getElementById('tab-run').prepend(c);
    return;
  }
  // ---------------------------------------------------------- 가상 모터: 이름(id)마다 성격이 정해지고, 돌릴수록 조금씩 빨라진다
  const KEY = 'demo_vdial', call = (f, ...a) => window[f] && window[f](...a);
  let sv = {}; try { sv = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  const D = Object.assign({ acc: 0, at: 0, rm: 0, wear: {}, cfg: {}, log: [], ln: 0, last: null, speed: 20 }, sv);
  D.cfg = Object.assign({ target: 620, checkv: 28, checkdir: 0, checks: 10, cycles: 2, rounds: 3, rail: 2, calv: 100, cala: 100, maxa: 25, bright: 80, beep: 1, knob: 0,
    's1.on': 1, 's1.dir': 0, 's1.v': 15, 's1.run': 120, 's1.rest': 60, 's2.on': 1, 's2.dir': 1, 's2.v': 15, 's2.run': 120, 's2.rest': 60,
    's3.on': 1, 's3.dir': 0, 's3.v': 24, 's3.run': 60, 's3.rest': 60, 's4.on': 0, 's4.dir': 0, 's4.v': 28, 's4.run': 60, 's4.rest': 60, 's1.pl': 0, 's2.pl': 0, 's3.pl': 0, 's4.pl': 0 }, D.cfg);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} };
  const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 1 | 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }; };
  const TY = [[/마하/, 615, .24, 1.05], [/하이퍼|스피드|울트라|플라즈마|스프린트|파워/, 560, .28, .85], [/레브|랩튠/, 505, .44, .56], [/토크/, 432, .4, .58], [/아토믹|라이트/, 470, .42, .6]];
  function motor() {
    const m = Motors.current() || { id: 'x', ty: '' }, r = hash(m.id), t = TY.find(x => x[0].test(m.ty + m.nm)) || [0, 480, .4, .62];
    const hz = t[1] * (.96 + r() * .07), R = t[2] * (.92 + r() * .18), I = t[3] * (.92 + r() * .2);
    return { id: m.id, R, I, k: (2.8 - R * I) / hz, gain: .05 + r() * .05, tau: 1500 + r() * 1500, rev: .965 + r() * .03, vib: 10 + r() * 9, jit: .8 + r() * 2.2, ij: .02, un: 9 + r() * 12, no: 5 + r() * 8, w0: m.vw || 0, ...(m.id === 'ex5' ? { R: R * 1.38, I: I * 1.12, vib: 41, jit: 6, ij: .28, un: 64, no: 48, gain: 0 } : {}) };
  }
  const wear = m => m.w0 + (D.wear[m.id] || 0);
  function phys(v, dir) {
    const m = motor(), f = Math.exp(-wear(m) / m.tau), i = m.I * (1 + .22 * f) * (.7 + .3 * v / 2.8);
    const hz = (v - m.R * i) / m.k * (1 - m.gain * f) * (dir ? m.rev : 1);
    return { m, i: i + (Math.random() - .5) * m.ij, hz: hz + (Math.random() - .5) * 2 * m.jit * (1 + f), vc: m.vib * (1 + .35 * f) + (Math.random() - .5) };
  }
  const wave = m => { const f = 1 + .8 * Math.exp(-wear(m) / m.tau), un = m.un * f * (.95 + Math.random() * .1), no = m.no * f * (.95 + Math.random() * .1); return { con: +Math.hypot(un, no).toFixed(1), un: +un.toFixed(1), no: +no.toFixed(1) }; };
  // 처음 들어오면 비교해 볼 예시 모터 5개를 넣어 둔다
  if (!Motors.lib.list.length) {
    const now = Date.now(), DAY = 864e5;
    [['ex1', '하이퍼 1호', '하이퍼대쉬3', 5200, 4, 9], ['ex2', '하이퍼 2호', '하이퍼대쉬3', 3400, 3, 6], ['ex3', '토크튠 A', '토크튠', 4100, 4, 4], ['ex4', '랩튠 A', '랩튠', 2600, 3, 2], ['ex5', '오래 쓴 하이퍼', '하이퍼대쉬3', 30000, 5, 1]].forEach(([id, nm, ty, w, n, d]) => {
      const m = { id, nm, ty, memo: '예시 모터', at: w / 1.8, r: null, res: {}, last: 0, st: [], made: now - d * DAY, vw: 0 }; Motors.lib.list.push(m);
      const old = id === 'ex5', at = (vw, dir) => { m.vw = vw; Motors.lib.cur = id; return phys(2.8, dir); };
      for (let i = 0; i <= n; i++) { const q = at(w * i / n, 0), f = old ? 1 - i / n : 0; m.st.push({ p: Math.round(q.hz * (1 + .12 * f)), t: now - d * DAY + i * 36e5, v: 2.8, dir: 0, a: q.i * (1 - .1 * f), r: +(q.m.R * (1 - .27 * f)).toFixed(2), ai: old ? 1 + 8 * i / n : .8 }); }
      for (const dir of [1, 0]) { const q = at(w, dir); m.r = +q.m.R.toFixed(2); m.res[dir] = { t: now - d * DAY + n * 36e5, p: dir ? Math.round(q.hz) : m.st[n].p, hz: dir ? q.hz : m.st[n].p, v: 2.8, vn: 2.8, a: q.i, sp: q.m.jit, vc: q.vc, ai: old ? 9 : .8, cn: wave(q.m) }; }
    });
    Motors.lib.cur = null;
  }
  if (!Motors.current()) { Motors.lib.cur = Motors.lib.list[0].id; Motors.save(); Motors.draw(); }   // 처음부터 값이 보이게 첫 모터를 골라 둔다
  // ---------------------------------------------------------- 다이얼 동작
  const S = { ph: 0, er: 0, st: 0, cy: 0, ro: 0, lt: 0, dir: 0, v: 0, only: false, back: null, smp: [], noPano: 0 };
  let on = false, want = false;
  const C = k => D.cfg[k], pats = () => [1, 2, 3, 4].filter(i => C(`s${i}.on`));
  const set = (ph, lt, x) => Object.assign(S, { ph, lt, v: 0 }, x);
  // 펄스 (다이얼 1.0.20과 같은 계산): t = 운전을 시작한 뒤 ms
  const q = (v, x) => Math.min(v, Math.max(.5, Math.round(x * 10) / 10));
  const HI = [0, 3, 5, 2, 10], LO = [0, 3, 2, 2, 5];
  const pulse = (m, v, t) => m >= 1 && m <= 4 ? (t % ((HI[m] + LO[m]) * 1000) < HI[m] * 1000 ? v : q(v, v * .6)) : m === 5 ? q(v, v * (.5 + .5 * (t % 6000) / 6000)) : m === 6 ? q(v, v * (.5 + .5 * Math.min(t % 12000, 12000 - t % 12000) / 6000)) : v;
  const outV = () => S.ph === 1 && S.st ? pulse(C(`s${S.st}.pl`) || 0, S.v, (C(`s${S.st}.run`) - S.lt) * 1000) : S.v;
  const pat = i => set(1, C(`s${i}.run`), { st: i, dir: C(`s${i}.dir`), v: C(`s${i}.v`) / 10 });
  const check = () => set(3, 4, { dir: C('checkdir'), v: C('checkv') / 10, smp: [] });
  const fail = e => { set(8, 0, { er: e }); save(); };
  function begin(only) {
    if (S.ph >= 1 && S.ph <= 4 || S.ph === 7) return -1;
    if (!only && !pats().length) return 6;
    D.log = []; D.ln = 0; S.only = only; S.er = 0; S.ro = 1; S.cy = 1; S.st = 0;
    if (only) check(); else pat(pats()[0]);
    return 0;
  }
  function next() {                                        // 지금 단계의 시간이 끝났을 때
    const P = pats();
    if (S.ph === 1) { set(2, C(`s${S.st}.rest`)); if (S.lt > 0) return; }
    if (S.ph === 2) {
      const j = P.indexOf(S.st);
      if (S.st && j >= 0 && j + 1 < P.length) { pat(P[j + 1]); return; }
      if (S.st && S.cy < C('cycles')) { S.cy++; pat(P[0]); return; }
      if (S.st) { check(); return; }
      S.ro++; S.cy = 1; if (P.length) pat(P[0]); else fail(6);
      return;
    }
    if (S.ph === 3) { set(4, C('checks'), { v: C('checkv') / 10 }); return; }
    if (S.ph === 4) {
      const p = phys(S.v, S.dir), z = S.smp.map(x => x.hz).sort((a, b) => a - b), hz = z.length ? z[z.length >> 1] : p.hz, a = S.smp.length ? S.smp.reduce((s, x) => s + x.i, 0) / S.smp.length : p.i;
      D.rm = +p.m.R.toFixed(2);                        // 실제 기기처럼 체크만 해도 저항을 잰다
      D.last = { hz, v: S.v, a, cn: wave(p.m) }; D.log.push(Math.round(hz)); if (D.log.length > 30) D.log.shift(); D.ln++;
      if (S.only || Math.round(hz) >= C('target')) set(Math.round(hz) >= C('target') ? 5 : 6, 0);
      else if (C('rounds') && S.ro >= C('rounds')) set(6, 0);
      else set(2, C(`s${P[0] || 1}.run`), { st: 0 });      // 체크 뒤에는 첫 패턴만큼 쉬고 다음 STEP
      save();
    }
  }
  function step(dt) {
    while (dt > 0 && S.ph >= 1 && S.ph <= 4) {
      const d = Math.min(dt, S.lt);
      const V = outV(); if (S.v > 0 && S.ph === 1) { D.acc += V * d; D.at += d; const m = motor(); D.wear[m.id] = (D.wear[m.id] || 0) + V * d; }
      S.lt -= d; dt -= d;
      if (S.lt <= 0) { next(); if (S.ph === 3 || S.ph === 4) return; }
    }
  }
  function stat() {
    const V = outV(), o = V > 0 && S.ph !== 7, p = o ? phys(V, S.dir) : null, seen = Date.now() > S.noPano, r = D.rm || .27, vc = C('checkv') / 10;
    if (S.ph === 4 && p) S.smp.push(p);
    if (!seen && o) { fail(5); return stat(); }
    const hz = p && seen ? p.hz : 0;
    return { ph: S.ph, er: S.er, st: S.st, cy: S.cy, ro: S.ro, lt: Math.ceil(S.lt), dir: S.dir, v: p ? +(V + (Math.random() - .5) * .01).toFixed(2) : 0, a: p ? +p.i.toFixed(2) : 0, vin: 12.1, pl: seen ? 1 : 0, hz: +hz.toFixed(1), pn: Math.round(hz),
      vc: p ? +p.vc.toFixed(1) : 0, ln: D.ln, lp: D.log[D.log.length - 1] || 0, up: 0, upp: 0, acc: Math.round(D.acc), at: Math.floor(D.at), eq: p && hz ? Math.round(hz * (vc - r * p.i) / (V - r * p.i)) : 0 };
  }
  let t0 = Date.now(), n = 0;
  setInterval(() => {
    const t = Date.now(), dt = Math.min(5, (t - t0) / 1000); t0 = t;
    step(dt * (S.ph === 3 || S.ph === 4 ? Math.min(2, D.speed) : D.speed));   // 체크는 값이 보이게 천천히
    if (on && ++n % 2 === 0) call('onStat', JSON.stringify(stat()));
    if (n % 40 === 0) save();
  }, 250);
  const say = s => setTimeout(() => on && call('onLine', s), 30);
  function send(s) {
    const [c, a, b] = s.split(' ');
    if (c === 'auth') { say(a === '123456' ? 'ok auth 가상' : 'err auth'); return; }
    if (c === 'start' || c === 'check') { if (a === 'new') { D.acc = D.at = D.rm = 0; } const e = begin(c === 'check'); say(e ? 'err start ' + e : 'ok ' + c); }
    else if (c === 'accreset') { if (S.ph >= 1 && S.ph <= 4 || S.ph === 7) say('err busy'); else { D.acc = D.at = D.rm = 0; say('ok accreset'); } }
    else if (c === 'stop') { set(0, 0); say('ok stop'); }
    else if (c === 'pause') { if (S.ph >= 1 && S.ph <= 4) { S.back = { ph: S.ph, v: S.v }; S.ph = 7; } say('ok pause'); }
    else if (c === 'resume') { if (S.ph === 7) Object.assign(S, S.back); say('ok resume'); }
    else if (c === 'set') { D.cfg[a] = +b; say(`ok ${a}=${b}`); }
    else if (c === 'get') { say('cfg ' + Object.entries(D.cfg).map(x => x.join('=')).join(',')); say('ok get'); }
    else if (c === 'log') say('log ' + D.log.join(','));
    else if (c === 'ver') say('ver dial=가상,pano=가상,stored=');
    else if (c === 'reg') say('reg MB1-가상기기에는등록코드가없습니다');
    else if (c === 'data') {
      const L = D.last, r = D.rm || .27;
      if (!L) { say('data {"ok":0}'); return; }
      const rpm = L.hz * 60, e = L.v - L.a * r, kv = rpm / e, kt = 9549.3 / kv, x = (v, k) => +v.toFixed(k);
      say('con ' + JSON.stringify(L.cn || {}));
      say('data ' + JSON.stringify({ ok: 1, pano: Math.round(L.hz), hz: x(L.hz, 1), rpm: x(rpm, 0), v: x(L.v, 2), a: x(L.a, 3), w: x(L.v * L.a, 2), bemf: x(e, 3), kv: x(kv, 0), kt: x(kt, 4), loss: x(kt * L.a, 4), sa: x(L.v / r, 2), st: x(kt * L.v / r, 3), pm: x(L.v * L.v / 4 / r, 2), r: x(r, 2), rm: D.rm ? 1 : 0 }));
    } else if (c === 'panoupd') say('err 가상 기기는 업데이트가 없습니다');
    save();
  }
  function open() { call('onConn', 1, '연결 중'); setTimeout(() => { if (want) { on = true; call('onConn', 2, '연결됨'); } }, 600); }
  window.Native = {
    scan() { setTimeout(() => { document.getElementById('devList').innerHTML = ''; call('onDev', 'MOTOR-BREAKIN (가상)', 'VIRTUAL', -46); }, 400); }, stopScan() {},
    connect() { want = true; open(); }, disconnect() { want = on = false; call('onConn', 0, '끊음'); }, send,
    fwInfo: () => '{}', sendFw() { call('onFw', 0, '가상 기기에는 펌웨어 업데이트가 없습니다'); },
  };
  // ---------------------------------------------------------- 체험용 조작줄
  const bar = el('div', 'demoBar', `<b>가상 기기</b><div class="seg">${[1, 20, 100].map(x => `<button data-x="${x}">${x}배속</button>`).join('')}</div>
    <select aria-label="상황 만들기"><option value="">상황 만들기</option><option value="bt">블루투스 끊김</option><option value="pano">파노 신호 끊김</option><option value="amp">전류 과다</option><option value="reset">체험 기록 초기화</option><option value="exit">가상 기기 끝내기</option></select>`);
  const mark = () => bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.x === D.speed));
  bar.onclick = e => { const b = e.target.closest('button'); if (b) { D.speed = +b.dataset.x; mark(); save(); } };
  bar.querySelector('select').onchange = e => {
    const v = e.target.value; e.target.value = '';
    if (v === 'bt') { if (!on) return; on = false; call('onConn', 0, '연결 끊김'); setTimeout(() => want && open(), 2500); }
    if (v === 'pano') { S.noPano = Date.now() + 8000; toast('8초 동안 파노 신호를 끊습니다'); }
    if (v === 'amp') { if (S.ph >= 1 && S.ph <= 4) fail(3); else toast('모터가 돌 때 눌러 주세요'); }
    if (v === 'reset' && confirm('체험 기록을 모두 지우고 처음부터 할까요?')) { on = false; window.WIPED = true; for (const k of Object.keys(localStorage)) if (k.startsWith('demo_')) localStorage.removeItem(k); D.wipe = 1; location.reload(); }
    if (v === 'exit') go(false);
  };
  document.querySelector('main').before(bar); mark();
  store.set('pin_VIRTUAL', '123456');
  setTimeout(() => { st.devId = 'VIRTUAL'; document.getElementById('pin').value = '123456'; window.Native.connect('VIRTUAL'); }, 300);
})();
