'use strict';
/*
  Help as a fresh install reads it: require('./fixtures/help-topics.js') is a
  function that takes a topic's id (talking, people, living, work, land, help)
  and gives its lines as one text, with every key named as thornswood-help.js
  ships it. A topic that is not there gives ''.
*/
const fs = require('fs');
const path = require('path');

const page = fs.readFileSync(path.join(__dirname, '..', '..', 'game', 'ui', 'thornswood-help.js'), 'utf8').replace(/\r/g, '');
const keys = /var keys = (\{[\s\S]*?\});/.exec(page);
const topics = /var TOPICS = (\[[\s\S]*?\n  \]);/.exec(page);
if (!keys || !topics) { throw new Error('thornswood-help.js has no keys or no TOPICS'); }
const KEYS = new Function('return ' + keys[1])();
const TOPICS = new Function('return ' + topics[1])();

module.exports = function helpTopic(id) {
  const topic = TOPICS.filter(function (t) { return t.id === id; })[0];
  return [].concat.apply([], (topic && topic.text) || []).map(function (line) {
    return line.replace(/\{(\w+)\}/g, function (all, name) { return KEYS[name]; }).replace(/\*\*/g, '');
  }).join('\n');
};
module.exports.ids = TOPICS.map(function (t) { return t.id; });
