# NIVALIS 천상의 얼음 용 — 제작과 연결 안내

참고 그림의 인상(긴 뱀형 몸, 깃털 잎 같은 수정 갈기, 청보라 비늘 주둥이, 금색 눈)을 따르되 뿔, 발, 비늘판, 심장 결정, 머리 조형은 새로 설계했다. 모든 형상, 텍스처, 뼈대, 동작은 Blender 5.1 스크립트로 만든다.

## 파일

| 파일 | 내용 |
|---|---|
| `NIVALIS_CELESTIAL.blend` | 원본. LOD 3단계, 뼈대, 동작 10종(NLA 트랙과 액션), 재질 |
| `NIVALIS_CELESTIAL_LOD0/1/2.glb` | 단독으로 쓰는 게임 모델. 삼각형 50,662 / 22,782 / 9,098. 텍스처, 표준 PBR 재질, 동작 10종 포함 |
| `NIVALIS_CELESTIAL_GAME.glb` | 게임이 쓰는 묶음. LOD 3단계가 뼈대 하나를 함께 쓴다. 텍스처와 갈기 동작은 뺐다 |
| `textures/` | 머리(색, 노멀, 발광 2048), 몸(색, 노멀, 마스크 1024, 이어 붙는 비늘), 깃털, 눈 |
| `renders/` | 시네마틱 영상과 정지 그림 |

## 다시 만들기 (순서대로)

```
blender -b --python nivalis/celestial/scripts/cel_build.py                     모델 · 굽기 · 뼈대 · 동작 (약 3분)
blender -b --python nivalis/celestial/scripts/cel_build.py -- nobake           머리를 고치지 않았을 때 (약 40초)
blender -b nivalis/celestial/NIVALIS_CELESTIAL.blend --python nivalis/celestial/scripts/cel_export.py -- game     (0 · 1 · 2 는 단독 GLB)
python nivalis/celestial/scripts/cel_pack.py                                   → magma-sword/js/nivalis/nv-dragon-data.js
blender -b nivalis/celestial/NIVALIS_CELESTIAL.blend --python nivalis/celestial/scripts/cel_cinema.py -- frames 0 432     그다음 -- movie
```

`cel_rig.py` 의 치수(마디 길이, 몸 두께)를 바꾸면 `nv-dragon.js` 의 `NN`, `NS`, `SEG`, `RAD` 도 맞춰야 한다.

## 뼈대 (186개)

| 갈래 | 이름 | 움직이는 방법 |
|---|---|---|
| 몸 | `root`, `n0~n7` 목, `head`, `jaw`, `eye_L/R`, `s0~s27` 몸과 꼬리 | 동작 |
| 갈기 | `m{고리 0~6}{방향 0~5}a/b` 42묶음 | 용수철 |
| 정수리 깃, 빛의 띠와 수염, 꼬리 부채 | `c…`, `w…`, `f…` | 용수철 |
| 발 | `a…` 앞발, `h…` 뒷발 | 동작 |

뿔은 머리 뼈에 붙는다. 결정이 자라는 모습은 `Crystal` 메시의 모양 키 `Extend` 다.

## 동작

| 이름 | 초 | 게임에서 |
|---|---:|---|
| Idle (반복) | 8.0 | 떠서 숨쉬기 |
| Fly (반복) | 4.0 | 이동과 비행. 속도에 따라 Idle 과 섞인다 |
| Rest (반복) | 8.0 | 1페이즈의 똬리 |
| Roar | 3.4 | 포효, 얼음 기둥 부르기 |
| Attack | 3.8 | 0~1.9초 예고, 1.9초부터 숨결과 물기 |
| Slam | 3.2 | 0~1.9초 치솟음, 1.9초 내려찍기 |
| TailSweep | 3.4 | 0~1.9초 감기, 1.9초부터 휩쓸기 |
| Landing | 3.6 | 1.45초에 땅에 닿음 |
| Transform | 7.0 | 3페이즈 뒤 회복. 4.4초에 펼침 |
| Defeat | 4.4 | 최후 |

단독 GLB에는 갈기의 흔들림까지 구워 두었다. 게임에서는 같은 용수철 식을 실시간으로 계산하므로 방향 전환과 피격에도 갈기가 반응한다.

## 게임에서의 재질

glTF에는 표준 PBR만 들어간다. 눈 덮임, 균열, 깃이 떨어짐, 가장자리 빛, 눈꺼풀, 최후의 흩어짐은 `nv-dragon.js` 의 `dress()` 가 three.js 재질에 덧붙인다. Blender 시네마틱의 투과와 번짐은 영상 전용이라 게임 화면과 똑같지는 않다.

## 이전 용으로 되돌리기

이전의 네 발 용은 `nivalis/NIVALIS.blend`, `NIVALIS.glb` 에 그대로 있다. `nivalis/legacy/nv-dragon.js` 를 `magma-sword/js/nivalis/` 에 덮어쓰고 `python nivalis/scripts/pack.py` 를 실행하면 된다. `nv-battle.js` 에서 바꾼 카메라 거리와 비행 높이는 새 용의 크기에 맞춘 값이다.
