// 모터 보관함: 체크 결과와 운전 시간을 모터별로 이 휴대폰에 저장하고 비교한다 (다이얼 펌웨어는 그대로)
'use strict';
const Motors = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const f = (x, d = 0, u = '') => x == null || !isFinite(x) ? '-' : x.toFixed(d) + (u ? ' ' + u : '');
  const TYPES = ['플라즈마대쉬', '울트라대쉬', '마하대쉬 PRO', '스프린트대쉬', '파워대쉬', '하이퍼대쉬3', '하이퍼대쉬 PRO', '라이트대쉬', '라이트대쉬 PRO', '아토믹튠', '아토믹튠 PRO', '토크튠', '토크튠 PRO', '랩튠', '랩튠 PRO', '노멀 모터', '기타'], ETC = '직접 입력…';
  const tyFix = t => { const n = t.replace('대시', '대쉬').replace('레브튠', '랩튠').replace('튠2', '튠'); return TYPES.includes(n) ? n : t; };      // 예전 이름으로 저장된 모터를 지금 이름으로
  // 캡(뒤쪽 플라스틱)·몸통·라벨 색: 타미야 공식 모터 카탈로그와 제품 사진 기준. 몸통·라벨을 안 적으면 은색·검정
  const LOOK = { 플라즈마: ['#6b7074', '#2b2e30', '#c8b46a'], 울트라: ['#1d1f21', '#cfc7ad'], 마하: ['#d4202c', '', '#ecd96b'], 스프린트: ['#d5d9da'], 파워: ['#0f7a5c'], 하이퍼: ['#d4202c'], 라이트: ['#f2c500'], 아토믹: ['#1d1f21'], 토크: ['#f26a1b'], 랩튠: ['#1f56b5'], 레브: ['#1f56b5'], 노멀: ['#f4f3ec'] };
  const lookOf = ty => LOOK[Object.keys(LOOK).find(k => ty.startsWith(k))] || ['#9aa5ab'];
  const CC = ['#b81d2f', '#2f6fd0', '#1f8a4c', '#b05f00'];
  const uid = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  // cur = 앱에서 고른 모터, own = 다이얼의 누적값이 속한 모터, at = 마지막으로 본 다이얼 누적 초, seen = 마지막으로 저장한 체크
  let L = { cur: null, own: null, at: 0, seen: '', list: [] };
  try { const x = JSON.parse(store.get('motors', '')); if (x && Array.isArray(x.list)) L = x; } catch (e) {}
  for (const m of L.list) m.ty = tyFix(m.ty);
  let ui = { t: 'lib', id: null, ty: '전체', cmp: [], rk: 'hz', gear: 3.5, dia: 26 };
  try { Object.assign(ui, JSON.parse(store.get('motorUi', '{}')), { t: 'lib', id: null }); } catch (e) {}
  const save = () => { if (window.WIPED) return; store.set('motors', JSON.stringify(L)); store.set('motorUi', JSON.stringify({ cmp: ui.cmp, gear: ui.gear, dia: ui.dia })); };
  const get = id => L.list.find(m => m.id === id), current = () => get(L.cur);
  function add(nm, ty, memo) { const m = { id: uid(), nm: nm || '모터 ' + (L.list.length + 1), ty: ty || '기타', memo: memo || '', at: 0, r: null, res: {}, last: null, st: [], made: Date.now() }; L.list.push(m); return m; }
  const busy = () => st.stat && (st.stat.ph >= 1 && st.stat.ph <= 4 || st.stat.ph === 7);

  // ---------------------------------------------------------- 기록
  let chk = null, wait = null, smp = [], saveT = 0;
  function claim() {                                       // 시작/체크 직전: 다른 모터로 바뀌었으면 다이얼 누적값을 0으로
    if (L.own === L.cur) return;
    if (st.stat && st.stat.at > 0) { wait = { at: st.stat.at, t: Date.now() }; send('accreset'); }
    L.own = L.cur; L.at = 0; save();
  }
  // 길들이기 한 번(시작~중단/완료)의 기록 m.ss: t 시작, e 끝(없으면 진행 중), s 운전 초, ro/st/cy 마지막 STEP·패턴·반복, cn 반복 설정, p STEP별 파노, n 체크 수, y 끝난 이유, er 오류
  let ses = null;
  const isAct = s => !!s && (s.ph >= 1 && s.ph <= 4 || s.ph === 7), openS = m => m && m.ss && m.ss.find(x => !x.e);
  function track(prev, s, d) {
    const m = get(L.own) || current(); if (!m) return;
    let o = openS(m);
    if (prev && !isAct(prev) && isAct(s)) ses = null;      // 새로 시작함 (체크만이면 기록을 만들지 않는다)
    if (o && s.ro > 0 && s.ro < o.ro) { o.e = o.l || o.t; o.y = 'lost'; o = null; ses = null; draw(); }   // 연결이 끊긴 사이에 끝나고 다시 시작됨
    if (isAct(s)) {
      if (!o && (s.ph === 1 || s.ph === 2)) { o = { t: Date.now(), e: 0, s: 0, ro: 1, st: 1, cy: 1, p: [], n: 0 }; m.ss = (m.ss || []).concat(o).slice(-30); save(); draw(); }
      if (o) { ses = o; o.l = Date.now(); o.s += d; o.ro = s.ro || o.ro; o.cy = s.cy || o.cy; o.cn = st.cfg.cycles || o.cn; if (s.ph === 1) o.st = s.st || o.st; }
    } else if (o) {
      o.s += d; o.e = prev ? Date.now() : o.l || Date.now(); o.y = { 5: 'pass', 6: 'fail', 8: 'err' }[s.ph] || 'stop'; if (s.ph === 8) o.er = s.er;
      ses = s.ro > 0 ? o : null; save(); draw();
    }
  }
  function onLog(l) { if (!ses || !l.length) return; const n = st.stat ? st.stat.ln : l.length; if (n < ses.n) return; ses.p = l.slice(); ses.n = n; save(); draw(); }
  function onStat(prev, s) {
    let add_ = 0;
    if (s.at !== undefined) {
      if (!current() && (s.at > 0 || s.ln)) { L.cur = add().id; L.own = L.cur; L.at = 0; save(); draw(); }
      if (wait && (s.at < wait.at || Date.now() - wait.t > 5000)) wait = null;
      if (!wait) {
        if (s.at < L.at) {
          const o = get(L.own);
          if ((s.at < L.at - 60 || s.at < 3) && L.own === L.cur && o && o.at > 0) {   // 다이얼에서 직접 "새 모터"를 고름
            L.cur = add().id; toast(`다이얼에서 새 모터로 바꿔 '${current().nm}'(으)로 기록합니다`); L.own = L.cur; draw();
          }
          L.at = s.at < 3 ? 0 : s.at;
        }
        if (s.ph === 1 && L.own && L.own !== L.cur && get(L.own)) { L.cur = L.own; toast(`다이얼에서 이어서 시작해 '${current().nm}'(으)로 기록합니다`); draw(); }
        const d = s.at - L.at;
        if (d > 0) { add_ = d; if (!L.own) L.own = L.cur; const o = get(L.own); if (o) o.at += d; L.at = s.at; if (Date.now() - saveT > 10000) { saveT = Date.now(); save(); } }
      }
    }
    track(prev, s, add_);
    if (s.ph === 4) { if (!prev || prev.ph !== 4) smp = []; if (s.pn) smp.push([s.pn, s.vc, s.a]); }
    if (s.ln && s.lp && (!prev || prev.ln !== s.ln)) {
      const z = smp.slice(Math.floor(smp.length / 3)), p = z.map(x => x[0]), c = z.map(x => x[1]).filter(x => x > 0), A = z.map(x => x[2]).filter(x => x > 0), am = A.reduce((a, b) => a + b, 0) / A.length;   // 앞 1/3은 회전이 안정되기 전이라 뺀다
      chk = { live: !!prev, ln: s.ln, lp: s.lp, sp: prev && p.length > 3 ? (Math.max(...p) - Math.min(...p)) / 2 : null, vc: prev && c.length ? c.reduce((a, b) => a + b, 0) / c.length : null,
        ai: prev && A.length > 3 ? Math.sqrt(A.reduce((q, x) => q + (x - am) ** 2, 0) / A.length) / am * 100 : null };      // 전류 흔들림(%)
      smp = [];
    }
    cardNow();
  }
  function onData() {
    const d = st.data, k = chk; if (!k || !d || !d.ok || d.pano !== k.lp || !st.cfg.checkv) return;
    chk = null;
    const key = k.ln + ':' + k.lp;
    if (!k.live && key === L.seen) return;                 // 다시 연결했을 뿐 새 체크가 아님
    const m = current(); if (!m) return;
    const v = st.cfg.checkv / 10, dir = st.cfg.checkdir ? 1 : 0, now = Date.now();
    const r = d.rm && L.own === L.cur ? +d.r : null; if (r) m.r = r;
    const [ln0, lp0] = L.seen.split(':').map(Number), same = ln0 < k.ln && st.log[ln0 - 1] === lp0;   // 연결이 끊긴 동안 끝난 체크는 다이얼이 기억하는 파노로 채운다
    if (st.log.length === k.ln && st.log[k.ln - 1] === k.lp) st.log.slice(same ? ln0 : 0, -1).forEach((p, i, a) => m.st.push({ p, t: now - (a.length - i) * 1000, v, dir }));
    m.res[dir] = { t: now, p: d.pano, hz: +d.hz, v: +d.v, vn: v, a: +d.a, sp: k.sp, vc: k.vc, ai: k.ai, cn: st.con && st.con.con != null ? { con: +st.con.con, un: +st.con.un, no: +st.con.no } : null }; m.last = dir;
    m.st.push({ p: d.pano, t: now, v, dir, a: +d.a, r, ai: k.ai, con: m.res[dir].cn && m.res[dir].cn.con }); m.st = m.st.slice(-200);
    L.seen = key; save(); draw();
  }

  // 코뮤·컨디션 추정: 이 모터의 지난 기록과 비교한다. 기준(%)은 실제 모터로 맞춰야 하는 임시값
  // 점수 = 100에서 항목마다 깎는다. 표 = [수치, 감점] 사이는 직선으로 이어서 계산
  const CUT = { ai: [[0, 0], [3, 10], [6, 25], [9, 40], [20, 60]], up: [[0, 0], [15, 10], [30, 25], [50, 40]], drop: [[0, 0], [5, 10], [10, 25], [20, 45]], gi: [[0, 0], [10, 10], [30, 25]] };
  const cut = (t, v) => { if (v <= t[0][0]) return 0; for (let i = 1; i < t.length; i++) if (v < t[i][0]) { const [a, b] = t[i - 1], [c, d] = t[i]; return b + (d - b) * (v - a) / (c - a); } return t[t.length - 1][1]; };
  function health(m, x) {
    const s = steps(m), n = s.length, w = [], c = x.cn || null, out = { cw: w, con: c && c.con, un: c && c.un, no: c && c.no };
    const last = a => a[a.length - 1], add = (k, nm, v, t) => w.push([nm, t, Math.round(cut(CUT[k], v))]), pm = (v, d = 0) => (v > 0 ? '+' : '') + v.toFixed(d) + '%';
    if (x.ai != null) add('ai', '전류 흔들림', x.ai, x.ai.toFixed(1) + '%');
    const rs = s.map(q => q.r).filter(r => r > 0), am = s.map(q => q.a).filter(a => a > 0);
    if (rs.length > 1) { const v = (last(rs) / Math.min(...rs) - 1) * 100; add('up', '저항 (최저 대비)', v, pm(v)); }
    if (n > 1) { const v = (1 - x.p / Math.max(...s.map(q => q.p))) * 100; add('drop', '파노 (최고 대비)', v, pm(-v)); }
    if (am.length > 1) { const v = (last(am) / am[0] - 1) * 100; add('gi', '무부하 전류 (처음 대비)', v, pm(v)); }
    if (!w.length) return out;
    out.cs = Math.max(0, 100 - w.reduce((a, q) => a + q[2], 0)); out.cl = out.cs >= 85 ? 0 : out.cs >= 60 ? 1 : 2;
    return out;
  }
  function history() {                                     // 그래프용: 지금 모터를 같은 조건으로 잰 모든 체크
    const m = current(); if (!m) return [];
    return steps(m).map(s => { const r = s.r || null, k = r && s.a ? (s.v - r * s.a) / s.p : 0, kt = k > 0 ? 9549.3 * k / 60 : null; return { p: s.p, a: s.a || null, r, kt, loss: kt ? kt * s.a : null }; });
  }

  // ---------------------------------------------------------- 계산 (추정값은 화면에 추정이라고 표시)
  function est(m) {
    const x = m.last == null ? null : m.res[m.last], o = { m, id: m.id, nm: m.nm, x, h: m.at / 3600, dir: m.last };
    if (!x) return o;
    Object.assign(o, { hz: x.p, v: x.vn, i: x.a, sp: x.sp, vc: x.vc, ai: x.ai, w: x.v * x.a, pw: x.p / (x.v * x.a), r: m.r, fw: m.res[0] ? m.res[0].p : null, rv: m.res[1] ? m.res[1].p : null });
    if (m.r > 0) { const e = x.v - m.r * x.a; if (e > 0.1) { const k = e / x.hz, kt = 9549.3 / (60 / k), sa = x.v / m.r;
      Object.assign(o, { k, kv: 60 / k, kt, sa, sq: kt * sa, loss: kt * x.a, pm: x.v * x.v / 4 / m.r, ef: (1 - Math.sqrt(Math.min(1, x.a / sa))) ** 2 * 100, ld: Math.max(0, (x.v - m.r * (x.a + 1 / kt)) / k) }); } }
    Object.assign(o, health(m, x));
    return o;
  }
  const all = () => L.list.map(est);
  const AX = { hz: ['속도', '파노', 0, 1], sq: ['힘', 'mNm', 1, 1], ef: ['효율', '%', 0, 1], sp: ['안정성', '흔들림', 1, -1] }, AR = { ...AX, cs: ['코뮤', '점', 0, 1] }, GUESS = { sq: 1, ef: 1 };
  function rank(o, k) { const l = all().filter(x => x[k] != null).sort((a, b) => AX[k][3] * (b[k] - a[k])), i = l.findIndex(x => x.id === o.id); return i < 0 ? '측정 전' : l.length > 1 ? `${l.length}개 중 ${i + 1}등` : '비교할 모터 없음'; }
  function pos(o, k) { if (o[k] == null) return 0; const a = all().map(x => x[k]).filter(x => x != null), lo = Math.min(...a), hi = Math.max(...a); if (hi === lo) return 100; const p = (o[k] - lo) / (hi - lo); return 12 + 88 * (AX[k][3] < 0 ? 1 - p : p); }
  const steps = m => { const l = m.st[m.st.length - 1]; return l ? m.st.filter(s => s.v === l.v && s.dir === l.dir) : []; };   // 같은 조건에서 잰 것만 잇는다
  // 이번 길들이기 전에 같은 조건으로 잰 파노 (STEP별 파노 그래프에 회색으로 같이 보여 준다)
  function before(log) {
    const m = current(); if (!m) return [];
    const p = steps(m).map(s => s.p), cut = l => l.length && l.length <= p.length && l.every((v, i) => p[p.length - l.length + i] === v) ? l.length : 0;
    return p.slice(0, p.length - (cut(log) || cut(log.slice(0, -1))));
  }
  const own = () => !L.own || L.own === L.cur;
  const when = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const why = o => ({ pass: '목표 달성', fail: '목표 미달', err: '오류로 멈춤', lost: '연결 끊긴 사이 끝남' })[o.y] || '중단';
  const at_ = o => `STEP ${o.ro} · 패턴 ${o.st}${o.cn ? ` · 반복 ${o.cy}/${o.cn}` : ''}`;
  const gain = a => { if (!a.length) return '체크 전에 끝남'; const g = a[a.length - 1] - a[0]; return a.length > 1 ? `파노 ${a[0]} → ${a[a.length - 1]} (${g >= 0 ? '+' : ''}${g})` : `파노 ${a[0]}`; };
  const past = m => (m.ss || []).filter(x => x.e).reverse();
  function lastTxt() {                                     // 시작 확인 창에 보여 줄 한 줄
    const m = current(), o = m && past(m)[0]; return o ? `지난번: ${when(o.e)} ${why(o)}, ${at_(o)}, ${gain(o.p)}` : '';
  }
  function prevBox(m) {
    if (!m) return ''; const l = past(m), o = l[0], a = steps(m).map(s => s.p);
    if (!o && m.at < 60 && !a.length) return '';
    const row = (x, y) => `<div><span>${x}</span><b>${y}</b></div>`;
    return `<div class="card"><div class="cardHead"><label>${o ? '지난 길들이기' : '이 모터의 지난 기록'}</label>${o ? `<span class="tag ${o.y === 'pass' ? 'g' : 'w'}">${why(o)}</span>` : ''}</div><div class="rows">` +
      (o ? row('끝난 때', when(o.e)) + row('멈춘 곳', at_(o)) + row('운전 시간', hm(o.s)) + row('파노 변화', gain(o.p)) : '') +
      row('이 모터 합계', `${hm(m.at)}${m.st.length ? ` · 체크 ${m.st.length}번` : ''}`) + (o || !a.length ? '' : row('파노 변화', gain(a))) + '</div>' +
      (l.length > 1 ? `<details class="more"><summary>더 이전 기록 ${l.length - 1}개</summary><div class="rows">${l.slice(1).map(x => row(`${when(x.e)}<br>${why(x)} · STEP ${x.ro}`, `${hm(x.s)}<br>${gain(x.p)}`)).join('')}</div></details>` : '') + '</div>';
  }
  function say(o) {
    const s = steps(o.m), n = s.length, g = n > 1 ? s[n - 1].p - s[n - 2].p : null;
    const tail = g == null ? '' : g < -3 ? `지난 체크보다 ${-g} 내려갔습니다. 집게 접점과 코뮤 상태를 확인해 보세요.` : g <= 3 ? `지난 체크보다 ${g > 0 ? g + ' 올라' : g < 0 ? -g + ' 내려가' : '그대로라'} 길들이기는 거의 끝난 것 같습니다.` : `지난 체크보다 ${g} 올라 더 길들일 여지가 있습니다.`;
    if (!o.x) return '아직 체크 전입니다. 진행 탭에서 이 모터를 고르고 체크나 길들이기를 시작하세요.';
    if (!o.kt) return '힘과 효율은 길들이기 STEP을 하나 끝내면 나옵니다. ' + tail;
    const ks = Object.keys(AX).filter(k => o[k] != null); if (all().filter(x => x.kt).length < 3) return tail || '모터를 3개 이상 재면 장단점을 비교해 드립니다.';
    const W = { hz: '회전이 빠르지만', sq: '힘이 좋지만', ef: '효율이 좋지만', sp: '회전이 고르지만' }, B = { hz: '회전은 느린 편', sq: '힘은 약한 편', ef: '전기를 많이 쓰는 편', sp: '회전이 흔들리는 편' };
    ks.sort((a, b) => pos(o, b) - pos(o, a));
    return `보관함 안에서 ${W[ks[0]]} ${B[ks[ks.length - 1]]}입니다. ` + tail;
  }

  // ---------------------------------------------------------- 그림
  const icon = ty => {                                      // PRO = 축이 양쪽으로 나온 모터
    const [cap, can, lab] = lookOf(ty), pro = /PRO\s*$/i.test(ty), sh = '#8b969c';
    return `<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><rect x="1" y="20.6" width="9" height="2.8" rx="1" fill="${sh}"/>${pro ? `<rect x="34" y="20.6" width="9" height="2.8" rx="1" fill="${sh}"/>` : ''}<rect x="34" y="13" width="4" height="4" fill="#c9a24a"/><rect x="34" y="27" width="4" height="4" fill="#c9a24a"/><rect x="8" y="10" width="21" height="24" rx="4" fill="${can || '#aeb8bd'}"/><rect x="9" y="11" width="19" height="4" rx="2" fill="#fff" opacity="${can === '#2b2e30' ? .22 : .5}"/><rect x="12" y="18" width="13" height="10" rx="1" fill="${lab || '#23282b'}"/><rect x="27.5" y="10.5" width="7.5" height="23" rx="2.5" fill="${cap}" stroke="#000" stroke-opacity=".28"/></svg>`;
  };
  function line(series, xs, label, h = 170) {
    const W = 360, l = 38, R = 24, T = 12, B = 26, a = series.flatMap(s => s.p); let lo = Math.min(...a), hi = Math.max(...a); const p = Math.max((hi - lo) * .12, 4); lo -= p; hi += p;
    const X = i => l + (W - l - R) * (xs.length > 1 ? i / (xs.length - 1) : .5), Y = v => T + (h - T - B) * (1 - (v - lo) / (hi - lo)), ev = Math.ceil(xs.length / 7); let o = '';
    for (let i = 0; i < 4; i++) { const v = lo + (hi - lo) * i / 3; o += `<path d="M${l} ${Y(v)}H${W - R}" stroke="#e6eaec"/><text x="${l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#5f6a70">${Math.round(v)}</text>`; }
    xs.forEach((x, i) => { if (i % ev === 0) o += `<text x="${X(i)}" y="${h - 7}" text-anchor="middle" font-size="11" fill="#5f6a70">${x}</text>`; });
    for (const s of series) o += `<path d="M${s.p.map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L')}" fill="none" stroke="${s.c}" stroke-width="2.5" stroke-linejoin="round"/>` + s.p.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${xs.length > 15 ? 2 : 3.5}" fill="${s.c}" stroke="#fff" stroke-width="1.5"/>`).join('');
    return `<svg viewBox="0 0 ${W} ${h}" width="100%" role="img" aria-label="${label}">${o}</svg>`;
  }
  const VS = [1.5, 1.8, 2.1, 2.4, 2.7, 3.0], curve = o => VS.map(v => (v - o.r * o.i * (.75 + .25 * v / o.v)) / o.k), vl = VS.map(v => v.toFixed(1) + 'V');
  const day = t => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`; };
  const cond = o => `${f(o.v, 1)}V${o.dir ? ' 역회전' : ''}`;

  // ---------------------------------------------------------- 화면
  const seg = () => `<div class="seg wide">${[['lib', '보관함'], ['cmp', '비교 ' + ui.cmp.length], ['rank', '순위'], ['raw', '마지막 체크']].map(a => `<button data-t="${a[0]}" class="${ui.t === a[0] ? 'on' : ''}">${a[1]}</button>`).join('')}</div>`;
  function lib() {
    const ts = ['전체', ...[...new Set(L.list.map(m => m.ty))].sort((a, b) => (TYPES.indexOf(a) + 1 || 99) - (TYPES.indexOf(b) + 1 || 99))]; if (!ts.includes(ui.ty)) ui.ty = '전체';
    const l = all().filter(o => ui.ty === '전체' || o.m.ty === ui.ty).sort((a, b) => (b.hz || 0) - (a.hz || 0));
    return seg() + (L.list.length ? '' : '<div class="card" style="text-align:center;padding:30px 16px"><h3>아직 모터가 없습니다</h3><div class="dim">모터를 등록하고 체크하면 여기에 쌓입니다.</div></div>') +
      (ts.length > 2 ? `<div class="chips">${ts.map(t => `<button data-ty="${esc(t)}" class="${ui.ty === t ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>` : '') +
      l.map(o => { const m = o.m, s = steps(m), g = s.length > 1 ? s[s.length - 1].p - s[0].p : null, on = ui.cmp.includes(m.id);
        return `<div class="card"><div class="mrow">${icon(m.ty)}<div><div class="nm">${esc(m.nm)}</div><div class="dim">${esc(m.ty)}${o.x ? ` · ${day(o.x.t)} 체크` : ''}</div></div><div class="pn">${o.hz || '-'}<small>${o.x ? cond(o) + ' 파노' : '체크 전'}</small></div></div>
        <div class="foot"><span>${m.id === L.cur ? '<span class="tag r">지금 모터</span> ' : ''}${g == null ? '' : `<span class="tag g">${g >= 0 ? '+' : ''}${g}</span> `}<span class="dim">${m.at >= 60 ? hm(m.at) : ''}</span></span><span class="fb"><button data-c="${m.id}" class="${on ? 'on' : ''}" aria-pressed="${on}">${on ? '비교 중' : '비교'}</button><button data-d="${m.id}">자세히</button></span></div></div>`; }).join('') +
      '<button class="addM" data-new="1">+ 새 모터 등록</button>' + (ui.cmp.length ? `<button class="goC" data-t="cmp">${ui.cmp.length > 1 ? `${ui.cmp.length}개 비교 보기` : '1개 담음 · 하나 더 고르세요'}</button>` : '') + (WEB ? '<div class="btns"><button data-exp="1">기록 내보내기</button><button data-imp="1">기록 불러오기</button></div><div class="note">기록은 이 휴대폰에만 저장됩니다. 내보낸 파일을 다른 사람이 불러오면 그 모터들과 비교할 수 있습니다.</div>' : '');
  }
  const speed = o => o.hz * 60 / ui.gear * Math.PI * ui.dia * 60 / 1e6;
  // 상태 카드 + 네 가지 능력: 진행 화면과 모터 상세 화면이 같이 쓴다
  const condBox = o =>
      `<div class="card"><div class="cond"><h3 style="margin:0">코뮤·모터 상태 <span class="tag">추정</span></h3><b class="st${o.cl || 0}">${o.cs ?? '-'}<small>${o.cs == null ? '' : '/ 100'}</small></b></div>${o.cw && o.cw.length ? `<table class="cutT"><tbody>${o.cw.map(q => `<tr><th scope="row">${q[0]}</th><td>${q[1]}</td><td class="st${q[2] >= 25 ? 2 : q[2] ? 1 : 0}">${q[2] ? '-' + q[2] : 0}점</td></tr>`).join('')}</tbody></table>` : `<div class="dim">${o.x ? '체크를 한 번 더 하면' : o.m ? '체크가 끝나면' : '모터를 고르고 체크하면'} 점수가 나옵니다</div>`}<div class="cond conM"><span>전류 파형 컨디션 <span class="dim">낮을수록 좋음</span></span><b>${o.con == null ? '측정 전' : f(o.con, 0)}</b></div>${!o.x ? '' : o.con == null ? '<div class="dim">H1.1과 다이얼을 새 펌웨어로 바꾸면 측정됩니다</div>' : `<div class="dim">불균형 ${f(o.un, 0)}% · 잡음 ${f(o.no, 0)}%</div>`}</div>`;
  const powBox = o =>
      `<div class="big4">${Object.keys(AX).map(k => `<div class="card"><label>${AX[k][0]}${GUESS[k] ? ' (추정)' : ''}</label><b>${k === 'sp' && o.sp != null ? '±' : ''}${f(o[k], AX[k][2])}<small>${o[k] == null ? '' : AX[k][1]}</small></b><div class="barM"><i style="width:${pos(o, k)}%"></i></div><span class="dim">${rank(o, k)}</span></div>`).join('')}</div>`;
  function det() {
    const m = get(ui.id); if (!m) { ui.t = 'lib'; return lib(); }
    const o = est(m), s = steps(m), R = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`, g = s.length > 1 ? s[s.length - 1].p - s[0].p : 0;
    return `<button class="backM" data-t="lib">‹ 보관함</button><div class="card"><div class="mrow">${icon(m.ty)}<div><div class="nm">${esc(m.nm)}</div><div class="dim">${esc(m.ty)}${m.memo ? ' · ' + esc(m.memo) : ''}</div></div><button class="small" data-e="${m.id}">수정</button></div>
      <div class="foot"><button data-use="${m.id}" class="${m.id === L.cur ? 'on' : ''}">${m.id === L.cur ? '지금 모터' : '이 모터로 바꾸기'}</button><button data-c="${m.id}">${ui.cmp.includes(m.id) ? '비교 빼기' : '비교 담기'}</button></div></div>
      <div class="sayM">${say(o)}</div>` + (!o.x ? '' :
      condBox(o) + powBox(o) +
      (s.length > 1 ? `<div class="card"><h3>길들이기 효과 <span class="tag g">${g >= 0 ? '+' : ''}${g}</span></h3>${line([{ c: '#b81d2f', p: s.map(x => x.p) }], s.map((_, i) => i ? i + 1 : '처음'), '체크별 파노')}<div class="dim">${cond(o)}로 체크한 순서</div></div>` : '') +
      (o.kt ? `<div class="card"><h3>전압별 파노 <span class="tag">추정</span></h3>${line([{ c: '#b81d2f', p: curve(o) }], vl, '전압별 파노')}</div>` : '') +
      `<div class="card"><h3>예상 속도</h3><div class="inp2"><label>기어비 (:1)<input id="mGear" type="number" step="0.1" min="1" inputmode="decimal" value="${+ui.gear}"></label><label>타이어 지름 (mm)<input id="mDia" type="number" step="0.5" min="10" inputmode="decimal" value="${+ui.dia}"></label></div><div class="rows">${R('부하 없을 때 최고 속도', `<span id="mSpd">${f(speed(o), 1, 'km/h')}</span>`)}</div><div class="dim">실제 주행은 무게와 마찰 때문에 이보다 느립니다.</div></div>
      <details class="card" open><summary>모든 수치</summary><div class="rows">${R('분당 회전수', (o.x.hz * 60).toLocaleString('ko', { maximumFractionDigits: 0 }) + ' rpm') + R('체크 전압 / 전류', `${f(o.x.v, 2)}V / ${f(o.i, 2)}A`) + R('소비 전력', f(o.w, 2, 'W')) + R('1W당 파노', f(o.pw)) + R('1mNm 부하 때 파노 (추정)', f(o.ld)) + R('Kv', f(o.kv, 0, 'rpm/V')) + R('토크 상수', f(o.kt, 2, 'mNm/A')) + R('손실 토크', f(o.loss, 2, 'mNm')) + R('멈춤 전류 (추정)', f(o.sa, 1, 'A')) + R('최대 출력 (추정)', f(o.pm, 1, 'W')) + R('모터 저항', m.r ? m.r.toFixed(2) + ' Ω' : '측정 전') + R('진동 VCON (낮을수록 좋음)', f(o.vc, 1)) + R('코뮤 점수 (100 만점, 추정)', `<span class="st${o.cl || 0}">${o.cs ?? '-'}</span>`) + R('전류 파형 컨디션 (낮을수록 좋음)', f(o.con, 0)) + R('파형 불균형 / 잡음', `${f(o.un, 0, '%')} / ${f(o.no, 0, '%')}`) + R('전류 흔들림 (낮을수록 좋음)', f(o.ai, 1, '%')) + R('정회전 / 역회전 파노', `${o.fw ?? '-'} / ${o.rv ?? '-'}`) + R('총 운전 시간', hm(Math.round(m.at))) + R('최고 기록', Math.max(...s.map(x => x.p))) + R('체크 횟수', m.st.length + '번')}</div></details>`);
  }
  // 비교 화면: 모터별 요약 → 항목별 순위 막대 → 그래프 → 전체 숫자 표
  // [이름, 값, 단위, 소수, 좋은 쪽(1 높을수록, -1 낮을수록), 추정, 쉬운 설명, 이 차이까지는 같은 것으로 봄]
  const CM = [['속도', 'hz', '파노', 0, 1, 0, '높을수록 빠릅니다. 직선이 많은 코스에 유리합니다.', 3], ['힘', 'sq', 'mNm', 1, 1, 1, '높을수록 오르막과 코너에서 덜 느려집니다.'], ['효율', 'ef', '%', 0, 1, 1, '높을수록 전기를 덜 낭비해 긴 코스에 유리합니다.'],
    ['회전 흔들림', 'sp', '파노', 1, -1, 0, '낮을수록 회전이 고릅니다.'], ['코뮤 상태', 'cs', '점', 0, 1, 1, '높을수록 접점(코뮤) 상태가 좋습니다. 100점 만점입니다.']];
  const CM2 = [['전류', 'i', 'A', 2, -1, 0, '부하 없이 돌 때 쓰는 전류입니다. 낮을수록 전기를 덜 씁니다.'], ['손실 토크', 'loss', 'mNm', 2, -1, 1, '모터가 스스로 도는 데 쓰는 힘입니다. 낮을수록 부드럽게 돕니다.'], ['저항', 'r', 'Ω', 2, -1, 0, '낮을수록 전기가 잘 흘러 힘이 좋습니다.'], ['부하 때 파노', 'ld', '파노', 0, 1, 1, '1mNm 힘이 걸렸을 때의 속도입니다. 높을수록 좋습니다.'], ['1W당 파노', 'pw', '', 0, 1, 0, '같은 전기로 얼마나 빨리 도는지입니다. 높을수록 좋습니다.'], ['진동 (VCON)', 'vc', '', 1, -1, 0, '낮을수록 진동이 적습니다.'], ['전류 흔들림', 'ai', '%', 1, -1, 0, '낮을수록 접점이 안정적입니다.'], ['파형 컨디션', 'con', '', 0, -1, 0, '낮을수록 전류 파형이 고릅니다.']];
  function cmp() {
    ui.cmp = ui.cmp.filter(get); const l = ui.cmp.map(i => est(get(i))).filter(o => o.x), none = ui.cmp.map(get).filter(m => m.last == null);
    l.forEach((o, i) => { o.c = CC[i]; });
    const pickBox = `<details class="card" data-keep="pk" ${ui.pk || l.length < 2 ? 'open' : ''}><summary>비교할 모터 고르기 <span class="dim">${ui.cmp.length} / 4</span></summary><div class="pkM">${L.list.map(m => { const on = ui.cmp.includes(m.id), o = l.find(x => x.id === m.id); return `<button data-c="${m.id}" class="${on ? 'on' : ''}" aria-pressed="${on}" ${m.last == null && !on ? 'disabled' : ''}><i style="background:${o ? o.c : '#cfd6d9'}"></i><span>${esc(m.nm)}</span><small>${m.last == null ? '체크 전' : m.res[m.last].p}</small></button>`; }).join('') || '<div class="dim">보관함에 모터가 없습니다</div>'}</div></details>`;
    const nn = none.length ? `<div class="warnM">체크 전이라 빠진 모터: ${none.map(m => esc(m.nm)).join(', ')}</div>` : '';
    if (l.length < 2) return seg() + nn + '<div class="sayM">모터를 2개 이상 고르면 바로 비교해 드립니다. 최대 4개까지 됩니다.</div>' + pickBox;
    const cs = l.map(cond), n = c => cs.filter(x => x === c).length, base = cs.slice().sort((a, b) => n(b) - n(a))[0], dif = new Set(cs).size > 1, ok = o => cond(o) === base, cv = l.filter(o => o.kt);
    // 한 항목의 순위: 화면에 보이는 자릿수로 견주고, 조건이 다르거나 측정 전인 모터는 순위에서 뺀다
    const judge = q => {
      const [, k, , d, dir, , , tol = 0] = q, val = o => +o[k].toFixed(d), a = l.filter(o => o[k] != null && ok(o)).sort((x, y) => dir * (val(y) - val(x))), top = a.length > 1 ? val(a[0]) : null;
      return { a, val, top, win: top == null || a.every(o => Math.abs(val(o) - top) <= tol) ? [] : a.filter(o => Math.abs(val(o) - top) <= tol), rest: l.filter(o => !a.includes(o)) };
    };
    const row = q => {
      const [nm, k, u, d, dir, g, tx, tol = 0] = q, j = judge(q); if (!j.a.length && !j.rest.some(o => o[k] != null)) return '';
      const mx = Math.max(...l.map(o => o[k] ?? 0), 1e-9), same = j.top != null && !j.win.length;
      const one = (o, r) => { const v = o[k], gap = r && j.top != null ? Math.abs(j.val(o) - j.top) : 0, best = j.win.includes(o);
        return `<div class="cbR${best ? ' best' : ''}"><span class="n"><i style="background:${o.c}"></i>${esc(o.nm)}</span><span class="v">${k === 'sp' && v != null ? '±' : ''}${f(v, d)}</span><span class="b"><i style="width:${v == null ? 0 : Math.max(2, v / mx * 100).toFixed(1)}%;background:${o.c}"></i></span><span class="g">${v == null ? '측정 전' : !r ? cond(o) : same ? '비슷함' : best ? '1등' : j.top == null ? '' : `${dir > 0 ? '-' : '+'}${f(gap, d)}`}</span></div>`; };
      return `<div class="card cbM"><h3>${nm}${u ? ` <span class="dim">${u}</span>` : ''}${g ? ' <span class="tag">추정</span>' : ''}</h3><div class="dim">${tx}${dir < 0 ? ' 막대가 짧을수록 좋습니다.' : ''}</div>${j.a.map(o => one(o, 1)).join('')}${j.rest.map(o => one(o, 0)).join('')}</div>`;
    };
    const js = CM.map(q => [q[0] === '회전 흔들림' ? '안정성' : q[0] === '코뮤 상태' ? '코뮤' : q[0], judge(q)]), won = o => js.filter(a => a[1].win.includes(o)).map(a => a[0]), sm = js.filter(a => a[1].top != null && !a[1].win.length).map(a => a[0]);
    const mine = o => `<button class="card cmM" data-d="${o.id}" style="border-top-color:${o.c}"><span class="h">${icon(o.m.ty)}<span class="p">${o.hz}<small>파노</small></span></span><b>${esc(o.nm)}</b><span class="dim">${esc(o.m.ty)}</span><span class="w">${won(o).map(x => `<span class="tag g">${x} 1등</span>`).join('') || `<span class="dim">${ok(o) ? '1등 항목 없음' : '조건이 달라 순위 제외'}</span>`}</span></button>`;
    const his = l.map(o => ({ o, p: steps(o.m).slice(-30).map(x => x.p) })).filter(x => x.p.length > 1), hn = Math.max(0, ...his.map(x => x.p.length)), leg = a => `<div class="lgM">${a.map(o => `<span><i style="background:${o.c}"></i>${esc(o.nm)}</span>`).join('')}</div>`;
    const more = CM2.map(row).join('');
    return seg() + nn + pickBox + (dif ? `<div class="warnM"><b>체크 조건이 다릅니다.</b> ${l.map(o => esc(o.nm) + ' ' + cond(o)).join(', ')}. ${base}가 아닌 모터는 순위에서 뺐습니다. 같은 조건으로 다시 체크해야 정확합니다.</div>` : '') +
      `<div class="cm2">${l.map(mine).join('')}</div>` + (sm.length ? `<div class="dim" style="margin:-2px 2px 10px">차이가 거의 없는 항목: ${sm.join(', ')}</div>` : '') + CM.map(row).join('') +
      (l.some(o => !o.kt) ? '<div class="dim" style="margin:0 2px 10px">힘과 효율은 길들이기 STEP을 하나 끝내면 나옵니다.</div>' : '') +
      (his.length ? `<div class="card"><h3>길들이기 효과</h3><div class="dim">체크할 때마다 잰 파노${hn >= 30 ? ' (최근 30번)' : ''}</div>${line(his.map(x => ({ c: x.o.c, p: x.p })), Array.from({ length: hn }, (_, i) => i + 1), '체크별 파노 비교', 200)}<div class="lgM">${his.map(x => { const g = x.p[x.p.length - 1] - x.p[0]; return `<span><i style="background:${x.o.c}"></i>${esc(x.o.nm)} <b style="display:inline;font-size:12.5px">${g >= 0 ? '+' : ''}${g}</b></span>`; }).join('')}</div></div>` : '') +
      (cv.length ? `<div class="card"><h3>전압별 파노 <span class="tag">추정</span></h3>${line(cv.map(o => ({ c: o.c, p: curve(o) })), vl, '전압별 파노 비교', 200)}${leg(cv)}</div>` : '') +
      (more ? `<details class="moreC" data-keep="mo" ${ui.mo ? 'open' : ''}><summary>전류·손실 토크·저항 등 더 비교하기</summary>${more}</details>` : '') +
      `<details class="card" data-keep="tb" ${ui.tb ? 'open' : ''}><summary>숫자만 표로 보기</summary><table class="cmpT"><thead><tr><th></th>${l.map(o => `<th scope="col"><i class="dotM" style="background:${o.c}"></i>${esc(o.nm)}</th>`).join('')}</tr></thead><tbody>${[...CM, ...CM2, ['정회전', 'fw', '파노', 0], ['역회전', 'rv', '파노', 0], ['운전 시간', 'h', '시간', 1]].map(q => { const w = q[4] ? judge(q).win : []; return `<tr><th scope="row">${q[0]}${q[2] ? `<br><small>${q[2]}</small>` : ''}</th>${l.map(o => `<td class="${w.includes(o) ? 'best' : ''}">${f(o[q[1]], q[3])}</td>`).join('')}</tr>`; }).join('')}</tbody></table></details>`;
  }
  const RK = { hz: ['직선 많은 코스', '속도 순위'], sq: ['오르막·코너 코스', '힘 순위'], ef: ['긴 코스', '효율 순위'], sp: ['꾸준함', '안정성 순위'], cs: ['코뮤 상태', '코뮤 점수 순위'] };
  function rnk() {
    const k = ui.rk, a = AR[k], A = all(), l = A.filter(o => o[k] != null).sort((x, y) => a[3] * (y[k] - x[k])), no = A.filter(o => o[k] == null), c0 = l[0] && cond(l[0]), mix = l.some(o => cond(o) !== c0);
    return seg() + `<div class="chips">${Object.keys(RK).map(x => `<button data-r="${x}" class="${x === k ? 'on' : ''}">${RK[x][0]}</button>`).join('')}</div><div class="card"><h3>${RK[k][1]}${GUESS[k] ? ' <span class="tag">추정</span>' : ''}</h3>${l.length ? l.map((o, i) => `<button class="rkM" data-d="${o.id}"><span class="n">${i + 1}</span><span><b>${esc(o.nm)}</b> <span class="dim">${esc(o.m.ty)}</span>${mix ? ` <span class="tag w">${cond(o)}</span>` : ''}</span><b class="v">${k === 'sp' ? '±' : ''}${f(o[k], a[2])} <span class="dim">${a[1]}</span></b></button>`).join('') : '<div class="dim">아직 측정한 모터가 없습니다</div>'}</div>` + (no.length ? `<div class="dim">측정 전이라 빠진 모터: ${no.map(o => esc(o.nm)).join(', ')}</div>` : '');
  }
  function draw(top) {
    const c = current(), co = c ? est(c) : {};            // 모터를 고르기 전이나 체크 전에도 빈 칸으로 항상 보여 준다
    const pb = $('prevBox'), op = pb.querySelector('details[open]'); pb.innerHTML = prevBox(c); if (op && pb.querySelector('details')) pb.querySelector('details').open = true;
    $('nowStat').innerHTML = powBox(co) + condBox(co); renderLog();
    const raw = ui.t === 'raw'; $('rawBox').classList.toggle('hide', !raw);
    if (document.activeElement && ['mGear', 'mDia'].includes(document.activeElement.id) && !top) return;
    $('motorBody').innerHTML = raw ? seg() : { lib, det, cmp, rank: rnk }[ui.t]();
    if (top) document.querySelector('main').scrollTop = 0;
    cardNow();
  }
  let nowKey = '';
  function cardNow() { const m = current(), k = m ? m.id + m.nm + m.ty + m.last + (m.last == null ? '' : m.res[m.last].p) + Math.floor(m.at / 60) : '-'; if (k === nowKey) return; nowKey = k;
    $('nowMotor').innerHTML = m ? `<div class="mrow">${icon(m.ty)}<div><div class="nm">${esc(m.nm)}</div><div class="dim">${esc(m.ty)}${m.at >= 60 ? ' · ' + hm(Math.round(m.at)) : ''}${m.last == null ? '' : ` · 파노 ${m.res[m.last].p}`}</div></div><button class="small">바꾸기</button></div>` : '<div class="mrow">' + icon('') + '<div><div class="nm">모터를 골라 주세요</div><div class="dim">모터별로 기록이 쌓입니다</div></div><button class="small primary">고르기</button></div>'; }

  // ---------------------------------------------------------- 고르기 / 등록 창
  let after = null, editId = null;
  const show = (id, on) => $(id).classList.toggle('hide', !on);
  function use(id) {
    if (id !== L.cur && busy()) { toast('길들이기 중에는 모터를 바꿀 수 없습니다'); return false; }
    L.cur = id; save(); draw(); return true;
  }
  function pick(cb) {
    if (busy()) { toast('길들이기 중에는 모터를 바꿀 수 없습니다'); return; }
    after = cb || null; if (!L.list.length) { edit(null); return; }
    $('mpickList').innerHTML = L.list.map(m => `<button class="dev ${m.id === L.cur ? 'sel' : ''}" data-p="${m.id}"><span><b>${esc(m.nm)}</b><span class="dim"> ${esc(m.ty)}</span></span><span class="dim">${m.last == null ? '체크 전' : m.res[m.last].p}</span></button>`).join(''); show('mpick', true);
  }
  function edit(id) {
    editId = id; const m = get(id); $('meditT').textContent = m ? '모터 수정' : '새 모터 등록';
    $('meNm').value = m ? m.nm : ''; $('meNm').placeholder = '모터 ' + (L.list.length + 1); $('meMemo').value = m ? m.memo : '';
    const ts = [...(m && !TYPES.includes(m.ty) ? [m.ty] : []), ...TYPES, ETC]; show('meTyIn', false); $('meTyIn').value = ''; $('meTy').innerHTML = ts.map(t => `<option ${m && m.ty === t ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const o = m ? L.list.filter(x => x !== m) : []; show('meMore', !!m); $('meTo').innerHTML = '<option value="">합칠 모터 선택</option>' + o.map(x => `<option value="${x.id}">${esc(x.nm)}</option>`).join('');
    show('mpick', false); show('medit', true);
  }
  const done = () => { const cb = after; after = null; if (cb) cb(); };
  $('mpickList').onclick = e => { const b = e.target.closest('[data-p]'); if (b && use(b.dataset.p)) { show('mpick', false); done(); } };
  $('mpickNew').onclick = () => edit(null);
  $('mpickX').onclick = () => { after = null; show('mpick', false); };
  $('meTy').onchange = () => { const e = $('meTy').value === ETC; show('meTyIn', e); if (e) $('meTyIn').focus(); };
  $('meX').onclick = () => { after = null; show('medit', false); };
  $('meOk').onclick = () => {
    const nm = $('meNm').value.trim().slice(0, 20), ty = $('meTy').value === ETC ? $('meTyIn').value.trim().slice(0, 20) || '기타' : $('meTy').value, memo = $('meMemo').value.trim().slice(0, 60);
    if (editId) { const m = get(editId); Object.assign(m, { nm: nm || m.nm, ty, memo }); } else { const m = add(nm, ty, memo); if (!busy()) L.cur = m.id; else toast('등록했습니다. 길들이기가 끝난 뒤 바꿀 수 있습니다'); }
    save(); show('medit', false); draw(); if (!editId) done();
  };
  function drop(id) { L.list = L.list.filter(m => m.id !== id); ui.cmp = ui.cmp.filter(x => x !== id); if (L.cur === id) L.cur = null; if (L.own === id) L.own = null; }
  $('meDel').onclick = () => { const m = get(editId); if (busy() && editId === L.cur) { toast('길들이는 중인 모터는 지울 수 없습니다'); return; } if (confirm(`'${m.nm}'의 기록을 모두 지울까요? 되돌릴 수 없습니다.`)) { drop(editId); save(); show('medit', false); ui.t = 'lib'; draw(true); } };
  $('meTo').onchange = () => {
    const a = get(editId), b = get($('meTo').value); if (!a || !b) return;
    if (!confirm(`'${a.nm}'의 기록을 '${b.nm}'에 합칠까요? '${a.nm}'은(는) 없어집니다.`)) { $('meTo').value = ''; return; }
    b.st = b.st.concat(a.st).sort((x, y) => x.t - y.t).slice(-200); b.at += a.at; b.ss = (b.ss || []).concat(a.ss || []).sort((x, y) => x.t - y.t).slice(-30);
    for (const d of [0, 1]) if (a.res[d] && (!b.res[d] || a.res[d].t > b.res[d].t)) b.res[d] = a.res[d];
    const t = d => b.res[d] ? b.res[d].t : 0; b.last = t(0) || t(1) ? (t(1) > t(0) ? 1 : 0) : null; if (a.r && (!b.r || a.made > b.made)) b.r = a.r;
    const c = L.cur === a.id, w = L.own === a.id; drop(a.id); if (c) L.cur = b.id; if (w) L.own = b.id; ui.id = b.id; save(); show('medit', false); draw(true);
  };

  // ---------------------------------------------------------- 내보내기 / 불러오기
  async function exp() {
    if (!L.list.length) { toast('내보낼 모터가 없습니다'); return; }
    const d = new Date(), name = `모터기록_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`, file = new File([JSON.stringify({ app: 'motor-breakin', v: 1, list: L.list })], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/.test(navigator.userAgent)) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const num = (x, lo, hi) => typeof x === 'number' && isFinite(x) && x >= lo && x <= hi ? x : null;
  function take(txt) {                                     // 남이 준 파일이므로 숫자와 길이를 확인하고 새 모터로 추가
    const j = JSON.parse(txt); if (j.app !== 'motor-breakin' || !Array.isArray(j.list)) throw 0; let n = 0;
    for (const x of j.list.slice(0, 200)) {
      if (!x || typeof x.nm !== 'string') continue;
      const m = { id: uid(), nm: x.nm.slice(0, 20) || '모터', ty: tyFix(String(x.ty || '기타').slice(0, 20)), memo: String(x.memo || '').slice(0, 60), at: num(x.at, 0, 1e8) || 0, r: num(x.r, .01, 5), res: {}, last: null, st: [], made: Date.now() };
      for (const d of [0, 1]) { const q = x.res && x.res[d]; if (q && num(q.p, 1, 2000) && num(q.hz, 1, 2000) && num(q.v, .3, 5) && num(q.a, .001, 20) && num(q.vn, .3, 5)) m.res[d] = { t: num(q.t, 0, 1e14) || 0, p: q.p, hz: q.hz, v: q.v, vn: q.vn, a: q.a, sp: num(q.sp, 0, 500), vc: num(q.vc, 0, 1e4), ai: num(q.ai, 0, 1000), cn: q.cn && num(q.cn.con, 0, 1e4) != null ? { con: +q.cn.con, un: num(q.cn.un, 0, 1e4) || 0, no: num(q.cn.no, 0, 1e4) || 0 } : null }; }
      m.last = m.res[x.last === 1 ? 1 : 0] ? (x.last === 1 ? 1 : 0) : m.res[0] ? 0 : m.res[1] ? 1 : null;
      for (const s of Array.isArray(x.st) ? x.st.slice(-200) : []) if (s && num(s.p, 1, 2000) && num(s.v, .3, 5)) m.st.push({ p: s.p, t: num(s.t, 0, 1e14) || 0, v: s.v, dir: s.dir ? 1 : 0, a: num(s.a, .001, 20), r: num(s.r, .01, 5), ai: num(s.ai, 0, 1000) });
      m.ss = (Array.isArray(x.ss) ? x.ss.slice(-30) : []).filter(q => q && num(q.t, 1, 1e14) && num(q.e, 1, 1e14)).map(q => ({ t: q.t, e: q.e, s: num(q.s, 0, 1e8) || 0, ro: num(q.ro, 1, 1e6) || 1, st: num(q.st, 1, 4) || 1, cy: num(q.cy, 1, 999) || 1, cn: num(q.cn, 1, 999), n: num(q.n, 0, 1e6) || 0, p: (Array.isArray(q.p) ? q.p : []).filter(v => num(v, 1, 2000)).slice(-30), y: ['pass', 'fail', 'err', 'lost'].includes(q.y) ? q.y : 'stop' }));
      if (m.last != null && !m.st.length) m.st.push({ p: m.res[m.last].p, t: m.res[m.last].t, v: m.res[m.last].vn, dir: m.last });
      L.list.push(m); n++;
    }
    return n;
  }
  function imp() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { if (!i.files[0]) return; try { const n = take(await i.files[0].text()); save(); draw(); toast(`모터 ${n}개를 불러왔습니다`); } catch (e) { toast('모터 기록 파일이 아닙니다'); } }; i.click(); }

  // ---------------------------------------------------------- 누르기
  $('motorBody').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.t) { ui.t = d.t; if (d.t === 'raw') send('data'); draw(true); }
    else if (d.ty) { ui.ty = d.ty; draw(); } else if (d.r) { ui.rk = d.r; draw(); }
    else if (d.d) { ui.id = d.d; ui.t = 'det'; draw(true); } else if (d.e) edit(d.e); else if (d.new) { after = null; edit(null); }
    else if (d.use) { if (d.use !== L.cur && use(d.use)) toast(`지금 모터를 '${current().nm}'(으)로 바꿨습니다`); }
    else if (d.exp) exp(); else if (d.imp) imp();
    else if (d.c) { if (ui.cmp.includes(d.c)) ui.cmp = ui.cmp.filter(x => x !== d.c); else if (ui.cmp.length >= 4) { toast('비교는 4개까지 됩니다'); return; } else ui.cmp.push(d.c); save(); draw(); }
  };
  $('motorBody').addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.keep; if (k && e.target.isConnected) ui[k] = e.target.open; }, true);
  $('motorBody').oninput = e => { const k = { mGear: 'gear', mDia: 'dia' }[e.target.id]; if (k) { const v = +e.target.value; if (v > 0) { ui[k] = v; save(); } $('mSpd').textContent = v > 0 ? f(speed(est(get(ui.id))), 1, 'km/h') : '-'; } };
  $('nowMotor').onclick = e => { if (e.target.closest('button')) pick(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', save);
  return { current, history, onStat, onData, onLog, before, lastTxt, own, draw, pick, edit(cb) { after = cb; edit(null); }, claim, save, take, busy, isOwn: () => L.own === L.cur, back() { for (const i of ['medit', 'mpick']) if (!$(i).classList.contains('hide')) { after = null; show(i, false); return true; } if ($('tab-data').classList.contains('on') && ui.t === 'det') { ui.t = 'lib'; draw(true); return true; } return false; }, get lib() { return L; } };
})();
Motors.draw();
renderGraphs();
