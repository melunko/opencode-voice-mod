const en = {
  title: "Voice", settings: "Voice: settings", record: "Voice: start / finish", cancelRecording: "Voice: cancel",
  // Settings
  groupQuick: "Quick setup", automatic: "Set everything automatically", automaticOn: "On", automaticOff: "Off", automaticHint: "The best model of your connected accounts",
  automaticTesting: "Checking your providers…", automaticDone: "Final text: {model}\nPreview: {preview}\nSpeech: {language}\n{key} to dictate",
  groupText: "Speech to text", groupRecording: "Recording", groupLook: "Appearance", groupMore: "More", groupPending: "Waiting",
  model: "Final text", modelHint: "Writes the text you send", choose: "Choose a model",
  preview: "Live preview", previewHint: "Fast text while you speak", auto: "Automatic", off: "Off",
  refine: "AI correction", refineHint: "Claude, ChatGPT, Gemini… fix the text",
  language: "Speech language", detect: "Detect automatically",
  second: "Second language", secondHint: "For words you mix in; used by AI correction and GPT Transcribe", none: "None", secondNeedsMain: "Choose the main speech language first", secondIdle: "Your model keeps foreign words by itself. This setting starts to matter with AI correction.",
  terms: "My words", termsHint: "Names and terms to recognise", termsPrompt: "Separate with commas: Supabase, Tailwind, OpenRouter",
  microphone: "Microphone", systemDefault: "System default",
  mode: "Recording mode", toggle: "Press to start and stop", hold: "Hold the key", silence: "Stop after silence",
  toggleShort: "Press", holdShort: "Hold", silenceShort: "Silence",
  shortcut: "Shortcut", shortcutHint: "For example alt+v, ctrl+shift+v or f8", shortcutInvalid: "Use one key with Alt, Ctrl or Shift, or F1–F12", shortcutTaken: "This shortcut is already used by: {name}",
  enter: "Enter while speaking", enterInsert: "Insert the text", enterSend: "Insert and send", enterInsertHint: "You can still edit before sending", enterSendHint: "Sends as soon as the final text is ready",
  style: "Indicator style", wave: "Wave", dots: "Dots", minimal: "Minimal",
  ui: "Interface language",
  silenceTime: "Silence before stopping", silenceHint: "Seconds, from 0.4 to 10",
  sensitivity: "Microphone sensitivity", sensitivityAuto: "Automatic", sensitivityAutoHint: "Follows the background noise", sensitivityHigh: "High", sensitivityHighHint: "Quiet voice, quiet room", sensitivityMedium: "Medium", sensitivityLow: "Low", sensitivityLowHint: "Noisy room",
  acceleration: "Local models run on", gpu: "NVIDIA graphics card", cpu: "Processor",
  test: "Test microphone", testHint: "5 seconds, nothing is sent", about: "About and privacy", discard: "Discard what is waiting", insertShort: "Insert transcript", retry: "Try the kept recording again", again: "Bring back the waiting text or recording",
  // First run and models
  setup: "How should speech become text?", setupCloud: "Cloud", setupConnectHint: "Connect an account with /connect first", setupLocal: "On this computer", setupLocalHint: "Offline and free, downloads {size}", setupManual: "Choose a model myself", setupManualHint: "All models from your connected accounts",
  noModels: "No connected account offers speech recognition. Add one with /connect, for example OpenRouter, Venice, OpenAI, Groq or xAI.",
  onComputer: "On this computer", downloaded: "Downloaded", recommended: "Recommended", unrated: "not rated", points: "pts",
  ranking: "Ranking: points · first text after · speed", correctionRanking: "Ranking: points after correction · time", newer: "Newer or not rated yet", unavailable: "Needs another sign-in", chatModel: "chat model",
  subscription: "Subscription, experimental", subscriptionNoAudio: "Needs an API key: this sign-in has no speech access", noKey: "Not connected with a key", disabled: "Provider is disabled",
  previewAuto: "Local model on a graphics card, else the fastest one of your provider", previewPrice: "{model}, about 1 to 3 US cents per minute", previewCost: "Cloud previews send the current phrase about twice a second, so each minute you speak is billed as several. At common prices that is about 1 to 3 US cents per minute. A preview on this computer is free.",
  search: "Search", refineOff: "No correction", refineNote: "Uses the account connected in OpenCode",
  download: "Download", cancel: "Cancel", downloadTitle: "Download the model?", downloadBody: "{name}: {size}\nEngine: up to {engine}\n\nAfterwards it works offline.", downloading: "Downloading", downloadDone: "Ready. Press {key} and speak.",
  // Recording
  listening: "Listening", loading: "loading model", transcribing: "Writing the final text", polishing: "Correcting", testing: "Say something",
  keyFinish: "Enter done", keySend: "Enter send", keyCancel: "Esc cancel",
  // Messages
  ready: "{key} to dictate", focusInput: "Click the message field first", answerFirst: "Choose \"Type your own answer\" first, then dictate", recoveryFirst: "Your last text is still waiting. {key} inserts it, /voice can discard it.", noSpeech: "No speech heard", testHeard: "The microphone works", testSilent: "No voice heard. Check the microphone in /voice.",
  inputChanged: "The message field changed. {key} inserts your text here.", previewFailed: "Preview stopped, recording continues", refineFailed: "Correction failed, the plain transcript was kept", cancelKept: "Stopped. The recording is kept, {key} tries again.", finalFailedKept: "The final model failed, the preview was kept. {key} tries again.", finalFailed: "No text this time, but the recording is kept. {key} tries again.", emptyAnswer: "The model returned no text.",
  busy: "Finish the recording first", failed: "Something went wrong", localMissing: "The local model is not downloaded. Choose it again in /voice.", localCorrupted: "The local model file was damaged and has been removed. Choose the model again in /voice.",
  "microphone-missing": "The chosen microphone is not connected. Pick another in /voice.", "microphone-busy": "The microphone is unavailable. Check Windows privacy settings and other apps.",
  helperMissing: "The microphone helper is missing. Reinstall the plugin.", recorderMissing: "No recorder found. Install pulseaudio-utils, alsa-utils, sox or ffmpeg.",
  aboutBody: "Version {version}\n\nLocal models: audio never leaves this computer.\nCloud models: audio goes only to the provider you chose, with the key kept by OpenCode.\nAI correction: the text goes to the chosen chat model.\nRecordings stay in memory and are never saved to disk.",
}
export type Key = keyof typeof en
const pl: Record<Key, string> = {
  title: "Głos", settings: "Głos: ustawienia", record: "Głos: start / koniec", cancelRecording: "Głos: anuluj",
  groupQuick: "Szybki start", automatic: "Ustaw wszystko automatycznie", automaticOn: "Włączone", automaticOff: "Wyłączone", automaticHint: "Najlepszy model z połączonych kont",
  automaticTesting: "Sprawdzam Twoich providerów…", automaticDone: "Tekst końcowy: {model}\nPodgląd: {preview}\nMowa: {language}\n{key}, aby dyktować",
  groupText: "Mowa na tekst", groupRecording: "Nagrywanie", groupLook: "Wygląd", groupMore: "Więcej", groupPending: "Czeka",
  model: "Tekst końcowy", modelHint: "Zapisuje tekst, który wysyłasz", choose: "Wybierz model",
  preview: "Podgląd na żywo", previewHint: "Szybki tekst w trakcie mówienia", auto: "Automatycznie", off: "Wyłączony",
  refine: "Korekta AI", refineHint: "Claude, ChatGPT, Gemini… poprawi tekst",
  language: "Język mowy", detect: "Wykryj automatycznie",
  second: "Dodatkowy język", secondHint: "Dla wtrąconych słów; używa go korekta AI i GPT Transcribe", none: "Brak", secondNeedsMain: "Najpierw wybierz główny język mowy", secondIdle: "Twój model sam rozpoznaje wtrącone słowa. To ustawienie działa dopiero z korektą AI.",
  terms: "Moje słowa", termsHint: "Nazwy i terminy do rozpoznania", termsPrompt: "Oddziel przecinkami: Supabase, Tailwind, OpenRouter",
  microphone: "Mikrofon", systemDefault: "Domyślny systemu",
  mode: "Tryb nagrywania", toggle: "Naciśnij, aby zacząć i skończyć", hold: "Przytrzymaj klawisz", silence: "Zakończ po ciszy",
  toggleShort: "Naciśnij", holdShort: "Przytrzymaj", silenceShort: "Cisza",
  shortcut: "Skrót", shortcutHint: "Na przykład alt+v, ctrl+shift+v albo f8", shortcutInvalid: "Użyj jednego klawisza z Alt, Ctrl lub Shift albo F1–F12", shortcutTaken: "Ten skrót jest już zajęty: {name}",
  enter: "Enter podczas mówienia", enterInsert: "Wstaw tekst", enterSend: "Wstaw i wyślij", enterInsertHint: "Możesz jeszcze poprawić przed wysłaniem", enterSendHint: "Wysyła, gdy tekst końcowy jest gotowy",
  style: "Styl wskaźnika", wave: "Fala", dots: "Kropki", minimal: "Minimalny",
  ui: "Język interfejsu",
  silenceTime: "Cisza przed końcem", silenceHint: "Sekundy, od 0,4 do 10",
  sensitivity: "Czułość mikrofonu", sensitivityAuto: "Automatyczna", sensitivityAutoHint: "Dopasowuje się do szumu tła", sensitivityHigh: "Wysoka", sensitivityHighHint: "Cichy głos, ciche miejsce", sensitivityMedium: "Średnia", sensitivityLow: "Niska", sensitivityLowHint: "Głośne otoczenie",
  acceleration: "Modele lokalne działają na", gpu: "Karta graficzna NVIDIA", cpu: "Procesor",
  test: "Test mikrofonu", testHint: "5 sekund, nic nie jest wysyłane", about: "Informacje i prywatność", discard: "Odrzuć to, co czeka", insertShort: "Wstaw tekst", retry: "Spróbuj ponownie z zachowanym nagraniem", again: "Przywróć czekający tekst lub nagranie",
  setup: "Jak zamieniać mowę na tekst?", setupCloud: "Chmura", setupConnectHint: "Najpierw połącz konto przez /connect", setupLocal: "Na tym komputerze", setupLocalHint: "Offline i za darmo, pobiera {size}", setupManual: "Sam wybiorę model", setupManualHint: "Wszystkie modele z połączonych kont",
  noModels: "Żadne połączone konto nie oferuje rozpoznawania mowy. Dodaj je przez /connect, na przykład OpenRouter, Venice, OpenAI, Groq lub xAI.",
  onComputer: "Na tym komputerze", downloaded: "Pobrany", recommended: "Polecany", unrated: "bez oceny", points: "pkt",
  ranking: "Ranking: punkty · pierwszy tekst po · prędkość", correctionRanking: "Ranking: punkty po korekcie · czas", newer: "Nowsze lub jeszcze bez oceny", unavailable: "Wymaga innego logowania", chatModel: "model czatu",
  subscription: "Subskrypcja, eksperymentalne", subscriptionNoAudio: "Wymaga klucza API: to logowanie nie daje dostępu do mowy", noKey: "Brak połączenia kluczem", disabled: "Provider jest wyłączony",
  previewAuto: "Model lokalny na karcie graficznej, a bez niego najszybszy od Twojego providera", previewPrice: "{model}, około 1–3 centów za minutę", previewCost: "Podgląd w chmurze wysyła bieżącą frazę około dwa razy na sekundę, więc każda minuta mówienia liczy się jak kilka. Przy typowych cenach to około 1–3 centów za minutę. Podgląd na tym komputerze jest darmowy.",
  search: "Szukaj", refineOff: "Bez korekty", refineNote: "Używa konta połączonego w OpenCode",
  download: "Pobierz", cancel: "Anuluj", downloadTitle: "Pobrać model?", downloadBody: "{name}: {size}\nSilnik: do {engine}\n\nPotem działa offline.", downloading: "Pobieranie", downloadDone: "Gotowe. Naciśnij {key} i mów.",
  listening: "Słucham", loading: "ładuję model", transcribing: "Zapisuję tekst końcowy", polishing: "Poprawiam", testing: "Powiedz coś",
  keyFinish: "Enter gotowe", keySend: "Enter wyślij", keyCancel: "Esc anuluj",
  ready: "{key}, aby dyktować", focusInput: "Najpierw kliknij pole wiadomości", answerFirst: "Najpierw wybierz „Type your own answer”, potem dyktuj", recoveryFirst: "Poprzedni tekst wciąż czeka. {key} go wstawi, w /voice możesz go odrzucić.", noSpeech: "Nie słychać mowy", testHeard: "Mikrofon działa", testSilent: "Nie słychać głosu. Sprawdź mikrofon w /voice.",
  inputChanged: "Pole wiadomości się zmieniło. {key} wstawi tekst tutaj.", previewFailed: "Podgląd zatrzymany, nagrywanie trwa", refineFailed: "Korekta się nie udała, został zwykły zapis", cancelKept: "Przerwane. Nagranie zostało, {key} spróbuje jeszcze raz.", finalFailedKept: "Model końcowy zawiódł, został podgląd. {key} spróbuje jeszcze raz.", finalFailed: "Tym razem bez tekstu, ale nagranie zostało. {key} spróbuje jeszcze raz.", emptyAnswer: "Model nie zwrócił tekstu.",
  busy: "Najpierw zakończ nagrywanie", failed: "Coś poszło nie tak", localMissing: "Model lokalny nie jest pobrany. Wybierz go ponownie w /voice.", localCorrupted: "Plik modelu lokalnego był uszkodzony i został usunięty. Wybierz model ponownie w /voice.",
  "microphone-missing": "Wybrany mikrofon nie jest podłączony. Wybierz inny w /voice.", "microphone-busy": "Mikrofon jest niedostępny. Sprawdź ustawienia prywatności Windows i inne aplikacje.",
  helperMissing: "Brakuje pomocnika mikrofonu. Zainstaluj plugin ponownie.", recorderMissing: "Nie znaleziono programu do nagrywania. Zainstaluj pulseaudio-utils, alsa-utils, sox lub ffmpeg.",
  aboutBody: "Wersja {version}\n\nModele lokalne: dźwięk nie opuszcza tego komputera.\nModele w chmurze: dźwięk trafia tylko do wybranego providera, a klucz trzyma OpenCode.\nKorekta AI: tekst trafia do wybranego modelu czatu.\nNagrania są tylko w pamięci, nigdy nie są zapisywane na dysku.",
}
export const dictionaries = { en, pl }
export type Locale = keyof typeof dictionaries
export function locale(setting: "auto" | Locale, system = Intl.DateTimeFormat().resolvedOptions().locale): Locale {
  return setting !== "auto" ? setting : /^pl\b/i.test(system) ? "pl" : "en"
}
export type Translate = (key: Key, values?: Record<string, string>) => string
export function translator(language: Locale): Translate {
  return (key, values = {}) => dictionaries[language][key].replace(/\{(\w+)\}/g, (_match, name: string) => values[name] ?? "")
}
/** Errors carry a dictionary key, sometimes followed by a code; anything else is a provider's own message. */
export function explain(t: Translate, text: string): string {
  const key = text.split(" (")[0]!
  return Object.hasOwn(en, key) ? t(key as Key) : text
}
export function languageName(code: string, language: Locale): string {
  const name = new Intl.DisplayNames([language], { type: "language" }).of(code) ?? code
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1)
}
