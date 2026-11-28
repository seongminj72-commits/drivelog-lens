// DriveLog Lens - 화면 상태 관리와 렌더링
import {
  detectLogType, parseCanLog, analyzeCan, parseEventLog, analyzeEvents,
  buildReport, formatId, round, LEVELS, LEVEL_LABELS, DEFAULT_TIMEOUT_FACTOR,
} from './analyzer.js';
import { intervalChart, timelineChart } from './charts.js';

const state = {
  can: null,      // { name, parse }
  event: null,    // { name, parse }
  timeoutFactor: DEFAULT_TIMEOUT_FACTOR,
  expected: {},   // id -> ms (사용자 지정)
  selectedId: null,
};

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtMs = (v) => (Number.isFinite(v) ? round(v, 2).toLocaleString('ko-KR') : '-');
const fmtS = (v) => (Number.isFinite(v) ? `${round(v / 1000, 3)} s` : '-');

// ---------- 분석 (상태에서 파생) ----------

function computed() {
  const can = state.can && state.can.parse.frames.length
    ? analyzeCan(state.can.parse.frames, { timeoutFactor: state.timeoutFactor, expectedPeriods: state.expected })
    : null;
  const ev = state.event && state.event.parse.events.length
    ? analyzeEvents(state.event.parse.events, can ? can.end : undefined)
    : null;
  return { can, ev };
}

// ---------- 파일 불러오기 ----------

function loadText(name, text) {
  const type = detectLogType(text);
  if (type === 'can') {
    state.can = { name, parse: parseCanLog(text) };
    state.expected = {};
    state.selectedId = null;
  } else if (type === 'event') {
    state.event = { name, parse: parseEventLog(text) };
  } else {
    toast(`${name}: 헤더에서 can_id 또는 level 열을 찾지 못했습니다.`);
    return false;
  }
  return true;
}

async function handleFiles(fileList) {
  let ok = 0;
  for (const file of fileList) {
    const text = await file.text();
    if (loadText(file.name, text)) ok++;
  }
  if (ok) toast(`${ok}개 파일을 불러왔습니다.`);
  render();
}

async function loadSamples() {
  try {
    const [a, b] = await Promise.all([
      fetch('samples/sample_can_log.csv').then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }),
      fetch('samples/sample_dms_events.csv').then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }),
    ]);
    loadText('sample_can_log.csv (합성)', a);
    loadText('sample_dms_events.csv (합성)', b);
    toast('합성 샘플 데이터를 불러왔습니다.');
    location.hash = '#period';
    render();
  } catch (e) {
    toast('샘플을 불러오지 못했습니다. 로컬에서는 웹 서버로 실행하세요 (README 참고).');
  }
}

// ---------- 렌더링 ----------

function render() {
  const route = (location.hash || '#home').slice(1);
  const valid = ['home', 'upload', 'period', 'timeline', 'report'];
  const current = valid.includes(route) ? route : 'home';
  for (const v of valid) $(`#view-${v}`).hidden = v !== current;
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.route === current));

  const c = computed();
  renderUpload();
  renderPeriod(c);
  renderTimeline(c);
  renderReport(c);
}

function statusCard(title, item, summary) {
  if (!item) return `<div class="status-title"><h3>${title}</h3><span class="badge">없음</span></div><p class="muted small">아직 불러온 파일이 없습니다.</p>`;
  const { errors, warnings } = item.parse;
  const badge = errors.length ? '<span class="badge err">오류 있음</span>' : warnings.length ? '<span class="badge warn">경고 있음</span>' : '<span class="badge ok">정상</span>';
  const issues = [
    ...errors.map((e) => `<li class="err">${e.line ? `${e.line}행: ` : ''}${esc(e.message)}</li>`),
    ...warnings.map((e) => `<li class="warn">${e.line ? `${e.line}행: ` : ''}${esc(e.message)}</li>`),
  ];
  return `<div class="status-title"><h3>${title}</h3>${badge}</div>
    <p class="mono small">${esc(item.name)}</p>
    <p>${summary}</p>
    ${issues.length ? `<ul class="issues">${issues.slice(0, 30).join('')}${issues.length > 30 ? `<li>외 ${issues.length - 30}건</li>` : ''}</ul>` : ''}`;
}

function renderUpload() {
  $('#can-status').innerHTML = statusCard('CAN 로그', state.can,
    state.can ? `프레임 ${state.can.parse.frames.length.toLocaleString('ko-KR')}개 읽음 · 건너뛴 행 ${state.can.parse.errors.length}개` : '');
  $('#event-status').innerHTML = statusCard('경고 이벤트 로그', state.event,
    state.event ? `이벤트 ${state.event.parse.events.length}개 읽음 · 건너뛴 행 ${state.event.parse.errors.length}개` : '');
}

function stat(label, value, alert = false) {
  return `<div class="stat${alert ? ' alert' : ''}"><div class="label">${label}</div><div class="value">${value}</div></div>`;
}

function renderPeriod({ can }) {
  $('#period-empty').hidden = !!can;
  $('#period-content').hidden = !can;
  $('#timeout-factor').value = state.timeoutFactor;
  if (!can) return;

  $('#can-stats').innerHTML =
    stat('프레임 수', can.frameCount.toLocaleString('ko-KR')) +
    stat('메시지 ID', can.ids.length) +
    stat('기록 구간', fmtS(can.end - can.start)) +
    stat('타임아웃', `${can.timeouts.length}건`, can.timeouts.length > 0);

  const head = '<thead><tr><th>ID</th><th>프레임</th><th>기대 주기 (ms)</th><th>평균</th><th>최소</th><th>최대</th><th>지터(표준편차)</th><th>최대 편차</th><th>타임아웃</th></tr></thead>';
  const rows = can.ids.map((id) => {
    const s = can.perId[id];
    const userVal = state.expected[id] ?? '';
    return `<tr class="${s.timeoutCount ? 'has-timeout' : ''}">
      <td class="mono">${formatId(id)}</td>
      <td>${s.count.toLocaleString('ko-KR')}</td>
      <td><input type="number" min="0.1" step="0.1" data-expected="${id}" value="${userVal}" placeholder="${fmtMs(s.medianInterval)}" aria-label="${formatId(id)} 기대 주기" /></td>
      <td>${fmtMs(s.mean)}</td><td>${fmtMs(s.min)}</td><td>${fmtMs(s.max)}</td>
      <td>${fmtMs(s.jitter)}</td><td>${fmtMs(s.maxDeviation)}</td>
      <td class="${s.timeoutCount ? 'bad' : ''}">${s.timeoutCount}</td></tr>`;
  }).join('');
  $('#id-table').innerHTML = head + `<tbody>${rows}</tbody>`;

  if (state.selectedId === null || !can.perId[state.selectedId]) {
    state.selectedId = can.timeouts.length ? can.timeouts[0].id : can.ids[0];
  }
  $('#id-select').innerHTML = can.ids.map((id) =>
    `<option value="${id}" ${id === state.selectedId ? 'selected' : ''}>${formatId(id)}${can.perId[id].timeoutCount ? ' ⚠' : ''}</option>`).join('');
  const sel = can.perId[state.selectedId];
  $('#interval-chart').innerHTML = intervalChart(sel, can.timeouts.filter((t) => t.id === state.selectedId), can);

  $('#timeout-table').innerHTML = can.timeouts.length
    ? '<thead><tr><th>ID</th><th>시작</th><th>끝</th><th>간격 (ms)</th><th>기준 (ms)</th></tr></thead><tbody>' +
      can.timeouts.map((t) => `<tr><td class="mono">${formatId(t.id)}</td><td>${fmtS(t.from)}</td><td>${fmtS(t.to)}</td><td class="bad">${fmtMs(t.gap)}</td><td>${fmtMs(t.threshold)}</td></tr>`).join('') + '</tbody>'
    : '<tbody><tr><td class="muted">타임아웃 없음</td></tr></tbody>';
}

function renderTimeline({ can, ev }) {
  $('#timeline-empty').hidden = !!ev;
  $('#timeline-content').hidden = !ev;
  if (!ev) return;
  const span = ev.end - ev.start;
  const pct = (lv) => (span > 0 ? `${round((ev.totals[lv] / span) * 100, 1)}%` : '-');
  $('#event-stats').innerHTML =
    stat('첫 경고 시각', ev.firstWarning === null ? '없음' : fmtS(ev.firstWarning), ev.firstWarning !== null) +
    stat('경고 누적', `${fmtS(ev.totals.WARNING)} (${pct('WARNING')})`) +
    stat('주의 누적', `${fmtS(ev.totals.CAUTION)} (${pct('CAUTION')})`) +
    stat('경고 진입 횟수', `${ev.entries.WARNING}회`);

  const range = {
    start: can ? Math.min(can.start, ev.start) : ev.start,
    end: can ? Math.max(can.end, ev.end) : ev.end,
  };
  $('#timeline-chart').innerHTML = timelineChart(ev, can ? can.timeouts : [], range);
  $('#segment-table').innerHTML = '<thead><tr><th>단계</th><th>시작</th><th>끝</th><th>지속</th><th>원인(source)</th></tr></thead><tbody>' +
    ev.segments.map((s) => `<tr><td><span class="level-pill lv-${s.level}">${LEVEL_LABELS[s.level]}</span></td><td>${fmtS(s.from)}</td><td>${fmtS(s.to)}</td><td>${fmtS(s.to - s.from)}</td><td class="mono">${esc(s.source)}</td></tr>`).join('') +
    '</tbody>';
}

let lastReport = '';
function renderReport({ can, ev }) {
  if (!can && !ev) {
    lastReport = '';
    $('#report-text').textContent = '분석할 데이터가 없습니다. 업로드 화면에서 파일을 올리거나 샘플을 불러오세요.';
    return;
  }
  lastReport = buildReport({
    can, canParse: state.can?.parse, canName: state.can?.name,
    ev, evParse: state.event?.parse, evName: state.event?.name,
    generatedAt: new Date().toLocaleString('ko-KR'),
  });
  $('#report-text').textContent = lastReport;
}

// ---------- 이벤트 ----------

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

document.addEventListener('click', async (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  if (action === 'load-samples') loadSamples();
  if (action === 'clear') {
    state.can = null; state.event = null; state.expected = {}; state.selectedId = null;
    render();
    toast('불러온 데이터를 지웠습니다.');
  }
  if (action === 'copy-report' && lastReport) {
    try { await navigator.clipboard.writeText(lastReport); toast('리포트를 복사했습니다.'); } catch { toast('복사하지 못했습니다. 직접 선택해 복사하세요.'); }
  }
  if (action === 'download-report' && lastReport) {
    const blob = new Blob([lastReport], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `drivelog-report-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'file-input' && t.files.length) { handleFiles(t.files); t.value = ''; }
  if (t.id === 'id-select') { state.selectedId = Number(t.value); render(); }
  if (t.id === 'timeout-factor') {
    const v = Number(t.value);
    state.timeoutFactor = Number.isFinite(v) && v > 1 ? v : DEFAULT_TIMEOUT_FACTOR;
    render();
  }
  if (t.dataset.expected !== undefined) {
    const id = Number(t.dataset.expected);
    const v = Number(t.value);
    if (t.value === '' || !(v > 0)) delete state.expected[id]; else state.expected[id] = v;
    render();
  }
});

const dz = $('#dropzone');
['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
dz.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); });

window.addEventListener('hashchange', render);
render();

// 테스트·디버깅용
window.__drivelog = { state, loadText, render, LEVELS };
