/* ============================================================
 * Git Quest — engine.js
 * A simulated git repository + command interpreter.
 * Pure logic, no DOM. Usable from node for testing.
 * ============================================================ */
(function (global) {
  'use strict';

  /* ---------- tiny helpers ---------- */

  function tokenize(str) {
    const out = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      out.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
    }
    return out;
  }

  function treesEqual(a, b) {
    const ka = Object.keys(a || {}).sort();
    const kb = Object.keys(b || {}).sort();
    if (ka.length !== kb.length) return false;
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i]) return false;
      if ((a[ka[i]] || '') !== (b[ka[i]] || '')) return false;
    }
    return true;
  }

  function lineDiff(a, b) {
    // naive unified-ish diff: common prefix/suffix, then -/+ lines
    const la = (a || '').split('\n');
    const lb = (b || '').split('\n');
    let start = 0;
    while (start < la.length && start < lb.length && la[start] === lb[start]) start++;
    let endA = la.length - 1, endB = lb.length - 1;
    while (endA >= start && endB >= start && la[endA] === lb[endB]) { endA--; endB--; }
    const lines = [];
    for (let i = start; i <= endA; i++) lines.push({ t: '-' + la[i], cls: 'diff-del' });
    for (let i = start; i <= endB; i++) lines.push({ t: '+' + lb[i], cls: 'diff-add' });
    return lines;
  }

  function conflictBlock(ours, theirs) {
    return '<<<<<<< HEAD (ours)\n' + (ours || '') + '\n=======\n' + (theirs || '') + '\n>>>>>>> theirs\n';
  }

  /* ---------- engine ---------- */

  class GitEngine {
    constructor() { this.hardReset(); }

    hardReset() {
      this.inited = false;
      this.commits = {};      // hash -> {hash,msg,parents[],tree}
      this.branches = {};     // name -> hash
      this.head = null;       // branch name
      this.index = {};        // staged file contents
      this.work = {};         // working directory file contents
      this.remote = { url: null, commits: {}, branches: {} };
      this.stashes = [];
      this.stats = {};        // event counters
      this.ran = new Set();   // command names used
      this.flags = {};        // arbitrary per-level flags
      this.pendingMerge = null; // {tip, branch} while resolving a conflict
      this.conflicts = {};    // file -> true
      this.aliases = {};      // level-script handles -> hashes
      this.teammateEvent = false; // only the 'remote' level scripts the teammate push
      this.notifications = [];
      this._n = 0;
    }

    /* ----- level loading ----- */

    loadLevel(level) {
      this.hardReset();
      const seed = (level && typeof level.setup === 'function') ? (level.setup(this) || {}) : {};
      if (seed.inited) {
        this.inited = true;
        let lastHash = null;
        (seed.commits || []).forEach(c => {
          const hash = this.mkHash();
          const parent = c.parent === 'auto' ? lastHash : (this.aliases[c.parent] || c.parent || null);
          this.commits[hash] = { hash, msg: c.msg, parents: parent ? [parent] : [], tree: Object.assign({}, c.tree) };
          if (c.as) this.aliases[c.as] = hash; // handle for level goals/scripts
          c._hash = hash;
          lastHash = hash;
        });
        const branchSeeds = {};
        Object.entries(seed.branches || {}).forEach(([name, ref]) => {
          branchSeeds[name] = ref === 'auto' ? lastHash : (this.aliases[ref] || ref);
        });
        Object.assign(this.branches, branchSeeds);
        this.head = seed.head || Object.keys(this.branches)[0] || null;
        const tip = this.headCommit();
        const tipTree = tip ? this.commitTree(tip) : {};
        this.work = Object.assign({}, tipTree);
        this.index = Object.assign({}, tipTree);
        if (seed.work) Object.assign(this.work, seed.work);
        if (seed.index) this.index = Object.assign({}, seed.index);
        if (seed.remote) {
          this.remote.url = seed.remote.url || null;
          Object.assign(this.remote.commits, seed.remote.commits || {});
          Object.assign(this.remote.branches, seed.remote.branches || {});
        }
        if (seed.head) this.head = seed.head;
      }
      return seed;
    }

    mkHash() {
      this._n++;
      return ('g' + (0x9e3779b9 * this._n >>> 0).toString(16)).slice(0, 8);
    }

    /* ----- state accessors ----- */

    headCommit() { return this.head ? (this.branches[this.head] || null) : null; }
    headTree() { const h = this.headCommit(); return h && this.commits[h] ? this.commits[h].tree : {}; }
    commitTree(h) { return this.commits[h] ? this.commits[h].tree : {}; }

    resolveRef(ref) {
      if (!ref || ref === 'HEAD') return this.headCommit();
      let m = /^HEAD~(\d+)$/.exec(ref);
      if (m) {
        let h = this.headCommit(), n = parseInt(m[1], 10);
        while (h && n-- > 0) h = this.commits[h].parents[0] || null;
        return h;
      }
      if (this.branches[ref]) return this.branches[ref];
      if (this.commits[ref]) return ref;
      const matches = Object.keys(this.commits).filter(h => h.startsWith(ref));
      if (matches.length === 1) return matches[0];
      if (matches.length > 1) return { ambiguous: matches };
      return null;
    }

    reachable(fromHash) {
      const seen = new Set();
      const stack = [fromHash];
      while (stack.length) {
        const h = stack.pop();
        if (!h || seen.has(h) || !this.commits[h]) continue;
        seen.add(h);
        (this.commits[h].parents || []).forEach(p => stack.push(p));
      }
      return seen;
    }

    allReachable() {
      const seen = new Set();
      Object.values(this.branches).forEach(h => this.reachable(h).forEach(x => seen.add(x)));
      return seen;
    }

    chainOf(hash) { // first-parent chain
      const out = [];
      let h = hash;
      while (h && this.commits[h]) { out.push(h); h = this.commits[h].parents[0] || null; }
      return out;
    }

    _copyRemoteChain(h) { // pull remote commits (and ancestors) into local store
      const stack = [h];
      while (stack.length) {
        const ch = stack.pop();
        if (!ch || this.commits[ch]) continue;
        const rc = this.remote.commits[ch];
        if (!rc) continue;
        this.commits[ch] = rc;
        (rc.parents || []).forEach(p => stack.push(p));
      }
    }

    mainChain() {
      const m = this.branches.main;
      return m ? new Set(this.chainOf(m)) : new Set();
    }

    hasConflictMarkers() {
      return Object.values(this.work).some(v => typeof v === 'string' && v.includes('<<<<<<<'));
    }

    notify(text) { this.notifications.push(text); }

    /* ----- status ----- */

    statusInfo() {
      const headTree = this.headTree();
      const staged = [], unstaged = [], untracked = [];
      const files = new Set([...Object.keys(this.index), ...Object.keys(this.work), ...Object.keys(headTree)]);
      files.forEach(f => {
        const inHead = f in headTree, inIdx = f in this.index, inWork = f in this.work;
        const hv = headTree[f], iv = this.index[f], wv = this.work[f];
        if (!inIdx && inWork) { untracked.push(f); return; }
        if (inHead !== inIdx || (inIdx && hv !== iv)) {
          staged.push({ file: f, type: !inHead ? 'new file' : (iv === undefined ? 'deleted' : 'modified') });
        }
        if (inIdx !== inWork || (inIdx && iv !== wv)) {
          unstaged.push({ file: f, type: !inWork ? 'deleted' : 'modified' });
        }
      });
      return {
        branch: this.head, staged, unstaged, untracked,
        conflicts: Object.keys(this.conflicts),
        clean: staged.length === 0 && unstaged.length === 0 && untracked.length === 0 && !Object.keys(this.conflicts).length
      };
    }

    /* ----- core plumbing ----- */

    _bump(name, n) { this.stats[name] = (this.stats[name] || 0) + (n || 1); }

    commitFromIndex(msg, extraParents) {
      const parents = [this.headCommit()].filter(Boolean).concat(extraParents || []);
      const hash = this.mkHash();
      this.commits[hash] = { hash, msg, parents, tree: Object.assign({}, this.index) };
      if (this.head) this.branches[this.head] = hash;
      // index stays as-is: it now equals the committed tree (like real git)
      this.pendingMerge = null;
      this.conflicts = {};
      this._bump('commits');
      return hash;
    }

    checkoutBranch(name) {
      if (!(name in this.branches)) return { error: `branch '${name}' does not exist. Create it first: git branch ${name}` };
      const st = this.statusInfo();
      if (!st.clean) return { error: 'you have uncommitted changes — commit or stash them before switching branches.' };
      this.head = name;
      const tree = this.commitTree(this.branches[name]);
      this.work = Object.assign({}, tree);
      this.index = Object.assign({}, tree);
      this._bump('switches');
      return { ok: true };
    }

    /* ----- commands ----- */

    run(input) {
      const out = [];
      const line = (t, cls) => out.push({ t, cls: cls || '' });
      const raw = String(input).trim();
      if (!raw) return out;
      this.ran.add(raw.split(/\s+/)[0]);

      let toks = tokenize(raw);
      if (toks[0] === 'git') toks = toks.slice(1);
      if (!toks.length) return out;

      if (toks[0] === '--version' || toks[0] === '-v') { line('git version 2.50.1 (git-quest simulator)', 'ok'); return out; }
      if (toks[0] === 'help') { this._cmdHelp(line); return out; }

      const cmd = toks[0];
      const args = toks.slice(1);

      if (cmd !== 'init' && cmd !== 'remote' && !this.inited) {
        line('fatal: not a git repository (or any of the parent directories). Run: git init', 'err');
        return out;
      }

      switch (cmd) {
        case 'init': this._cmdInit(line); break;
        case 'status': this._cmdStatus(line); break;
        case 'add': this._cmdAdd(args, line); break;
        case 'commit': this._cmdCommit(args, line); break;
        case 'log': this._cmdLog(args, line); break;
        case 'diff': this._cmdDiff(args, line); break;
        case 'branch': this._cmdBranch(args, line); break;
        case 'switch': case 'checkout': this._cmdSwitch(args, line); break;
        case 'merge': this._cmdMerge(args, line); break;
        case 'cherry-pick': this._cmdCherryPick(args, line); break;
        case 'revert': this._cmdRevert(args, line); break;
        case 'reset': this._cmdReset(args, line); break;
        case 'rebase': this._cmdRebase(args, line); break;
        case 'stash': this._cmdStash(args, line); break;
        case 'remote': this._cmdRemote(args, line); break;
        case 'push': this._cmdPush(line); break;
        case 'pull': case 'fetch': this._cmdPullFetch(cmd, line); break;
        default:
          line(`git: '${cmd}' is not a git command. Type 'git help' for the list this game supports.`, 'err');
      }
      return out;
    }

    _cmdHelp(line) {
      line('Commands this game understands:', 'ok');
      ['init', 'status', 'add <file|.|-A>', 'commit -m "msg" | -am "msg"', 'log [--oneline]',
       'diff | diff --staged', 'branch | branch <name> | branch -d <name>',
       'switch <name> | switch -c <name> | checkout <name>',
       'merge <branch>', 'cherry-pick <commit>', 'revert <commit>',
       'reset --soft|--mixed|--hard <ref>', 'rebase <branch>',
       'stash | stash pop | stash list', 'remote add origin <url> | remote -v',
       'push | pull | fetch'].forEach(c => line('  ' + c));
    }

    _cmdInit(line) {
      if (this.inited) { line('Reinitialized existing Git repository in .git/', 'warn'); return; }
      this.inited = true;
      this.branches.main = null; // unborn branch until first commit
      this.head = 'main';
      this._bump('init');
      line('Initialized empty Git repository in .git/', 'ok');
      line('On branch main — nothing committed yet. Stage files with: git add <file>', 'info');
    }

    _cmdStatus(line) {
      this.ran.add('status');
      const st = this.statusInfo();
      line(`On branch ${st.branch}`, 'ok');
      if (st.conflicts.length) {
        line('Unmerged paths:', 'warn');
        st.conflicts.forEach(f => line(`  both modified:   ${f}`, 'warn'));
        line('fix the conflict markers in the file, then: git add <file> and git commit', 'info');
      }
      if (st.staged.length) {
        line('Changes to be committed:', 'ok');
        st.staged.forEach(s => line(`  ${s.type}:   ${s.file}`, 'ok'));
      }
      if (st.unstaged.length) {
        line('Changes not staged for commit:', 'warn');
        st.unstaged.forEach(s => line(`  ${s.type}:   ${s.file}`, 'warn'));
      }
      if (st.untracked.length) {
        line('Untracked files:', 'warn');
        st.untracked.forEach(f => line(`  ${f}`, 'warn'));
      }
      if (st.clean) line('nothing to commit, working tree clean', 'ok');
      this.ran.add('status');
    }

    _cmdAdd(args, line) {
      this.ran.add('add');
      if (!args.length) { line('Nothing specified, nothing added. Try: git add <file> or git add .', 'err'); return; }
      let added = 0;
      args.forEach(a => {
        if (a === '.' || a === '-A' || a === '--all') {
          Object.keys(this.work).forEach(f => { this.index[f] = this.work[f]; added++; });
        } else if (a in this.work) {
          this.index[a] = this.work[a]; added++;
          delete this.conflicts[a];
        } else {
          line(`fatal: pathspec '${a}' did not match any files`, 'err');
        }
      });
      if (added) {
        this._bump('adds');
        this.flags.everStaged = true;
        line(`Staged ${added} path(s).`, 'ok');
      }
    }

    _cmdCommit(args, line) {
      this.ran.add('commit');
      let msg = null, all = false;
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-m') msg = args[++i];
        else if (args[i] === '-am') { msg = args[++i]; all = true; }
      }
      if (all) Object.keys(this.work).forEach(f => { this.index[f] = this.work[f]; });
      if (msg === null || msg === undefined) { line('Abmit: please provide a message with -m "your message"', 'err'); return; }
      if (!Object.keys(this.index).length) { line('nothing to commit — stage files first with git add', 'err'); return; }
      if (Object.keys(this.conflicts).length) { line('cannot commit: you have unmerged paths. Resolve conflicts, git add, then commit.', 'err'); return; }
      const extra = this.pendingMerge ? [this.pendingMerge.tip] : [];
      const wasMerge = !!this.pendingMerge;
      const hash = this.commitFromIndex(msg, extra);
      this._bump('commits');
      line(wasMerge ? `Merge committed into '${this.head}' as ${hash.slice(0,7)}` : `[${this.head} ${hash.slice(0,7)}] ${msg}`, 'ok');
    }

    _cmdLog(args, line) {
      this.ran.add('log');
      const oneline = args.includes('--oneline');
      const ref = args.find(a => !a.startsWith('-'));
      let h = ref ? this.resolveRef(ref) : this.headCommit();
      if (h && h.ambiguous) { line('fatal: ambiguous argument', 'err'); return; }
      if (!h) { line(ref ? `fatal: bad revision '${ref}'` : 'your branch has no commits yet', 'warn'); return; }
      this.chainOf(h).forEach(ch => {
        const c = this.commits[ch];
        if (oneline) line(`${ch.slice(0,7)} ${c.msg}`);
        else { line(`commit ${ch}`); line(`Date:   (simulated)`); line(`\n    ${c.msg}\n`); }
      });
    }

    _cmdDiff(args, line) {
      this.ran.add('diff');
      const staged = args.includes('--staged') || args.includes('--cached');
      if (staged) this.ran.add('diff-staged');
      const a = staged ? this.headTree() : this.index;
      const b = staged ? this.index : this.work;
      const files = new Set([...Object.keys(a), ...Object.keys(b)]);
      let any = false;
      files.forEach(f => {
        const av = a[f], bv = b[f];
        if (av === bv) return;
        any = true;
        line(`diff --git a/${f} b/${f}`, 'hdr');
        if (av === undefined) line(`+ (new file)`, 'diff-add');
        else if (bv === undefined) line(`- (deleted)`, 'diff-del');
        lineDiff(av, bv).forEach(l => line(l.t, l.cls));
      });
      if (!any) line('(no differences)', 'info');
    }

    _cmdBranch(args, line) {
      this.ran.add('branch');
      if (!args.length) {
        Object.keys(this.branches).forEach(name => {
          const h = this.branches[name];
          line(`${name === this.head ? '* ' : '  '}${name}${h ? '  → ' + h.slice(0,7) + ' "' + this.commits[h].msg + '"' : '  (unborn)'}`);
        });
        return;
      }
      if (args[0] === '-d' || args[0] === '--delete') {
        const name = args[1];
        if (name === this.head) { line(`error: cannot delete the branch you are on (${name})`, 'err'); return; }
        if (!(name in this.branches)) { line(`error: branch '${name}' not found`, 'err'); return; }
        delete this.branches[name];
        this._bump('branchDeletes');
        line(`Deleted branch ${name}.`, 'ok');
        return;
      }
      const name = args[0];
      if (name in this.branches) { line(`fatal: a branch named '${name}' already exists`, 'err'); return; }
      const base = this.headCommit();
      if (!base) { line('fatal: no commits yet — cannot create a branch', 'err'); return; }
      this.branches[name] = base;
      this.flags['branch:' + name] = true;
      line(`Created branch '${name}' at ${base.slice(0,7)}.`, 'ok');
    }

    _cmdSwitch(args, line) {
      this.ran.add('switch');
      let create = null, target = null;
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-c' || args[i] === '--create' || args[i] === '-b') create = args[++i];
        else target = args[i];
      }
      if (create) {
        if (create in this.branches) { line(`fatal: a branch named '${create}' already exists`, 'err'); return; }
        const base = this.headCommit();
        if (!base) { line('fatal: no commits yet — cannot create a branch', 'err'); return; }
        this.branches[create] = base;
        this.flags['branch:' + create] = true;
        target = create;
        line(`Switched to a new branch '${create}'`, 'ok');
      }
      if (!target) { line('usage: git switch <branch>  (or git switch -c <new-branch>)', 'err'); return; }
      const res = this.checkoutBranch(target);
      if (res.error) line('error: ' + res.error, 'err');
      else if (!create) line(`Switched to branch '${target}'`, 'ok');
    }

    _mergeFiles(ours, theirs, base) {
      // returns {tree, conflicts:[files]}
      const tree = {};
      const conflicts = [];
      const files = new Set([...Object.keys(ours), ...Object.keys(theirs), ...Object.keys(base)]);
      files.forEach(f => {
        const o = f in ours ? ours[f] : undefined;
        const t = f in theirs ? theirs[f] : undefined;
        const b = f in base ? base[f] : undefined;
        if (o === t) { if (o !== undefined) tree[f] = o; return; }
        if (o === b) { if (t !== undefined) tree[f] = t; return; }
        if (t === b) { if (o !== undefined) tree[f] = o; return; }
        tree[f] = conflictBlock(o, t);
        conflicts.push(f);
      });
      return { tree, conflicts };
    }

    _cmdMerge(args, line) {
      this.ran.add('merge');
      const name = args[0];
      if (!name || !(name in this.branches)) { line(`merge: ${name || '?'} - not something we can merge (need an existing branch)`, 'err'); return; }
      const ours = this.headCommit();
      const theirs = this.branches[name];
      if (ours === null) { line('fatal: you have no commits to merge into yet', 'err'); return; }
      if (ours === theirs) { line(`Already up to date.`, 'info'); return; }
      // fast-forward?
      if (this.reachable(ours).has(theirs) === false && this.reachable(theirs).has(ours)) {
        this.branches[this.head] = theirs;
        const tree = this.commitTree(theirs);
        this.work = Object.assign({}, tree);
        this.index = Object.assign({}, tree);
        this._bump('merges');
        line(`Fast-forward updated '${this.head}' to ${theirs.slice(0,7)}.`, 'ok');
        return;
      }
      // 3-way merge
      const baseHash = this._mergeBase(ours, theirs);
      const merged = this._mergeFiles(this.headTree(), this.commitTree(theirs), baseHash ? this.commitTree(baseHash) : {});
      if (merged.conflicts.length) {
        Object.assign(this.work, merged.tree);
        merged.conflicts.forEach(f => { this.conflicts[f] = true; });
        this.pendingMerge = { tip: theirs, branch: name };
        this._bump('merges');
        this.flags.mergeConflictEver = true;
        line(`Auto-merging failed — CONFLICT (content): merge conflicts in:`, 'err');
        merged.conflicts.forEach(f => line(`  ${f}`, 'err'));
        line('Fix the <<<< ==== >>>> markers in the Files panel, then: git add <file> && git commit', 'info');
        return;
      }
      this.index = Object.assign({}, merged.tree);
      this.work = Object.assign({}, merged.tree);
      const hash = this.commitFromIndex(`Merge branch '${name}'`, [theirs]);
      this._bump('merges');
      line(`Merge made by the 'ort' strategy.`, 'ok');
      line(`[${this.head} ${hash.slice(0,7)}] Merge branch '${name}'`, 'ok');
    }

    _mergeBase(a, b) {
      const ra = this.reachable(a);
      let best = null;
      this.reachable(b).forEach(h => { if (ra.has(h) && (!best || this.chainOf(h).length < this.chainOf(best).length)) best = h; });
      return best;
    }

    _applyCommitDiff(c, line, allowConflicts) {
      // apply changes of commit c relative to its first parent onto work+index
      const parentTree = c.parents.length ? this.commitTree(c.parents[0]) : {};
      const newTree = c.tree;
      const conflicts = [];
      const files = new Set([...Object.keys(parentTree), ...Object.keys(newTree)]);
      files.forEach(f => {
        const from = f in parentTree ? parentTree[f] : undefined;
        const to = f in newTree ? newTree[f] : undefined;
        const cur = f in this.work ? this.work[f] : undefined;
        if (from === to) return; // no change in this commit
        if (cur === from || (cur === undefined && from === undefined)) {
          if (to === undefined) { delete this.work[f]; delete this.index[f]; }
          else { this.work[f] = to; this.index[f] = to; }
        } else if (cur === to) {
          // already applied
        } else {
          conflicts.push(f);
          if (allowConflicts) {
            this.work[f] = conflictBlock(cur, to === undefined ? '(deleted)' : to);
            this.conflicts[f] = true;
          }
        }
      });
      return conflicts;
    }

    _cmdCherryPick(args, line) {
      this.ran.add('cherry-pick');
      const ref = args[0];
      if (!ref) { line('usage: git cherry-pick <commit>', 'err'); return; }
      const h = this.resolveRef(ref);
      if (!h || h.ambiguous) { line(`fatal: bad revision '${ref}'`, 'err'); return; }
      const c = this.commits[h];
      const headH = this.headCommit();
      if (headH && this.reachable(headH).has(h)) { line(`already applied — ${h.slice(0,7)} is an ancestor of HEAD, skipping.`, 'warn'); return; }
      const conflicts = this._applyCommitDiff(c, line, true);
      this._bump('cherryPicks');
      if (conflicts.length) {
        this.flags.cherryConflictEver = true;
        line(`CONFLICT (content): cherry-pick of ${h.slice(0,7)} conflicts in:`, 'err');
        conflicts.forEach(f => line(`  ${f}`, 'err'));
        line('resolve the markers, git add, git commit to finish.', 'info');
        return;
      }
      const msg = c.msg + ` (cherry picked from commit ${h.slice(0,7)})`;
      const newHash = this.commitFromIndex(msg);
      this.flags.lastCherry = { orig: h, copy: newHash };
      line(`Created ${newHash.slice(0,7)} on '${this.head}' — same change as ${h.slice(0,7)}, NEW hash.`, 'ok');
      line(`Notice: the copy has a different hash because its parent changed. That is expected!`, 'info');
    }

    _cmdRevert(args, line) {
      this.ran.add('revert');
      const ref = args[0];
      if (!ref) { line('usage: git revert <commit>', 'err'); return; }
      const h = this.resolveRef(ref);
      if (!h || h.ambiguous) { line(`fatal: bad revision '${ref}'`, 'err'); return; }
      const c = this.commits[h];
      const st = this.statusInfo();
      if (!st.clean) { line('error: cannot revert with a dirty working tree — commit or stash first', 'err'); return; }
      // inverse apply: restore parent state for files changed by c
      const parentTree = c.parents.length ? this.commitTree(c.parents[0]) : {};
      const files = new Set([...Object.keys(c.tree), ...Object.keys(parentTree)]);
      files.forEach(f => {
        const inParent = f in parentTree;
        if (inParent) { this.work[f] = parentTree[f]; this.index[f] = parentTree[f]; }
        else { delete this.work[f]; delete this.index[f]; }
      });
      const hash = this.commitFromIndex(`Revert "${c.msg}"`);
      this._bump('reverts');
      line(`[${this.head} ${hash.slice(0,7)}] Revert "${c.msg}"`, 'ok');
      line('Revert creates a NEW commit that undoes the old one — history is never rewritten.', 'info');
    }

    _cmdReset(args, line) {
      this.ran.add('reset');
      let mode = 'mixed';
      args.forEach(a => { if (['--soft', '--mixed', '--hard'].includes(a)) mode = a.slice(2); });
      const refArgs = args.filter(a => !['--soft', '--mixed', '--hard'].includes(a));
      const ref = refArgs[0] || 'HEAD';
      const target = this.resolveRef(ref);
      if (!target || target.ambiguous) { line(`fatal: ambiguous argument '${ref}'`, 'err'); return; }
      if (!this.head) { line('fatal: no commits on this branch yet', 'err'); return; }
      const old = this.headCommit();
      this.branches[this.head] = target;
      if (mode === 'hard') {
        const tree = this.commitTree(target);
        this.work = Object.assign({}, tree);
        this.index = Object.assign({}, tree);
        this.conflicts = {};
        this.pendingMerge = null;
      } else if (mode === 'mixed') {
        this.index = Object.assign({}, this.commitTree(target));
      }
      // soft: leave index/work untouched → old HEAD becomes staged changes
      this._bump('resets');
      line(`Head is now at ${target.slice(0,7)} "${this.commits[target].msg}" (${mode})`, 'ok');
      if (mode === 'soft') line('The undone changes are now STAGED — check git status / git diff --staged.', 'info');
      if (mode === 'hard') line('Working tree and index were overwritten. Uncommitted changes are gone forever.', 'warn');
    }

    _cmdRebase(args, line) {
      this.ran.add('rebase');
      const onto = args[0];
      if (!onto || !(onto in this.branches)) { line(`fatal: unsupported rebase target '${onto || '?'}' (give a branch name, e.g. git rebase main)`, 'err'); return; }
      if (onto === this.head) { line('Current branch is up to date, nothing to rebase.', 'info'); return; }
      const baseTip = this.branches[onto];
      const myTip = this.headCommit();
      if (!myTip) { line('fatal: nothing to rebase', 'err'); return; }
      const baseSet = this.reachable(baseTip);
      // commits to replay: reachable from myTip, not from base, first-parent order
      const mine = this.chainOf(myTip).filter(h => !baseSet.has(h)).reverse();
      if (!mine.length) { line('Current branch is up to date, nothing to rebase.', 'info'); return; }
      // reset branch to base, then replay each commit's diff
      this.branches[this.head] = baseTip;
      const tree = this.commitTree(baseTip);
      this.work = Object.assign({}, tree);
      this.index = Object.assign({}, tree);
      let parent = baseTip;
      const conflicts = [];
      mine.forEach(h => {
        const c = this.commits[h];
        // diff against the commit's ORIGINAL parent, apply onto current work
        const origParent = c.parents.length ? this.commitTree(c.parents[0]) : {};
        const files = new Set([...Object.keys(origParent), ...Object.keys(c.tree)]);
        files.forEach(f => {
          const from = f in origParent ? origParent[f] : undefined;
          const to = f in c.tree ? c.tree[f] : undefined;
          const cur = f in this.work ? this.work[f] : undefined;
          if (from === to) return;
          if (cur === from || (cur === undefined && from === undefined)) {
            if (to === undefined) { delete this.work[f]; delete this.index[f]; }
            else { this.work[f] = to; this.index[f] = to; }
          } else if (cur === to) {
            // already applied
          } else {
            conflicts.push(f);
            this.work[f] = conflictBlock(cur, to === undefined ? '(deleted)' : to);
            this.conflicts[f] = true;
          }
        });
        const newHash = this.mkHash();
        this.commits[newHash] = { hash: newHash, msg: c.msg, parents: [parent], tree: Object.assign({}, c.tree) };
        parent = newHash;
      });
      this.branches[this.head] = parent;
      this._bump('rebases');
      if (conflicts.length) {
        line(`CONFLICT during rebase in: ${conflicts.join(', ')} — resolve, add, commit.`, 'err');
        return;
      }
      line(`Replayed ${mine.length} commit(s) onto '${onto}'. History is now linear.`, 'ok');
      line('Original commits still exist (unreachable) — that is why rebase is "rewriting" history.', 'info');
    }

    _cmdStash(args, line) {
      this.ran.add('stash');
      const sub = args[0];
      if (sub === 'list') {
        if (!this.stashes.length) line('No stash entries found.', 'info');
        this.stashes.forEach((s, i) => line(`stash@{${i}}: ${s.desc}`));
        return;
      }
      if (sub === 'pop' || sub === 'apply') {
        if (!this.stashes.length) { line('No stash entries found.', 'err'); return; }
        const s = this.stashes.pop();
        Object.assign(this.work, s.work);
        Object.keys(s.work).forEach(f => { if (!(f in this.work)) delete this.work[f]; });
        this._bump('stashPops');
        line(`Applied stash@{0} and dropped it. Your changes are back in the working tree.`, 'ok');
        return;
      }
      // stash push
      const st = this.statusInfo();
      if (st.clean) { line('No local changes to save', 'info'); return; }
      const snapWork = Object.assign({}, this.work);
      this.stashes.push({ work: snapWork, desc: 'WIP on ' + this.head });
      const tree = this.headTree();
      this.work = Object.assign({}, tree);
      this.index = Object.assign({}, tree);
      this.conflicts = {};
      this._bump('stashes');
      line('Saved working directory and index state — working tree clean.', 'ok');
      line('Your changes live in stash@{0}. Bring them back with: git stash pop', 'info');
    }

    _cmdRemote(args, line) {
      this.ran.add('remote');
      const sub = args[0];
      if (sub === 'add') {
        const name = args[1], url = args[2];
        if (!name || !url) { line('usage: git remote add <name> <url>', 'err'); return; }
        this.remote.url = url;
        this._bump('remoteAdds');
        line(`Added remote '${name}' → ${url}`, 'ok');
        line('(the game simulates the remote — pushes/pulls work against it)', 'info');
        return;
      }
      if (sub === '-v' || sub === '--verbose') {
        if (!this.remote.url) line('(no remotes)', 'info');
        else line(`origin\t${this.remote.url} (fetch)\norigin\t${this.remote.url} (push)`);
        return;
      }
      line('usage: git remote add origin <url> | git remote -v', 'err');
    }

    _cmdPush(line) {
      this.ran.add('push');
      if (!this.remote.url) { line('fatal: no configured remote. First: git remote add origin <url>', 'err'); return; }
      const h = this.headCommit();
      if (!h) { line('error: no commits to push yet', 'err'); return; }
      const remoteMain = this.remote.branches.main;
      if (remoteMain && !this.reachable(h).has(remoteMain)) {
        line(`! [rejected] ${this.head} -> ${this.head} (non-fast-forward)`, 'err');
        line(`remote has commits you don't have. Run: git pull`, 'err');
        return;
      }
      // copy commits + branch
      this.reachable(h).forEach(ch => { this.remote.commits[ch] = this.commits[ch]; });
      this.remote.branches[this.head] = h;
      this._bump('pushes');
      line(`To ${this.remote.url}`, 'ok');
      line(`   ${h.slice(0,7)}..${h.slice(0,7)} main -> main`, 'ok');
      // scripted teammate event (remote level only): first push seeds a teammate commit on the remote
      if (this.teammateEvent && !this.flags.teammateSeeded) {
        this.flags.teammateSeeded = true;
        const tHash = this.mkHash();
        const tree = Object.assign({}, this.commitTree(h).tree, { 'scoreboard.txt': 'HIGHSCORE: 9000\n' });
        this.remote.commits[tHash] = { hash: tHash, msg: 'Teammate: add scoreboard', parents: [h], tree };
        this.remote.branches.main = tHash;
        line('', '');
        line('*** A teammate just pushed "Teammate: add scoreboard" to the remote! ***', 'warn');
        line('*** Your local main is now behind. Try: git pull ***', 'warn');
      }
    }

    _cmdPullFetch(cmd, line) {
      this.ran.add(cmd);
      if (!this.remote.url) { line(`fatal: no configured remote. First: git remote add origin <url>`, 'err'); return; }
      // fetch: sync remote refs into remote view (already synced in this sim)
      const remoteMain = this.remote.branches.main;
      if (!remoteMain) { line('from ' + this.remote.url, 'info'); line(' * branch main -> FETCH_HEAD (nothing new)', 'info'); return; }
      if (cmd === 'fetch') {
        line(`From ${this.remote.url}`, 'ok');
        line(` * commit ${remoteMain.slice(0,7)} ("${this.commits[remoteMain] ? this.commits[remoteMain].msg : this.remote.commits[remoteMain].msg}") -> origin/main`, 'info');
        line('fetch only DOWNLOADS — nothing changed locally. Use git pull to integrate.', 'info');
        return;
      }
      // pull = fetch + merge
      const local = this.headCommit();
      if (local === remoteMain) { line('Already up to date.', 'info'); return; }
      if (local && this.reachable(local).has(remoteMain)) { line('Already up to date.', 'info'); return; }
      if (!local) {
        // fast-forward onto remote
        this._copyRemoteChain(remoteMain);
        this.branches[this.head] = remoteMain;
        const tree = this.commitTree(remoteMain);
        this.work = Object.assign({}, tree);
        this.index = Object.assign({}, tree);
        this._bump('pulls');
        line(`Fast-forward updated '${this.head}' — teammate's commit is now local.`, 'ok');
        return;
      }
      this._copyRemoteChain(remoteMain);
      const merged = this._mergeFiles(this.headTree(), this.commitTree(remoteMain), {});
      Object.assign(this.work, merged.tree);
      this.index = Object.assign({}, merged.tree);
      if (merged.conflicts.length) {
        merged.conflicts.forEach(f => { this.conflicts[f] = true; });
        line('CONFLICT during pull — resolve and commit.', 'err');
        return;
      }
      const hash = this.commitFromIndex(`Merge remote '${this.remote.url}' main`, [remoteMain]);
      this._bump('pulls');
      line(`Merged teammate's changes into '${this.head}' (${hash.slice(0,7)}).`, 'ok');
      line('You are now up to date with the remote.', 'ok');
    }
  }

  global.GitEngine = GitEngine;
  if (typeof module !== 'undefined' && module.exports) module.exports = { GitEngine };
})(typeof window !== 'undefined' ? window : globalThis);