// test-age-gate.js
//
// Hard eighteen-and-over interstitial on /downloads and /join only. Statement
// and record, never verification. Discord and Bootstrap are not touched here.
//
// One place draws the gate since #5624: the site sends it as the body of
// /downloads and /join when the browser has no age statement
// (site/lib/downloads.js, AGE_PAGES in site/lib/pages.js), and the page's
// script only gives it its button. This holds the site and the page to the
// same cookie and the same policy number, and the gate to its words.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
// The gate is in the home page's script, which moved out of home.html into
// home.js in #1479 (no inline script under the content security policy).
const HOME = path.join(ROOT, 'site', 'public', 'home.js');
const DOWNLOADS = path.join(ROOT, 'site', 'lib', 'downloads.js');
const PAGES = path.join(ROOT, 'site', 'lib', 'pages.js');
const SERVE = path.join(ROOT, 'site', 'lib', 'serve.js');
const RULES = path.join(ROOT, 'site', 'data', 'site', 'rules.md');
const TERMS = path.join(ROOT, 'site', 'data', 'site', 'terms.md');
const CR = String.fromCharCode(13);

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const home = fs.readFileSync(HOME, 'utf8').split(CR).join('');
const site = fs.readFileSync(DOWNLOADS, 'utf8').split(CR).join('');
const pages = fs.readFileSync(PAGES, 'utf8').split(CR).join('');
const serve = fs.readFileSync(SERVE, 'utf8').split(CR).join('');
const rules = fs.readFileSync(RULES, 'utf8').split(CR).join('');
const terms = fs.readFileSync(TERMS, 'utf8').split(CR).join('');

// The gate's markup as the site writes it: the string literals of its body,
// joined.
function literals(text) {
  return (text.match(/'(?:[^'\\]|\\.)*'/g) || []).map((s) => s.slice(1, -1)).join('');
}
const siteGate = literals((/function ageGateBody\(\) \{\n  return ([\s\S]*?);\n\}/.exec(site) || [])[1] || '');

const gated = ((/const AGE_PAGES = \[([^\]]*)\]/.exec(pages) || [])[1] || '').match(/'[^']*'/g) || [];
yes('age gate helpers exist, and the page draws no gate of its own',
    /var AGE_KEY = 'tw-age-18'/.test(home) &&
    /function ageOk\(\)/.test(home) &&
    /function ageRemember\(\)/.test(home) &&
    /function bindAgeGate\(\)/.test(home) &&
    !/function showAgeGate\(\)/.test(home) && !/AGE_PATHS/.test(home));
yes('the site gates /downloads and /join (#4330, #5624)',
    gated.join() === "'/downloads','/join'" &&
    // home.js's list of them is the same.
    ((/var AGE_PAGES = \{([^}]*)\};/.exec(home) || [])[1] || '').match(/'[^']*'/g).join() === gated.join() &&
    /if \(AGE_PAGES\.indexOf\(route\) >= 0 && !ageStated\(req\)\) \{[\s\S]{0,200}fillPage\(html, ageGateBody\(\)/.test(serve));
yes('the site reads the same cookie with the same policy number as the page',
    /const AGE_COOKIE = 'tw-age-18';/.test(site) &&
    (/const AGE_POLICY = (\d+);/.exec(site) || [])[1] === (/var AGE_POLICY = (\d+);/.exec(home) || [])[1] &&
    /'\(\?:\^\|;\\\\s\*\)' \+ AGE_COOKIE \+ '=' \+ AGE_POLICY \+ '\(\?:;\|\$\)'/.test(site) &&
    /'\(\?:\^\|;\\\\s\*\)tw-age-18=' \+ AGE_POLICY \+ '\(\?:;\|\$\)'/.test(home));
yes('the gate the site sends gets its button from the page',
    /if \(AGE_PAGES\[here\] && document\.getElementById\('ageGate'\)\)[\s\S]{0,1200}bindAgeGate\(\)/.test(home) &&
    /id="ageYes"/.test(siteGate));
yes('remember uses localStorage and a cookie, both with a day and a policy (#2192)',
    /localStorage\.setItem\(AGE_KEY, JSON\.stringify\(\{ v: AGE_POLICY, until: until \}\)\)/.test(home) &&
    /'tw-age-18=' \+ AGE_POLICY \+ '; path=\/; expires='/.test(home));
for (const [where, gate] of [['the site', siteGate]]) {
  /* The gate is the approved drawing's (#9206): what this place is, one
     button that is the statement in the visitor's own words, and a way out.
     What the content is, is said here too (Patrick, 23 Dec 2026, #10181).
     What the statement is kept as is in the rules and the terms it links,
     held below. */
  yes(where + ': the button is the statement, in the visitor\'s words, and claims no verification',
      />I am eighteen or older<\/button>/.test(gate) && !/verif(?:y|ies|ied|ication)/i.test(gate));
  yes(where + ': gate says it is an adult server, and links the rules and the terms that say what that is',
      /Thornswood is an adult roleplay server\./.test(gate) &&
      /It contains sexual content between adult characters, '?\s*\+?\s*'?violence, and language that is not written for children\./.test(gate) && /href="\/rules"/.test(gate) && /href="\/terms"/.test(gate));
  yes(where + ': and has a way out', /href="\/">Leave</.test(gate));
  yes(where + ': no em dash in the gate copy', !/[\u2014\u2013]/.test(gate));
}
yes('gate is not wired for the whole site',
    gated.length === 2 && !gated.some((g) => /^'\/(?:|world|rules|gallery|help)'$/.test(g)));

yes('rules.md has the record-not-verification line',
    /kept as a record of a statement somebody made, not as verification of age/.test(rules));
yes('rules.md still names adult content',
    /sexual content between adult characters/.test(rules));
yes('terms.md Who can be here names adult content',
    /Thornswood contains sexual content between adult characters/.test(terms));
yes('terms.md has the record-not-verification line',
    /kept as a record of a statement somebody made, not as verification of age/.test(terms));
yes('nothing claims age is verified',
    !/verif(?:y|ies|ied) age/i.test(rules + terms + siteGate));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
