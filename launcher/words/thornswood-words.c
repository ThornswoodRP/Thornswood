/*
  thornswood-words.c: the launcher's way into whisper.cpp (#7844).

  The launcher turns a person's own voice into words on their own PC, for the
  captions above their head (#4605), and only once they have turned "Show my
  voice as words" on in P. It calls these three functions and nothing else of
  whisper's, so the launcher's C# holds no copy of whisper's structures, whose
  layout moves between versions: what is set is set here, against the header
  this file is built with (launcher/words/upstream.json names the commit).

    tw_words_open   the model, from bytes the launcher read and checked
                    (not a path: whisper opens a path with the ANSI code page
                    on Windows, and a profile folder can hold any letter)
    tw_words_make   one phrase of 16 kHz mono samples to UTF-8 words
    tw_words_close  frees the model

  THE WORDS ARE WRITTEN NOWHERE. Nothing here prints them, and whisper is
  told not to (print_realtime and the rest off), so they go only to the
  launcher, which sends them to the voice service. whisper.cpp's and ggml's
  own lines about loading and timing go to stderr as they always do; none of
  them holds a word that was said.
*/
#include "whisper.h"
#include "ggml-backend.h"

#include <stdio.h>
#include <string.h>

#ifdef _WIN32
#define TW_API __declspec(dllexport)
#else
#define TW_API __attribute__((visibility("default")))
#endif

/* Whisper's own measure of "nobody spoke": a segment it thinks more likely
   silence than speech is left out rather than guessed at. whisper.cpp reads
   it from the token that follows the prompt, so the prompt must end at the
   start token, as OpenAI's Whisper reads it: with no_timestamps the prompt
   ends at <|notimestamps|>, where the model never says "no speech", and a
   second of silence came back as "you" (words.yml, 7 Dec 2026). */
#define TW_NO_SPEECH 0.6f

/* The CPU parts ggml picks from (one per instruction set) sit beside this
   file, in the folder the launcher put the engine in; folder is that path in
   UTF-8, or NULL for the folder of the program. Returns the model, or NULL. */
TW_API void *tw_words_open(const char *folder, const void *model, size_t size)
{
    if (folder && folder[0]) ggml_backend_load_all_from_path(folder);
    else ggml_backend_load_all();
    if (!model || size == 0) return NULL;
    struct whisper_context_params cp = whisper_context_default_params();
    cp.use_gpu = false;          /* the game has the GPU */
    cp.flash_attn = false;
    struct whisper_context *ctx = whisper_init_from_buffer_with_params((void *)model, size, cp);
    return ctx;
}

/*
  One phrase: pcm is n samples, 16 kHz, mono, -1 to 1. Writes the words, UTF-8
  and ended by a zero, into out (cap bytes, the zero included), with one space
  between segments and none at either end. Returns how many bytes were
  written, not counting the zero: 0 when nothing was said, -1 when whisper
  failed, -2 when an argument is wrong. Words past cap are cut at a whole
  UTF-8 letter.
*/
TW_API int tw_words_make(void *handle, const float *pcm, int n, int threads, char *out, int cap)
{
    struct whisper_context *ctx = (struct whisper_context *)handle;
    if (!ctx || !pcm || n <= 0 || !out || cap < 1) return -2;
    out[0] = 0;
    struct whisper_full_params p = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    p.n_threads = threads > 0 ? threads : 2;
    p.translate = false;
    p.no_context = true;         /* each phrase stands alone */
    p.no_timestamps = false;     /* keeps the no-speech measure on the start token (above) */
    p.single_segment = true;     /* one pass over the phrase: its timestamps end no segment */
    p.print_special = false;
    p.print_progress = false;
    p.print_realtime = false;
    p.print_timestamps = false;
    p.language = "en";
    p.detect_language = false;
    p.suppress_blank = true;
    p.suppress_nst = true;       /* no [music], (laughs) and the like */
    p.temperature_inc = 0.0f;    /* one pass: a phrase is short, and late words go nowhere */
    p.no_speech_thold = TW_NO_SPEECH;
    /* The encoder as long as the phrase, not 30 s. Whisper pads every input
       to 30 s and encodes all of it, so one second of audio cost as much as
       eleven (2.0 s and 2.2 s on four threads, measured on words.yml's
       runner, 7 Dec 2026), and the service drops words that come more than
       two seconds after the talk key is up. OpenAI's own model only ever saw
       30 s and loses words when the encoder is shorter ("ask not" came back
       "asked not"), so the model is FUTO's fine-tune of it for exactly this
       (upstream.json), sized as FUTO measured it: 50 encoder positions a
       second, rounded, and 8 more. */
    {
        int positions = (int)(((long long)n * 50 + 8000) / 16000) + 8;
        if (positions < 1500) p.audio_ctx = positions;
    }
    if (whisper_full(ctx, p, pcm, n) != 0) return -1;
    int used = 0;
    int segs = whisper_full_n_segments(ctx);
    for (int i = 0; i < segs; i++) {
        if (whisper_full_get_segment_no_speech_prob(ctx, i) > TW_NO_SPEECH) continue;
        const char *t = whisper_full_get_segment_text(ctx, i);
        if (!t) continue;
        while (*t == ' ') t++;
        size_t len = strlen(t);
        while (len > 0 && t[len - 1] == ' ') len--;
        if (len == 0) continue;
        if (used > 0) {
            /* Room for the space and at least one byte after it. */
            if (cap - 1 - used < 2) break;
            out[used++] = ' ';
        }
        size_t room = (size_t)(cap - 1 - used);
        if (len > room) {
            len = room;
            /* Back off to the start of a UTF-8 letter. */
            while (len > 0 && ((unsigned char)t[len] & 0xC0) == 0x80) len--;
        }
        memcpy(out + used, t, len);
        used += (int)len;
        out[used] = 0;
        if ((size_t)(cap - 1 - used) == 0) break;
    }
    return used;
}

TW_API void tw_words_close(void *handle)
{
    if (handle) whisper_free((struct whisper_context *)handle);
}
