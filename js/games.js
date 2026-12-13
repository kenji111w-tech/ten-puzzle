/* このゲームの情報・実績（バッジ）の一覧。このゲームだけで完結する。 */
(function () {
  'use strict';
  var HM = (window.HM = window.HM || {});

  HM.TITLE = 'メイクテン';
  HM.GAMES = [
    { id: 'ten10', no: '', title: 'メイクテン', repo: 'ten-puzzle', unit: '問',
      modes: [{ id: 'ta1', label: 'タイムアタック初級' }, { id: 'ta2', label: 'タイムアタック中級' }, { id: 'stage', label: '難問集' }, { id: 'daily', label: '今日の1問' }] }
  ];

  /* 実績。mark は色にたよらない しるし（文字） */
  HM.BADGES = {
    ten10: [
      { id: 'first', mark: '10', name: '最初の10', desc: 'はじめて 10 を作る' },
      { id: 'ta10', mark: '十', name: '2分で10問', desc: 'タイムアタックで 10問' },
      { id: 'ta20', mark: '廿', name: '2分で20問', desc: 'タイムアタックで 20問' },
      { id: 'mid10', mark: '中', name: '中級で10問', desc: 'タイムアタック中級で 10問' },
      { id: 'frac', mark: '/', name: '分数の道', desc: '途中で分数を通って 10 を作る' },
      { id: 'hard1', mark: '上', name: '難問突破', desc: '上級の問題を 降参せずに解く' },
      { id: 'hardAll', mark: '極', name: '上級 制覇', desc: '上級の4問を すべて解く' },
      { id: 'ch1', mark: '一', name: '第1章 修了', desc: '難問集 第1章を全問クリア' },
      { id: 'ch2', mark: '二', name: '第2章 修了', desc: '難問集 第2章を全問クリア' },
      { id: 'ch3', mark: '三', name: '第3章 修了', desc: '難問集 第3章を全問クリア' },
      { id: 'daily1', mark: '日', name: '今日の1問', desc: '今日の1問を解く' },
      { id: 'daily7', mark: '7', name: '日課', desc: '今日の1問を通算7回解く' }
    ]
  };
  HM.badgeTotal = function (id) {
    var n = 0;
    for (var g in HM.BADGES) if (!id || g === id) n += HM.BADGES[g].length;
    return n;
  };
  HM.badgeGot = function (id) {
    var n = 0;
    for (var g in HM.BADGES) {
      if (id && g !== id) continue;
      var got = HM.store.badges(g);
      HM.BADGES[g].forEach(function (b) { if (got[b.id]) n++; });
    }
    return n;
  };
  HM.modesOf = function (g) { return g.modes || [{ id: 'normal', label: '' }]; };
  HM.gameById = function (id) {
    for (var i = 0; i < HM.GAMES.length; i++) if (HM.GAMES[i].id === id) return HM.GAMES[i];
    return null;
  };
})();
