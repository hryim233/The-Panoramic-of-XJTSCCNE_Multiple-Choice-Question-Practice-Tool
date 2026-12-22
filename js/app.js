/* 习概选择题刷题 · 本地存储版
 * 数据全部保存在 localStorage，无任何网络请求。 */
(function () {
'use strict';

var DATA = window.QUIZ_DATA;           // {sections:[{id,title,short}], questions:[...]}
var QS = DATA.questions.map(function (q, i) { q._i = i; return q; });
var SECMAP = {}; DATA.sections.forEach(function (s) { SECMAP[s.title] = s; });

var LS_KEY = 'xigai_quiz_v1';

/* ---------------- state ---------------- */
function defaultState() {
  return {
    wrong: {},        // qIndex -> {n: 连对次数, last: 'ABCD', history:[last answers]}
    done: {},         // qIndex -> {attempts, correct}
    sessions: [],     // 最近批次记录 {t, total, right}
    daylog: {},       // 'YYYY-MM-DD' -> {answered, right}
    settings: { graduateN: 2 },
    lastSetup: null
  };
}
var S = load();
function load() {
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (!raw) return defaultState();
    var d = JSON.parse(raw);
    var base = defaultState();
    for (var k in base) if (d[k] === undefined) d[k] = base[k];
    return d;
  } catch (e) { return defaultState(); }
}
var saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(function () {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); }
    catch (e) { toast('保存失败：localStorage 空间不足'); }
  }, 150);
}

/* ---------------- helpers ---------------- */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function normAns(a) { return a.split('').sort().join(''); }
function toast(msg) {
  var t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 2200);
}
function secShort(title) { return SECMAP[title] ? SECMAP[title].short : title; }
function secId(title) { return SECMAP[title] ? SECMAP[title].id : ''; }

function wrongCount() { return Object.keys(S.wrong).length; }
function refreshBadge() { $('wrongBadge').textContent = wrongCount(); }

/* ---------------- tabs ---------------- */
var tabs = document.querySelectorAll('.tab');
tabs.forEach(function (tb) {
  tb.addEventListener('click', function () {
    tabs.forEach(function (x) { x.classList.remove('active'); });
    tb.classList.add('active');
    document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
    $('view-' + tb.dataset.view).classList.add('active');
    if (tb.dataset.view === 'wrong') renderWrongBook();
    if (tb.dataset.view === 'stats') renderStats();
    if (tb.dataset.view === 'practice') renderChapterGrid();
  });
});
function switchTab(v) { document.querySelector('.tab[data-view="' + v + '"]').click(); }

/* ---------------- setup panel ---------------- */
function chapterCounts() {
  var c = {};
  QS.forEach(function (q, i) {
    c[q.chapter] = c[q.chapter] || { total: 0, wrong: 0 };
    c[q.chapter].total++;
    if (S.wrong[i]) c[q.chapter].wrong++;
  });
  return c;
}
function renderChapterGrid() {
  var grid = $('chapterGrid');
  var counts = chapterCounts();
  var saved = S.lastSetup;
  grid.innerHTML = DATA.sections.map(function (s) {
    var c = counts[s.title] || { total: 0, wrong: 0 };
    var checked = saved ? (saved.chapters && saved.chapters.indexOf(s.title) >= 0) : true;
    return '<label class="check"><input type="checkbox" class="chap-cb" value="' + esc(s.title) + '"' + (checked ? ' checked' : '') + '>' +
      '<span>' + esc((s.title.match(/^(导论|第[一二三四五六七八九十]+章)/) || [''])[0]) + ' · ' + esc(s.short) + '</span>' +
      '<span class="cnt">' + c.total + '题' + (c.wrong ? ' <b style="color:var(--bad)">错' + c.wrong + '</b>' : '') + '</span></label>';
  }).join('');
  updatePoolHint();
}
function selectedChapters() {
  return Array.prototype.map.call(document.querySelectorAll('.chap-cb:checked'), function (cb) { return cb.value; });
}
function pool() {
  var chs = selectedChapters();
  var wantSingle = $('typeSingle').checked, wantMulti = $('typeMulti').checked;
  return QS.filter(function (q) {
    return chs.indexOf(q.chapter) >= 0 && ((q.type === '单选题' && wantSingle) || (q.type === '多选题' && wantMulti));
  });
}
function updatePoolHint() {
  var n = pool().length;
  $('poolHint').textContent = '当前范围共 ' + n + ' 题' + (n ? '' : '（请至少勾选一个章节并选择题型）');
}
document.addEventListener('change', function (e) {
  if (e.target.closest('#setupPanel')) updatePoolHint();
});
$('selAll').addEventListener('click', function () { document.querySelectorAll('.chap-cb').forEach(function (c) { c.checked = true; }); updatePoolHint(); });
$('selNone').addEventListener('click', function () { document.querySelectorAll('.chap-cb').forEach(function (c) { c.checked = false; }); updatePoolHint(); });
$('selWrongOnly').addEventListener('click', function () {
  var counts = chapterCounts();
  document.querySelectorAll('.chap-cb').forEach(function (c) {
    c.checked = (counts[c.value] || {}).wrong > 0;
  });
  updatePoolHint();
});

/* ---------------- quiz engine ---------------- */
var quiz = null; // {list:[q], mode:'instant'|'exam', idx, picks:{}, results:{}, marked:{}}

$('startBtn').addEventListener('click', function () { startQuiz(pool(), document.querySelector('input[name="submitMode"]:checked').value === 'instant' ? 'instant' : 'exam'); });

function startQuiz(baseList, mode) {
  var list = baseList.slice();
  if (document.querySelector('input[name="orderMode"][value="shuf"]').checked || mode === 'wrongdrill') list = shuffle(list);
  var numMode = document.querySelector('input[name="countMode"]:checked');
  if (numMode && numMode.value === 'num' && mode !== 'wrongdrill') {
    var n = Math.max(1, Math.min(parseInt($('randCount').value, 10) || 30, list.length));
    list = shuffle(list).slice(0, n);
  }
  if (!list.length) { toast('没有符合范围的题目'); return; }
  S.lastSetup = {
    chapters: selectedChapters(),
    typeSingle: $('typeSingle').checked, typeMulti: $('typeMulti').checked,
    countMode: numMode ? numMode.value : 'all', randCount: $('randCount').value,
    orderMode: document.querySelector('input[name="orderMode"]:checked').value,
    submitMode: mode === 'instant' ? 'instant' : 'exam'
  };
  save();
  quiz = { list: list, mode: mode, idx: 0, picks: {}, results: {}, marked: {} };
  $('setupPanel').classList.add('hidden');
  $('resultPanel').classList.add('hidden');
  $('quizPanel').classList.remove('hidden');
  renderQuestion();
}

function pickKey(i) { return i; }

function renderQuestion() {
  var q = quiz.list[quiz.idx], gi = q._i;
  var res = quiz.results[gi];
  var picked = quiz.picks[gi] || [];
  var html = [];
  html.push('<div class="q-card" data-i="' + quiz.idx + '">');
  html.push('<div class="q-meta">');
  html.push('<span class="tag ' + (q.type === '多选题' ? 'multi' : '') + '">' + q.type + '</span>');
  html.push('<span class="tag sec">' + esc(secShort(q.chapter)) + ' · 第' + q.no + '题</span>');
  if (S.wrong[gi]) html.push('<span class="tag wrongtag">错题本 ×' + (S.wrong[gi].history ? S.wrong[gi].history.length : 1) + '</span>');
  if (quiz.marked[gi]) html.push('<span class="tag" style="background:#fffbeb;color:#b45309">已标记</span>');
  html.push('</div>');
  html.push('<div class="q-stem">' + esc(q.stem) + '</div>');

  var letters = ['A', 'B', 'C', 'D'].filter(function (L) { return q.options[L] !== undefined; });
  letters.forEach(function (L) {
    var cls = 'opt';
    if (res) {
      if (q.answer.indexOf(L) >= 0) cls += ' right';
      else if (picked.indexOf(L) >= 0) cls += ' wrongpick';
      else cls += ' dim';
    } else if (picked.indexOf(L) >= 0) cls += ' sel';
    var clickable = res ? '' : ' data-letter="' + L + '"';
    html.push('<div class="' + cls + '"' + clickable + '><span class="letter">' + L + '</span><span>' + esc(q.options[L]) + '</span></div>');
  });

  if (!res && quiz.mode === 'instant' && q.type === '多选题') {
    html.push('<div class="confirm-row"><button class="btn primary" id="confirmBtn"' + (picked.length ? '' : ' disabled') + '>确认答案</button><span class="muted" style="font-size:12px">多选题需确认后批改</span></div>');
  }
  if (res) {
    html.push('<div class="verdict ' + (res.ok ? 'ok' : 'bad') + '">' + (res.ok ? '✔ 回答正确' : '✘ 回答错误 · 正确答案 ' + q.answer + ' · 你的选择 ' + (res.pick.join('') || '未作答')) + '</div>');
    var ansText = q.answer.split('').map(function (L) { return L + '. ' + q.options[L]; }).join('\n');
    html.push('<div class="explain">【参考答案】' + esc(ansText) + '</div>');
  }
  html.push('</div>');
  $('questionArea').innerHTML = html.join('');

  bindOptions();
  renderNav();
  renderFoot();
  var pct = Object.keys(quiz.results).length / quiz.list.length * 100;
  $('progressFill').style.width = pct + '%';
  var right = Object.keys(quiz.results).filter(function (k) { return quiz.results[k].ok; }).length;
  $('progressText').innerHTML = '<span>第 ' + (quiz.idx + 1) + ' / ' + quiz.list.length + ' 题</span><span>' + (quiz.mode === 'exam' ? '试卷模式 · 已选完再交卷' : '即时批改模式') + '</span>';
  $('scoreChip').textContent = '已批 ' + Object.keys(quiz.results).length + ' · 对 ' + right + ' · 正确率 ' + (Object.keys(quiz.results).length ? Math.round(right / Object.keys(quiz.results).length * 100) : 0) + '%';
}

function bindOptions() {
  var card = document.querySelector('.q-card');
  if (!card) return;
  var q = quiz.list[quiz.idx];
  card.querySelectorAll('.opt[data-letter]').forEach(function (el) {
    el.addEventListener('click', function () {
      var L = el.getAttribute('data-letter');
      var p = quiz.picks[q._i] || (quiz.picks[q._i] = []);
      if (q.type === '单选题') {
        quiz.picks[q._i] = [L];
        if (quiz.mode === 'instant') gradeCurrent();
        else renderQuestion();
      } else {
        var at = p.indexOf(L);
        if (at >= 0) p.splice(at, 1); else p.push(L);
        renderQuestion();
      }
    });
  });
  var cb = $('confirmBtn');
  if (cb) cb.addEventListener('click', function () { gradeCurrent(); });
}

function recordAnswer(gi, ok, pick) {
  var d = S.done[gi] || (S.done[gi] = { attempts: 0, correct: 0 });
  d.attempts++; if (ok) d.correct++;
  var day = S.daylog[today()] || (S.daylog[today()] = { answered: 0, right: 0 });
  day.answered++; if (ok) day.right++;
  var w = S.wrong[gi];
  if (ok) {
    if (w) {
      w.n++;
      if (w.n >= (S.settings.graduateN || 2)) { delete S.wrong[gi]; toast('该题连续答对 ' + w.n + ' 次，已从错题本毕业 🎓'); }
      else save();
    }
  } else {
    if (!w) S.wrong[gi] = { n: 0, history: [] };
    S.wrong[gi].last = pick.join('');
    S.wrong[gi].history.push(pick.join(''));
    if (S.wrong[gi].history.length > 10) S.wrong[gi].history.shift();
  }
  save(); refreshBadge();
}

function gradeCurrent() {
  var q = quiz.list[quiz.idx];
  var pick = (quiz.picks[q._i] || []).slice().sort().join('');
  if (!pick) { toast('请先选择答案'); return; }
  var ok = pick === q.answer;
  quiz.results[q._i] = { ok: ok, pick: (quiz.picks[q._i] || []).slice().sort() };
  recordAnswer(q._i, ok, (quiz.picks[q._i] || []).slice().sort());
  renderQuestion();
  if (ok) flashVerdictSound(true);
}
function flashVerdictSound() { /* hook for future feedback */ }

function renderNav() {
  var nav = $('qNav');
  nav.innerHTML = quiz.list.map(function (q, i) {
    var r = quiz.results[q._i];
    var cls = 'navdot';
    if (i === quiz.idx) cls += ' cur';
    if (r) cls += r.ok ? ' ok' : ' bad';
    else if ((quiz.picks[q._i] || []).length) cls += '';
    else cls += ' unanswered';
    if (quiz.marked[q._i]) cls += ' marked';
    return '<button class="' + cls + '" data-nav="' + i + '">' + (i + 1) + '</button>';
  }).join('');
  nav.querySelectorAll('[data-nav]').forEach(function (b) {
    b.addEventListener('click', function () { quiz.idx = +b.dataset.nav; renderQuestion(); });
  });
}

function renderFoot() {
  var foot = $('quizFoot');
  var q = quiz.list[quiz.idx];
  var isLast = quiz.idx === quiz.list.length - 1;
  var gradedAll = Object.keys(quiz.results).length === quiz.list.length;
  var h = [];
  h.push('<button class="btn" id="markBtn">' + (quiz.marked[q._i] ? '取消标记' : '标记本题') + '</button>');
  h.push('<button class="btn" id="prevBtn"' + (quiz.idx === 0 ? ' disabled' : '') + '>上一题 ←</button>');
  if (quiz.mode === 'instant') {
    if (gradedAll) h.push('<button class="btn primary" id="finishBtn">查看本批结果 →</button>');
    else h.push('<button class="btn primary" id="nextBtn"' + (isLast ? ' disabled' : '') + '>下一题 →</button>');
  } else {
    var ungraded = quiz.list.filter(function (x) { return !quiz.results[x._i]; }).length;
    h.push('<button class="btn" id="nextBtn"' + (isLast ? ' disabled' : '') + '>下一题 →</button>');
    h.push('<button class="btn primary" id="submitAll">交卷批改（剩 ' + ungraded + ' 题）</button>');
  }
  foot.innerHTML = h.join('');
  var mb = $('markBtn'); if (mb) mb.addEventListener('click', function () { quiz.marked[q._i] = !quiz.marked[q._i]; renderQuestion(); });
  var pb = $('prevBtn'); if (pb) pb.addEventListener('click', goPrev);
  var nb = $('nextBtn'); if (nb) nb.addEventListener('click', goNext);
  var fb = $('finishBtn'); if (fb) fb.addEventListener('click', showResults);
  var sb = $('submitAll'); if (sb) sb.addEventListener('click', submitExam);
}
function goNext() { if (quiz.idx < quiz.list.length - 1) { quiz.idx++; renderQuestion(); scrollQ(); } }
function goPrev() { if (quiz.idx > 0) { quiz.idx--; renderQuestion(); scrollQ(); } }
function scrollQ() { var p = $('quizPanel'); if (p.getBoundingClientRect().top < 0) window.scrollTo({ top: window.scrollY + p.getBoundingClientRect().top - 70, behavior: 'smooth' }); }

function submitExam() {
  var pend = quiz.list.filter(function (q) { return !quiz.results[q._i]; });
  var unanswered = pend.filter(function (q) { return !(quiz.picks[q._i] || []).length; });
  if (unanswered.length && !confirm('还有 ' + unanswered.length + ' 题未作答（按错误计），确定交卷？')) return;
  pend.forEach(function (q) {
    var pick = (quiz.picks[q._i] || []).slice().sort().join('');
    var ok = !!pick && pick === q.answer;
    quiz.results[q._i] = { ok: ok, pick: (quiz.picks[q._i] || []).slice().sort() };
    recordAnswer(q._i, ok, (quiz.picks[q._i] || []).slice().sort());
  });
  showResults();
}

function showResults() {
  var total = quiz.list.length;
  var right = quiz.list.filter(function (q) { return quiz.results[q._i] && quiz.results[q._i].ok; }).length;
  var pct = Math.round(right / total * 100);
  S.sessions.push({ t: Date.now(), total: total, right: right, mode: quiz.mode });
  if (S.sessions.length > 200) S.sessions = S.sessions.slice(-200);
  save();
  $('quizPanel').classList.add('hidden');
  $('resultPanel').classList.remove('hidden');
  $('resultTitle').textContent = '本批成绩：' + right + ' / ' + total + '（' + pct + '%）';
  var secs = {};
  quiz.list.forEach(function (q) {
    var k = secShort(q.chapter);
    secs[k] = secs[k] || { t: 0, r: 0 };
    secs[k].t++; if (quiz.results[q._i].ok) secs[k].r++;
  });
  $('resultGrid').innerHTML = Object.keys(secs).map(function (k) {
    return '<div class="rcard"><b>' + secs[k].r + '/' + secs[k].t + '</b><span>' + esc(k) + '</span></div>';
  }).join('');
  var wrongList = quiz.list.filter(function (q) { return !quiz.results[q._i].ok; });
  $('resultList').innerHTML = wrongList.length
    ? '<h3>本批错题（' + wrongList.length + '）</h3>' + wrongList.map(function (q) {
        var r = quiz.results[q._i];
        return '<div class="rlist-item"><b>' + esc(secShort(q.chapter)) + ' · 第' + q.no + '题</b>　' + esc(q.stem.slice(0, 60)) + (q.stem.length > 60 ? '…' : '') +
          '<div class="mini">你的选择：<span style="color:var(--bad)">' + (r.pick.join('') || '未作答') + '</span>　正确答案：<span style="color:var(--ok)">' + q.answer + '</span></div></div>';
      }).join('')
    : '<p class="empty">全对，太强了 🎉</p>';
  quiz._wrongList = wrongList;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$('retryWrongInBatch').addEventListener('click', function () {
  var wl = (quiz && quiz._wrongList) || [];
  if (!wl.length) { toast('本批没有错题'); return; }
  startQuiz(shuffle(wl), quiz.mode);
});
$('backToSetup').addEventListener('click', function () {
  $('resultPanel').classList.add('hidden');
  $('setupPanel').classList.remove('hidden');
  renderChapterGrid();
});

/* ---------------- wrong book ---------------- */
function renderWrongBook() {
  var keys = Object.keys(S.wrong).map(Number).sort(function (a, b) { return a - b; });
  var filter = $('wrongFilter').value || 'all';
  var shown = keys.filter(function (k) { return filter === 'all' || QS[k].chapter === filter; });
  $('wrongSummary').textContent = '错题本共 ' + keys.length + ' 题；连续答对 ' + (S.settings.graduateN || 2) + ' 次自动移出。';
  var sel = $('wrongFilter');
  var curVal = sel.value;
  var opts = ['<option value="all">全部章节</option>'];
  DATA.sections.forEach(function (s) {
    var n = keys.filter(function (k) { return QS[k].chapter === s.title; }).length;
    if (n) opts.push('<option value="' + esc(s.title) + '"' + (curVal === s.title ? ' selected' : '') + '>' + esc(s.title) + '（' + n + '）</option>');
  });
  sel.innerHTML = opts.join('');
  if (!keys.length) { $('wrongList').innerHTML = '<p class="empty">错题本是空的，先去刷几题吧 ✨</p>'; return; }
  $('wrongList').innerHTML = shown.map(function (k) {
    var q = QS[k], w = S.wrong[k];
    var optHtml = ['A', 'B', 'C', 'D'].filter(function (L) { return q.options[L] !== undefined; }).map(function (L) {
      var cls = q.answer.indexOf(L) >= 0 ? 'color:var(--ok);font-weight:700' : '';
      return '<span style="margin-right:14px;' + cls + '">' + L + '.' + esc(q.options[L]) + '</span>';
    }).join('');
    return '<div class="wrong-item"><div class="q-meta"><span class="tag ' + (q.type === '多选题' ? 'multi' : '') + '">' + q.type + '</span>' +
      '<span class="tag sec">' + esc(secShort(q.chapter)) + ' · 第' + q.no + '题</span>' +
      '<span class="tag" style="background:#f8fafc;color:var(--muted)">已连对 ' + w.n + ' 次</span></div>' +
      '<div class="stem">' + esc(q.stem) + '</div>' +
      '<div style="font-size:13px;margin-bottom:6px">' + optHtml + '</div>' +
      '<div class="ans-line">上次误选：<span class="yours">' + (w.last || '—') + '</span>　正确答案：<span class="k">' + q.answer + '</span></div></div>';
  }).join('') || '<p class="empty">该章节没有错题</p>';
}
$('wrongFilter').addEventListener('change', renderWrongBook);
$('drillWrong').addEventListener('click', function () {
  var filter = $('wrongFilter').value || 'all';
  var keys = Object.keys(S.wrong).map(Number).filter(function (k) { return filter === 'all' || QS[k].chapter === filter; });
  if (!keys.length) { toast('错题本是空的'); return; }
  switchTab('practice');
  startQuiz(keys.map(function (k) { return QS[k]; }), 'instant');
});
$('clearWrong').addEventListener('click', function () {
  if (!wrongCount()) { toast('错题本已经是空的'); return; }
  if (confirm('确定清空错题本（' + wrongCount() + ' 题）？答题统计会保留。')) {
    S.wrong = {}; save(); refreshBadge(); renderWrongBook(); toast('已清空错题本');
  }
});

/* ---------------- stats ---------------- */
function renderStats() {
  var doneKeys = Object.keys(S.done).map(Number);
  var attempts = 0, rights = 0;
  doneKeys.forEach(function (k) { attempts += S.done[k].attempts; rights += S.done[k].correct; });
  var days = Object.keys(S.daylog).sort();
  var streak = 0;
  for (var i = days.length - 1; i >= 0; i--) {
    var d = S.daylog[days[i]];
    if (d.answered > 0) { streak++; } else break;
  }
  var mastered = doneKeys.filter(function (k) { return S.done[k].correct > 0; }).length;
  $('statCards').innerHTML =
    '<div class="cstat"><b>' + QS.length + '</b><span>题库总量</span></div>' +
    '<div class="cstat"><b>' + attempts + '</b><span>累计作答人次</span></div>' +
    '<div class="cstat"><b>' + (attempts ? Math.round(rights / attempts * 100) : 0) + '%</b><span>总体正确率</span></div>' +
    '<div class="cstat"><b>' + mastered + '</b><span>已刷过的题</span></div>' +
    '<div class="cstat"><b style="color:var(--bad)">' + wrongCount() + '</b><span>待消灭错题</span></div>' +
    '<div class="cstat"><b>' + streak + '</b><span>连续打卡天数</span></div>';

  var bySec = {};
  doneKeys.forEach(function (k) {
    var q = QS[k];
    var s = bySec[q.chapter] || (bySec[q.chapter] = { t: 0, seen: 0, wrong: 0 });
    s.seen++; s.t += S.done[k].attempts;
    if (S.wrong[k]) s.wrong++;
  });
  var rows = DATA.sections.map(function (sec) {
    var st = bySec[sec.title] || { t: 0, seen: 0, wrong: 0 };
    var total = QS.filter(function (q) { return q.chapter === sec.title; }).length;
    var accRate = st.t ? Math.round(Object.keys(S.done).filter(function (k) { return QS[k].chapter === sec.title; }).reduce(function (a, k) { return a + S.done[k].correct; }, 0) / st.t * 100) : 0;
    return '<div class="chap-row"><span class="name">' + esc(sec.title) + '</span>' +
      '<span class="sub">' + st.seen + '/' + total + '题</span>' +
      '<span class="bar"><i style="width:' + (st.seen / total * 100) + '%"></i></span>' +
      '<span class="pct">' + (st.t ? accRate + '%' : '—') + '</span></div>';
  }).join('');
  $('chapterStats').innerHTML = rows;

  var hm = [];
  var recent = S.sessions.slice(-30);
  recent.forEach(function (ss) {
    var p = ss.right / ss.total;
    hm.push('<div class="hm ' + (p >= 0.999 ? 'ok' : p >= 0.6 ? 'part' : 'bad') + '" title="' + new Date(ss.t).toLocaleString() + ' ' + ss.right + '/' + ss.total + '">' + Math.round(p * 100) + '</div>');
  });
  $('heatmap').innerHTML = hm.join('') || '<p class="muted">还没有完成过批次</p>';
}

/* ---------------- settings ---------------- */
$('graduateN').value = S.settings.graduateN || 2;
$('graduateN').addEventListener('change', function () {
  S.settings.graduateN = Math.max(1, Math.min(5, parseInt(this.value, 10) || 2));
  save(); toast('已保存');
});
$('exportBtn').addEventListener('click', function () {
  var blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'xigai-progress-' + today() + '.json';
  a.click(); URL.revokeObjectURL(a.href);
});
$('importFile').addEventListener('change', function () {
  var f = this.files[0]; if (!f) return;
  var r = new FileReader();
  r.onload = function () {
    try {
      var d = JSON.parse(r.result);
      if (!d.wrong || !d.done) throw 0;
      S = d; save(); refreshBadge(); renderChapterGrid(); toast('导入成功');
    } catch (e) { toast('文件格式不正确，导入失败'); }
  };
  r.readAsText(f);
  this.value = '';
});
$('resetBtn').addEventListener('click', function () {
  if (confirm('确定清空全部本地进度？（错题、统计、设置都会删除，不可恢复）')) {
    localStorage.removeItem(LS_KEY); S = defaultState(); save(); refreshBadge(); renderChapterGrid();
    $('graduateN').value = S.settings.graduateN;
    toast('已重置');
  }
});

/* ---------------- keyboard ---------------- */
document.addEventListener('keydown', function (e) {
  if (!$('view-practice').classList.contains('active') || !quiz || $('quizPanel').classList.contains('hidden')) return;
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  var q = quiz.list[quiz.idx];
  if (quiz.results[q._i]) {
    if (e.key === 'ArrowRight') goNext();
    if (e.key === 'ArrowLeft') goPrev();
    return;
  }
  var L = e.key.toUpperCase();
  if ('ABCD'.indexOf(L) >= 0 && q.options[L] !== undefined) {
    if (q.type === '单选题') { quiz.picks[q._i] = [L]; if (quiz.mode === 'instant') gradeCurrent(); else renderQuestion(); }
    else {
      var p = quiz.picks[q._i] || (quiz.picks[q._i] = []);
      if (p.indexOf(L) < 0) p.push(L); else p.splice(p.indexOf(L), 1);
      renderQuestion();
    }
    e.preventDefault();
  } else if (e.key === 'Enter') {
    if (quiz.mode === 'instant') {
      if (quiz.results[q._i]) { if (Object.keys(quiz.results).length === quiz.list.length) showResults(); else goNext(); }
      else if (q.type === '多选题' && (quiz.picks[q._i] || []).length) gradeCurrent();
    } else if (e.key === 'Enter' && quiz.idx < quiz.list.length - 1) goNext();
    e.preventDefault();
  } else if (e.key === 'ArrowLeft') { goPrev(); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { goNext(); e.preventDefault(); }
});

/* ---------------- init ---------------- */
refreshBadge();
renderChapterGrid();
if (S.lastSetup) {
  $('typeSingle').checked = S.lastSetup.typeSingle !== false;
  $('typeMulti').checked = S.lastSetup.typeMulti !== false;
  if (S.lastSetup.countMode === 'num') document.querySelector('input[name="countMode"][value="num"]').checked = true;
  if (S.lastSetup.randCount) $('randCount').value = S.lastSetup.randCount;
  if (S.lastSetup.orderMode === 'shuf') document.querySelector('input[name="orderMode"][value="shuf"]').checked = true;
  if (S.lastSetup.submitMode === 'exam') document.querySelector('input[name="submitMode"][value="exam"]').checked = true;
  updatePoolHint();
}
})();
