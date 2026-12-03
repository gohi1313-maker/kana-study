/* ==========================================================================
   카나노트 — app.js
   상태 저장(localStorage) · 오십음도 · 상세 모달 · 그림 연상 · 획순 재생 ·
   따라쓰기 · 카드 학습 · 실전 퀴즈 · 짝짓기 · 헷갈리는 글자
   ========================================================================== */
(function () {
  'use strict';

  var K = window.KANA;
  var X = window.KANA_EXTRA || { info: {}, kataGroup: {}, confusing: [], roadmap: [] };
  var ART = window.KANA_ART || { get: function () { return null; } };
  var STROKE = window.KANA_STROKE || { count: function () { return 0; }, play: function () { return function () {}; }, cancel: function () {} };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var KEY = 'kananote.v1';

  /* ---------- 저장 ---------- */
  var DEFAULTS = {
    theme: 'auto',
    learnedH: [],
    learnedK: [],
    wrong: {},
    streakBest: 0,
    best: {},
    roadmap: {},
    prefs: {
      script: 'both', set: 'seion',
      fcScript: 'h', fcFilter: 'all', fcRow: 'all', fcKata: 'all',
      autoSpeak: true,
      quizMode: 'kana2sound', quizScript: 'h', quizScope: 'seion',
      matchMode: 'hira2kata', matchPairs: '6',
      modalScript: 'h'
    }
  };

  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  function deepMerge(base, over) {
    var out = Object.assign({}, base);
    if (!over || typeof over !== 'object') return out;
    Object.keys(over).forEach(function (k) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) &&
          base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
        out[k] = deepMerge(base[k], over[k]);
      } else {
        out[k] = over[k];
      }
    });
    return out;
  }

  var S = (function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return clone(DEFAULTS);
      return deepMerge(clone(DEFAULTS), JSON.parse(raw));
    } catch (e) {
      return clone(DEFAULTS);
    }
  })();

  var saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 저장 불가 */ }
    }, 120);
  }

  var learnedH = {};
  var learnedK = {};
  (S.learnedH || []).forEach(function (id) { learnedH[id] = 1; });
  (S.learnedK || []).forEach(function (id) { learnedK[id] = 1; });

  function isLearned(id, sc) { return !!(sc === 'k' ? learnedK : learnedH)[id]; }

  function setLearned(id, sc, on) {
    var target = sc === 'k' ? learnedK : learnedH;
    if (on) target[id] = 1; else delete target[id];
    S[sc === 'k' ? 'learnedK' : 'learnedH'] = Object.keys(target);
    save();
    renderStatus();
  }

  function learnedCount(sc) {
    return K.seion.filter(function (e) { return isLearned(e.id, sc); }).length;
  }
  function pct(n, t) { return Math.round((n / t) * 100); }

  /* ---------- 글자 도우미 ---------- */
  function glyphOf(e, sc) { return sc === 'k' ? e.k : e.h; }
  function toKatakana(str) {
    return String(str).replace(/[\u3041-\u3096]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) + 0x60);
    });
  }
  function extraOf(ch) { return (X.info && X.info[ch]) || null; }
  function isBase(e) { return e.type === 'seion'; }

  function mnemonicOf(e, sc) {
    var ex = extraOf(glyphOf(e, sc));
    if (isBase(e) && ex && ex.desc) return ex.desc;
    return (sc === 'k' ? e.mk : e.mh) || e.note || '';
  }
  function hookOf(e, sc) {
    var ex = extraOf(glyphOf(e, sc));
    return isBase(e) && ex ? ex.hook : '';
  }
  function tipOf(e, sc) {
    var ex = extraOf(glyphOf(e, sc));
    return isBase(e) && ex ? ex.tip : '';
  }
  function strokeInfo(e, sc) {
    var ex = extraOf(glyphOf(e, sc));
    return isBase(e) && ex ? ex.strokes : '';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* 한국어 문장 속 가나 조각을 일본어 폰트로 감싸기 (예: "コーヒー(커피)") */
  var KANA_RUN = /[\u3041-\u3096\u30A1-\u30FA\u30FC]{1,}/g;
  function jpify(s) {
    return esc(s).replace(KANA_RUN, function (m) { return '<span class="jp">' + m + '</span>'; });
  }

  var byGlyph = {};
  K.all.forEach(function (e) { byGlyph[e.h] = { e: e, sc: 'h' }; byGlyph[e.k] = { e: e, sc: 'k' }; });

  /* ---------- 작은 도구 ---------- */
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function toast(msg) {
    var layer = $('#toasts');
    if (!layer) return;
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    layer.appendChild(t);
    setTimeout(function () {
      t.classList.add('out');
      setTimeout(function () { t.remove(); }, 320);
    }, 2100);
    if (layer.children.length > 3) layer.firstElementChild.remove();
  }

  /* ---------- 테마 ---------- */
  var mq = window.matchMedia('(prefers-color-scheme: dark)');
  function resolvedTheme() {
    return S.theme === 'auto' ? (mq.matches ? 'dark' : 'light') : S.theme;
  }
  function applyTheme() {
    var t = resolvedTheme();
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#13151c' : '#f6f1e6');
  }
  mq.addEventListener('change', function () { if (S.theme === 'auto') applyTheme(); });

  $('#themeBtn').addEventListener('click', function () {
    S.theme = resolvedTheme() === 'dark' ? 'light' : 'dark';
    save();
    applyTheme();
  });

  /* ---------- 발음 ---------- */
  var canSpeak = 'speechSynthesis' in window;
  var jaVoice = null;
  function pickVoice() {
    if (!canSpeak) return;
    var voices = window.speechSynthesis.getVoices() || [];
    jaVoice = voices.filter(function (v) { return /^ja[-_]JP/i.test(v.lang); })[0] ||
              voices.filter(function (v) { return /^ja/i.test(v.lang); })[0] || null;
  }
  if (canSpeak) {
    pickVoice();
    window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
  }
  function speak(text, rate) {
    if (!canSpeak) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = rate || 1;
      if (jaVoice) u.voice = jaVoice;
      window.speechSynthesis.speak(u);
    } catch (e) { /* 무음 환경 */ }
  }

  /* ---------- 세그먼트 공통 ---------- */
  function paintSeg(name, val) {
    var group = $('[data-seg="' + name + '"]');
    if (!group) return;
    $$('button[data-value]', group).forEach(function (b) {
      var on = b.dataset.value === String(val);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setSeg(name, val) {
    S.prefs[name] = val;
    save();
    paintSeg(name, val);
  }
  function bindSeg(name, cb) {
    var group = $('[data-seg="' + name + '"]');
    if (!group) return;
    paintSeg(name, S.prefs[name]);
    group.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-value]');
      if (!b) return;
      setSeg(name, b.dataset.value);
      if (cb) cb(b.dataset.value);
    });
  }

  /* ---------- 상단 진행 상황 ---------- */
  function renderStatus() {
    var nh = learnedCount('h');
    var nk = learnedCount('k');
    var total = K.seion.length;
    var wrongN = Object.keys(S.wrong).length;
    var ph = pct(nh, total);
    var pk = pct(nk, total);

    $('#hdrH').textContent = ph + '%';
    $('#hdrK').textContent = pk + '%';
    var bh = $('#hdrBarH');
    var bk = $('#hdrBarK');
    if (bh) bh.style.setProperty('--w', ph + '%');
    if (bk) bk.style.setProperty('--w', pk + '%');

    var status = $('#status');
    if (status) {
      status.innerHTML =
        '<div class="stat">' +
          '<div class="stat-top"><span>히라가나 <em class="stat-jp">ひらがな</em></span><b>' + ph + '<i>%</i></b></div>' +
          '<div class="bar"><i style="width:' + ph + '%"></i></div>' +
          '<small>' + nh + ' / ' + total + '자 암기</small>' +
        '</div>' +
        '<div class="stat">' +
          '<div class="stat-top"><span>카타카나 <em class="stat-jp">カタカナ</em></span><b>' + pk + '<i>%</i></b></div>' +
          '<div class="bar"><i style="width:' + pk + '%"></i></div>' +
          '<small>' + nk + ' / ' + total + '자 암기</small>' +
        '</div>' +
        '<div class="stat-side">' +
          '<div class="row"><span>퀴즈 최고 연속 정답</span><b>' + (S.streakBest || 0) + '문제</b></div>' +
          '<div class="row"><span>오답노트</span><b>' + wrongN + '자</b></div>' +
          '<div class="row"><button class="link" type="button" data-act="reset-all">학습 기록 초기화</button></div>' +
        '</div>';
    }
  }

  $('#status').addEventListener('click', function (e) {
    if (!e.target.closest('[data-act="reset-all"]')) return;
    var ok = window.confirm('외운 글자 표시와 오답노트, 최고 기록을 모두 지웁니다.\n이 브라우저에 저장된 학습 기록이 초기화됩니다.');
    if (!ok) return;
    learnedH = {}; learnedK = {};
    S.learnedH = []; S.learnedK = []; S.wrong = {}; S.streakBest = 0; S.best = {};
    save();
    renderStatus();
    renderChart();
    buildDeck(false);
    toast('학습 기록을 초기화했어요.');
  });

  /* ---------- 뷰 전환 ---------- */
  var currentView = 'chart';
  function setView(v) {
    if (v === currentView) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    currentView = v;
    stopAllStrokes();
    $$('.tab').forEach(function (b) {
      var on = b.dataset.view === v;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.view').forEach(function (s) { s.classList.toggle('is-on', s.id === 'view-' + v); });
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (v === 'cards') buildDeck(false);
    if (v === 'quiz') renderQuizSetupHint();
    if (v === 'match') { renderMatchBest(); pauseClock(); } else { pauseClock(); }
  }
  $$('.tab').forEach(function (b) { b.addEventListener('click', function () { setView(b.dataset.view); }); });
  $$('[data-go]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); setView(a.dataset.go); });
  });

  /* ======================================================================
     획순 재생 (그림 카드 · 따라쓰기 공용)
     ====================================================================== */
  var strokeRun = { svg: null, stop: null, timer: 0, btn: null, meta: null, base: '' };

  function strokeColor(sc) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(sc === 'k' ? '--indigo' : '--shu');
    return (v && v.trim()) || (sc === 'k' ? '#2f4272' : '#bf4438');
  }

  function strokeLabel(btn, playing) {
    if (!btn) return;
    if (btn.dataset.art === 'stroke') btn.textContent = playing ? '■ 멈춤' : '▶ 획순';
    else btn.textContent = playing ? '■ 멈춤' : '▶ 획순 보기';
    btn.classList.toggle('is-playing', playing);
  }

  function stopAllStrokes() {
    if (strokeRun.stop) { try { strokeRun.stop(); } catch (e) { /* 무시 */ } }
    if (strokeRun.timer) clearTimeout(strokeRun.timer);
    $$('.art-motion, .pad-motion').forEach(function (s) {
      s.innerHTML = '';
      s.classList.remove('is-playing');
    });
    if (strokeRun.btn) strokeLabel(strokeRun.btn, false);
    if (strokeRun.meta) strokeRun.meta.textContent = strokeRun.base || '';
    strokeRun = { svg: null, stop: null, timer: 0, btn: null, meta: null, base: '' };
  }

  function playStroke(opts) {
    var svg = opts.svg;
    var ch = opts.ch;
    if (!svg || !STROKE.count(ch)) {
      toast('이 글자의 획순 자료는 아직 없어요.');
      return;
    }
    if (strokeRun.svg === svg) { stopAllStrokes(); return; }
    stopAllStrokes();

    var total = STROKE.count(ch);
    svg.classList.add('is-playing');
    var meta = opts.meta || null;
    var base = meta ? meta.textContent : '';
    strokeRun = { svg: svg, stop: null, timer: 0, btn: opts.btn || null, meta: meta, base: base };

    if (meta) meta.textContent = '획순 1 / ' + total;
    strokeRun.stop = STROKE.play(svg, ch, strokeColor(opts.sc), function (i, n) {
      if (meta) meta.textContent = '획순 ' + i + ' / ' + n;
    });
    strokeLabel(opts.btn, true);
    strokeRun.timer = setTimeout(function () { stopAllStrokes(); }, total * 1080 + 700);
  }

  /* ======================================================================
     오십음도
     ====================================================================== */
  function glyphHTML(e, script) {
    var showH = script !== 'k';
    var showK = script !== 'h';
    var out = '';
    if (showH) out += '<span class="glyph h' + (isLearned(e.id, 'h') ? ' is-learned' : '') + '">' + e.h + '</span>';
    if (showK) out += '<span class="glyph k' + (isLearned(e.id, 'k') ? ' is-learned' : '') + '">' + e.k + '</span>';
    return out;
  }

  function cellHTML(e, script) {
    var wide = e.r.length >= 3 || e.h.length > 1;
    var aria = (script === 'k' ? e.k : e.h) + ', 발음 ' + e.ko;
    return '<button type="button" class="kana-cell' + (wide ? ' wide' : '') + '" data-id="' + esc(e.id) + '" aria-label="' + esc(aria) + '">' +
      glyphHTML(e, script) +
      '<span class="romaji">' + e.r + '</span>' +
      '</button>';
  }

  function renderChart() {
    var set = S.prefs.set;
    var script = S.prefs.script;
    var list = K[set];
    var rows = K.rows[set];
    var isYoon = set === 'yoon';
    var cols = isYoon ? 3 : 5;
    var rowLabel = function (r) { return script === 'k' ? toKatakana(r) : r; };

    var table = $('#kanaTable');
    table.className = 'kana-table cols-' + cols + ' ' + (script === 'both' ? 'two' : 'one');

    var html = '<div class="kt-head"></div>';
    if (isYoon) {
      [['ゃ', 'ya'], ['ゅ', 'yu'], ['ょ', 'yo']].forEach(function (p) {
        html += '<div class="kt-head">' + p[0] + '<small>' + p[1] + '</small></div>';
      });
    } else {
      [['a', '아'], ['i', '이'], ['u', '우'], ['e', '에'], ['o', '오']].forEach(function (p) {
        html += '<div class="kt-head">' + p[0] + '<small>' + p[1] + '</small></div>';
      });
    }

    rows.forEach(function (row) {
      html += '<div class="kt-rowlabel">' + rowLabel(row) + '</div>';
      var cells = [];
      list.forEach(function (e) { if (e.row === row) cells[e.col] = e; });
      for (var i = 0; i < cols; i++) {
        html += cells[i] ? cellHTML(cells[i], script) : '<div class="kana-cell is-empty" aria-hidden="true"></div>';
      }
    });

    table.innerHTML = html;
  }

  $('#kanaTable').addEventListener('click', function (e) {
    var cell = e.target.closest('.kana-cell[data-id]');
    if (!cell) return;
    var script = S.prefs.script === 'both' ? (S.prefs.modalScript || 'h') : S.prefs.script;
    openModal(cell.dataset.id, script);
  });

  /* ======================================================================
     그림 연상 카드
     ====================================================================== */
  function artInnerHTML(e, sc) {
    var ch = glyphOf(e, sc);
    var src = ART.get ? ART.get(ch) : null;
    var tag = '<span class="art-tag">' + ch + ' · ' + esc(e.ko) + '</span>';
    var motion = '<svg class="art-motion" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true"></svg>';
    if (src) {
      return '<img src="' + src + '" alt="' + esc(hookOf(e, sc) || (ch + ' 그림 연상')) + '" loading="lazy">' +
        '<span class="art-glyph" aria-hidden="true">' + ch + '</span>' + motion + tag;
    }
    return '<span class="art-fallback-glyph" aria-hidden="true">' + ch + '</span>' + motion + tag;
  }

  function artCardHTML(e, sc, extraClass) {
    var ch = glyphOf(e, sc);
    var hasImg = !!(ART.get && ART.get(ch));
    var hasStroke = STROKE.count(ch) > 0;
    return '<div class="art-card' + (hasImg ? '' : ' is-fallback') + (extraClass ? ' ' + extraClass : '') + '" data-char="' + esc(ch) + '" data-sc="' + sc + '">' +
      '<div class="art-inner">' + artInnerHTML(e, sc) + '</div>' +
      '<div class="art-tools">' +
        (hasStroke ? '<button class="art-btn" type="button" data-art="stroke">▶ 획순</button>' : '') +
        (hasImg ? '<button class="art-btn" type="button" data-art="overlay">글자 겹치기</button>' : '') +
      '</div>' +
    '</div>';
  }

  /* art 카드 공통 동작 (모달·카드 학습 공용) */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-art]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var card = btn.closest('.art-card');
    if (!card) return;
    var ch = card.dataset.char;
    var sc = card.dataset.sc === 'k' ? 'k' : 'h';

    if (btn.dataset.art === 'overlay') {
      card.classList.toggle('show-glyph');
      btn.textContent = card.classList.contains('show-glyph') ? '글자 숨기기' : '글자 겹치기';
      return;
    }
    if (btn.dataset.art === 'stroke') {
      playStroke({ svg: card.querySelector('.art-motion'), ch: ch, sc: sc, btn: btn, meta: null });
    }
  });

  /* ======================================================================
     글자 상세 모달
     ====================================================================== */
  var modal = { open: false, entry: null, script: 'h' };
  var modalEl = $('#kanaModal');
  var padCanvas = $('#padCanvas');
  var padGuide = $('#padGuide');
  var padMotion = $('#padMotion');
  var pad = { ctx: null, strokes: [], drawing: false, guide: true };

  function openModal(id, script) {
    var entry = K.byId[id];
    if (!entry) return;
    modal.entry = entry;
    modal.script = script === 'k' ? 'k' : 'h';
    modal.open = true;
    modalEl.hidden = false;
    document.body.style.overflow = 'hidden';
    setSeg('modalScript', modal.script);
    fillModal(true);
    modalEl.querySelector('.modal-panel').scrollTop = 0;
    setTimeout(sizePad, 30);
    var panel = modalEl.querySelector('.modal-panel');
    panel.setAttribute('tabindex', '-1');
    panel.focus({ preventScroll: true });
  }

  function fillModal(clearPad) {
    var e = modal.entry;
    var sc = modal.script;
    if (!e) return;
    var ch = glyphOf(e, sc);

    $('#modalRow').textContent = e.row;
    var big = $('#modalKana');
    big.textContent = ch;
    big.classList.toggle('small-glyph', e.h.length > 1);
    $('#modalRomaji').textContent = e.r;
    $('#modalKo').textContent = e.ko;

    /* 그림 연상 */
    var card = $('#artCard');
    card.dataset.char = ch;
    card.dataset.sc = sc;
    card.classList.toggle('is-fallback', !(ART.get && ART.get(ch)));
    card.classList.remove('show-glyph');
    var hasArt = !!(ART.get && ART.get(ch));
    $('#artHead').textContent = hasArt ? '그림 연상' : '글자 모양';
    $('#artInner').innerHTML = artInnerHTML(e, sc);
    var overlayBtn = $('[data-art="overlay"]', card);
    if (overlayBtn) overlayBtn.textContent = '글자 겹치기';
    var strokeBtn = $('[data-art="stroke"]', card);
    if (strokeBtn) { strokeBtn.textContent = '▶ 획순'; strokeBtn.classList.remove('is-playing'); }
    if (strokeBtn) strokeBtn.hidden = STROKE.count(ch) === 0;
    if (!(ART.get && ART.get(ch)) && overlayBtn) overlayBtn.hidden = true;

    var hook = hookOf(e, sc);
    var hookEl = $('#artHook');
    hookEl.innerHTML = jpify(hook);
    hookEl.hidden = !hook;

    /* 스토리 */
    var mnemonic = mnemonicOf(e, sc);
    $('#modalMnemonic').innerHTML = jpify(mnemonic);
    var noteEl = $('#modalNote');
    var tip = tipOf(e, sc);
    var note = tip || e.note || '';
    if (note && note !== mnemonic) {
      noteEl.innerHTML = (tip ? '<b>TIP</b> ' : '') + jpify(note);
      noteEl.hidden = false;
    } else {
      noteEl.hidden = true;
    }

    /* 따라쓰기 */
    padGuide.textContent = ch;
    padGuide.setAttribute('data-long', e.h.length > 1 ? '1' : '0');
    padGuide.classList.toggle('is-off', !pad.guide);
    padMotion.innerHTML = '';
    var info = strokeInfo(e, sc);
    $('#strokeHint').textContent = info || '';
    $('#strokeHint').hidden = !info;
    var padStrokeBtn = $('[data-act="stroke"]');
    if (padStrokeBtn) {
      var has = STROKE.count(ch) > 0;
      padStrokeBtn.hidden = !has;
      strokeLabel(padStrokeBtn, false);
    }
    $('#strokeMetaText').textContent = '';

    /* 외웠어요 */
    var learned = isLearned(e.id, sc);
    var btn = $('#modalLearned');
    btn.classList.toggle('is-done', learned);
    btn.textContent = (sc === 'k' ? '카타카나' : '히라가나') + (learned ? ' 외웠어요 ✓' : ' 외웠어요');

    var exList = e.ex ? e.ex.slice() : [];
    var exInfo = extraOf(ch);
    if (sc === 'k' && exInfo && exInfo.word && exInfo.word.jp) {
      exList.unshift([exInfo.word.jp, exInfo.word.kr || '', exInfo.word.mean || '']);
    }
    $('#modalEx').innerHTML = exList.map(function (ex) {
      return '<li><span class="w">' + esc(ex[0]) + '</span><span class="r">' + esc(ex[1]) + '</span>' +
        '<span class="m">' + esc(ex[2]) + '</span>' +
        '<button class="play" type="button" data-say="' + esc(ex[0]) + '" aria-label="' + esc(ex[0]) + ' 발음 듣기">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5.5 6.5 9H3.5v6h3L11 18.5V5.5Z"/><path d="M15 9.2a4 4 0 0 1 0 5.6"/></svg></button></li>';
    }).join('');

    if (clearPad) pad.strokes = [];
    sizePad();
  }

  function closeModal() {
    if (!modal.open) return;
    stopAllStrokes();
    modal.open = false;
    modalEl.hidden = true;
    document.body.style.overflow = '';
    if (canSpeak) window.speechSynthesis.cancel();
  }

  function stepModal(dir) {
    if (!modal.entry) return;
    var list = K.setOf(modal.entry.id);
    var i = list.indexOf(modal.entry);
    var next = list[(i + dir + list.length) % list.length];
    stopAllStrokes();
    modal.entry = next;
    fillModal(true);
    modalEl.querySelector('.modal-panel').scrollTop = 0;
  }

  modalEl.addEventListener('click', function (e) {
    var act = e.target.closest('[data-act]');
    if (act) {
      var a = act.dataset.act;
      if (a === 'close') { closeModal(); return; }
      if (a === 'prev') { stepModal(-1); return; }
      if (a === 'next') { stepModal(1); return; }
      if (a === 'speak') { speak(glyphOf(modal.entry, modal.script), parseFloat(act.dataset.rate) || 1); return; }
      if (a === 'learned') {
        var on = !isLearned(modal.entry.id, modal.script);
        setLearned(modal.entry.id, modal.script, on);
        fillModal(false);
        renderChart();
        if (on) toast((modal.script === 'k' ? '카타카나 ' : '히라가나 ') + glyphOf(modal.entry, modal.script) + ' 외웠어요로 표시했어요.');
        return;
      }
      if (a === 'stroke') {
        playStroke({
          svg: padMotion,
          ch: glyphOf(modal.entry, modal.script),
          sc: modal.script,
          btn: act,
          meta: $('#strokeMetaText')
        });
        return;
      }
      if (a === 'undo') { pad.strokes.pop(); redrawPad(); return; }
      if (a === 'clear') { pad.strokes = []; redrawPad(); return; }
    }
    var say = e.target.closest('[data-say]');
    if (say) { speak(say.dataset.say, 1); }
  });

  $('#padGuideToggle').addEventListener('change', function (e) {
    pad.guide = e.target.checked;
    padGuide.classList.toggle('is-off', !pad.guide);
  });

  document.addEventListener('keydown', function (e) {
    if (modal.open) {
      if (e.key === 'Escape') { closeModal(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepModal(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepModal(1); }
      return;
    }
    if (currentView === 'cards' && fc.deck.length) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); goCard(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goCard(1); }
    }
  });

  /* ---------- 따라쓰기 캔버스 ---------- */
  function sizePad() {
    if (!padCanvas || !padCanvas.clientWidth) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var w = padCanvas.clientWidth;
    var h = padCanvas.clientHeight;
    padCanvas.width = Math.round(w * dpr);
    padCanvas.height = Math.round(h * dpr);
    var ctx = padCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pad.ctx = ctx;
    redrawPad();
  }

  function redrawPad() {
    var ctx = pad.ctx;
    if (!ctx) return;
    var w = padCanvas.clientWidth;
    var h = padCanvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    var ink = getComputedStyle(document.documentElement).getPropertyValue('--pad-ink').trim() || '#2f4272';
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(7, Math.min(w, h) * 0.045);

    pad.strokes.forEach(function (stroke) {
      if (!stroke.length) return;
      if (stroke.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (var i = 1; i < stroke.length - 1; i++) {
        var mx = (stroke[i].x + stroke[i + 1].x) / 2;
        var my = (stroke[i].y + stroke[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, mx, my);
      }
      var last = stroke[stroke.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    });
  }

  function padPoint(e) {
    var r = padCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  padCanvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    padCanvas.setPointerCapture(e.pointerId);
    pad.drawing = true;
    pad.strokes.push([padPoint(e)]);
    redrawPad();
  });
  padCanvas.addEventListener('pointermove', function (e) {
    if (!pad.drawing) return;
    e.preventDefault();
    var pts = pad.strokes[pad.strokes.length - 1];
    if (!pts) return;
    var p = padPoint(e);
    var prev = pts[pts.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.6) return;
    pts.push(p);
    redrawPad();
  });
  function endStroke(e) {
    if (!pad.drawing) return;
    pad.drawing = false;
    try { padCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  }
  padCanvas.addEventListener('pointerup', endStroke);
  padCanvas.addEventListener('pointercancel', endStroke);
  padCanvas.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') endStroke(e); });

  window.addEventListener('resize', function () {
    if (modal.open) sizePad();
  });

  /* ======================================================================
     카드 학습
     ====================================================================== */
  var fc = { deck: [], idx: 0, flipped: false, hideTimer: 0, suppressClick: false };

  function rowOptions() {
    var buildOpts = function (list, label) {
      if (!list.length) return '';
      return '<optgroup label="' + label + '">' +
        list.map(function (r) { return '<option value="' + esc(r) + '">' + esc(r) + '</option>'; }).join('') +
        '</optgroup>';
    };
    return '<option value="all">전체 행</option>' +
      buildOpts(K.rows.seion, '청음') +
      buildOpts(K.rows.dakuon, '탁음·반탁음') +
      buildOpts(K.rows.yoon, '요음');
  }

  function kataFilterMatch(e) {
    if (S.prefs.fcKata === 'all') return true;
    var g = (X.kataGroup && X.kataGroup[e.k]) || 'new';
    if (S.prefs.fcKata === 'known') return g !== 'new';
    return g === 'new';
  }

  function buildDeck(shuffleDeck) {
    var script = S.prefs.fcScript;
    var filter = S.prefs.fcFilter;
    var row = S.prefs.fcRow;

    var pool = row === 'all' ? K.all.slice() : K.all.filter(function (e) { return e.row === row; });
    if (filter === 'wrong') pool = pool.filter(function (e) { return S.wrong[e.id]; });

    var cards = [];
    pool.forEach(function (e) {
      var sc = script === 'both' ? (Math.random() < 0.5 ? 'h' : 'k') : script;
      if (sc === 'k' && !kataFilterMatch(e)) return;
      if (filter === 'new' && isLearned(e.id, sc)) return;
      cards.push({ entry: e, script: sc });
    });

    fc.deck = shuffleDeck === false ? cards : shuffle(cards);
    fc.idx = 0;
    fc.flipped = false;
    renderCards();
  }

  function fcBackHTML(e, sc) {
    var hook = hookOf(e, sc);
    return '<div class="fc-face fc-back is-hidden" aria-hidden="true">' +
      '<span class="fc-script">' + (sc === 'k' ? 'カタカナ' : 'ひらがな') + ' · ' + esc(e.row) + '</span>' +
      artCardHTML(e, sc) +
      (hook ? '<p class="fc-hook">' + esc(hook) + '</p>' : '') +
      '<div class="fc-meta"><b>' + esc(e.ko) + '</b><span>' + esc(e.r) + '</span></div>' +
      '<p class="fc-mnemonic">' + jpify(mnemonicOf(e, sc)) + '</p>' +
    '</div>';
  }

  function renderCards() {
    var body = $('#fcBody');
    var total = fc.deck.length;
    $('#fcCount').textContent = total ? (fc.idx + 1) + ' / ' + total : '0 / 0';
    $('#fcKataSeg').hidden = S.prefs.fcScript !== 'k';

    if (!total) {
      var filter = S.prefs.fcFilter;
      var msg = filter === 'wrong'
        ? '오답노트가 비어 있어요. 퀴즈에서 틀린 글자가 여기에 모입니다.'
        : filter === 'new'
          ? '이 범위의 글자를 모두 외웠어요. 대단해요!'
          : '조건에 맞는 카드가 없어요.';
      body.innerHTML = '<div class="empty-state"><b>카드가 없습니다</b>' + msg + '</div>';
      return;
    }

    if (fc.idx >= total) fc.idx = 0;
    var card = fc.deck[fc.idx];
    var e = card.entry;
    var sc = card.script;

    body.innerHTML =
      '<div class="fc-stage" id="fcStage">' +
        '<button class="fc-nav prev" type="button" data-fc="prev" aria-label="이전 카드">‹</button>' +
        '<div class="flashcard" id="flashcard" role="button" tabindex="0" aria-label="카드를 눌러 뒤집기">' +
          '<div class="fc-inner">' +
            '<div class="fc-face fc-front">' +
              '<span class="fc-script">' + (sc === 'k' ? 'カタカナ' : 'ひらがな') + ' · ' + esc(e.row) + '</span>' +
              '<span class="fc-glyph">' + glyphOf(e, sc) + '</span>' +
              '<span class="fc-tap">눌러서 뒤집기</span>' +
            '</div>' +
            fcBackHTML(e, sc) +
          '</div>' +
        '</div>' +
        '<button class="fc-nav next" type="button" data-fc="next" aria-label="다음 카드">›</button>' +
      '</div>' +
      '<div class="fc-actions">' +
        '<button class="btn" type="button" data-fc="again">다시 볼래요</button>' +
        '<button class="btn ghost" type="button" data-fc="speak">발음 듣기</button>' +
        '<button class="btn ghost" type="button" data-fc="stroke">획순 보기</button>' +
        '<button class="btn primary" type="button" data-fc="got">외웠어요</button>' +
      '</div>';

    bindStage();
    if (S.prefs.autoSpeak) speak(glyphOf(e, sc), 0.9);
  }

  function setFlip(on) {
    var cardEl = $('#flashcard');
    if (!cardEl) return;
    var front = cardEl.querySelector('.fc-front');
    var back = cardEl.querySelector('.fc-back');
    if (!front || !back) return;
    if (fc.flipped === on) return;
    fc.flipped = on;
    clearTimeout(fc.hideTimer);
    front.classList.remove('is-hidden');
    back.classList.remove('is-hidden');
    front.setAttribute('aria-hidden', on ? 'true' : 'false');
    back.setAttribute('aria-hidden', on ? 'false' : 'true');
    cardEl.classList.toggle('is-flipped', on);
    cardEl.setAttribute('aria-label', on ? '카드를 눌러 앞면으로' : '카드를 눌러 뒤집기');
    fc.hideTimer = setTimeout(function () {
      (on ? front : back).classList.add('is-hidden');
    }, 330);
  }

  var fcDrag = { x: 0, y: 0, on: false };

  document.addEventListener('pointerup', function (ev) {
    if (!fcDrag.on) return;
    fcDrag.on = false;
    var dx = ev.clientX - fcDrag.x;
    var dy = ev.clientY - fcDrag.y;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      fc.suppressClick = true;
      setTimeout(function () { fc.suppressClick = false; }, 380);
      goCard(dx < 0 ? 1 : -1);
    }
  });
  document.addEventListener('pointercancel', function () { fcDrag.on = false; });

  function bindStage() {
    var stage = $('#fcStage');
    var cardEl = $('#flashcard');
    if (!stage || !cardEl) return;

    stage.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('[data-art], button')) return;
      fcDrag = { x: ev.clientX, y: ev.clientY, on: true };
    });

    cardEl.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-art], button')) return;
      if (fc.suppressClick) return;
      setFlip(!fc.flipped);
    });
    cardEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        setFlip(!fc.flipped);
      }
    });
  }

  function goCard(dir) {
    if (!fc.deck.length) return;
    stopAllStrokes();
    fc.idx = (fc.idx + dir + fc.deck.length) % fc.deck.length;
    fc.flipped = false;
    renderCards();
  }

  $('#fcBody').addEventListener('click', function (e) {
    var b = e.target.closest('[data-fc]');
    if (!b || !fc.deck.length) return;
    var act = b.dataset.fc;
    var card = fc.deck[fc.idx];
    if (!card) return;

    if (act === 'prev') { goCard(-1); return; }
    if (act === 'next') { goCard(1); return; }
    if (act === 'speak') { speak(glyphOf(card.entry, card.script), 1); return; }
    if (act === 'stroke') {
      var ch = glyphOf(card.entry, card.script);
      if (!STROKE.count(ch)) { toast('이 글자의 획순 자료는 아직 없어요.'); return; }
      if (!fc.flipped) {
        setFlip(true);
        setTimeout(function () {
          var artCard = $('#fcBody .fc-back .art-card');
          var svg = artCard && artCard.querySelector('.art-motion');
          var btn = artCard && artCard.querySelector('[data-art="stroke"]');
          if (svg) playStroke({ svg: svg, ch: ch, sc: card.script, btn: btn, meta: null });
        }, 420);
      } else {
        var artCard2 = $('#fcBody .fc-back .art-card');
        var svg2 = artCard2 && artCard2.querySelector('.art-motion');
        var btn2 = artCard2 && artCard2.querySelector('[data-art="stroke"]');
        if (svg2) playStroke({ svg: svg2, ch: ch, sc: card.script, btn: btn2, meta: null });
      }
      return;
    }
    if (act === 'got') {
      setLearned(card.entry.id, card.script, true);
      toast(glyphOf(card.entry, card.script) + ' 외웠어요로 표시했어요.');
    } else if (act === 'again') {
      setLearned(card.entry.id, card.script, false);
    }
    goCard(1);
  });

  $('#fcRow').addEventListener('change', function (e) {
    S.prefs.fcRow = e.target.value;
    save();
    buildDeck(true);
  });

  $('#fcRestart').addEventListener('click', function () {
    buildDeck(true);
    toast('카드를 다시 섞었어요.');
  });

  $('#fcAuto').addEventListener('change', function (e) {
    S.prefs.autoSpeak = e.target.checked;
    save();
    if (e.target.checked && fc.deck.length) speak(glyphOf(fc.deck[fc.idx].entry, fc.deck[fc.idx].script), 0.9);
  });

  bindSeg('script', function () { renderChart(); });
  bindSeg('set', function () { renderChart(); });
  bindSeg('fcScript', function () { buildDeck(false); });
  bindSeg('fcFilter', function () { buildDeck(true); });
  bindSeg('fcKata', function () { buildDeck(true); });

  $('#fcRow').innerHTML = rowOptions();
  $('#fcRow').value = S.prefs.fcRow;

  /* ======================================================================
     실전 퀴즈
     ====================================================================== */
  var quiz = { queue: [], idx: 0, answered: false, right: 0, streak: 0, maxStreak: 0, timer: 0, active: false };

  function renderQuizSetupHint() {
    var wrongN = Object.keys(S.wrong).length;
    $('#quizReady').textContent = '문제 10개 · 4지선다 · 오답노트 ' + wrongN + '자';
    $('#quizScriptRow').style.display = (S.prefs.quizMode === 'hira2kata' || S.prefs.quizMode === 'word') ? 'none' : '';
  }

  function makeQuestion(entry, mode, script) {
    var pool = S.prefs.quizScope === 'seion' ? K.seion : K.all;

    if (mode === 'kana2sound') {
      var answer = entry.ko;
      var opts = [answer];
      shuffle(pool.filter(function (e) { return e.ko !== answer; })).forEach(function (c) {
        if (opts.length < 4 && opts.indexOf(c.ko) === -1) opts.push(c.ko);
      });
      return {
        entry: entry,
        label: '이 글자의 발음은?',
        prompt: glyphOf(entry, script),
        isText: false,
        options: shuffle(opts).map(function (v) { return { v: v, kana: false }; }),
        answer: answer,
        answerDisplay: answer
      };
    }

    if (mode === 'sound2kana') {
      var ans2 = glyphOf(entry, script);
      var opts2 = [ans2];
      shuffle(pool.filter(function (e) { return e.id !== entry.id && glyphOf(e, script) !== ans2; })).forEach(function (c) {
        if (opts2.length < 4) opts2.push(glyphOf(c, script));
      });
      return {
        entry: entry,
        label: '이 발음의 글자는?',
        prompt: entry.ko,
        isText: true,
        options: shuffle(opts2).map(function (v) { return { v: v, kana: true }; }),
        answer: ans2,
        answerDisplay: ans2
      };
    }

    if (mode === 'word') {
      var exs = entry.ex && entry.ex.length ? entry.ex : [['', '', '']];
      var ex = exs[Math.floor(Math.random() * exs.length)];
      var meanings = [ex[2]];
      shuffle(pool).forEach(function (c) {
        if (meanings.length >= 4) return;
        (c.ex || []).forEach(function (e2) {
          if (meanings.length < 4 && meanings.indexOf(e2[2]) === -1) meanings.push(e2[2]);
        });
      });
      return {
        entry: entry,
        label: '이 단어의 뜻은?',
        prompt: ex[0],
        isText: false,
        klass: 'word',
        options: shuffle(meanings).map(function (v) { return { v: v, kana: false }; }),
        answer: ex[2],
        answerDisplay: ex[0] + ' = ' + ex[2],
        answerExtra: ex[1]
      };
    }

    var ans3 = entry.k;
    var opts3 = [ans3];
    shuffle(pool.filter(function (e) { return e.id !== entry.id; })).forEach(function (c) {
      if (opts3.length < 4 && opts3.indexOf(c.k) === -1) opts3.push(c.k);
    });
    return {
      entry: entry,
      label: '같은 소리의 카타카나는?',
      prompt: entry.h,
      isText: false,
      options: shuffle(opts3).map(function (v) { return { v: v, kana: true }; }),
      answer: ans3,
      answerDisplay: ans3,
      answerExtra: entry.ko
    };
  }

  function startQuiz() {
    clearTimeout(quiz.timer);
    var mode = S.prefs.quizMode;
    var script = S.prefs.quizScript;
    var pool = S.prefs.quizScope === 'seion' ? K.seion : K.all;
    var picks = shuffle(pool).slice(0, 10);

    quiz.queue = picks.map(function (e) { return makeQuestion(e, mode, script); });
    quiz.idx = 0;
    quiz.right = 0;
    quiz.streak = 0;
    quiz.maxStreak = 0;
    quiz.answered = false;
    quiz.active = true;

    $('#quizSetup').hidden = true;
    $('#quizResult').hidden = true;
    $('#quizPlay').hidden = false;
    renderQuestion();
  }

  function renderQuestion() {
    var q = quiz.queue[quiz.idx];
    if (!q) { finishQuiz(); return; }
    quiz.answered = false;

    $('#qCount').textContent = (quiz.idx + 1) + ' / ' + quiz.queue.length;
    $('#qBar').style.width = (quiz.idx / quiz.queue.length) * 100 + '%';
    $('#qStreak').textContent = '연속 ' + quiz.streak;
    $('#qStreak').classList.toggle('is-hot', quiz.streak >= 3);

    var main = $('#qMain');
    main.textContent = q.prompt;
    main.classList.toggle('text', !!q.isText);
    main.classList.toggle('word', q.klass === 'word');
    $('#qLabel').textContent = q.label;
    $('#qSub').textContent = q.entry.row + (q.entry.type === 'yoon' ? ' · 요음' : q.entry.type === 'dakuon' ? ' · 탁음' : '');
    $('#qFeedback').textContent = '';
    $('#qFeedback').className = 'q-feedback';

    $('#qOptions').innerHTML = q.options.map(function (o, i) {
      return '<button class="q-opt" type="button" data-i="' + i + '">' +
        (o.kana ? '<span class="kana">' + o.v + '</span>' : '<span class="ko-opt">' + o.v + '</span>') +
        '</button>';
    }).join('');
  }

  $('#qOptions').addEventListener('click', function (e) {
    var b = e.target.closest('.q-opt');
    if (!b) return;
    answerQuestion(parseInt(b.dataset.i, 10));
  });

  function answerQuestion(i) {
    if (quiz.answered) return;
    var q = quiz.queue[quiz.idx];
    if (!q) return;
    quiz.answered = true;

    var chosen = q.options[i];
    var ok = chosen && chosen.v === q.answer;
    var btns = $$('#qOptions .q-opt');

    btns.forEach(function (b, j) {
      b.disabled = true;
      var v = q.options[j].v;
      if (v === q.answer) b.classList.add('is-right');
      else if (j === i) b.classList.add('is-wrong');
      else b.classList.add('is-dim');
    });

    var fb = $('#qFeedback');
    if (ok) {
      quiz.right += 1;
      quiz.streak += 1;
      quiz.maxStreak = Math.max(quiz.maxStreak, quiz.streak);
      fb.textContent = quiz.streak >= 3 ? '정답! ' + quiz.streak + '연속 🔥' : '정답!';
      fb.className = 'q-feedback right';
    } else {
      quiz.streak = 0;
      fb.innerHTML = '정답은 <b>' + q.answerDisplay + '</b>' +
        (q.answerExtra ? ' (' + q.answerExtra + ')' : '') +
        '<span class="why">' + jpify(quizMnemonic(q.entry)) + '</span>';
      fb.className = 'q-feedback wrong';
      S.wrong[q.entry.id] = (S.wrong[q.entry.id] || 0) + 1;
      save();
      renderStatus();
    }

    var last = quiz.idx >= quiz.queue.length - 1;
    fb.insertAdjacentHTML('beforeend',
      '<button class="q-next" type="button" data-qnext="1">' +
      (last ? '결과 보기' : '다음 문제') + ' →</button>');

    $('#qStreak').textContent = '연속 ' + quiz.streak;
    $('#qStreak').classList.toggle('is-hot', quiz.streak >= 3);
    $('#qBar').style.width = ((quiz.idx + 1) / quiz.queue.length) * 100 + '%';

    quiz.timer = setTimeout(nextQuestion, ok ? 1100 : 2800);
  }

  function nextQuestion() {
    if (!quiz.active) return;
    clearTimeout(quiz.timer);
    quiz.idx += 1;
    if (quiz.idx >= quiz.queue.length) finishQuiz();
    else renderQuestion();
  }

  $('#qFeedback').addEventListener('click', function (e) {
    if (!e.target.closest('[data-qnext]')) return;
    if (!quiz.answered) return;
    nextQuestion();
  });

  function quizMnemonic(e) {
    var sc = S.prefs.quizMode === 'hira2kata' ? 'h' : S.prefs.quizScript;
    return mnemonicOf(e, sc);
  }

  function finishQuiz() {
    quiz.active = false;
    clearTimeout(quiz.timer);
    if (quiz.maxStreak > (S.streakBest || 0)) {
      S.streakBest = quiz.maxStreak;
      save();
    }
    renderStatus();

    var total = quiz.queue.length;
    var right = quiz.right;
    var rate = total ? Math.round((right / total) * 100) : 0;
    var title = '한 번 더 해 볼까요?';
    var desc = '틀린 글자는 오답노트에 저장해 두었어요.';
    if (rate === 100) { title = '완벽해요!'; desc = '10문제를 모두 맞혔습니다. 다음 범위로 넘어가 보세요.'; }
    else if (rate >= 80) { title = '아주 좋아요!'; desc = '거의 다 왔어요. 틀린 글자만 한 번 더 보면 됩니다.'; }
    else if (rate >= 50) { title = '절반 넘게 맞혔어요'; desc = '오답노트로 틀린 글자를 먼저 복습해 보세요.'; }

    $('#quizPlay').hidden = true;
    var res = $('#quizResult');
    res.hidden = false;
    res.innerHTML =
      '<div class="result">' +
        '<div class="result-score">' + right + '<small>/ ' + total + '</small></div>' +
        '<h3>' + title + '</h3>' +
        '<p>' + desc + '</p>' +
        '<div class="result-stats">' +
          '<div><b>' + rate + '%</b><span>정답률</span></div>' +
          '<div><b>' + quiz.maxStreak + '</b><span>최고 연속</span></div>' +
          '<div><b>' + Object.keys(S.wrong).length + '</b><span>오답노트</span></div>' +
        '</div>' +
        '<div class="result-actions">' +
          '<button class="btn primary" type="button" data-res="retry">한 번 더</button>' +
          '<button class="btn ghost" type="button" data-res="cards">오답노트로 복습</button>' +
          '<button class="btn ghost" type="button" data-res="setup">설정 바꾸기</button>' +
        '</div>' +
      '</div>';
  }

  $('#quizResult').addEventListener('click', function (e) {
    var b = e.target.closest('[data-res]');
    if (!b) return;
    var act = b.dataset.res;
    if (act === 'retry') { startQuiz(); }
    if (act === 'setup') {
      $('#quizResult').hidden = true;
      $('#quizSetup').hidden = false;
      renderQuizSetupHint();
    }
    if (act === 'cards') {
      setSeg('fcFilter', 'wrong');
      setSeg('fcScript', 'h');
      setView('cards');
      buildDeck(true);
    }
  });

  $('#quizStart').addEventListener('click', startQuiz);
  bindSeg('quizMode', function () { renderQuizSetupHint(); });
  bindSeg('quizScript');
  bindSeg('quizScope');

  /* ======================================================================
     짝짓기
     ====================================================================== */
  var match = {
    tiles: [], picked: [], matched: 0, pairs: 0, combo: 0, maxCombo: 0,
    attempts: 0, active: false, lock: false,
    acc: 0, started: false, t0: 0, timer: 0
  };

  function bestKey() { return S.prefs.matchMode + '_' + S.prefs.matchPairs; }

  function renderMatchBest() {
    var best = S.best[bestKey()];
    $('#matchBest').textContent = best
      ? '이 설정 최고 기록 ' + (best / 1000).toFixed(1) + '초'
      : '아직 기록이 없어요 · 첫 기록을 세워 보세요';
  }

  function startMatch() {
    var pairs = parseInt(S.prefs.matchPairs, 10) || 6;
    var mode = S.prefs.matchMode;
    var pool = shuffle(K.seion).slice(0, pairs);

    var tiles = [];
    pool.forEach(function (e) {
      if (mode === 'hira2kata') {
        tiles.push({ id: e.id, face: e.h, lang: 'jp' });
        tiles.push({ id: e.id, face: e.k, lang: 'jp' });
      } else {
        tiles.push({ id: e.id, face: e.h, lang: 'jp' });
        tiles.push({ id: e.id, face: e.ko, lang: 'kr' });
      }
    });

    match.tiles = shuffle(tiles);
    match.picked = [];
    match.matched = 0;
    match.pairs = pairs;
    match.combo = 0;
    match.maxCombo = 0;
    match.attempts = 0;
    match.active = true;
    match.lock = false;
    match.acc = 0;
    match.started = false;
    clearInterval(match.timer);
    match.timer = 0;

    $('#matchSetup').hidden = true;
    $('#matchResult').hidden = true;
    $('#matchPlay').hidden = false;
    $('#mTime').textContent = '0.0';
    $('#mCombo').textContent = '0';
    $('#mLeft').textContent = String(pairs);
    $('#board').innerHTML = match.tiles.map(function (t, i) {
      return '<button class="tile' + (t.lang === 'kr' ? ' kr' : '') + '" type="button" data-i="' + i + '" aria-label="' + esc(t.face) + '">' +
        '<span class="tile-num">' + (i + 1) + '</span>' + esc(t.face) + '</button>';
    }).join('');
  }

  function clockElapsed() {
    return match.acc + (match.started ? performance.now() - match.t0 : 0);
  }
  function tickClock() {
    $('#mTime').textContent = (clockElapsed() / 1000).toFixed(1);
  }
  function resumeClock() {
    if (!match.active || match.started) return;
    match.started = true;
    match.t0 = performance.now();
    clearInterval(match.timer);
    match.timer = setInterval(tickClock, 80);
  }
  function pauseClock() {
    if (!match.started) { clearInterval(match.timer); match.timer = 0; return; }
    match.acc += performance.now() - match.t0;
    match.started = false;
    clearInterval(match.timer);
    match.timer = 0;
  }

  $('#board').addEventListener('click', function (e) {
    var tile = e.target.closest('.tile');
    if (!tile || match.lock || !match.active) return;
    var i = parseInt(tile.dataset.i, 10);
    if (tile.classList.contains('is-matched') || tile.classList.contains('is-picked')) return;

    resumeClock();
    tile.classList.add('is-picked');
    match.picked.push(i);

    if (match.picked.length < 2) return;

    var a = match.picked[0];
    var b = match.picked[1];
    var ta = match.tiles[a];
    var tb = match.tiles[b];
    match.attempts += 1;

    if (ta.id === tb.id) {
      match.matched += 1;
      match.combo += 1;
      match.maxCombo = Math.max(match.maxCombo, match.combo);
      var els = $$('.tile');
      els[a].classList.remove('is-picked');
      els[b].classList.remove('is-picked');
      els[a].classList.add('is-matched');
      els[b].classList.add('is-matched');
      match.picked = [];
      $('#mCombo').textContent = String(match.combo);
      $('#mLeft').textContent = String(match.pairs - match.matched);

      if (match.matched >= match.pairs) finishMatch();
    } else {
      match.combo = 0;
      match.lock = true;
      var els2 = $$('.tile');
      els2[a].classList.add('is-wrong');
      els2[b].classList.add('is-wrong');
      $('#mCombo').textContent = '0';
      setTimeout(function () {
        els2[a].classList.remove('is-picked', 'is-wrong');
        els2[b].classList.remove('is-picked', 'is-wrong');
        match.picked = [];
        match.lock = false;
      }, 620);
    }
  });

  function finishMatch() {
    match.active = false;
    pauseClock();
    var ms = clockElapsed();
    tickClock();
    var key = bestKey();
    var prev = S.best[key];
    var isNew = !prev || ms < prev;
    if (isNew) { S.best[key] = Math.round(ms); save(); }

    var sec = (ms / 1000).toFixed(1);
    $('#matchPlay').hidden = true;
    var res = $('#matchResult');
    res.hidden = false;
    res.innerHTML =
      '<div class="result">' +
        '<div class="result-score">' + sec + '<small>초</small></div>' +
        '<h3>' + (isNew && prev ? '최고 기록 갱신!' : '클리어!') + '</h3>' +
        '<p>' + match.pairs + '쌍 완성 · ' + match.attempts + '번 시도</p>' +
        '<div class="result-stats">' +
          '<div><b>' + match.maxCombo + '</b><span>최대 콤보</span></div>' +
          '<div><b>' + sec + '초</b><span>이번 기록</span></div>' +
          '<div><b>' + (S.best[key] / 1000).toFixed(1) + '초</b><span>최고 기록</span></div>' +
        '</div>' +
        '<div class="result-actions">' +
          '<button class="btn primary" type="button" data-mres="again">한 판 더</button>' +
          '<button class="btn ghost" type="button" data-mres="setup">설정으로</button>' +
        '</div>' +
      '</div>';
    renderMatchBest();
  }

  $('#matchResult').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mres]');
    if (!b) return;
    if (b.dataset.mres === 'again') startMatch();
    else {
      $('#matchResult').hidden = true;
      $('#matchSetup').hidden = false;
    }
  });

  $('#matchQuit').addEventListener('click', function () {
    match.active = false;
    pauseClock();
    $('#matchPlay').hidden = true;
    $('#matchSetup').hidden = false;
  });

  $('#matchStart').addEventListener('click', startMatch);
  bindSeg('matchMode', function () { renderMatchBest(); });
  bindSeg('matchPairs', function () { renderMatchBest(); });
  bindSeg('modalScript', function () {
    if (!modal.open) return;
    stopAllStrokes();
    modal.script = S.prefs.modalScript === 'k' ? 'k' : 'h';
    fillModal(false);
  });

  /* ======================================================================
     헷갈리는 글자
     ====================================================================== */
  var TRAPS = [
    { ch: 'ー', title: '장음', desc: '가로 줄 하나로 앞 모음을 한 박자 더 끌어요. コーヒー(커피)' },
    { ch: 'ッ', title: '촉음', desc: '작게 쓴 ツ는 한 박자 멈춤. カッコ(괄호), ロボット(로봇)' },
    { ch: 'ン', title: '받침 응', desc: 'シ와 헷갈리면 단어가 무너져요. 점이 눕고 ↗로 올라갑니다.' }
  ];

  function renderConfuse() {
    $('#traps').innerHTML = TRAPS.map(function (t) {
      return '<div class="trap"><em>카타카나 3대 함정</em><b>' + t.ch + '</b><span>' + jpify(t.title) + ' · ' + jpify(t.desc) + '</span></div>';
    }).join('');

    $('#confuseList').innerHTML = (X.confusing || []).map(function (g) {
      var chips = g.chars.map(function (ch) {
        var hit = byGlyph[ch];
        if (!hit) return '';
        var e = hit.e;
        var other = hit.sc === 'k' ? e.h : e.k;
        return '<button class="cg-chip" type="button" data-open="' + esc(e.id) + '" data-sc="' + hit.sc + '">' +
          '<span class="ch">' + ch + '</span><span class="pair">' + other + '</span>' +
          '<span class="rd">' + esc(e.r) + '</span></button>';
      }).join('');
      return '<article class="cg-card">' +
        '<div class="cg-head"><h3>' + esc(g.title) + '</h3><span class="cg-badge">' + esc(g.badge) + '</span></div>' +
        '<div class="cg-chips">' + chips + '</div>' +
        '<p class="cg-rule">' + esc(g.rule) + '</p>' +
        '<span class="cg-cue">' + esc(g.visualCue) + '</span>' +
      '</article>';
    }).join('');

    renderPlan();
  }

  function renderPlan() {
    var items = X.roadmap || [];
    var done = items.filter(function (it) { return S.roadmap[it.id]; }).length;
    $('#planPct').textContent = items.length ? Math.round((done / items.length) * 100) + '%' : '0%';
    $('#planCount').textContent = done + ' / ' + items.length;
    $('#planList').innerHTML = items.map(function (it) {
      var on = !!S.roadmap[it.id];
      return '<li class="plan-item' + (on ? ' is-done' : '') + '" data-plan="' + esc(it.id) + '" role="checkbox" tabindex="0" aria-checked="' + (on ? 'true' : 'false') + '">' +
        '<span class="plan-box" aria-hidden="true">✓</span>' +
        '<span class="plan-text"><b><em>' + esc(it.day) + '</em>' + esc(it.title) + '</b><span>' + esc(it.desc) + '</span></span>' +
      '</li>';
    }).join('');
  }

  function togglePlan(id) {
    if (!id) return;
    S.roadmap[id] = !S.roadmap[id];
    save();
    renderPlan();
  }

  $('#planList').addEventListener('click', function (e) {
    var it = e.target.closest('[data-plan]');
    if (!it) return;
    togglePlan(it.dataset.plan);
  });
  $('#planList').addEventListener('keydown', function (e) {
    var it = e.target.closest('[data-plan]');
    if (!it) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePlan(it.dataset.plan); }
  });

  $('#confuseList').addEventListener('click', function (e) {
    var chip = e.target.closest('[data-open]');
    if (!chip) return;
    openModal(chip.dataset.open, chip.dataset.sc);
  });

  /* ======================================================================
     시작
     ====================================================================== */
  applyTheme();
  renderStatus();
  renderChart();
  renderQuizSetupHint();
  renderMatchBest();
  renderConfuse();
  paintSeg('modalScript', S.prefs.modalScript);

  $('#fcAuto').checked = !!S.prefs.autoSpeak;
  if (X.kataGroup) {
    var known = K.seion.filter(function (e) { return (X.kataGroup[e.k] || 'new') !== 'new'; }).length;
    var fresh = K.seion.length - known;
    $('#fcKataKnown').textContent = '이미 아는 글자';
    $('#fcKataFresh').textContent = '새로 외울 글자';
    $('#fcKataKnown').title = known + '자';
    $('#fcKataFresh').title = fresh + '자';
  }
  var strokeTotal = STROKE.paths ? Object.keys(STROKE.paths).length : 92;
  $('#fcHeadNote').textContent = '그림 ' + (ART.count || 47) + ' · 획순 ' + strokeTotal;
  buildDeck(false);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { if (modal.open) sizePad(); });
  }

  /* 모바일에서는 한 번 본 뒤에는 오십음도 안내를 접어 두어 표가 바로 보이게 */
  var guide = $('.chart-guide');
  if (guide) {
    if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches && S.prefs.guideSeen) {
      guide.open = false;
    }
    if (guide.open && !S.prefs.guideSeen) { S.prefs.guideSeen = true; save(); }
    guide.addEventListener('toggle', function () {
      if (guide.open && !S.prefs.guideSeen) { S.prefs.guideSeen = true; save(); }
    });
  }
})();
