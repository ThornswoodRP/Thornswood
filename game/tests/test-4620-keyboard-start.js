'use strict';
const fs = require('fs'), path = require('path');
const makePage = require('../../tests/fixtures/panel-page.js');
// Its colours come from thornswood-theme.js, which index.html loads before it.
const source = fs.readFileSync(path.join(__dirname, '../ui/thornswood-theme.js'), 'utf8') + '\n' +
  fs.readFileSync(process.env.SELECT || path.join(__dirname, '../ui/thornswood-select.js'), 'utf8');
let pass = 0, fail = 0;
function yes(label, value, detail) { console.log((value ? 'PASS ' : 'FAIL ') + label); if (!value && detail) console.log(JSON.stringify(detail)); value ? pass++ : fail++; }
function rig(preview, patch) {
  const p = makePage(); let now = 10000; const timers = [];
  class Clock extends Date { static now() { return now; } }
  p.win.Date = Clock;
  p.win.setTimeout = (fn, ms) => { timers.push({ fn, ms, active: true }); return timers.length; };
  p.win.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].active = false; };
  p.messages = [];
  p.win.skyrimPlatform.sendMessage = (...args) => p.messages.push(args);
  p.win.THORNSWOOD_SELECT = { slots: 2, characters: [{ profileId: 11, name: 'Aldis' }, { profileId: 22, name: 'Sera' }] };
  if (preview) { p.win.THORNSWOOD_SELECT.intro=false; p.win.THORNSWOOD_SELECT.front=true; p.win.THORNSWOOD_SELECT.characters[0].preview='one'; p.win.THORNSWOOD_SELECT.characters[1].preview='two'; }
  if (patch) p.run('bridge', fs.readFileSync(path.join(__dirname, '../ui/thornswood-bridge.js'), 'utf8'));
  p.run('select', source);
  p.api = p.win.thornswoodSelect;
  p.node = selector => p.doc.querySelector('#ts-select ' + selector);
  p.key = (key, extra) => p.fire(p.doc.activeElement, 'keydown', key, extra);
  p.advance = ms => { now += ms; };
  p.expireAsk = () => timers.filter(t => t.active && t.ms === 1000).forEach(t => { t.active = false; t.fn(); });
  p.ask = () => {
    const message = p.messages.filter(m => m[0] === 'thornswood-front' && /^select:keycheck /.test(m[1])).at(-1);
    return message ? Number(message[1].split(' ').at(-1)) : 0;
  };
  p.opened = () => /opening/.test(p.node('.intro').className);
  // Continue as a click takes it (introEnd). The client is told nothing: it
  // waits for the pick with no clock (#7687), so 'choosing' is gone.
  p.continued = () => p.messages.some(m => m[0] === 'thornswood-front' && m[1] === 'select:intro: continue clicked, the choice starts now');
  p.pickCount = () => p.messages.filter(m => (m[0] === 'thornswood' && m[1] === 'select') ||
    (m[0] === 'thornswood-front' && /^select:want /.test(m[1]))).length;
  return p;
}
{
  const p = rig(); p.key('Enter');
  yes('before any native keyboard proof the seal stays closed without a mouse', !p.opened());
  p.api.keys(false); p.key('Enter'); p.key(' ');
  yes('keys reported as belonging to another window do not open the scroll', !p.opened());
  p.api.keys(true); p.key('Enter');
  yes('fresh native foreground proof permits Enter to open the scroll without a mouse', p.opened());
  yes('the opened scroll focuses its own checkbox', p.doc.activeElement === p.node('.skipnext'));
  p.key(' ');
  yes('Space toggles the scroll checkbox', p.node('.skipnext').checked === true);
  p.key(' ', { repeat: true });
  yes('a held Space does not keep toggling the checkbox', p.node('.skipnext').checked === true);
  p.key('Tab');
  yes('Tab reaches Continue', p.doc.activeElement === p.node('.go'));
  p.key('Tab', { shiftKey: true });
  yes('Shift Tab returns to the checkbox', p.doc.activeElement === p.node('.skipnext'));
  p.key('Tab'); p.key('Enter');
  yes('Enter on Continue goes the way a click on it does', p.continued());
  yes('continuing preserves the existing skip-scroll setting', p.messages.some(m => m[1] === 'select:intro off'));
  p.key('ArrowDown'); p.key('Enter');
  yes('the keyboard pick still asks the front for a seat before joining',
    p.messages.some(m => m[1] === 'select:want 22') && !p.messages.some(m => m[0] === 'thornswood' && m[1] === 'select'));
  p.api.go(); // The existing native front's seat response, not a second pick.
  yes('the same keyboard can pick the second character after the scroll',
    p.messages.some(m => m[0] === 'thornswood' && m[1] === 'select' && m[2] === 22), p.messages);
}
{
  const p = rig(); p.api.keys(true); p.advance(200); p.key('Enter');
  yes('a stale positive answer holds the opening key and asks the native front again', !p.opened() && p.ask() > 0);
  p.api.keys(true, p.ask() + 1);
  yes('an unrelated positive answer cannot release the held opening key', !p.opened());
  p.api.keys(false, p.ask());
  yes('a fresh refusal drops the held opening key', !p.opened());
  p.api.keys(true); p.advance(200); p.key('Enter'); p.api.keys(true, p.ask());
  yes('the matching fresh positive answer opens the scroll', p.opened());
}
{
  const p = rig(); p.api.keys(true); p.advance(200); p.key('Enter'); p.expireAsk();
  p.api.keys(true, p.ask());
  yes('a native answer after the held-key deadline cannot open the scroll', !p.opened());
}
{
  const p = rig(); p.api.keys(true); p.key('Enter'); p.key('Tab');
  p.advance(200); p.key('Enter');
  yes('Continue also waits for fresh native proof', !p.continued() && p.ask() > 0);
  p.api.keys(false, p.ask());
  yes('typing Enter in another window cannot continue', !p.continued());
}
{
  const p = rig(); p.api.keys(true); p.advance(200); p.key('Enter');
  p.node('.closed').onclick(); p.node('.go').onclick();
  const picks = p.pickCount();
  p.api.keys(true, p.ask());
  yes('an opening key held before mouse navigation cannot become a character pick',
    p.pickCount() === picks);
}
{
  const p = rig(); p.api.keys(true);
  p.key('Enter', { ctrlKey: true }); p.key('Enter', { altKey: true }); p.key('Escape');
  yes('modified Enter and Escape cannot skip the sealed scroll', !p.opened());
  p.key(' '); p.key(' ', { repeat: true });
  yes('Space opens the seal once without continuing or toggling a checkbox', p.opened() && !p.continued() && !p.node('.skipnext').checked);
  p.advance(200); p.key(' ');
  p.node('.go').focus(); p.api.keys(true, p.ask());
  yes('a held checkbox key cannot activate a different control after focus changes', !p.continued() && !p.node('.skipnext').checked);
}
{
  const p = rig(); p.api.keys(true); p.key('Enter'); p.key('Tab'); p.key('Enter');
  const picks = p.pickCount();
  p.key('Enter', { repeat: true });
  p.advance(200); p.key('Enter', { repeat: true }); p.api.keys(true, p.ask());
  yes('holding Continue Enter cannot play a character until Enter is pressed again',
    p.continued() && p.pickCount() === picks);
  p.api.keys(true); p.key('ArrowDown', { repeat: true }); p.key('Enter');
  yes('repeated arrows and a fresh Enter still choose a character',
    p.messages.some(m => m[1] === 'select:want 22'));
}
{
  const p=rig(true); p.api.keys(true);
  const requests=()=>p.messages.filter(m=>m[0]==='thornswood'&&m[1]==='preview');
  yes('the highlighted saved character requests a local preview without choosing a seat',requests().at(-1)?.[2]===11 && p.pickCount()===0);
  p.api.previewState(11,'ready');
  yes('the live stage becomes visible only after the matching native reply',p.doc.querySelector('#ts-select').classList.contains('preview-live'));
  p.key('ArrowDown');
  yes('highlighting a second slot requests its own preview',requests().at(-1)?.[2]===22);
  p.api.previewState(11,'ready');
  yes('a superseded preview reply cannot expose the first character',!p.doc.querySelector('#ts-select').classList.contains('preview-live'));
  p.key('Enter');
  yes('playing still requests a seat and cancels the local preview',p.messages.some(m=>m[0]==='thornswood'&&m[1]==='preview-close') && p.messages.some(m=>m[1]==='select:want 22'));
}
{
  const p = rig(true, true);
  p.api.keys(true);
  const first = p.node('[data-row-key="slot-1-11"]');
  const second = p.node('[data-row-key="slot-2-22"]');
  p.key('ArrowDown');
  yes('highlighting preserves the existing cards and selects the second card', first && second && p.node('[data-row-key="slot-1-11"]') === first && p.node('[data-row-key="slot-2-22"]') === second && second.classList.contains('at'));
  p.key('Delete');
  let field = p.node('.forgetname');
  yes('the box asks for the lit character by name', /\bon\b/.test(p.node('.forgetbox').className) && p.node('.forgetbox .q').textContent === 'Forget Sera?');
  yes('and its field has the keyboard', p.doc.activeElement === field);
  if (field) {
    // A letter typed the way the game hands it to the page (#9558): the
    // bridge refused every keypress while the choice said it was not open,
    // and a refused keypress puts no character in the box.
    const down = p.fire(field, 'keydown', 'S');
    const press = p.fire(field, 'keypress', 'S');
    yes('a letter typed into the delete confirmation is not refused with the bridge in the page',
      !down.defaultPrevented && !press.defaultPrevented && !press.stopped, { down: down.defaultPrevented, press: press.defaultPrevented, stopped: press.stopped });
    field.value = 'Se'; field.oninput.call(field);
    p.api.previewState(22, 'ready');
    yes('typing a confirmation updates its live button and retains the text', p.node('.forgetyes').getAttribute('aria-disabled') === 'true' && field.value === 'Se');
    field.value = 'Sera'; field.oninput.call(field);
    yes('complete confirmation enables the matching live button', p.node('.forgetyes').getAttribute('aria-disabled') === 'false');
    p.node('.at .bin').onclick({ stopPropagation() {} });
    yes('a fresh deletion prompt clears the previous confirmation', p.node('.forgetname').value === '' && p.node('.forgetyes').getAttribute('aria-disabled') === 'true');
    const keep = p.doc.querySelectorAll('#ts-select .btn2').find(n => n.textContent === 'Keep');
    yes('the Keep control exists', !!keep);
    if (keep) keep.onclick({ stopPropagation() {} });
    yes('keeping a character closes the box and retains its original card', !/\bon\b/.test(p.node('.forgetbox').className) && p.node('[data-row-key="slot-2-22"]') === second && !p.messages.some(m => m[1] === 'forget'));
    p.key('Escape');
    p.node('.quit').onclick();
    yes('Close the game asks first, with Back under the keyboard', /\bon\b/.test(p.node('.quitbox').className) &&
      p.doc.activeElement === p.node('.stay') && !p.messages.some(m => m[1] === 'select:quit'));
    p.key('Enter');
    yes('Enter on Back keeps the game and plays nobody', !/\bon\b/.test(p.node('.quitbox').className) &&
      p.pickCount() === 0 && !p.messages.some(m => m[1] === 'select:quit'));
    const lit = second.classList.contains('at');
    p.node('.quit').onclick(); p.key('ArrowDown'); p.key('Escape');
    yes('Escape does too, and no other key reaches the slots behind it', !/\bon\b/.test(p.node('.quitbox').className) && second.classList.contains('at') === lit);
    p.node('.quit').onclick(); p.node('.quityes').onclick();
    yes('and the second button closes it', p.messages.some(m => m[1] === 'select:quit'));
  }
}
// Run the same two scripts, in index.html order, before and after the first
// front tick. A full server or a refusal must never sit behind the painting.
function joining(list) {
  const p = makePage();
  const timers = new Map();
  let timer = 0;
  p.win.setTimeout = (fn, ms) => { timers.set(++timer, { fn, ms }); return timer; };
  p.win.clearTimeout = id => timers.delete(id);
  p.expire = (until = 210000) => {
    for (const [id, t] of timers) if (t.ms >= 90000 && t.ms <= until) { timers.delete(id); t.fn(); }
  };
  p.win.THORNSWOOD_SELECT = Object.assign({ slots: 2, intro: false, characters: [
    { profileId: 11, name: 'Aldis' }, { profileId: 22, name: 'Sera' }] }, list);
  p.win.THORNSWOOD_HINTS = ['Try the notice board.'];
  p.messages = [];
  p.win.skyrimPlatform.sendMessage = (...args) => p.messages.push(args);
  p.run('select', source);
  p.run('screen', fs.readFileSync(path.join(__dirname, '../ui/thornswood-loadscreen.js'), 'utf8'));
  p.api = p.win.thornswoodSelect;
  p.screen = p.win.thornswoodLoadscreen;
  p.pick = i => p.doc.querySelector('[data-row-key="slot-' + i + '-' + (i * 11) + '"] .btn2').onclick();
  p.key = key => p.fire(p.doc.activeElement, 'keydown', key);
  p.load = loading => {
    p.win.skyrimPlatformLoading = loading;
    p.fire(p.doc.body, 'skyrimPlatform:loading', '', { detail: { loading } });
  };
  p.seats = () => p.messages.filter(m => String(m[1]).startsWith('select:want ')).map(m => m[1]).join();
  p.chosen = () => p.messages.filter(m => m[0] === 'thornswood' && m[1] === 'select').map(m => m[2]).join();
  return p;
}
{
  const p = joining();
  p.load(true); p.load(false);
  yes('the initial menu load leaves slots visible', !p.screen.isUp());
  p.pick(2);
  yes('one early click paints the existing screen and hint before the first front tick',
    p.screen.isUp() && p.screen.hint() === 'Try the notice board.' && !p.seats() && !p.chosen());
  p.load(true); p.load(false);
  yes('a preview loading under the pick cannot uncover the slots', p.screen.isUp());
  p.screen.spawning(); p.screen.arrived(); p.screen.failed();
  yes('an old character finishing before a seat is granted cannot dismiss the pick',
      p.screen.isUp() && !p.messages.some(m => m[1] === 'load:failed'));
  p.api.keys(true); p.api.keys(true); p.key('Enter'); p.key('Delete');
  yes('the original slot waits for its own seat and hidden keys cannot delete it',
    p.seats() === 'select:want 22' && !p.chosen() && !p.doc.querySelector('.forgetbox').classList.contains('on'));
  p.api.go(); p.api.go(); p.api.acked();
  yes('a seat sends the character once and acknowledgement keeps the screen up',
    p.chosen() === '22' && p.screen.isUp() && !p.api.isOpen());
  p.load(true); p.load(false);
  yes('a load before the new character starts spawning does not count', p.screen.isUp());
  p.screen.arrived(); p.screen.failed();
  yes('the previous owner finishing after the seat cannot count as the next owner',
    p.screen.isUp() && !p.messages.some(m => m[1] === 'load:failed'));
  p.screen.spawning(); p.load(true); p.load(false); p.expire();
  yes('the native close still waits for that character to settle', p.screen.isUp());
  p.screen.arrived();
  yes('arrival releases the screen and the selector stays down', !p.screen.isUp() && !p.api.isOpen());
  p.load(true); p.screen.arrived();
  yes('a late owner event cannot cancel a later travel load', p.screen.isUp());
  p.load(false);
  yes('ordinary travel still ends normally', !p.screen.isUp());
}
{
  const p = joining({ front: true });
  p.api.keys(true); p.key('ArrowDown'); p.key('Enter');
  yes('Enter puts up the painting before the seat reply', p.screen.isUp() && p.seats() === 'select:want 22');
  p.api.line({ id: 22, place: 3, of: 5 });
  yes('the queue takes over with no character sent', !p.screen.isUp() && !p.chosen() && p.api.isOpen());
  p.api.go();
  yes('joining from the line puts the painting back', p.screen.isUp() && p.chosen() === '22');
  p.api.acked(); p.api.close();
  yes('a refusal uncovers the returning character choice', !p.screen.isUp());
}
{
  const p = joining({ front: true });
  p.api.keys(true); p.key('Delete');
  yes('a deletion question leaves the slots in view', !p.screen.isUp() && !p.seats());
  p.key('Escape'); p.pick(1); p.api.go(); p.api.acked();
  p.screen.spawning(); p.screen.arrived();
  yes('a character switch can finish without a native loading menu', !p.screen.isUp());
}
{
  const p = joining({ front: true });
  p.pick(1); p.api.go(); p.screen.spawning(); p.api.acked(); p.screen.arrived();
  yes('an owner spawn can start before the browser gets the pick acknowledgement',
    !p.screen.isUp() && !p.api.isOpen() && p.chosen() === '11');
}
{
  const p = joining({ characters: [{ profileId: 11, name: 'Aldis', banned: true }] });
  p.pick(1);
  yes('a banned character gets the explanation without a load', !p.screen.isUp() && !p.seats());
}
{
  const p = joining({ front: true });
  p.pick(1); p.api.go(); p.api.acked();
  p.screen.spawning(); p.load(true); p.screen.arrived();
  yes('arrival before the native load ends keeps the painting', p.screen.isUp());
  p.load(false);
  yes('the later native end then releases it', !p.screen.isUp());
}
{
  const p = joining();
  p.fire(p.doc.body, 'mousemove', ''); p.key('Enter'); p.key('Delete');
  yes('the mouse alone gives neither Play nor Forget the keyboard', !p.screen.isUp() && !p.seats() &&
      !/\bon\b/.test(p.doc.querySelector('.forgetbox').className));
  p.pick(2); p.key('Escape');
  yes('the early Escape waits for a keyboard answer', p.screen.isUp() && !p.seats());
  p.api.keys(true);
  yes('Escape cancels a pick before the front sends it', !p.screen.isUp() && p.api.isOpen() && !p.seats());
  p.pick(1);
  yes('a fresh choice after cancellation uses its own slot', p.seats() === 'select:want 11');
}
{
  const p = joining();
  p.pick(2); p.key('Escape'); p.api.keys(true);
  yes('Escape needs no mouse move before a confirmed cancellation', !p.screen.isUp() && !p.seats());
}
{
  const p = joining();
  p.fire(p.doc.body, 'mousemove', ''); p.pick(2); p.key('Escape'); p.api.keys(false); p.api.keys(true);
  yes('an Escape from another window cannot cancel the click', p.screen.isUp() && p.seats() === 'select:want 22');
}
{
  const p = joining();
  p.pick(2); p.key('Escape'); p.expire(); p.pick(1); p.api.keys(true);
  yes('cancelling a timed out pick cannot cancel a new one', p.screen.isUp() && p.seats() === 'select:want 11');
}
{
  const p = joining();
  p.pick(2); p.expire(); p.api.keys(true);
  yes('a missing front returns to the slots and cannot send a stale pick', !p.screen.isUp() && p.api.isOpen() && !p.seats());
}
for (const failure of ['missing owner', 'failed outfit', 'refusal', 'late callback']) {
  const p = joining({ front: true });
  p.pick(1); p.api.go(); p.api.acked();
  p.expire(180000);
  yes(failure + ' allows the server time to explain a refused pass', p.screen.isUp());
  if (failure === 'failed outfit') { p.screen.spawning(); p.screen.failed(); }
  if (failure === 'refusal') p.api.close();
  if (failure === 'late callback') { p.screen.spawning(); p.screen.arrived(); }
  p.expire(); p.screen.failed();
  const messages = p.messages.filter(m => m[1] === 'load:failed');
  yes(failure + ' releases the painting with only the required recovery',
      !p.screen.isUp() && messages.length === (failure === 'missing owner' || failure === 'failed outfit' ? 1 : 0));
}
{
  const p = joining({ front: true, characters: [
    { profileId: 11, name: 'Aldis', preview: 'one' }, { profileId: 22, name: 'Sera', preview: 'two' }] });
  p.pick(2); p.pick(1);
  yes('Play on another slot does not start a preview just to cancel it or accept another click',
      p.messages.filter(m => m[1] === 'preview').map(m => m[2]).join() === '11' && p.seats() === 'select:want 22');
}
console.log(pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0;
