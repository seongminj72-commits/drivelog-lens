# v0 화면 시안 프롬프트

과정 제출 시트의 「화면 시안 주소(v0)」 칸을 채우기 위한 프롬프트입니다. v0.dev에 아래를 붙여 넣고, 결과가 나오면 오른쪽 위 **Publish**를 눌러 받은 주소를 제출합니다.

v0 시안은 화면 설계 확인용이고, 실제 동작하는 앱은 이 저장소 코드(Vercel 배포)입니다.

## 1차 프롬프트

```text
Build a Korean-language web app UI called "DriveLog Lens" — a CAN bus log analyzer for automotive software developers.
Use Next.js, Tailwind, shadcn/ui. Light theme, dark navy top bar (#0b1220), primary blue #1d4ed8.
All UI text must be in Korean.

Top navigation tabs (5 screens, single page with tabs):
1. 홈: hero title "CAN 로그, 이제 CSV 대신 차트로 확인하세요", subtitle about analyzing message period, jitter, timeouts and driver warning timeline in the browser. Buttons "샘플 데이터로 바로 보기", "내 로그 올리기". Small note "샘플 데이터는 합성 데이터입니다". Four feature cards: 주기·지터, 타임아웃 탐지, 경고 타임라인, 리포트 내보내기.
2. 업로드: large dashed drag-and-drop zone for CSV files, buttons "샘플 데이터 불러오기", "모두 지우기", two status cards (CAN 로그 / 경고 이벤트 로그) with a badge (정상/경고 있음/오류 있음), file name, rows read, and a list of skipped rows with line numbers. Collapsible "파일 형식 보기" with CSV examples.
3. 주기 분석: 4 stat cards (프레임 수 1,590 / 메시지 ID 3 / 기록 구간 9.99 s / 타임아웃 2건 in red). Table per CAN ID (0x100, 0x200, 0x300) with columns: 프레임, 기대 주기(ms, editable input), 평균, 최소, 최대, 지터(표준편차), 최대 편차, 타임아웃. Rows with timeouts have a red left border. A scatter chart of receive interval (ms) over time (s) with a dashed expected-period line, a dashed red timeout threshold line, and red shaded timeout regions; ID selector dropdown. Timeout table (ID, 시작, 끝, 간격, 기준).
4. 이벤트 타임라인: stat cards (첫 경고 시각, 경고 누적, 주의 누적, 경고 진입 횟수). Horizontal timeline bar with segments colored green 정상 / amber 주의 / red 경고, and a second row showing CAN timeout markers. Segment table with level pills.
5. 리포트: dark code block showing a Markdown report preview, buttons "복사", "Markdown 저장".

Use realistic sample values from a 10-second synthetic log. Mark sample data as 합성 데이터.
```

## 수정 프롬프트 예시

- `타임라인의 경고 단계 구간 안에 글자(정상/주의/경고)를 흰색으로 넣어 줘`
- `모바일(390px)에서 표는 가로 스크롤, 탭은 두 줄로 줄바꿈되게 해 줘`

## 기록

- v0 Publish 주소: [확인 필요]
- 시안과 실제 앱의 차이: [직접 확인 후 작성]
