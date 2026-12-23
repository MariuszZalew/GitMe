/* Node test harness: play every level with scripted commands, assert all goals pass. */
const { GitEngine } = require('./js/engine.js');
const { LEVELS } = require('./js/levels.js');

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('  FAIL: ' + msg); }
}

function play(id, script) {
  const level = LEVELS.find(l => l.id === id);
  const e = new GitEngine();
  e.loadLevel(level);
  for (const step of script) {
    if (typeof step === 'string') e.run(step);
    else if (step.edit) Object.assign(e.work, step.edit); // simulate Files-panel edits
    else if (step.check) step.check(e);
  }
  console.log(`[${id}]`);
  level.goals.forEach((g, i) => {
    let ok = false;
    try { ok = g.check(e); } catch (err) { ok = false; console.error('  goal threw: ' + err.message); }
    assert(ok, `goal ${i + 1} not done: ${g.text}`);
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${g.text}`);
  });
  return e;
}

/* ---- Level 1: first commits ---- */
play('first-commits', [
  'git init',
  'git status',
  { edit: { 'hello.txt': 'hello world\n' } },
  'git add hello.txt',
  'git commit -m "first commit"',
  'git status'
]);

/* ---- Level 2: inspect ---- */
play('inspect', [
  'git status',
  'git log',
  { edit: { 'app.js': 'console.log("hello v3")\n' } },
  'git diff',
  'git add app.js',
  'git diff --staged'
]);

/* ---- Level 3: branch out ---- */
play('branch-out', [
  'git branch feature',
  'git switch feature',
  { edit: { 'README.md': '# Git Quest\nfeature stuff\n' } },
  'git commit -am "work on feature"',
  'git log --oneline'
]);

/* ---- Level 4: merge ---- */
play('merge-time', [
  'git switch main',
  'git merge feature',
  'git branch -d feature',
  'git status'
]);

/* ---- Level 5: conflict ---- */
play('conflict', [
  'git merge feature',
  'git status',
  { edit: { 'config.txt': 'mode=medium\n' } },
  'git add config.txt',
  'git commit -m "resolve conflict"',
  'git status'
]);

/* ---- Level 6: undo ---- */
(function () {
  const level = LEVELS.find(l => l.id === 'undo');
  const e = new GitEngine();
  e.loadLevel(level);
  e.run('git log --oneline');
  e.run(`git revert ${e.aliases.c3}`);
  e.run('git reset --hard HEAD~1');
  console.log('[undo]');
  level.goals.forEach((g, i) => {
    let ok = false;
    try { ok = g.check(e); } catch (err) { ok = false; }
    assert(ok, `goal ${i + 1}: ${g.text}`);
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${g.text}`);
  });
})();

/* ---- Level 7: stash ---- */
play('stash', [
  'git status',
  'git stash',
  'git status',
  'git stash pop',
  'git status'
]);

/* ---- Level 8: cherry-pick (star) ---- */
(function () {
  const level = LEVELS.find(l => l.id === 'cherry-pick');
  const e = new GitEngine();
  e.loadLevel(level);
  e.run('git log --oneline feature');
  e.run('git switch main');
  e.run(`git cherry-pick ${e.aliases.fix}`);
  e.run('git log --oneline');
  console.log('[cherry-pick]');
  level.goals.forEach((g, i) => {
    let ok = false;
    try { ok = g.check(e); } catch (err) { ok = false; console.error('  goal threw: ' + err.message); }
    assert(ok, `goal ${i + 1}: ${g.text}`);
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${g.text}`);
  });
  // extra sanity: the cherry copy has a different hash, same tree content as fix
  const tip = e.branches.main;
  assert(tip !== e.aliases.fix, 'cherry copy must have a NEW hash');
  assert(e.commits[tip].msg.includes('cherry picked from commit'), 'cherry message annotation');
})();

/* ---- Level 9: rebase ---- */
play('rebase', [
  'git switch feature',
  'git rebase main',
  'git log --oneline',
  'git status'
]);

/* ---- Level 10: remote ---- */
play('remote', [
  'git remote add origin https://github.com/you/git-quest.git',
  'git push',
  'git pull',
  'git status'
]);

/* ---- Level 11: capstone ---- */
(function () {
  const level = LEVELS.find(l => l.id === 'capstone');
  const e = new GitEngine();
  e.loadLevel(level);
  e.run(`git cherry-pick ${e.aliases.hot}`);
  e.run('git remote add origin https://github.com/studio/game.git');
  e.run('git push');
  console.log('[capstone]');
  level.goals.forEach((g, i) => {
    let ok = false;
    try { ok = g.check(e); } catch (err) { ok = false; console.error('  goal threw: ' + err.message); }
    assert(ok, `goal ${i + 1}: ${g.text}`);
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${g.text}`);
  });
})();

/* ---- Level 12: sandbox smoke ---- */
(function () {
  const level = LEVELS.find(l => l.id === 'sandbox');
  const e = new GitEngine();
  e.loadLevel(level);
  ['git status', 'git log --oneline', 'git branch', 'git stash', 'git remote -v'].forEach(c => e.run(c));
  console.log('[sandbox] smoke OK, goals: ' + level.goals.length);
})();

/* ---- negative tests ---- */
(function () {
  console.log('[negatives]');
  const e = new GitEngine();
  const level = LEVELS.find(l => l.id === 'first-commits');
  e.loadLevel(level);
  let out = e.run('git status');
  assert(out.some(l => l.cls === 'err'), 'status before init should error');
  out = e.run('git commit -m "x"');
  assert(out.some(l => l.cls === 'err'), 'commit before init should error');
  e.run('git init');
  out = e.run('git commit');
  assert(out.some(l => l.cls === 'err'), 'commit without -m should error');
  out = e.run('git add nosuch.txt');
  assert(out.some(l => l.cls === 'err'), 'add missing file should error');
  out = e.run('git push');
  assert(out.some(l => l.cls === 'err'), 'push without remote should error');
  out = e.run('git bogus-cmd');
  assert(out.some(l => l.cls === 'err'), 'unknown command should error');
  console.log('  negatives done');
})();

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);