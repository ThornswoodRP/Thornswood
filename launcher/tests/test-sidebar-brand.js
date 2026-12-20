// test-sidebar-brand.js
//
//     node launcher\tests\test-sidebar-brand.js
//
// Round seven: the compact rail uses the real logo and a Dev-only badge.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(rel) {
  return fs.readFileSync(path.join(REPO, rel), 'utf8').split(CR).join('');
}

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const XAML = read(path.join('launcher', 'app', 'MainWindow.axaml'));
const SHELL = read(path.join('launcher', 'app', 'Shell.cs'));

function between(src, from, to) {
  const a = src.indexOf(from);
  if (a < 0) return '';
  const b = src.indexOf(to, a + from.length);
  if (b < 0) return '';
  return src.slice(a, b);
}

function braces(src, from) {
  const open = src.indexOf('{', from);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return { open: open, close: i, inner: src.slice(open + 1, i) };
    }
  }
  return null;
}

function method(src, signature) {
  const at = src.indexOf(signature);
  if (at < 0) return '';
  const b = braces(src, at);
  return b ? src.slice(at, b.close + 1) : '';
}

function attr(tag, name) {
  const m = new RegExp('\\b' + name + '="([^"]*)"').exec(tag);
  return m ? m[1] : '';
}

function marginBox(value) {
  const p = String(value || '').split(',').map(Number);
  if (p.length === 1 && !isNaN(p[0])) return { left: p[0], top: p[0], right: p[0], bottom: p[0] };
  if (p.length === 4 && p.every(function (n) { return !isNaN(n); })) {
    return { left: p[0], top: p[1], right: p[2], bottom: p[3] };
  }
  return null;
}

// The compact rail holds the actual emblem and a Dev-only label.
const body = between(XAML, '<Grid x:Name="LookBody">', '<tw:NavButton x:Name="NavPlay"');
yes('compact rail and content columns', /<ColumnDefinition Width="100"\/>\s*<ColumnDefinition Width="\*"\/>/.test(body));
yes('rail has a right separator', /<Border Grid\.Column="0"[^>]*BorderThickness="0,0,1,0"/.test(body));
const emblem = /<Image x:Name="EmblemSmall"[^>]*>/.exec(body)?.[0] || '';
yes('logo is centered and fits its rail', attr(emblem, 'Width') === '64' && attr(emblem, 'Height') === '64' && attr(emblem, 'HorizontalAlignment') === 'Center');
const badge = /<TextBlock x:Name="TxtBrandSmall"[^>]*>/.exec(body)?.[0] || '';
yes('Dev badge centered and hidden on Main', attr(badge, 'Text') === 'Dev' && attr(badge, 'IsVisible') === 'False' && attr(badge, 'HorizontalAlignment') === 'Center');
const wire = method(SHELL, 'static void Wire()');
const devAt = wire.indexOf('if (cfg.IsDev)');
const dev = devAt < 0 ? '' : (braces(wire, devAt) || { inner: '' }).inner;
yes('Dev badge shown only for Dev', /txtBrandSmall\.Text = "Dev"; txtBrandSmall\.IsVisible = true;/.test(dev) && (SHELL.match(/txtBrandSmall\.IsVisible = true/g) || []).length === 1);
yes('Dev title remains explicit', /win\.Title = "Thornswood Dev"/.test(dev) && /txtBrandBig\.Text = "Thornswood Dev"/.test(dev));
yes('real rail logo is used', /small\.Source = Art\.RailLogo\(\)/.test(SHELL) && read('launcher/app/Art.cs').includes('"logo-192.png"') && read('launcher/app/Thornswood.csproj').includes('<LogicalName>logo-192.png</LogicalName>'));
yes('Settings has a gear and accessible name', /x:Name="NavSettings"[^>]*AutomationProperties.Name="Settings"[\s\S]*?<Path[^>]*Data="M 12\.68,5\.65/.test(body));
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
