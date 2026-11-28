"""합성 샘플 로그 생성기 (실제 차량·MCU 데이터 아님).

실행: python3 tools/make_samples.py
결과: samples/sample_can_log.csv, samples/sample_dms_events.csv

시나리오 (10초)
- 0x100 센서 ECU, 10 ms 주기
- 0x200 제어 ECU 상태, 20 ms 주기 — 3.0 s 부근에서 약 120 ms 끊김 (타임아웃 1회)
- 0x300 경고 상태, 100 ms 주기 — 6.5 s 부근에서 프레임 4개 누락 (타임아웃 1회)
- 각 프레임에 ±0.4 ms 정도의 무작위 지터
"""
import os
import random

random.seed(42)
ROOT = os.path.join(os.path.dirname(__file__), "..", "samples")
os.makedirs(ROOT, exist_ok=True)

DURATION = 10_000.0
rows = []


def jitter():
    return random.uniform(-0.4, 0.4)


# 0x100 sensor: speed(2B) + accel(2B)
t = 0.0
while t < DURATION:
    speed = int(600 + 200 * random.random())
    accel = int(32768 + random.uniform(-500, 500))
    data = f"{speed >> 8:02X} {speed & 0xFF:02X} {accel >> 8:02X} {accel & 0xFF:02X}"
    rows.append((t + jitter(), "0x100", 4, data))
    t += 10.0

# 0x200 control status, gap at 3.0s
t = 2.0
while t < DURATION:
    if 3000.0 <= t < 3120.0:
        t += 20.0
        continue
    rows.append((t + jitter(), "0x200", 2, f"01 {random.randint(0, 255):02X}"))
    t += 20.0

# 0x300 warning status (follows DMS level), drop 4 frames around 6.5s
levels = [(0, 0), (4200, 1), (5000, 2), (7000, 1), (8000, 0)]


def level_at(ms):
    lv = 0
    for start, value in levels:
        if ms >= start:
            lv = value
    return lv


t = 5.0
while t < DURATION:
    if 6500.0 <= t < 6900.0:
        t += 100.0
        continue
    rows.append((t + jitter(), "0x300", 1, f"{level_at(t):02X}"))
    t += 100.0

rows.sort(key=lambda r: r[0])
with open(os.path.join(ROOT, "sample_can_log.csv"), "w", encoding="utf-8") as f:
    f.write("# 합성 샘플 데이터 (실제 차량·MCU 로그 아님) - tools/make_samples.py로 생성\n")
    f.write("timestamp_ms,can_id,dlc,data_hex\n")
    for ts, cid, dlc, data in rows:
        f.write(f"{max(ts, 0):.3f},{cid},{dlc},{data}\n")

names = {0: "NORMAL", 1: "CAUTION", 2: "WARNING"}
sources = {0: "eye_open", 1: "perclos_high", 2: "eyes_closed_2s"}
with open(os.path.join(ROOT, "sample_dms_events.csv"), "w", encoding="utf-8") as f:
    f.write("# 합성 샘플 데이터 (실제 운전자 데이터 아님) - tools/make_samples.py로 생성\n")
    f.write("timestamp_ms,level,source\n")
    for start, value in levels:
        f.write(f"{start},{names[value]},{sources[value]}\n")

print(f"CAN rows: {len(rows)}")
