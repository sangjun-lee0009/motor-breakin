// 웹 전용 방문자 수 집계 (GoatCounter). SITE 가 비어 있으면 아무것도 보내지 않는다. 보내는 것: 어느 화면인지, 화면 크기. 모터 기록·기기 번호는 보내지 않는다
'use strict';
(() => {
  const SITE = '';                                         // https://<SITE>.goatcounter.com
  if (!SITE) return;
  const h = location.hash;                                 // 주소 끝 #skip = 이 브라우저는 세지 않음, #count = 다시 셈
  if (h === '#skip') localStorage.setItem('noVisit', '1');
  if (h === '#count') localStorage.removeItem('noVisit');
  const skip = localStorage.getItem('noVisit') === '1';
  const d = document.createElement('div');
  d.id = 'visitNote'; d.className = 'dim'; d.style.cssText = 'text-align:center;padding:10px 0;font-size:12px';
  d.textContent = skip ? '이 브라우저의 방문은 집계하지 않습니다.' : '이 웹은 방문자 수를 집계합니다 (GoatCounter). 모터 기록은 보내지 않습니다.';
  document.getElementById('tab-run').append(d);
  if (skip || navigator.webdriver || /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname)) return;
  const q = new URLSearchParams({ p: DEMO ? '/demo' : '/real', t: DEMO ? '가상 체험' : '실제 연결 화면', s: [screen.width, screen.height, devicePixelRatio || 1].join(','), rnd: Math.random().toString(36).slice(2) });
  new Image().src = `https://${SITE}.goatcounter.com/count?${q}`;
})();
