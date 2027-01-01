# Registro delle modifiche (italiano)

Traduzione delle note di versione di [CHANGELOG.md](../CHANGELOG.md), mostrata nella finestra «Novità di Nootion» dopo un
aggiornamento. Una versione assente da questo file viene mostrata in inglese.

## [6.5.0] - 2027-01-01

### Added

- Le schede delle viste di un database possono mostrare un altro database: il «+» dopo le schede apre una griglia di
  layout, poi *Altra fonte di dati*, per aggiungere una scheda che mostra un database esistente dello spazio, o uno
  nuovo creato accanto. Su una scheda del genere, la griglia crea viste del database che mostra, indicato in cima al
  menu. La scheda ha il suo layout, la sua icona, i suoi filtri e ordinamenti; le sue righe e colonne sono quelle
  dell'altro database, modificate con i permessi che si hanno lì. Chi non può aprire quel database non vede la scheda,
  che si nasconde anche mentre quel database è nel cestino e sui link pubblici che non lo pubblicano. L'API REST
  (`sourceId`, `newSource`) e gli strumenti MCP (`dataSource`) lo fanno anche loro.
- Gli assistenti collegati via MCP possono aggiungere file a una pagina (#153): lo strumento `attach_file` carica
  un'immagine, uno screenshot, un PDF, un suono o qualsiasi documento, in base64 o come URL `data:`, e lo mostra alla
  fine della pagina (un'immagine, un lettore o un blocco file), oppure lo carica soltanto e restituisce il Markdown per
  collocarlo altrove. Vale il limite di caricamento del server, e le connessioni in sola lettura non hanno lo strumento.
- Gli assistenti collegati via MCP possono annullare i propri errori (#154): `list_trash` e `restore_page` riportano
  una pagina, un database o una riga messi nel cestino, con le loro sottopagine; `list_page_history` elenca le versioni
  di una pagina, `read_page` ne legge una precedente con il suo `versionId`, e `restore_page_version` la ripristina. Il
  contenuto attuale viene prima salvato nella cronologia, e la versione ripristinata porta il nome dell'agente. Tramite
  l'API REST, i token possono elencare il cestino di uno spazio (`GET /api/workspaces/:id/trash`), e la lettura di una
  versione la fornisce anche in Markdown.
- Gli assistenti collegati via MCP possono partecipare a una revisione con i commenti (#154): `list_comments` legge le
  discussioni di una pagina, `add_comment` commenta una pagina o risponde in una discussione, e `resolve_comment` ne
  risolve una, cosa che gli agenti fanno solo su richiesta, perché un'osservazione non sparisca prima che tu abbia
  controllato la modifica. Un commento scritto o una discussione risolta con un token mostra *via Claude* (il nome del
  token) accanto al nome della persona, nell'app e tramite l'API (`agent`, `resolvedByAgent`).
- Gli assistenti collegati via MCP possono rimodellare un database, non solo riempirlo (#155): `add_column` aggiunge una
  colonna (con opzioni, descrizione, formula o prefisso), `update_column` ne rinomina una, ne cambia la descrizione o
  la formula, e aggiunge, rinomina o ricolora opzioni mantenendo le altre e le celle che le usano; `create_view`,
  `update_view` e `delete_view` gestiscono le viste con filtri, ordinamenti, raggruppamento e colonne nascoste, indicati
  per nome di colonne e opzioni, e `get_database` ora mostra queste impostazioni. `duplicate_row` copia una riga subito
  dopo di essa, `move_database_row` riordina le righe e `add_database_row` accetta la riga dopo cui mettere quella
  nuova. Un database bloccato mantiene colonne e viste.
- Gli assistenti collegati via MCP possono eliminare una colonna (`delete_column`), cambiarne il tipo o togliere
  opzioni (`update_column`), il che può cancellare valori per sempre (#155). Lo strumento prima rifiuta e dice quante
  celle verrebbero svuotate o convertite, e gli agenti devono chiederti prima di richiamarlo con `confirm: true`; una
  colonna senza valori viene eliminata subito. Tramite l'API REST, `PATCH` e
  `DELETE /api/databases/:id/properties/:propId` accettano una prova che dice lo stesso senza cambiare nulla.
- Sul telefono, le celle aprono le loro scelte in un pannello che sale dal basso dello schermo (#157): le celle di
  selezione, selezione multipla, stato, persona e relazione mostrano un elenco a tutta larghezza con righe grandi,
  senza aprire prima la tastiera. Un tocco sceglie un'opzione singola e chiude il pannello; Fatto chiude una selezione
  multipla. La ricerca compare solo da 9 opzioni, e una riga «Nuova opzione» ne crea una. Le relazioni tengono la
  ricerca in vista, senza focus. Le celle di data e di file si aprono nello stesso pannello, con righe e pulsanti
  grandi, e il selettore di date del telefono si apre solo quando si tocca una data. Su computer e tablet non cambia
  nulla.
- Database: una colonna di file può dare a ogni riga la sua copertina (#164). Spunta *Usa come copertina* nel menu
  della colonna, e la prima immagine della cella di ogni riga diventa la copertina della sua pagina, della sua scheda
  nella galleria e della sua pagina pubblica; i PDF e gli altri file vengono saltati. La copertina segue la colonna
  ogni volta che l'immagine cambia. Una riga la cui cella non ha immagini mantiene la copertina messa sulla sua pagina
  (o, in una galleria, la prima immagine del suo contenuto), e togliere la spunta riporta tutte le copertine messe a
  mano. Al massimo una colonna di file ha l'opzione.
- Database: un modello di riga si può applicare a righe già esistenti (#165), per esempio righe importate da altri
  strumenti. Una riga vuota propone i modelli del suo database sotto le sue proprietà, quello predefinito per primo;
  una riga con contenuto li trova nel menu della sua pagina o nel menu della riga, e il contenuto del modello va dopo
  il suo, senza togliere nulla. Più righe spuntate possono ricevere un modello insieme dalla barra di selezione. Il
  modello riempie solo le celle vuote: valori, titoli, icone e copertine già impostati vengono mantenuti. Le righe
  bloccate e quelle in sola lettura vengono saltate.
- Le scorciatoie da tastiera dell'app si possono cambiare (Il mio account › Scorciatoie): ricerca e comandi (Ctrl+K),
  mostrare o nascondere la barra laterale (Ctrl+\\), la nota di oggi (Ctrl+Alt+J) e l'annotazione rapida (Ctrl+Alt+N).
  Fai clic su una scorciatoia e premi i nuovi tasti, Canc la toglie, e la freccia rimette quella predefinita. Sono
  salvate con l'account, quindi ti seguono su ogni computer, e i menu e i suggerimenti mostrano le tue. Ctrl+P può
  sostituire Ctrl+K, come in altri strumenti; le scorciatoie dell'editor (Ctrl+B, Ctrl+Z…) non si possono usare.
- La ricerca trova una frase esatta tra virgolette dritte: `"torta di mele"` trova solo le pagine in cui queste parole
  si susseguono, in quest'ordine, mentre `torta mele` trova ancora ogni pagina con entrambe le parole. Una virgoletta
  lasciata aperta mentre si scrive cerca già la frase; funzionano anche le virgolette tipografiche e « ». Vale anche
  per la ricerca dei mini-siti.
- I Preferiti, gli spazi e «Condiviso con me» nella barra laterale si chiudono e si aprono con un clic sul loro nome, e
  restano così su questo dispositivo.
- Database: le schede delle viste si trascinano in un nuovo posto, e ogni vista può avere la sua icona (un'emoji,
  un'icona della libreria o una caricata), scelta accanto al suo nome nel menu della scheda, che ha anche *Sposta a
  sinistra* e *Sposta a destra*. Tramite l'API, `PUT /api/databases/:id/views/order` mette le viste in un nuovo ordine.
- Database: un clic su Filtra o Ordina nasconde la barra dei filtri e degli ordinamenti sotto le schede, e la mostra di
  nuovo, senza disattivarli; i pulsanti restano blu finché si applicano. Gli ordinamenti della vista compaiono come
  etichetta in quella barra.
- Il mio account › Lingua › **Valuta predefinita**: le colonne di valuta che crei partono in quella valuta, invece che
  in euro. Le colonne di valuta offrono 25 valute.
- Un quarto livello di titoli, *Titolo molto piccolo*: dal menu «/», `####` seguito da uno spazio, Ctrl+Alt+4, o il
  menu «Trasforma in» di un blocco, anche come titolo a scomparsa di livello 4. Il Markdown e l'HTML importati
  (importazioni da altri strumenti, API, MCP) mantengono i loro titoli di quarto livello, che diventavano di livello 3,
  e quelli più profondi diventano di livello 4.
- Più blocchi selezionati si possono trasformare insieme: il menu della loro maniglia offre ora «Trasforma in», per
  testo, titoli, elenchi, citazioni, riquadri in evidenza o codice, in un unico passo che Ctrl+Z annulla. Trasformati in
  elenco, diventano le voci di un unico elenco; ognuno mantiene il suo colore e i suoi link, e restano selezionati.
- Un database in una pagina si può trasformare in una tabella semplice, dal menu del suo blocco (**Trasforma in
  tabella semplice**): una riga di intestazione con i nomi delle colonne, poi una riga per ogni riga del database con
  il testo delle sue celle, nell'ordine e con le colonne della vista mostrata. Viene confermato prima, perché viste,
  filtri, tipi di colonna e il contenuto della pagina di ogni riga non vengono portati, e il database va nel cestino,
  da cui si può ripristinare. Anche una vista collegata diventa una tabella, ma lascia il suo database dov'è.

### Changed

- Sul telefono, una riga di database si apre come pagina invece che in un pannello laterale che copriva tutto lo
  schermo con meno di quanto ha la pagina (#156). Un link copiato su un computer con `?peek=` apre anch'esso la pagina
  della riga, con il database dietro, così tornando indietro si ritorna lì.

### Fixed

- Trasformare una colonna di testo in una colonna di data non cancella più le date che non sapeva leggere (#163). Le
  date scritte per esteso, come le esportano altri strumenti («18 ottobre 2018», «October 18, 2018 3:00 PM»), vengono
  capite nelle cinque lingue dell'interfaccia, con giorno della settimana, ora o fine di un periodo; «03/15/2026» si
  legge con il mese per primo quando le date della colonna si possono leggere solo così. Senza anno non si inventa
  nulla. Prima di ogni cambio di tipo, la conferma dice ora quanti valori, su quanti, non si possono convertire e
  verrebbero cancellati. I fogli di calcolo importati come database leggono le date allo stesso modo.
- L'icona di una colonna di valuta segue la sua valuta ($, £, ¥…) invece di mostrare sempre €.
- Un testo evidenziato su più righe non torna più a una sola riga quando si fa clic sulla maniglia (⋮⋮) di una di
  esse: i blocchi che copre vengono selezionati, e il menu agisce su tutti.
- Il pannello laterale, dove una riga di database si apre accanto alla sua pagina, torna anche dove l'avevi lasciato
  (#131): andando indietro o avanti, da una riga all'altra, dopo un ricaricamento e cambiando scheda nella barra delle
  schede. Tornava in cima. Una riga aperta dal suo database parte sempre dalla cima.
- Un blocco trascinato può arrivare in cima o in fondo a una pagina lunga: la pagina scorre quando il puntatore si
  avvicina al suo bordo superiore o inferiore, più veloce quanto più è vicino, e con la rotella del mouse dove il
  browser lo consente.
- Blocchi di codice: *A capo automatico* mostra la sua etichetta nella barra del blocco, la barra di scorrimento
  orizzontale di un blocco lungo compare finché il mouse è sopra il codice, e selezionare oltre il bordo sinistro o
  destro lo fa scorrere.

## [6.4.0] - 2026-12-27

### Added

- Database: l'azione **Modifica** della barra di selezione cambia anche le colonne di relazione e di persona su tutte le
  righe selezionate: aggiungere righe collegate o persone a quelle di ogni riga, toglierne, sostituirle o svuotarle;
  una relazione bidirezionale si aggiorna dall'altro lato (#150).
- Il mio account › Aspetto › **Creare le pagine a larghezza intera**: le pagine, i database, le righe, le note della
  posta in arrivo e le note del giorno che crei partono a larghezza intera, invece di attivare Larghezza intera pagina
  dopo pagina (#146). Ogni pagina può sempre cambiarlo dal suo menu.
- Assistenti collegati via MCP: lo strumento `whoami` dice per conto di quale utente agisce la connessione (id, nome,
  ruolo) e cosa può raggiungere, per inserirsi in una colonna Persona o filtrare una ricerca per autore (#147).
  `update_page` cambia anche la larghezza intera, il carattere e la descrizione di un database, e gli strumenti di
  scrittura accettano il JSON dell'editor (`content`) per ciò che il Markdown non sa esprimere; `read_page` lo
  restituisce con `format: "json"`.
- API: l'elenco delle pagine di uno spazio riporta `fullWidth`, `locked`, `font` e `description` di ogni pagina, e una
  nuova riga accetta `content` (il JSON dell'editor) oltre a `markdown`.

### Fixed

- App desktop su macOS: lo spazio su questo computer si apre all'avvio invece di mostrare
  `{"error":"not_found","message":"Not found"}` (#151).
- Il Markdown inviato tramite l'API e gli strumenti MCP conserva i blocchi in evidenza (`> [!note]`, o una citazione che
  inizia con un emoji), i blocchi espandibili `<details>`, l'`==evidenziato==` e il `<u>sottolineato</u>`, come già
  faceva l'importazione dei file: una pagina esportata in Markdown e rimandata conserva il suo aspetto (#145).
- MCP: `read_page` mostra i valori di qualsiasi riga; in un database di oltre 1000 righe, quelle dopo le prime mille
  sembravano pagine qualsiasi (#148).

## [6.3.1] - 2026-12-25

### Fixed

- Aprire una pagina non elimina più i blocchi che l'app non conosce. Una finestra aperta prima di installare (o
  aggiornare) un plugin ne rimuoveva i blocchi dalla pagina per tutti appena la mostrava; ora ricarica i plugin e li
  mostra. I blocchi di un plugin disinstallato vengono conservati come segnaposto invece di essere eliminati, e i
  blocchi di una versione più recente di Nootion lasciano la pagina in sola lettura finché non viene ricaricata. Lo
  stesso nei blocchi sincronizzati.
- Trascinare un blocco evidenziato, un blocco citazione o un elenco a scomparsa dalla maniglia della sua prima riga
  sposta l'intero blocco. Quella riga usciva da sola dal blocco, come testo semplice: il blocco evidenziato allora
  spariva, e il titolo di un elenco a scomparsa lasciava dietro di sé un elenco a scomparsa senza titolo.
- Spostare fuori l'unico blocco di una colonna elimina la colonna rimasta vuota; se resta una sola colonna, i suoi
  blocchi prendono il posto delle colonne, come già faceva Backspace in una colonna vuota.
- La ricerca del menu **Trasforma in** trova ogni tipo di blocco anche con il suo nome inglese e altre parole, come il
  menu «/» («callout» trova il blocco evidenziato), e ignora gli accenti.
- Telefoni: le schede della vista tabella si possono selezionare (#143). Una pressione prolungata spunta una scheda, poi
  un tocco spunta o toglie la spunta alle altre invece di aprirle, e la barra di selezione (modifica, seleziona tutto,
  elimina) appare sopra.

## [6.3.0] - 2026-12-24

### Added

- Blocchi sotto un blocco di testo (#139): Tab mette un blocco qualsiasi sotto il blocco di testo sopra, Maiusc+Tab lo
  riporta fuori, per scrivere appunti come una scaletta. Il genitore sembra testo normale e porta con sé i suoi figli
  quando viene spostato, copiato o eliminato; trasformare un figlio in un altro tipo di blocco (codice, titolo, elenco)
  lo lascia sotto il genitore. La freccia a sinistra di un genitore (o Ctrl+Invio al suo interno) ripiega i figli; come
  per i blocchi espandibili, ogni dispositivo lo ricorda senza cambiare la pagina per gli altri. Le pagine importate da
  altri strumenti conservano i blocchi rientrati.
- Modificare più righe insieme (#133): le righe spuntate in una vista hanno un'azione **Modifica**, per dare a tutte lo
  stesso valore di una colonna. Caselle, selezioni e stati vengono impostati, le selezioni multiple possono aggiungere,
  togliere o sostituire opzioni, e tutte possono essere svuotate. Le automazioni girano per ogni riga.
- Selezionare anche le schede nelle viste bacheca, galleria, elenco, calendario e cronologia (#134): una casella al
  passaggio del mouse, una pressione lunga sui touch screen o Maiusc+clic, con la stessa barra di selezione delle
  tabelle (modifica, seleziona tutto, elimina, Esc per annullare).
- Automazioni su una pagina (#132): una pagina che non è un database, come la posta in arrivo, ha le sue automazioni (⋯
  › Automazioni) con l'attivatore «Viene aggiunta una pagina sotto questa»: creata lì, catturata nella posta in arrivo
  (nota rapida, condivisione verso l'app, API, assistente) o spostata lì. Sulla posta in arrivo, invia ogni nota
  catturata a un altro servizio appena arriva (n8n, Zapier, Home Assistant…). `{{page.content}}` fornisce il contenuto
  della pagina in Markdown, e un webhook senza corpo lo invia anche.
- Webhook firmati: una casella **Firma la richiesta** nel passaggio webhook aggiunge le intestazioni [Standard
  Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`). Gli
  amministratori creano, sostituiscono o rimuovono il segreto di firma in Amministrazione › Sicurezza; è conservato
  cifrato e non compare mai in un pulsante. Un passaggio che chiede una firma fallisce quando il server non ha un
  segreto, invece di inviare una richiesta non firmata.
- Colonne delle tabelle, dal loro menu: **Blocca fino a questa colonna** tiene visibili le prime colonne quando la
  tabella scorre di lato, **Inserisci a sinistra / a destra** aggiunge una colonna accanto, e **Duplica proprietà** la
  copia con impostazioni e valori (la copia di una relazione bidirezionale è unidirezionale). **Manda a capo il
  contenuto** mostra tutto il contenuto di una colonna su più righe. Blocco e a capo si impostano per vista.
- Descrizioni delle proprietà: la ⓘ accanto al nome di una proprietà dice a cosa serve; la descrizione compare al
  passaggio del mouse sull'intestazione della colonna e sulla proprietà nella pagina di una riga.
- I riquadri accettano qualsiasi icona: un clic sull'icona apre il selettore delle icone di pagina, con emoji, immagini
  caricate sul server, una nuova scheda **Icone** con circa 300 icone a tratto sobrie nel colore del testo del riquadro,
  o nessuna icona.
- Barre di scorrimento sottili, arrotondate e nei colori del tema, visibili quando il mouse è su ciò che scorre. Il mio
  account › Aspetto › Barre di scorrimento offre «Al passaggio del mouse» (predefinito), «Sempre visibili» o «Nascoste».
  Telefoni e tablet mantengono le loro.
- Lasciando il mouse su un link si vede dove porta: l'indirizzo di un link web, o la pagina (icona, titolo e pagine
  superiori) di un link a una pagina, con un pulsante per copiare l'indirizzo e, su una pagina modificabile, uno per
  modificare il link.

### Changed

- L'intestazione della pagina resta in alto durante lo scorrimento (#135), anche sul computer: il percorso e i pulsanti
  della pagina non se ne vanno più con il contenuto.
- Le colonne casella sono larghe solo quanto la loro casella (#136), con solo l'icona nell'intestazione (il nome compare
  al passaggio del mouse) e caselle centrate. Le colonne con una larghezza già impostata la mantengono.
- I link prendono il colore del testo intorno, con una sottolineatura morbida, invece del blu acceso; i link alle pagine
  sottolineano solo il titolo.
- Attività e il suo widget della home elencano solo le attività previste: quelle con una data, una ripetizione o una
  menzione a te (o a uno dei tuoi gruppi). Una riga dice quante caselle sono lasciate fuori, e l'opzione **Tutte le
  caselle**, ricordata sul dispositivo, le mostra di nuovo tutte. `GET /api/tasks?planned=1` fa lo stesso per gli
  script.
- Riordinare le opzioni di una selezione o di uno stato: le maniglie sono sempre visibili, e l'opzione sollevata segue
  il puntatore mentre le altre si spostano, come le colonne delle tabelle. Un'opzione di stato può essere posata
  all'inizio o alla fine di qualsiasi categoria, anche vuota.
- La barra degli strumenti delle viste può mostrare solo le icone (togliere la spunta a «Mostra il nome degli strumenti»
  nel menu ⋯ della vista), e il pulsante «N nascoste» dell'intestazione di una tabella può essere tolto e poi rimesso
  dal menu Proprietà della vista.
- Un'app rimasta aperta durante l'aggiornamento del server (una scheda del browser, l'app desktop o Android) non può più
  modificare le pagine: chiede di essere ricaricata. Il suo editor più vecchio avrebbe eliminato i tipi di blocco che
  non conosce ancora. L'app desktop e il server con cui si sincronizza devono ora essere entrambi aggiornati: il più
  vecchio viene rifiutato, con un messaggio che dice quale.

### Fixed

- Aprire una pagina con centinaia di blocchi di codice non blocca più l'editor (#137): ogni linguaggio viene caricato
  una sola volta per tutta la pagina, e un linguaggio che non si può scaricare (offline) non viene più richiesto
  all'infinito.
- La ricerca nel testo trova le parole di elenchi annidati, citazioni, celle di tabella e riquadri (#138): il loro testo
  era incollato a quello dei blocchi che contengono («Start» + «0001» dava «Start0001»). Le pagine esistenti vengono
  reindicizzate in background dopo l'aggiornamento.
- App Android: un server della rete locale (un NAS su 192.168.1.20:3000, per esempio) non rispondeva più su Android 17,
  anche se il browser del telefono lo raggiungeva. Android 17 chiede ora alle app il permesso Dispositivi nelle
  vicinanze (rete locale): l'app lo chiede al primo avvio.
- Indietro e Avanti (#131), ricaricare l'app o cambiare scheda nella barra delle schede mostrano una pagina dove l'avevi
  lasciata. Tornava in cima, o scorsa come la pagina che si lasciava. I link aprono sempre le pagine in cima.
- Il titolo di una pagina non perde più lettere con una connessione lenta: la risposta a un salvataggio precedente
  rimetteva il vecchio titolo sopra ciò che era stato digitato nel frattempo. Anche il titolo di una riga cambiato poco
  prima di chiudere il suo pannello laterale viene salvato.
- Chiudere una riga aperta accanto alla pagina non lascia più un passaggio nella cronologia: una sola pressione di
  Indietro lascia la pagina, invece di due.
- La barra laterale ricorda quali pagine sono espanse dopo un ricaricamento, e si espande fino alla pagina aperta da un
  link o dalla ricerca.
- Indietro e Avanti chiudono la finestra aperta sopra la pagina (ricerca, visualizzatore di immagini o PDF, conferma…),
  che restava sulla pagina successiva. Una nota rapida già iniziata resta aperta.
- Tornando su una pagina, si ritrovano le parole digitate nella ricerca delle sue viste di database. Una nuova visita
  riparte senza.

### Security

- I moduli pubblici dei pulsanti eseguono solo i passaggi approvati. Un modulo agisce con i permessi della persona che
  ha creato il suo link; il link conserva ora un'impronta dei passaggi e delle domande approvati. Se qualcun altro li
  cambia, il modulo viene sospeso («Questo modulo non esiste o non è più aperto») finché una persona non riapprova i
  passaggi dalle impostazioni del pulsante; agisce allora con i permessi di quella persona. Salvare il proprio pulsante
  ne approva i passaggi, quindi per te non cambia nulla. Le impostazioni del link indicano con i permessi di chi vengono
  eseguite le risposte. Solo quella persona può togliere la password o la data di fine senza riapprovare i passaggi, e
  gli ospiti non possono più creare, approvare né eliminare il link pubblico di un modulo. I link esistenti approvano i
  passaggi attuali del loro pulsante al primo avvio dopo l'aggiornamento.
- Le pagine pubbliche e la galleria di modelli del server mostrano un blocco sincronizzato di un'altra pagina solo se
  tutte le persone che possono modificare la pagina pubblicata possono leggerlo. Altrimenti al suo posto compare «Nessun
  accesso a questo contenuto».
- Un invito non funziona più se il suo autore ha perso il diritto di crearlo (accesso alla pagina tolto, account
  disattivato, ruolo di amministratore tolto). Gli inviti in sospeso di un account disattivato o declassato vengono
  eliminati.
- Duplicare una riga, o crearla da un modello di riga, conserva i suoi collegamenti di relazione bidirezionale solo
  verso i database che puoi modificare.
- Un modello ricorrente o un'automazione non copia più un modello in una pagina che alcuni dei suoi editor non possono
  modificare: si ferma e li nomina, e una tale ricorrenza non può essere salvata.
- Nella modifica in tempo reale, una menzione è sempre attribuita a chi l'ha scritta, e non si può più impostare un
  promemoria per qualcun altro.
- Si consiglia di aggiornare.

## [6.2.0] - 2026-12-22

### Added

- Tastiera come in un foglio di calcolo nelle tabelle (#125): le frecce passano da una cella all'altra (Ctrl/Cmd +
  freccia fino al bordo), Inizio e Fine lungo la riga, Invio o F2 modifica, Invio salva ed Esc annulla senza lasciare la
  cella. Digitare una lettera inizia a modificare la cella con essa, o cerca tra le opzioni di una cella di selezione,
  selezione multipla o stato. Spazio o Invio spunta una casella e preme un pulsante. La tabella è un unico punto di
  tabulazione: Tab avanza lungo la riga e poi passa alla successiva.
- Riempire le celle trascinando: una piccola maniglia blu in basso a destra di una cella copia il suo valore nelle celle
  su cui viene trascinata, in su o in giù lungo la colonna, come in un foglio di calcolo. Le celle da riempire sono
  evidenziate da un bordo, Esc annulla. Ogni colonna in cui si può scrivere ne ha una; quelle calcolate no.
- Cercare in una vista (#126): una lente nella barra degli strumenti di ogni vista di database filtra le righe mentre si
  digita, oltre ai filtri e all'ordinamento della vista, in ogni disposizione e sul telefono. Cerca nel titolo, nelle
  colonne di testo, URL, e-mail e telefono e nei nomi delle opzioni scelte; ogni parola deve essere trovata, senza
  badare a maiuscole e accenti. La ricerca non viene salvata nella vista.
- Riordinare le opzioni di una colonna di selezione, selezione multipla o stato (#123): frecce su e giù e una maniglia
  nelle impostazioni della colonna, e sul computer una maniglia su ogni opzione del menu di una cella. Il nuovo ordine
  vale ovunque (menu delle celle, gruppi della bacheca, filtri) e le celle conservano la loro opzione. Un'opzione di
  stato trascinata in un'altra categoria vi passa.

- App Android: un pulsante **Cambia server**, nella barra laterale, nella pagina di accesso e nella palette dei comandi,
  riporta all'elenco dei server. Prima lo faceva solo il tasto indietro del sistema. La scelta del server dell'app
  Android ora parla solo di server.

### Changed

- Spostare una colonna di una tabella è fluido: l'intera colonna si solleva e segue il puntatore, le altre si scostano
  per mostrare dove verrà posata, e al rilascio scivola al suo posto. La tabella scorre vicino ai bordi ed Esc rimette
  la colonna al suo posto. Niente si muove quando il sistema chiede di ridurre le animazioni. Ora una colonna può anche
  essere posata all'ultimo posto.
- Menu delle celle di selezione, selezione multipla e stato (#122): le opzioni già scelte sono in cima, le frecce
  scorrono le opzioni fino a «Crea», e Invio spunta quella evidenziata o crea quanto digitato. Il campo di ricerca non
  usa più il correttore né la correzione automatica.
- Il campo di ricerca del menu di una cella resta vicino alla cella quando il menu si apre sopra, nelle ultime righe
  (#124).
- L'amministrazione ha una pagina per sezione (#121), ognuna con il suo indirizzo (`/admin/sso`, `/admin/backups`…) da
  salvare nei preferiti o inviare. `/admin` si apre sugli utenti, e i vecchi link (`/admin#sso`) portano alla nuova
  pagina.

### Fixed

- App Android: la pagina non finisce più sotto la barra di stato né sotto la barra di navigazione (#127). Da Android 15,
  l'intestazione stava sotto l'ora e il fondo delle pagine sotto i pulsanti di navigazione.
- Visualizzatore di immagini sugli schermi touch: pizzicare un'immagine lontano dal centro tiene il punto pizzicato tra
  le dita, invece di far scivolare via l'immagine (#120).

### Security

- Diversi controlli di accesso del server sono stati rafforzati, riguardo agli ospiti e ai token API, alla
  sincronizzazione dell'app desktop, alla modifica in tempo reale, alla prima installazione e al single sign-on.
  L'aggiornamento è consigliato.
- Il single sign-on trova e crea gli account solo a partire dal claim `email`, non più dai nomi di accesso come
  `preferred_username` o `upn`. Un provider che non invia `email` continua a far accedere gli account già collegati, ma
  non ne crea più di nuovi.
- Un'app collegata (un assistente IA, per esempio) che non fa nulla per 90 giorni deve essere autorizzata di nuovo.

## [6.1.0] - 2026-12-18

### Added

- Rinominare un PDF dalla sua anteprima (#112): una matita accanto al nome, nel blocco e a schermo intero, rinomina il
  file (il nome con cui si scarica) e il titolo dei blocchi che lo mostrano, in tutte le pagine che puoi modificare. Un
  blocco con un titolo proprio lo mantiene. Invio salva, Esc annulla; un nome vuoto viene rifiutato e l'estensione
  resta.
- Eliminare i file allegati (#115): **Elimina file** nel menu di un blocco immagine, video, audio, PDF o file, e un
  pulsante accanto a ogni file di una cella File, tolgono il file dal server insieme al blocco (o dalla cella), dopo una
  conferma. È rifiutato finché un'altra pagina, una copertina, un modello… mostra ancora il file: il messaggio dice dove.
  I file che niente mostra più (blocchi eliminati, celle svuotate, immagini rilasciate prima di essere posizionate)
  vengono eliminati da soli dopo 7 giorni, a meno che una versione precedente di una pagina li mostri ancora.
- Blocco audio (#116): `/audio`, o un suono caricato, rilasciato o incollato in una pagina, si ascolta nella pagina con
  riproduci/pausa, barra di avanzamento, durata, volume, un pulsante di velocità (da 1× a 2×) e un pulsante per
  scaricarlo. MP3, M4A, WAV, OGG, Opus, AAC e FLAC. I suoni già presenti in blocchi file si ascoltano anche lì, e le
  importazioni da altri strumenti, i tag `<audio>` e i suoni collegati da soli sulla loro riga diventano blocchi audio.

### Fixed

- Telefoni e tablet: toccare un link in una pagina modificabile lo apre (#110), come un clic sul computer (una pagina
  del sito nell'app, un altro sito in una nuova scheda, un file allegato nel suo visualizzatore). Prima il tocco metteva
  il cursore nel link e apriva la tastiera. Una pressione prolungata mette ancora il cursore per modificare il link.
- Visualizzatore di immagini su schermi touch (#108): due dita ingrandiscono l'immagine (fino a 6×) e non più l'intera
  pagina, un dito la sposta quando è ingrandita, un doppio tocco ingrandisce quel punto o torna indietro, e uno
  scorrimento verso il basso chiude il visualizzatore. Toccare un'immagine la apre (in una pagina modificabile, un primo
  tocco la seleziona e un secondo la apre).
- Le immagini si aprono a schermo intero anche nelle pagine bloccate (#109): un clic poteva non aprire nulla.
- Anteprima PDF sul telefono (#114): due dita ingrandiscono le pagine (dal 50 % al 300 %) attorno al punto pizzicato, e i
  pulsanti di zoom − e + sono mostrati sugli schermi piccoli.
- Aprire un PDF o un'immagine a schermo intero toglie il cursore dalla pagina (#111): la tastiera del telefono non resta
  più sopra l'anteprima, e ciò che si digita non modifica più la pagina dietro (anche in Safari, Firefox e nell'app
  macOS).
- I link ai file allegati (`/api/attachments/…`) si aprono come il blocco del file (#113): un PDF nel visualizzatore,
  un'immagine nel visualizzatore di immagini, gli altri file vengono scaricati. Prima riportavano l'app alla home e
  rompevano il tasto Indietro (soprattutto nell'app installata), o aprivano la pagina di accesso del browser dall'app
  desktop.
- L'icona caricata di una pagina è di nuovo allineata al testo in un link a quella pagina (#106).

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
