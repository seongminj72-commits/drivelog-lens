# GitHub·Vercel 배포와 제출 안내

명령어 없이 웹 화면만으로 할 수 있는 순서입니다.

## 1. GitHub 저장소 만들기

1. github.com 로그인 → 오른쪽 위 `+` → **New repository**
2. Repository name: `drivelog-lens`, **Public** 선택, README 추가는 체크하지 않음 → **Create repository**
3. 새 저장소 화면에서 **uploading an existing file** 링크 클릭
4. 압축을 푼 `drivelog-lens` 폴더 **안의 파일과 폴더 전부**를 끌어다 놓기 (`index.html`이 저장소 맨 위에 와야 함)
5. 아래 **Commit changes** 클릭

`.gitignore`처럼 점으로 시작하는 파일은 macOS Finder에서 숨겨져 안 올라갈 수 있습니다. 없어도 동작에는 문제없습니다.

## 2. Vercel 배포

1. vercel.com → GitHub 계정으로 로그인
2. **Add New… → Project** → `drivelog-lens` 저장소 **Import**
3. Framework Preset: **Other**, Build Command·Output Directory는 비워 둠 → **Deploy**
4. 배포가 끝나면 프로젝트 화면의 **Domains** 칸에 있는 `○○○.vercel.app` 주소를 복사
   - 배포할 때마다 생기는 긴 주소는 본인만 열립니다. 제출은 Domains의 짧은 주소로 합니다.
5. 짧은 주소로 접속 → **샘플 데이터로 바로 보기** 눌러서 5개 화면이 모두 나오는지 확인

## 3. v0 시안

`docs/v0_prompt.md`의 프롬프트를 v0.dev에 붙여 넣고 → **Publish** → 주소 복사

## 4. 제출 시트 (9번 줄)

| 칸 | 넣을 값 |
|---|---|
| 서비스 이름 | DriveLog Lens (차량 CAN 로그 분석기) |
| 한 문장 소개 | CAN 로그를 CSV로만 봐서 통신 주기 이상을 찾기 어려운 차량 SW 개발자를 위해, 로그 파일을 올리면 메시지별 주기·지터·타임아웃을 차트로 보여 주는 웹앱 |
| 화면 시안 주소 (v0) | 3에서 받은 주소 |
| GitHub 저장소 주소 | `https://github.com/아이디/drivelog-lens` |
| 배포 주소 | 2-4에서 복사한 짧은 주소 |
| 문서를 올렸나요 | 「문서 올리는 곳」 폴더에 `docs/PRD.md` 등을 올린 뒤 「올림」 |
| 메모 · 질문 | 합성 샘플 데이터로 시연, 이후 실제 MCU-CAN 로그 적용 예정 |

## 5. 배포 후 할 일

- README 맨 위의 배포 주소·v0 주소 `[확인 필요]`를 실제 주소로 바꾸기 (GitHub 웹에서 연필 아이콘으로 수정 가능, 수정하면 Vercel이 자동 재배포)
- `docs/AI_USAGE.md`의 「내가 직접 한 것」 채우기
