/* メイクテン（テンパズル）：画面と操作 */
(function () {
  'use strict';
  var HM = window.HM, TP = window.TP, $ = HM.$;
  var GID = 'ten10';
  var STAGES = (window.TP_STAGES || []).map(function (x) { return { ch: x.ch, n: x.n.split('').map(Number), lv: x.lv, w: x.w }; });
  var POOL = {};
  ['1', '2', '3'].forEach(function (k) { POOL[k] = String((window.TP_POOL || {})[k] || '').split(',').filter(Boolean); });
  var CHAPTERS = [{ no: 1, name: '手ごわい初級' }, { no: 2, name: '割り算の壁' }, { no: 3, name: '割り算の奥' }, { no: 4, name: '分数の向こう（上級）' }];

  /* ---------- 仮決めの数字 ---------- */
  var C = {
    TIME: 120,              // タイムアタックの時間（秒）
    LOW_TIME: 15,           // 残りが これ以下で 時間の帯を しま模様に
    PAR: [30, 60, 90, 120], // 難問集の章ごと ★3 の目安（秒）。★2 は その3倍まで。今日の1問は 60秒
    DAILY_PAR: 60,
    NEXT_WAIT: 650,         // タイムアタック：解けてから 次の問題まで
    PASS_SHOW: 1600,        // タイムアタック：パスのとき 答えの例を 見せる時間
    CLEAR_WAIT: 900         // 難問集・今日の1問：解けてから 結果まで
  };

  function stars(par, t) {
    if (t <= par) return 3;
    if (t <= par * 3) return 2;
    return 1;
  }

  /* ---------- 進み具合（難問集）：0 未 / 1〜3 ★ / g 降参した ---------- */
  function progStr() {
    var s = HM.store.getExtra(GID, 'prog', '');
    if (typeof s !== 'string') s = '';
    s = s.replace(/[^0-3g]/g, '0');
    while (s.length < STAGES.length) s += '0';
    return s.slice(0, STAGES.length);
  }
  function starOf(i) { return +progStr()[i] || 0; }
  function setProg(i, v) {
    var s = progStr(), old = s[i];
    if (v === 'g') { if (old !== '0') return false; }
    else if (old !== 'g' && v <= (+old || 0)) return false;
    HM.store.setExtra(GID, 'prog', s.slice(0, i) + v + s.slice(i + 1));
    return true;
  }
  function clearedCount() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) if (/[1-3]/.test(s[i])) n++; return n; }
  function starTotal() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) n += +s[i] || 0; return n; }
  function firstUnsolved() { var s = progStr(); for (var i = 0; i < s.length; i++) if (!/[1-3]/.test(s[i])) return i; return 0; }
  function chapterRange(no) {
    var a = -1, b = -1;
    STAGES.forEach(function (p, i) { if (p.ch === no) { if (a < 0) a = i; b = i; } });
    return [a, b];
  }
  function chapterDone(no) { var r = chapterRange(no); if (r[0] < 0) return false; for (var i = r[0]; i <= r[1]; i++) if (!starOf(i)) return false; return true; }
  function hardSolved() { var r = chapterRange(4), n = 0; for (var i = r[0]; i <= r[1]; i++) if (starOf(i)) n++; return n; }

  var taLevel = HM.store.getExtra(GID, 'taLevel', 1) === 2 ? 2 : 1;
  var playMode = 'ta' + taLevel;
  var cursor = firstUnsolved();
  var P = null, S = null, timerT = 0;

  /* ---------- 数の表示（分数は 縦に） ---------- */
  function numHTML(q) {
    if (q.d === 1) return '<span class="tp-int">' + (q.n < 0 ? '−' + (-q.n) : q.n) + '</span>';
    return '<span class="tp-fracw">' + (q.n < 0 ? '<span class="tp-neg">−</span>' : '') + '<span class="tp-frac" aria-label="' + q.d + '分の' + Math.abs(q.n) + '"><i>' + Math.abs(q.n) + '</i><i>' + q.d + '</i></span></span>';
  }
  function numText(q) { return q.d === 1 ? (q.n < 0 ? '−' + (-q.n) : String(q.n)) : (q.n < 0 ? '−' : '') + Math.abs(q.n) + '/' + q.d; }

  /* ---------- 問題 ---------- */
  function shuffle(a, rnd) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor((rnd || Math.random)() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function newProblem(nums, meta) {
    P = Object.assign({ n: nums.slice() }, meta || {});
    var items = nums.map(function (v, i) { return { id: 'c' + i, v: TP.Q(v), made: false, e: v }; });
    S.items = items; S.hist = []; S.sel = null; S.op = null; S.steps = []; S.usedFrac = false; S.locked = false; S.gaveUp = false;
    S.pt0 = Date.now();
    $('#tp-answer').hidden = true;
    status('', '');
    render();
  }
  function taNext() {
    // 中級：4問に1問くらいは ÷ を使わずに解ける問題（初級の問題）もまぜる（÷ が要るとわからないように）
    var list = POOL[String(taLevel === 2 && Math.random() < 0.25 ? 1 : taLevel)];
    var s;
    do { s = list[Math.floor(Math.random() * list.length)]; } while (S.seenSet[s] && Object.keys(S.seenSet).length < list.length);
    S.seenSet[s] = 1;
    newProblem(shuffle(s.split('').map(Number)), { lv: taLevel });
  }

  function start(mode, idx) {
    playMode = mode;
    S = { mode: mode, idx: idx, t0: Date.now(), solved: 0, passes: 0, seenSet: {}, fracSolved: 0, cleanN: 0, clean: null, over: false };
    G.show('scr-play');
    document.body.setAttribute('data-tp', mode.indexOf('ta') === 0 ? 'ta' : 'one');
    $('#tp-timebar').hidden = mode.indexOf('ta') !== 0;
    $('#tp-give').textContent = mode.indexOf('ta') === 0 ? 'パス' : '降参';
    if (mode.indexOf('ta') === 0) {
      $('#tp-name').textContent = 'タイムアタック';
      $('#tp-sub').textContent = TP.LEVELS[taLevel] + '・2分で何問';
      $('#tp-right-sub').textContent = '0問';
      S.left = C.TIME;
      taNext();
    } else if (mode === 'stage') {
      var p = STAGES[idx];
      $('#tp-name').textContent = '第' + (idx + 1) + '問';
      $('#tp-sub').textContent = '第' + p.ch + '章 ' + CHAPTERS[p.ch - 1].name;
      $('#tp-right-sub').textContent = '★3 ' + C.PAR[p.ch - 1] + '秒';
      newProblem(p.n, { lv: p.lv, ch: p.ch });
    } else {
      var d = daily();
      $('#tp-name').textContent = '今日の1問';
      $('#tp-sub').textContent = HM.shortDate(HM.today()) + '・' + TP.LEVELS[d.lv];
      $('#tp-right-sub').textContent = '★3 ' + C.DAILY_PAR + '秒';
      newProblem(d.n, { lv: d.lv });
    }
    clearInterval(timerT);
    timerT = setInterval(tick, 200);
    tick();
    HM.sound.bgmStart();
  }
  function fmtT(sec) { sec = Math.max(0, sec); return Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60); }
  function elapsed() { return Math.floor(((S.doneAt || Date.now()) - S.t0) / 1000); }
  function tick() {
    if (!S) return;
    if (S.mode.indexOf('ta') === 0) {
      if (S.over) return;
      var left = C.TIME - (Date.now() - S.t0) / 1000;
      S.left = left;
      $('#tp-time').textContent = fmtT(Math.ceil(left));
      $('#tp-timefill').style.transform = 'scaleX(' + Math.max(0, left / C.TIME).toFixed(4) + ')';
      $('#tp-timebar').classList.toggle('low', left <= C.LOW_TIME);
      if (left <= 0) timeUp();
    } else {
      $('#tp-time').textContent = fmtT(elapsed());
    }
  }

  function render() {
    var h = '';
    S.items.forEach(function (it) {
      h += '<button class="tp-card' + (it.made ? ' made' : '') + (S.sel === it.id ? ' sel' : '') + (it.v.d !== 1 ? ' fr' : '') + '" data-id="' + it.id + '" aria-label="' + HM.esc(numText(it.v)) + (S.sel === it.id ? '（選択中）' : '') + '">' +
        numHTML(it.v) + (it.made ? '<small>' + HM.esc(exprText(it.e)) + '</small>' : '') + '</button>';
    });
    $('#tp-cards').innerHTML = h;
    $('#tp-cards').setAttribute('data-n', S.items.length);
    Array.prototype.forEach.call(document.querySelectorAll('.tp-op'), function (b) {
      b.classList.toggle('on', S.op === b.getAttribute('data-op'));
      b.disabled = !S.sel || S.locked;
    });
    $('#tp-steps').innerHTML = S.steps.map(function (s, i) { return '<li><span class="no">' + (i + 1) + '.</span>' + s.html + '</li>'; }).join('');
    $('#tp-undo').disabled = !S.hist.length || S.locked;
    $('#tp-reset').disabled = !S.hist.length || S.locked;
    $('#tp-give').disabled = S.locked;
  }
  function exprText(e) { return typeof e === 'number' ? String(e) : TP.exprStr(e); }
  function status(msg, kind) {
    var el = $('#tp-status');
    el.innerHTML = msg;
    el.className = 'tp-status' + (kind ? ' ' + kind : '');
  }
  function shake() { var b = $('#tp-cards'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }

  /* カードを押す：1枚目を選ぶ → 記号 → 2枚目 で 計算 */
  function tapCard(id) {
    if (!S || S.locked) return '';
    if (S.sel === id) { S.sel = null; S.op = null; HM.sound.play('tap'); render(); return ''; }
    if (!S.sel || !S.op) { S.sel = id; S.op = null; HM.sound.play('pick'); status(S.items.length > 1 ? '記号を選ぶ' : '', ''); render(); return ''; }
    return combine(S.sel, S.op, id);
  }
  function tapOp(op) {
    if (!S || S.locked || !S.sel) return;
    S.op = S.op === op ? null : op;
    HM.sound.play('op');
    status(S.op ? 'もう1枚の数を選ぶ' : '記号を選ぶ', '');
    render();
  }
  function combine(aId, op, bId) {
    var a = S.items.filter(function (x) { return x.id === aId; })[0], b = S.items.filter(function (x) { return x.id === bId; })[0];
    if (!a || !b || a === b) return 'えらべません';
    var v = TP.calc(a.v, op, b.v);
    if (!v) { status('0 では 割れません', 'warn'); HM.sound.play('nope'); shake(); S.op = null; render(); return '0 では割れません'; }
    S.hist.push({ items: S.items.slice(), steps: S.steps.slice(), usedFrac: S.usedFrac });
    var nid = 'm' + (S.hist.length) + '_' + Date.now() % 100000;
    var item = { id: nid, v: v, made: true, e: [a.e, op, b.e] };
    var rest = [];
    S.items.forEach(function (x) { if (x === a) rest.push(item); else if (x !== b) rest.push(x); });
    S.items = rest;
    if (v.d !== 1) S.usedFrac = true;
    S.steps.push({ html: numHTML(a.v) + ' <em>' + TP.OP_CHAR[op] + '</em> ' + numHTML(b.v) + ' <em>=</em> ' + numHTML(v), text: numText(a.v) + ' ' + TP.OP_CHAR[op] + ' ' + numText(b.v) + ' = ' + numText(v) });
    S.sel = S.items.length > 1 ? nid : null; S.op = null;
    HM.sound.play('make');
    if (S.items.length === 1) {
      if (TP.eq(v, 10)) { solved(); return ''; }
      status('10 になりません（' + HM.esc(numText(v)) + '）　1手戻すで 戻せます', 'ng');
      HM.sound.play('nope'); shake();
    } else status(v.d !== 1 ? '分数のまま 続けられます' : '', '');
    render();
    return '';
  }
  function undo() {
    if (!S || S.locked || !S.hist.length) return;
    var h = S.hist.pop();
    S.items = h.items; S.steps = h.steps; S.usedFrac = h.usedFrac; S.sel = null; S.op = null;
    HM.sound.play('back'); status('1手戻しました', ''); render();
  }
  function reset() {
    if (!S || S.locked || !S.hist.length) return;
    var h = S.hist[0];
    S.hist = [];
    S.items = h.items; S.steps = []; S.usedFrac = false; S.sel = null; S.op = null;
    HM.sound.play('back'); status('最初に戻しました', ''); render();
  }

  /* ---------- きれいな式（表示だけ。点数・★・記録には入れない） ----------
     きれいな式 ＝ できた式に かっこが いらない かつ 途中で 分数を 通らない。
     記号が ぜんぶ ちがう（同じ記号を 2回 使わない）なら ひとこと 足す。 */
  function cleanInfo(e, usedFrac) {
    var ops = [];
    (function walk(x) { if (typeof x === 'number') return; walk(x[0]); ops.push(x[1]); walk(x[2]); })(e);
    var expr = exprText(e), noParen = expr.indexOf('(') < 0, noFrac = !usedFrac;
    var distinct = ops.length > 1 && ops.filter(function (o, i) { return ops.indexOf(o) === i; }).length === ops.length;
    var why = [];
    if (noParen) why.push('かっこなし');
    if (noFrac) why.push('分数なし');
    if (distinct) why.push('記号が ぜんぶ ちがう');
    return { ok: noParen && noFrac, noParen: noParen, noFrac: noFrac, distinct: distinct, why: why, expr: expr };
  }
  function cleanHTML(c, n) {
    return '<div class="tp-clean" id="res-clean"><span class="tp-clean-b"><i aria-hidden="true">✦</i>きれいな式' + (n ? ' ' + n + '問' : '') + '</span>' +
      (c ? '<span class="tp-clean-eq">' + HM.esc(c.expr) + ' = 10</span><small>' + HM.esc(c.why.join('・')) + '</small>' : '<small>かっこなし・分数なしで 作れた問題</small>') + '</div>';
  }
  function cleanSound() { setTimeout(function () { if (document.getElementById('res-clean')) HM.sound.play('clean'); }, 380); }

  function solved() {
    S.locked = true;
    if (S.items.length === 1) {
      S.clean = cleanInfo(S.items[0].e, S.usedFrac);
      if (S.clean.ok && !S.gaveUp) S.cleanN++;
    }
    var t = Math.round((Date.now() - S.pt0) / 1000);
    HM.store.addStat(GID, 'made', 1);
    if (S.usedFrac) { HM.store.addStat(GID, 'fracMade', 1); S.fracSolved++; }
    HM.sound.play('solve');
    HM.vibrate([12, 30, 18]);
    render();
    $('#tp-cards').classList.add('done');
    status('10 ができました' + (S.usedFrac ? '（分数を通って）' : ''), 'ok');
    if (S.mode.indexOf('ta') === 0) {
      S.solved++;
      $('#tp-right-sub').textContent = S.solved + '問';
      setTimeout(function () { if (S && !S.over) { $('#tp-cards').classList.remove('done'); taNext(); } }, C.NEXT_WAIT);
    } else {
      S.doneAt = Date.now();
      clearInterval(timerT); tick();
      setTimeout(function () { finishOne(t); }, C.CLEAR_WAIT);
    }
  }

  /* 降参（パス）：答えの例を出す */
  function giveUp() {
    if (!S || S.locked) return;
    var ans = TP.answer(P.n);
    HM.sound.play('give');
    S.passes++;
    HM.store.addStat(GID, 'giveups', 1);
    var box = $('#tp-answer');
    box.innerHTML = '<div class="tp-ans-in"><h3>答えの例</h3><p class="tp-ans-eq">' + HM.esc(ans || '—') + ' = 10</p>' +
      (S.mode.indexOf('ta') === 0 ? '<p class="muted">次の問題へ…</p>' :
        '<div class="tp-ans-btns"><button class="btn" id="tp-ans-retry">もう一度 考える</button><button class="btn primary" id="tp-ans-next">' + (S.mode === 'stage' ? '次の問題' : 'タイトルへ') + '</button></div>');
    box.hidden = false;
    if (S.mode.indexOf('ta') === 0) {
      S.locked = true; render();
      setTimeout(function () { if (S && !S.over) { box.hidden = true; taNext(); } }, C.PASS_SHOW);
      return;
    }
    S.gaveUp = true;
    if (S.mode === 'stage') setProg(S.idx, 'g');
    S.locked = true; render();
    $('#tp-ans-retry').addEventListener('click', function () {
      box.hidden = true; newProblem(P.n, P); S.gaveUp = true; // 降参のあとは ★1
    });
    $('#tp-ans-next').addEventListener('click', function () {
      var mode = S.mode, idx = S.idx;
      box.hidden = true; clearInterval(timerT); HM.sound.bgmStop(); S = null;
      if (mode === 'stage') { cursor = idx + 1 < STAGES.length ? idx + 1 : 0; startStage(cursor); }
      else { G.paintReady(); G.show('scr-ready'); }
    });
  }

  function timeUp() {
    S.over = true; S.locked = true;
    clearInterval(timerT);
    HM.sound.play('end');
    status('時間です', 'warn');
    render();
    setTimeout(finishTA, 700);
  }
  function finishTA() {
    HM.sound.bgmStop();
    var mode = S.mode, n = S.solved, passes = S.passes, fr = S.fracSolved, cn = S.cleanN;
    HM.store.addStat(GID, 'taPlays', 1);
    S = null;
    var rec = { score: n, passes: passes, lv: taLevel, frac: fr };
    G.finish({
      rec: rec, mode: mode,
      subHTML: '<div class="tp-sub2">タイムアタック ' + TP.LEVELS[taLevel] + '・2分</div>' + (cn ? cleanHTML(null, cn) : ''),
      stats: [[n + '<small>問</small>', '作った10', 'res-made'], [passes + '<small>回</small>', 'パス', 'res-pass'],
        [n ? (C.TIME / n).toFixed(1) + '<small>秒</small>' : '—', '1問あたり', 'res-pace']],
      shareLines: ['2分で ' + n + '問' + (passes ? '（パス' + passes + '）' : '')],
      cardLines: ['タイムアタック ' + TP.LEVELS[taLevel] + '・2分で ' + n + '問', 'パス ' + passes + '回' + (n ? '・1問あたり ' + (C.TIME / n).toFixed(1) + '秒' : '')].concat(cn ? ['✦ きれいな式 ' + cn + '問（かっこなし・分数なし）'] : []).concat(fr ? ['分数を通って 10：' + fr + '問'] : []),
      notes: fr ? ['分数を通って 10 を作った問題：' + fr + '問'] : [],
      afterShow: cn ? cleanSound : null
    });
  }
  function finishOne(t) {
    if (!S) return;
    HM.sound.bgmStop();
    var mode = S.mode, idx = S.idx, total = elapsed();
    var gave = S.gaveUp, usedFrac = S.usedFrac, clean = !gave && S.clean && S.clean.ok ? S.clean : null;
    var par = mode === 'stage' ? C.PAR[P.ch - 1] : C.DAILY_PAR;
    var st = gave ? 1 : stars(par, total);
    var prev = mode === 'stage' ? starOf(idx) : 0, improved = false;
    if (mode === 'stage') improved = setProg(idx, st);
    if (mode === 'daily' && HM.store.getExtra(GID, 'dailyDone', '') !== HM.today()) { HM.store.setExtra(GID, 'dailyDone', HM.today()); HM.store.addStat(GID, 'dailyCount', 1); }
    if (P.lv === 3 && !gave) HM.store.addStat(GID, 'hardOK', 1);
    var steps = S.steps.map(function (s, i) { return '<li><span class="no">' + (i + 1) + '.</span>' + s.html + '</li>'; }).join('');
    var stepsText = S.steps.map(function (s) { return s.text; });
    var nums = P.n.slice(), lv = P.lv, ch = P.ch;
    S = null;
    cursor = mode === 'stage' ? (idx + 1 < STAGES.length ? idx + 1 : firstUnsolved()) : firstUnsolved();
    var starHTML = '<div class="tp-stars" id="res-stars" aria-label="★' + st + '">' + [1, 2, 3].map(function (k) { return '<span class="' + (k <= st ? 'on' : '') + '">' + (k <= st ? '★' : '☆') + '</span>'; }).join('') + '</div>';
    var notes = [];
    if (gave) notes.push('答えを見たあとに解いたので ★1');
    if (mode === 'stage' && prev && !improved) notes.push('この問題の記録：★' + prev + '（更新なし）');
    if (mode === 'stage' && prev && improved) notes.push('★' + prev + ' → ★' + st + ' に更新');
    if (mode === 'stage' && ch && chapterDone(ch) && !prev && ch < 4) notes.push('第' + ch + '章 修了。次は 第' + (ch + 1) + '章「' + CHAPTERS[ch].name + '」');
    var extra = '<div class="panel tp-res"><h3>' + (mode === 'daily' ? '今日の1問（' + HM.shortDate(HM.today()) + '）' : '第' + (idx + 1) + '問') + '・' + nums.join(' ') + '・' + TP.LEVELS[lv] + '</h3><ol class="tp-steps big">' + steps + '</ol></div>';
    G.finish({
      rec: { score: st, time: total, lv: lv, stage: mode === 'stage' ? idx + 1 : 0, frac: usedFrac ? 1 : 0, gave: gave ? 1 : 0 }, mode: mode,
      subHTML: '<div class="tp-sub2">' + fmtT(total) + (usedFrac ? '・分数を通って' : '') + '</div>' + (clean ? cleanHTML(clean) : ''),
      extraHTML: extra,
      stats: [[fmtT(total), 'タイム', 'res-time'], [TP.LEVELS[lv], 'むずかしさ', 'res-lv'],
        [mode === 'stage' ? clearedCount() + '<small>/' + STAGES.length + '</small>' : HM.store.stat(GID, 'dailyCount') + '<small>回</small>', mode === 'stage' ? '難問集' : '今日の1問 通算', 'res-prog']],
      notes: notes,
      shareLines: [(mode === 'daily' ? '今日の1問（' + HM.today() + '）' : '難問集 第' + (idx + 1) + '問') + ' ' + '★★★'.slice(0, st) + '☆☆☆'.slice(0, 3 - st) + '　' + fmtT(total)],
      cardScore: fmtT(total), cardUnit: '', cardStars: st, cardStarMax: 3,
      cardLines: [(mode === 'daily' ? '今日の1問' : '難問集 第' + (idx + 1) + '問') + '・' + nums.join(' ') + '・' + TP.LEVELS[lv]].concat(clean ? ['✦ きれいな式 ' + clean.expr + ' = 10（' + clean.why.join('・') + '）'] : []).concat(stepsText.slice(0, 3)).concat(gave ? ['答えを見たあとに解いた'] : []),
      afterShow: function () {
        if (clean) cleanSound();
        var cmp = $('#res-cmp'); if (cmp) cmp.hidden = true;
        $('#res-num').innerHTML = starHTML;
        $('#again').textContent = mode === 'stage' ? '次の問題（第' + (cursor + 1) + '問）' : 'タイムアタック';
      }
    });
  }

  function quit() {
    if (!S) return;
    HM.sound.play('tap');
    clearInterval(timerT);
    HM.sound.bgmStop();
    S = null;
    $('#tp-answer').hidden = true;
    G.paintReady();
    G.show('scr-ready');
  }

  $('#tp-cards').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.tp-card');
    if (b) tapCard(b.getAttribute('data-id'));
  });
  $('#tp-ops').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.tp-op');
    if (b && !b.disabled) tapOp(b.getAttribute('data-op'));
  });
  $('#tp-undo').addEventListener('click', undo);
  $('#tp-reset').addEventListener('click', reset);
  $('#tp-give').addEventListener('click', giveUp);
  $('#quit').addEventListener('click', quit);

  /* ---------- 難問集の一覧 ---------- */
  function stageListHTML() {
    var h = '', ps = progStr();
    CHAPTERS.forEach(function (ch) {
      var r = chapterRange(ch.no);
      if (r[0] < 0) return;
      var n = 0, st = 0;
      for (var i = r[0]; i <= r[1]; i++) { if (starOf(i)) n++; st += starOf(i); }
      h += '<div class="panel st-chap"><h3>第' + ch.no + '章　' + ch.name + '<span>' + n + '/' + (r[1] - r[0] + 1) + '問・★' + st + '</span></h3><div class="st-grid">';
      for (var j = r[0]; j <= r[1]; j++) {
        var s = starOf(j);
        h += '<button class="st-btn' + (s ? ' done s' + s : '') + (j === cursor ? ' cur' : '') + '" data-stage="' + j + '">' +
          '<b>' + (j + 1) + '</b><small>' + (s ? '★★★'.slice(0, s) : ps[j] === 'g' ? '降参' : '未') + '</small></button>';
      }
      h += '</div></div>';
    });
    return h;
  }
  function openStages() {
    HM.sound.play('tap');
    $('#stages-body').innerHTML = stageListHTML();
    HM.openModal('stages');
    var cur = document.querySelector('#stages .st-btn.cur');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'center' });
  }
  function startStage(i) {
    if (!STAGES[i]) i = 0;
    cursor = i;
    start('stage', i);
  }
  /* 今日の1問：難問集の問題から 日付で選ぶ（同じ日は どの端末でも 同じ・並びも同じ） */
  function daily(d) {
    d = d || HM.today();
    var h = HM.hash('ten-puzzle:' + d);
    var p = STAGES[h % STAGES.length];
    return { n: shuffle(p.n, HM.rng(h)), lv: p.lv };
  }
  function startDaily() { HM.sound.play('tap'); start('daily', -1); }
  function startTA(lv) {
    taLevel = lv === 2 ? 2 : 1;
    HM.store.setExtra(GID, 'taLevel', taLevel);
    start('ta' + taLevel, -1);
  }

  function heroHTML() {
    return '<div class="tp-hero"><div class="tp-hero-cards">' + [1, 1, 5, 8].map(function (n) { return '<span class="tp-card mini">' + n + '</span>'; }).join('') +
      '</div><div class="tp-hero-eq">8 ÷ (1 − 1/5) = <b>10</b></div></div>';
  }

  function recordsExtra() {
    var st = function (k) { return HM.store.stat(GID, k); };
    var row = function (a, b, u) { return '<tr><th>' + a + '</th><td>' + b + (u ? '<small>' + u + '</small>' : '') + '</td></tr>'; };
    var chap = CHAPTERS.map(function (ch) {
      var r = chapterRange(ch.no), n = 0;
      for (var i = r[0]; i <= r[1]; i++) if (starOf(i)) n++;
      return row('第' + ch.no + '章 ' + ch.name, n + '/' + (r[1] - r[0] + 1), '問');
    }).join('');
    return '<div class="panel" id="tp-stats"><h3>進み具合と統計</h3><table class="stat-table">' +
      row('作った10 通算', st('made'), '回') +
      row('分数を通って 作った', st('fracMade'), '回') +
      row('降参・パス', st('giveups'), '回') +
      row('難問集', clearedCount() + '/' + STAGES.length, '問') + chap +
      row('★の合計（難問集）', starTotal() + '/' + STAGES.length * 3, '') +
      row('今日の1問 通算', st('dailyCount'), '回') +
      '</table></div>';
  }

  /* ---------- お手本（1 1 9 9） ---------- */
  function tutorial(G2, stage) {
    var items = [[1, 1], [1, 1], [9, 1], [9, 1]];
    function draw(list, sel, op) {
      stage.innerHTML = '<div class="tut-tp"><div class="tp-goal small"><span>4つの数で</span><b>10</b><span>を作る</span></div><div class="tp-cards" data-n="' + list.length + '">' +
        list.map(function (q, i) { return '<span class="tp-card' + (q[2] ? ' made' : '') + (sel === i ? ' sel' : '') + '" data-i="' + i + '">' + numHTML(TP.Q(q[0], q[1])) + '</span>'; }).join('') +
        '</div><div class="tp-ops">' + ['+', '-', '*', '/'].map(function (o) { return '<span class="tp-op' + (op === o ? ' on' : '') + '" data-op="' + o + '">' + TP.OP_CHAR[o] + '</span>'; }).join('') + '</div></div>';
      stage.appendChild(hand);
    }
    var hand = G2.tutHand();
    draw(items);
    G2.tutCap('<em>2つの数</em>と <em>記号</em>を選ぶと、1つの数になる');
    function el(sel) { return stage.querySelector(sel); }
    var seq = [
      [900, function () { G2.handTo(hand, el('[data-i="1"]')); }],
      [1500, function () { G2.tap(hand); draw(items, 1); HM.sound.play('pick'); }],
      [2200, function () { G2.handTo(hand, el('[data-op="/"]')); }],
      [2800, function () { G2.tap(hand); draw(items, 1, '/'); HM.sound.play('op'); }],
      [3500, function () { G2.handTo(hand, el('[data-i="2"]')); }],
      [4100, function () { G2.tap(hand); items = [[1, 1], [1, 9, 1], [9, 1]]; draw(items, 1); HM.sound.play('make'); G2.tutCap('1 ÷ 9 ＝ <em>1/9</em>。分数のまま 正確に計算'); }],
      [5600, function () { G2.handTo(hand, el('[data-op="+"]')); }],
      [6200, function () { G2.tap(hand); draw(items, 1, '+'); }],
      [6800, function () { G2.handTo(hand, el('[data-i="0"]')); }],
      [7400, function () { G2.tap(hand); items = [[10, 9, 1], [9, 1]]; draw(items, 0); HM.sound.play('make'); G2.tutCap('1/9 ＋ 1 ＝ <em>10/9</em>'); }],
      [8800, function () { G2.handTo(hand, el('[data-op="*"]')); }],
      [9400, function () { G2.tap(hand); draw(items, 0, '*'); }],
      [10000, function () { G2.handTo(hand, el('[data-i="1"]')); }],
      [10600, function () { G2.tap(hand); items = [[10, 1, 1]]; draw(items); HM.sound.play('solve'); G2.tutCap('10/9 × 9 ＝ <em>10</em>　完成。1手戻す・降参（答えの例）もあり'); G2.tutDone(); }]
    ];
    seq.forEach(function (s) { G2.tutAt(s[0], s[1]); });
  }

  /* ---------- 外まわり ---------- */
  var MODES = [{ id: 'ta1', label: 'タイムアタック初級', unit: '問' }, { id: 'ta2', label: 'タイムアタック中級', unit: '問' },
    { id: 'stage', label: '難問集', unit: '★' }, { id: 'daily', label: '今日の1問', unit: '★' }];
  var G = HM.shell({
    id: GID, tag: 'MAKE TEN', title: 'メイクテン', unit: '問',
    modes: MODES,
    mode: function () { return playMode; },
    catch: '4つの数と ＋−×÷ で、10 を作る',
    kyuTut: '4つの 数を くみあわせて、10 を 作ろう',
    kyuResult: function (r) { return r.rec.score > 0 ? 'おつかれさま！ 10 が 作れたね' : 'おつかれさま！ つぎは 1問 めざそう'; },
    hero: heroHTML(),
    startLabel: 'タイムアタック',
    readyExtra: '<div class="tp-level" role="radiogroup" aria-label="タイムアタックの むずかしさ">' +
      '<button class="tp-lv" data-lv="1" role="radio">初級<small>＋−×</small></button>' +
      '<button class="tp-lv" data-lv="2" role="radio">中級<small>＋−×÷</small></button></div>' +
      '<div class="tp-ready-btns"><button class="btn" id="open-daily"><b>今日の1問</b><small id="daily-sub"></small></button>' +
      '<button class="btn" id="open-stages"><b>難問集</b><small id="stages-sub"></small></button></div>',
    onPaintReady: function () {
      Array.prototype.forEach.call(document.querySelectorAll('.tp-lv'), function (b) {
        var on = +b.getAttribute('data-lv') === taLevel;
        b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      var st = HM.store.modeStats(GID, 'ta' + taLevel);
      $('#start').innerHTML = 'タイムアタック<small class="start-sub">' + TP.LEVELS[taLevel] + '・2分で何問</small>';
      $('#best-label').innerHTML = '<span>' + TP.LEVELS[taLevel] + '・ベスト</span><b>' + (st.best === null ? '—' : st.best + '<small>問</small>') + '</b>';
      $('#last-label').innerHTML = '<span>難問集</span><b>' + clearedCount() + '<small>/' + STAGES.length + '</small></b>';
      var dd = HM.store.getExtra(GID, 'dailyDone', '') === HM.today();
      $('#plays-label').innerHTML = '<span>今日の1問</span><b>' + (dd ? '済' : '未') + '<small>' + HM.shortDate(HM.today()) + '</small></b>';
      $('#daily-sub').textContent = dd ? '解いた（もう一度）' : HM.shortDate(HM.today()) + '・毎日かわる';
      $('#stages-sub').textContent = CHAPTERS.length + '章・' + STAGES.length + '問（上級 ' + hardSolved() + '/' + (chapterRange(4)[1] - chapterRange(4)[0] + 1) + '）';
    },
    recordsExtra: recordsExtra,
    tutorial: tutorial,
    onStart: function () {
      if (playMode === 'stage' && document.querySelector('#scr-result:not([hidden])')) { startStage(cursor); return; }
      startTA(taLevel);
    },
    badgeOK: function (id, rec, plays, r) {
      var m = r.mode;
      var ta = m === 'ta1' || m === 'ta2';
      switch (id) {
        case 'first': return HM.store.stat(GID, 'made') >= 1;
        case 'ta10': return ta && rec.score >= 10;
        case 'ta20': return ta && rec.score >= 20;
        case 'mid10': return m === 'ta2' && rec.score >= 10;
        case 'frac': return HM.store.stat(GID, 'fracMade') >= 1;
        case 'hard1': return HM.store.stat(GID, 'hardOK') >= 1;
        case 'hardAll': return chapterDone(4);
        case 'ch1': return chapterDone(1);
        case 'ch2': return chapterDone(2);
        case 'ch3': return chapterDone(3);
        case 'daily1': return HM.store.stat(GID, 'dailyCount') >= 1;
        case 'daily7': return HM.store.stat(GID, 'dailyCount') >= 7;
      }
      return false;
    }
  });
  $('#modals').insertAdjacentHTML('beforeend', '<div class="modal" id="stages" hidden role="dialog" aria-modal="true" aria-labelledby="stages-title"><div class="sheet"><h2 id="stages-title">難問集</h2><p class="muted">どこからでも挑戦できます。降参すると 答えの例が出ます。</p><div id="stages-body"></div><button class="btn wide" data-close>閉じる</button></div></div>');
  $('#stages').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.st-btn');
    if (!b || b.disabled) return;
    HM.closeModal('stages');
    if (!HM.store.tutorialSeen(GID)) HM.store.setTutorialSeen(GID, true);
    HM.sound.play('tap');
    startStage(+b.getAttribute('data-stage'));
  });
  var ra = document.querySelector('.ready-actions'), lv = document.querySelector('.tp-level'), rb = document.querySelector('.tp-ready-btns');
  if (ra && lv) ra.parentNode.insertBefore(lv, ra);
  if (ra && rb) ra.parentNode.insertBefore(rb, ra.nextSibling);
  $('.tp-level').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.tp-lv');
    if (!b) return;
    taLevel = +b.getAttribute('data-lv') === 2 ? 2 : 1;
    playMode = 'ta' + taLevel;
    HM.store.setExtra(GID, 'taLevel', taLevel);
    HM.sound.play('tap');
    G.paintReady();
  });
  $('#open-stages').addEventListener('click', openStages);
  $('#open-daily').addEventListener('click', startDaily);
  // タイトルの「タイムアタック」は いつも タイムアタック
  $('#start').addEventListener('click', function () { playMode = 'ta' + taLevel; }, true);

  HM.sound.addSE({
    pick: function (t, a, tone) { tone(700, t, 0.05, 'sine', 0.06); },
    op: function (t, a, tone) { tone(980, t, 0.05, 'triangle', 0.05); },
    make: function (t, a, tone, noise) { tone(520, t, 0.08, 'triangle', 0.1, null, 780); noise(t, 0.03, 0.05, 2400, 1); },
    back: function (t, a, tone) { tone(440, t, 0.07, 'sine', 0.07, null, 330); },
    nope: function (t, a, tone) { tone(180, t, 0.12, 'square', 0.04); },
    give: function (t, a, tone) { tone(392, t, 0.12, 'sine', 0.06); tone(330, t + 0.1, 0.16, 'sine', 0.05); },
    end: function (t, a, tone) { tone(660, t, 0.2, 'triangle', 0.09); tone(440, t + 0.18, 0.3, 'triangle', 0.08); },
    solve: function (t, a, tone) { [587.33, 739.99, 880].forEach(function (f, i) { tone(f, t + i * 0.06, 0.24, 'triangle', 0.09); }); },
    clean: function (t, a, tone) { tone(1318.5, t, 0.09, 'sine', 0.06); tone(1760, t + 0.08, 0.16, 'sine', 0.05); tone(2093, t + 0.17, 0.22, 'sine', 0.035); }
  });
  HM.sound.setBgm({ bpm: 84, vol: 0.015, chords: [[196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [196.0, 246.94, 293.66]], pattern: [0, 2, 1, 2, 0, 1, 2, 1] });

  /* ---------- テスト用の窓口（遊びには使わない） ---------- */
  window.__tp = {
    G: G, C: C, STAGES: STAGES, POOL: POOL,
    state: function () {
      if (!S) return null;
      return { mode: S.mode, nums: P.n.slice(), items: S.items.map(function (x) { return { id: x.id, v: TP.str(x.v), made: x.made }; }), sel: S.sel, op: S.op,
        steps: S.steps.map(function (s) { return s.text; }), solved: S.solved, passes: S.passes, locked: S.locked, usedFrac: S.usedFrac, hist: S.hist.length, idx: S.idx, lv: P.lv, left: S.left };
    },
    /* 値で カードを選んで 計算（テスト用） */
    op: function (a, op, b) {
      function find(v, not) { for (var i = 0; i < S.items.length; i++) if (TP.str(S.items[i].v) === String(v) && S.items[i].id !== not) return S.items[i].id; return null; }
      var ia = find(a), ib = find(b, ia);
      if (!ia || !ib) return 'なし';
      S.sel = null; S.op = null;
      tapCard(ia); tapOp(op);
      var r = tapCard(ib);
      return r || '';
    },
    /* 解き方（手順）：最初の1つ */
    plan: function () { return TP.search(P.n, {}, 1).found[0]; },
    clean: function () { return S && S.clean ? S.clean : null; }, cleanInfo: cleanInfo,
    startStage: startStage, startDaily: startDaily, startTA: startTA, daily: daily,
    setT0: function (sec) { if (S) { S.t0 = Date.now() - sec * 1000; S.pt0 = S.t0; } }, stars: stars, progStr: progStr
  };
  G.firstTutorial();
})();
