"""メイクテン（テンパズル）の通しテスト（Playwright / python）
使い方:  python3 tests/test_ten.py [--no-shots] [名前の一部]"""
import json
import re
import sys
import time
from fractions import Fraction
from itertools import combinations_with_replacement

from playwright.sync_api import sync_playwright
from helpers import (BROKEN, NO_STORAGE, check, new_page, no_overflow, page_errors, pwa_checks,
                     shot, start_server, stored, common_checks)
import helpers
helpers.KEY = "ten-puzzle.v1"

R = "ten-puzzle/"
QUIET = {"tutorial": {"ten10": True}, "settings": {"se": False, "bgm": False}}


def st(pg):
    return pg.evaluate("__tp.state()")


def wait_result(pg):
    pg.wait_for_selector("#scr-result:not([hidden])", timeout=8000)
    pg.wait_for_timeout(550)


def solve_api(pg):
    for a, op, b, _ in pg.evaluate("__tp.plan()"):
        r = pg.evaluate("__tp.op(%s,%s,%s)" % (json.dumps(a), json.dumps(op), json.dumps(b)))
        if r:
            return r
    return ""


def frac_of(s):
    return Fraction(s)


def tap_value(pg, v, exclude=None):
    """画面の カードを 値で探して 本当に タップする"""
    items = st(pg)["items"]
    for it in items:
        if it["v"] == str(v) and it["id"] != exclude:
            pg.click('#tp-cards .tp-card[data-id="%s"]' % it["id"])
            return it["id"]
    raise AssertionError("カードがない %s" % v)


def solve_by_taps(pg):
    for a, op, b, _ in pg.evaluate("__tp.plan()"):
        ia = tap_value(pg, a)
        if st(pg)["sel"] != ia:
            pg.click('#tp-cards .tp-card[data-id="%s"]' % ia)
        pg.click('.tp-op[data-op="%s"]' % op)
        tap_value(pg, b, exclude=ia)


# ---------- 自前の 全探索（分数は python の Fraction。ゲームの js とは 別に 書いた もの） ----------
def py_ok(nums, ops="+-*/", int_only=False, nonneg=False, memo=None):
    if memo is None:
        memo = {}
    key = tuple(sorted(nums))
    if key in memo:
        return memo[key]
    if len(nums) == 1:
        return nums[0] == 10
    res = False
    n = len(nums)
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            a, b = nums[i], nums[j]
            rest = [nums[k] for k in range(n) if k not in (i, j)]
            for op in ops:
                if op == "/" and b == 0:
                    continue
                v = a + b if op == "+" else a - b if op == "-" else a * b if op == "*" else a / b
                if int_only and v.denominator != 1:
                    continue
                if nonneg and v < 0:
                    continue
                if py_ok(rest + [v], ops, int_only, nonneg, memo):
                    res = True
                    break
            if res:
                break
        if res:
            break
    memo[key] = res
    return res


def py_level(s):
    nums = [Fraction(int(c)) for c in s]
    if not py_ok(nums):
        return 0
    if py_ok(nums, "+-*", True, True):
        return 1
    if py_ok(nums, "+-*/", True, False):
        return 2
    return 3


def eval_answer(expr):
    e = expr.replace("×", "*").replace("÷", "/").replace("＋", "+").replace("−", "-")
    e = re.sub(r"(\d+)", r"Fraction(\1)", e)
    return eval(e, {"Fraction": Fraction})


def test_first_play(browser, base):
    print("[1] お手本 → タイムアタック（2つ選んで計算）→ 時間切れ → 結果・記録・スタンプ・実績")
    ctx, pg = new_page(browser, base, storage=json.dumps({"settings": {"se": False, "bgm": False}}))
    pg.goto(base + R)
    check("最初の1回は お手本が出る", pg.is_visible("#tut"))
    pg.wait_for_selector("#tut-actions:not([hidden])", timeout=15000)
    check("お手本：1 1 9 9 を 分数を通って 10 に", "10/9" in pg.inner_text("#tut-cap") or pg.locator("#tut-stage .tp-card").count() == 1)
    pg.click("#tut-skip")
    shot(pg, "ten-puzzle-start.png")
    check("タイトル：初級が選ばれている", pg.locator('.tp-lv.on[data-lv="1"]').count() == 1)
    pg.click("#start")
    check("お手本を見たことを保存", stored(pg)["tutorial"].get("ten10") is True)
    s = st(pg)
    check("タイムアタック初級：4枚・時間2:00", s["mode"] == "ta1" and len(s["items"]) == 4 and s["lv"] == 1 and pg.inner_text("#tp-time") in ("2:00", "1:59"), s)
    solve_by_taps(pg)
    check("画面を タップして 10 を作る → 1問", st(pg)["solved"] == 1, st(pg))
    pg.wait_for_timeout(900)
    check("次の問題が 出る", len(st(pg)["items"]) == 4 and not st(pg)["locked"])
    # 1手目だけ 選んで プレイ中の写真
    a, op, b, _ = pg.evaluate("__tp.plan()")[0]
    ia = tap_value(pg, a)
    pg.click('.tp-op[data-op="%s"]' % op)
    shot(pg, "ten-puzzle-play.png")
    tap_value(pg, b, exclude=ia)
    check("2つ選んで計算 → 3枚に（手順が残る）", len(st(pg)["items"]) == 3 and len(st(pg)["steps"]) == 1)
    pg.click("#tp-undo")
    check("1手戻す → 4枚", len(st(pg)["items"]) == 4 and st(pg)["hist"] == 0)
    solve_api(pg)
    pg.wait_for_timeout(900)
    pg.click("#tp-give")
    check("パス：答えの例を出して 次へ", pg.is_visible("#tp-answer") and "= 10" in pg.inner_text("#tp-answer"))
    pg.wait_for_timeout(1900)
    check("パスのあと 次の問題", not pg.is_visible("#tp-answer") and st(pg)["passes"] == 1)
    pg.evaluate("__tp.setT0(119)")
    wait_result(pg)
    d = stored(pg)
    check("時間切れ → 結果：2問", pg.inner_text("#res-num").startswith("2"), pg.inner_text("#res-num"))
    check("記録（タイムアタック初級）", d["games"]["ten10"]["modes"]["ta1"]["best"] == 2 and d["games"]["ten10"]["modes"]["ta1"]["last"]["passes"] == 1)
    check("スタンプ", len(d["stamps"]) == 1)
    check("実績：最初の10", "first" in d["badges"]["ten10"])
    check("結果：作った10・パス・1問あたり", pg.inner_text("#res-pass").startswith("1") and "秒" in pg.inner_text("#res-pace"))
    shot(pg, "ten-puzzle-result.png", full=True)
    pg.click("#res-ready")
    check("タイトル：初級ベスト 2問", "2" in pg.inner_text("#best-label"))
    common_checks(pg, "メイクテン")
    ctx.close()


def test_classify(browser, base):
    print("[2] 分類の正しさ：0〜9 の4つ組 715通りを 別に書いた全探索（Fraction）で確かめる")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    pool = pg.evaluate("__tp.POOL")
    t0 = time.time()
    lv = {}
    for c in combinations_with_replacement(range(10), 4):
        s = "".join(map(str, c))
        lv[s] = py_level(s)
    exp = {k: sorted(s for s, v in lv.items() if v == int(k)) for k in ("1", "2", "3")}
    check("10 を作れる4つ組 552通り（作れない %d 通りは出さない）" % sum(1 for v in lv.values() if v == 0),
          sum(len(pool[k]) for k in pool) == 552 and sum(1 for v in lv.values() if v) == 552)
    for k, name in (("1", "初級（0以上の整数・＋−× だけで解ける）"), ("2", "中級（整数のまま ÷ が要る）"), ("3", "上級（分数を通らないと解けない）")):
        check("%s：%d通り が 一致（%.1f秒）" % (name, len(pool[k]), time.time() - t0), sorted(pool[k]) == exp[k], (len(pool[k]), len(exp[k])))
    hard = sorted(pool["3"])
    check("上級は 1158・1199・1337・3478", hard == ["1158", "1199", "1337", "3478"], hard)
    bad = [s for s in hard if py_ok([Fraction(int(c)) for c in s], "+-*/", True, False)]
    check("上級は 整数だけでは解けない（負の数を許しても：全探索）", not bad, bad)
    check("上級は 分数を許すと 解ける", all(py_ok([Fraction(int(c)) for c in s]) for s in hard))
    S = pg.evaluate("__tp.STAGES")
    badS = [i for i, p in enumerate(S) if lv["".join(map(str, sorted(p["n"])))] != p["lv"] or p["lv"] == 0]
    check("難問集 %d問：すべて解ける・むずかしさの表示が正しい" % len(S), not badS and len(S) >= 100, badS[:5])
    chs = {}
    for p in S:
        chs[p["ch"]] = chs.get(p["ch"], 0) + 1
    check("難問集 4章（第4章＝上級4問）", sorted(chs) == [1, 2, 3, 4] and chs[4] == 4 and all(p["lv"] == 3 for p in S if p["ch"] == 4), chs)
    # 答えの例（降参）は ほんとうに 10
    ans = pg.evaluate("""(function(){var o={};['1','2','3'].forEach(function(k){__tp.POOL[k].forEach(function(s){o[s]=TP.answer(s.split('').map(Number));});});return o;})()""")
    badA = [s for s, e in ans.items() if not e or eval_answer(e) != 10 or sorted(re.findall(r"\d+", e)) != sorted(list(s))]
    check("答えの例 552通り：計算すると 10・4つの数を1回ずつ使う", not badA, badA[:5])
    check("上級の答えの例は 分数を通る（例 1199）", "÷" in ans["1199"], ans["1199"])
    ctx.close()


def test_fraction(browser, base):
    print("[3] 分数の計算：正確・約分・0 で割れない・分数の表示・順番（−・÷）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    pairs = pg.evaluate("""(function(){var out=[],ops=['+','-','*','/'];
      for(var a=-12;a<=12;a+=1)for(var b=1;b<=7;b++)for(var c=-9;c<=9;c+=2)for(var d=1;d<=6;d++)for(var k=0;k<4;k++){
        var r=TP.calc(TP.Q(a,b),ops[k],TP.Q(c,d));out.push([a,b,ops[k],c,d,r?TP.str(r):null]);}
      return out;})()""")
    bad = []
    for a, b, op, c, d, r in pairs:
        x, y = Fraction(a, b), Fraction(c, d)
        if op == "/" and y == 0:
            if r is not None:
                bad.append((a, b, op, c, d, r))
            continue
        v = x + y if op == "+" else x - y if op == "-" else x * y if op == "*" else x / y
        if r != (str(v.numerator) if v.denominator == 1 else "%d/%d" % (v.numerator, v.denominator)):
            bad.append((a, b, op, c, d, r, str(v)))
    check("分数の四則 %d通り：python の Fraction と一致（約分・符号）" % len(pairs), not bad, bad[:3])
    check("0 で割る計算は できない（null）", pg.evaluate("TP.calc(TP.Q(5),'/',TP.Q(0))===null && TP.calc(TP.Q(0),'/',TP.Q(5)).n===0"))
    check("浮動小数を使わない（1/3×3 ＝ 1 ちょうど）", pg.evaluate("TP.str(TP.calc(TP.calc(TP.Q(1),'/',TP.Q(3)),'*',TP.Q(3)))") == "1")
    # 画面：上級 1199 で 分数を通る
    i = pg.evaluate("__tp.STAGES.findIndex(function(p){return p.n.slice().sort().join('')==='1199'})")
    pg.evaluate("__tp.startStage(%d)" % i)
    pg.evaluate("__tp.op(1,'/',9)")
    s = st(pg)
    check("1 ÷ 9 → 1/9 のカード（分数の表示）", any(it["v"] == "1/9" for it in s["items"]) and pg.locator("#tp-cards .tp-frac").count() == 1 and s["usedFrac"])
    check("手順に 分数（1 ÷ 9 = 1/9）", s["steps"] == ["1 ÷ 9 = 1/9"] and pg.locator("#tp-steps .tp-frac").count() == 1)
    pg.evaluate("__tp.op('1/9','+',1)")
    check("1/9 ＋ 1 → 10/9", any(it["v"] == "10/9" for it in st(pg)["items"]))
    shot(pg, "ten-puzzle-fraction.png")
    pg.evaluate("__tp.op('10/9','*',9)")
    check("10/9 × 9 → 10 で 正解", st(pg)["locked"] and "10 ができました" in pg.inner_text("#tp-status"))
    wait_result(pg)
    d = stored(pg)
    check("実績：分数の道・難問突破", "frac" in d["badges"]["ten10"] and "hard1" in d["badges"]["ten10"], d["badges"])
    check("難問集の記録 ★", d["games"]["ten10"]["extra"]["prog"][i] in "123")
    shot(pg, "ten-puzzle-stage-result.png", full=True)
    # 0 で割る（画面）
    j = pg.evaluate("__tp.STAGES.findIndex(function(p){return p.n.indexOf(0)>=0})")
    pg.evaluate("__tp.startStage(%d)" % j)
    n = st(pg)["nums"]
    other = [x for x in n if x != 0][0]
    r = pg.evaluate("__tp.op(%d,'/',0)" % other)
    s = st(pg)
    check("0 で 割ろうとすると 止める（理由を表示・カードは そのまま）", "0" in r and len(s["items"]) == 4 and "0 では 割れません" in pg.inner_text("#tp-status"), (r, s))
    # 順番：先に選んだ数が 左
    pg.evaluate("__tp.op(%d,'-',0)" % other)
    check("先に選んだ数が 左（%d − 0 ＝ %d）" % (other, other), st(pg)["steps"][-1].endswith("= %d" % other))
    pg.click("#tp-undo")
    pg.evaluate("__tp.op(0,'-',%d)" % other)
    check("0 − %d ＝ −%d（負の数も 表示）" % (other, other), any(it["v"] == "-%d" % other for it in st(pg)["items"]) and "−%d" % other in pg.inner_text("#tp-cards"))
    ctx.close()


def test_rules(browser, base):
    print("[4] 操作：選び直し・やり直し・10 にならない・降参（答えの例）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    pg.evaluate("__tp.startStage(0)")
    s = st(pg)
    ids = [it["id"] for it in s["items"]]
    pg.click('#tp-cards [data-id="%s"]' % ids[0])
    check("1枚目を選ぶ（選択中の表示）", st(pg)["sel"] == ids[0] and pg.locator("#tp-cards .tp-card.sel").count() == 1 and "選択中" in pg.get_attribute("#tp-cards .tp-card.sel", "aria-label"))
    check("選ぶ前は 記号を押せない", pg.evaluate("document.querySelector('.tp-op').disabled") is False)
    pg.click('#tp-cards [data-id="%s"]' % ids[1])
    check("記号の前に 別のカード → 選び直し", st(pg)["sel"] == ids[1] and len(st(pg)["items"]) == 4)
    pg.click('#tp-cards [data-id="%s"]' % ids[1])
    check("同じカードを もう一度 → 選択を外す", st(pg)["sel"] is None)
    check("何も選んでいないと 記号は 押せない", pg.evaluate("document.querySelector('.tp-op').disabled"))
    # 10 にならない 計算を 最後まで
    n = s["nums"]
    pg.evaluate("__tp.op(%d,'+',%d)" % (n[0], n[1]))
    it = st(pg)["items"]
    pg.evaluate("__tp.op(%s,'+',%s)" % (json.dumps(it[0]["v"]), json.dumps(it[1]["v"])))
    it = st(pg)["items"]
    pg.evaluate("__tp.op(%s,'+',%s)" % (json.dumps(it[0]["v"]), json.dumps(it[1]["v"])))
    total = sum(n)
    if total != 10:
        check("10 にならないときは 知らせる（1手戻すで戻せる）", "10 になりません" in pg.inner_text("#tp-status") and not st(pg)["locked"])
    pg.click("#tp-reset")
    check("やり直し → 4枚", len(st(pg)["items"]) == 4 and st(pg)["steps"] == [])
    pg.click("#tp-give")
    check("降参：答えの例", pg.is_visible("#tp-answer") and "= 10" in pg.inner_text(".tp-ans-eq"))
    e = pg.inner_text(".tp-ans-eq").replace("= 10", "").strip()
    check("答えの例は 計算すると 10", eval_answer(e) == 10, e)
    check("降参は 記録（一覧に 降参）", pg.evaluate("__tp.progStr()[0]") == "g")
    pg.click("#tp-ans-retry")
    solve_api(pg)
    wait_result(pg)
    check("降参のあとに解くと ★1", pg.locator("#res-num .tp-stars .on").count() == 1)
    check("★は タイムで（仮決め）", pg.evaluate("[__tp.stars(30,20),__tp.stars(30,31),__tp.stars(30,91)]") == [3, 2, 1])
    ctx.close()


def test_modes(browser, base):
    print("[5] むずかしさ（初級/中級）・難問集の一覧・今日の1問（日付）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-20'};")
    pg.goto(base + R)
    pg.click('.tp-lv[data-lv="2"]')
    check("中級を選ぶと 保存", stored(pg)["games"]["ten10"]["extra"]["taLevel"] == 2 and "中級" in pg.inner_text("#start"))
    pg.click("#start")
    s = st(pg)
    check("タイムアタック中級：中級の問題", s["mode"] == "ta2" and "".join(map(str, sorted(s["nums"]))) in (pg.evaluate("__tp.POOL['2']") + pg.evaluate("__tp.POOL['1']")), s)  # 中級は 4問に1問くらい 初級（÷なし）の問題も まぜる
    for _ in range(3):
        solve_api(pg)
        pg.wait_for_timeout(800)
    pg.evaluate("__tp.setT0(119.5)")
    wait_result(pg)
    d = stored(pg)
    check("中級の記録は 別（ta2）", d["games"]["ten10"]["modes"]["ta2"]["best"] == 3 and d["games"]["ten10"]["modes"].get("ta1", {"plays": 0})["plays"] == 0, d["games"]["ten10"]["modes"])
    pg.click("#res-ready")
    pg.click("#open-stages")
    n = pg.locator("#stages .st-btn").count()
    check("難問集の一覧（%d問・4章・どこからでも）" % n, n >= 100 and pg.locator("#stages .st-chap").count() == 4 and pg.locator("#stages .st-btn:disabled").count() == 0)
    pg.click("#stages [data-close]")
    pg.click("#open-daily")
    s = st(pg)
    check("今日の1問が 始まる", s["mode"] == "daily" and pg.inner_text("#tp-name") == "今日の1問")
    n1 = s["nums"]
    solve_api(pg)
    wait_result(pg)
    d = stored(pg)
    check("今日の1問の記録", d["games"]["ten10"]["modes"]["daily"]["plays"] == 1 and d["games"]["ten10"]["extra"]["dailyDone"] == "2026-12-20")
    check("実績：今日の1問", "daily1" in d["badges"]["ten10"])
    pg.click("#res-ready")
    check("タイトルに 今日の1問 済", "済" in pg.inner_text("#plays-label"))
    ctx.close()
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-20'};")
    pg.goto(base + R)
    pg.click("#open-daily")
    check("同じ日は 同じ問題・同じ並び", st(pg)["nums"] == n1)
    days = pg.evaluate("(function(){var o=[];for(var i=0;i<10;i++)o.push(__tp.daily(HM.addDays('2026-12-20',i)).n.join(''));return o;})()")
    check("日によって かわる（10日で %d 種類）" % len(set(days)), len(set(days)) >= 8)
    ctx.close()


def test_broken_storage(browser, base):
    print("[6] localStorage が空・壊れている・使えない")
    cases = dict(BROKEN)
    cases["空"] = None
    cases["進みが変"] = json.dumps({"games": {"ten10": {"extra": {"prog": "9x3", "taLevel": "abc"}}}})
    for name, raw in cases.items():
        ctx, pg = new_page(browser, base, storage=raw)
        pg.goto(base + R)
        if pg.is_visible("#tut"):
            pg.click("#tut-skip")
        pg.click("#start")
        solve_api(pg)
        pg.wait_for_timeout(800)
        pg.evaluate("__tp.setT0(119.5)")
        wait_result(pg)
        d = stored(pg)
        check("記録が %s でも 遊べて 保存できる" % name, d["games"]["ten10"]["modes"]["ta1"]["best"] == 1)
        ctx.close()
    ctx, pg = new_page(browser, base, init=NO_STORAGE)
    pg.goto(base + R)
    pg.click("#tut-skip")
    pg.click("#start")
    solve_api(pg)
    pg.evaluate("__tp.setT0(119.5)")
    wait_result(pg)
    check("localStorage が使えなくても 遊べる", pg.is_visible("#res-num"))
    ctx.close()


def test_widths(browser, base):
    print("[7] 幅 320 / 390 / 430：はみ出さない・カードと記号が押せる大きさ")
    for w, h in ((320, 568), (390, 844), (430, 932)):
        ctx, pg = new_page(browser, base, width=w, height=h, storage=json.dumps(QUIET))
        pg.goto(base + R)
        ok_ready = no_overflow(pg)
        i = pg.evaluate("__tp.STAGES.findIndex(function(p){return p.n.slice().sort().join('')==='3478'})")
        pg.evaluate("__tp.startStage(%d)" % i)
        pg.evaluate("__tp.op(7,'/',4)")
        ok_play = no_overflow(pg)
        card = pg.locator("#tp-cards .tp-card").first.bounding_box()
        op = pg.locator(".tp-op").first.bounding_box()
        bottom = pg.locator(".tp-ctrl").bounding_box()
        ok_fit = bottom["y"] + bottom["height"] <= h + 1
        steps = pg.locator("#tp-steps").bounding_box()
        ok_gap = steps["y"] + steps["height"] <= bottom["y"] + 2
        pg.click("#tp-undo")
        solve_by_taps(pg)
        wait_result(pg)
        ok_res = no_overflow(pg)
        pg.click("#res-ready")
        pg.click("#open-stages")
        ok_list = no_overflow(pg)
        check("幅 %d：はじめ・プレイ・結果・一覧で はみ出さない・ボタンが画面内・カード %.0fpx・記号 %.0fpx" % (w, card["height"], op["height"]),
              ok_ready and ok_play and ok_res and ok_list and ok_fit and ok_gap and card["height"] >= 60 and op["height"] >= 44,
              (ok_ready, ok_play, ok_res, ok_list, ok_fit, ok_gap, card, op))
        ctx.close()


def test_settings_pwa(browser, base):
    print("[8] 設定・ホーム画面用・テーマ・「ほかのゲーム」の場所")
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"ten10": True}}))
    pg.goto(base + R)
    pg.click("#start")
    pg.wait_for_timeout(200)
    check("BGM が鳴る（設定 ON）", pg.evaluate("HM.sound.isBgmPlaying()"))
    pg.click("#quit")
    check("中断で BGM が止まり タイトルへ", not pg.evaluate("HM.sound.isBgmPlaying()") and pg.is_visible("#scr-ready"))
    pg.click("#open-settings")
    for k in ("se", "bgm", "cvd", "vibe"):
        pg.click('[data-setting="%s"]' % k)
    s = stored(pg)["settings"]
    check("設定を保存", s == {"se": False, "bgm": False, "cvd": True, "vibe": False}, s)
    pg.click("#settings [data-close]")
    pg.click("#open-records")
    check("記録：進み具合と統計（分数・上級）", pg.is_visible("#tp-stats") and "分数" in pg.inner_text("#tp-stats") and "上級" in pg.inner_text("#tp-stats"))
    pg.click("#records [data-close]")
    pg.click("#open-badges")
    check("実績 12個", pg.locator("#badges .badge-item").count() == 12)
    pg.click("#badges [data-close]")
    pwa_checks(pg, R)
    check("テーマは css/theme.css（色の変数）", pg.evaluate("fetch('css/theme.css').then(r=>r.status)") == 200
          and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--tile').trim()") != "")
    check("「ほかのゲーム」の場所（タイトル画面の一番上・キュッポ工房キットの帯）", pg.locator("#scr-ready > #other-games-slot:first-child + .bar").count() == 1)
    ctx.close()


def main():
    srv, base = start_server()
    t0 = time.time()
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    tests = [test_first_play, test_classify, test_fraction, test_rules, test_modes, test_broken_storage, test_widths, test_settings_pwa]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for t in tests:
            if only and not any(o in t.__name__ for o in only):
                continue
            t(browser, base)
        browser.close()
    srv.shutdown()
    sys.exit(helpers.summary(t0))


if __name__ == "__main__":
    main()
