"""手ざわり（きれいな式のしるし）のテスト。表示と音だけで、点数・★・記録は変わらない。
きれいな式 ＝ できた式に かっこが いらない かつ 途中で 分数を 通らない（記号が ぜんぶ ちがえば ひとこと足す）。
使い方:  python3 tests/test_feel.py [--no-shots]"""
import json
import sys
import time

from playwright.sync_api import sync_playwright
from helpers import check, new_page, no_overflow, start_server, stored
import helpers
helpers.KEY = "ten-puzzle.v1"

R = "ten-puzzle/"
QUIET = {"tutorial": {"ten10": True}, "settings": {"se": True, "bgm": False}}
SPY = """window.__snd = []; window.__cards = []; (function wrap(){ if (!window.HM || !HM.sound || !HM.sound.play) return setTimeout(wrap, 5);
  var p = HM.sound.play; HM.sound.play = function (n, a) { window.__snd.push(n); return p.apply(this, arguments); }; })();
  (function wrapK(){ if (!window.KyuDaily || !KyuDaily.card) return setTimeout(wrapK, 5); if (KyuDaily.__spy) return; KyuDaily.__spy = 1;
    var c = KyuDaily.card; KyuDaily.card = function (o) { window.__cards.push(o.lines.slice()); return c.apply(this, arguments); }; })();"""
CLEAN_FIND = """(want) => { // 今の数で かっこなし・分数なし（want=false なら かっこあり）の 手順
  const n = __tp.state().items.map(x => +x.v);
  function rec(items, steps) {
    if (items.length === 1) return TP.eq(items[0].v, 10) && ((TP.exprStr(items[0].e).indexOf('(') < 0) === want) ? steps : null;
    for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) { if (i === j) continue;
      for (const op of ['+', '-', '*', '/']) { const v = TP.calc(items[i].v, op, items[j].v); if (!v || v.d !== 1) continue;
        const rest = items.filter((_, x) => x !== i && x !== j);
        const r = rec(rest.concat([{ v, e: [items[i].e, op, items[j].e] }]), steps.concat([[TP.str(items[i].v), op, TP.str(items[j].v)]]));
        if (r) return r; } }
    return null; }
  return rec(n.map(x => ({ v: TP.Q(x), e: x })), []); }"""
STAGE_FIND = """(want) => { for (let k = 0; k < __tp.STAGES.length; k++) { const n = __tp.STAGES[k].n;
  function rec(items) { if (items.length === 1) return TP.eq(items[0].v, 10) && ((TP.exprStr(items[0].e).indexOf('(') < 0) === want);
    for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) { if (i === j) continue;
      for (const op of ['+', '-', '*', '/']) { const v = TP.calc(items[i].v, op, items[j].v); if (!v || v.d !== 1) continue;
        if (rec(items.filter((_, x) => x !== i && x !== j).concat([{ v, e: [items[i].e, op, items[j].e] }]))) return true; } }
    return false; }
  if (rec(n.map(x => ({ v: TP.Q(x), e: x })))) return k; } return -1; }"""


def apply(pg, steps):
    for a, op, b in steps:
        r = pg.evaluate("__tp.op(%s,%s,%s)" % (json.dumps(a), json.dumps(op), json.dumps(b)))
        assert not r, r


def page(browser, base, w=390, h=844, se=True, reduced=False):
    q = dict(QUIET); q["settings"] = {"se": se, "bgm": False}
    ctx, pg = new_page(browser, base, width=w, height=h, storage=json.dumps(q), init=SPY)
    if reduced:
        pg.emulate_media(reduced_motion="reduce")
    pg.goto(base + R)
    pg.wait_for_timeout(300)
    return ctx, pg


def wait_result(pg):
    pg.wait_for_selector("#scr-result:not([hidden])", timeout=8000)
    pg.wait_for_timeout(600)


def play_stage(pg, clean=True, give=False):
    k = pg.evaluate(STAGE_FIND, clean)
    pg.evaluate("__tp.startStage(%d)" % k)
    pg.wait_for_timeout(200)
    if give:
        pg.click("#tp-give")
        pg.click("#tp-ans-retry")
    apply(pg, pg.evaluate(CLEAN_FIND, clean))
    wait_result(pg)
    return k


def stamp_hit(pg, sel):
    pg.locator(sel).scroll_into_view_if_needed()
    pg.wait_for_timeout(150)
    return pg.evaluate("""(sel)=>{const R=e=>e&&e.getClientRects().length?e.getBoundingClientRect():null;
      const s=R(document.querySelector('.kyb-stamp')), b=R(document.querySelector(sel));
      return !!(s&&b&&!(s.right<=b.left||s.left>=b.right||s.bottom<=b.top||s.top>=b.bottom))}""", sel)


def main():
    srv, base = start_server()
    t0 = time.time()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        print("[1] きれいな式の きまり")
        ctx, pg = page(browser, base)
        c = pg.evaluate("""[__tp.cleanInfo([[8,'+',[1,'*',2]],'-',0], false), __tp.cleanInfo([[4,'+',1],'*',[1,'+',1]], false),
                            __tp.cleanInfo([[[1,'+',2],'+',3],'+',4], false), __tp.cleanInfo([[1,'/',9],'+',1], true)]""")
        check("かっこなし・分数なし → きれい（記号が ぜんぶ ちがう も つく）", c[0]["ok"] and c[0]["distinct"] and "記号が ぜんぶ ちがう" in c[0]["why"], c[0])
        check("かっこが いる式は きれいではない", not c[1]["ok"] and not c[1]["noParen"], c[1])
        check("同じ記号の くり返しは きれい（ひとことは つかない）", c[2]["ok"] and not c[2]["distinct"], c[2])
        check("分数を 通ると きれいではない", not c[3]["ok"] and not c[3]["noFrac"], c[3])
        print("[2] 結果に しるしと 音（難問集）・画像にも 入る・記録は 同じ")
        k = play_stage(pg, clean=True)
        check("きれいな式なら 結果に「きれいな式」", pg.is_visible("#res-clean") and "きれいな式" in pg.inner_text("#res-clean") and "= 10" in pg.inner_text("#res-clean"),
              pg.inner_text("#res-score"))
        check("しるしの音（clean）が 1回", pg.evaluate("window.__snd").count("clean") == 1, pg.evaluate("window.__snd"))
        rec = stored(pg)["games"]["ten10"]["modes"]["stage"]["last"]
        check("記録の形は これまでどおり（新しい項目なし・★は いつもの計算）", sorted(rec.keys()) == sorted(["d", "score", "time", "lv", "stage", "frac", "gave"]) and rec["score"] == 3, rec)
        pg.evaluate("__tp.G.makeCard()")
        lines = pg.evaluate("window.__cards")[-1]
        check("結果の画像にも きれいな式（5行に おさまる）", any("きれいな式" in l for l in lines) and len(lines) <= 5, lines)
        ctx.close()
        ctx, pg = page(browser, base)
        play_stage(pg, clean=False)
        check("かっこが いる式では しるしなし・音なし", not pg.is_visible("#res-clean") and "clean" not in pg.evaluate("window.__snd"))
        pg.evaluate("__tp.G.makeCard()")
        check("画像にも 入らない", not any("きれいな式" in l for l in pg.evaluate("window.__cards")[-1]))
        ctx.close()
        ctx, pg = page(browser, base)
        play_stage(pg, clean=True, give=True)
        check("答えを見たあとは しるしなし（★1 は これまでどおり）", not pg.is_visible("#res-clean") and stored(pg)["games"]["ten10"]["modes"]["stage"]["last"]["score"] == 1)
        ctx.close()
        print("[3] 今日の1問にも")
        ctx, pg = page(browser, base)
        pg.evaluate("__tp.startDaily()"); pg.wait_for_timeout(200)
        steps = pg.evaluate(CLEAN_FIND, True)
        want = bool(steps)
        apply(pg, steps or pg.evaluate(CLEAN_FIND, False))
        wait_result(pg)
        check("今日の1問：式に あわせて しるし（%s）" % ("あり" if want else "なし"), pg.is_visible("#res-clean") == want)
        ctx.close()
        print("[4] タイムアタック：きれいな式で 作った数")
        ctx, pg = page(browser, base)
        pg.evaluate("__tp.startTA(1)"); pg.wait_for_timeout(300)
        made = 0
        for _ in range(3):
            pg.wait_for_function("__tp.state() && !__tp.state().locked", timeout=5000)
            steps = pg.evaluate(CLEAN_FIND, True)
            if not steps:
                pg.click("#tp-give"); pg.wait_for_timeout(50); continue
            apply(pg, steps); made += 1
            pg.wait_for_timeout(50)
        before = pg.evaluate("__tp.state().solved")
        pg.evaluate("__tp.setT0(%d)" % 200)
        wait_result(pg)
        check("タイムアタックの結果に「きれいな式 %d問」" % made, made == 0 or ("きれいな式 %d問" % made) in pg.inner_text("#res-clean"), made)
        check("作った10 の数は これまでどおり", pg.inner_text("#res-made").startswith(str(before)), (before, pg.inner_text("#res-made")))
        ctx.close()
        print("[5] 動きを減らす・音オフ")
        ctx, pg = page(browser, base, reduced=True, se=False)
        pg.evaluate("""window.__osc = 0; const AC = window.AudioContext || window.webkitAudioContext;
          const o = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__osc++; return o.apply(this, arguments); }; 0""")
        play_stage(pg, clean=True)
        check("動きを減らす：はねずに うすく出るだけ", pg.evaluate("getComputedStyle(document.querySelector('#res-clean .tp-clean-b')).animationName") == "tp-clean-fade")
        pg.wait_for_timeout(500)
        check("音オフ：鳴らない", pg.evaluate("window.__osc") == 0, pg.evaluate("window.__osc"))
        ctx.close()
        print("[6] 3サイズで はみ出さない・刻印と 重ならない")
        for w, h in ((320, 568), (375, 667), (390, 844)):
            ctx, pg = page(browser, base, w, h)
            play_stage(pg, clean=True)
            box = pg.evaluate("(()=>{const r=document.getElementById('res-clean').getBoundingClientRect(), s=document.getElementById('res-score').getBoundingClientRect(); return r.left>=s.left && r.right<=s.right})()")
            check("%dx%d：しるしが 枠の中・はみ出さない・刻印と 重ならない" % (w, h), box and no_overflow(pg) and not stamp_hit(pg, "#res-clean"))
            ctx.close()
        browser.close()
    srv.shutdown()
    sys.exit(helpers.summary(t0))


if __name__ == "__main__":
    main()
