<p align="center">
  <img src="assets/icon128.png" alt="Auto Refresh & Page Monitor Logo" width="128" height="128">
</p>

<h1 align="center">Auto Refresh &amp; Page Monitor with Telegram Alerts</h1>

<p align="center">
  A geeky Chrome sidekick for relentless refresh loops, smart change detection, visual highlights, and instant Telegram pings.
</p>

<p align="center">
<img src="https://img.shields.io/badge/version-1.6.0-blue.svg" alt="Version">
  <img src="https://img.shields.io/badge/manifest-v3-green.svg" alt="Manifest V3">
  <img src="https://img.shields.io/badge/languages-10-orange.svg" alt="Languages">
  <img src="https://img.shields.io/badge/license-MIT-purple.svg" alt="License">
</p>

<p align="center">
  <code>refresh -> inspect -> highlight -> alert -> jump</code>
</p>

<p align="center">
  Built for people who watch pages like logs, hunt drops like loot, and want signals instead of noise.
</p>

---

## English

### Why it exists

Auto Refresh & Page Monitor with Telegram Alerts is a Manifest V3 Chrome extension for users who do not just want "auto refresh", but a proper monitoring tool.

Think of it as a lightweight page watcher for humans who need fast feedback:

- Amazon Vine and limited-availability product pages
- Stock or availability checks
- Ticket, booking, giveaway, and flash-sale pages
- Numeric counters that increase or decrease
- Text, keywords, phrases, or DOM/HTML changes after refresh

### Core loop

```text
Pick a target -> refresh on schedule -> detect a change -> highlight it -> alert you -> jump to it
```

### Feature set

#### Refresh engine

- Custom refresh interval per tab
- Manifest V3-safe scheduling based on alarms
- Improved countdown recovery after service worker suspension
- Optional stochastic mode to randomize refresh timing
- Uniform or Gaussian distribution for stochastic timing

#### Numeric watcher

- Monitor a selected element as a numeric value
- Visual picker or advanced CSS selector mode
- Alert modes:
  - increase
  - decrease
  - any numeric change
  - above threshold
  - below threshold
- Separate sound and volume for numeric alerts when using split alert mode

#### Text watcher

- Works in parallel with numeric monitoring, not as a replacement
- Monitor:
  - selected element text
  - selected area text
  - selected area HTML
  - selected area media for new image/video detection
  - full page text
  - full page HTML
- Text detection modes:
  - any appearance, disappearance, or text change
  - keyword state changes
  - text change or keyword change
  - keyword appearance/disappearance only
  - new media added in the selected area
- Keywords and phrases are entered one per line
- Separate sound and volume for text alerts when using split alert mode

#### Visual noise filter

- Hide repeated product/card elements when their text contains unwanted keywords
- Built-in Amazon Vine-friendly selector for product tiles
- Also works with common search result cards, product cards, and articles
- Matches visible text plus hidden/accessibility labels such as image alt text

#### Presets

- Save and reload visual-noise keyword lists
- Save and reload Telegram Bot Token / Chat ID profiles
- Save and reload general timer, alert, pause, and URL-lock settings

#### Dashboard

- One page with every monitored tab: status, next refresh, last value, and open / pause / stop / remove actions
- Local event log (refreshes, alerts, Telegram messages, pauses, errors) with filters, kept on this browser only

#### Alert routing

- Shared alert mode: one common sound for all triggers
- Separate alert mode: numeric and text alerts use different sounds
- When numeric and text triggers happen together, sounds are sequenced quickly instead of overlapping badly

#### Visual feedback

- Highlight the changed monitored element after refresh
- In-page toast with clickable actions
- Configurable alert duration:
  - 5 seconds
  - 30 seconds
  - manual close
- Jump directly to:
  - the numeric target
  - the text target
  - the first keyword match when page-wide text/HTML monitoring is used
- Debug panel for text monitoring to inspect captured content

#### Telegram alerts

- Automatic Telegram alerts for numeric changes
- Automatic Telegram alerts for text changes and keyword hits
- When both numeric and text triggers happen together, Telegram sends one combined message
- Telegram messages follow the language selected inside the extension
- No backend required: use your own bot token and chat ID

#### Safety / control

- Optional "Stop refresh when user clicks on the page"
- Optional keyboard shortcut to pause or resume refresh on the monitored page
- Shortcut ignores typing inside inputs, selects, textareas, and editors
- Useful for time-sensitive interactions where refresh should pause immediately
- Optional "Stop refreshing after an alert": the page stays as it is so the change remains visible
- Global shortcut (default `Alt+Shift+R`, editable in `chrome://extensions/shortcuts`) to start or stop the current tab from any page

#### Backup

- Export to a JSON file the language, URL lists, Telegram settings (credentials included), presets and the current tab settings, and import them back
- Runtime tab states and the event log are not included

#### Scope control

- Blacklist specific URLs from refresh
- Whitelist URLs that should bypass blacklist rules
- Wildcard support for flexible matching

#### Polyglot mode

Built-in UI language switching:

- English
- Italian
- French
- German
- Spanish
- Portuguese (Brazil)
- Polish
- Ukrainian
- Arabic
- Hindi

### Quick vibe check

- Want only a refresh timer: works
- Want numeric delta alerts: works
- Want keyword detection on full-page HTML: works
- Want in-page highlight + toast + Telegram + sound: works
- Want separate numeric and text alerts without audio chaos: works

### Installation

#### Chrome Web Store

[Install from Chrome Web Store](https://chromewebstore.google.com/detail/advanced-auto-refresher/nlbbaebjkapiehbblacfeedacioioaoc)

#### Manual installation

1. Clone or download this repository.
2. Open `chrome://extensions/`.
3. Enable `Developer mode`.
4. Click `Load unpacked`.
5. Select the extension folder.

### Quick usage

#### Basic auto-refresh

1. Open the page you want to monitor.
2. Click the extension icon.
3. Set the refresh interval.
4. Optionally enable stochastic mode.
5. Click `Start`.

#### Numeric monitoring

1. Enable `Monitor number`.
2. Select an element with the picker or enter a CSS selector manually.
3. Choose the numeric alert mode.
4. Set sound and volume.

#### Text monitoring

1. Enable `Monitor text or keywords`.
2. Choose the source:
   - selected element text
   - selected area text
   - selected area HTML
   - selected area media
   - full page text
   - full page HTML
3. Choose the text detection mode.
4. Enter keywords or phrases one per line if needed.
5. Optionally enable debug to show captured content on the page after refresh.

#### Visual noise filter

1. Enable `Visual noise filter` in step 1 of the popup.
2. Add one unwanted keyword or phrase per line, for example `toner`, `cartucce`, or `filtri`.
3. Keep the default selector for Amazon Vine, or enter a CSS selector for each repeated card/item.

#### Pause / resume controls

1. Enable `Stop refresh when user clicks on the page` if you want instant pause on interaction.
2. Optionally enable `Stop refresh with keyboard shortcut`.
3. Choose your shortcut combination.
4. Press the same shortcut on the monitored page to pause or resume refresh.

#### Telegram

1. Create your Telegram bot with `@BotFather`.
2. Get your `chat_id`.
3. Paste bot token and chat ID into the extension.
4. Use the Telegram test button.

### Telegram notification layout

Numeric-only example:

```text
Alert title

Value: old -> new

URL: page link

Time: local timestamp

Auto Refresh & Page Monitor with Telegram Alerts
```

Text-only example:

```text
Alert title

Preview: detected text excerpt

Source: selected element text / full page text / full page HTML

Keywords found: keyword1, keyword2

URL: page link

Time: local timestamp

Auto Refresh & Page Monitor with Telegram Alerts
```

Combined example:

```text
Alert title

Value: old -> new

Preview: detected text excerpt

Source: selected element text / full page text / full page HTML

Keywords found: keyword1, keyword2

URL: page link

Time: local timestamp

Auto Refresh & Page Monitor with Telegram Alerts
```

### Privacy

- No analytics
- No external backend
- No account required
- Settings stored locally in Chrome storage
- Telegram uses your own bot credentials directly

[Read the Privacy Policy](PRIVACY_POLICY.md)

---

## Italiano

### Perche esiste

Auto Refresh & Page Monitor with Telegram Alerts e una estensione Chrome Manifest V3 pensata per chi non vuole solo un refresh automatico, ma un vero watcher di pagina.

Pensala come uno strumento leggero ma cattivo per chi ha bisogno di segnali rapidi:

- Amazon Vine e pagine con disponibilita limitata
- Controllo stock e disponibilita
- Ticket, prenotazioni, giveaway e flash sale
- Contatori numerici che aumentano o diminuiscono
- Testo, parole chiave, frasi o cambiamenti DOM/HTML dopo il refresh

### Loop principale

```text
Scegli il target -> fai refresh -> rileva il cambio -> evidenzialo -> avvisa -> portami li
```

### Set di funzionalita

#### Motore refresh

- Intervallo personalizzato per ogni tab
- Scheduling compatibile con Manifest V3 basato su `chrome.alarms`
- Recupero migliore del countdown dopo sospensione del service worker
- Modalita stocastica opzionale per variare il refresh
- Distribuzione uniforme o gaussiana

#### Watcher numerico

- Monitoraggio di un elemento come valore numerico
- Selettore visuale oppure modalita avanzata con CSS selector
- Modalita allarme:
  - aumento
  - diminuzione
  - qualsiasi cambio numerico
  - sopra soglia
  - sotto soglia
- Suono e volume separati per il monitor numerico quando usi gli allarmi separati

#### Watcher testuale

- Funziona in parallelo al monitor numerico, non lo sostituisce
- Puoi monitorare:
  - testo dell'elemento selezionato
  - testo dell'area selezionata
  - HTML dell'area selezionata
  - media dell'area selezionata per rilevare nuove immagini o video
  - testo dell'intera pagina
  - HTML dell'intera pagina
- Modalita monitor testo:
  - qualsiasi comparsa, scomparsa o cambio testo
  - cambio stato parole chiave
  - cambio testo o parole chiave
  - solo comparsa o scomparsa parole chiave
  - aggiunta di nuovi media nell'area selezionata
- Parole chiave e frasi da inserire una per riga
- Suono e volume separati per il monitor testuale quando usi gli allarmi separati

#### Filtro disturbo visivo

- Nasconde elementi prodotto/card ripetuti quando il testo contiene parole indesiderate
- Include un selettore gia pronto per le card prodotto di Amazon Vine
- Funziona anche con risultati di ricerca, product card comuni e articoli
- Cerca nel testo visibile e nei label nascosti/accessibili, incluso il testo alt delle immagini

#### Preset

- Salva e ricarica liste keyword per il filtro disturbo visivo
- Salva e ricarica profili Telegram con Bot Token / Chat ID
- Salva e ricarica impostazioni generali per timer, allarmi, pausa e blocco URL

#### Dashboard

- Una pagina con tutte le schede monitorate: stato, prossimo refresh, ultimo valore e azioni apri / pausa / ferma / rimuovi
- Registro eventi locale (refresh, avvisi, messaggi Telegram, pause, errori) con filtri, salvato solo in questo browser

#### Routing allarmi

- Modalita condivisa: un solo suono comune
- Modalita separata: numero e testo usano suoni diversi
- Se numero e testo scattano insieme, i suoni vengono messi in sequenza rapida invece di accavallarsi

#### Feedback visivo

- Highlight dell'elemento cambiato dopo il refresh
- Toast in pagina con azioni cliccabili
- Durata alert configurabile:
  - 5 secondi
  - 30 secondi
  - chiusura manuale
- Salto diretto a:
  - target numerico
  - target testuale
  - primo match di keyword quando monitori testo/HTML dell'intera pagina
- Pannello debug per vedere il contenuto realmente catturato dal monitor testo

#### Telegram

- Notifiche automatiche Telegram per cambiamenti numerici
- Notifiche automatiche Telegram anche per cambiamenti testuali e parole chiave trovate
- Se numero e testo scattano insieme, Telegram invia un solo messaggio combinato
- I messaggi Telegram seguono la lingua scelta dentro l'estensione
- Nessun backend esterno: usi direttamente il tuo bot e il tuo chat ID

#### Sicurezza / controllo

- Opzione `Ferma il refresh quando l'utente clicca sulla pagina`
- Opzione con scorciatoia da tastiera per mettere in pausa o riavviare il refresh nella pagina monitorata
- La scorciatoia ignora la digitazione dentro input, select, textarea ed editor
- Utile quando devi interagire velocemente senza rischiare un refresh immediato
- Opzione `Ferma il refresh dopo un avviso`: la pagina resta com'è e la modifica rimane visibile
- Scorciatoia globale (predefinita `Alt+Shift+R`, modificabile in `chrome://extensions/shortcuts`) per avviare o fermare la scheda corrente da qualsiasi pagina

#### Backup

- Esporta in un file JSON lingua, liste URL, impostazioni Telegram (credenziali incluse), preset e impostazioni della scheda corrente, e reimportali
- Lo stato runtime delle schede e il registro eventi non sono inclusi

#### Controllo scope

- Blacklist per escludere URL dal refresh
- Whitelist con priorita sulla blacklist
- Supporto wildcard

#### Modalita multilingua

- English
- Italiano
- Francais
- Deutsch
- Espanol
- Portugues (Brasil)
- Polski
- Ukrainska
- العربية

### Vibe check rapido

- Vuoi solo un timer di refresh: c'e
- Vuoi allarmi numerici: c'e
- Vuoi keyword detection su HTML intera pagina: c'e
- Vuoi highlight + toast + Telegram + audio: c'e
- Vuoi numero e testo separati senza caos audio: c'e

### Installazione

#### Chrome Web Store

[Installa dal Chrome Web Store](https://chromewebstore.google.com/detail/advanced-auto-refresher/nlbbaebjkapiehbblacfeedacioioaoc)

#### Installazione manuale

1. Clona o scarica questo repository.
2. Apri `chrome://extensions/`.
3. Abilita la `Modalita sviluppatore`.
4. Clicca `Carica estensione non pacchettizzata`.
5. Seleziona la cartella dell'estensione.

### Utilizzo rapido

#### Auto-refresh base

1. Apri la pagina da monitorare.
2. Clicca l'icona dell'estensione.
3. Imposta l'intervallo di refresh.
4. Se vuoi, abilita la modalita stocastica.
5. Clicca `Avvia`.

#### Monitor numerico

1. Abilita `Monitora numero`.
2. Seleziona un elemento con il picker oppure inserisci un CSS selector manualmente.
3. Scegli la modalita allarme numerica.
4. Imposta suono e volume.

#### Monitor testuale

1. Abilita `Monitora testo o parole chiave`.
2. Scegli la sorgente:
   - testo elemento selezionato
   - testo area selezionata
   - HTML area selezionata
   - media area selezionata
   - testo intera pagina
   - HTML intera pagina
3. Scegli la modalita monitor testo.
4. Inserisci parole chiave o frasi una per riga se ti servono.
5. Se vuoi, abilita il debug per vedere in pagina il contenuto catturato dopo il refresh.

#### Filtro disturbo visivo

1. Attiva `Filtro disturbo visivo` nel passo 1 del popup.
2. Aggiungi una parola o frase indesiderata per riga, per esempio `toner`, `cartucce` o `filtri`.
3. Su Amazon Vine lascia il selettore predefinito, oppure inserisci il CSS selector di ogni card/item ripetuto.

#### Pausa / ripresa

1. Abilita `Ferma il refresh quando l'utente clicca sulla pagina` se vuoi una pausa immediata all'interazione.
2. Se vuoi, abilita anche `Ferma il refresh con una scorciatoia da tastiera`.
3. Scegli la combinazione di tasti.
4. Premi la stessa scorciatoia nella pagina monitorata per mettere in pausa o far ripartire il refresh.

#### Telegram

1. Crea il bot con `@BotFather`.
2. Recupera il tuo `chat_id`.
3. Inserisci bot token e chat ID nell'estensione.
4. Usa il pulsante di test Telegram.

### Layout notifiche Telegram

Solo numero:

```text
Titolo avviso

Valore: vecchio -> nuovo

URL: link pagina

Ora: timestamp locale

Auto Refresh & Page Monitor with Telegram Alerts
```

Solo testo:

```text
Titolo avviso

Anteprima: estratto del testo rilevato

Sorgente: testo elemento selezionato / testo intera pagina / HTML intera pagina

Parole chiave trovate: keyword1, keyword2

URL: link pagina

Ora: timestamp locale

Auto Refresh & Page Monitor with Telegram Alerts
```

Numero + testo:

```text
Titolo avviso

Valore: vecchio -> nuovo

Anteprima: estratto del testo rilevato

Sorgente: testo elemento selezionato / testo intera pagina / HTML intera pagina

Parole chiave trovate: keyword1, keyword2

URL: link pagina

Ora: timestamp locale

Auto Refresh & Page Monitor with Telegram Alerts
```

### Privacy

- Nessun analytics
- Nessun backend esterno
- Nessun account richiesto
- Impostazioni salvate localmente nello storage di Chrome
- Telegram usa direttamente le tue credenziali bot

[Leggi la Privacy Policy](PRIVACY_POLICY.md)

---

## Tech Stack

- Manifest V3
- Service Worker
- Chrome Storage API
- Chrome Alarms API
- Offscreen Document per l'audio
- Content script con highlighting e debug in-page

## Project structure

No build step: the folder is loaded as-is by Chrome.

```text
manifest.json
shared/                 code shared by service worker, popup and content script
  modes.js              text sources, detect modes, shortcut combos (plain script)
  settings.js           per-tab settings defaults, normalization, legacy migration
  languages.js          supported languages and _locales loading
background/             service worker (ES modules)
  service-worker.js     entry point: Chrome event wiring only
  state.js              per-tab state registry and persistence
  scheduler.js          intervals (fixed / stochastic) and alarms
  timers.js             start / pause / resume / restore after restart
  refresh-cycle.js      alarm -> reload -> snapshot -> evaluate -> alert, URL lock
  actions.js            requests from popup and content scripts
  monitoring.js         snapshots and change evaluation (pure functions)
  notifications.js      sounds, desktop notifications, Telegram
  url-rules.js          blacklist / whitelist and URL lock matching
  badge.js              toolbar countdown
  i18n.js               runtime translations
content/                content script (plain scripts sharing one scope, order in manifest.json)
  common.js, numbers.js, media.js, snapshot.js, page-alerts.js, picker.js, stop-controls.js
  content-script.js     entry point: message routing
popup/                  popup UI (ES modules)
  popup.js              entry point and event wiring
  settings-view.js      settings <-> form
  url-lists.js, telegram.js, i18n.js, dom.js
offscreen/              audio playback (Web Audio)
_locales/               translations (also used for the in-popup language switch)
tests/                  unit tests (node --test)
scripts/check-locales.mjs  locale catalog validation
tools/icons/            icon generator (dev only)
```

## Development

Requires Node.js 18+ only for the dev scripts (the extension itself has no dependencies).

```bash
npm test                 # unit tests
npm run check:locales    # every locale has the same keys, no broken text
npm run fix:locales      # rewrite locale files with canonical formatting
```

Translations live only in `_locales/<lang>/messages.json`: the popup and the service worker read the same files at runtime, so there is no copy to keep in sync.

## License

MIT

## Author

**Giulio Nicolai**

- Website: [giulionicolai.com](https://giulionicolai.com)
- Support: [Buy me a coffee](https://www.paypal.com/donate/?hosted_button_id=RZKA34HTGKGJG)
