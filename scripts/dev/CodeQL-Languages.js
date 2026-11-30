/*
  CodeQL-Languages.js

      node scripts/dev/CodeQL-Languages.js --all
      gh api --paginate repos/<repo>/pulls/<n>/files --jq '.[] | .filename, (.previous_filename // empty)' |
        node scripts/dev/CodeQL-Languages.js --files <how many the pull request changes>

  Picks the CodeQL languages a scan reads (#7676; Patrick, 29 Nov 2026,
  answer A on q-codeql-changed-languages). A push to main, or a run by hand,
  reads all four. A pull request reads only the languages whose files it
  adds, changes, renames or deletes: CodeQL follows a fault through one
  language's code, so a language the pull request did not touch can gain no
  alert from it, and main's scan of every push still reads all four.

  Before this, every pull request ran all four jobs: on 29 Nov 2026, 204 pull
  request scans took 750 job-minutes, 8.9% of the org's runner time while its
  60 job slots were full.

  The file names come on standard input, one a line. --files gives how many
  files the pull request changes: GitHub lists at most 3000 of a pull
  request's files, so when it changes more than were read, or the count is
  not a number, all four are read rather than guess at the rest. A change to
  the CodeQL workflow or to this script reads all four, because it changes
  how every language is scanned.

  Prints one line, list=<JSON array>, for GITHUB_OUTPUT. Exits 0. Reads only.
  tests\test-7676-codeql-languages.js runs it.
*/
'use strict';

const LANGUAGES = ['actions', 'csharp', 'javascript-typescript', 'python'];

// What CodeQL's extractor for each language reads.
const READS = {
  actions: (f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f) || /(^|\/)action\.ya?ml$/.test(f),
  csharp: (f) => /\.(cs|csx|cshtml|razor|csproj|props|targets|sln)$/i.test(f),
  'javascript-typescript': (f) => /\.(js|jsx|mjs|cjs|ts|tsx|mts|cts|html?|xhtml|vue)$/i.test(f),
  python: (f) => /\.pyi?$/i.test(f),
};

// The files that change how every language is scanned.
const ALL = ['.github/workflows/codeql.yml', 'scripts/dev/CodeQL-Languages.js'];

// The most files GitHub lists for one pull request.
const MOST_LISTED = 3000;

function pick(files, count) {
  const names = files.map((f) => String(f).trim().replace(/\\/g, '/')).filter(Boolean);
  if (!Number.isInteger(count) || count < 0 || count > MOST_LISTED || names.length < Math.min(count, MOST_LISTED)) { return LANGUAGES.slice(); }
  if (names.some((f) => ALL.indexOf(f) >= 0)) { return LANGUAGES.slice(); }
  return LANGUAGES.filter((l) => names.some(READS[l]));
}

module.exports = { LANGUAGES, MOST_LISTED, pick };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.indexOf('--all') >= 0) {
    console.log('list=' + JSON.stringify(LANGUAGES));
  } else {
    const at = args.indexOf('--files');
    const count = at >= 0 && /^\d+$/.test(args[at + 1] || '') ? Number(args[at + 1]) : NaN;
    const input = require('fs').readFileSync(0, 'utf8');
    console.log('list=' + JSON.stringify(pick(input.split('\n'), count)));
  }
}
