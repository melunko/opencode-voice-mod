# Reip Głos · edycja desktop

Dyktowanie głosem w aplikacji desktopowej [OpenCode](https://opencode.ai). Tekst pojawia się w trakcie mówienia, a po
zakończeniu zastępuje go wersja z dokładniejszego modelu. [English version](README.md)

![Słowa pojawiają się nad wiadomością podczas mówienia](docs/dictation.png)

## Instalacja

Wymaga [aplikacji desktopowej OpenCode](https://opencode.ai/download) 2.7 lub nowszej i gita. Otwórz `~/.config/opencode/opencode.jsonc`
(w Windows `C:\Users\<ty>\.config\opencode\opencode.jsonc`) i dopisz mod do `plugins`:

```jsonc
{
  "plugins": ["github:melunko/opencode-voice-mod#main"]
}
```

Uruchom OpenCode ponownie i zezwól na mod, gdy zapyta. Potem naciśnij mikrofon i wybierz chmurę albo ten komputer. To cała konfiguracja. `#main` dba o aktualizacje: OpenCode szuka nowej wersji przy
każdym starcie i raz dziennie. Żeby odinstalować, usuń ten wpis. Wszystkie trzy mody naraz: [opencode-mods](https://github.com/melunko/opencode-mods).

## Jak to działa

| Klawisz | Działanie |
| --- | --- |
| `Alt+V` lub mikrofon | Start i koniec |
| `Enter` | Kończy. Tekst trafia w miejsce kursora, a wysyłasz go, kiedy chcesz |
| `Esc` | Anuluje. Gdy tekst jest już zapisywany, nagranie zostaje |
| `Alt+Shift+V` | Ponawia zachowane nagranie albo wstawia tekst, który czeka |
| `/voice` | Ustawienia |

Skróty zmienisz w **Ustawienia › Skróty**.

To, co mówisz, nie ginie. Gdy model końcowy zawiedzie, karta nad wiadomością trzyma podgląd i nagranie: spróbuj ponownie,
także innym modelem, wstaw podgląd albo go odrzuć. Nagrania są w pamięci, dopóki działa serwer OpenCode. Jeśli w międzyczasie
otworzysz inną rozmowę, gotowy tekst czeka na karcie, nawet po ponownym uruchomieniu.

## Ustawienia › Mody Reip › Reip Głos

![Ustawienia głosu](docs/settings.png)

- **Ustaw wszystko automatycznie**: sprawdza połączonych providerów sekundą sztucznego dźwięku i wybiera najdokładniejszy model, który odpowiada. Sprawdza ponownie, gdy połączysz kolejnego providera.
- **Tekst końcowy** i **Podgląd na żywo**: dwa niezależne modele. Podgląd *automatyczny* używa pobranego szybkiego modelu lokalnego: Parakeet na karcie NVIDIA, a bez niej TinyASR. Gdy żaden nie jest pobrany, bierze najszybszy model wybranego providera. Podgląd lokalny jest darmowy, w chmurze kosztuje przy typowych cenach około 1–3 centów za minutę.
- **Korekta AI**: dowolny model czatu połączony w OpenCode, także z subskrypcji Claude, ChatGPT i Gemini, poprawia interpunkcję i przekręcone terminy.
- **Język mowy** i **Dodatkowy język**: podaj język, w którym mówisz, i ten, z którego wtrącasz słowa. Dodatkowego używa korekta AI i GPT Transcribe; pozostałe modele same rozpoznają wtrącone słowa.
- **Moje słowa**: nazwy i terminy, które modele mają rozpoznawać.
- **Tryb nagrywania**: naciśnięcie, przytrzymanie (Windows) albo koniec po ciszy. Czułość dopasowuje się do szumu tła.
- **Test mikrofonu**: pięć sekund, nic nie jest wysyłane.

Język jest taki jak w aplikacji: polski, a w innych przypadkach angielski.

## Providerzy

Plugin korzysta z kont połączonych w **Ustawienia › Dostawcy** i nie zapisuje kluczy.

| Provider | Mowa na tekst | Stan |
| --- | --- | --- |
| OpenRouter | Około 40 modeli, lista na żywo | Przetestowane |
| Venice | Parakeet, xAI STT, Whisper, Scribe v2 | Przetestowane |
| Lokalnie, Windows x64 | Parakeet TDT v3, TinyASR, Whisper | Przetestowane Parakeet, polski TinyASR i Whisper large-v3-turbo |
| OpenAI, Groq, Mistral, xAI z kluczem API | Ich modele mowy | Nieprzetestowane, brak klucza |
| OpenCode Zen, płatne za zużycie (OpenCode Go tego nie obejmuje) | GPT Transcribe, Grok, Voxtral, Whisper | Napisane według dokumentacji, nieprzetestowane |
| Google i inne z katalogu OpenCode | Przez API transkrypcji OpenCode | Nieprzetestowane |
| Logowanie ChatGPT i xAI | Próbuje tego samego API mowy | Eksperymentalne, niepotwierdzone |
| Claude | Brak: Claude nie przyjmuje dźwięku | Użyj go do korekty AI |

## Ranking modeli

Listy modeli pokazują punkty, czas do pierwszego tekstu i prędkość, od najlepszego. Zmierzono je 28 grudnia 2026 z Polski
na tych samych 108 polskich nagraniach: 80 osób mówi codzienne zdania do własnych mikrofonów (Common Voice), cztery osoby
czytają na głos (Multilingual LibriSpeech), a dwanaście zdań syntezatora zawiera angielskie terminy. Przy równych punktach
o kolejności decyduje dokładność po angielsku według [Artificial Analysis](https://artificialanalysis.ai/speech-to-text/non-streaming),
która daje też punkty dla innych języków. Modele nowsze lub niezmierzone są pod rankingiem.

| Tekst końcowy | Polski | Zachowane angielskie słowa | Pierwszy tekst |
| --- | --- | --- | --- |
| Scribe v3, OpenRouter | 94,8% | 86% | 0,7 s |
| MAI-Transcribe 2.5, OpenRouter | 94,6% | 89% | 0,4 s |
| Scribe v2, OpenRouter | 94,8% | 95% | 0,7 s |
| Parakeet TDT v3, lokalnie na RTX 4080 SUPER | 93,6% | 68% | 0,04 s |
| GPT Transcribe, OpenRouter | 93,5% | 89% | 0,7 s |

To około 1200 słów, więc jeden punkt różnicy to przypadek, a pierwsze trzy modele remisują. Nagrania są publiczne, więc
część modeli mogła się na nich uczyć. Jeśli wplatasz angielskie terminy, wypróbuj Scribe v2.

TinyASR (35 MB, bez karty graficznej) nie był mierzony na tych nagraniach, więc nie ma punktów. Na 83 innych polskich
nagraniach (FLEURS) zremisował z Parakeetem: 7,4% i 7,6% błędnych słów. Gorzej zapisuje angielskie terminy: 37 z 70, a
Parakeet 51. Zna polski, czeski i słowacki albo angielski, rosyjski i ukraiński. Na liście jest ten dla Twojego języka mowy.

## Prywatność

- Nagrania są tylko w pamięci i nigdy nie trafiają na dysk.
- Modele lokalne nie wysyłają dźwięku. Modele w chmurze wysyłają go tylko do wybranego providera.
- Korekta AI wysyła tekst do wybranego modelu czatu.
- Nic nie jest wysyłane ani pobierane, zanim wybierzesz model.

## Warto wiedzieć

- Przetestowane na Windows 11 z OpenCode 2.7.0, na Windows 10 nie próbowane. Mod nie zawiera żadnych programów: mikrofon czyta przez sam Windows, w pliku [`src/windows-mic.ts`](src/windows-mic.ts). Na Linuksie i macOS używa `parec`, `arecord`, `sox` lub `ffmpeg` z modelami w chmurze; ta ścieżka nie była jeszcze testowana.
- Dźwięk nagrywa serwer OpenCode na Twoim komputerze, więc dyktowanie nie działa ze zdalnym serwerem.
- Nie da się jeszcze dyktować odpowiedzi na pytania agenta.
- API wtyczek aplikacji desktopowej jest jeszcze eksperymentalne, więc przyszłe wydanie może coś zepsuć.

## Pobierane składniki

Tylko gdy wybierzesz model lokalny, plugin pobiera go razem z silnikiem i sprawdza sumy SHA-256. Leżą w
`%LOCALAPPDATA%\OpenCodeVoice` (lub `OPENCODE_VOICE_DATA_DIR`) i zajmują od 35 MB (TinyASR) do ponad 4 GB (największy na karcie NVIDIA). Usuń ten folder, aby je usunąć.

| Składnik | Licencja |
| --- | --- |
| [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), NVIDIA | CC BY 4.0 |
| [NeMo-Speech.cpp](https://github.com/NVIDIA/NeMo-Speech.cpp), NVIDIA | Apache 2.0 |
| [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR), Telegram, model i [silnik](https://github.com/dkaraush/tinyasr) | Apache 2.0 |
| [Silero VAD](https://github.com/snakers4/silero-vad), dla TinyASR | MIT |
| [Whisper](https://github.com/openai/whisper), OpenAI, [w wersji dla whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) | MIT |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | MIT |
| Biblioteki NVIDIA CUDA, w obu silnikach w wersji na kartę NVIDIA | [NVIDIA CUDA EULA](https://docs.nvidia.com/cuda/eula/) |
