# Reip Voice · desktop edition

Voice dictation for the [OpenCode](https://opencode.ai) desktop app. Text appears while you speak, and an accurate model
replaces it when you finish. [Wersja polska](README.pl.md)

![The words appear above the message while you speak](docs/dictation.png)

## Install

Requires the [OpenCode desktop app](https://opencode.ai/download) 2.7 or newer and git. Open `~/.config/opencode/opencode.jsonc`
(on Windows `C:\Users\<you>\.config\opencode\opencode.jsonc`) and add the mod to `plugins`:

```jsonc
{
  "plugins": ["github:melunko/opencode-voice-mod#main"]
}
```

Restart OpenCode and allow the mod when it asks. Then press the microphone and pick cloud or local. That is the whole setup. `#main` keeps it up to date: OpenCode looks for a new version at
every start and once a day. To uninstall, remove the line. All three mods at once: [opencode-mods](https://github.com/melunko/opencode-mods).

## How it works

| Key | Action |
| --- | --- |
| `Alt+V` or the microphone | Start and stop |
| `Enter` | Finish. The text goes in at the cursor, and you send it when you like |
| `Esc` | Cancel. While the text is being written, the recording is kept |
| `Alt+Shift+V` | Try a kept recording again, or insert a text that waits |
| `/voice` | Settings |

You can change the shortcuts in **Settings › Shortcuts**.

What you said is not lost. When the final model fails, a card above the message keeps the preview and the recording: try
again, also with another model, insert the preview, or discard it. Recordings stay in memory until OpenCode's server
stops. If you open another conversation meanwhile, the finished text waits on the card and is even there after a restart.

## Settings › Reip mods › Reip Voice

![Settings for voice](docs/settings.png)

- **Set everything automatically**: tries your connected providers with a second of generated sound and picks the most accurate model that answers. It checks again when you connect another provider.
- **Final text** and **Live preview**: two independent models. *Automatic* preview uses a fast local model you downloaded: Parakeet on an NVIDIA card, TinyASR without one. If there is none, it takes the fastest model of the provider you already chose. A local preview is free, one in the cloud costs about 1 to 3 US cents per minute at common prices.
- **AI correction**: any chat model connected in OpenCode, including Claude, ChatGPT and Gemini subscriptions, fixes punctuation and misheard terms.
- **Speech language** and **Second language**: name the language you speak and the one whose words you mix in. AI correction and GPT Transcribe use the second one; the other models keep such words by themselves.
- **My words**: names and terms the models should recognise.
- **Recording mode**: press, hold (Windows) or stop after silence. Sensitivity follows the background noise.
- **Test microphone**: five seconds, nothing is sent.

The language follows the app: Polish, otherwise English.

## Providers

The plugin uses the accounts you connected in **Settings › Providers** and stores no keys.

| Provider | Speech to text | Status |
| --- | --- | --- |
| OpenRouter | About 40 models, listed live | Tested |
| Venice | Parakeet, xAI STT, Whisper, Scribe v2 | Tested |
| Local, Windows x64 | Parakeet TDT v3, TinyASR, Whisper | Tested with Parakeet, TinyASR in Polish and Whisper large-v3-turbo |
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

TinyASR (35 MB, needs no graphics card) was not measured on these recordings, so it has no points. On 83 other Polish
recordings (FLEURS) it tied with Parakeet: 7.4% and 7.6% of the words were wrong. It keeps fewer English terms: 37 of 70,
Parakeet 51. It knows Polish, Czech and Slovak, or English, Russian and Ukrainian. The list shows the one for your speech language.

## Privacy

- Recordings stay in memory and are never written to disk.
- Local models keep audio on your computer. Cloud models send it only to the provider you chose.
- AI correction sends the text to the chat model you chose.
- Nothing is uploaded or downloaded before you choose a model.

## Good to know

- Tested on Windows 11 with OpenCode 2.7.0; Windows 10 has not been tried. The mod contains no programs: it reads the microphone through Windows itself, in [`src/windows-mic.ts`](src/windows-mic.ts). On Linux and macOS it uses `parec`, `arecord`, `sox` or `ffmpeg` with cloud models; this path has not been tested yet.
- OpenCode's own server on your computer records the sound, so dictation does not work with a remote server.
- Answers to the agent's questions cannot be dictated yet.
- OpenCode's plugin API for the desktop app is still experimental, so a future release can break something.

## Downloaded components

Only when you choose a local model, the plugin downloads it with its engine from these sources and checks the SHA-256
checksums. Both are kept in `%LOCALAPPDATA%\OpenCodeVoice` (or `OPENCODE_VOICE_DATA_DIR`) and take from 35 MB for TinyASR to over 4 GB for the largest on an NVIDIA card. Delete
that folder to remove them.

| Component | Licence |
| --- | --- |
| [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) by NVIDIA | CC BY 4.0 |
| [NeMo-Speech.cpp](https://github.com/NVIDIA/NeMo-Speech.cpp) by NVIDIA | Apache 2.0 |
| [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) by Telegram, the model and its [engine](https://github.com/dkaraush/tinyasr) | Apache 2.0 |
| [Silero VAD](https://github.com/snakers4/silero-vad), for TinyASR | MIT |
| [Whisper](https://github.com/openai/whisper) by OpenAI, [converted for whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) | MIT |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | MIT |
| NVIDIA CUDA libraries, inside both engines when you run them on an NVIDIA card | [NVIDIA CUDA EULA](https://docs.nvidia.com/cuda/eula/) |

## Development

```sh
npm install --ignore-scripts
npm run check && npm test
```

`src` runs in OpenCode's server, `gui` in the window. `opencode-desktop --plugin-dir gui --plugin-hot` reloads the window part as you edit.

MIT
