/* 問題を 作り直す:  node tools/gen_stages.js [シード]
 * 0〜9 の 4つ組 715通りを 全探索で 分類し（解けないものは 入れない）、js/stages.js に 固定する。
 *  TP_POOL：タイムアタック用（1：初級 2：中級 3：上級）
 *  TP_STAGES：難問集（第1章 手ごわい初級＝解き方が少ない初級 / 第2・3章 中級 / 第4章 上級）。章の中は 解き方の多い順 */
'use strict';
const fs = require('fs');
const path = require('path');
const TP = require('../js/tp-logic.js');
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = +(process.argv[2] || 20261213);
const HARD_EASY_WAYS = 6; // 解き方が これ以下の 初級を「手ごわい初級」に
const rnd = rng(SEED);
const pool = { 1: [], 2: [], 3: [] };
const info = [];
for (const s of TP.allSets()) {
  const lv = TP.classify(s);
  if (!lv) continue;
  const w = TP.countWays(s);
  pool[lv].push(s.join(''));
  info.push({ s, lv, w });
}
function shuffled(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const byW = (a, b) => b.w - a.w || a.s.join('').localeCompare(b.s.join(''));
const ch1 = info.filter(x => x.lv === 1 && x.w <= HARD_EASY_WAYS).sort(byW);
const mid = info.filter(x => x.lv === 2).sort(byW);
const half = Math.ceil(mid.length / 2);
const ch4 = info.filter(x => x.lv === 3).sort(byW);
const stages = [];
[[1, ch1], [2, mid.slice(0, half)], [3, mid.slice(half)], [4, ch4]].forEach(([ch, list]) => {
  list.forEach(x => stages.push({ ch, n: shuffled(x.s).join(''), lv: x.lv, w: x.w }));
});
const js = '/* 自動生成（node tools/gen_stages.js ' + SEED + '）。手で書きかえない。\n' +
  ' * 0〜9 の4つ組のうち 10 を作れるもの ' + info.length + '通り（初級 ' + pool[1].length + '・中級 ' + pool[2].length + '・上級 ' + pool[3].length + '）。\n' +
  ' * n：4つの数（出す順） lv：1 初級 2 中級 3 上級  w：解き方の数（2つ選んで計算する手順の数） */\n' +
  'window.TP_POOL = ' + JSON.stringify({ 1: pool[1].join(','), 2: pool[2].join(','), 3: pool[3].join(',') }) + ';\n' +
  'window.TP_STAGES = [\n' + stages.map(x => JSON.stringify(x)).join(',\n') + '\n];\n';
fs.writeFileSync(path.join(__dirname, '..', 'js', 'stages.js'), js);
console.error('難問集 ' + stages.length + '問（' + [1, 2, 3, 4].map(c => stages.filter(x => x.ch === c).length).join('/') + '）');
