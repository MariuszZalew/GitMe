/* ============================================================
 * Git Quest — levels.js
 * Level definitions: setup, theory, goals, quizzes, hints.
 * Pure data + functions. Usable from node for testing.
 * ============================================================ */
(function (global) {
  'use strict';

  const LEVELS = [

    /* ---------------- 1. First Commits ---------------- */
    {
      id: 'first-commits',
      title: 'First Commits',
      tag: 'basics',
      brief: 'Your first repository: stage a file and commit it.',
      cmds: ['git init', 'git status', 'git add .', 'git commit -m "first commit"'],
      hint: '1) git init  2) create a file in the Files panel and Save it  3) git add <file> (or git add .)  4) git commit -m "message"',
      theory: [
        { h: 'What is Git?', p: 'Git tracks the history of your project as a series of snapshots called commits. Each commit stores the state of all your files at that moment, plus a message explaining what changed.' },
        { h: 'The staging area', p: 'Git has a middle zone called the staging area (index). "git add" moves changes from your working directory INTO the staging area. "git commit" then records exactly what is staged. This two-step design lets you pick precisely which changes go into each snapshot.' },
        { h: 'Your mission', p: 'Initialize a repo, create a file, stage it, and make your first commit. Watch the commit graph light up!' }
      ],
      setup() { return {}; },
      goals: [
        { text: 'Initialize the repository (git init)', check: e => e.inited },
        { text: 'Create at least one file in the Files panel', check: e => Object.keys(e.work).length > 0 },
        { text: 'Stage a file (git add)', check: e => !!e.flags.everStaged },
        { text: 'Make your first commit (git commit -m "...")', check: e => e.stats.commits >= 1 && !!e.branches.main && Object.keys(e.commits[e.branches.main].tree).length > 0 }
      ],
      quiz: [
        { q: 'Which command moves changes from the working directory into the staging area?', opts: ['git commit', 'git add', 'git push', 'git log'], a: 1, why: 'git add stages changes; git commit records what is staged.' },
        { q: 'What does a commit store?', opts: ['Only the files you changed since the last commit', 'A snapshot of all staged files, plus metadata like message and parent', 'The entire working directory, staged or not', 'Only the diff text between commits'], a: 1, why: 'A commit is a snapshot of the staged tree, with a message and pointers to its parent(s).' }
      ]
    },

    /* ---------------- 2. Time Machine ---------------- */
    {
      id: 'inspect',
      title: 'Time Machine',
      tag: 'basics',
      brief: 'Inspect history and differences with status, log and diff.',
      cmds: ['git status', 'git log', 'git diff', 'git add app.js', 'git diff --staged'],
      hint: 'Edit app.js in the Files panel first, then run git diff to see your unstaged change. Stage it, then git diff --staged to see the staged version.',
      theory: [
        { h: 'git status', p: 'Always your first command when lost. It tells you which branch you are on, what is staged, what is modified but unstaged, and what is untracked.' },
        { h: 'git log', p: 'Lists commits newest-first. Add --oneline for a compact one-line-per-commit view. Every commit shows a short hash like a1b2c3d — its ID card.' },
        { h: 'git diff', p: 'Shows line-by-line differences. Plain "git diff" = working directory vs staging area. "git diff --staged" = staging area vs last commit. Knowing which two things you are comparing is the whole trick.' }
      ],
      setup(e) {
        return {
          inited: true,
          commits: [
            { msg: 'add app.js', tree: { 'app.js': 'console.log("hello")\n' } },
            { msg: 'add notes', parent: 'auto', tree: { 'app.js': 'console.log("hello v2")\n', 'notes.txt': 'idea: dark mode\n' } }
          ],
          branches: { main: 'auto' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Run git status', check: e => e.ran.has('status') },
        { text: 'Run git log', check: e => e.ran.has('log') },
        { text: 'Edit app.js in the Files panel (make it dirty)', check: e => !treesEqual(e.work, e.headTree()) },
        { text: 'Run git diff and see your unstaged change', check: e => e.ran.has('diff') },
        { text: 'Stage app.js, then run git diff --staged', check: e => e.ran.has('diff-staged') }
      ],
      quiz: [
        { q: 'git diff (no flags) compares…', opts: ['staging area vs last commit', 'working directory vs staging area', 'working directory vs last commit', 'two branches'], a: 1, why: 'Plain diff = worktree vs index. Use --staged for index vs last commit.' },
        { q: 'Which command shows the list of commits on your branch?', opts: ['git status', 'git diff', 'git log', 'git branch'], a: 2, why: 'git log walks the commit history; --oneline makes it compact.' }
      ]
    },

    /* ---------------- 3. Branch Out ---------------- */
    {
      id: 'branch-out',
      title: 'Branch Out',
      tag: 'branching',
      brief: 'Create a branch, switch to it, and commit on it.',
      cmds: ['git branch feature', 'git switch feature', 'git status', 'git commit -am "work on feature"'],
      hint: 'git branch feature creates the branch at the current commit. git switch feature moves you onto it (HEAD moves too). Edit a file, then commit — the commit lands on feature, not main.',
      theory: [
        { h: 'Branches are pointers', p: 'A branch is just a movable pointer to a commit — cheap and instant. Creating "feature" while on main copies the pointer; nothing is duplicated.' },
        { h: 'HEAD', p: 'HEAD is "where you are". When on a branch, HEAD points at the branch, and commits move the branch forward. Switching branches re-checks-out that branch\'s files into your working directory.' },
        { h: 'Why branch?', p: 'Branches let you experiment safely: main stays stable while feature can break things. You merge results back later.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [{ msg: 'init repo', tree: { 'README.md': '# Git Quest\n' } }],
          branches: { main: 'auto' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Create a branch named feature', check: e => 'feature' in e.branches },
        { text: 'Switch to the feature branch', check: e => e.head === 'feature' },
        { text: 'Make a commit while on feature', check: e => e.head === 'feature' && e.branches.feature !== e.aliases && e.chainOf(e.branches.feature).length > e.chainOf(e.branches.main).length },
        { text: 'Verify main did NOT receive your commit', check: e => e.chainOf(e.branches.main).length === 1 }
      ],
      quiz: [
        { q: 'In Git, a branch is…', opts: ['a full copy of the project', 'a movable pointer to a commit', 'a folder with copies of files', 'a lock on the repository'], a: 1, why: 'Branches are just named pointers — creating one is instantaneous.' },
        { q: 'What does HEAD represent?', opts: ['The newest commit in the repo', 'The branch/position you are currently on', 'The remote repository', 'The staging area'], a: 1, why: 'HEAD points at where you are; committing moves it forward.' }
      ]
    },

    /* ---------------- 4. Merge Time ---------------- */
    {
      id: 'merge-time',
      title: 'Merge Time',
      tag: 'branching',
      brief: 'Combine two diverged branches with a 3-way merge.',
      cmds: ['git switch main', 'git merge feature', 'git branch -d feature'],
      hint: 'Both branches changed different files, so Git can merge automatically and create a merge commit with two parents. Then delete the feature branch — its work lives on in main.',
      theory: [
        { h: 'Diverged history', p: 'Here main and feature both moved on from a common base commit. Git finds the base (merge base) and compares what each side changed.' },
        { h: '3-way merge', p: 'For each file: if only one side changed it, take that change. If both changed it differently, Git raises a CONFLICT for you to resolve. If the changes touch different files/lines, they combine automatically.' },
        { h: 'Merge commits', p: 'When histories diverge, the merge creates a new commit with TWO parents — the graph visibly rejoins. (If one branch had not moved, Git would just fast-forward the pointer — no merge commit.)' }
      ],
      setup() {
        return {
          inited: true,
          commits: [
            { msg: 'base', as: 'base', tree: { 'a.txt': 'line A\n', 'b.txt': 'line B\n' } },
            { msg: 'change a on feature', as: 'featA', parent: 'auto', tree: { 'a.txt': 'line A CHANGED\n', 'b.txt': 'line B\n' } },
            { msg: 'change b on main', as: 'mainB', parent: 'base', tree: { 'a.txt': 'line A\n', 'b.txt': 'line B CHANGED\n' } }
          ],
          branches: { main: 'mainB', feature: 'featA' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Be on main (git switch main)', check: e => e.head === 'main' },
        { text: 'Merge feature into main (git merge feature)', check: e => e.stats.merges >= 1 },
        { text: 'A merge commit with two parents exists on main', check: e => e.chainOf(e.branches.main).some(h => e.commits[h].parents.length === 2) },
        { text: 'Both changes present: a.txt CHANGED and b.txt CHANGED', check: e => e.work['a.txt'] === 'line A CHANGED\n' && e.work['b.txt'] === 'line B CHANGED\n' },
        { text: 'Bonus: delete the feature branch (git branch -d feature)', check: e => !('feature' in e.branches) }
      ],
      quiz: [
        { q: 'A merge commit has…', opts: ['one parent', 'two parents', 'no parents', 'the same hash as both branches'], a: 1, why: 'It joins two histories, so it records both tips as parents.' },
        { q: 'When does Git fast-forward instead of making a merge commit?', opts: ['Always', 'When one branch has not moved since the branch point', 'When there are conflicts', 'When you use git pull'], a: 1, why: 'If the target branch is a direct ancestor, Git just moves the pointer forward.' }
      ]
    },

    /* ---------------- 5. Conflict! ---------------- */
    {
      id: 'conflict',
      title: 'Conflict!',
      tag: 'branching',
      brief: 'Both branches changed the same line. Merge, resolve, finish.',
      cmds: ['git merge feature', 'git status', 'git add config.txt', 'git commit -m "resolve conflict"'],
      hint: 'Merge — Git will complain about config.txt and write <<<<<<< / ======= / >>>>>>> markers into it. Open the file in the Files panel, delete the markers and keep ONE version, Save, git add, git commit.',
      theory: [
        { h: 'Why conflicts happen', p: 'Git can auto-merge when only one side changed a file. When BOTH sides changed the same lines differently, Git refuses to guess and marks a conflict.' },
        { h: 'Reading the markers', p: '<<<<<<< HEAD shows your current version, ======= divides, >>>>>>> feature shows the incoming version. You decide the final content: keep one side, or blend them — then remove all marker lines.' },
        { h: 'Finishing', p: 'After editing: git add the resolved file (this marks it resolved), then git commit to complete the merge. The commit message is pre-suggested by Git; in this game any -m message works.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [
            { msg: 'config', as: 'base', tree: { 'config.txt': 'mode=fast\n' } },
            { msg: 'switch to slow mode', as: 'slow', parent: 'auto', tree: { 'config.txt': 'mode=slow\n' } },
            { msg: 'switch to medium mode', as: 'med', parent: 'base', tree: { 'config.txt': 'mode=medium\n' } }
          ],
          branches: { main: 'med', feature: 'slow' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Try git merge feature — trigger the conflict', check: e => !!e.flags.mergeConflictEver },
        { text: 'Resolve config.txt (no <<<<<<< markers left)', check: e => !e.hasConflictMarkers() && Object.keys(e.conflicts).length === 0 },
        { text: 'git add the resolved file, then commit the merge', check: e => e.chainOf(e.branches.main).some(h => e.commits[h].parents.length === 2) },
        { text: 'Working tree clean afterwards (git status)', check: e => e.statusInfo().clean }
      ],
      quiz: [
        { q: 'What do the <<<<<<< ======= >>>>>>> markers mean?', opts: ['A Git bug', 'A merge conflict you must resolve manually', 'Deleted lines', 'Comments'], a: 1, why: 'They bracket the two competing versions; you edit the file to one clean version.' },
        { q: 'After resolving a conflict you must…', opts: ['git reset --hard', 'git add the file, then git commit', 'delete the branch', 'git pull'], a: 1, why: 'add marks it resolved; commit finalizes the merge.' }
      ]
    },

    /* ---------------- 6. Undo It ---------------- */
    {
      id: 'undo',
      title: 'Undo It',
      tag: 'undo',
      brief: 'Two ways to undo: revert (safe) and reset --hard (destructive).',
      cmds: ['git log --oneline', 'git revert <hash>', 'git reset --hard HEAD~1'],
      hint: 'Find the hash of the "add junk" commit with git log --oneline, then git revert it (creates a NEW commit that removes junk.txt). Then git reset --hard HEAD~1 to drop the top commit from the branch.',
      theory: [
        { h: 'git revert', p: 'Creates a NEW commit that is the exact inverse of the target commit. History is never rewritten — perfect for undoing mistakes on shared/pushed branches.' },
        { h: 'git reset', p: 'Moves the branch pointer backwards. --soft keeps changes staged; --mixed keeps them unstaged; --hard OVERWRITES your working tree — uncommitted work is gone forever.' },
        { h: 'HEAD~1', p: 'Means "the first parent of HEAD" — one commit back. HEAD~2 is two back, etc.' },
        { h: 'Which to use?', p: 'Public/pushed history → revert. Local-only cleanup → reset. In this level: revert the junk commit, then reset --hard HEAD~1 to drop that revert commit and see how reset can erase commits from the branch.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [
            { msg: 'add game.js', as: 'c1', tree: { 'game.js': 'start()\n' } },
            { msg: 'add levels', as: 'c2', parent: 'auto', tree: { 'game.js': 'start()\n', 'levels.txt': '1 2 3\n' } },
            { msg: 'add junk', as: 'c3', parent: 'auto', tree: { 'game.js': 'start()\n', 'levels.txt': '1 2 3\n', 'junk.txt': 'oops\n' } }
          ],
          branches: { main: 'c3' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Revert the "add junk" commit (git revert <hash>)', check: e => e.stats.reverts >= 1 },
        { text: 'Drop the top commit with git reset --hard HEAD~1', check: e => e.stats.resets >= 1 },
        { text: 'Main history is back to exactly 3 commits', check: e => e.chainOf(e.branches.main).length === 3 }
      ],
      quiz: [
        { q: 'Which command undoes a commit by creating a NEW inverse commit?', opts: ['git reset --hard', 'git revert', 'git checkout', 'git rm'], a: 1, why: 'revert adds an inverse commit — safe for shared history.' },
        { q: 'git reset --hard …', opts: ['keeps all your changes staged', 'moves the branch and overwrites the working tree, destroying uncommitted changes', 'only affects the remote', 'deletes the .git folder'], a: 1, why: '--hard is destructive: pointer + index + worktree all move to the target.' }
      ]
    },

    /* ---------------- 7. Stash Shove ---------------- */
    {
      id: 'stash',
      title: 'Stash Shove',
      tag: 'undo',
      brief: 'Park unfinished changes, come back to them later.',
      cmds: ['git stash', 'git status', 'git stash pop'],
      hint: 'You have dirty work-in-progress. git stash saves it aside and cleans the tree. git status proves it is clean. git stash pop brings your changes back.',
      theory: [
        { h: 'What is stash?', p: 'A shelf for changes you are not ready to commit. git stash saves your modified/untracked work and resets the working tree to match the last commit.' },
        { h: 'stash pop', p: 'Reapplies the most recent stash and removes it from the shelf. Classic flow: stash → switch branch / pull → pop to continue where you left off.' },
        { h: 'Caution', p: 'Stashes are easy to forget about (git stash list shows them). Popping onto a dirty tree can conflict.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [{ msg: 'data', as: 'c1', tree: { 'data.txt': 'v1\n' } }],
          branches: { main: 'c1' },
          head: 'main',
          work: { 'data.txt': 'v1 EDIT\n', 'temp.txt': 'scratch notes\n' }
        };
      },
      goals: [
        { text: 'Run git stash to shelf your changes', check: e => e.stats.stashes >= 1 },
        { text: 'Confirm with git status that the tree is clean', check: e => e.ran.has('status') },
        { text: 'Run git stash pop to get your changes back', check: e => e.stats.stashPops >= 1 },
        { text: 'Your edits are restored (data.txt EDIT + temp.txt back)', check: e => e.work['data.txt'] === 'v1 EDIT\n' && 'temp.txt' in e.work }
      ],
      quiz: [
        { q: 'git stash does what?', opts: ['Deletes uncommitted changes', 'Saves uncommitted changes aside and cleans the working tree', 'Commits everything', 'Syncs with the remote'], a: 1, why: 'Stash shelves your work so the tree matches the last commit.' },
        { q: 'How do you see what is on the stash shelf?', opts: ['git stash list', 'git log', 'git status', 'git show stash'], a: 0, why: 'git stash list prints all stashed entries.' }
      ]
    },

    /* ---------------- 8. Cherry-Pick (STAR) ---------------- */
    {
      id: 'cherry-pick',
      title: 'Cherry-Pick',
      tag: 'advanced',
      star: true,
      brief: 'A critical fix sits on the wrong branch. Pluck just that commit onto main.',
      cmds: ['git log --oneline feature', 'git switch main', 'git cherry-pick <hash>', 'git log --oneline'],
      hint: 'Look at the feature branch log (git log --oneline feature). Find the hash of "Fix critical login bug" — NOT the WIP commit. git switch main, then git cherry-pick <that hash>. Only that one commit gets replayed onto main.',
      theory: [
        { h: 'The problem', p: 'Your teammate committed a critical bug fix to the feature branch — but main needs it NOW, and the branch also contains an unfinished WIP commit you must not ship.' },
        { h: 'What cherry-pick does', p: 'git cherry-pick <commit> takes the changes introduced by ONE commit and replays them as a NEW commit on your current branch. It is "picking one cherry from the branch" — hence the name.' },
        { h: 'New hash, same change', p: 'The copied commit gets a DIFFERENT hash than the original, because its parent (and thus its identity) changed. Same content change, new ID card. This is normal — and it means cherry-picking the same commit twice can create duplicates/conflicts.' },
        { h: 'When to use it', p: 'Hotfixes needed on a release branch, pulling one commit from a long-running branch, recovering a commit lost by a bad reset. Prefer merge/rebase for whole branches; cherry-pick for single commits.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [
            { msg: 'initial', as: 'c1', tree: { 'src.js': 'v1\n' } },
            { msg: 'Fix critical login bug', as: 'fix', parent: 'auto', tree: { 'src.js': 'v2\n', 'fix.txt': 'patch applied\n' } },
            { msg: 'WIP: experiments', as: 'wip', parent: 'auto', tree: { 'src.js': 'v2\n', 'fix.txt': 'patch applied\n', 'wip.txt': 'todo\n' } }
          ],
          branches: { main: 'c1', feature: 'wip' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Find the fix commit hash: git log --oneline feature', check: e => e.ran.has('log') },
        { text: 'Be on main', check: e => e.head === 'main' },
        { text: 'Cherry-pick ONLY the "Fix critical login bug" commit onto main', check: e => {
            const tip = e.branches.main;
            if (!tip) return false;
            const c = e.commits[tip];
            return c.msg.startsWith('Fix critical login bug') && c.parents[0] === e.aliases.c1 && tip !== e.aliases.fix;
          } },
        { text: 'The fix landed: src.js is v2 and fix.txt exists on main', check: e => e.work['src.js'] === 'v2\n' && 'fix.txt' in e.work },
        { text: 'The WIP commit stayed on feature (wip.txt NOT on main)', check: e => !('wip.txt' in e.work) && e.branches.feature === e.aliases.wip }
      ],
      quiz: [
        { q: 'cherry-pick copies…', opts: ['the whole branch', 'one commit\'s changes as a new commit', 'only the commit message', 'the staging area'], a: 1, why: 'It replays a single commit\'s diff onto your current branch as a new commit.' },
        { q: 'Why does a cherry-picked commit have a different hash?', opts: ['Git is randomizing', 'Its parent changed, and hashes cover parent + content + message', 'Hashes are never reused', 'It is a different file'], a: 1, why: 'A commit hash covers its tree, message, and parent(s) — new parent means new hash.' },
        { q: 'Best use case for cherry-pick?', opts: ['Merging a 200-commit feature', 'Getting one hotfix commit onto a release branch', 'Deleting a branch', 'Viewing history'], a: 1, why: 'Single-commit transplant onto another line of development.' }
      ]
    },

    /* ---------------- 9. Rebase Road ---------------- */
    {
      id: 'rebase',
      title: 'Rebase Road',
      tag: 'advanced',
      brief: 'Replay your feature commits on top of updated main for a linear history.',
      cmds: ['git switch feature', 'git rebase main', 'git log --oneline'],
      hint: 'Your feature branched from an OLD main. Switch to feature and run git rebase main — Git replays your two commits on top of the new main tip. The graph becomes one straight line.',
      theory: [
        { h: 'The situation', p: 'main moved on (new commit "main work") while your feature commits sit on the old base. Merging would add a merge bubble; rebasing rewrites your commits to sit ON TOP of the new main.' },
        { h: 'What rebase does', p: 'It detach-replays each of your commits onto the target tip, creating NEW commits (new hashes) with the same changes and messages. Result: a clean, linear history that is easy to read and bisect.' },
        { h: 'The golden rule', p: 'Never rebase commits that others have based work on (public/pushed branches). Rewriting history breaks their copies. Rebasing local, unpublished work is safe and tidy.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [
            { msg: 'base', as: 'c1', tree: { 'a.txt': '1\n' } },
            { msg: 'main work', as: 'c2', parent: 'auto', tree: { 'a.txt': '1\n', 'c.txt': 'new\n' } },
            { msg: 'feat a', as: 'f1', parent: 'c1', tree: { 'a.txt': '2\n' } },
            { msg: 'feat b', as: 'f2', parent: 'auto', tree: { 'a.txt': '2\n', 'b.txt': '3\n' } }
          ],
          branches: { main: 'c2', feature: 'f2' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Switch to the feature branch', check: e => e.head === 'feature' },
        { text: 'Run git rebase main', check: e => e.stats.rebases >= 1 },
        { text: 'Feature now sits on top of main (linear history)', check: e => e.chainOf(e.branches.feature).includes(e.branches.main) },
        { text: 'All files kept: a=2, b=3, c=new', check: e => e.work['a.txt'] === '2\n' && e.work['b.txt'] === '3\n' && e.work['c.txt'] === 'new\n' }
      ],
      quiz: [
        { q: 'Rebase produces…', opts: ['a merge commit', 'new commits replayed on top of the target — linear history', 'deleted history', 'conflicts always'], a: 1, why: 'Commits are re-created on the new base, giving a straight-line history.' },
        { q: 'The golden rule of rebasing:', opts: ['Rebase everything always', 'Never rebase public/pushed commits others may have built on', 'Only rebase merge commits', 'Rebase before every commit'], a: 1, why: 'Rewriting shared history breaks collaborators; rebase private work only.' }
      ]
    },

    /* ---------------- 10. Remote Control ---------------- */
    {
      id: 'remote',
      title: 'Remote Control',
      tag: 'remote',
      brief: 'Connect a remote, push your work, pull your teammate\'s.',
      cmds: ['git remote add origin <url>', 'git push', 'git pull', 'git remote -v'],
      hint: 'git remote add origin https://github.com/you/git-quest.git connects the simulated remote. git push uploads your commit — then a "teammate" pushes too, so git pull brings their commit down and merges it.',
      theory: [
        { h: 'Remotes', p: 'A remote is a named URL for another copy of the repository (origin = the main one). git remote add origin <url> registers it; git remote -v lists remotes.' },
        { h: 'Push vs pull', p: 'git push uploads your local commits to the remote. git pull downloads remote commits AND integrates them into your branch (fetch + merge). Push = publish; pull = synchronize.' },
        { h: 'Non-fast-forward', p: 'If the remote has commits you don\'t have, push is REJECTED until you pull first. History must agree before it can be shared.' }
      ],
      setup(e) {
        e.teammateEvent = true;
        return {
          inited: true,
          commits: [{ msg: 'init', as: 'c1', tree: { 'game.js': 'start()\n' } }],
          branches: { main: 'c1' },
          head: 'main'
        };
      },
      goals: [
        { text: 'Add the remote: git remote add origin <url>', check: e => !!e.remote.url },
        { text: 'Push your commit (git push)', check: e => e.stats.pushes >= 1 && !!e.remote.branches.main },
        { text: 'Pull your teammate\'s commit (git pull)', check: e => e.stats.pulls >= 1 && 'scoreboard.txt' in e.work },
        { text: 'Local main contains the remote\'s latest commit', check: e => e.reachable(e.branches.main).has(e.remote.branches.main) }
      ],
      quiz: [
        { q: 'git pull is roughly equivalent to…', opts: ['git fetch only', 'git fetch + integrate (merge) into your branch', 'git push', 'git clone'], a: 1, why: 'fetch downloads; pull then merges the downloaded commits into your current branch.' },
        { q: 'A push is rejected as non-fast-forward because…', opts: ['the remote URL is wrong', 'the remote has commits your branch does not contain', 'you forgot to commit', 'Git is broken'], a: 1, why: 'Pull first so your history includes the remote\'s commits, then push.' }
      ]
    },

    /* ---------------- 11. Capstone Exam ---------------- */
    {
      id: 'capstone',
      title: 'Capstone Exam',
      tag: 'exam',
      brief: 'Everything at once: cherry-pick a hotfix to main, leave WIP behind, publish.',
      cmds: ['git log --oneline hotfix', 'git cherry-pick <hash>', 'git remote add origin <url>', 'git push'],
      hint: 'The hotfix branch has a crash fix (h) and a WIP refactor (w). You are on main. Cherry-pick ONLY the crash fix onto main, verify the WIP is not on main, connect the remote and push.',
      theory: [
        { h: 'The scenario', p: 'Release day! A crash fix was committed to the hotfix branch, but the branch also holds half-finished refactor work. main must get the fix — and the studio repo must receive it.' },
        { h: 'Your checklist', p: '1) cherry-pick the crash fix onto main  2) prove the WIP stayed behind  3) git remote add origin + git push. No merging this time — precision only.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [
            { msg: 'stable release', as: 'c1', tree: { 'app.js': 'v1\n' } },
            { msg: 'Hotfix: crash on load', as: 'hot', parent: 'auto', tree: { 'app.js': 'v2\n', 'crash.txt': 'fixed\n' } },
            { msg: 'WIP: refactor', as: 'wip', parent: 'auto', tree: { 'app.js': 'v2\n', 'crash.txt': 'fixed\n', 'refactor.txt': 'half-done\n' } }
          ],
          branches: { main: 'c1', hotfix: 'wip' },
          head: 'main',
          remote: { url: null }
        };
      },
      goals: [
        { text: 'Cherry-pick the crash fix onto main', check: e => {
            const tip = e.branches.main;
            return !!tip && e.commits[tip].msg.startsWith('Hotfix: crash on load') && e.commits[tip].parents[0] === e.aliases.c1 && tip !== e.aliases.hot;
          } },
        { text: 'The WIP refactor did NOT come along', check: e => !('refactor.txt' in e.work) && e.branches.hotfix === e.aliases.wip },
        { text: 'Connect the remote and push main', check: e => !!e.remote.url && e.stats.pushes >= 1 && e.reachable(e.remote.branches.main || '').has(e.branches.main) }
      ],
      quiz: [
        { q: 'Why cherry-pick instead of merging the hotfix branch?', opts: ['Merge is slower', 'Merging would also bring the unfinished WIP commit', 'Cherry-pick is newer', 'No reason'], a: 1, why: 'Merge takes the whole branch history; cherry-pick takes exactly one commit.' },
        { q: 'After cherry-picking, the new commit on main…', opts: ['has the same hash as the original', 'has a new hash but the same changes', 'is identical to a merge commit', 'has no parent'], a: 1, why: 'New parent → new hash; the content change is the same.' }
      ]
    },

    /* ---------------- 12. Sandbox ---------------- */
    {
      id: 'sandbox',
      title: 'Sandbox',
      tag: 'free',
      freeplay: true,
      brief: 'Free play — every command works, no goals. Break things, then Reset Level.',
      cmds: ['git log --oneline', 'git branch', 'git status'],
      hint: 'Try anything: cherry-pick, rebase, revert, stash… the Reset Level button restores the starting state.',
      theory: [
        { h: 'Free play', p: 'A small pre-built repo with a main and feature branch, plus a connected remote. Experiment with every command from the game. Stuck? Reset Level restarts this sandbox.' }
      ],
      setup() {
        return {
          inited: true,
          commits: [
            { msg: 'seed', as: 'c1', tree: { 'main.js': 'hello\n' } },
            { msg: 'feature work', as: 'f1', parent: 'auto', tree: { 'main.js': 'hello\n', 'feature.js': 'new\n' } }
          ],
          branches: { main: 'c1', feature: 'f1' },
          head: 'main',
          remote: { url: 'https://github.com/you/sandbox.git' }
        };
      },
      goals: [],
      quiz: []
    }
  ];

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

  global.LEVELS = LEVELS;
  if (typeof module !== 'undefined' && module.exports) module.exports = { LEVELS, treesEqual };
})(typeof window !== 'undefined' ? window : globalThis);