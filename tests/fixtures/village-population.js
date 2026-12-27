'use strict';
// A content queue can lay a prior signed population while testing newer game
// source. Keep the expected village count tied to the exact laid build, and
// verify both its receipt and the actual authored catalogue; never infer that
// a build predates a change merely because its expected rows are absent.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const repo = path.join(__dirname, '..', '..');
const populationPath = 'game/data/npc-population.json';
const villagePath = 'game/data/village-drivers.json';

module.exports = function villagePopulation() {
  const bytes = fs.readFileSync(path.join(repo, populationPath));
  const population = JSON.parse(bytes.toString('utf8'));
  const authored = JSON.parse(fs.readFileSync(path.join(repo, villagePath), 'utf8')).drivers;
  let builtVillages = authored;
  const laidPath = path.join(repo, 'temp', 'content-laid.json');
  if (fs.existsSync(laidPath)) {
    const laid = JSON.parse(fs.readFileSync(laidPath, 'utf8'));
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (!laid.files || laid.files[populationPath] !== hash || !/^[0-9a-f]{40}$/.test(laid.commit))
      throw new Error('The population does not match the laid content receipt');
    function git(args) { return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim(); }
    const source = git(['ls-tree', laid.commit, '--', villagePath]);
    builtVillages = source ? JSON.parse(git(['show', laid.commit + ':' + villagePath])).drivers : [];
  }
  return { population, authored, builtVillages };
};
