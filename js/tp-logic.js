/* テンパズルの しくみ（画面なし）。ブラウザでは window.TP、node では require で使う。
 * 数は すべて 分数 {n, d}（d > 0・約分ずみ）で持つ。浮動小数は使わない。
 * 解き方の全探索：残っている数から 2つ選んで ＋−×÷ → 1つの数にする、を くり返す（遊ぶ操作と同じ形）。
 *  初級：0以上の整数だけ・＋−× だけで 10 にできる
 *  中級：初級ではないが、分数を通らずに 10 にできる（÷ や 負の数を使う）
 *  上級：どの解き方でも 途中で 分数を通る（整数だけでは 解けない）  */
(function (root) {
  'use strict';
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a; }
  function Q(n, d) {
    if (d === undefined) d = 1;
    if (d === 0) return null;
    if (d < 0) { n = -n; d = -d; }
    var g = gcd(n, d) || 1;
    return { n: n / g, d: d / g };
  }
  var OPS = ['+', '-', '*', '/'];
  var OP_CHAR = { '+': '＋', '-': '−', '*': '×', '/': '÷' };
  /* 計算。0で割るときは null */
  function calc(a, op, b) {
    switch (op) {
      case '+': return Q(a.n * b.d + b.n * a.d, a.d * b.d);
      case '-': return Q(a.n * b.d - b.n * a.d, a.d * b.d);
      case '*': return Q(a.n * b.n, a.d * b.d);
      case '/': return b.n === 0 ? null : Q(a.n * b.d, a.d * b.n);
    }
    return null;
  }
  function isInt(q) { return q.d === 1; }
  function eq(q, n) { return q.d === 1 && q.n === n; }
  function str(q) { return q.d === 1 ? String(q.n) : q.n + '/' + q.d; }

  /* 全探索。opts.only：使える演算、opts.nonneg：負の数を禁止、opts.intOnly：分数を禁止
   * 見つけた解き方（手順の並び）を 返す。opts.all なら すべて（数えるだけ：count） */
  function search(nums, opts, stopAt) {
    opts = opts || {};
    var ops = opts.only || OPS;
    var found = [], count = 0, seen = {};
    function rec(items, steps) {
      if (items.length === 1) {
        if (eq(items[0].v, opts.target || 10)) { count++; if (found.length < (stopAt || 1)) found.push(steps.slice()); }
        return;
      }
      if (stopAt && found.length >= stopAt) return;
      // 同じ状態を 2度 調べない
      var key = items.map(function (it) { return str(it.v); }).sort().join(',');
      if (seen[key] && !opts.all) return;
      seen[key] = 1;
      for (var i = 0; i < items.length; i++) {
        for (var j = 0; j < items.length; j++) {
          if (i === j) continue;
          for (var k = 0; k < ops.length; k++) {
            var op = ops[k];
            if ((op === '+' || op === '*') && j < i) continue; // 入れかえて同じもの
            var v = calc(items[i].v, op, items[j].v);
            if (!v) continue;
            if (opts.intOnly && !isInt(v)) continue;
            if (opts.nonneg && v.n < 0) continue;
            var rest = items.filter(function (_, x) { return x !== i && x !== j; });
            var e = { v: v, e: [items[i].e, op, items[j].e] };
            steps.push([str(items[i].v), op, str(items[j].v), str(v)]);
            rec(rest.concat([e]), steps);
            steps.pop();
            if (stopAt && found.length >= stopAt) return;
          }
        }
      }
    }
    rec(nums.map(function (n) { return { v: Q(n), e: n }; }), []);
    return { found: found, count: count };
  }
  function solvable(nums) { return search(nums, {}, 1).found.length > 0; }
  function classify(nums) {
    if (!solvable(nums)) return 0;
    if (search(nums, { only: ['+', '-', '*'], nonneg: true, intOnly: true }, 1).found.length) return 1;
    if (search(nums, { intOnly: true }, 1).found.length) return 2;
    return 3;
  }
  /* 解き方の数（2つ選んで計算する手順の数。むずかしさの目安） */
  function countWays(nums) { return search(nums, { all: true }).count; }

  /* 式の文字列（かっこは 必要なところだけ） */
  var PREC = { '+': 1, '-': 1, '*': 2, '/': 2 };
  function exprStr(e) {
    if (typeof e === 'number') return String(e);
    var l = e[0], op = e[1], r = e[2];
    var ls = exprStr(l), rs = exprStr(r);
    if (typeof l !== 'number' && PREC[l[1]] < PREC[op]) ls = '(' + ls + ')';
    if (typeof r !== 'number' && (PREC[r[1]] < PREC[op] || (PREC[r[1]] === PREC[op] && (op === '-' || op === '/')))) rs = '(' + rs + ')';
    return ls + ' ' + OP_CHAR[op] + ' ' + rs;
  }
  /* 解答例：やさしい形を優先（初級の形 → 整数だけ → なんでも） */
  function answer(nums) {
    var tries = [{ only: ['+', '-', '*'], nonneg: true, intOnly: true }, { intOnly: true }, {}];
    for (var t = 0; t < tries.length; t++) {
      var r = exprSearch(nums, tries[t]);
      if (r) return r;
    }
    return null;
  }
  function exprSearch(nums, opts) {
    var ops = opts.only || OPS, out = null;
    function rec(items) {
      if (out) return;
      if (items.length === 1) { if (eq(items[0].v, 10)) out = items[0].e; return; }
      for (var i = 0; i < items.length; i++) for (var j = 0; j < items.length; j++) {
        if (i === j) continue;
        for (var k = 0; k < ops.length; k++) {
          var op = ops[k];
          if ((op === '+' || op === '*') && j < i) continue;
          var v = calc(items[i].v, op, items[j].v);
          if (!v || (opts.intOnly && !isInt(v)) || (opts.nonneg && v.n < 0)) continue;
          var rest = items.filter(function (_, x) { return x !== i && x !== j; });
          rec(rest.concat([{ v: v, e: [items[i].e, op, items[j].e] }]));
          if (out) return;
        }
      }
    }
    rec(nums.map(function (n) { return { v: Q(n), e: n }; }));
    return out ? exprStr(out) : null;
  }
  /* 0〜9 の 4つ組（重複あり・小さい順）すべて */
  function allSets() {
    var out = [];
    for (var a = 0; a < 10; a++) for (var b = a; b < 10; b++) for (var c = b; c < 10; c++) for (var d = c; d < 10; d++) out.push([a, b, c, d]);
    return out;
  }
  var LEVELS = ['', '初級', '中級', '上級'];
  var TP = { Q: Q, calc: calc, str: str, isInt: isInt, eq: eq, gcd: gcd, search: search, solvable: solvable, classify: classify,
    countWays: countWays, answer: answer, exprStr: exprStr, allSets: allSets, OPS: OPS, OP_CHAR: OP_CHAR, LEVELS: LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = TP;
  else root.TP = TP;
})(this);
