# LUNARIA 각성 컷신 — 게임 통합 문서

영상판(Blender)과 실시간판(Three.js)은 **서로 다른 파일**이고, 같은 타임라인 `lunaria_timeline.json` 을 쓴다.

| | 영상판 | 실시간판 |
|---|---|---|
| 용도 | 홍보 · 영상 재생 | 게임 안에서 +26 강화 성공 시 재생 |
| 파일 | `LUNARIA_Cutscene_Final.mp4` (1920×1080, 60 fps, 100초, 6,000프레임, 스테레오 소리) | `magma-sword/lunaria.html` + `js/lunaria/lu-cut.js` + `lu-cut-data.js` (6.3 MB) + `lunaria.mp3` (2.4 MB) |
| 원본 | `LUNARIA_Cutscene.blend` | 같은 .blend 에서 `export_realtime.py` 로 추출 |
| 검 | 기존 LUNARIA 모델의 조각 307개 | 같은 조각을 재질별 8개 메시로 묶음 |

## 1. 게임 연결 (적용됨)

`magma-sword/js/main.js` 의 `CUTS[26] = 'lunaria.html?embed=1'`. +20 ~ +25 컷신과 같은 약속을 쓴다.

```
게임  강화 성공 → 화면 암전 → iframe 으로 lunaria.html?embed=1 을 연다
컷신  → { sv: 'ready' }              준비 끝 (셰이더까지 미리 컴파일)
게임  → { sv: 'play' }               재생 시작, 암전 뒤에서 검을 +26 으로 교체
컷신  → { sv: 'cue', id, t }         장면의 순간 (지금 게임은 무시한다. 음악은 컷신이 직접 재생한다)
컷신  → { sv: 'done' }               끝 → 게임이 iframe 을 지우고 검을 보여준다
```

- **건너뛰기**: 버튼 또는 Esc. 건너뛰어도 검은 지급된다.
- **실패 대비**: 데이터를 읽지 못하면 바로 `done` 을 보낸다. 40초 안에 `ready` 가 없으면 게임이 기존 별빛 연출로 대신한다.
- 창을 숨기면 재생을 끝낸다. 끝나면 GPU 자원을 모두 해제한다.
- 컷신은 저장 데이터와 보유 검을 건드리지 않는다.
- 단독 실행: `lunaria.html`. 점검용 주소: `?t=80`(정지 화면), `?q=high|medium|low`, `?debug=1`.

## 2. 타임라인

| 장면 | 시간(초) | 내용 |
|---|---|---|
| 01 Silent Garden | 0 – 18 | 검은 화면 → 보랏빛 달 → 정원 진입 |
| 02 First Bloom | 18 – 38 | 바닥의 빛, 첫 꽃과 정원의 개화 |
| 03 Celestial Ritual | 38 – 56 | 고리, 도는 꽃잎, 모이는 빛줄기 |
| 04 Reconstruction | 56 – 78 | 검날 → 은 덩굴 → 달 모양 → 가드 → 심장 |
| 05 Final Awakening | 78 – 100 | 파동, 만개, 달 앞의 검, 제목, 암전 |

주요 시각은 `lunaria_timeline.json` 의 `times`, 카메라 경로는 `camera`(Three.js 좌표, 0.1초 간격)에 있다.
좌표 변환: Three.js (x, y, z) = Blender (x, z, −y).

## 3. 소리

음악과 효과음을 100초짜리 한 곡으로 만들었다. 외부 음원은 쓰지 않았고, 악보 `lunaria_score.js` 를 합성한 결과다.

- `LUNARIA_Soundtrack.wav` (48 kHz 스테레오): 원본. 영상판에 들어간다.
- `magma-sword/js/lunaria/lunaria.mp3` (192 kbps): 게임이 재생한다. 실시간 합성은 느린 기기에서 끊겨서 쓰지 않는다.
- 화면이 소리의 시각을 따라가므로 느린 기기에서도 어긋나지 않는다. 브라우저가 소리를 막으면 1.5초 안에 소리 없이 시작한다. `?mute=1` 로 끈다.
- 한 마디는 7/3초이고 마디선이 24.3 · 57 · 75.7 · 85 · 92초의 장면 전환과 맞는다. 77.9초에 거의 무음이 되었다가 78.6초에 충격이 온다.

아래 시각에 맞춰 작곡했다. 곡을 바꾸려면 같은 시각을 쓰면 된다. .blend 의 타임라인 마커에도 같은 표식이 있다.

| 초 | 프레임 | id | 순간 |
|---|---|---|---|
| 0.0 | 1 | `ambience_in` | 검은 화면, 밤공기가 스며든다 |
| 1.0 | 61 | `moon_reveal` | 달이 드러난다 |
| 8.5 | 511 | `garden_glide` | 카메라가 정원으로 들어간다 |
| 18.5 | 1111 | `energy_ground` | 제단의 첫 선이 켜진다 |
| 24.3 | 1459 | `bloom_hero` | 첫 꽃의 꽃잎이 한 장씩 열린다 |
| 31.5 | 1891 | `bloom_wave` | 개화가 정원 바깥으로 번진다 |
| 39.5 | 2371 | `ring_1` | 안쪽 고리가 그려진다 |
| 40.6 | 2437 | `ring_2` | 바깥 고리가 그려진다 |
| 43.0 | 2581 | `ring_3` | 천구 고리가 솟는다 |
| 44.5 | 2671 | `streams` | 빛이 꽃을 떠난다 |
| 47.0 | 2821 | `orchestra_build` | 빛줄기가 모이고 음악이 커진다 |
| 56.0 | 3361 | `seed_ignite` | 고리가 접혀 빛의 씨앗이 된다 |
| 57.0 | 3421 | `blade_form` | 검날이 위로 써진다 (음이 점점 높아지는 결정음) |
| 62.6 | 3757 | `blade_tip` | 검 끝이 닫힌다 |
| 63.4 | 3805 | `silver_vines` | 은 덩굴이 홈을 따라 자란다 |
| 65.2 | 3913 | `moon_phases` | 다섯 달 모양이 0.45초 간격으로 박힌다 |
| 69.2 | 4153 | `guard_moon` | 은빛 초승달이 펼쳐진다 |
| 70.6 | 4237 | `guard_bloom` | 가드의 꽃이 층층이 핀다 |
| 75.6 | 4537 | `core_rise` | 심장이 켜지고 빛이 검날을 오른다 |
| 77.9 | 4675 | `breath` | 거의 무음, 숨을 멈춘다 |
| 78.6 | 4717 | `awakening_impact` | 깊은 충격음, 파동, 달이 밝아진다 |
| 80.0 | 4801 | `garden_bloom` | 모든 꽃이 활짝 핀다 |
| 85.0 | 5101 | `theme` | 주제 음악, 공전 |
| 92.0 | 5521 | `resolution` | 음악이 마무리된다 |
| 93.2 | 5593 | `title` | 제목이 나타난다 |
| 98.0 | 5881 | `fade_out` | 검게 사라진다 |
| 100.0 | 6000 | `end` | 끝 |

```js
LunariaCinematic.onCue = function (id, t) { /* 진동 등 다른 연출을 붙일 자리 */ };
```

## 4. 다시 쓸 수 있는 에셋 (`realtime/`)

| 파일 | 내용 |
|---|---|
| `LUNARIA_Realtime.glb` (4.4 MB) | 정원, 꽃잎 10종, 고리, 검. 재질은 이름만 있고 셰이더는 `lu-cut.js` 에 있다 |
| `LUNARIA_FlowerBloom.glb` (0.2 MB) | 꽃 한 송이 + 개화 애니메이션. 다른 엔진에서도 바로 쓸 수 있다 |
| `moon.jpg` | 달 표면 |
| `lunaria_realtime.json` | 타임라인 + 떠다니는 꽃잎 · 빛줄기 값 |

검 정점 속성 (`Sword_*`): `_birth` 태어나는 시각(초), `_dur` 펼쳐지는 시간(0이면 녹아 나타남), `_pivot` 회전 중심, `_fold` 접힌 각도(축×라디안). 셰이더 한 벌로 307개 조각이 각자의 시각에 조립된다.

## 5. 실시간판 구성

- 꽃잎 1,458장은 인스턴스 10묶음이고, 개화는 정점 셰이더가 계산한다.
- 물은 달과 하늘을 식으로 반사한다. 장면을 두 번 그리지 않으며, **꽃과 검은 물에 비치지 않는다.**
- 영상판의 피사계 심도 · 부피광 · 그림자는 넣지 않았다.
- 휴대폰은 `perf.js` 판단에 따라 `low`(입자 · 풀 · 해상도 감소)로 시작한다. 느리면 해상도를 60%까지 낮추고, 그래도 느리면 화질을 한 단계 내린다.

성능 측정 (RTX 3050, 1920×1080, `high`, GPU 완료까지 포함한 프레임당 시간): 장면별 평균 8.8 – 10.7 ms, 상위 5% 13.7 – 16.4 ms. 그리기 호출 39 – 64회, 삼각형 33만 – 45만 개. 100초 실제 재생(1280×720)에서 프레임 간격 중간값 16.7 ms. 소리와 화면의 차이는 30초 재생에서 0.06초 이내. **실제 휴대폰에서는 측정하지 않았다** (크기만 흉내 내 확인).

## 6. 다시 만들기

`lunaria/cutscene` 에서 실행한다. (`blender` = Blender 5.1)

```
blender -b --factory-startup --python LUNARIA_Environment.py      정원만 → LUNARIA_Environment.blend
blender -b --factory-startup --python LUNARIA_Animation.py        전체 → LUNARIA_Cutscene.blend, lunaria_timeline.json
blender -b LUNARIA_Cutscene.blend --python render.py -- --out 폴더 --frames 1-6000
score_render.html 을 브라우저로 열기                               악보 → LUNARIA_Soundtrack.wav (이 폴더에 넣는다)
blender -b --factory-startup --python encode_audio.py             → js/lunaria/lunaria.mp3
blender -b --factory-startup --python encode.py -- --frames 폴더   → LUNARIA_Cutscene_Final.mp4
blender -b --factory-startup --python verify_video.py -- LUNARIA_Cutscene_Final.mp4 폴더
blender -b LUNARIA_Cutscene.blend --python export_realtime.py     → realtime/, lu-cut-data.js
```

- `render.py` 는 끝난 프레임을 건너뛰므로 중간에 멈춰도 이어서 돌릴 수 있다. `--frames` 를 나눠 여러 개를 동시에 돌릴 수 있다.
- 렌더 설정: EEVEE, 16 샘플. RTX 3050 에서 프로세스 3개를 동시에 돌려 6,000프레임에 약 2시간 20분 걸렸다 (다른 작업과 함께 돌린 시간 포함). 완성된 MP4 는 H.264 191 MB, 소리는 AAC 256 kbps.
- 장면 시각을 바꾸면 .blend → 영상 → 실시간 데이터를 모두 다시 만들어야 둘이 맞는다.
