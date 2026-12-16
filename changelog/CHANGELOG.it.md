# Registro delle modifiche (italiano)

Traduzione delle note di versione di [CHANGELOG.md](../CHANGELOG.md), mostrata nella finestra «Novità di Nootion» dopo un
aggiornamento. Una versione assente da questo file viene mostrata in inglese.

## [6.0.1] - 2026-12-16

### Fixed

- Immagine Docker: l'immagine della 6.0.0 non è mai stata pubblicata, perché la sua build si bloccava emulando arm64.
  Ogni piattaforma viene ora costruita su una macchina del suo tipo, e la 6.0.1 porta l'immagine per amd64 e arm64.

## [6.0.0] - 2026-12-16

### Added

- Blocco valore per dashboard e indicatori (#97): «/value» mostra un numero di un database, in grande. Oppure un
  calcolo sulle righe di una vista (conteggio, somma, media, mediana, min, max, % spuntate…, come il piè di una
  tabella), oppure il valore di una proprietà di una riga (formula o rollup compresi). Ogni riquadro ha un'etichetta,
  un'icona, tre dimensioni, un colore e colori per soglia (per esempio rosso sotto 0, verde da 1.000). Con una colonna
  di date disegna una piccola curva per giorno, settimana, mese, trimestre o anno (cumulativa se serve, per un saldo) e
  la variazione rispetto al periodo precedente, in verde o in rosso (un calo può essere una buona notizia). I riquadri
  si aggiornano in tempo reale. La pagina demo e il modello Budget ne mostrano alcuni.
- La pagina demo («Scopri Nootion») esiste ora anche in tedesco, spagnolo e italiano.
- Grafici: media, minimo o massimo di una colonna oltre alla somma, date raggruppate per giorno, settimana, mese,
  trimestre o anno, totale cumulativo per linee e colonne, e un titolo proprio.
- Dare un nome a una pagina appena creata (#93): una nuova pagina si apre con il cursore nel titolo e il testo
  selezionato, dalla barra laterale, dalla palette dei comandi, dalla galleria dei modelli o da una nuova riga di un
  database; anche il comando «/page» apre la sottopagina che crea. Un'impostazione personale, attiva di default, in
  Il mio account › Aspetto e nella visita guidata.
- Pagine di database: nascondere le proprietà di una riga aperta come pagina (#98). Ogni proprietà può essere su
  *Mostra sempre*, *Nascondi se vuota* o *Nascondi sempre*, dal suo nome sulla pagina o dal menu della sua colonna;
  quelle nascoste finiscono sotto «Altre N proprietà». Il mio account › Aspetto e la visita guidata scelgono come
  appaiono le proprietà (visibili, ripiegate o nascoste), e la pagina di una riga può scegliere per tutti dal suo menu
  ⋯. Le pagine pubbliche seguono le stesse scelte.
- Database: il menu Proprietà di ogni vista aggiunge una proprietà e apre le impostazioni di ciascuna (rinominare,
  tipo, opzioni, eliminare). Sul telefono, dove una tabella appare come schede senza intestazione, non c'era modo di
  farlo.
- Trascinare blocchi in una sottopagina: un blocco, o più blocchi selezionati, trascinati dalla maniglia sul link di
  una sottopagina (o di qualsiasi pagina) finiscono in fondo a quella pagina. Ctrl+Z li riporta indietro. Una pagina
  che non può riceverli (senza diritto di modifica, bloccata, un database) li lascia dov'erano e spiega perché.
- Video di Nextcloud nel blocco video: incolla un link di condivisione pubblica di Nextcloud e il video viene
  riprodotto direttamente da Nextcloud, per chiunque apra la pagina, pagine pubbliche comprese, con qualsiasi server
  Nextcloud. Con il plugin Nextcloud attivo, il suo pulsante in un blocco video vuoto sceglie un video e lo copia nella
  pagina. Per i plugin, `registerFileSource` riceve ora `accept` («video/» in un blocco video).
- Un'app Android per i Googlebook (Intel e Arm), pubblicata con gli installer per Windows, macOS e Linux: si collega
  ai server Nootion come l'app desktop, ne ricorda diversi e riapre l'ultimo.
- La finestra delle novità mostrata dopo un aggiornamento è ora nella tua lingua (italiano, francese, tedesco o
  spagnolo), non più solo in inglese. Le versioni precedenti mai tradotte restano in inglese.
- Il mio account › Diagnostica: gli ultimi 20 avvii dell'app su questo dispositivo (aperta, ricaricata, tornata dopo
  essere stata scaricata in background), con la pagina mostrata e l'ultimo gesto subito prima. Resta solo sul
  dispositivo; un pulsante la copia per allegarla a una segnalazione di bug.

### Fixed

- Telefoni: tirare per aggiornare non ricarica più l'app quando un dito scende un po' toccando la parte alta della
  barra laterale o di una pagina (#95).
- App desktop per macOS: le conferme (eliminare una colonna, una vista, righe, un commento…) si aprono ora in una
  finestra di dialogo dell'app. La finestra di macOS non mostrava alcun dialogo e lo considerava un «Annulla», così
  l'azione non avveniva mai (#103).

## [5.0.1] - 2026-12-14

### Fixed

- Grafo su telefoni e tablet: due dita zoomano il grafo e un dito lo sposta, senza che si ingrandisca tutta la pagina
  (Firefox su Android, app installata compresa). Sollevare un dito durante lo zoom continua lo spostamento, e uno zoom
  non apre più la pagina sotto il dito (#96).
- Barra laterale sui telefoni: toccare una pagina o un preferito non ricarica più a volte tutta l'app invece di
  aprirlo (Firefox su Android, app installata compresa). Sugli schermi touch le righe non si trascinano più, e un link
  dell'app lasciato dove nulla lo accetta non viene più aperto dal browser. I preferiti si ordinano lì con frecce su e
  giù. Le pagine si spostano sempre dal loro menu «…» (#95).
- Database sui telefoni: la riga delle schede di vista e la barra degli strumenti non allargano più la pagina, che
  scorreva di lato; ognuna scorre nella propria striscia (#94).
