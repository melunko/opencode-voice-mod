# opencode-voice-mod

Voice dictation for the [OpenCode](https://opencode.ai) terminal. Text appears while you speak, and an accurate model
replaces it when you finish. [Wersja polska](README.pl.md)

```
┃  Cześć. Popraw proszę komponent w pliku indeks i zrób kemet          ← fast preview while you speak
┃  ● Listening ▁▃▆█▅▂▁▃▅▇▄▂ 00:07 · Parakeet TDT v3 Enter done · Esc cancel   ■

┃  Cześć. Popraw proszę komponent w pliku index i zrób commit          ← final text after Enter
┃  Build · your model   🎤
```

![Text appears while you speak](docs/recording.png)

## In the desktop app

- Press the microphone in the message field or `Alt+V` and speak. A card above the message shows your voice and the live preview; `Enter` finishes, `Esc` cancels, and the accurate text goes in at the cursor.
- If you open another conversation meanwhile, the text waits on the card until you insert or copy it. If no text arrives, the recording is kept for another try until OpenCode's server is closed.
- Everything is set in **Settings › Voice** (`/voice`). Settings from the terminal are taken over the first time; after that each keeps its own. Shortcuts are in **Settings › Shortcuts**.
- The mod's server part on your computer records the sound, so dictation does not work with a remote server. Answers to the agent's questions cannot be dictated here yet, and `Enter` cannot send the message by itself.

On the first start OpenCode asks whether to enable the plugin and lists what it may do. The desktop plugin API is still experimental, so a future release can break this part.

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
| `Esc` | Cancel and restore the message. After `Enter` the recording is kept |
| `Alt+Shift+V` | Try a failed recording again, or insert text that is still waiting |
| `/voice` | Settings |

It also works in your own answer when the agent asks a question.

What you said is not lost. When the final model fails, the preview stays and `Alt+Shift+V` sends the recording again,
also to another model you choose in `/voice` meanwhile. Every failed recording stays in memory until that works, you discard it in
`/voice` or close OpenCode. When you leave the conversation, the text waits for the same key.

## What you can set in `/voice`

- **Set everything automatically**: tries your connected providers with a second of generated sound and picks the most accurate model that answers. It checks again when you connect another provider.
- **Final text** and **Live preview**: two independent models. *Automatic* preview uses a local model on an NVIDIA card, otherwise the fastest model of the provider you already chose. A local preview is free, one in the cloud costs about 1 to 3 US cents per minute at common prices.
- **AI correction**: any chat model connected in OpenCode, including Claude, ChatGPT and Gemini subscriptions, fixes punctuation and misheard terms.
- **Speech language** and **Second language**: name the language you speak and the one whose words you mix in. AI correction and GPT Transcribe use the second one; the other models keep such words by themselves.
- **My words**: names and terms the models should recognise.
- **Recording mode**: press, hold (Windows) or stop after silence. Sensitivity follows the background noise.
- **Appearance**: wave, dots or minimal, in English or Polish.

## Providers

The plugin uses the accounts you connected with `/connect` and stores no keys.

| Provider | Speech to text | Status |
| --- | --- | --- |
| OpenRouter | About 40 models, listed live | Tested |
| Venice | Parakeet, xAI STT, Whisper, Scribe v2 | Tested |
| Local, Windows x64 | Parakeet TDT v3, Whisper | Tested with Parakeet and Whisper large-v3-turbo |
| OpenAI, Groq, Mistral, xAI with an API key | Their speech models | Not tested, no key was available |
| OpenCode Zen, pay as you go (not included in OpenCode Go) | GPT Transcribe, Grok, Voxtral, Whisper | Built from its documentation, not tested |
| Google and others in OpenCode's catalog | Through OpenCode's own transcription API | Not tested |
| ChatGPT and xAI sign-in | Tries the same speech API | Experimental, not confirmed |
| Claude | None: Claude does not accept audio | Use it for AI correction |

## Model ranking

The model lists show points, the wait for the first text and the speed, best first. They were measured on 28 December
2026 from Poland on the same 108 Polish recordings: 80 people saying everyday sentences into their own microphones
(Common Voice), four people reading aloud (Multilingual LibriSpeech) and twelve computer-spoken sentences with English
terms. Models with equal points are ordered by their English accuracy from [Artificial Analysis](https://artificialanalysis.ai/speech-to-text/non-streaming),
which also gives the points for other languages. Models that are newer or were not measured are listed below the ranking.

| Final text | Polish | English words kept | First text |
| --- | --- | --- | --- |
| Scribe v3, OpenRouter | 94.8% | 86% | 0.7 s |
| MAI-Transcribe 2.5, OpenRouter | 94.6% | 89% | 0.4 s |
| Scribe v2, OpenRouter | 94.8% | 95% | 0.7 s |
| Parakeet TDT v3, local on an RTX 4080 SUPER | 93.6% | 68% | 0.04 s |
| GPT Transcribe, OpenRouter | 93.5% | 89% | 0.7 s |

That is about 1,200 words, so a difference of one point is chance and the first three are a tie. The recordings are
public, so some models may have seen part of them in training. If you mix English terms into your speech, try Scribe v2.

In an earlier, smaller test AI correction raised a 91.8% transcript to 98.2% with Claude Sonnet 5.6 (2.4 s) and to 97.6%
with GPT-6.2 Sol (1.6 s).

## Privacy

- Recordings stay in memory and are never written to disk.
- Local models keep audio on your computer. Cloud models send it only to the provider you chose.
- AI correction sends the text to the chat model you chose.
- Nothing is uploaded or downloaded before you choose a model.

## Platforms

Windows 11 is tested, Windows 10 has not been tried. The plugin contains no programs: it reads the microphone through
Windows itself, in [`src/windows-mic.ts`](src/windows-mic.ts). On Linux and macOS the plugin uses `parec`, `arecord`,
`sox` or `ffmpeg` with cloud models; this path has not been tested yet.

The status row and the microphone button attach to OpenCode's message field, which has no public plugin slot. If a
future release changes that layout, they may disappear while `Alt+V` keeps working.

## Downloaded components

Only when you choose a local model, the plugin downloads it with its engine from these sources and checks the SHA-256
checksums. Both are kept in `%LOCALAPPDATA%\OpenCodeVoice` (or `OPENCODE_VOICE_DATA_DIR`) and take from about 0.2 GB for the smallest Whisper to over 4 GB for the largest on an NVIDIA card. Delete
that folder to remove them.

| Component | Licence |
| --- | --- |
| [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) by NVIDIA | CC BY 4.0 |
| [NeMo-Speech.cpp](https://github.com/NVIDIA/NeMo-Speech.cpp) by NVIDIA | Apache 2.0 |
| [Whisper](https://github.com/openai/whisper) by OpenAI, [converted for whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) | MIT |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | MIT |
| NVIDIA CUDA libraries, inside both engines when you run them on an NVIDIA card | [NVIDIA CUDA EULA](https://docs.nvidia.com/cuda/eula/) |

## Development

```sh
npm install --ignore-scripts
npm run check && npm test
```

MIT
