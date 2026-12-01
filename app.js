/* ==========================================================================
   카나노트 — app.js
   상태 저장(localStorage) · 오십음도 · 상세 모달 · 따라쓰기 · 플래시카드 ·
   퀴즈 · 짝짓기
   ========================================================================== */
(function () {
  'use strict';

  const K = window.KANA;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const KEY = 'kananote.v1';

  /* ---------- 저장 ---------- */
  const DEFAULTS = {
    theme: 'auto',
    learnedH: [],
    learnedK: [],
    wrong: {},
    streakBest: 0,
    best: {},
    prefs: {
      script: 'both', set: 'seion',
      fcScript: 'h', fcFilter: 'all', fcRow: 'all',
      quizMode: 'kana2sound', quizScript: 'h', quizScope: 'seion',
      matchMode: 'hira2kata', matchPairs: '6',
      modalScript: 'h'
    }
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function deepMerge(base, over) {
    const out = Object.assign({}, base);
    if (!over || typeof over !== 'object') return out;
    Object.keys(over).forEach((k) => {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) &&
          base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
        out[k] = deepMerge(base[k], over[k]);
      } else {
        out[k] = over[k];
      }
    });
    return out;
  }

  let S = (function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return clone(DEFAULTS);
      return deepMerge(clone(DEFAULTS), JSON.parse(raw));
    } catch (e) {
      return clone(DEFAULTS);
    }
  })();

  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 저장 불가 */ }
    }, 120);
  }

  const learnedH = new Set(S.learnedH);
  const learnedK = new Set(S.learnedK);
  const isLearned = (id, sc) => (sc === 'k' ? learnedK : learnedH).has(id);

  function setLearned(id, sc, on) {
    const target = sc === 'k' ? learnedK : learnedH;
    if (on) target.add(id); else target.delete(id);
    S[sc === 'k' ? 'learnedK' : 'learnedH'] = Array.from(target);
    save();
    renderStatus();
  }

  const learnedCount = (sc) => K.seion.filter((e) => isLearned(e.id, sc)).length;
  const pct = (n, t) => Math.round((n / t) * 100);

  /* ---------- 작은 도구 ---------- */
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  let toastTimer = [];
  function toast(msg) {
    const layer = $('#toasts');
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    layer.appendChild(t);
    const kill = setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 320);
    }, 2100);
    toastTimer.push(kill);
    if (layer.children.length > 3) layer.firstElementChild.remove();
  }

  /* ---------- 테마 ---------- */
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  function resolvedTheme() {
    return S.theme === 'auto' ? (mq.matches ? 'dark' : 'light') : S.theme;
  }
  function applyTheme() {
    const t = resolvedTheme();
    document.documentElement.setAttribute('data-theme', t);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#13151c' : '#f6f1e6');
  }
  mq.addEventListener('change', () => { if (S.theme === 'auto') applyTheme(); });

  $('#themeBtn').addEventListener('click', () => {
    S.theme = resolvedTheme() === 'dark' ? 'light' : 'dark';
    save();
    applyTheme();
  });

  /* ---------- 발음 ---------- */
  const canSpeak = 'speechSynthesis' in window;
  let jaVoice = null;
  function pickVoice() {
    if (!canSpeak) return;
    const voices = window.speechSynthesis.getVoices() || [];
    jaVoice = voices.find((v) => /^ja[-_]JP/i.test(v.lang)) ||
              voices.find((v) => /^ja/i.test(v.lang)) || null;
  }
  if (canSpeak) {
    pickVoice();
    window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
  }
  function speak(text, rate) {
    if (!canSpeak) { toast('이 브라우저에서는 음성 재생을 지원하지 않아요.'); return; }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = rate || 1;
      if (jaVoice) u.voice = jaVoice;
      window.speechSynthesis.speak(u);
    } catch (e) { toast('발음을 재생하지 못했어요.'); }
  }
  if (canSpeak) {
    const probe = window.speechSynthesis.getVoices();
    if (!probe.length) {
      // 일부 브라우저는 첫 호출에서 빈 배열을 준다. 사용 시점에 다시 시도한다.
      setTimeout(() => { if (!window.speechSynthesis.getVoices().length) { /* 무음 */ } }, 600);
    }
  }

  /* ---------- 세그먼트 공통 ---------- */
  function paintSeg(name, val) {
    const group = $('[data-seg="' + name + '"]');
    if (!group) return;
    $$('button[data-value]', group).forEach((b) => {
      const on = b.dataset.value === String(val);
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
    const group = $('[data-seg="' + name + '"]');
    if (!group) return;
    paintSeg(name, S.prefs[name]);
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b) return;
      setSeg(name, b.dataset.value);
      if (cb) cb(b.dataset.value);
    });
  }

  /* ---------- 상단 진행 상황 ---------- */
  function renderStatus() {
    const nh = learnedCount('h');
    const nk = learnedCount('k');
    const total = K.seion.length;
    const wrongN = Object.keys(S.wrong).length;

    $('#hdrH').textContent = pct(nh, total) + '%';
    $('#hdrK').textContent = pct(nk, total) + '%';

    const status = $('#status');
    if (status) {
      status.innerHTML =
        '<div class="stat">' +
          '<div class="stat-top"><span>히라가나 ひらがな</span><b>' + pct(nh, total) + '<i>%</i></b></div>' +
          '<div class="bar"><i style="width:' + pct(nh, total) + '%"></i></div>' +
          '<small>' + nh + ' / ' + total + '자 암기</small>' +
        '</div>' +
        '<div class="stat">' +
          '<div class="stat-top"><span>카타카나 カタカナ</span><b>' + pct(nk, total) + '<i>%</i></b></div>' +
          '<div class="bar"><i style="width:' + pct(nk, total) + '%"></i></div>' +
          '<small>' + nk + ' / ' + total + '자 암기</small>' +
        '</div>' +
        '<div class="stat-side">' +
          '<div class="row"><span>퀴즈 최고 연속 정답</span><b>' + (S.streakBest || 0) + '문제</b></div>' +
          '<div class="row"><span>오답노트</span><b>' + wrongN + '자</b></div>' +
          '<div class="row"><button class="link" type="button" data-act="reset-all">학습 기록 초기화</button></div>' +
        '</div>';
    }
  }

  $('#status').addEventListener('click', (e) => {
    if (e.target.closest('[data-act="reset-all"]')) {
      const ok = window.confirm('외운 글자 표시와 오답노트, 최고 기록을 모두 지웁니다.\n이 브라우저에 저장된 학습 기록이 초기화됩니다.');
      if (!ok) return;
      learnedH.clear();
      learnedK.clear();
      S.learnedH = []; S.learnedK = []; S.wrong = {}; S.streakBest = 0; S.best = {};
      save();
      renderStatus();
      renderChart();
      buildDeck();
      toast('학습 기록을 초기화했어요.');
    }
  });

  /* ---------- 뷰 전환 ---------- */
  let currentView = 'chart';
  function setView(v) {
    if (v === currentView) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    currentView = v;
    $$('.tab').forEach((b) => {
      const on = b.dataset.view === v;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.view').forEach((s) => s.classList.toggle('is-on', s.id === 'view-' + v));
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (v === 'cards') buildDeck();
    if (v === 'quiz') renderQuizSetupHint();
    if (v === 'match') { renderMatchBest(); pauseClock(); }
    else { pauseClock(); }
  }
  $$('.tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $$('[data-go]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    setView(a.dataset.go);
  }));

  /* ======================================================================
     오십음도
     ====================================================================== */
  function glyphHTML(e, sc, script) {
    const showH = script !== 'k';
    const showK = script !== 'h';
    let out = '';
    if (showH) out += '<span class="glyph h' + (isLearned(e.id, 'h') ? ' is-learned' : '') + '">' + e.h + '</span>';
    if (showK) out += '<span class="glyph k' + (isLearned(e.id, 'k') ? ' is-learned' : '') + '">' + e.k + '</span>';
    return out;
  }

  /* 히라가나 → 가타카나 (행 이름 표시용) */
  function toKatakana(str) {
    return str.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  }

  function cellHTML(e, script) {
    const wide = e.r.length >= 3 || e.h.length > 1;
    const aria = (script === 'k' ? e.k : e.h) + ', 발음 ' + e.ko;
    return '<button type="button" class="kana-cell' + (wide ? ' wide' : '') + '" data-id="' + e.id + '" aria-label="' + aria + '">' +
      glyphHTML(e, null, script) +
      '<span class="romaji">' + e.r + '</span>' +
      '</button>';
  }

  function renderChart() {
    const set = S.prefs.set;
    const script = S.prefs.script;
    const list = K[set];
    const rows = K.rows[set];
    const isYoon = set === 'yoon';
    const cols = isYoon ? 3 : 5;
    const rowLabel = (r) => (script === 'k' ? toKatakana(r) : r);

    const table = $('#kanaTable');
    table.className = 'kana-table cols-' + cols + ' ' + (script === 'both' ? 'two' : 'one');

    let html = '<div class="kt-head"></div>';
    if (isYoon) {
      [['ゃ', 'ya'], ['ゅ', 'yu'], ['ょ', 'yo']].forEach((p) => {
        html += '<div class="kt-head">' + p[0] + '<small>' + p[1] + '</small></div>';
      });
    } else {
      [['a', '아'], ['i', '이'], ['u', '우'], ['e', '에'], ['o', '오']].forEach((p) => {
        html += '<div class="kt-head">' + p[0] + '<small>' + p[1] + '</small></div>';
      });
    }

    rows.forEach((row) => {
      html += '<div class="kt-rowlabel">' + rowLabel(row) + '</div>';
      const cells = [];
      list.forEach((e) => { if (e.row === row) cells[e.col] = e; });
      for (let i = 0; i < cols; i++) {
        html += cells[i] ? cellHTML(cells[i], script) : '<div class="kana-cell is-empty" aria-hidden="true"></div>';
      }
    });

    table.innerHTML = html;
  }

  $('#kanaTable').addEventListener('click', (e) => {
    const cell = e.target.closest('.kana-cell[data-id]');
    if (!cell) return;
    const script = S.prefs.script === 'both' ? (S.prefs.modalScript || 'h') : S.prefs.script;
    openModal(cell.dataset.id, script);
  });

  /* ======================================================================
     글자 상세 모달
     ====================================================================== */
  const modal = { open: false, entry: null, script: 'h' };
  const modalEl = $('#kanaModal');
  const padCanvas = $('#padCanvas');
  const padGuide = $('#padGuide');
  const pad = { ctx: null, strokes: [], drawing: false, guide: true };

  function openModal(id, script) {
    const entry = K.byId[id];
    if (!entry) return;
    modal.entry = entry;
    modal.script = script === 'k' ? 'k' : 'h';
    modal.open = true;
    modalEl.hidden = false;
    document.body.style.overflow = 'hidden';
    setSeg('modalScript', modal.script);
    fillModal(true);
    modalEl.querySelector('.modal-panel').scrollTop = 0;
    setTimeout(() => { sizePad(); }, 30);
    const panel = modalEl.querySelector('.modal-panel');
    panel.setAttribute('tabindex', '-1');
    if (panel) panel.focus({ preventScroll: true });
  }

  function fillModal(clearPad) {
    const e = modal.entry;
    const sc = modal.script;
    if (!e) return;

    $('#modalRow').textContent = e.row;
    const big = $('#modalKana');
    big.textContent = K.glyph(e, sc);
    big.classList.toggle('small-glyph', e.h.length > 1);
    $('#modalRomaji').textContent = e.r;
    $('#modalKo').textContent = e.ko;

    const mnemonic = (sc === 'k' ? e.mk : e.mh) || e.note || '';
    $('#modalMnemonic').textContent = mnemonic;

    const noteEl = $('#modalNote');
    if (e.note) { noteEl.textContent = e.note; noteEl.hidden = false; }
    else { noteEl.hidden = true; }

    padGuide.textContent = K.glyph(e, sc);
    padGuide.setAttribute('data-long', e.h.length > 1 ? '1' : '0');
    padGuide.classList.toggle('is-off', !pad.guide);

    const learned = isLearned(e.id, sc);
    const btn = $('#modalLearned');
    btn.classList.toggle('is-done', learned);
    btn.textContent = (sc === 'k' ? '카타카나' : '히라가나') + (learned ? ' 외웠어요 ✓' : ' 외웠어요');

    $('#modalEx').innerHTML = e.ex.map((ex) =>
      '<li><span class="w">' + ex[0] + '</span><span class="r">' + ex[1] + '</span>' +
      '<span class="m">' + ex[2] + '</span>' +
      '<button class="play" type="button" data-say="' + ex[0] + '" aria-label="' + ex[0] + ' 발음 듣기">' +
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5.5 6.5 9H3.5v6h3L11 18.5V5.5Z"/><path d="M15 9.2a4 4 0 0 1 0 5.6"/></svg></button></li>'
    ).join('');

    if (clearPad) { pad.strokes = []; }
    sizePad();
  }

  function closeModal() {
    if (!modal.open) return;
    modal.open = false;
    modalEl.hidden = true;
    document.body.style.overflow = '';
    if (canSpeak) window.speechSynthesis.cancel();
  }

  function stepModal(dir) {
    if (!modal.entry) return;
    const list = K.setOf(modal.entry.id);
    const i = list.indexOf(modal.entry);
    const next = list[(i + dir + list.length) % list.length];
    modal.entry = next;
    fillModal(true);
    modalEl.querySelector('.modal-panel').scrollTop = 0;
  }

  modalEl.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'close') { closeModal(); return; }
      if (a === 'prev') { stepModal(-1); return; }
      if (a === 'next') { stepModal(1); return; }
      if (a === 'speak') { speak(K.glyph(modal.entry, modal.script), parseFloat(act.dataset.rate) || 1); return; }
      if (a === 'learned') {
        const on = !isLearned(modal.entry.id, modal.script);
        setLearned(modal.entry.id, modal.script, on);
        fillModal(false);
        renderChart();
        if (on) toast((modal.script === 'k' ? '카타카나 ' : '히라가나 ') + K.glyph(modal.entry, modal.script) + ' 외웠어요로 표시했어요.');
        return;
      }
      if (a === 'undo') {
        pad.strokes.pop();
        redrawPad();
        return;
      }
      if (a === 'clear') {
        pad.strokes = [];
        redrawPad();
        return;
      }
    }
    const say = e.target.closest('[data-say]');
    if (say) { speak(say.dataset.say, 1); }
  });

  $('#padGuideToggle').addEventListener('change', (e) => {
    pad.guide = e.target.checked;
    padGuide.classList.toggle('is-off', !pad.guide);
  });

  document.addEventListener('keydown', (e) => {
    if (!modal.open) return;
    if (e.key === 'Escape') { closeModal(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepModal(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepModal(1); }
  });

  /* ---------- 따라쓰기 캔버스 ---------- */
  function sizePad() {
    if (!padCanvas || !padCanvas.clientWidth) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = padCanvas.clientWidth;
    const h = padCanvas.clientHeight;
    padCanvas.width = Math.round(w * dpr);
    padCanvas.height = Math.round(h * dpr);
    const ctx = padCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pad.ctx = ctx;
    redrawPad();
  }

  function redrawPad() {
    const ctx = pad.ctx;
    if (!ctx) return;
    const w = padCanvas.clientWidth;
    const h = padCanvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--pad-ink').trim() || '#2f4272';
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(7, Math.min(w, h) * 0.045);

    pad.strokes.forEach((stroke) => {
      if (!stroke.length) return;
      if (stroke.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length - 1; i++) {
        const mx = (stroke[i].x + stroke[i + 1].x) / 2;
        const my = (stroke[i].y + stroke[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, mx, my);
      }
      const last = stroke[stroke.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    });
  }

  function padPoint(e) {
    const r = padCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  padCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    padCanvas.setPointerCapture(e.pointerId);
    pad.drawing = true;
    pad.strokes.push([padPoint(e)]);
    redrawPad();
  });
  padCanvas.addEventListener('pointermove', (e) => {
    if (!pad.drawing) return;
    e.preventDefault();
    const pts = pad.strokes[pad.strokes.length - 1];
    if (!pts) return;
    const p = padPoint(e);
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.6) return;
    pts.push(p);
    redrawPad();
  });
  const endStroke = (e) => {
    if (!pad.drawing) return;
    pad.drawing = false;
    try { padCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  };
  padCanvas.addEventListener('pointerup', endStroke);
  padCanvas.addEventListener('pointercancel', endStroke);
  padCanvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') endStroke(e); });

  window.addEventListener('resize', () => {
    if (modal.open) sizePad();
  });

  /* ======================================================================
     플래시카드
     ====================================================================== */
  const fc = { deck: [], idx: 0 };

  function rowOptions() {
    const build = (list, label) => {
      if (!list.length) return '';
      return '<optgroup label="' + label + '">' +
        list.map((r) => '<option value="' + r + '">' + r + '</option>').join('') +
        '</optgroup>';
    };
    return '<option value="all">전체 행</option>' +
      build(K.rows.seion, '청음') +
      build(K.rows.dakuon, '탁음·반탁음') +
      build(K.rows.yoon, '요음');
  }

  function buildDeck(shuffleDeck = true) {
    const script = S.prefs.fcScript;
    const filter = S.prefs.fcFilter;
    const row = S.prefs.fcRow;

    let pool = row === 'all' ? K.all.slice() : K.all.filter((e) => e.row === row);
    if (filter === 'wrong') pool = pool.filter((e) => S.wrong[e.id]);

    let cards = [];
    pool.forEach((e) => {
      const sc = script === 'both' ? (Math.random() < 0.5 ? 'h' : 'k') : script;
      if (filter === 'new' && isLearned(e.id, sc)) return;
      cards.push({ entry: e, script: sc });
    });

    fc.deck = shuffleDeck ? shuffle(cards) : cards;
    fc.idx = 0;
    renderCards();
  }

  function renderCards() {
    const body = $('#fcBody');
    const total = fc.deck.length;
    $('#fcCount').textContent = total ? (fc.idx + 1) + ' / ' + total : '0 / 0';

    if (!total) {
      const filter = S.prefs.fcFilter;
      const msg = filter === 'wrong'
        ? '오답노트가 비어 있어요. 퀴즈에서 틀린 글자가 여기에 모입니다.'
        : filter === 'new'
          ? '이 범위의 글자를 모두 외웠어요. 대단해요!'
          : '조건에 맞는 카드가 없어요.';
      body.innerHTML = '<div class="empty-state"><b>카드가 없습니다</b>' + msg + '</div>';
      return;
    }

    if (fc.idx >= total) fc.idx = 0;
    const card = fc.deck[fc.idx];
    const e = card.entry;
    const sc = card.script;
    const mnemonic = (sc === 'k' ? e.mk : e.mh) || e.note || '';

    body.innerHTML =
      '<div class="flash-stage">' +
        '<button class="flashcard" id="flashcard" type="button" aria-label="카드를 눌러 뒤집기">' +
          '<div class="fc-inner">' +
            '<div class="fc-face fc-front">' +
              '<span class="fc-script">' + (sc === 'k' ? 'カタカナ' : 'ひらがな') + ' · ' + e.row + '</span>' +
              '<span class="fc-glyph">' + K.glyph(e, sc) + '</span>' +
              '<span class="fc-tap">눌러서 뒤집기</span>' +
            '</div>' +
            '<div class="fc-face fc-back" aria-hidden="true">' +
              '<span class="fc-script">' + (sc === 'k' ? 'カタカナ' : 'ひらがな') + ' · ' + e.row + '</span>' +
              '<span class="fc-ko">' + e.ko + '</span>' +
              '<span class="fc-romaji">' + e.r + '</span>' +
              '<span class="fc-mnemonic">' + mnemonic + '</span>' +
            '</div>' +
          '</div>' +
        '</button>' +
      '</div>' +
      '<div class="fc-actions">' +
        '<button class="btn" type="button" data-fc="again">다시 볼래요</button>' +
        '<button class="btn ghost" type="button" data-fc="speak" aria-label="발음 듣기">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5.5 6.5 9H3.5v6h3L11 18.5V5.5Z"/><path d="M15 9.2a4 4 0 0 1 0 5.6"/></svg>' +
          '발음</button>' +
        '<button class="btn primary" type="button" data-fc="got">외웠어요</button>' +
      '</div>';

    const cardEl = $('#flashcard');
    cardEl.addEventListener('click', () => {
      const flipped = cardEl.classList.toggle('is-flipped');
      const front = cardEl.querySelector('.fc-front');
      const back = cardEl.querySelector('.fc-back');
      if (front) front.setAttribute('aria-hidden', flipped ? 'true' : 'false');
      if (back) back.setAttribute('aria-hidden', flipped ? 'false' : 'true');
    });
  }

  $('#fcBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fc]');
    if (!b || !fc.deck.length) return;
    const card = fc.deck[fc.idx];
    if (!card) return;
    const act = b.dataset.fc;
    if (act === 'speak') { speak(K.glyph(card.entry, card.script), 1); return; }
    if (act === 'got') {
      setLearned(card.entry.id, card.script, true);
    } else if (act === 'again') {
      setLearned(card.entry.id, card.script, false);
    }
    fc.idx = (fc.idx + 1) % fc.deck.length;
    renderCards();
  });

  $('#fcRow').addEventListener('change', (e) => {
    S.prefs.fcRow = e.target.value;
    save();
    buildDeck();
  });

  $('#fcRestart').addEventListener('click', () => {
    buildDeck(true);
    toast('카드를 다시 섞었어요.');
  });

  bindSeg('script', () => renderChart());
  bindSeg('set', () => renderChart());
  bindSeg('fcScript', () => buildDeck());
  bindSeg('fcFilter', () => buildDeck());

  $('#fcRow').innerHTML = rowOptions();
  $('#fcRow').value = S.prefs.fcRow;

  /* ======================================================================
     퀴즈
     ====================================================================== */
  const quiz = { queue: [], idx: 0, answered: false, right: 0, streak: 0, maxStreak: 0, timer: 0, active: false };

  function renderQuizSetupHint() {
    const wrongN = Object.keys(S.wrong).length;
    $('#quizReady').textContent = '문제 10개 · 4지선다 · 오답노트 ' + wrongN + '자';
    $('#quizScriptRow').style.display = S.prefs.quizMode === 'hira2kata' ? 'none' : '';
  }

  function makeQuestion(entry, mode, script) {
    const pool = S.prefs.quizScope === 'seion' ? K.seion : K.all;

    if (mode === 'kana2sound') {
      const answer = entry.ko;
      const opts = [answer];
      shuffle(pool.filter((e) => e.ko !== answer)).forEach((c) => {
        if (opts.length < 4 && opts.indexOf(c.ko) === -1) opts.push(c.ko);
      });
      return {
        entry,
        label: '이 글자의 발음은?',
        prompt: K.glyph(entry, script),
        isText: false,
        options: shuffle(opts).map((v) => ({ v, kana: false })),
        answer,
        answerDisplay: answer
      };
    }

    if (mode === 'sound2kana') {
      const answer = K.glyph(entry, script);
      const opts = [answer];
      shuffle(pool.filter((e) => e.id !== entry.id && K.glyph(e, script) !== answer)).forEach((c) => {
        if (opts.length < 4) opts.push(K.glyph(c, script));
      });
      return {
        entry,
        label: '이 발음의 글자는?',
        prompt: entry.ko,
        isText: true,
        options: shuffle(opts).map((v) => ({ v, kana: true })),
        answer,
        answerDisplay: answer
      };
    }

    // hira2kata
    const answer = entry.k;
    const opts = [answer];
    shuffle(pool.filter((e) => e.id !== entry.id)).forEach((c) => {
      if (opts.length < 4 && opts.indexOf(c.k) === -1) opts.push(c.k);
    });
    return {
      entry,
      label: '같은 소리의 카타카나는?',
      prompt: entry.h,
      isText: false,
      options: shuffle(opts).map((v) => ({ v, kana: true })),
      answer,
      answerDisplay: answer,
      answerExtra: entry.ko
    };
  }

  function startQuiz() {
    clearTimeout(quiz.timer);
    const mode = S.prefs.quizMode;
    const script = S.prefs.quizScript;
    const pool = S.prefs.quizScope === 'seion' ? K.seion : K.all;
    const picks = shuffle(pool).slice(0, 10);

    quiz.queue = picks.map((e) => makeQuestion(e, mode, script));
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
    const q = quiz.queue[quiz.idx];
    if (!q) { finishQuiz(); return; }
    quiz.answered = false;

    $('#qCount').textContent = (quiz.idx + 1) + ' / ' + quiz.queue.length;
    $('#qBar').style.width = (quiz.idx / quiz.queue.length) * 100 + '%';
    $('#qStreak').textContent = '연속 ' + quiz.streak;
    $('#qStreak').classList.toggle('is-hot', quiz.streak >= 3);

    const main = $('#qMain');
    main.textContent = q.prompt;
    main.classList.toggle('text', !!q.isText);
    $('#qLabel').textContent = q.label;
    $('#qSub').textContent = q.entry.row + (q.entry.type === 'yoon' ? ' · 요음' : q.entry.type === 'dakuon' ? ' · 탁음' : '');
    $('#qFeedback').textContent = '';
    $('#qFeedback').className = 'q-feedback';

    $('#qOptions').innerHTML = q.options.map((o, i) =>
      '<button class="q-opt" type="button" data-i="' + i + '">' +
      (o.kana ? '<span class="kana">' + o.v + '</span>' : '<span class="ko-opt">' + o.v + '</span>') +
      '</button>'
    ).join('');
  }

  $('#qOptions').addEventListener('click', (e) => {
    const b = e.target.closest('.q-opt');
    if (!b) return;
    answerQuestion(parseInt(b.dataset.i, 10));
  });

  function answerQuestion(i) {
    if (quiz.answered) return;
    const q = quiz.queue[quiz.idx];
    if (!q) return;
    quiz.answered = true;

    const chosen = q.options[i];
    const ok = chosen && chosen.v === q.answer;
    const btns = $$('#qOptions .q-opt');

    btns.forEach((b, j) => {
      b.disabled = true;
      const v = q.options[j].v;
      if (v === q.answer) b.classList.add('is-right');
      else if (j === i) b.classList.add('is-wrong');
      else b.classList.add('is-dim');
    });

    const fb = $('#qFeedback');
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
        '<span class="why">' + ((modalScriptMnemonic(q.entry)) || '') + '</span>';
      fb.className = 'q-feedback wrong';
      S.wrong[q.entry.id] = (S.wrong[q.entry.id] || 0) + 1;
      save();
      renderStatus();
    }

    $('#qStreak').textContent = '연속 ' + quiz.streak;
    $('#qStreak').classList.toggle('is-hot', quiz.streak >= 3);
    $('#qBar').style.width = ((quiz.idx + 1) / quiz.queue.length) * 100 + '%';

    quiz.timer = setTimeout(() => {
      quiz.idx += 1;
      if (quiz.idx >= quiz.queue.length) finishQuiz();
      else renderQuestion();
    }, ok ? 780 : 1450);
  }

  function modalScriptMnemonic(e) {
    const sc = S.prefs.quizMode === 'hira2kata' ? 'h' : S.prefs.quizScript;
    return sc === 'k' ? e.mk : e.mh;
  }

  function finishQuiz() {
    quiz.active = false;
    clearTimeout(quiz.timer);
    if (quiz.maxStreak > (S.streakBest || 0)) {
      S.streakBest = quiz.maxStreak;
      save();
    }
    renderStatus();

    const total = quiz.queue.length;
    const right = quiz.right;
    const rate = total ? Math.round((right / total) * 100) : 0;
    let title = '한 번 더 해 볼까요?';
    let desc = '틀린 글자는 오답노트에 저장해 두었어요.';
    if (rate === 100) { title = '완벽해요!'; desc = '10문제를 모두 맞혔습니다. 다음 범위로 넘어가 보세요.'; }
    else if (rate >= 80) { title = '아주 좋아요!'; desc = '거의 다 왔어요. 틀린 글자만 한 번 더 보면 됩니다.'; }
    else if (rate >= 50) { title = '절반 넘게 맞혔어요'; desc = '오답노트로 틀린 글자를 먼저 복습해 보세요.'; }

    $('#quizPlay').hidden = true;
    const res = $('#quizResult');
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

  $('#quizResult').addEventListener('click', (e) => {
    const b = e.target.closest('[data-res]');
    if (!b) return;
    const act = b.dataset.res;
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
      buildDeck();
    }
  });

  $('#quizStart').addEventListener('click', startQuiz);
  bindSeg('quizMode', () => renderQuizSetupHint());
  bindSeg('quizScript');
  bindSeg('quizScope');

  /* ======================================================================
     짝짓기
     ====================================================================== */
  const match = {
    tiles: [], picked: [], matched: 0, pairs: 0, combo: 0, maxCombo: 0,
    attempts: 0, active: false, lock: false,
    acc: 0, started: false, t0: 0, timer: 0
  };

  function bestKey() { return S.prefs.matchMode + '_' + S.prefs.matchPairs; }

  function renderMatchBest() {
    const best = S.best[bestKey()];
    const n = Object.keys(S.best).length;
    $('#matchBest').textContent = best
      ? '이 설정 최고 기록 ' + (best / 1000).toFixed(1) + '초'
      : '아직 기록이 없어요 · 첫 기록을 세워 보세요' + (n ? '' : '');
  }

  function startMatch() {
    const pairs = parseInt(S.prefs.matchPairs, 10) || 6;
    const mode = S.prefs.matchMode;
    const pool = shuffle(K.seion).slice(0, pairs);

    let tiles = [];
    pool.forEach((e) => {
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
    $('#board').innerHTML = match.tiles.map((t, i) =>
      '<button class="tile' + (t.lang === 'kr' ? ' kr' : '') + '" type="button" data-i="' + i + '" aria-label="' + t.face + '">' +
      '<span class="tile-num">' + (i + 1) + '</span>' + t.face + '</button>'
    ).join('');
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

  $('#board').addEventListener('click', (e) => {
    const tile = e.target.closest('.tile');
    if (!tile || match.lock || !match.active) return;
    const i = parseInt(tile.dataset.i, 10);
    if (tile.classList.contains('is-matched') || tile.classList.contains('is-picked')) return;

    resumeClock();
    tile.classList.add('is-picked');
    match.picked.push(i);

    if (match.picked.length < 2) return;

    const [a, b] = match.picked;
    const ta = match.tiles[a];
    const tb = match.tiles[b];
    match.attempts += 1;

    if (ta.id === tb.id) {
      match.matched += 1;
      match.combo += 1;
      match.maxCombo = Math.max(match.maxCombo, match.combo);
      $$('.tile')[a].classList.remove('is-picked');
      $$('.tile')[b].classList.remove('is-picked');
      $$('.tile')[a].classList.add('is-matched');
      $$('.tile')[b].classList.add('is-matched');
      match.picked = [];
      $('#mCombo').textContent = String(match.combo);
      $('#mLeft').textContent = String(match.pairs - match.matched);

      if (match.matched >= match.pairs) finishMatch();
    } else {
      match.combo = 0;
      match.lock = true;
      const els = $$('.tile');
      els[a].classList.add('is-wrong');
      els[b].classList.add('is-wrong');
      $('#mCombo').textContent = '0';
      setTimeout(() => {
        els[a].classList.remove('is-picked', 'is-wrong');
        els[b].classList.remove('is-picked', 'is-wrong');
        match.picked = [];
        match.lock = false;
      }, 620);
    }
  });

  function finishMatch() {
    match.active = false;
    pauseClock();
    const ms = clockElapsed();
    tickClock();
    const key = bestKey();
    const prev = S.best[key];
    const isNew = !prev || ms < prev;
    if (isNew) { S.best[key] = Math.round(ms); save(); }

    const sec = (ms / 1000).toFixed(1);
    $('#matchPlay').hidden = true;
    const res = $('#matchResult');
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

  $('#matchResult').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mres]');
    if (!b) return;
    if (b.dataset.mres === 'again') startMatch();
    else {
      $('#matchResult').hidden = true;
      $('#matchSetup').hidden = false;
    }
  });

  $('#matchQuit').addEventListener('click', () => {
    match.active = false;
    pauseClock();
    $('#matchPlay').hidden = true;
    $('#matchSetup').hidden = false;
  });

  $('#matchStart').addEventListener('click', startMatch);
  bindSeg('matchMode', () => renderMatchBest());
  bindSeg('matchPairs', () => renderMatchBest());
  bindSeg('modalScript', () => {
    if (!modal.open) return;
    modal.script = S.prefs.modalScript === 'k' ? 'k' : 'h';
    fillModal(false);
  });

  /* ======================================================================
     시작
     ====================================================================== */
  applyTheme();
  renderStatus();
  renderChart();
  renderQuizSetupHint();
  renderMatchBest();
  buildDeck(false);
  paintSeg('modalScript', S.prefs.modalScript);

  // 폰트 로드 후 캔버스 가이드 크기 보정
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { if (modal.open) sizePad(); });
  }
})();
