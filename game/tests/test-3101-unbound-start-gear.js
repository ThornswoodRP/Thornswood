'use strict';
/*
  test-3101-unbound-start-gear.js

      node game/tests/test-3101-unbound-start-gear.js

  #3101: new characters came out of creation with an axe on the hip that
  nobody gave them. Skyrim Unbound's start (SkyrimUnboundQuestScript, then
  the inventory module's GivePlayerStuff) ran in each person's own game and
  handed out a random weapon, and could hand out random spells. Thornswood-
  Last.esp set ChoiceRandomWeapons False and ChoiceSpellsMode 1 on that quest
  (the policy's questScriptProperties) until revision 7 of the collection
  took Skyrim Unbound out (#9569): no plugin the servers load runs that start
  now, so the policy sets nothing on it.

    P  the policy sets no script property on a quest of a plugin the
       collection takes out (records/collection-dropped.json)
    B  the builder still adds or changes a property, and its verify refuses
       a plugin that does not carry it, for the next quest that needs one

  Reads the policy, the dropped record and the builder.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const POLICY = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), 'utf8'));
const DROPPED = JSON.parse(fs.readFileSync(path.join(ROOT, 'records', 'collection-dropped.json'), 'utf8'));
const TOOL = fs.readFileSync(path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'), 'utf8');
let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

// ---------------------------------------------------------------------- P
const gone = new Set((DROPPED.dropped || []).map((d) => String(d.name).toLowerCase()));
const rules = (POLICY.questScriptProperties || {}).quests || [];
const onGone = rules.filter((r) => gone.has(String(r.quest).split(':').slice(1).join(':').toLowerCase()));
yes('P1 the policy sets no script property on a quest of a plugin the collection takes out' +
    (onGone.length ? ' (' + onGone.map((r) => r.quest).join(', ') + ')' : ''), onGone.length === 0);
yes('P2 Skyrim Unbound.esp is one the collection takes out, so its start hands out nothing', gone.has('skyrim unbound.esp'));

// ---------------------------------------------------------------------- B
yes('B1 the builder writes the property types the policy names (int 3, float 4, bool 5), as edited',
    /PROPERTY_TYPES = \{'int': 3, 'float': 4, 'bool': 5\}/.test(TOOL) && /PROPERTY_EDITED = 1/.test(TOOL));
yes('B2 it stops on a script the quest lacks and on a property of another type',
    /does not carry the script %s once/.test(TOOL) && /carries %s as type %d, and the policy sets it as a %s/.test(TOOL));
yes('B3 its verify refuses a plugin whose quest does not set the value',
    /does not set %s to %r/.test(TOOL));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
