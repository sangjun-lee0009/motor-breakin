// 모터 길들이기 휴대폰 앱 화면. 통신 규격 = motor_breakin_dial/통신규격.md
// 실제 앱: 안드로이드 쪽 Native 객체 / PC 시뮬레이터(#sim): 부모 창의 DialSim
'use strict';
const $ = id => document.getElementById(id);
const SIM = location.hash.includes('sim') && window.parent && window.parent.DialSim;

// ------------------------------------------------------------ 연결 계층
const Link = SIM ? (() => {
  const D = window.parent.DialSim;
  let fwT = 0;
  return {
    scan() { setTimeout(() => onDev('MOTOR-BREAKIN (시뮬레이터)', 'SIM', -48), 400); },
    stopScan() {},
    connect() { onConn(1, '연결 중'); setTimeout(() => { D.phoneConnect(onLine, onStat); onConn(2, '연결됨'); }, 600); },
    disconnect() { D.phoneDisconnect(); onConn(0, '끊김'); },
    send(s) { D.phoneSend(s); },
    fwInfo() { return JSON.stringify({ pano: '4.0.0', dial: D.FW_VER }); },
    sendFw(kind, src) {
      const ver = src === 'file' ? '4.0.1' : '4.0.0';
      if (kind === 'pano') D.fwSetVer(ver);
      pendingFw = { kind, size: kind === 'pano' ? 840416 : 2163072 };
      D.phoneSend(`fw ${kind} ${pendingFw.size} 8cc7750d`);
      clearInterval(fwT);
      fwT = setInterval(() => {
        const p = D.fwProgress();
        if (p < 0) return;
        onFw(Math.floor(p * 100), '전송 중');
        if (p >= 1) { clearInterval(fwT); D.phoneSend('fwend'); }
      }, 200);
    },
  };
})() : {
  scan() { Native.scan(); }, stopScan() { Native.stopScan(); },
  connect(id) { Native.connect(id); }, disconnect() { Native.disconnect(); },
  send(s) { Native.send(s); }, fwInfo() { return Native.fwInfo(); },
  sendFw(kind, src) { Native.sendFw(kind, src); },
};
let pendingFw = null;

// ------------------------------------------------------------ 상태
const st = { conn: 0, auth: false, devId: '', cfg: {}, stat: null, data: null, log: [], ver: {}, seg: '', segTotal: 0 };
const PH = ['대기', '운전', '휴식', '체크 준비', '체크 중', '목표 달성', '목표 미달', '일시정지', '정지'];
const ERR = { 1: ['H-Bridge 응답 없음', '연결선을 확인하세요'], 2: ['12V 전원 이상', '어댑터를 확인하세요'], 3: ['전류가 너무 큽니다', '모터를 확인하세요'],
  5: ['파노 신호 없음', '연결·밀착을 확인하세요'], 6: ['켜진 패턴이 없습니다', '패턴을 켜 주세요'], 7: ['모터 전원 미설정', '설정 → 기기에서 선택'] };
const hm = x => { const s = Math.round(x); return s >= 3600 ? `${Math.floor(s / 3600)}시간 ${Math.floor(s / 60) % 60}분` : `${Math.floor(s / 60)}분 ${s % 60}초`; };
const fmtTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const WEB = !!document.querySelector('link[rel=manifest]'), DEMO = WEB && location.hash === '#demo', PRE = DEMO ? 'demo_' : '';   // 가상 기기 기록은 진짜 기록과 따로 저장
const store = { get(k, d) { try { return localStorage.getItem(PRE + k) ?? d; } catch (e) { return d; } }, set(k, v) { try { !window.WIPED && localStorage.setItem(PRE + k, v); } catch (e) {} } };

function log(s) { const b = $('logBox'); b.textContent = new Date().toLocaleTimeString() + '  ' + s + '\n' + b.textContent.slice(0, 4000); }
let toastT = 0;
function toast(s) { const t = $('toast'); t.textContent = s; t.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hide'), 2500); }

// ------------------------------------------------------------ 네이티브/시뮬레이터 → 화면
const devs = {};
window.onDev = (name, id, rssi) => {
  devs[id] = { name, id, rssi };
  const box = $('devList'); box.innerHTML = '';
  Object.values(devs).sort((a, b) => b.rssi - a.rssi).forEach(d => {
    const e = document.createElement('div');
    e.className = 'dev' + (d.id === st.devId ? ' sel' : '');
    e.innerHTML = `<div><b>${d.name}</b><div class="dim">${d.id}</div></div><span class="dim">${d.rssi == null ? '' : d.rssi + ' dBm'}</span>`;
    e.onclick = () => pickDev(d.id);
    box.appendChild(e);
  });
};
window.onConn = (state, msg) => {
  st.conn = state;
  log('연결 상태: ' + msg);
  const b = $('connBtn');
  b.className = 'pill ' + (state === 2 && st.auth ? 'on' : state ? 'wait' : 'off');
  b.textContent = state === 2 ? (st.auth ? '연결됨' : '인증 중') : state === 1 ? '연결 중' : '연결';
  if (state === 2 && !st.auth) send('auth ' + $('pin').value.trim());
  if (state === 0) { st.auth = false; st.stat = null; render(); saveRun(true); }
  renderNow();
};
window.onLine = line => {
  if (line.startsWith('ok auth')) {
    st.auth = true; store.set('pin_' + st.devId, $('pin').value.trim()); store.set('lastDev', st.devId);
    $('sheet').classList.add('hide'); onConn(2, '인증 완료 (Dial v' + line.slice(8) + ')');
    toast('다이얼에 연결되었습니다'); send('get'); send('data'); send('log'); send('ver');
    return;
  }
  if (line === 'err auth') { store.set('pin_' + st.devId, ''); $('pin').value = ''; Link.disconnect(); toast('연결 번호가 틀렸습니다'); log('인증 실패'); $('sheet').classList.remove('hide'); return; }
  if (line.startsWith('cfg ')) { line.slice(4).split(',').forEach(kv => { const [k, v] = kv.split('='); if (k) st.cfg[k] = +v; }); return; }
  if (line === 'ok get') { renderSet(); return; }
  if (line.startsWith('con ')) { try { st.con = JSON.parse(line.slice(4)); } catch (e) { st.con = null; } return; }      // 전류 파형 컨디션 (H1.1 v101). data보다 먼저 온다
  if (line.startsWith('data ')) { try { st.data = JSON.parse(line.slice(5)); } catch (e) {} renderData(); Motors.onData(); if (graphOn()) renderGraphs(); return; }
  if (line.startsWith('log ')) { st.log = line.slice(4).split(',').filter(x => x).map(Number); renderLog(); Motors.onLog(st.log); return; }
  if (line.startsWith('ver ')) { line.slice(4).split(',').forEach(kv => { const [k, v] = kv.split('='); st.ver[k] = v; }); renderVer(); return; }
  if (line.startsWith('ok ') && line.includes('=')) { const [k, v] = line.slice(3).split('='); st.cfg[k] = +v; return; }
  if (line.startsWith('err start')) { const n = +line.slice(10); toast(n < 0 ? '이미 동작 중입니다' : '시작할 수 없음: ' + (ERR[n] || ['오류 ' + n])[0]); return; }
  if (line === 'ok fwstored') { onFw(100, '파노 펌웨어를 다이얼에 저장했습니다'); toast('다이얼에 저장 완료 - 파노체커로 전송합니다'); send('panoupd'); send('ver'); return; }
  if (line === 'ok reboot') { onFw(100, '다이얼이 다시 시작합니다'); toast('다이얼 업데이트 완료'); return; }
  if (line === 'ok panoupd') { onFw(0, '파노체커로 전송 중'); return; }
  if (line.startsWith('reg MB1-')) { $('regCode').value = line.slice(4); $('regBox').classList.remove('hide'); return; }
  if (line === 'err cmd' && st.reg) { st.reg = 0; toast('다이얼 펌웨어 1.0.19부터 됩니다'); return; }
  if (FWERR[line]) { toast(FWERR[line]); log(line); return; }
  if (line.startsWith('err')) { toast('기기 응답: ' + line); log(line); return; }
};
window.onStat = json => {
  let s; try { s = JSON.parse(json); } catch (e) { return; }
  const prev = st.stat;
  st.stat = s;
  const seg = [s.ph, s.st, s.cy, s.ro].join('/');
  if (seg !== st.seg) { st.seg = seg; st.segTotal = s.lt; }
  if (s.lt > st.segTotal) st.segTotal = s.lt;
  if (prev ? prev.ln !== s.ln : s.ln) { send('log'); send('data'); }
  if (prev && prev.ph !== s.ph && (s.ph === 5 || s.ph === 6)) toast(s.ph === 5 ? `목표 달성! 파노 ${s.lp}` : `목표 미달 (마지막 ${s.lp})`);
  if (s.up === 1) onFw(s.upp, '파노체커로 전송 중');
  if (prev && prev.up === 1 && s.up === 2) { onFw(100, '파노체커 업데이트 완료'); send('ver'); }
  if (prev && prev.up === 1 && s.up === 3) onFw(0, '파노체커 전송 실패');
  addLive(s);
  Motors.onStat(prev, s);
  render();
};
const FWERR = { 'err sign': '제작자가 만든 파일이 아니거나 내용이 손상됐습니다', 'err otherdevice': '다른 다이얼 전용 파일입니다. 이 기기의 등록 코드로 받은 파일을 쓰세요', 'err otherpano': '다른 파노체커 전용 파일입니다. 등록 코드를 다시 보내 새 파일을 받으세요',
  'err needsealed': '이 기기는 전용 파일(.mbf)만 받습니다', 'err sealkey': '기기 열쇠를 준비하지 못했습니다. 다이얼을 껐다 켜 보세요', 'err wrongfile': '이 기기용 파일이 아닙니다', 'err crc': '전송 중 내용이 깨졌습니다. 다시 보내세요' };
window.onFw = (pct, msg) => {
  for (const k in FWERR) if (msg.endsWith(k)) msg = FWERR[k];
  $('fwProg').classList.remove('hide'); $('fwBar').style.width = pct + '%';
  $('fwMsg').textContent = msg + (pct > 0 && pct < 100 ? ` ${pct}%` : '');
};
window.onLog = s => log(s);
function send(s) { if (st.conn === 2) Link.send(s); }

// ------------------------------------------------------------ 진행 화면
function render() {
  const s = st.stat, on = !!s && st.auth;
  ['bStart', 'bCheck', 'bPause', 'bStop'].forEach(id => $(id).disabled = !on);
  if (!on) {
    $('rRound').textContent = st.conn ? '인증 대기' : '연결 안 됨'; $('rPhase').textContent = '-'; $('rBig').textContent = '--:--'; $('rSub').textContent = '';
    $('ringBar').style.strokeDashoffset = 552.9; $('errBox').classList.add('hide'); $('liveBox').classList.add('hide');
    return;
  }
  const active = s.ph >= 1 && s.ph <= 4, paused = s.ph === 7, done = s.ph === 5 || s.ph === 6;
  const col = s.ph === 5 ? 'var(--ok)' : s.ph === 6 || s.ph === 8 ? 'var(--bad)' : s.ph === 2 ? 'var(--rest)' : 'var(--run)';
  const rounds = st.cfg.rounds || 0, cycles = st.cfg.cycles || 1;
  $('rRound').textContent = s.ph === 0 ? '대기' : `STEP ${s.ro}${rounds ? ' / ' + rounds : ''}`;
  $('rPhase').textContent = s.ph === 1 ? (s.dir ? '역회전' : '정회전') : PH[s.ph];
  $('rPhase').style.color = col;
  $('rBig').textContent = s.ph === 4 ? (s.pn || '---') : done ? (s.lp || '-') : active ? fmtTime(s.lt) : '--:--';
  $('rSub').textContent = s.ph === 1 || s.ph === 2 ? `패턴 ${s.st}${st.cfg[`s${s.st}.pl`] > 0 && PULSE[st.cfg[`s${s.st}.pl`]] ? ' ' + PULSE[st.cfg[`s${s.st}.pl`]][0] : ''} · ${s.cy}/${cycles}` : st.cfg.target ? `목표 ${st.cfg.target}` : '';
  const f = active && st.segTotal ? 1 - s.lt / st.segTotal : done || s.ph === 8 ? 1 : 0;
  const bar = $('ringBar'); bar.style.stroke = col; bar.style.strokeDashoffset = 552.9 * (1 - Math.max(0, Math.min(1, f)));
  $('bPause').textContent = paused ? '계속' : '일시정지';
  $('bPause').disabled = !(active || paused);
  $('bStart').disabled = $('bCheck').disabled = active || paused;
  const e = s.ph === 8 && ERR[s.er];
  $('errBox').classList.toggle('hide', !e);
  if (e) { $('errA').textContent = e[0]; $('errB').textContent = e[1]; }
  $('kOut').textContent = s.v > 0 ? `${s.dir ? '역' : '정'} ${s.v.toFixed(2)}V ${s.a.toFixed(2)}A` : '정지';
  $('kVin').textContent = s.vin.toFixed(1) + ' V';
  $('kPano').textContent = s.pl ? (s.pn ? `${s.pn}  (${s.hz.toFixed(1)} Hz)` : '-') : '파노 끊김';
  $('kPano').style.color = s.pl ? '' : 'var(--bad)';
  $('kVcon').textContent = s.vc ? s.vc.toFixed(1) : '-';
  $('liveBox').classList.toggle('hide', !active);      // 도는 중에만 실시간 값
  $('lPano').textContent = s.pl ? s.pn || '-' : '끊김'; $('lAmp').textContent = s.v > 0 ? s.a.toFixed(2) + ' A' : '-'; $('lVcon').textContent = s.vc ? s.vc.toFixed(1) : '-';
  $('kLast').textContent = s.ln ? `${s.lp} (STEP ${s.ln})` : '-';
  const tg = st.cfg.target; $('kTarget').textContent = !tg ? '-' : !s.lp ? tg : s.lp >= tg ? `${tg} 달성` : `${tg} (${tg - s.lp} 남음)`;
  $('kAcc').textContent = s.acc !== undefined ? Math.round(s.acc) + ' V·s' : '-';
  const mo = Motors.current(); $('kAt').textContent = mo ? hm(Math.max(mo.at, Motors.isOwn() ? s.at || 0 : 0)) : s.at !== undefined ? hm(s.at) : '-';   // 지금 모터의 합계
}
function renderLog() {
  const M = typeof Motors === 'undefined' ? null : Motors, L = !M || M.own() ? st.log : [], tg = st.cfg.target || 0, svg = $('logChart');   // 다른 모터로 바꿨으면 다이얼의 회차 기록은 그 모터 것이 아니다
  const old = M ? M.before(L).slice(-Math.max(0, 12 - L.length) || 1e9) : [];
  $('logInfo').textContent = L.length ? `${st.stat ? st.stat.ln : L.length}회 체크` + (st.stat && st.stat.ln > L.length ? ` (최근 ${L.length}회 표시)` : '') : old.length ? '' : '아직 체크 전';
  if (old.length) $('logInfo').textContent = (L.length ? `이번 ${st.stat ? st.stat.ln : L.length}회 · ` : '') + `회색 = 이전 ${old.length}회`;
  if (!L.length && !old.length) { svg.innerHTML = '<text x="160" y="68" text-anchor="middle" fill="#9aa5ab" font-size="13">체크가 끝나면 여기에 표시됩니다</text>'; return; }
  const B = old.concat(L), k = old.length;
  const all = B.concat(tg ? [tg] : []), lo = Math.min(...all) - 10, hi = Math.max(...all) + 10, n = Math.max(B.length, 6);
  const y = v => 112 - (v - lo) / (hi - lo) * 96, w = 296 / n;
  let h = '';
  B.forEach((v, i) => {
    const x = 14 + i * w, c = i < k ? '#aab4b9' : v >= tg ? '#1f8a4c' : '#b81d2f';
    h += `<rect x="${x + w * .18}" y="${y(v)}" width="${w * .64}" height="${116 - y(v)}" rx="3" fill="${c}" opacity=".85"/>`;
    h += `<text x="${x + w / 2}" y="${y(v) - 4}" text-anchor="middle" font-size="10.5" fill="#1d2326">${v}</text>`;
    h += `<text x="${x + w / 2}" y="128" text-anchor="middle" font-size="10" fill="#6b767c">${i < k ? '이전' : (st.stat ? st.stat.ln : L.length) - L.length + i - k + 1}</text>`;
  });
  if (tg) h += `<line x1="10" x2="314" y1="${y(tg)}" y2="${y(tg)}" stroke="#1f8a4c" stroke-dasharray="4 3"/><text x="314" y="${y(tg) - 4}" text-anchor="end" font-size="10" fill="#1f8a4c">목표 ${tg}</text>`;
  svg.innerHTML = h;
}

// ------------------------------------------------------------ 설정 화면
const timeStep = (v, d) => {
  const b = d > 0 ? v : v - 1, s = b < 120 ? 10 : b < 600 ? 30 : 60;
  return Math.floor(v / s) * s === v || d > 0 ? (Math.floor(v / s) + d) * s : Math.floor(v / s) * s;
};
let setT = {};
function setVal(k, v, keep) {
  st.cfg[k] = v;
  clearTimeout(setT[k]);
  setT[k] = setTimeout(() => send(`set ${k} ${v}`), 250);
  if (!keep) renderSet();                                 // 끄는 중에 다시 그리면 손잡이를 놓치므로 그때는 숫자만 바꾼다
}
// 펄스: 다이얼 1.0.20부터 (그 전 펌웨어는 값이 오지 않아 칸을 숨긴다)
// 전압을 끄지 않고 오르내린다. 높낮이 a·b = 설정 전압 a초, 60% 전압 b초
const PULSE = [['연속', '지금처럼 같은 전압으로 계속 돌립니다'], ['높낮이 3·3', '설정 전압 3초, 60% 전압 3초를 번갈아 돌립니다'], ['높낮이 5·2', '설정 전압 5초, 60% 전압 2초를 번갈아 돌립니다'], ['높낮이 2·2', '설정 전압 2초, 60% 전압 2초로 빠르게 번갈아 돌립니다'], ['높낮이 10·5', '설정 전압 10초, 60% 전압 5초를 번갈아 돌립니다'], ['서서히 올리기', '절반 전압에서 설정 전압까지 6초 동안 올리기를 반복합니다'], ['오르내리기', '절반 전압과 설정 전압 사이를 6초씩 천천히 오르내립니다']];
function rowPulse(k) {
  const v = st.cfg[k] || 0;
  return `<div class="row"><span>펄스</span><span class="val">${PULSE[v] ? PULSE[v][0] : v}</span></div><div class="chips plS">${PULSE.map((p, i) => `<button class="${v === i ? 'on' : ''}" data-k="${k}" data-v="${i}">${p[0]}</button>`).join('')}</div><div class="note">${PULSE[v] ? PULSE[v][1] : ''}</div>`;
}
function rowSeg(label, k, opts) {
  return `<div class="row"><span>${label}</span><div class="seg">${opts.map(([v, t]) => `<button class="${st.cfg[k] === v ? 'on' : ''}" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div></div>`;
}
function rowStep(label, k, txt, lo, hi, kind = 'n') {
  return `<div class="row"><span>${label}</span><div class="step"><button data-st="${k}" data-d="-1" data-lo="${lo}" data-hi="${hi}" data-kind="${kind}">−</button><span class="val ed" data-ek="${k}" data-lo="${lo}" data-hi="${hi}" data-kind="${kind}">${txt}</span><button data-st="${k}" data-d="1" data-lo="${lo}" data-hi="${hi}" data-kind="${kind}">+</button></div></div>`;
}
function renderSet() {
  const c = st.cfg, has = Object.keys(c).length > 0;
  $('setOff').classList.toggle('hide', has);
  if (!has) { $('setBody').innerHTML = ''; return; }
  let h = '';
  h += '<div class="sec">체크 · 반복</div><div class="card">';
  h += rowStep('목표 파노', 'target', c.target, 250, 799);
  h += rowSeg('체크 전압', 'checkv', [[28, '2.8 V'], [29, '2.9 V']]);
  h += rowSeg('체크 방향', 'checkdir', [[0, '정회전'], [1, '역회전']]);
  h += rowStep('체크 시간', 'checks', c.checks + '초', 5, 20);
  h += rowStep('패턴 반복', 'cycles', c.cycles + '번', 1, 99);
  h += rowStep('최대 STEP (0 = 무제한)', 'rounds', c.rounds ? c.rounds + '회' : '무제한', 0, 99);
  h += '</div><div class="sec">길들이기 패턴 (순서대로 실행)</div>';
  for (let i = 1; i <= 4; i++) {
    const p = k => c[`s${i}.${k}`];
    h += `<div class="card pat ${p('on') ? '' : 'off'}"><div class="row"><span><b style="font-size:16px;display:inline">패턴 ${i}</b></span><button class="sw ${p('on') ? 'on' : ''}" data-k="s${i}.on" data-v="${p('on') ? 0 : 1}"></button></div>`;
    if (p('on')) {
      h += rowSeg('방향', `s${i}.dir`, [[0, '정회전'], [1, '역회전']]);
      h += `<div class="row"><span>전압</span><span class="val">${(p('v') / 10).toFixed(1)} V</span></div><input type="range" min="5" max="30" step="1" value="${p('v')}" data-rk="s${i}.v">`;
      h += rowStep('운전 시간', `s${i}.run`, fmtTime(p('run')), 10, 3600, 't');
      h += rowStep('휴식 시간', `s${i}.rest`, p('rest') ? fmtTime(p('rest')) : '없음', 0, 1800, 't');
      if (p('pl') !== undefined) h += rowPulse(`s${i}.pl`);
    }
    h += '</div>';
  }
  h += '<div class="sec">기기</div><div class="card">';
  h += rowSeg('모터 전원 (H-Bridge 스위치)', 'rail', [[1, '5V 쪽'], [2, '12V 쪽']]);
  h += '<div class="note">12V DC 잭 사용 시 H-Bridge 스위치를 12V 쪽에 두세요 (기본). 스위치가 5V 쪽이면 이 값도 5V로 맞춰야 전압이 정확합니다.</div>';
  h += rowStep('과전류 정지', 'maxa', (c.maxa / 10).toFixed(1) + ' A', 5, 30, 'a10');
  h += rowStep('전압 보정', 'calv', c.calv + ' %', 80, 120);
  h += rowStep('전류 보정', 'cala', c.cala + ' %', 20, 250);
  h += rowStep('화면 밝기', 'bright', c.bright + ' %', 10, 100);
  h += rowSeg('알림음', 'beep', [[1, '켜짐'], [0, '꺼짐']]);
  h += rowSeg('다이얼 방향', 'knob', [[0, '기본'], [1, '반대']]);
  h += '</div>';
  $('setBody').innerHTML = h;
}
$('setBody').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.k) { setVal(b.dataset.k, +b.dataset.v); return; }
  if (b.dataset.st) {
    const k = b.dataset.st, d = +b.dataset.d, lo = +b.dataset.lo, hi = +b.dataset.hi;
    let v = st.cfg[k];
    v = b.dataset.kind === 't' ? timeStep(v, d) : v + d;
    setVal(k, Math.max(lo, Math.min(hi, v)));
  }
});
// 숫자를 누르면 직접 입력 (시간은 2:00 또는 200 = 2분 0초, 전류는 A)
$('setBody').addEventListener('click', e => {
  const sp = e.target.closest('.ed'); if (!sp || sp.querySelector('input')) return;
  const k = sp.dataset.ek, kind = sp.dataset.kind, lo = +sp.dataset.lo, hi = +sp.dataset.hi, v = st.cfg[k];
  const inp = document.createElement('input');
  inp.className = 'edin';
  inp.inputMode = kind === 't' ? 'numeric' : 'decimal';
  inp.value = kind === 't' ? fmtTime(v) : kind === 'a10' ? (v / 10).toFixed(1) : v;
  sp.textContent = ''; sp.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const fin = ok => {
    if (done) return; done = true;
    const t = inp.value.trim();
    let n = NaN;
    if (ok && t) {
      if (kind === 't') { const m = t.split(':'); n = m.length === 2 ? (+m[0]) * 60 + (+m[1]) : /^\d+$/.test(t) ? Math.floor(+t / 100) * 60 + +t % 100 : NaN; }
      else if (kind === 'a10') n = Math.round(parseFloat(t) * 10);
      else n = Math.round(parseFloat(t));
    }
    if (isFinite(n)) { const c = Math.max(lo, Math.min(hi, n)); if (c !== n) toast(`범위 ${kind === 't' ? fmtTime(lo) + '~' + fmtTime(hi) : kind === 'a10' ? lo / 10 + '~' + hi / 10 : lo + '~' + hi}로 맞췄습니다`); setVal(k, c); }
    else renderSet();
  };
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); fin(true); } else if (ev.key === 'Escape') fin(false); });
  inp.addEventListener('blur', () => fin(true));
});
$('setBody').addEventListener('input', e => { const k = e.target.dataset.rk; if (!k) return; setVal(k, +e.target.value, true); e.target.previousElementSibling.querySelector('.val').textContent = (e.target.value / 10).toFixed(1) + ' V'; });

// ------------------------------------------------------------ 데이터 / 기기 화면
function renderData() {
  const d = st.data, ok = d && d.ok, v = (x, n, u) => ok && isFinite(x) ? `${(+x).toFixed(n)} ${u}` : '-';
  $('dataTitle').textContent = ok ? '모터 데이터' : '데이터 없음 (체크 전)';
  if (d) $('dataNote').textContent = d.rm ? '저항은 길들이기 중 여러 전압에서 측정한 값입니다 (H-Bridge·배선 저항 포함).' : '저항은 길들이기 STEP 하나가 끝나면 측정됩니다. 그 전에는 기본값 0.27 Ω으로 계산합니다.';
  const rows = [['파노', ok ? d.pano : '-', 1], ['주파수', v(d && d.hz, 1, 'Hz')], ['회전수', v(d && d.rpm, 0, 'rpm'), 1], ['전압', v(d && d.v, 2, 'V')],
    ['전류', v(d && d.a, 2, 'A')], ['소비 전력', v(d && d.w, 2, 'W')], ['RPM/V', ok ? Math.round(d.rpm / d.v) : '-'], ['역기전력', v(d && d.bemf, 2, 'V')],
    ['Kv', v(d && d.kv, 0, 'rpm/V')], ['토크 상수', v(d && d.kt, 3, 'mNm/A'), 1], ['손실 토크', v(d && d.loss, 3, 'mNm')], ['멈춤 전류', v(d && d.sa, 1, 'A')],
    ['멈춤 토크', v(d && d.st, 2, 'mNm'), 1], ['최대 출력', v(d && d.pm, 2, 'W')], ['모터 저항 (측정)', d && d.rm ? (+d.r).toFixed(2) + ' Ω' : '측정 전'], ['입력 전원', st.stat ? st.stat.vin.toFixed(1) + ' V' : '-'],
    ['길들인 양 (누적)', st.stat && st.stat.acc !== undefined ? Math.round(st.stat.acc) + ' V·s' : '-', 1], ['운전 시간 (누적)', st.stat && st.stat.at !== undefined ? hm(st.stat.at) : '-']];
  $('dataGrid').innerHTML = rows.map(([a, b, hl]) => `<div class="card ${hl ? 'hl' : ''}"><label>${a}</label><b>${b}</b></div>`).join('');
}
function renderVer() {
  const v = st.ver;
  $('verRows').innerHTML = `<div><span>다이얼</span><b>${v.dial || '-'}</b></div><div><span>파노체커</span><b>${v.pano || '연결 안 됨'}</b></div><div><span>다이얼에 저장된 파노 펌웨어</span><b>${v.stored || '없음'}</b></div>`;
}
function fwGo(kind, src) {
  if (!st.auth) { toast('먼저 다이얼에 연결하세요'); return; }
  if (st.stat && st.stat.ph >= 1 && st.stat.ph <= 4) { toast('길들이기 중에는 업데이트할 수 없습니다'); return; }
  onFw(0, kind === 'pano' ? '파노 펌웨어를 다이얼로 보내는 중' : '다이얼 펌웨어 보내는 중');
  Link.sendFw(kind, src);
}

// ------------------------------------------------------------ 연결 창 / 탭
function pickDev(id) { st.devId = id; if (!$('pin').value.trim()) $('pin').value = store.get('pin_' + id, ''); window.onDev(devs[id].name, id, devs[id].rssi); tryConnect(); }
function tryConnect() {
  if (!st.devId) return;
  if (!/^\d{6}$/.test($('pin').value.trim())) { toast('다이얼 화면의 6자리 번호를 넣으세요 (연결 → 휴대폰 번호)'); $('pin').focus(); return; }
  Link.stopScan(); Link.connect(st.devId);
}
$('pin').addEventListener('input', () => { if (/^\d{6}$/.test($('pin').value.trim()) && st.devId && st.conn === 0) tryConnect(); });
$('connBtn').onclick = () => {
  if (st.conn) { Link.disconnect(); return; }
  $('sheet').classList.remove('hide'); $('devList').innerHTML = '<div class="dim">찾는 중…</div>';
  for (const k in devs) delete devs[k];
  Link.scan();
};
$('sheetScan').onclick = () => { for (const k in devs) delete devs[k]; $('devList').innerHTML = '<div class="dim">찾는 중…</div>'; Link.scan(); };
$('sheetClose').onclick = () => { Link.stopScan(); $('sheet').classList.add('hide'); };
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'data') { send('data'); Motors.draw(); }
  if (b.dataset.tab === 'graph') renderGraphs();
  if (b.dataset.tab === 'dev') send('ver');
});
$('bStart').onclick = () => {
  if (!Motors.current()) { Motors.pick(() => $('bStart').onclick()); return; }
  const a = st.stat && st.stat.acc;
  if (!(a >= 1) || !Motors.isOwn()) { Motors.claim(); send('start'); return; }     // 다른 모터로 바꿨으면 다이얼 누적값을 0으로 하고 시작
  $('askNm').textContent = Motors.current().nm;
  $('askAcc').textContent = `${Math.round(a)} V·s (${hm(st.stat.at || 0)} 운전)`;
  $('askPrev').textContent = Motors.lastTxt();
  $('ask').classList.remove('hide');
};
$('askNo').onclick = () => { $('ask').classList.add('hide'); send('start'); };
$('askYes').onclick = () => { $('ask').classList.add('hide'); Motors.edit(() => { Motors.claim(); send('start'); }); };
$('askCancel').onclick = () => $('ask').classList.add('hide');
$('bCheck').onclick = () => { if (!Motors.current()) { Motors.pick(() => $('bCheck').onclick()); return; } Motors.claim(); send('check'); };
$('bPause').onclick = () => send(st.stat && st.stat.ph === 7 ? 'resume' : 'pause');
$('bStop').onclick = () => { if (confirm('길들이기를 정지할까요?')) send('stop'); };
$('bData').onclick = () => send('data');
$('bVer').onclick = () => send('ver');
$('bReg').onclick = () => { if (!st.auth) { toast('먼저 다이얼에 연결하세요'); return; } st.reg = 1; send('reg'); };
$('regCopy').onclick = async () => { const t = $('regCode'); try { await navigator.clipboard.writeText(t.value); } catch (e) { t.select(); document.execCommand('copy'); } toast('복사했습니다'); };
$('fwPanoIn').onclick = () => fwGo('pano', 'asset');
$('fwDialIn').onclick = () => fwGo('dial', 'asset');
$('fwPanoFile').onclick = () => fwGo('pano', 'file');
$('fwDialFile').onclick = () => fwGo('dial', 'file');
$('fwSend').onclick = () => { if (!st.auth) toast('먼저 다이얼에 연결하세요'); else send('panoupd'); };
window.goBack = () => { if (Motors.back()) return true; if (!$('ask').classList.contains('hide')) { $('ask').classList.add('hide'); return true; } if (!$('sheet').classList.contains('hide')) { $('sheet').classList.add('hide'); return true; } return false; };

try { const fi = JSON.parse(Link.fwInfo()); $('fwPanoIn').classList.toggle('hide', !fi.pano); $('fwDialIn').classList.toggle('hide', !fi.dial); $('inPano').textContent = fi.pano ? 'v' + fi.pano : ''; $('inDial').textContent = fi.dial ? 'v' + fi.dial : ''; } catch (e) {}
render(); renderLog(); renderData(); renderVer();
st.devId = store.get('lastDev', '');
if (SIM) log('시뮬레이터 모드');

// ------------------------------------------------------------ 그래프
const LIVE_MS = 30 * 60 * 1000, RUN_MAX = 1500;
let live = [];
let run = { step: 2, pts: [] };                            // 길들이기 전체 기록: [누적 운전 초, 파노, 전류, 전압]. 길어지면 두 점씩 합쳐 간격을 늘린다
let bucket = null, range = store.get('range', 'all'), saveT = 0;
const load = (k, d) => { try { return JSON.parse(store.get(k, '')) || d; } catch (e) { return d; } };
if (!SIM) {
  const r = load('run', null); if (r && Array.isArray(r.pts) && r.step > 0) run = r;
  live = load('live', []).filter(p => Date.now() - p.t < LIVE_MS && p.t <= Date.now());
}
let liveT = 0, graphT = 0;
const nowT = () => SIM ? window.parent.DialSim.sim.now : Date.now();   // 시뮬레이터는 배속 시간
const graphOn = () => $('tab-graph').classList.contains('on') && !document.hidden;
function saveRun(force) {
  if (SIM || (!force && Date.now() - saveT < 10000)) return;
  saveT = Date.now();
  store.set('run', JSON.stringify(run)); store.set('live', JSON.stringify(live));
}
const avg = v => { const x = v.filter(n => n !== null); return x.length ? +(x.reduce((a, b) => a + b, 0) / x.length).toFixed(3) : null; };
function addRun(s) {
  if (s.at === undefined) return;
  const P = run.pts, last = P.length ? P[P.length - 1][0] : -1;
  if (s.at < last) {
    if (s.at < last - 60 || s.at < 3) run = { step: 2, pts: [] };        // 누적이 0부터 = 새 모터
    else while (P.length && P[P.length - 1][0] > s.at) P.pop();          // 다이얼이 다시 켜져 저장된 시간(최대 30초 전)으로 돌아감
    bucket = null;
  }
  if (s.ph !== 1 || !(s.v > 0)) return;
  if (!bucket) bucket = { x: s.at, p: [], a: [], v: [] };
  bucket.p.push(s.eq || null); bucket.a.push(s.a); bucket.v.push(s.v);
  if (s.at - bucket.x < run.step) return;
  const pts = run.pts;
  pts.push([s.at, avg(bucket.p), avg(bucket.a), avg(bucket.v)]);
  bucket = null;
  if (pts.length > RUN_MAX) {
    const m = [];
    for (let i = 0; i + 1 < pts.length; i += 2) m.push([pts[i + 1][0], ...[1, 2, 3].map(k => avg([pts[i][k], pts[i + 1][k]]))]);
    if (pts.length % 2) m.push(pts[pts.length - 1]);
    run = { step: run.step * 2, pts: m };
  }
}
function addLive(s) {
  addRun(s);
  const now = nowT();
  if (now - liveT >= 2000 || now < liveT) {                // 2초마다 한 점
    liveT = now;
    const l = live[live.length - 1];
    if (l && now - l.t > 10000) live.push({ t: l.t + 1, p: null, a: null, v: null });   // 연결이 끊겼던 동안은 선을 잇지 않는다
    live.push({ t: now, p: s.eq || null, a: s.v > 0 ? s.a : null, v: s.v > 0 ? s.v : null });
    while (live.length && now - live[0].t > LIVE_MS) live.shift();
    saveRun(false);
  }
  renderNow();
  if (graphOn() && Date.now() - graphT > 1900) { graphT = Date.now(); renderGraphs(); }
}
function renderNow() {                                     // 그래프 위의 현재 상황 한 줄
  const s = st.stat, on = s && st.auth, act = on && s.ph >= 1 && s.ph <= 4;
  $('gState').textContent = !on ? (st.conn ? '다이얼에 연결하는 중' : '연결 안 됨') : act ? `STEP ${s.ro} · ${s.ph === 1 ? `패턴 ${s.st} ${s.dir ? '역회전' : '정회전'}` : PH[s.ph]} · ${fmtTime(s.lt)} 남음` : PH[s.ph];
  $('gRec').textContent = act ? '● 기록 중' : '';
  $('gAcc').textContent = on && s.at !== undefined ? `누적 운전 ${hm(s.at)} · 길들인 양 ${Math.round(s.acc)} V·s` : '';
}
// 선 그래프: pts = [{x, y}] (y null = 끊김)
function chart(id, pts, o) {
  const svg = $(id), W = 320, H = 110, L = 38, Rr = 8, T = 10, B = 20;
  const ys = pts.filter(p => p.y !== null && p.y !== undefined).map(p => p.y);
  if (!ys.length) { svg.innerHTML = `<text x="160" y="58" text-anchor="middle" fill="#9aa5ab" font-size="12">${o.empty || '아직 자료 없음'}</text>`; return null; }
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = Math.max((hi - lo) * 0.15, o.minSpan / 2 || 0.001); lo -= pad; hi += pad;
  const x0 = o.x0 !== undefined ? o.x0 : pts[0].x, x1 = o.x1 !== undefined ? o.x1 : pts[pts.length - 1].x;
  const X = x => L + (x1 === x0 ? (W - L - Rr) / 2 : (x - x0) / (x1 - x0) * (W - L - Rr)), Y = y => T + (1 - (y - lo) / (hi - lo)) * (H - T - B);
  let h = '';
  for (let k = 0; k <= 2; k++) {
    const v = lo + (hi - lo) * k / 2, y = Y(v);
    h += `<line x1="${L}" x2="${W - Rr}" y1="${y}" y2="${y}" stroke="#eef1f2"/><text x="${L - 4}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6b767c">${v.toFixed(o.dec)}</text>`;
  }
  if (o.target) { const y = Y(o.target); if (y > T && y < H - B) h += `<line x1="${L}" x2="${W - Rr}" y1="${y}" y2="${y}" stroke="#1f8a4c" stroke-dasharray="4 3"/>`; }
  let path = '', pen = false;
  pts.forEach(p => { if (p.y === null || p.y === undefined) { pen = false; return; } path += (pen ? 'L' : 'M') + X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1); pen = true; });
  h += `<path d="${path}" fill="none" stroke="${o.color}" stroke-width="2" stroke-linejoin="round"/>`;
  if (o.dots) pts.forEach(p => { if (p.y !== null && p.y !== undefined) h += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="3.2" fill="${o.color}"/>`; });
  const last = [...pts].reverse().find(p => p.y !== null && p.y !== undefined);
  h += `<circle cx="${X(last.x)}" cy="${Y(last.y)}" r="4.5" fill="${o.color}" stroke="#fff" stroke-width="2"/>`;
  h += `<text x="${L}" y="${H - 5}" font-size="10" fill="#6b767c">${o.xl0}</text><text x="${W - Rr}" y="${H - 5}" text-anchor="end" font-size="10" fill="#6b767c">${o.xl1}</text>`;
  svg.innerHTML = h;
  return last.y;
}
function trendTxt(vals, dec, unit) {                      // 지금 값 + 처음 대비 변화
  const v = vals.filter(x => x !== null && x !== undefined);
  if (!v.length) return '';
  const d = v[v.length - 1] - v[0];
  return `${v[v.length - 1].toFixed(dec)}${unit}` + (v.length > 1 ? ` (${d >= 0 ? '+' : ''}${d.toFixed(dec)})` : '');
}
function renderGraphs() {
  const now = nowT(), all = range === 'all', R = run.pts, n0 = R.length;
  const D = all ? R.map(p => ({ x: p[0], p: p[1], a: p[2], v: p[3] })) : live.map(p => ({ x: p.t, p: p.p, a: p.a, v: p.v }));
  const xo = all ? { xl0: n0 ? '운전 ' + hm(R[0][0]) : '', xl1: n0 ? hm(R[n0 - 1][0]) : '', empty: '길들이기를 시작하면 표시됩니다' } : { x0: now - LIVE_MS, x1: now, xl0: '30분 전', xl1: '지금', empty: '모터가 돌면 표시됩니다' };
  document.querySelectorAll('#gRange button').forEach(b => b.classList.toggle('on', b.dataset.r === range));
  const col = k => D.map(p => ({ x: p.x, y: p[k] }));
  chart('gPano', col('p'), Object.assign({ color: '#b81d2f', dec: 0, minSpan: 10, target: st.cfg.target }, xo));
  chart('gAmp', col('a'), Object.assign({ color: '#e07b00', dec: 2, minSpan: 0.1 }, xo));
  chart('gVolt', col('v'), Object.assign({ color: '#2f6fd0', dec: 1, minSpan: 0.5 }, xo));
  $('gNowPano').textContent = trendTxt(D.map(p => p.p), 0, '');
  $('gNowA').textContent = trendTxt(D.map(p => p.a), 2, ' A');
  $('gNowV').textContent = trendTxt(D.map(p => p.v), 2, ' V');
  const H = Motors.history(), n = H.length, ro = { xl0: n ? '1번째' : '', xl1: n > 1 ? n + '번째' : '', dots: true, empty: '이 모터의 체크가 끝나면 표시됩니다' };
  $('gHist').textContent = Motors.current() ? `체크별 변화 · ${Motors.current().nm} (${n}번)` : '체크별 변화';
  const rp = k => H.map((r, i) => ({ x: i, y: r[k] })), tr = (k, dec, u) => trendTxt(H.map(r => r[k]), dec, u);
  chart('gRPano', rp('p'), Object.assign({ color: '#b81d2f', dec: 0, minSpan: 10, target: st.cfg.target }, ro));
  chart('gRLoss', rp('loss'), Object.assign({ color: '#7b3fb0', dec: 3, minSpan: 0.02 }, ro));
  chart('gRAmp', rp('a'), Object.assign({ color: '#e07b00', dec: 2, minSpan: 0.05 }, ro));
  chart('gRRes', rp('r'), Object.assign({ color: '#2f6fd0', dec: 3, minSpan: 0.02 }, ro));
  chart('gRKt', rp('kt'), Object.assign({ color: '#1f8a4c', dec: 3, minSpan: 0.02 }, ro));
  $('gRP').textContent = tr('p', 0, ''); $('gRL').textContent = tr('loss', 3, ''); $('gRA').textContent = tr('a', 2, ' A');
  $('gRR').textContent = tr('r', 2, ' Ω'); $('gRK').textContent = tr('kt', 3, '');
}
$('gClear').onclick = () => { if (confirm('운전 기록 그래프를 지울까요? (모터별 체크 기록은 남습니다)')) { live = []; run = { step: 2, pts: [] }; bucket = null; saveRun(true); renderGraphs(); } };
$('gRange').onclick = e => { const b = e.target.closest('button'); if (b) { range = b.dataset.r; store.set('range', range); renderGraphs(); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) saveRun(true); else if (graphOn()) renderGraphs(); });
renderNow();
