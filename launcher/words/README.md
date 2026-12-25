# launcher/words: voice to words on the speaker's own PC

What somebody says on voice can show as words above their head (#4605). The
words are made on the speaker's own PC, by the launcher, which holds the
microphone (#7844). The sound never leaves that PC for this; only the words go
to the voice service, which sends them to the people who could hear them
(#2475). Nothing is made until the person turns "Show my voice as words" on in
P, and nothing is downloaded until then either.

This folder is the engine the launcher uses for it, and how it is built.

| File | What it is |
| --- | --- |
| `upstream.json` | whisper.cpp at one release commit, the English base model with its sha256, the notices that go with them, and the sample the check uses |
| `thornswood-words.c` | `thornswood-words.dll`: the three calls the launcher makes (open the model from bytes, one phrase to words, close). Every whisper setting is set here, so the launcher holds no copy of whisper's structures |
| `CMakeLists.txt` | Builds that DLL with whisper.cpp and ggml, and `check-words.exe` |
| `check-words.c` | Proves a build: speech to its words in under three seconds, silence to nothing, long words cut on a whole letter |

`.github/workflows/words.yml` builds it on GitHub's Windows runner, runs the
check on the build itself, lists every file by sha256 in `words-build.json`,
and for a build of main attests that list and publishes the Release
`words-<commit 12>`: `thornswood-words.zip` (the DLLs), the model,
`words-build.json` and `words-licences.zip`.

## Why it is built this way

- **whisper.cpp, on the CPU.** It runs offline, in a library the launcher
  calls, under the MIT licence, and an English base Whisper model turns a
  spoken phrase into words well. The GPU is the game's, so whisper never
  asks for it.
- **An encoder as long as the phrase, and a model made for that.** Whisper
  pads every input to 30 seconds and encodes all of it, so a one second
  phrase cost two seconds on words.yml's runner, as long as the voice
  service waits after the talk key comes up. OpenAI's model, run on only
  the phrase, loses words ("ask not" came back "asked not"), because it
  only ever saw 30 seconds. FUTO fine-tuned it to hear a shorter encoder as
  the full one hears 30 seconds (github.com/futo-org/whisper-acft), and the
  engine runs that model, sized the way FUTO measured it.
- **A CPU part for every processor.** ggml builds one part per instruction
  set (`GGML_CPU_ALL_VARIANTS`) and loads the best one for the PC at run
  time, from the engine's own folder only (`ggml_backend_load_all_from_path`),
  so one build runs on any x64 processor.
- **No other runtime.** The C runtime is inside each DLL and OpenMP is off,
  so a PC needs nothing installed for it.
- **The model from bytes.** whisper opens a path with Windows' ANSI code
  page, and a profile folder can hold any letter, so the launcher reads the
  model and hands over the bytes.
- **A phrase at a time.** The launcher hands over one phrase, the voice
  between two pauses while the talk key is held, and the voice service takes
  words only while the key is down or for two seconds after it comes up. So
  the check holds a build to eleven seconds of speech in under three.
- **Nothing written down.** whisper is told not to print what it hears, and
  nothing here prints it; the words go only to the launcher.

## Licences

whisper.cpp and ggml: MIT (`LICENSE` in whisper.cpp). The model: FUTO's
fine-tune of OpenAI's English base Whisper, Apache-2.0 (FUTO's model card),
from OpenAI's weights, MIT, in the ggml form FUTO publishes for whisper.cpp.
`words-licences.zip` carries all four notices with every Release.
