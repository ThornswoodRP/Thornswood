'use strict';
/*
  test-staff-people-browser.js

  The pages under Staff, People, and World, Notice boards and Themes and
  loot, in a real browser:
  each draws what staff-people.ts sends it (tests/fixtures/staff-people.js has
  the made-up rows), and each button sends the line the server knows. The
  server's side is test-staff-people-pages.js.

      node game\tests\test-staff-people-browser.js
*/
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['theme', 'icons', 'skills', 'party', 'journal', 'help', 'settings', 'dungeons'].map(name => path.join(__dirname, '../ui/thornswood-' + name + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths.slice(1)).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); process.exitCode = 0; return; }

const expression = C.readText + ';(' + (async function (sources, rowsOf) {
  var lines = [], results = [], messages = [], at = 0, detail = null, shown = null, errors = [];
  window.addEventListener('error', function (e) { errors.push(e.message); });
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = {sendMessage: function () { messages.push(Array.from(arguments).join(' ')); }};
  window.thornswoodNet = {say: function (line) { lines.push(line); return true; }};
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  var menu = window.thornswoodMenu, F = rowsOf(Date.now());
  function asked() { return lines.filter(function (l) { return l.indexOf('/staffpage ') === 0; }).map(function (l) { return JSON.parse(decodeURIComponent(l.slice(11))); }); }
  function lastAsk(what) { return asked().filter(function (a) { return what ? a.do === what : a.do !== 'open' && a.do !== 'close'; }).pop() || {}; }
  /* The server's answer to the page that is up. */
  function answer(said) {
    var open = lastAsk('open');
    menu.setStaffPeople({at: ++at, page: open.page, pick: JSON.parse(JSON.stringify(open.pick)), data: JSON.parse(JSON.stringify(F[open.page](open.pick, detail))), said: said || null});
  }
  var root, body;
  function text() { return body.textContent; }
  function button(words, nth) { return Array.from(root.querySelectorAll('.body button,.watch-strip button')).filter(function (b) { return b.textContent === words; })[nth || 0]; }
  function press(words, nth) { var b = button(words, nth); if (!b) { yes('there is a button: ' + words, false); return; } b.click(); }
  function field(words) { return root.querySelector('.body [aria-label="' + words + '"]'); }
  function type(words, value) { var b = field(words); if (!b) { yes('there is a box: ' + words, false); return; } b.value = value; b.dispatchEvent(new Event('input', {bubbles: true})); }
  function choose(words, value) { var b = field(words); if (!b) { yes('there is a list: ' + words, false); return; } b.value = value; b.dispatchEvent(new Event('change', {bubbles: true})); }
  function because(words) { var b = root.querySelector('.menu-leave textarea'); if (!b) { yes('it asks for a reason: ' + words, false); return; } b.value = words; b.dispatchEvent(new Event('input')); root.querySelector('.menu-leave .primary').click(); }
  function sure() { var b = root.querySelector('.menu-leave .primary'); if (!b) { yes('it asks first', false); return; } b.click(); }
  function row(words) { return Array.from(body.querySelectorAll('tr')).filter(function (r) { return r.textContent.indexOf(words) >= 0; })[0]; }
  function go(tab) { menu.openTab(tab); if (!asked().length || lastAsk('open').page) answer(); }
  function same(a, b) { return Object.keys(b).every(function (k) { return JSON.stringify(a[k]) === JSON.stringify(b[k]); }); }
  function sent(line) { return lines[lines.length - 1] === line; }

  menu.setCharacter({creating: false, identity: {name: 'Ulfgar', profile: 2155}});
  function person(p, name, tags, more) { return Object.assign({p: p, name: name, tags: tags, account: '9', discordName: 'd' + p, down: false, frozen: false, silenced: 0, spectate: true}, more); }
  window.thornswoodParty.setData({me: 2155, online: [], near: [], staffPermissions: {movement: true, kick: true, ban: true, reports: true, progression: true, progressionAdmin: true, banAdmin: true, visibility: true},
    staffOnline: [person(2155, 'Ulfgar', ['Gamemaster'], {me: true, staff: true}), person(1876, 'Corvus Aldaine', ['Business Owner']), person(1993, 'Selene Varo', ['Steward']), person(2077, 'Imani Saadia', ['New'])]});
  menu.setOffice({staff: true, pages: [], down: {seconds: 600, leastSeconds: 1, mostSeconds: 1800}});
  menu.open(); root = document.getElementById('ts-menu'); body = root.querySelector('.body');
  yes('somebody with none of these pages has none of their tabs', !menu.availableTabs().some(function (t) { return t.source === 'staff-people'; }));
  menu.setOffice({staff: true, pages: Object.keys(F), down: {seconds: 600, leastSeconds: 1, mostSeconds: 1800}});
  yes('the pages stand in the order of the drawing', menu.availableTabs().filter(function (t) { return t.group === 'Staff'; }).slice(0, 11).map(function (t) { return t.label; }).join(', ') ===
    window.thornswoodMenu.availableTabs().filter(function (t) { return t.key === 'staff-pages'; })[0].label + ', Online, Who Is Down, Claims, Doors and Rent, Progression, Give Back, Contracts, Reports, Record, Trade Log');

  // -- Online
  menu.openTab('staff-online');
  yes('a page asks for itself and says it is reading', same(lastAsk('open'), {page: 'online'}) && text().indexOf('Reading') >= 0);
  answer();
  yes('everybody is listed with where they are and what is open against them', text().indexOf('4 on Main') >= 0 && row('Corvus Aldaine').textContent.indexOf('2 warnings') >= 0 && row('Corvus Aldaine').textContent.indexOf('Riften, The Ratway') >= 0);
  yes('nobody can move, kick or watch themselves', !button('TP to Them') && !button('Kick') && !button('Spectate'));
  row('Corvus Aldaine').click(); answer();
  press('TP to Them'); yes('TP to them', sent('/goto #1876'));
  press('Spectate'); yes('Spectate', sent('/spectate #1876'));
  press('Freeze'); because('stuck'); yes('Freeze carries a reason', sent('/freeze #1876 stuck'));
  choose('Silence for', '1h'); press('Silence'); because('shouting'); yes('Silence carries its length and a reason', sent('/silence #1876 1h shouting'));
  press('Repair Their Gear'); yes('Repair their gear', sent('/repairgear for #1876'));
  press('Heal'); yes('Heal', sent('/heal for #1876'));
  press('Kick'); yes('Kick waits for a reason', root.querySelector('.menu-leave .primary').disabled); because('would not stop'); yes('and carries it', sent('/kick #1876 would not stop'));
  press('Ban'); root.querySelector('.menu-leave [aria-label=Duration]').value = '2h'; because('said it again'); yes('Ban carries its length and a reason', sent('/ban #1876 2h said it again'));
  press('Message'); because('come here'); yes('Message goes to them', same(lastAsk(), {do: 'message', pid: 1876, text: 'come here'}));
  press('Pack'); answer(); yes('their pack is shown', same(lastAsk('open').pick, {pid: 1876, look: 'pack'}) && text().indexOf('Hunting Bow') >= 0);
  press('Inspect'); answer(); yes('and how they are', text().indexOf('Blightbrewer, Advanced') >= 0);
  press('Flagged'); yes('Flagged shows who has something open', !!row('Corvus Aldaine') && !row('Selene Varo'));
  press('Everyone');
  var find = field('Name, account, number'); find.focus(); type('Name, account, number', 'imani');
  yes('the search keeps the field and shows who it fits', document.activeElement === field('Name, account, number') && !!row('Imani Saadia') && !row('Corvus Aldaine'));
  type('Name, account, number', '');
  row('Corvus Aldaine').click(); answer(); press('Claims'); answer();
  yes('Claims opens on theirs', field('Find a place or holder').value === 'Corvus Aldaine' && !!row('Honeyside') && !row('Breezehome'));

  // -- watching
  window.dispatchEvent(new CustomEvent('thornswoodObservationWatching', {detail: {detached: true}}));
  yes('while staff watch, the menu is one strip', menu.isObserving() && root.classList.contains('observing') && getComputedStyle(body).display === 'none' && getComputedStyle(root.querySelector('.watch-strip')).display === 'flex');
  window.dispatchEvent(new CustomEvent('thornswoodObservationClosed'));
  yes('and the menu is whole again when it ends', !menu.isObserving() && !root.classList.contains('observing') && getComputedStyle(body).display !== 'none');

  // -- Who is down
  go('staff-who');
  yes('who is down, by whom, and a clock that is held', row('Imani Saadia').textContent.indexOf('Held at 3:00 by Ulfgar') >= 0 && /[34]:\d\d/.test(row('Corvus Aldaine').textContent));
  press('Hold the Clock'); yes('Hold the clock', sent('/downstaff hold 1876'));
  press('Stand Up'); because('fell through'); yes('Stand up carries a reason', sent('/downstaff up 1876 fell through'));
  press('Wake Now'); sure(); yes('Wake now asks first', sent('/downstaff wake 1876'));
  press('Change on Rules, Death');
  type('Down before waking, minutes and seconds', '12:30'); press('Save'); yes('the down clock is set in minutes and seconds', sent('/downstaff seconds 750'));

  // -- Claims
  go('staff-door'); type('Find a place or holder', ''); answer();
  row('Honeyside').click(); answer();
  yes('the one picked is asked about, with its keys and furniture', lastAsk('open').pick.id === 'b:S' && text().indexOf('Corvus Aldaine, Selene Varo') >= 0 && field('Most furniture').value === '40');
  yes('nothing to fill in stands open by itself', !field('New name') && !field('Assign to'));
  press('Rename'); type('New name', 'The Old Mill'); press('Rename', 1); yes('Rename', same(lastAsk(), {do: 'rename', kind: 'property', id: 'b:S', to: 'The Old Mill'}));
  answer({ok: true, text: 'Renamed.'}); yes('the answer stands over the foot', root.querySelector('.menu-status').textContent === 'Renamed.');
  press('Assign To\u2026'); choose('Assign to', '1993'); press('Assign'); yes('Assign to somebody in the world', same(lastAsk(), {do: 'assign', id: 'b:S', to: 1993}));
  press('Add Days'); type('Days', '3'); press('Add'); yes('Add days', same(lastAsk(), {do: 'days', id: 'b:S', n: 3}));
  press('Change the Locks'); yes('new locks ask for a second press', lastAsk().do === 'days'); root.querySelectorAll('.body .tsbtn.bad')[0].click(); yes('and then go', same(lastAsk(), {do: 'locks', id: 'b:S'}));
  press('Open Its Chests'); answer(); yes('what is in its chests', text().indexOf('Deathbell') >= 0);
  press('Unclaim'); because('moved away'); yes('Unclaim carries a reason', same(lastAsk(), {do: 'unclaim', kind: 'property', id: 'b:S', why: 'moved away'}));
  press('Lapsing Soon'); yes('Lapsing soon', !!row('Honeyside') && !row('Breezehome')); press('Lapsing Soon');
  choose('Hold', 'solitude'); yes('one hold', !!row('Proudspire Manor') && !row('Honeyside')); choose('Hold', '');
  press('Farms'); answer(); yes('a farm has a row for each plot sown', !!row('Cabbage') && row('Leek').textContent.indexOf('Ripe') >= 0);
  press('Ripen Now'); yes('Ripen now', same(lastAsk(), {do: 'ripen', id: 2077, plot: 11}));
  press('Storage'); answer(); press('Look Inside'); answer(); yes('a chest is looked into', text().indexOf('Bread') >= 0);
  press('Stalls'); answer(); press('End the Claim'); because('never there'); yes('a stall is let go here', sent('/stall endby riften:4 never there'));
  press('Lost'); answer(); answer(); yes('what a fallen city took, whose it was and what was in it (#10494)', !!row('Lod\u2019s House') && text().indexOf('Oathkeeper') >= 0 && !button('Unclaim'));
  press('The Things'); yes('giving the things back asks for a second press', lastAsk().do !== 'givelost'); press('Press Again: All of It Goes to Their Pack'); yes('and then goes', same(lastAsk(), {do: 'givelost', id: '4'}));
  press('The Place'); press('Press Again: It Is Theirs Again'); yes('so does the place', same(lastAsk(), {do: 'returnlost', id: '4'}));
  row('Pale farm').click(); answer(); yes('a farm has its place to give back and no things', !button('The Things') && !!button('The Place'));
  row('What they carried').click(); answer(); yes('what the dead carried lies where they fell, and is not staff\'s to give', text().indexOf('It lies where they fell') >= 0 && !button('The Things') && !button('The Place'));

  // -- Doors and rent
  go('staff-rents');
  yes('every claim, its rent and what is owed', !!button('Every Claim, 5') && row('Vlindrel Hall').textContent.indexOf('1,060') >= 0 && /\d d \d+:\d\d:\d\d/.test(row('Breezehome').textContent));
  type('Gold', '75'); press('Set Rent'); because('it grew'); yes('a rent carries a reason', sent('/rent building a:S 75 it grew'));
  press('Rent Paid'); yes('Rent paid', sent('/rent building a:S paid 2077 50'));
  press('Debt'); row('Vlindrel Hall').click(); press('Forgive the Debt'); because('it burned'); yes('a debt is forgiven with a reason', same(lastAsk(), {do: 'forgive', id: 'd:S', pid: 1993, why: 'it burned'}));
  yes('a place nobody holds has nobody to evict', !button('Evict') && !field('Gold'));
  press('Every Claim, 5'); row('Stall 4').click(); press('End It on Claims, Stalls'); answer(); yes('a stall is sent to Claims', text().indexOf('End the Claim') >= 0 && lastAsk('open').pick.kind === 'stalls');

  // -- Progression
  go('staff-craft'); choose('Character', '1876'); answer();
  yes('their ranks, perks and tree', row('Gatherer').textContent.indexOf('of 250') >= 0 && row('Second Wind').textContent.indexOf('Has it') >= 0 && field('Vitality').value === '2');
  type('Vitality', '4'); type('Work, Gatherer', '200'); answer(); yes('what was typed stays when the page is drawn again', field('Vitality').value === '4');
  press('Save'); yes('Save sends what changed and nothing else', same(lastAsk(), {do: 'progress', pid: 1876, changes: [{what: 'work', key: 'gatherer', n: 200}, {what: 'skill', key: 'vitality', n: 4}]}));
  answer({ok: true, text: 'Done.'}); yes('and the fields say what the server has', field('Vitality').value === '2');
  type('Vitality', '9'); var before = lines.length; press('Save'); yes('more than fills a skill is refused here', lines.length === before && root.querySelector('.menu-status').textContent.indexOf('0 to 5') >= 0); answer({ok: true, text: ''});
  press('Rank Up'); yes('Rank up', sent('/craftstaff raise 1876 gatherer'));
  row('Blightbrewer').click(); press('Rank Down'); yes('Rank down, on the row picked', same(lastAsk(), {changes: [{what: 'lower', key: 'blightbrewer'}]}));
  press('Grant'); yes('a perk is its skill filled', same(lastAsk(), {changes: [{what: 'skill', key: 'vitality', n: 5}]}));
  press('Take Away'); yes('and taken back', same(lastAsk(), {changes: [{what: 'skill', key: 'vigor', n: 0}]}));
  choose('Secondary', 'edgewright'); press('Add a Secondary'); yes('Add a secondary', same(lastAsk(), {changes: [{what: 'teach', key: 'edgewright'}]}));
  choose('Class', 'miner'); sure(); yes('a class is changed once it is sure', sent('/setclass miner for #1876'));
  choose('Profession', 'mage'); sure(); yes('a profession too, with its schools', sent('/setprofession mage destruction,restoration for #1876'));
  press('Reset the Tree'); sure(); yes('Reset the tree asks first', sent('/resetprogression tree #1876'));
  type('What the recipe makes', 'paralysis'); press('Check'); answer(); yes('why a bench will not show it', text().indexOf('It takes an Expert Blightbrewer.') >= 0);

  // -- Give back
  go('staff-give'); choose('Who', '2077'); type('Item name or ID', 'iron'); answer();
  yes('the matches are buttons', !!Array.from(body.querySelectorAll('.chip')).find(function (c) { return c.textContent.indexOf('Iron Ingot') === 0; }));
  Array.from(body.querySelectorAll('.chip')).find(function (c) { return c.textContent.indexOf('Iron Ingot') === 0; }).click();
  type('How many', '12'); type('Reason: they are told it with the item', 'the forge floor'); press('Give Back'); sure();
  yes('given by its exact ID with the reason', lines.indexOf('/craftstaff give 2077 12 5ace4:Skyrim.esm | the forge floor') >= 0); answer();
  yes('the fields are empty after', field('Item name or ID').value === '');
  press('Yes'); yes('the Council says yes', same(lastAsk(), {do: 'yes', id: 4}));
  type('Limit', '2500'); press('Save'); yes('and sets the limit', same(lastAsk(), {do: 'limit', n: 2500}));

  // -- Contracts, Reports, Record, Trade log
  go('staff-contracts'); yes('a contract with its terms and how it stands', text().indexOf('Understone Keep') >= 0 && row('Selene Varo and').textContent.indexOf('Kept') >= 0);
  type('Find a name or word', 'snowberries'); yes('found by a word in it', !!row('Selene Varo and') && !row('Corvus Aldaine and'));
  go('staff-reports'); yes('the report on the card is read whole', same(lastAsk('report'), {act: 'detail', id: 'iabc1', revision: 2}));
  detail = {id: 'iabc1', revision: 2, replies: [], chat: [{at: Date.now(), name: 'Selene Varo', profile: 1993, text: 'Where did my rings go?'}]}; answer();
  yes('with what was said near them', text().indexOf('Where did my rings go?') >= 0);
  var reads = asked().filter(function (a) { return a.act === 'detail'; }).length; answer(); yes('and is not asked for again', asked().filter(function (a) { return a.act === 'detail'; }).length === reads);
  press('Take It'); yes('Take it', same(lastAsk('report'), {act: 'claim', id: 'iabc1', revision: 2}));
  press('Reply'); because('on my way'); yes('Reply', same(lastAsk('report'), {act: 'reply', text: 'on my way'}));
  press('Taken, 1'); yes('what is taken, and by whom', !!row('Imani Saadia') && text().indexOf('Taken By') >= 0);
  go('staff-record'); press('Corvus Aldaine'); answer(); yes('a character who is not in the world is read', lastAsk('open').pick.pid === 1876 && text().indexOf('not in the world') >= 0 && text().indexOf('1,200') >= 0);
  choose('How far back', '365'); yes('a year back', lastAsk('open').pick.days === 365); answer();
  type('Character number', '1993'); press('Read'); yes('by number', lastAsk('open').pick.pid === 1993);
  go('staff-trade-log'); yes('the trade log', row('2 Paralysis Draught').textContent.indexOf('for 240 gold') >= 0 && row('Honeyside chest').textContent.indexOf('Flagged') >= 0);
  // The previous rows must leave before any reply, and a delayed error must obey the same filters (#10786).
  var firstTradePick = lastAsk('open').pick;
  press('Company Sales'); yes('one kind', lastAsk('open').pick.kind === 'sale');
  var salePick = lastAsk('open').pick;
  yes('changing kind immediately clears the table but keeps the controls', !row('Honeyside chest') && !!field('Gold') && !!field('Name, item or number'));
  menu.setStaffPeople({at: ++at, page: 'trades', pick: firstTradePick, data: {flag: 1000, error: 'late error'}});
  yes('a prior search cannot show an error', text().indexOf('late error') < 0);
  answer();
  var uses = asked().length;
  type('Name, item or number', 'Corvus');
  yes('editing a name hides the rows without a search on each letter', !row('Honeyside chest') && asked().length === uses);
  answer();
  yes('a background refresh does not restore rows while typing', !row('Honeyside chest') && field('Name, item or number').value === 'Corvus');
  choose('Name, item or number', 'Corvus');
  yes('committing the name starts its own search', lastAsk('open').pick.q === 'Corvus' && !row('Honeyside chest'));
  menu.setStaffPeople({at: ++at, page: 'trades', pick: lastAsk('open').pick, data: {flag: 1000, rows: [], error: 'current error'}});
  yes('an error on the current search is shown', text().indexOf('current error') >= 0);
  type('Name, item or number', ''); choose('Name, item or number', '');
  yes('a new search clears the error before a response', text().indexOf('current error') < 0);
  var latest = lastAsk('open').pick;
  menu.setStaffPeople({at: ++at, page: 'trades', pick: salePick, data: F.trades()});
  yes('returning to previous filters never accepts their old response', !row('Honeyside chest'));
  var oldAt = ++at;
  menu.setStaffPeople({at: ++at, page: 'trades', pick: {search: latest.search, kind: 'sale', q: ''}, data: F.trades()});
  menu.setStaffPeople({at: oldAt, page: 'trades', pick: latest, data: {flag: 1000, rows: null}});
  yes('an older loading message cannot hide a completed search', !!row('Honeyside chest'));
  go('staff-contracts');
  menu.openTab('staff-trade-log');
  menu.setStaffPeople({at: ++at, page: 'trades', pick: latest, data: F.trades()});
  yes('reopening the same page starts a fresh search', !row('Honeyside chest'));
  answer();
  var net = window.thornswoodNet;
  window.thornswoodNet = null; choose('How far back', '7'); window.thornswoodNet = net;
  yes('a send failure clears old rows and shows why', !row('Honeyside chest') && text().indexOf('not connected') >= 0);
  choose('How far back', '1'); answer();
  type('Gold', '5000'); press('Save'); yes('the flag is set', same(lastAsk(), {do: 'flag', n: 5000}));

  // -- Notice boards
  go('staff-boards'); answer();
  yes('a hold\u2019s board is read', lastAsk('open').pick.hold === 'whiterun' && text().indexOf('Twenty logs to Belethor.') >= 0);
  press('Take It Down'); because('old'); yes('a post comes down with a reason', same(lastAsk(), {do: 'takedown', hold: 'whiterun', n: 2, why: 'old'}));
  type('Title', 'The gate'); type('What the notice says', 'It is shut.'); choose('Where it goes up', 'all'); press('Put It Up');
  yes('and one goes up on every board', same(lastAsk(), {do: 'post', hold: 'all', from: 'The Court of Whiterun', title: 'The gate', text: 'It is shut.'}));
  press('Move Here', 1); document.dispatchEvent(new KeyboardEvent('keydown', {key: 'c', bubbles: true, cancelable: true})); document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true})); because('it blocked the door'); yes('a board is turned and moved', sent('/board move riften 5 it blocked the door'));

  // -- Themes and loot
  go('staff-loot'); answer();
  yes('the five tiers', body.querySelectorAll('table')[0].querySelectorAll('tr').length === 6 && row('60 to 120').textContent.indexOf('10 to 20') >= 0);
  yes('a tier with no tomes has no field for them', !field('Chance of a spell tome, percent') && text().indexOf('No spell tomes at this tier') >= 0);
  row('60 to 120').click(); yes('the picked tier is changed by staff', text().indexOf('Changed by staff') >= 0 && field('End chest, most gold').value === '120' && field('Chance of a spell tome, percent').value === '13');
  type('End chest, most gold', '20'); press('Save'); yes('the low number over the high one is not sent', !lastAsk().what && root.textContent.indexOf('End chest gold: whole numbers') >= 0);
  type('End chest, most gold', '150'); type('Chance of a rare piece, percent', '22.5'); press('Save');
  yes('a tier is saved whole', same(lastAsk(), {do: 'loot', what: 'tier', tier: '4', urn: {gold: [4, 10], items: [1, 3]}, chest: {gold: [10, 20], items: [4, 6]}, end: {gold: [60, 150], items: [2, 3]}, tome: 13, rare: 22.5}));
  answer(); press('Back to the First Numbers'); sure(); yes('and goes back', same(lastAsk(), {what: 'tierstart', tier: '4'}));
  press('Themes'); answer(); answer(); yes('the themes, with the first one open', lastAsk('open').pick.theme === 'general' && row('Bandit hold').textContent.indexOf('1') >= 0);
  row('Draugr barrow').click(); answer(); yes('a theme\u2019s goods and places', button('Garnet').getAttribute('aria-pressed') === 'true' && button('Iron ore').getAttribute('aria-pressed') === 'false' && !!row('Ansilvund') && !row('Redoran'));
  press('Iron ore'); yes('a good goes in', same(lastAsk(), {what: 'good', theme: 'barrow', desc: 'ore', on: true}));
  press('Garnet'); yes('and out', same(lastAsk(), {what: 'good', theme: 'barrow', desc: 'gar', on: false}));
  choose('Theme of Ansilvund', 'giantcamp'); yes('a place is moved', same(lastAsk(), {what: 'place', cell: 'a', theme: 'giantcamp'}));
  type('A new theme\u2019s name'.replace('\u2019', "'"), 'Spider nest'); press('Add a Theme'); yes('a theme is added', same(lastAsk(), {what: 'themenew', name: 'Spider nest'}));
  var look = field('Find a place'); look.value = 'redoran'; look.dispatchEvent(new Event('input', {bubbles: true})); look.dispatchEvent(new Event('change', {bubbles: true}));
  yes('a place is looked for in every theme', lastAsk('open').pick.find === 'redoran' && !lastAsk('open').pick.theme); answer(); yes('and found', !!row('Redoran'));
  row('Giant camp').click(); answer(); press('Remove the Theme'); sure(); yes('an added theme goes', same(lastAsk(), {what: 'themegone', theme: 'giantcamp'}));

  menu.close(); yes('closing lets the page go', asked().pop().do === 'close');
  yes('nothing threw' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ',' + require('../../tests/fixtures/staff-people.js').toString() + ')';
C.evaluate(browser, expression).then(function (results) {
  results.forEach(function (r) { console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]); });
  const bad = results.filter(r => !r[1]).length;
  console.log(bad ? bad + ' failed' : 'all ' + results.length + ' passed');
  process.exitCode = bad ? 1 : 0;
}).catch(function (e) { console.log('FAIL the page did not run: ' + (e.stack || e)); process.exitCode = 1; });
