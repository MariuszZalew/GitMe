/* ============================================================
 * Git Quest — main.js  (UI controller)
 * Terminal, files panel, commit graph, goals, quiz, save system.
 * ============================================================ */
(function () {
  'use strict';

  const engine = new GitEngine();
  const SAVE_KEY = 'gitquest-save-v1';

  const VERBS = ['init', 'status', 'add', 'commit', 'log', 'diff', 'branch',
    'switch', 'checkout', 'merge', 'cherry-pick', 'revert', 'reset', 'rebase',
    'stash', 'remote', 'push', 'pull', 'fetch', 'help'];

  let save = loadSave();
  let currentIdx = 0;
  let history = [];
  let histIdx = -1;
  let quizShown = false;
  let editorFile = null;   // file open in editor, null = closed

  /* ---------- save / load ---------- */

  function loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && typeof s.completed === 'object') return { completed: s.completed, xp: s.xp || 0 };
    } catch (e) { /* corrupted save — start fresh */ }
    return { completed: {}, xp: 0 };
  }
  function persist() { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }

  function isUnlocked(i) { return i === 0 || !!save.completed[LEVELS[i - 1].id]; }
  function isDone(id) { return !!save.completed[id]; }
  function doneCount() { return Object.keys(save.completed).length; }

  /* ---------- DOM helpers ---------- */

  const $ = id => document.getElementById(id);

  function appendOut(text, cls) {
    const out = $('termOut');
    const div = document.createElement('div');
    div.className = 'out-line ' + (cls || '');
    div.textContent = text;
    out.appendChild(div);
    out.scrollTop = out.scrollHeight;
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* ---------- modal ---------- */

  function openModal(title, buildBody, buttons) {
    $('modalTitle').textContent = title;
    const body = $('modalBody');
    body.innerHTML = '';
    buildBody(body);
    const btns = $('modalBtns');
    btns.innerHTML = '';
    (buttons || [{ label: 'Close', fn: closeModal }]).forEach(b => {
      const el = document.createElement('button');
      el.className = 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : '');
      el.textContent = b.label;
      el.onclick = b.fn;
      btns.appendChild(el);
    });
    $('modal').hidden = false;
  }
  function closeModal() { $('modal').hidden = true; }

  /* ---------- level loading ---------- */

  function loadLevel(i) {
    currentIdx = i;
    const lv = LEVELS[i];
    engine.loadLevel(lv);
    history = []; histIdx = -1;
    quizShown = false;
    closeEditor();
    $('termOut').innerHTML = '';
    appendOut(`— Level ${i + 1}: ${lv.title} —`, 'sys');
    appendOut(lv.brief, 'info');
    if (lv.cmds && lv.cmds.length) appendOut('Try:  ' + lv.cmds.join('   ·   '), 'hintline');
    renderAll();
  }

  /* ---------- command input ---------- */

  function submit() {
    const input = $('termInput');
    const raw = input.value.trim();
    if (!raw) return;
    input.value = '';
    appendOut('➜ ' + raw, 'cmdline');
    history.push(raw); histIdx = history.length;
    let outLines;
    try { outLines = engine.run(raw); }
    catch (err) { outLines = [{ t: 'engine error: ' + err.message, cls: 'err' }]; }
    (outLines || []).forEach(l => appendOut(l.t, l.cls));
    renderAll();
    checkComplete();
  }

  function tabComplete() {
    const input = $('termInput');
    const val = input.value;
    const parts = val.split(/\s+/);
    const last = parts[parts.length - 1] || '';
    const candidates = ['git'].concat(VERBS,
      Object.keys(engine.branches),
      Object.keys(engine.work),
      Object.keys(engine.commits).map(h => h.slice(0, 7)));
    const matches = candidates.filter(c => c.startsWith(last) && c !== last);
    if (!matches.length) return;
    if (matches.length === 1) {
      parts[parts.length - 1] = matches[0];
      input.value = parts.join(' ') + ' ';
    } else {
      // common prefix
      let pref = matches[0];
      matches.forEach(m => { while (!m.startsWith(pref)) pref = pref.slice(0, -1); });
      if (pref.length > last.length) {
        parts[parts.length - 1] = pref;
        input.value = parts.join(' ') + ' ';
      }
    }
  }

  $('termInput').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); submit(); }
    else if (ev.key === 'Tab') { ev.preventDefault(); tabComplete(); }
    else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (histIdx > 0) { histIdx--; $('termInput').value = history[histIdx]; }
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (histIdx < history.length - 1) { histIdx++; $('termInput').value = history[histIdx]; }
      else { histIdx = history.length; $('termInput').value = ''; }
    }
  });

  /* ---------- files panel ---------- */

  function fileStatus(f) {
    const headTree = engine.headTree();
    const inHead = f in headTree;
    const inIndex = f in engine.index;
    if (!inHead && !inIndex) return 'untracked';
    if (engine.work[f] !== engine.index[f]) return 'modified';
    if (engine.index[f] !== headTree[f]) return 'staged';
    return 'clean';
  }

  function renderFiles() {
    const list = $('fileList');
    list.innerHTML = '';
    const files = Object.keys(engine.work).sort();
    if (!files.length) {
      const d = document.createElement('div');
      d.className = 'file-empty';
      d.textContent = engine.inited ? 'No files yet — create one with "+ New file".' : 'Repo not initialized. Run: git init';
      list.appendChild(d);
      return;
    }
    files.forEach(f => {
      const st = fileStatus(f);
      const row = document.createElement('div');
      row.className = 'file-row' + (f === editorFile ? ' active' : '');
      row.innerHTML = `<span class="file-name"></span><span class="chip ${st}"></span>`;
      row.querySelector('.file-name').textContent = f;
      row.querySelector('.chip').textContent = st;
      row.onclick = () => openEditor(f);
      list.appendChild(row);
    });
  }

  function openEditor(f) {
    editorFile = f;
    $('editorWrap').hidden = false;
    $('editorName').textContent = f + '  (' + fileStatus(f) + ')';
    $('editorArea').value = engine.work[f] !== undefined ? engine.work[f] : '';
    renderFiles();
  }

  function closeEditor() {
    editorFile = null;
    $('editorWrap').hidden = true;
    $('editorArea').value = '';
  }

  $('btnSave').onclick = () => {
    if (editorFile === null) return;
    engine.work[editorFile] = $('editorArea').value;
    appendOut(`saved ${editorFile}`, 'sys');
    openEditor(editorFile); // refresh status chip
    renderAll();
    checkComplete();
  };
  $('btnCloseEditor').onclick = () => { closeEditor(); renderFiles(); };
  $('btnNewFile').onclick = () => {
    const name = prompt('New file name (e.g. notes.txt):');
    if (!name || !name.trim()) return;
    const f = name.trim();
    if (f in engine.work) { openEditor(f); return; }
    engine.work[f] = '';
    openEditor(f);
    renderAll();
    checkComplete();
  };

  /* ---------- goals ---------- */

  function renderGoals() {
    const lv = LEVELS[currentIdx];
    const ul = $('goalsList');
    ul.innerHTML = '';
    if (!lv.goals.length) {
      const li = document.createElement('li');
      li.className = 'goal free';
      li.textContent = 'Free play — no goals. Break things, then Reset Level.';
      ul.appendChild(li);
      return;
    }
    lv.goals.forEach(g => {
      const done = (() => { try { return g.check(engine); } catch (e) { return false; } })();
      const li = document.createElement('li');
      li.className = 'goal ' + (done ? 'done' : 'todo');
      li.textContent = (done ? '✓ ' : '○ ') + g.text;
      ul.appendChild(li);
    });
  }

  function checkComplete() {
    const lv = LEVELS[currentIdx];
    if (lv.freeplay || !lv.goals.length || quizShown || isDone(lv.id)) return;
    const all = lv.goals.every(g => { try { return g.check(engine); } catch (e) { return false; } });
    if (all) { quizShown = true; openQuiz(); }
  }

  /* ---------- quiz ---------- */

  function openQuiz() {
    const lv = LEVELS[currentIdx];
    openModal('Level complete — quiz time!', body => {
      appendNote(body, 'Answer all questions to finish the level.');
      lv.quiz.forEach((q, i) => {
        const block = document.createElement('div');
        block.className = 'quiz-q';
        const qt = document.createElement('div');
        qt.className = 'quiz-text';
        qt.textContent = (i + 1) + '. ' + q.q;
        block.appendChild(qt);
        q.opts.forEach((opt, oi) => {
          const label = document.createElement('label');
          label.className = 'quiz-opt';
          const r = document.createElement('input');
          r.type = 'radio'; r.name = 'quiz-' + i; r.value = oi;
          label.appendChild(r);
          label.appendChild(document.createTextNode(' ' + opt));
          block.appendChild(label);
        });
        const fb = document.createElement('div');
        fb.className = 'quiz-feedback';
        block.appendChild(fb);
        body.appendChild(block);
      });
    }, [{
      label: 'Submit answers', primary: true, fn: () => {
        let allRight = true;
        lv.quiz.forEach((q, i) => {
          const sel = document.querySelector(`input[name="quiz-${i}"]:checked`);
          const fb = document.querySelectorAll('.quiz-q')[i].querySelector('.quiz-feedback');
          if (!sel) { allRight = false; fb.textContent = 'No answer selected.'; fb.className = 'quiz-feedback bad'; return; }
          if (Number(sel.value) === q.a) { fb.textContent = '✓ Correct!'; fb.className = 'quiz-feedback good'; }
          else { allRight = false; fb.textContent = '✗ ' + q.why; fb.className = 'quiz-feedback bad'; }
        });
        if (!allRight) return; // retry — feedback shown above
        finishLevel();
      }
    }]);
  }

  function finishLevel() {
    const lv = LEVELS[currentIdx];
    save.completed[lv.id] = { xp: 50, at: Date.now() };
    save.xp += 50;
    persist();
    closeModal();
    toast(`Level complete! +50 XP${currentIdx + 1 < LEVELS.length ? ' — next level unlocked' : ''}`);
    renderAll();
    if (currentIdx + 1 < LEVELS.length) {
      openModal('🎉 Level complete!', body => {
        appendNote(body, `+50 XP earned. Total: ${save.xp} XP.`);
      }, [
        { label: 'Next Level →', primary: true, fn: () => loadLevel(currentIdx + 1) },
        { label: 'Stay here', fn: closeModal }
      ]);
    }
  }

  function appendNote(body, text) {
    const p = document.createElement('p');
    p.className = 'modal-note';
    p.textContent = text;
    body.appendChild(p);
  }

  /* ---------- commit graph ---------- */

  function renderGraph() {
    const svg = $('graphSvg');
    svg.innerHTML = '';
    const NS = 'http://www.w3.org/2000/svg';
    const commits = engine.commits;
    const hashes = Object.keys(commits);
    const note = $('graphNote');

    if (!hashes.length) {
      svg.setAttribute('viewBox', '0 0 100 40');
      note.textContent = 'no commits yet';
      return;
    }

    // depth = longest chain to a root
    const depth = {};
    function d(h) {
      if (h in depth) return depth[h];
      const c = commits[h];
      depth[h] = (c && c.parents.length) ? 1 + Math.max.apply(null, c.parents.map(d)) : 0;
      return depth[h];
    }
    hashes.forEach(d);

    // lanes: 0 = first-parent chain of current branch; other branches get 1, 2, …
    const laneOf = {};
    const headChain = engine.chainOf(engine.branches[engine.head] || '');
    headChain.forEach(h => { laneOf[h] = 0; });
    let lane = 1;
    Object.keys(engine.branches).forEach(name => {
      const tip = engine.branches[name];
      if (laneOf[tip] !== undefined) return;
      engine.chainOf(tip).forEach(h => { if (laneOf[h] === undefined) laneOf[h] = lane; });
      lane++;
    });
    hashes.forEach(h => { if (laneOf[h] === undefined) laneOf[h] = lane++; });

    const X0 = 34, DX = 96, Y0 = 34, DY = 46;
    const maxDepth = Math.max.apply(null, hashes.map(h => depth[h]));
    const maxLane = Math.max.apply(null, hashes.map(h => laneOf[h]));
    const W = X0 + maxDepth * DX + 40;
    const H = Y0 + maxLane * DY + 34;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);

    const px = h => X0 + depth[h] * DX;
    const py = h => Y0 + laneOf[h] * DY;

    // edges
    hashes.forEach(h => {
      const c = commits[h];
      (c.parents || []).forEach(p => {
        if (!(p in commits)) return;
        const path = document.createElementNS(NS, 'path');
        const x1 = px(p), y1 = py(p), x2 = px(h), y2 = py(h);
        let dAttr;
        if (y1 === y2) dAttr = `M ${x1} ${y1} L ${x2} ${y2}`;
        else dAttr = `M ${x1} ${y1} C ${x1 + DX * 0.5} ${y1}, ${x2 - DX * 0.5} ${y2}, ${x2} ${y2}`;
        path.setAttribute('d', dAttr);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', '#3d4450');
        path.setAttribute('stroke-width', '2');
        svg.appendChild(path);
      });
    });

    // branch tip labels
    const tips = {};
    Object.keys(engine.branches).forEach(name => {
      const t = engine.branches[name];
      (tips[t] = tips[t] || []).push(name);
    });

    // nodes
    const headTip = engine.branches[engine.head];
    hashes.forEach(h => {
      const g = document.createElementNS(NS, 'g');
      const isHead = h === headTip;
      const isTip = h in tips;
      const circle = document.createElementNS(NS, 'circle');
      circle.setAttribute('cx', px(h)); circle.setAttribute('cy', py(h));
      circle.setAttribute('r', isHead ? 10 : 8);
      circle.setAttribute('fill', isHead ? '#3fb950' : (isTip ? '#d29922' : '#484f58'));
      circle.setAttribute('stroke', isHead ? '#7ee2a8' : '#0d1117');
      circle.setAttribute('stroke-width', '2');
      g.appendChild(circle);
      const title = document.createElementNS(NS, 'title');
      title.textContent = h.slice(0, 7) + ' — ' + commits[h].msg;
      g.appendChild(title);
      if (isTip) {
        const label = document.createElementNS(NS, 'text');
        label.setAttribute('x', px(h)); label.setAttribute('y', py(h) - 16);
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('fill', '#d29922');
        label.setAttribute('font-size', '11');
        label.textContent = tips[h].join(',');
        g.appendChild(label);
      }
      if (isHead) {
        const hl = document.createElementNS(NS, 'text');
        hl.setAttribute('x', px(h)); hl.setAttribute('y', py(h) + 26);
        hl.setAttribute('text-anchor', 'middle');
        hl.setAttribute('fill', '#3fb950');
        hl.setAttribute('font-size', '10');
        hl.textContent = 'HEAD';
        g.appendChild(hl);
      }
      svg.appendChild(g);
    });

    note.textContent = hashes.length + ' commit' + (hashes.length > 1 ? 's' : '');
  }

  /* ---------- sidebar / HUD ---------- */

  function renderSidebar() {
    const nav = $('levelList');
    nav.innerHTML = '';
    LEVELS.forEach((lv, i) => {
      const unlocked = isUnlocked(i);
      const done = isDone(lv.id);
      const item = document.createElement('button');
      item.className = 'level-item' +
        (i === currentIdx ? ' current' : '') +
        (done ? ' done' : '') +
        (!unlocked ? ' locked' : '');
      item.innerHTML =
        `<span class="lv-num">${i + 1}</span>` +
        `<span class="lv-title"></span>` +
        `<span class="lv-state">${!unlocked ? '🔒' : (done ? '✓' : (lv.star ? '★' : ''))}</span>`;
      item.querySelector('.lv-title').textContent = lv.title;
      item.disabled = !unlocked;
      item.onclick = () => loadLevel(i);
      nav.appendChild(item);
    });
  }

  function renderHUD() {
    const lv = LEVELS[currentIdx];
    $('levelTitle').textContent = `${currentIdx + 1}. ${lv.title}` + (lv.star ? ' ★' : '');
    $('xpBadge').textContent = save.xp + ' XP';
    $('progressBadge').textContent = doneCount() + ' / ' + LEVELS.length;
    $('termBranch').textContent = engine.inited ? (engine.head ? 'on ' + engine.head : 'no branch') : 'no repo';
    $('briefText').textContent = lv.brief;
  }

  function renderAll() {
    renderHUD();
    renderSidebar();
    renderGoals();
    renderFiles();
    renderGraph();
  }

  /* ---------- top buttons ---------- */

  $('btnHint').onclick = () => {
    const lv = LEVELS[currentIdx];
    openModal('Hint', body => appendNote(body, lv.hint), [{ label: 'Got it', primary: true, fn: closeModal }]);
  };

  $('btnTheory').onclick = () => {
    const lv = LEVELS[currentIdx];
    openModal('Theory', body => {
      lv.theory.forEach(t => {
        const h = document.createElement('div');
        h.className = 'theory-h';
        h.textContent = t.h;
        const p = document.createElement('p');
        p.className = 'theory-p';
        p.textContent = t.p;
        body.appendChild(h); body.appendChild(p);
      });
    }, [{ label: 'Close', primary: true, fn: closeModal }]);
  };

  $('btnReset').onclick = () => {
    if (confirm('Reset this level to its starting state?')) loadLevel(currentIdx);
  };

  /* ---------- boot ---------- */

  // start at first unlocked, incomplete level
  let startIdx = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (isUnlocked(i) && !isDone(LEVELS[i].id)) { startIdx = i; break; }
    startIdx = i;
  }
  loadLevel(startIdx);
  $('termInput').focus();
})();