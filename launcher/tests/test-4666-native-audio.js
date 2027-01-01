'use strict';
const fs = require('node:fs');
const path = require('node:path');
const app = name => fs.readFileSync(path.join(__dirname, '..', 'app', name + '.cs'), 'utf8');
const audio = app('VoiceAudio');
const worker = app('VoiceDefaultDevices');
const session = app('VoiceSession');
const mix = app('VoiceMix');
const voice = app('Voice');
const watched = app('VoiceGameProcess');
const shell = app('Shell');
const choice = app('ShellChars');
const chars = app('Chars');
const checks = app('Checks');
const capture = audio.slice(audio.indexOf('unsafe Func<int> CapturePackets'), audio.indexOf('unsafe int RenderAudio'));
const playback = audio.slice(audio.indexOf('unsafe int RenderAudio'));
let passed = 0, failed = 0;
function check(name, ok) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name);
  if (ok) passed++; else failed++;
}
check('audio teardown wakes and joins both workers before releasing the stop handle',
  /stopping\.Set\(\);[\s\S]*?mic\?\.Join\(\);\s*speakers\?\.Join\(\);\s*stopping\.Dispose\(\);/.test(audio) &&
  /WaitHandle\.WaitAny\(signals, ProbeMilliseconds\)/.test(worker));
check('neither stream starts without a WASAPI wake handle', /result = client\.SetEventHandle\([^\n]+\);\s*if \(result != 0\) return null;[\s\S]*?result = client\.Start\(\);/.test(audio));
check('an empty capture status keeps the stream open without releasing a packet',
  /GetBuffer\([\s\S]*?if \(result < 0\) return result;[\s\S]*?if \(result == VoiceCom\.AUDCLNT_S_BUFFER_EMPTY \|\| frames == 0\) break;/.test(capture));
check('playback will not start without a buffer size', /result = client\.GetBufferSize\([^\n]+\);\s*if \(result != 0\) return null;/.test(audio));
check('native packet ownership survives a callback exception',
  /try\s*\{[\s\S]*?OnFrame\(frame\);[\s\S]*?finally\s*\{[^}]*packets\.ReleaseBuffer\(frames\)/.test(capture) &&
  /try\s*\{\s*mix\.Render\([\s\S]*?finally\s*\{[^}]*render\.ReleaseBuffer\(/.test(playback));
check('render stays stereo and receives the spatial mix', /FloatFormat\(VoiceMix\.Rate, capture \? 1 : 2\)/.test(audio) &&
  /mix\.Render\(samples, \(int\)room\)/.test(playback) && /mix\.SetLevel\(id, level,/.test(session) &&
  session.includes('mix.SetPosition(id, right, up, -forward)') && mix.includes('s.Panner.Pan('));
check('capture stays one mono frame per Opus encode while talking', capture.includes('new float[VoiceMix.Frame]') &&
  /bool on = micLive;[\s\S]*?if \(!on\) return;[\s\S]*?encoder\.Encode\(pcm, VoiceMix\.Frame, packet, packet\.Length\)/.test(session));
check('both workers use the Windows watcher and the existing selection policies',
  /using var watcher = WatchDefaults\(enumerator, changes, label\);[\s\S]*?VoiceEndpointWorker\.Run\(flow, stopping, changes/.test(audio) &&
  /new VoiceDefaultDevices\(enumerator, changes\)/.test(audio) &&
  audio.includes('Mics.OpenForVoice(enumerator, cfg') && audio.includes('AudioOutput.OpenForVoice(enumerator, cfg.AudioOutputId'));
const mics = app('Mics');
const picker = app('AudioDevicePicker');
const lookup = mics.slice(mics.indexOf('public static VoiceCom.IMMDevice OpenForVoice'), mics.indexOf('public static string Apply'));
check('voice finds the chosen microphone by the picker\'s own rule, the saved name as it is (#6587)',
  lookup.includes('AudioDevicePicker.Same(want, n)') && !/MicrophoneName[^\n;]*\.Trim\(\)/.test(mics) &&
  !/saved\(\)[^\n;]*\.Trim\(\)/.test(picker) && /public static bool Same\(/.test(picker));
const startup = voice.slice(voice.indexOf('public static void Start('), voice.indexOf('static string FetchToken('));
const open = startup.slice(0, startup.indexOf('public static void PlayCharacter('));
check('opening the launcher starts its bridge, the file channel and no port (#4667), without opening a voice session',
  open.includes('StartFileChannel()') && !open.includes('StartPttListener(') &&
  !open.includes('new VoiceSession(') && !open.includes('Configure('));
check('only a choice during play opens native voice, using the chosen character',
  /Chars\.ReadChoice\(out pickedAt\)[\s\S]*?if \(id <= 0\) return;[\s\S]*?chosenId = id;[\s\S]*?Voice\.PlayCharacter\(id, pickedAt\)/.test(choice) &&
  !chars.includes('Voice.Reconfigure(') &&
  /public static void PlayCharacter\(int profile, long pickedAt\)[\s\S]*?new VoiceSession\([\s\S]*?SendConfig\([^\n]*profile/.test(startup));
check('game exit silences audio and invalidates outstanding config before teardown',
  /if \(Checks\.GameStillRunning\(\)\)[\s\S]*?PollChoice\(\);[\s\S]*?playing = false;\s*Voice\.GameEnded\(\);/.test(shell) &&
  /static void EndGameVoice\(VoiceGameProcess ending\)[\s\S]*?ending != voiceGame[\s\S]*?old\.Silence\(\);[\s\S]*?configSeq\+\+;[\s\S]*?session = null;[\s\S]*?old\.Dispose\(\)/.test(voice) &&
  /if \(session != active \|\| seq != configSeq\) return;[\s\S]*?active\.Configure\(/.test(voice));
check('only the verified Skyrim process owns voice, independently of the window tick',
  /if \(!Checks\.SkyrimStillRunning\(\)\) return;[\s\S]*?Voice\.PlayCharacter\(id, pickedAt\)/.test(choice) &&
  /Checks\.FindVoiceGame\(\);[\s\S]*?new VoiceGameProcess\(process, EndGameVoice\)[\s\S]*?watch\.Watch\(pickedAt\)[\s\S]*?new VoiceSession\(/.test(voice) &&
  /public static Process FindVoiceGame\(\)[\s\S]*?Process\.GetProcessesByName\("SkyrimSE"\)[\s\S]*?candidate\.MainModule\?\.FileName,[\s\S]*?expected, StringComparison\.OrdinalIgnoreCase/.test(checks) &&
  /if \(pickedAt < startedAt\) return false;[\s\S]*?process\.Exited \+= Exited;/.test(watched) &&
  watched.includes('ended(this);'));
check('a delayed token cannot be delivered into another session or after a character change',
  /if \(session == active && seq == configSeq && seq == tokenConfigSeq\) active\.Token\(token, why\);/.test(voice) &&
  /public void Configure\([\s\S]*?asking = false;\s*captionAllowed = false;\s*ResetCaptions\(\);\s*cfg =/.test(session));
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = Number(failed !== 0);
