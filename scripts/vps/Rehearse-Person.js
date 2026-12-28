// scripts/vps/Rehearse-Person.js
//
// The made-up person of the restore rehearsal's deletion check (#5014,
// Rehearse-OnBox.ps1 -Deletion). It writes and reads only the folders it is
// given, which are the rehearsal's own.
//
//     node Rehearse-Person.js plant <game folder> <site folder> <person.json>
//     node Rehearse-Person.js there <server folder> <person.json>
//     node Rehearse-Person.js gone  <server folder> <person.json>
//
// plant  puts the person into an unpacked backup's game folder: a character
//        in world/changeForms, and their row in four files of private: the
//        card, the take counts, when they last left, and a farm, which is a
//        register the gamemode lets go of. The site folder gets the
//        linked.json that ties the character to the Discord id. Nobody real
//        is named: the profile id is one nothing in the folder holds, and the
//        Discord id is past the largest a Discord id can be. person.json is
//        what was picked.
// there  reads a restored server folder and its world, and ends 0 with
//        PERSON THERE when the person is in every one of those places.
// gone   ends 0 with PERSON GONE when nothing names them: their record holds
//        only its form id and the deletion mark, or is not there; no other
//        saved form and no file in private names them, the staff logs aside;
//        and the copies a restore set aside hold no character, card, take
//        count or leaving time of theirs. A register in a copy set aside is
//        let go only if that copy is started (Delete-Person.ps1), so it is
//        not read here.
//
// Otherwise there and gone end 3, with a line for each place: MISSING| or
// STILL|. Anything that cannot be read ends 1 with PERSON FAILED.
'use strict';
const fs = require('fs');
const path = require('path');
const { withWorld } = require('../bot/character.js');

const DISCORD = '99999999999999995014';
// Below 0xff800000, where the ids of made potions and enchantments begin.
const FIRST_FORM = 0x7fff00;
const FIRST_PROFILE = 2147480001;
const CARDS = ['characters.json', 'take-limit.json', 'last-left.json'];

function readJson(file, fallback) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT' && fallback !== undefined) { return fallback; } throw e; }
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function filesIn(dir) {
  if (!fs.existsSync(dir)) { return []; }
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { out.push(...filesIn(p)); } else { out.push(p); }
  }
  return out;
}

// Whether a text holds one of these numbers, whole.
function names(text, numbers) {
  return new RegExp('(?<![0-9])(' + numbers.join('|') + ')(?![0-9])').test(text);
}
function numbersOf(person) {
  return [person.profileId, person.discordId, 0xff000000 + parseInt(person.formDesc, 16)];
}

// A saved character as the engine reads one (MpChangeForm::JsonToChangeForm).
// Text, not JSON.stringify, which would write 1.0 as the whole number 1.
function formOf(person) {
  return '{"recType":1,"formDesc":"' + person.formDesc + '","baseDesc":"7:Skyrim.esm",' +
    '"position":[133857.5,-61130.5,14662.5],"angle":[0.0,0.0,72.5],"worldOrCellDesc":"3c:Skyrim.esm",' +
    '"inv":{"entries":[]},"isHarvested":false,"isOpen":false,"baseContainerAdded":false,"nextRelootDatetime":0,' +
    '"isDisabled":true,"profileId":' + person.profileId + ',"isDeleted":false,"count":0,"isRaceMenuOpen":false,' +
    '"dynamicFields":{},"appearanceDump":null,"equipmentDump":null,"learnedSpells":[],' +
    '"healthPercentage":1.0,"magickaPercentage":1.0,"staminaPercentage":1.0,"isDead":false,"consoleCommandsAllowed":false,' +
    '"spawnPoint_pos":[133857.5,-61130.5,14662.5],"spawnPoint_rot":[0.0,0.0,72.5],' +
    '"spawnPoint_cellOrWorldDesc":"3c:Skyrim.esm","spawnDelay":25.0}';
}

function plant(game, site, out) {
  const forms = path.join(game, 'world', 'changeForms');
  const priv = path.join(game, 'private');
  if (!fs.existsSync(forms)) { throw new Error('there is no world/changeForms in ' + game); }
  const texts = filesIn(forms).concat(filesIn(priv)).map((f) => fs.readFileSync(f, 'utf8'));
  let form = FIRST_FORM, profileId = FIRST_PROFILE;
  while (fs.existsSync(path.join(forms, form.toString(16) + '.json')) || texts.some((t) => names(t, [0xff000000 + form]))) { form--; }
  while (texts.some((t) => names(t, [profileId]))) { profileId++; }
  const person = { profileId, discordId: DISCORD, formDesc: form.toString(16) };

  fs.mkdirSync(priv, { recursive: true });
  const now = Date.now(), key = String(profileId), name = 'Rehearsal Person';
  const put = (file, fallback, change) => {
    const p = path.join(priv, file);
    const doc = readJson(p, fallback);
    change(doc);
    fs.writeFileSync(p, JSON.stringify(doc));
  };
  const under = (doc, k) => { if (!doc[k] || typeof doc[k] !== 'object') { doc[k] = {}; } return doc[k]; };
  put('characters.json', {}, (d) => { under(d, 'who')[key] = { name, race: 'Nord', female: false, at: now }; });
  put('take-limit.json', {}, (d) => { under(d, 'counts')[key + '|14'] = { n: 1, at: now }; });
  put('last-left.json', {}, (d) => { d[key] = now; });
  put('farm-claims.json', {}, (d) => {
    under(d, 'claims')[key] = { by: profileId, name, at: now, cell: '3c:Skyrim.esm', x: 0, y: 0, sown: [] };
    under(d, 'seeded')[key] = now;
  });
  fs.writeFileSync(path.join(forms, person.formDesc + '.json'), formOf(person));
  fs.mkdirSync(path.join(site, 'data'), { recursive: true });
  fs.writeFileSync(path.join(site, 'data', 'linked.json'), JSON.stringify({ [DISCORD]: { profiles: [profileId] } }));
  fs.writeFileSync(out, JSON.stringify(person));
  console.log('PERSON PLANTED: a made-up character, their card, take count, leaving time and farm');
  return 0;
}

// The person's own record, and how many other saved forms name them.
function inWorld(root, person) {
  const settings = readJson(path.join(root, 'server-settings.json'));
  return withWorld(root, settings, (dir) => {
    const own = person.formDesc + '.json';
    let form = null, others = 0;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) { continue; }
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      if (f === own) { form = JSON.parse(text.replace(/^\uFEFF/, '')); }
      else if (names(text, numbersOf(person))) { others++; }
    }
    return { form, others };
  });
}

function there(root, person) {
  const missing = [];
  const { form } = inWorld(root, person);
  if (!form || form.isDeleted || Number(form.profileId) !== person.profileId) { missing.push('the character, in the world'); }
  for (const f of CARDS.concat('farm-claims.json')) {
    const p = path.join(root, 'private', f);
    if (!fs.existsSync(p) || !names(fs.readFileSync(p, 'utf8'), [person.profileId])) { missing.push('private/' + f); }
  }
  for (const m of missing) { console.log('MISSING|' + m); }
  if (missing.length) { return 3; }
  console.log('PERSON THERE: the character, and their row in 4 files of private');
  return 0;
}

function gone(root, person) {
  const still = [];
  const { form, others } = inWorld(root, person);
  if (form) {
    const empty = !form.appearanceDump && !Object.keys(form.dynamicFields || {}).length;
    if (form.isDeleted !== true || Number(form.profileId) > 0 || !empty) { still.push('the character, in the world'); }
  }
  if (others) { still.push(others + ' other saved form(s) in the world'); }
  const priv = path.join(root, 'private');
  for (const f of filesIn(priv)) {
    if (/\.log(\.\d+)?$/i.test(f)) { continue; }
    if (names(fs.readFileSync(f, 'utf8'), numbersOf(person))) { still.push('private/' + path.relative(priv, f)); }
  }
  for (const aside of fs.readdirSync(root).filter((n) => /^world-before-restore-/.test(n))) {
    if (fs.existsSync(path.join(root, aside, 'world', 'changeForms', person.formDesc + '.json'))) { still.push(aside + ', the character'); }
    for (const f of CARDS) {
      const p = path.join(root, aside, 'private', f);
      if (fs.existsSync(p) && names(fs.readFileSync(p, 'utf8'), [person.profileId])) { still.push(aside + ', private/' + f); }
    }
  }
  for (const s of still) { console.log('STILL|' + s); }
  if (still.length) { return 3; }
  console.log('PERSON GONE: ' + (form ? 'their record holds only its form id and the deletion mark' : 'they have no record') +
    ', and no other saved form or private file names them');
  return 0;
}

function main(argv) {
  const [op, a, b, c] = argv;
  if (op === 'plant' && a && b && c) { return plant(a, b, c); }
  if ((op === 'there' || op === 'gone') && a && b) { return (op === 'there' ? there : gone)(a, readJson(b)); }
  throw new Error('use plant <game folder> <site folder> <person.json>, or there or gone <server folder> <person.json>');
}

try { process.exitCode = main(process.argv.slice(2)); }
catch (e) { console.log('PERSON FAILED: ' + e.message); process.exitCode = 1; }
