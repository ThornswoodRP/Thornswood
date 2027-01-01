'use strict';
// test-4794-discord-sign-out.js
//
//     node launcher/tests/test-4794-discord-sign-out.js
//
// The launcher can sign out of Discord (#4794). It could connect Discord but
// had no way back: the Discord card's only button connected or reconnected,
// and Discord.Forget, which deletes the sign-in, the name and the picture,
// had no caller, so taking them off a shared PC meant uninstalling.
//
// Holds, by reading the launcher's source:
//   1. the Discord card has a Sign out button, hidden until linked;
//   2. Shell takes it from the window and its Click calls SignOutDiscord;
//   3. SignOutDiscord refuses while a game runs, before anything goes, and
//      otherwise calls Discord.Forget, forgets the door's last answer and
//      redraws the card;
//   4. the card shows it only while linked;
//   5. Forget deletes the sign-in, the name and the picture
//      (Discord.AccountFiles; test-discord-forget.ps1 runs the real Forget).
// Read only.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
let passed = 0, failed = 0;
function yes(label, value) {
  console.log((value ? 'PASS  ' : 'FAIL  ') + label);
  if (value) passed++; else failed++;
}

// The body of a C# method, from its signature to its matching brace.
function body(src, signature) {
  const at = src.indexOf(signature);
  if (at < 0) return '';
  const open = src.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  return '';
}

const xaml = read('launcher/app/MainWindow.axaml');
const shell = read('launcher/app/Shell.cs');
const discord = read('launcher/app/Discord.cs');

// 1. The button, on the card, between Connect Discord and Settings.
const out = (xaml.match(/<Button x:Name="ButtonDiscordOut"[^>]*\/>/) || [''])[0];
yes('the Discord card has a Sign out button (ButtonDiscordOut)', /Content="Sign out"/.test(out));
yes('  it sits under Connect Discord and above Settings',
  xaml.indexOf('x:Name="ButtonDiscord"') >= 0 &&
  xaml.indexOf('x:Name="ButtonDiscord"') < xaml.indexOf('x:Name="ButtonDiscordOut"') &&
  xaml.indexOf('x:Name="ButtonDiscordOut"') < xaml.indexOf('x:Name="NavSettings"'));
yes('  it starts hidden, so an unlinked copy never offers it', /IsVisible="False"/.test(out));
yes('  a screen reader names what it does', /AutomationProperties\.Name="Sign out of Discord[^"]*"/.test(out));

// 2. Wired.
yes('Shell takes it from the window', /buttonDiscordOut\s*=\s*win\.ButtonDiscordOut;/.test(shell));
yes('  and its Click calls SignOutDiscord', /buttonDiscordOut\.Click\s*\+=\s*delegate\s*\{\s*SignOutDiscord\(\);\s*\}/.test(shell));

// 3. What it does.
const signOut = body(shell, 'static void SignOutDiscord()');
yes('SignOutDiscord is there', signOut.length > 0);
const forget = signOut.indexOf('Discord.Forget();');
yes('  it calls Discord.Forget', forget >= 0);
const guard = signOut.search(/if \(playing\)[\s\S]*?return;/);
yes('  while a game runs it says to close it first and goes no further, before anything is forgotten',
  guard >= 0 && guard < forget && /Close the game first/.test(signOut));
yes('  it forgets the door\'s last answer, which was for that account', signOut.indexOf('Door.Forget();') > forget);
yes('  and redraws the card after', signOut.indexOf('RefreshDiscord();') > forget);
yes('  and says what happened', /Signed out of Discord on this PC/.test(signOut));

// 4. Shown only while linked.
const refresh = body(shell, 'static void RefreshDiscord()');
yes('the card shows Sign out only while linked', /buttonDiscordOut\.IsVisible\s*=\s*Discord\.Linked;/.test(refresh));
yes('  and greys it while a link is under way', /buttonDiscordOut\.IsEnabled\s*=\s*!linkingDiscord;/.test(refresh));

// 5. What Forget removes.
const files = body(discord, 'public static string[] AccountFiles(string folder)');
const forgetBody = body(discord, 'public static void Forget()');
yes('Forget deletes every one of Discord.AccountFiles', /AccountFiles\(Folder\)/.test(forgetBody) && /File\.Delete/.test(forgetBody));
for (const name of ['TicketName', 'NameName', 'AvatarName'])
  yes('  among them ' + name + ', the ' + { TicketName: 'sign-in', NameName: 'name', AvatarName: 'picture' }[name], files.indexOf(name) >= 0);

console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
