# opencode-voice-mod

Dyktowanie głosem w terminalu [OpenCode](https://opencode.ai). Tekst pojawia się w trakcie mówienia, a po zakończeniu
zastępuje go wersja z dokładniejszego modelu. [English version](README.md)

## Instalacja

Wymaga OpenCode 2.6 lub nowszego.

```sh
opencode plugin add github:melunko/opencode-voice-mod
```

Uruchom OpenCode ponownie, kliknij 🎤 albo naciśnij **Alt+V** i wybierz chmurę lub model lokalny. To cała konfiguracja.

| Klawisz | Działanie |
| --- | --- |
| `Alt+V` lub 🎤 | Start i koniec |
| `Enter` | Kończy. Opcjonalnie od razu wysyła |
| `Esc` | Anuluje i przywraca wiadomość |
| `/voice` | Ustawienia |

Działa też w polu własnej odpowiedzi, gdy agent zadaje pytanie.

## Ustawienia w `/voice`

- **Ustaw wszystko automatycznie**: sprawdza połączonych providerów sekundą sztucznego dźwięku i wybiera najdokładniejszy model, który odpowiada. Sprawdza ponownie, gdy połączysz kolejnego providera.
- **Tekst końcowy** i **Podgląd na żywo**: dwa niezależne modele. Podgląd *automatyczny* używa modelu lokalnego na karcie NVIDIA, a bez niej najszybszego modelu wybranego providera.
- **Korekta AI**: dowolny model czatu połączony w OpenCode, także z subskrypcji Claude, ChatGPT i Gemini, poprawia interpunkcję i przekręcone terminy.
- **Język mowy** i **Dodatkowy język**: podaj język, w którym mówisz, i ten, z którego wtrącasz słowa.
- **Moje słowa**: nazwy i terminy, które modele mają rozpoznawać.
- **Tryb nagrywania**: naciśnięcie, przytrzymanie (Windows) albo koniec po ciszy. Czułość dopasowuje się do szumu tła.
- **Wygląd**: fala, kropki lub minimalny, po polsku lub angielsku.

## Providerzy

Plugin korzysta z kont połączonych przez `/connect` i nie zapisuje kluczy.

| Provider | Mowa na tekst | Stan |
| --- | --- | --- |
| OpenRouter | Około 40 modeli, lista na żywo | Przetestowane |
| Venice | Parakeet, xAI STT, Whisper, Scribe v2 | Przetestowane |
| Lokalnie, Windows x64 | Parakeet TDT v3, Whisper | Przetestowany Parakeet |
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

## Prywatność

- Nagrania są tylko w pamięci i nigdy nie trafiają na dysk.
- Modele lokalne nie wysyłają dźwięku. Modele w chmurze wysyłają go tylko do wybranego providera.
- Korekta AI wysyła tekst do wybranego modelu czatu.
- Nic nie jest wysyłane ani pobierane, zanim wybierzesz model.

## Systemy

Przetestowane na Windows. Na Linuksie i macOS plugin używa `parec`, `arecord`, `sox` lub `ffmpeg` z modelami w chmurze;
ta ścieżka nie była jeszcze testowana.
