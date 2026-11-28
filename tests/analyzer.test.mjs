// 실행: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  splitCsvLine, detectLogType, parseCanLog, analyzeCan,
  parseEventLog, analyzeEvents, buildReport, median, formatId,
} from '../src/analyzer.js';

const sample = (name) => readFileSync(new URL(`../samples/${name}`, import.meta.url), 'utf8');

test('CSV 줄 분리: 따옴표 안의 쉼표 유지', () => {
  assert.deepEqual(splitCsvLine('1,"a,b", c '), ['1', 'a,b', 'c']);
});

test('로그 종류 자동 판별', () => {
  assert.equal(detectLogType('timestamp_ms,can_id,dlc,data_hex\n'), 'can');
  assert.equal(detectLogType('# 주석\ntimestamp_ms,level\n0,NORMAL'), 'event');
  assert.equal(detectLogType('a,b\n1,2'), null);
  assert.equal(detectLogType(''), null);
});

test('중앙값', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
});

test('빈 파일과 필수 열 누락', () => {
  assert.equal(parseCanLog('').errors[0].message, '빈 파일입니다.');
  const r = parseCanLog('timestamp_ms,can_id\n0,0x100');
  assert.match(r.errors[0].message, /dlc, data_hex/);
  assert.equal(r.frames.length, 0);
});

test('잘못된 행은 건너뛰고 줄 번호를 남긴다', () => {
  const text = [
    'timestamp_ms,can_id,dlc,data_hex',
    '0,0x100,2,AA BB',
    'abc,0x100,2,AA BB',   // 3행: 시간 오류
    '10,0xZZ,2,AA BB',     // 4행: ID 오류
    '20,0x100,9,AA',       // 5행: DLC 오류
    '30,0x100,2,AAB',      // 6행: hex 홀수 길이
    '40,0x100,2,AA',       // 7행: DLC 불일치 → 경고만
  ].join('\n');
  const r = parseCanLog(text);
  assert.deepEqual(r.errors.map((e) => e.line), [3, 4, 5, 6]);
  assert.equal(r.frames.length, 2);
  assert.equal(r.warnings[0].line, 7);
});

test('시간 역순 행은 정렬하고 경고한다', () => {
  const r = parseCanLog('timestamp_ms,can_id,dlc,data_hex\n20,100,0,\n10,100,0,\n30,100,0,');
  assert.equal(r.outOfOrder, 1);
  assert.deepEqual(r.frames.map((f) => f.t), [10, 20, 30]);
  assert.match(r.warnings.at(-1).message, /정렬/);
});

test('열 순서가 달라도 파싱한다', () => {
  const r = parseCanLog('can_id,data_hex,timestamp_ms,dlc\n0x1A0,0102,5,2');
  assert.equal(r.frames[0].id, 0x1a0);
  assert.equal(r.frames[0].t, 5);
  assert.equal(formatId(0x1a0), '0x1A0');
});

test('주기·지터·타임아웃 계산', () => {
  // 10ms 주기, 마지막에 50ms 끊김
  const times = [0, 10, 20, 30, 40, 90];
  const frames = times.map((t, i) => ({ line: i + 2, t, id: 0x100, dlc: 0, data: '' }));
  const a = analyzeCan(frames, { timeoutFactor: 3 });
  const s = a.perId[0x100];
  assert.equal(s.expected, 10);
  assert.equal(s.expectedSource, 'median');
  assert.equal(s.min, 10);
  assert.equal(s.max, 50);
  assert.equal(s.mean, 18);
  assert.equal(Math.round(s.jitter * 1000) / 1000, 16);
  assert.equal(s.maxDeviation, 40);
  assert.equal(s.timeoutCount, 1);
  assert.deepEqual(a.timeouts[0], { id: 0x100, from: 40, to: 90, gap: 50, threshold: 30 });
});

test('사용자가 지정한 기대 주기를 우선한다', () => {
  const frames = [0, 10, 20].map((t) => ({ t, id: 1 }));
  const s = analyzeCan(frames, { expectedPeriods: { 1: 3 }, timeoutFactor: 3 }).perId[1];
  assert.equal(s.expected, 3);
  assert.equal(s.expectedSource, 'user');
  assert.equal(s.timeoutCount, 2);
});

test('프레임이 1개뿐인 ID와 중복 timestamp', () => {
  const frames = [{ t: 0, id: 1 }, { t: 0, id: 2 }, { t: 0, id: 2 }, { t: 10, id: 2 }];
  const a = analyzeCan(frames);
  assert.ok(Number.isNaN(a.perId[1].expected));
  assert.equal(a.perId[2].duplicates, 1);
});

test('이벤트 레벨 별칭과 구간 계산', () => {
  const p = parseEventLog('timestamp_ms,level,source\n0,정상,a\n100,1,b\n150,caution,c\n200,WARNING,d\n300,xx,e');
  assert.equal(p.errors.length, 1);
  assert.equal(p.errors[0].line, 6);
  const ev = analyzeEvents(p.events, 400);
  assert.deepEqual(ev.segments.map((s) => [s.level, s.from, s.to]), [
    ['NORMAL', 0, 100], ['CAUTION', 100, 200], ['WARNING', 200, 400],
  ]);
  assert.equal(ev.totals.WARNING, 200);
  assert.equal(ev.entries.CAUTION, 1);
  assert.equal(ev.firstWarning, 200);
});

test('합성 샘플: 의도한 타임아웃 2건을 찾는다', () => {
  const p = parseCanLog(sample('sample_can_log.csv'));
  assert.equal(p.errors.length, 0);
  const a = analyzeCan(p.frames);
  assert.deepEqual(a.ids.map(formatId), ['0x100', '0x200', '0x300']);
  assert.deepEqual(a.timeouts.map((x) => formatId(x.id)), ['0x200', '0x300']);
  assert.ok(Math.abs(a.perId[0x100].expected - 10) < 1);
  assert.ok(a.perId[0x100].jitter < 1);
});

test('합성 샘플: 이벤트 타임라인과 리포트', () => {
  const cp = parseCanLog(sample('sample_can_log.csv'));
  const can = analyzeCan(cp.frames);
  const ep = parseEventLog(sample('sample_dms_events.csv'));
  const ev = analyzeEvents(ep.events, can.end);
  assert.equal(ev.firstWarning, 5000);
  assert.equal(ev.totals.WARNING, 2000);
  const md = buildReport({ can, canParse: cp, canName: 'can.csv', ev, evParse: ep, evName: 'ev.csv', generatedAt: 'T' });
  assert.match(md, /\| 0x200 \|/);
  assert.match(md, /첫 경고 시각: 5 s/);
  assert.match(md, /파싱 오류·경고 없음/);
});
