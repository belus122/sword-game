/* nv-rules.js — NIVALIS 보스전의 규칙. 화면과 분리한 순수 계산이라 그대로 테스트할 수 있다.
 *   NV.attack(rates, lv)                 검의 공격력. main.js 의 강화 확률표 RATES 에서 유도한다 (검마다 수치를 따로 정하지 않는다)
 *   NV.create({ atk, luck, tier, rnd })  전투 하나. step(dt) 으로 진행하고, 화면은 events 를 꺼내 그린다
 *   입력: f.hold = true/false (공격 유지) · f.hitWeak() · f.breakIce() · f.burst()
 *   3D 전장에서는 f.aim() 이 무엇을 베는지('ice' | 'weak' | 'body' | null), f.safe() 가 얼음 공격을 피했는지 알려 준다. 없으면 언제나 맞고, 얼음은 깨야만 막는다.
 *   흐름: 1~3페이즈로 HP 를 55% 까지 깎으면 → 얼음이 다시 자라 HP 가 100% 로 회복된다 → 4 · 5페이즈가 가득 찬 HP 를 나눠 맡는다. */
(function (global) {
  'use strict';
  var RULES = {
    limit: 180,                                                       // 제한 시간(초). 전환 연출 중에는 멈춘다
    swing: 0.45, crit: 2, critBase: 5,                                 // 공격 간격 · 치명타 배율 · 기본 치명타 확률(%) + 건틀릿 행운
    weak: 4, weakTime: 2.4, impact: 0.16, impactBurst: 0.34, burst: 12, burstLock: 1,                  // 약점 배율 · 약점이 떠 있는 시간 · 휘두른 뒤 닿기까지 · 해방 배율 · 해방 뒤 공격 불가
    gauge: 100, gaugeHit: 2, gaugeWeak: 10, iceWarn: 1.9,             // 해방 게이지 · 얼음 공격의 예고 시간
    // hp 는 최대 HP 에 대한 비율. 1~3 은 첫 번째 막대(100% → 55%), 4~5 는 회복한 막대(100% → 0%)
    phases: [
      { name: 'THE SLEEPING', ko: '잠든 겨울', hp: 0.10, weak: 8, ice: 0, freeze: 0, take: 1 },
      { name: 'THE AWAKENING', ko: '눈을 뜬 겨울', hp: 0.15, weak: 8, ice: 15, freeze: 2, take: 1 },
      { name: 'THE SHATTERED', ko: '부서진 비늘', hp: 0.20, weak: 6, ice: 12, freeze: 2, take: 1 },
      { name: 'THE ABSOLUTE ZERO', ko: '절대영도', hp: 0.45, weak: 8, ice: 8, freeze: 2.5, take: 0.85 },
      { name: 'THE ETERNAL FROST', ko: '영원의 서리', hp: 0.55, weak: 6, ice: 10, freeze: 2, take: 1.1 }
    ],
    healAt: 2, trans: [2.6, 2.6, 6.2, 3.2], healFrom: 1.7, healTo: 4.7,   // 3페이즈가 끝난 전환에서 회복 (전환 안의 시각, 초)
    tiers: [
      { id: 'frost', name: '서리', hp: 150000, rec: 18 },
      { id: 'bitter', name: '혹한', hp: 320000, rec: 22 },
      { id: 'absolute', name: '절대영도', hp: 600000, rec: 24 }
    ],
    rankGold: 30, rankDiamond: 60                                     // 승리했을 때 남은 시간(초)
  };
  // 보상 — 지급과 저장은 게임 쪽 shop.js 가 한다. ice 얼음 결정 · scale 용의 비늘 · heart 니발리스의 심장
  var REWARD = {
    sealEvery: 200, sealMax: 3,                                       // 강화 200회마다 서리 인장 1개
    ice: [1, 1, 2, 2, 3], iceWin: 9,                                  // 페이즈 돌파 · 승리 (난이도 배율 mul 을 곱한다)
    rank: { none: 0, join: 0, bronze: 0.05, silver: 0.1, gold: 0.2, diamond: 0.3 },      // 등급에 따른 결정 보너스
    tiers: [                                                          // scale 1 미만은 확률, pity 는 심장 확정까지의 승리 횟수
      { mul: 1, gems: 400, tickets: 10, ash: 3, scale: 0.5, heart: 0.03, pity: 40, first: { ice: 30, hexa: 1 } },
      { mul: 2, gems: 600, tickets: 20, ash: 8, scale: 1, heart: 0.06, pity: 20, first: { scale: 3, abs: 1 } },
      { mul: 4, gems: 1000, tickets: 40, ash: 20, scale: 2, heart: 0.12, pity: 10, first: { heart: 1 }, title: '영원의 겨울을 끝낸 자' }
    ],
    ach: [                                                            // 업적: 한 번만
      { id: 'crack', name: '침묵을 깨다', desc: '1페이즈 첫 돌파', give: { ice: 5 } },
      { id: 'clean', name: '한 치의 서리도', desc: '한 번도 얼어붙지 않고 승리', give: { ice: 20 } },
      { id: 'ember', name: '불은 꺼지지 않는다', desc: '+17 이하 검으로 승리', give: { scale: 2 } },
      { id: 'blink', name: '찰나의 겨울', desc: '혹한 이상을 60초 안에 승리', give: { ice: 40 } },
      { id: 'hundred', name: '백 번째 겨울', desc: '누적 승리 100회', give: {}, title: '겨울의 증인' }
    ],
    temper: { per: 0.02, ice: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], scale: [0, 0, 0, 0, 0, 1, 1, 2, 3, 3] },     // 서리 담금질: 보스 피해 +2% 씩
    blade: { bonus: 0.1, ice: 300, scale: 15, heart: 1, lv: 20 },     // ETERNAL FROSTBLADE: 보스 피해 +10%, +20 이상 검 1자루를 바친다
    trade: { ice: 10, tickets: 5, heartIce: 60 }
  };
  function rankOf(win, left, phase) {
    return win ? (left >= RULES.rankDiamond ? 'diamond' : left >= RULES.rankGold ? 'gold' : 'silver') : phase >= 3 ? 'bronze' : phase >= 1 ? 'join' : 'none';
  }

  function attack(rates, lv) {
    var rare = 1;
    for (var n = 1; n <= lv; n++) rare *= 100 / rates[n];
    return Math.round(100 * (1 + 0.1 * lv) * Math.pow(rare, 0.1));
  }
  function phaseHP(tier, p) { return Math.round(tier.hp * RULES.phases[p].hp); }

  function create(o) {
    var tier = RULES.tiers[o.tier] || RULES.tiers[0], rnd = o.rnd || Math.random;
    var atk = isFinite(o.atk) && o.atk > 0 ? o.atk : 1, critP = (RULES.critBase + Math.max(0, Math.min(100, o.luck || 0))) / 100;
    var cd = 0, nextWeak = 0, nextIce = 0, pend = 0, blow = '';
    var f = {
      tier: tier, atk: atk, crit: critP, max: tier.hp, hp: tier.hp, phase: 0, left: phaseHP(tier, 0),      // left: 이번 페이즈에 남은 HP
      time: RULES.limit, clock: 0, gauge: 0, frozen: 0, trans: 0, transMax: 0, hold: false,
      weak: null, ice: null, over: null, events: [],
      stat: { normal: 0, crit: 0, weak: 0, burst: 0, hits: 0, weakHit: 0, weakAll: 0, iceBreak: 0, iceAll: 0, phase: [0, 0, 0, 0, 0], secs: [0, 0, 0, 0, 0] }
    };
    function emit(type, d) { d = d || {}; d.type = type; f.events.push(d); }
    function schedule() {
      var P = RULES.phases[f.phase];
      nextWeak = f.clock + P.weak * 0.5; nextIce = P.ice ? f.clock + P.ice * 0.7 : Infinity;
      f.weak = f.ice = null; f.frozen = 0; pend = 0;
    }
    function active() { return !f.over && f.trans <= 0; }
    function ready() { return active() && f.frozen <= 0; }
    function damage(kind, mul) {
      var d = Math.min(f.left, Math.max(1, Math.round(atk * mul * RULES.phases[f.phase].take)));      // 넘친 피해는 다음 페이즈로 넘기지 않는다
      f.left -= d; f.hp -= d; f.stat[kind] += d; f.stat.phase[f.phase] += d; f.stat.hits++;
      emit('hit', { kind: kind, dmg: d });
      if (f.left <= 0) endPhase();
    }
    function charge(n) {
      var full = f.gauge >= RULES.gauge; f.gauge = Math.min(RULES.gauge, f.gauge + n);
      if (!full && f.gauge >= RULES.gauge) emit('gauge');
    }
    function land() {                                                  // 휘두른 검이 닿는 순간
      var at = f.aim ? f.aim() : 'body'; if (blow === 'burst') { damage('burst', RULES.burst); return; }
      if (!at) { emit('miss'); return; }
      if (at === 'ice' && f.ice) f.breakIce();
      if (at === 'weak' && f.weak) { f.weak = null; f.stat.weakHit++; charge(RULES.gaugeWeak); damage('weak', RULES.weak); return; }
      charge(RULES.gaugeHit); damage(blow, blow === 'crit' ? RULES.crit : 1);
    }
    function endPhase() {
      f.weak = f.ice = null; f.frozen = 0; pend = 0;
      if (f.phase === 4) { f.hp = 0; f.over = 'win'; emit('win'); return; }
      f.transMax = f.trans = RULES.trans[f.phase];
      emit('phase', { from: f.phase, heal: f.phase === RULES.healAt });
    }
    function nextPhase() {
      if (f.phase === RULES.healAt) f.hp = f.max;
      f.phase++; f.left = phaseHP(tier, f.phase); cd = 0; schedule(); emit('start', { phase: f.phase });
    }
    f.healing = function () { return f.trans > 0 && f.phase === RULES.healAt; };
    f.hitWeak = function () {
      if (!ready() || !f.weak) return false;
      f.weak = null; f.stat.weakHit++; charge(RULES.gaugeWeak); cd = RULES.swing; damage('weak', RULES.weak); return true;
    };
    f.breakIce = function () {
      if (!active() || !f.ice) return false;
      f.ice = null; f.stat.iceBreak++; emit('icebreak'); return true;
    };
    f.burst = function () {
      if (!ready() || f.gauge < RULES.gauge) return false;
      if (f.aim && !f.aim()) { emit('noaim'); return false; }
      f.gauge = 0; cd = RULES.burstLock; blow = 'burst'; emit('swing', { kind: blow }); if (f.aim) pend = RULES.impactBurst; else land(); return true;
    };
    f.step = function (dt) {
      if (f.over) return;
      if (f.trans > 0) {
        f.trans -= dt;
        if (f.phase === RULES.healAt) {                                // 얼음이 다시 자라며 HP 가 가득 찬다
          var base = f.max * 0.55, k = (f.transMax - f.trans - RULES.healFrom) / (RULES.healTo - RULES.healFrom);
          k = Math.max(0, Math.min(1, k)); f.hp = Math.round(base + (f.max - base) * k * k * (3 - 2 * k));
        }
        if (f.trans <= 0) { f.trans = 0; nextPhase(); }
        return;
      }
      var P = RULES.phases[f.phase];
      f.clock += dt; f.time = Math.max(0, f.time - dt); f.stat.secs[f.phase] += dt; cd -= dt;
      if (f.frozen > 0) { f.frozen = Math.max(0, f.frozen - dt); if (!f.frozen) emit('thaw'); }
      if (f.weak && f.clock >= f.weak.until) { f.weak = null; emit('weakmiss'); }
      if (!f.weak && f.clock >= nextWeak) {
        f.weak = { x: rnd(), y: rnd(), from: f.clock, until: f.clock + RULES.weakTime }; f.stat.weakAll++;
        nextWeak = f.clock + P.weak; emit('weak');
      }
      if (f.ice && f.clock >= f.ice.until) { f.ice = null; if (f.safe && f.safe()) { f.stat.iceBreak++; emit('dodge'); } else { f.frozen = P.freeze; if (blow !== 'burst') pend = 0; emit('freeze', { sec: P.freeze }); } }
      if (!f.ice && f.clock >= nextIce) {
        f.ice = { x: rnd(), y: rnd(), from: f.clock, until: f.clock + RULES.iceWarn }; f.stat.iceAll++;
        nextIce = f.clock + P.ice; emit('ice');
      }
      if (pend > 0) { pend -= dt; if (pend <= 0) { pend = 0; land(); if (f.over || f.trans > 0) return; } }
      if (f.hold && cd <= 0 && f.frozen <= 0) {
        cd = RULES.swing; blow = rnd() < critP ? 'crit' : 'normal'; emit('swing', { kind: blow }); if (f.aim) pend = RULES.impact; else land();
      }
      if (!f.over && f.trans <= 0 && f.time <= 0) { f.over = 'lose'; emit('lose'); }
    };
    // 등급: 이기면 남은 시간, 지면 돌파한 페이즈 수로 정한다
    f.rank = function () { return rankOf(f.over === 'win', f.time, f.phase); };
    schedule();
    return f;
  }

  global.NV = { RULES: RULES, REWARD: REWARD, rankOf: rankOf, attack: attack, phaseHP: phaseHP, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
