'use strict';
/*
  test-4341-runtime-desc-shape.js

      node tests\test-4341-runtime-desc-shape.js

  Issue #4341. The release list's parts once matched a deleted character two
  ways: the merchant part from the change form's formDesc read as hex
  ("a01" as 2561), the dungeon part by the full runtime form id it stored
  (0xff000a01). #2870 made one shape, the runtime form id, turned out of a
  formDesc in one place (game\form-id.js). What let the two shapes in was
  the fixtures: they wrote a character's formDesc, its change form's file
  name and the desc the engine hands the gamemode as "ff000a01", a shape the
  engine never writes, so a part that read the real shape and a part that
  read the fixtures' could both pass.

  The engine writes them one way. FormDesc::FromFormId takes 0xff000000 off
  a form made on the server and keeps no plugin, ToString writes the rest in
  hex (%x), and FileDatabase names the file ToString('_') + ".json". So the
  character 0xff000a01 is formDesc "a01" in a01.json, and mp.getDescFromId
  gives "a01". Measured on the dev server's own records on 31 Oct 2026: the
  list Delete-Person.ps1 wrote from a real character held 32, the formDesc
  "20" read as hex (Ops issues/4341.md).

    E  the engine source, when engine\skymp is checked out, still makes a
       server-made form's desc its local hex and names its file by it
       (SKIP when the submodule is not there)
    F  form-id.js reads that shape and no other: "a01" is 0xff000a01, and
       "ff000a01" and "ff000a01:Skyrim.esm" are no character
    X  no fixture under tests, game\tests or scripts\tests gives a
       character a formDesc, a change form file name or an engine desc in
       the runtime form id's shape (ff + six hex digits). A runtime form id
       written in hex anywhere else (a log line, a -Character argument, a
       key the gamemode keeps by id) is that number, not a desc, and is
       not looked at.

  Nothing leaves this machine and nothing is written.
*/
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const FORM = require(path.join(REPO, 'game', 'form-id.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ---------------------------------------------------------------- E --
const ENGINE = path.join(REPO, 'engine', 'skymp', 'skymp5-server', 'cpp', 'server_guest_lib');
const formDescCpp = path.join(ENGINE, 'FormDesc.cpp');
const fileDbCpp = path.join(ENGINE, 'database_drivers', 'FileDatabase.cpp');
if (fs.existsSync(formDescCpp) && fs.existsSync(fileDbCpp)) {
  const fd = fs.readFileSync(formDescCpp, 'utf8');
  const db = fs.readFileSync(fileDbCpp, 'utf8');
  yes('E1 FormDesc::FromFormId keeps a server-made form as its local id with no plugin',
      /if \(formId >= 0xff000000\) \{\s*res\.shortFormId = formId - 0xff000000;\s*return res;/.test(fd));
  yes('E1 FormDesc::ToString writes the local id in hex', /auto idFmt = "%0x";/.test(fd));
  yes('E1 FileDatabase names a change form\'s file by its formDesc',
      db.indexOf('changeForm->formDesc.ToString(\'_\') + ".json"') >= 0);
} else {
  console.log('SKIP  E1 the engine source: engine\\skymp is not checked out here');
}

// ---------------------------------------------------------------- F --
yes('F1 formDesc "a01" is the character 0xff000a01', FORM.formIdOf('a01') === 0xff000a01);
yes('F1 "ff000a01", the id written out, is no formDesc of a character', FORM.formIdOf('ff000a01') === 0);
yes('F1 "ff000a01:Skyrim.esm" is no character either', FORM.formIdOf('ff000a01:Skyrim.esm') === 0);

// ---------------------------------------------------------------- X --
const SELF = path.resolve(__filename);
const ROOTS = ['tests', path.join('game', 'tests'), path.join('scripts', 'tests')];
const KINDS = /\.(js|ts|ps1|psm1|py|json|cs)$/i;
function walk(dir, out) {
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const d of names) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) { if (d.name !== 'node_modules') walk(p, out); }
    else if (KINDS.test(d.name) && path.resolve(p) !== SELF) out.push(p);
  }
  return out;
}
const files = [];
for (const r of ROOTS) walk(path.join(REPO, r), files);
yes('X0 the fixtures are found (' + files.length + ' files)', files.length > 100);

// A formDesc, an engine desc (desc: or getDescFromId) or a change form's
// file, holding ff and six hex digits, with or without a plugin after it.
const AS_DESC = /(formDesc|getDescFromId|\bdesc\b)[^\r\n]{0,40}?['"`]ff[0-9a-f]{6}(:[^'"`]*)?['"`]/i;
const AS_FILE = /['"`\\/]ff[0-9a-f]{6}\.json/i;
const found = [];
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((l, i) => {
    if (AS_DESC.test(l) || AS_FILE.test(l)) found.push(path.relative(REPO, f) + ':' + (i + 1));
  });
}
yes('X1 no fixture gives a character a formDesc, desc or change form file in the runtime id\'s shape' +
    (found.length ? ' (' + found.slice(0, 20).join(', ') + (found.length > 20 ? ', and ' + (found.length - 20) + ' more' : '') + ')' : ''),
    found.length === 0);

// The two patterns still see the shapes they are for.
yes('X2 the scan sees a formDesc, a desc stub and a file name in that shape',
    AS_DESC.test('{ formDesc: \'ff000a01\', profileId: 1 }') && AS_DESC.test('getDescFromId:()=> \'ff0001f4:Skyrim.esm\'') &&
    AS_DESC.test('{ type: \'form\', desc: \'ff000059\' }') && AS_FILE.test('changeForms\\ff000a01.json') &&
    !AS_DESC.test('{ formDesc: \'a01\', profileId: 1 }') && !AS_FILE.test('changeForms\\a01.json') && !AS_DESC.test('-Character ff000a01'));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
