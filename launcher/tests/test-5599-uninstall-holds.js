'use strict';
/*
  test-5599-uninstall-holds.js

      node launcher/tests/test-5599-uninstall-holds.js [folder]

  Issue #5599. Once the uninstall started deleting the install, DoUninstall
  turned off only the Uninstall button and ran Uninstall.RemoveNow on a pool
  thread. The delete takes minutes on a Game folder, and meanwhile Play, Scan
  and Fix, Make own folder and Install now stayed live, the two second timer
  kept watching Steam and Vortex, and the half hourly check could take an
  update: each writes into the install being removed.

  Since #5599 the delete is a wait like any other (OffThread), so the window's
  controls are off until the launcher closes, and the launcher's own work is
  stood down first. This reads the shipped C# and holds that:

    1. DoUninstall hands the delete to RemoveAndQuit once Uninstall.Begin has
       run, and deletes nothing itself;
    2. RemoveAndQuit marks the install as going, stops the timer and the half
       hourly check, and only then deletes, inside OffThread;
    3. Finish and Quit follow the delete with nothing awaited between, so no
       click lands between the window coming back and the quit;
    4. OffThread holds the window: its content is off while the work runs,
       and closing the window waits for it;
    5. an update check already on its way takes no update and starts no Fix
       once the install is going;
    6. the readers find nothing on planted code without the change, which is
       how the code before #5599 reads.

  Give it a folder to read another copy of launcher\app, which is how it was
  shown to fail on main before the change. Read only.
*/
const fs = require('fs');
const path = require('path');

const APP = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'app');
let passed = 0, failed = 0;
function yes(what, ok) {
  if (ok) { passed++; console.log('PASS  ' + what); } else { failed++; console.log('FAIL  ' + what); }
}
function read(name) {
  try { return fs.readFileSync(path.join(APP, name), 'utf8').replace(/\r\n/g, '\n'); } catch (e) { return ''; }
}

// Comments and strings blanked, so a word in either is never read as code.
function clean(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/@?"(?:[^"\\\n]|\\.)*"/g, (m) => '"' + ' '.repeat(Math.max(0, m.length - 2)) + '"');
}

// The body of the static method named, from the cleaned source, or ''.
function body(src, name) {
  const c = clean(src);
  const m = new RegExp('\\bstatic\\s+[\\w.<>\\[\\], ]+?\\s' + name + '\\s*\\([^()]*\\)\\s*\\{').exec(c);
  if (!m) return '';
  let depth = 0;
  for (let i = m.index + m[0].length - 1; i < c.length; i++) {
    if (c[i] === '{') depth++;
    else if (c[i] === '}' && --depth === 0) return c.slice(m.index, i + 1);
  }
  return '';
}

// The first index of a call or statement, or -1.
const at = (code, re) => { const m = re.exec(code); return m ? m.index : -1; };

function checks(shell, update, waiting) {
  const du = body(shell, 'DoUninstall');
  const rq = body(shell, 'RemoveAndQuit');
  const r = {};

  // 1. DoUninstall hands over.
  const begin = at(du, /\bUninstall\s*\.\s*Begin\s*\(/);
  const hand = at(du, /\bBegin\s*\(\s*RemoveAndQuit\s*\(/);
  r.handsOver = begin >= 0 && hand > begin;
  r.deletesNothingItself = du.length > 0 && !/\bRemoveNow\s*\(/.test(du) && !/\bTask\s*\.\s*Run\s*\(/.test(du);

  // 2. Stood down, then the delete in OffThread.
  const off = at(rq, /\bawait\s+OffThread\s*\(/);
  const removeIn = (() => {
    if (off < 0) return false;
    const open = rq.indexOf('{', off);
    let depth = 0;
    for (let i = open; i < rq.length; i++) {
      if (rq[i] === '{') depth++;
      else if (rq[i] === '}' && --depth === 0) return /\bUninstall\s*\.\s*RemoveNow\s*\(/.test(rq.slice(open, i));
    }
    return false;
  })();
  const mark = at(rq, /\bremoving\s*=\s*true\s*;/);
  const stopTimer = at(rq, /\btimer\s*\.\s*Stop\s*\(\s*\)/);
  const stopPoll = at(rq, /\bStopLauncherPoll\s*\(\s*\)/);
  r.deletesInOffThread = removeIn;
  r.stoodDownFirst = off > 0 && [mark, stopTimer, stopPoll].every((i) => i >= 0 && i < off);

  // 3. Finish and Quit after the delete, nothing awaited between.
  const finish = at(rq, /\bUninstall\s*\.\s*Finish\s*\(/);
  const quit = at(rq, /\bQuit\s*\(\s*\)/);
  const tail = off >= 0 ? rq.slice(rq.indexOf(';', off) + 1) : '';
  r.finishThenQuit = off >= 0 && finish > off && quit > finish && !/\bawait\b/.test(tail);

  // 4. OffThread holds the window; closing waits for it.
  const ot = body(waiting, 'OffThread');
  const hw = body(waiting, 'HoldWindow');
  r.offThreadHolds = /\bHoldWindow\s*\(\s*\)/.test(ot) && /\bLetWindowGo\s*\(\s*\)/.test(ot) &&
    /\bheldContent\s*\.\s*IsEnabled\s*=\s*false\s*;/.test(hw) && /\bwaitDepth\s*\+\+/.test(hw);
  const wire = body(shell, 'Wire');
  const closing = at(wire, /\bwin\s*\.\s*Closing\s*\+=/);
  r.closeWaits = closing >= 0 && /if\s*\(\s*!\s*quitting\s*&&\s*waitDepth\s*>\s*0\s*\)\s*\{\s*e\s*\.\s*Cancel\s*=\s*true\s*;/.test(wire.slice(closing));

  // 5. A check on its way drops its answer.
  const cu = body(update, 'CheckUpdatesBackground');
  const post = at(cu, /\bDispatcher\s*\.\s*UIThread\s*\.\s*Post\s*\(/);
  const drop = post >= 0 ? at(cu.slice(post), /\bif\s*\(\s*removing\s*\)\s*return\s*;/) : -1;
  const answer = post >= 0 ? at(cu.slice(post), /\bLauncherAnswer\s*\(/) : -1;
  r.answerDropped = drop >= 0 && answer > drop &&
    /\bUpdateBySelf\s*\(/.test(cu.slice(post)) && /\bFixAfterVortex\s*\(/.test(cu.slice(post));
  return r;
}

const shell = read('Shell.cs'), update = read('ShellUpdate.cs'), waiting = read('Waiting.cs');
yes('Shell.cs, ShellUpdate.cs and Waiting.cs are there to read', !!(shell && update && waiting));
const r = checks(shell, update, waiting);

yes('1. DoUninstall hands the delete to RemoveAndQuit after Uninstall.Begin', r.handsOver);
yes('   and deletes nothing itself, on a pool thread or otherwise', r.deletesNothingItself);
yes('2. RemoveAndQuit deletes with Uninstall.RemoveNow inside OffThread, so the window\'s controls are off', r.deletesInOffThread);
yes('   having first marked the install as going and stopped the two second timer and the half hourly check', r.stoodDownFirst);
yes('3. Finish and Quit follow the delete, with nothing awaited between', r.finishThenQuit);
yes('4. OffThread turns the window\'s content off for the wait and gives it back after', r.offThreadHolds);
yes('   and closing the window waits while a wait runs', r.closeWaits);
yes('5. an update check already on its way drops its answer, update and Fix included, once the install is going', r.answerDropped);

// ---- 6. planted: the code before #5599 --------------------------------------
const before = `
static class Shell {
    static void DoUninstall()
    {
        btnUninstall.IsEnabled = false;
        string[] rest = Uninstall.Begin(cfg, dropMods, Log);
        System.Threading.Tasks.Task.Run(delegate
        {
            string[] later = Uninstall.RemoveNow(rest, runningFrom);
            Dispatcher.UIThread.Post(new Action(delegate { Uninstall.Finish(later, dropMods); Quit(); }));
        });
    }
}`;
const beforeUpdate = `
static void CheckUpdatesBackground(bool loud)
{
    Dispatcher.UIThread.Post(delegate
    {
        LauncherAnswer(asked, launcher, launcherNote, launcherWhy, loud);
        UpdateBySelf();
        FixAfterVortex();
    });
}`;
const p = checks(before, beforeUpdate, waiting);
yes('6. planted code as it was before #5599 fails the hand over, the delete in OffThread and the dropped answer',
  !p.handsOver && !p.deletesNothingItself && !p.deletesInOffThread && !p.stoodDownFirst && !p.finishThenQuit && !p.answerDropped);
const commented = checks(shell.replace(/(\n\s*)(if \(timer != null\) timer\.Stop\(\);\n\s*StopLauncherPoll\(\);)/, '$1// $2'), update, waiting);
yes('   and a stand down left only in a comment is not read as code', !commented.stoodDownFirst);

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
