// DriveLog Lens - 분석 로직 (UI와 분리된 순수 함수)
// 브라우저와 Node 양쪽에서 동작하도록 외부 의존성 없이 작성한다.

export const DEFAULT_TIMEOUT_FACTOR = 3;

export const LEVELS = ['NORMAL', 'CAUTION', 'WARNING'];
export const LEVEL_LABELS = { NORMAL: '정상', CAUTION: '주의', WARNING: '경고' };

const LEVEL_ALIASES = {
  normal: 'NORMAL', '0': 'NORMAL', '정상': 'NORMAL',
  caution: 'CAUTION', '1': 'CAUTION', '주의': 'CAUTION',
  warning: 'WARNING', '2': 'WARNING', '경고': 'WARNING',
};

const CAN_REQUIRED = ['timestamp_ms', 'can_id', 'dlc', 'data_hex'];
const EVENT_REQUIRED = ['timestamp_ms', 'level'];

// ---------- CSV 공통 ----------

export function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else { quoted = false; }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function parseTable(text) {
  const lines = String(text ?? '').replace(/^﻿/, '').split(/\r?\n/);
  let i = 0;
  while (i < lines.length && isSkippable(lines[i])) i++;
  if (i >= lines.length) return { header: null, headerLine: 0, rows: [] };
  const header = splitCsvLine(lines[i]).map((h) => h.toLowerCase());
  const rows = [];
  for (let j = i + 1; j < lines.length; j++) {
    if (isSkippable(lines[j])) continue;
    rows.push({ line: j + 1, cells: splitCsvLine(lines[j]) });
  }
  return { header, headerLine: i + 1, rows };
}

function isSkippable(line) {
  const t = line.trim();
  return t === '' || t.startsWith('#');
}

export function detectLogType(text) {
  const { header } = parseTable(text);
  if (!header) return null;
  if (header.includes('can_id')) return 'can';
  if (header.includes('level')) return 'event';
  return null;
}

// ---------- 숫자 유틸 ----------

export function median(values) {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function mean(values) {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values, avg) {
  return Math.sqrt(values.reduce((a, v) => a + (v - avg) ** 2, 0) / values.length);
}

export function formatId(id) {
  return '0x' + id.toString(16).toUpperCase().padStart(3, '0');
}

export function round(v, digits = 2) {
  if (!Number.isFinite(v)) return v;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

// ---------- CAN 로그 ----------

/**
 * CAN 로그 CSV를 파싱한다.
 * 형식: timestamp_ms,can_id,dlc,data_hex (헤더 필수, 열 순서 무관)
 * 잘못된 행은 건너뛰고 errors에 줄 번호와 이유를 남긴다.
 */
export function parseCanLog(text) {
  const { header, headerLine, rows } = parseTable(text);
  const errors = [];
  const warnings = [];
  const frames = [];
  if (!header) {
    errors.push({ line: 0, message: '빈 파일입니다.' });
    return { frames, errors, warnings, outOfOrder: 0 };
  }
  const missing = CAN_REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) {
    errors.push({ line: headerLine, message: `필수 열이 없습니다: ${missing.join(', ')}` });
    return { frames, errors, warnings, outOfOrder: 0 };
  }
  const col = Object.fromEntries(CAN_REQUIRED.map((c) => [c, header.indexOf(c)]));

  let outOfOrder = 0;
  let prevT = -Infinity;
  for (const { line, cells } of rows) {
    const rawT = cells[col.timestamp_ms] ?? '';
    const rawId = cells[col.can_id] ?? '';
    const rawDlc = cells[col.dlc] ?? '';
    const rawData = cells[col.data_hex] ?? '';

    const t = rawT === '' ? NaN : Number(rawT);
    if (!Number.isFinite(t) || t < 0) {
      errors.push({ line, message: `timestamp_ms 값이 올바르지 않습니다: "${rawT}"` });
      continue;
    }
    const idText = rawId.replace(/^0x/i, '');
    if (!/^[0-9a-f]+$/i.test(idText)) {
      errors.push({ line, message: `can_id 값이 16진수가 아닙니다: "${rawId}"` });
      continue;
    }
    const id = parseInt(idText, 16);
    if (id > 0x1fffffff) {
      errors.push({ line, message: `can_id 범위를 벗어났습니다: "${rawId}"` });
      continue;
    }
    const dlc = rawDlc === '' ? NaN : Number(rawDlc);
    if (!Number.isInteger(dlc) || dlc < 0 || dlc > 8) {
      errors.push({ line, message: `dlc는 0~8 정수여야 합니다: "${rawDlc}"` });
      continue;
    }
    const data = rawData.replace(/\s+/g, '');
    if (!/^[0-9a-f]*$/i.test(data) || data.length % 2 !== 0) {
      errors.push({ line, message: `data_hex 값이 올바른 16진수 바이트가 아닙니다: "${rawData}"` });
      continue;
    }
    if (data.length / 2 !== dlc) {
      warnings.push({ line, message: `dlc(${dlc})와 데이터 길이(${data.length / 2}바이트)가 다릅니다.` });
    }
    if (t < prevT) outOfOrder++;
    prevT = Math.max(prevT, t);
    frames.push({ line, t, id, dlc, data: data.toUpperCase() });
  }
  if (outOfOrder) {
    warnings.push({ line: 0, message: `시간 순서가 뒤바뀐 행이 ${outOfOrder}개 있어 시간순으로 정렬해 분석했습니다.` });
  }
  frames.sort((a, b) => a.t - b.t || a.line - b.line);
  return { frames, errors, warnings, outOfOrder };
}

/**
 * 메시지 ID별 수신 주기를 분석한다.
 * - 기대 주기(expected): 사용자가 지정하지 않으면 수신 간격의 중앙값
 * - 지터(jitter): 수신 간격의 표준편차
 * - 최대 편차(maxDeviation): |간격 - 기대 주기|의 최댓값
 * - 타임아웃: 간격 > 기대 주기 × timeoutFactor
 */
export function analyzeCan(frames, options = {}) {
  const timeoutFactor = options.timeoutFactor ?? DEFAULT_TIMEOUT_FACTOR;
  const expectedPeriods = options.expectedPeriods ?? {};
  const groups = new Map();
  for (const f of frames) {
    if (!groups.has(f.id)) groups.set(f.id, []);
    groups.get(f.id).push(f.t);
  }
  const ids = [...groups.keys()].sort((a, b) => a - b);
  const perId = {};
  const timeouts = [];
  for (const id of ids) {
    const times = groups.get(id);
    const intervals = [];
    for (let i = 1; i < times.length; i++) {
      intervals.push({ t: times[i], value: times[i] - times[i - 1] });
    }
    const values = intervals.map((x) => x.value);
    const base = { id, count: times.length, first: times[0], last: times[times.length - 1], intervals };
    if (!values.length) {
      perId[id] = { ...base, expected: NaN, medianInterval: NaN, mean: NaN, min: NaN, max: NaN, jitter: NaN, maxDeviation: NaN, duplicates: 0, timeoutCount: 0, expectedSource: 'none' };
      continue;
    }
    const med = median(values);
    const userExpected = Number(expectedPeriods[id]);
    const hasUser = Number.isFinite(userExpected) && userExpected > 0;
    const expected = hasUser ? userExpected : med;
    const avg = mean(values);
    const threshold = expected * timeoutFactor;
    let timeoutCount = 0;
    for (let i = 0; i < intervals.length; i++) {
      if (intervals[i].value > threshold) {
        timeoutCount++;
        timeouts.push({ id, from: times[i], to: times[i + 1], gap: intervals[i].value, threshold });
      }
    }
    perId[id] = {
      ...base,
      expected,
      expectedSource: hasUser ? 'user' : 'median',
      medianInterval: med,
      mean: avg,
      min: Math.min(...values),
      max: Math.max(...values),
      jitter: stdDev(values, avg),
      maxDeviation: Math.max(...values.map((v) => Math.abs(v - expected))),
      duplicates: values.filter((v) => v === 0).length,
      timeoutCount,
      threshold,
    };
  }
  timeouts.sort((a, b) => a.from - b.from);
  const start = frames.length ? frames[0].t : NaN;
  const end = frames.length ? frames[frames.length - 1].t : NaN;
  return { ids, perId, timeouts, timeoutFactor, frameCount: frames.length, start, end };
}

// ---------- 경고 이벤트 로그 ----------

/**
 * 경고 이벤트 CSV를 파싱한다.
 * 형식: timestamp_ms,level[,source]
 * level: NORMAL/CAUTION/WARNING, 0/1/2, 정상/주의/경고
 */
export function parseEventLog(text) {
  const { header, headerLine, rows } = parseTable(text);
  const errors = [];
  const warnings = [];
  const events = [];
  if (!header) {
    errors.push({ line: 0, message: '빈 파일입니다.' });
    return { events, errors, warnings };
  }
  const missing = EVENT_REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) {
    errors.push({ line: headerLine, message: `필수 열이 없습니다: ${missing.join(', ')}` });
    return { events, errors, warnings };
  }
  const iT = header.indexOf('timestamp_ms');
  const iL = header.indexOf('level');
  const iS = header.indexOf('source');
  let outOfOrder = 0;
  let prevT = -Infinity;
  for (const { line, cells } of rows) {
    const rawT = cells[iT] ?? '';
    const t = rawT === '' ? NaN : Number(rawT);
    if (!Number.isFinite(t) || t < 0) {
      errors.push({ line, message: `timestamp_ms 값이 올바르지 않습니다: "${rawT}"` });
      continue;
    }
    const rawL = (cells[iL] ?? '').trim();
    const level = LEVEL_ALIASES[rawL.toLowerCase()];
    if (!level) {
      errors.push({ line, message: `level 값을 알 수 없습니다: "${rawL}"` });
      continue;
    }
    if (t < prevT) outOfOrder++;
    prevT = Math.max(prevT, t);
    events.push({ line, t, level, source: iS >= 0 ? (cells[iS] ?? '') : '' });
  }
  if (outOfOrder) {
    warnings.push({ line: 0, message: `시간 순서가 뒤바뀐 행이 ${outOfOrder}개 있어 시간순으로 정렬해 분석했습니다.` });
  }
  events.sort((a, b) => a.t - b.t || a.line - b.line);
  return { events, errors, warnings };
}

/**
 * 이벤트를 구간(segment)으로 바꾼다. 각 이벤트는 다음 이벤트 전까지 유지된다고 본다.
 * endTime을 주면 마지막 구간을 그 시각까지 늘린다(예: CAN 로그 끝 시각).
 */
export function analyzeEvents(events, endTime) {
  const totals = { NORMAL: 0, CAUTION: 0, WARNING: 0 };
  const entries = { NORMAL: 0, CAUTION: 0, WARNING: 0 };
  const segments = [];
  if (!events.length) return { segments, totals, entries, firstWarning: null, start: NaN, end: NaN };
  const lastT = events[events.length - 1].t;
  const end = Number.isFinite(endTime) && endTime > lastT ? endTime : lastT;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const to = i + 1 < events.length ? events[i + 1].t : end;
    const prev = segments[segments.length - 1];
    if (prev && prev.level === e.level) {
      prev.to = to;
    } else {
      segments.push({ level: e.level, from: e.t, to, source: e.source });
      entries[e.level]++;
    }
  }
  for (const s of segments) totals[s.level] += s.to - s.from;
  const fw = segments.find((s) => s.level === 'WARNING');
  return { segments, totals, entries, firstWarning: fw ? fw.from : null, start: events[0].t, end };
}

// ---------- 리포트 ----------

const ms = (v) => (Number.isFinite(v) ? `${round(v, 2)} ms` : '-');
const sec = (v) => (Number.isFinite(v) ? `${round(v / 1000, 3)} s` : '-');

export function buildReport({ can, canParse, canName, ev, evParse, evName, generatedAt }) {
  const L = [];
  L.push('# DriveLog Lens 분석 리포트');
  L.push('');
  L.push(`- 생성 시각: ${generatedAt ?? new Date().toISOString()}`);
  L.push(`- CAN 로그: ${canName || '없음'}`);
  L.push(`- 경고 이벤트 로그: ${evName || '없음'}`);
  L.push('- 데이터 출처: 사용자가 업로드한 파일 (샘플 파일은 합성 데이터)');
  L.push('');

  if (can && can.frameCount) {
    L.push('## 1. CAN 메시지 주기 분석');
    L.push('');
    L.push(`- 프레임 수: ${can.frameCount}, 메시지 ID 수: ${can.ids.length}, 기록 구간: ${sec(can.start)} ~ ${sec(can.end)}`);
    L.push(`- 타임아웃 기준: 수신 간격 > 기대 주기 × ${can.timeoutFactor}`);
    L.push('');
    L.push('| ID | 프레임 | 기대 주기 | 평균 | 최소 | 최대 | 지터(표준편차) | 최대 편차 | 타임아웃 |');
    L.push('|---|---|---|---|---|---|---|---|---|');
    for (const id of can.ids) {
      const s = can.perId[id];
      const src = s.expectedSource === 'user' ? ' (지정)' : s.expectedSource === 'median' ? ' (중앙값)' : '';
      L.push(`| ${formatId(id)} | ${s.count} | ${ms(s.expected)}${src} | ${ms(s.mean)} | ${ms(s.min)} | ${ms(s.max)} | ${ms(s.jitter)} | ${ms(s.maxDeviation)} | ${s.timeoutCount} |`);
    }
    L.push('');
    L.push('### 타임아웃 구간');
    L.push('');
    if (can.timeouts.length) {
      L.push('| ID | 시작 | 끝 | 간격 | 기준 |');
      L.push('|---|---|---|---|---|');
      for (const x of can.timeouts) {
        L.push(`| ${formatId(x.id)} | ${sec(x.from)} | ${sec(x.to)} | ${ms(x.gap)} | ${ms(x.threshold)} |`);
      }
    } else {
      L.push('타임아웃 없음');
    }
    L.push('');
  }

  if (ev && ev.segments.length) {
    L.push('## 2. 경고 이벤트 타임라인');
    L.push('');
    const span = ev.end - ev.start;
    L.push('| 단계 | 진입 횟수 | 누적 시간 | 비율 |');
    L.push('|---|---|---|---|');
    for (const lv of LEVELS) {
      const ratio = span > 0 ? `${round((ev.totals[lv] / span) * 100, 1)}%` : '-';
      L.push(`| ${LEVEL_LABELS[lv]} | ${ev.entries[lv]} | ${sec(ev.totals[lv])} | ${ratio} |`);
    }
    L.push('');
    L.push(`- 첫 경고 시각: ${ev.firstWarning === null ? '없음' : sec(ev.firstWarning)}`);
    L.push('');
  }

  const issues = [
    ...(canParse ? canParse.errors.map((e) => `CAN ${e.line}행: ${e.message}`) : []),
    ...(canParse ? canParse.warnings.map((e) => `CAN ${e.line ? e.line + '행: ' : ''}${e.message}`) : []),
    ...(evParse ? evParse.errors.map((e) => `이벤트 ${e.line}행: ${e.message}`) : []),
    ...(evParse ? evParse.warnings.map((e) => `이벤트 ${e.line ? e.line + '행: ' : ''}${e.message}`) : []),
  ];
  L.push('## 3. 데이터 품질');
  L.push('');
  if (issues.length) {
    const shown = issues.slice(0, 50);
    for (const s of shown) L.push(`- ${s}`);
    if (issues.length > shown.length) L.push(`- 외 ${issues.length - shown.length}건`);
  } else {
    L.push('- 파싱 오류·경고 없음');
  }
  L.push('');
  return L.join('\n');
}
