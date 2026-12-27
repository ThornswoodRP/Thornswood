/*
  check-words.c: proves a build of thornswood-words.dll turns speech into
  words, the way the launcher calls it (#7844). words.yml runs it on the
  build it just made, on Windows, before anything is published.

      check-words <folder of the DLLs> <model> <speech.wav> "<words it must hold>"

  The WAV is 16 kHz mono 16-bit PCM (whisper.cpp's samples/jfk.wav). Checks,
  each a PASS or FAIL line, exit 1 when any fails:
    1 the model opens from bytes, as the launcher hands it over;
    2 the speech becomes words holding the expected ones (case and
      punctuation aside), in under three seconds for eleven seconds of speech
      on the runner's four threads, since words after the talk key's two
      second tail go nowhere;
    3 a second of silence becomes no words at all;
    4 words longer than the room given are cut, ended, and never split a letter.
  It prints how long each took and what it made, which is whisper.cpp's own
  sample and silence, never anybody's voice, so a FAIL shows what came out.
*/
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <windows.h>
#define TW_IMPORT __declspec(dllimport)
static double now_ms(void)
{
    LARGE_INTEGER f, c;
    QueryPerformanceFrequency(&f);
    QueryPerformanceCounter(&c);
    return (double)c.QuadPart * 1000.0 / (double)f.QuadPart;
}
#else
#include <time.h>
#define TW_IMPORT
static double now_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000.0 + t.tv_nsec / 1e6;
}
#endif

TW_IMPORT void *tw_words_open(const char *folder, const void *model, size_t size);
TW_IMPORT int tw_words_make(void *handle, const float *pcm, int n, int threads, char *out, int cap);
TW_IMPORT void tw_words_close(void *handle);

static int failed = 0;
static void yes(const char *what, int ok)
{
    printf("%s %s\n", ok ? "PASS" : "FAIL", what);
    if (!ok) failed = 1;
}

static unsigned char *slurp(const char *path, size_t *size)
{
    FILE *f = fopen(path, "rb");
    if (!f) return NULL;
    fseek(f, 0, SEEK_END);
    long n = ftell(f);
    fseek(f, 0, SEEK_SET);
    unsigned char *b = n > 0 ? (unsigned char *)malloc((size_t)n) : NULL;
    if (b && fread(b, 1, (size_t)n, f) != (size_t)n) { free(b); b = NULL; }
    fclose(f);
    *size = b ? (size_t)n : 0;
    return b;
}

/* Letters and spaces only, lower case, runs of space as one. */
static void fold(const char *in, char *out, size_t cap)
{
    size_t o = 0;
    int space = 1;
    for (; *in && o + 1 < cap; in++) {
        unsigned char c = (unsigned char)*in;
        if (isalpha(c)) { out[o++] = (char)tolower(c); space = 0; }
        else if (!space) { out[o++] = ' '; space = 1; }
    }
    while (o > 0 && out[o - 1] == ' ') o--;
    out[o] = 0;
}

/* The data chunk of a 16 kHz mono 16-bit WAV, as floats. */
static float *speech(const unsigned char *wav, size_t size, int *n)
{
    *n = 0;
    if (size < 12 || memcmp(wav, "RIFF", 4) || memcmp(wav + 8, "WAVE", 4)) return NULL;
    size_t at = 12;
    while (at + 8 <= size) {
        unsigned len = wav[at + 4] | wav[at + 5] << 8 | wav[at + 6] << 16 | (unsigned)wav[at + 7] << 24;
        if (!memcmp(wav + at, "data", 4) && at + 8 + len <= size) {
            int count = (int)(len / 2);
            float *pcm = (float *)malloc(sizeof(float) * (size_t)count);
            const unsigned char *s = wav + at + 8;
            for (int i = 0; i < count; i++) pcm[i] = (short)(s[2 * i] | s[2 * i + 1] << 8) / 32768.0f;
            *n = count;
            return pcm;
        }
        at += 8 + len + (len & 1);
    }
    return NULL;
}

int main(int argc, char **argv)
{
    if (argc != 5) {
        fprintf(stderr, "check-words <folder> <model> <speech.wav> \"<words>\"\n");
        return 2;
    }
    size_t msize = 0, wsize = 0;
    unsigned char *model = slurp(argv[2], &msize);
    unsigned char *wav = slurp(argv[3], &wsize);
    int n = 0;
    float *pcm = wav ? speech(wav, wsize, &n) : NULL;
    if (!model || !pcm) {
        fprintf(stderr, "could not read %s or %s\n", argv[2], argv[3]);
        return 2;
    }

    double t0 = now_ms();
    void *h = tw_words_open(argv[1], model, msize);
    free(model);   /* the launcher lets go of the bytes too */
    printf("open: %.0f ms\n", now_ms() - t0);
    yes("1 the model opens from bytes", h != NULL);
    if (!h) return 1;

    char out[400], got[400], want[400];
    t0 = now_ms();
    int r = tw_words_make(h, pcm, n, 4, out, (int)sizeof out);
    double took = now_ms() - t0;
    printf("speech: %.1f s of audio in %.0f ms: %s\n", n / 16000.0, took, out);
    fold(out, got, sizeof got);
    fold(argv[4], want, sizeof want);
    yes("2 the speech becomes words holding the expected ones", r > 0 && strstr(got, want) != NULL);
    yes("2 in under three seconds", took < 3000);

    /* A phrase the launcher sends: at most six seconds (VoiceWords.cs). */
    int six = n < 6 * 16000 ? n : 6 * 16000;
    t0 = now_ms();
    r = tw_words_make(h, pcm, six, 4, out, (int)sizeof out);
    printf("phrase: %.1f s of audio in %.0f ms: %s\n", six / 16000.0, now_ms() - t0, out);

    float *quiet = (float *)calloc(16000, sizeof(float));
    t0 = now_ms();
    r = tw_words_make(h, quiet, 16000, 4, out, (int)sizeof out);
    printf("silence: %.0f ms, %d bytes: %s\n", now_ms() - t0, r, out);
    yes("3 a second of silence is no words", r == 0 && out[0] == 0);

    char room[12];
    memset(room, 'x', sizeof room);
    r = tw_words_make(h, pcm, n, 4, room, (int)sizeof room);
    int ended = r >= 0 && r < (int)sizeof room && room[r] == 0;
    int whole = ended && (r == 0 || ((unsigned char)room[r - 1] & 0xC0) != 0xC0);
    yes("4 words longer than the room are cut and ended", ended && r == (int)sizeof room - 1);
    yes("4 and end on a whole letter", whole);

    tw_words_close(h);
    free(quiet);
    free(pcm);
    free(wav);
    return failed;
}
