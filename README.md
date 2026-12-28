# opencode-voice-mod

Voice dictation for the [OpenCode](https://opencode.ai) terminal. Text appears while you speak, and an accurate model
replaces it when you finish. [Wersja polska](README.pl.md)

```
┃  Cześć. Popraw proszę komponent w pliku indeks i zrób kemet          ← fast preview while you speak
┃  ● Listening ▁▃▆█▅▂▁▃▅▇▄▂ 00:07 · Parakeet TDT v3 Enter done · Esc cancel   ■

┃  Cześć. Popraw proszę komponent w pliku index i zrób commit          ← final text after Enter
┃  Build · your model   🎤
```

## Install

Requires OpenCode 2.6 or newer.

```sh
opencode plugin add github:melunko/opencode-voice-mod
```

Restart OpenCode, click 🎤 or press **Alt+V**, and pick cloud or local. That is the whole setup.

| Key | Action |
| --- | --- |
| `Alt+V` or 🎤 | Start and stop |
| `Enter` | Finish. Optionally also send |
| `Esc` | Cancel and restore the message |
| `/voice` | Settings |

## What you can set in `/voice`

- **Set everything automatically**: tries your connected providers with a second of generated sound and picks the most accurate model that answers. It checks again when you connect another provider.
- **Final text** and **Live preview**: two independent models. *Automatic* preview uses a local model on an NVIDIA card, otherwise the fastest model of the provider you already chose.
- **AI correction**: any chat model connected in OpenCode, including Claude, ChatGPT and Gemini subscriptions, fixes punctuation and misheard terms.
- **My words**: names and terms the models should recognise.
- **Recording mode**: press, hold (Windows) or stop after silence. Sensitivity follows the background noise.
- **Appearance**: wave, dots or minimal, in English or Polish.

## Providers

The plugin uses the accounts you connected with `/connect` and stores no keys.

| Provider | Speech to text | Status |
| --- | --- | --- |
| OpenRouter | About 40 models, listed live | Tested |
| Venice | Parakeet, xAI STT, Whisper, Scribe v2 | Tested |
| Local, Windows x64 | Parakeet TDT v3, Whisper | Tested with Parakeet |
| OpenAI, Groq, Mistral, xAI with an API key | Their speech models | Not tested, no key was available |
| OpenCode Zen, pay as you go (not included in OpenCode Go) | GPT Transcribe, Grok, Voxtral, Whisper | Built from its documentation, not tested |
| Google and others in OpenCode's catalog | Through OpenCode's own transcription API | Not tested |
| ChatGPT and xAI sign-in | Tries the same speech API | Experimental, not confirmed |
| Claude | None: Claude does not accept audio | Use it for AI correction |

## Model choice

Measured once with one synthetic Polish sentence containing English terms, so treat it as a hint, not a ranking.

| Model | 4 s preview | Errors in the sentence |
| --- | --- | --- |
| Local Parakeet TDT v3 on an RTX 4080 SUPER | 21–35 ms | "commit" misheard |
| OpenRouter Voxtral Mini Transcribe 3.1 | 400 ms | none |
| OpenRouter Grok STT 2.0 | 420 ms | none |
| OpenRouter GPT Transcribe | 470 ms | none |
| Venice xAI STT | 710 ms | none |

A cloud preview sends the current phrase about twice a second. For typical models that costs a fraction of a cent per minute.

## Privacy

- Recordings stay in memory and are never written to disk.
- Local models keep audio on your computer. Cloud models send it only to the provider you chose.
- AI correction sends the text to the chat model you chose.
- Nothing is uploaded or downloaded before you choose a model.

## Platforms

Windows 10 and 11 are tested. `native/VoiceHelper.exe` (10 KB, source in [`helper/`](helper/Program.cs)) reads the
microphone. On Linux and macOS the plugin uses `parec`, `arecord`, `sox` or `ffmpeg` with cloud models; this path has
not been tested yet.

The status row and the microphone button attach to OpenCode's message field, which has no public plugin slot. If a
future release changes that layout, they may disappear while `Alt+V` keeps working.

## Development

```sh
npm install --ignore-scripts
npm run check && npm test
npm run helper:build   # Windows, .NET SDK
```

MIT
