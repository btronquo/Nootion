# Änderungsprotokoll (Deutsch)

Übersetzung der Versionshinweise aus [CHANGELOG.md](../CHANGELOG.md), angezeigt im Fenster „Neu in Nootion“ nach einem
Update. Eine Version, die hier fehlt, wird auf Englisch angezeigt.

## [6.2.0] - 2026-12-22

### Added

- Tastatur wie in einer Tabellenkalkulation (#125): Die Pfeiltasten gehen von Zelle zu Zelle (Strg/Cmd + Pfeil bis zum
  Rand), Pos1 und Ende entlang der Zeile, Enter oder F2 bearbeitet, Enter speichert und Escape bricht ab, ohne die Zelle
  zu verlassen. Ein getippter Buchstabe beginnt die Bearbeitung mit ihm oder sucht in den Optionen einer Auswahl-,
  Mehrfachauswahl- oder Statuszelle. Leertaste oder Enter hakt ein Kontrollkästchen ab und drückt einen Button. Die
  Tabelle ist ein einziger Tab-Stopp: Tab geht die Zeile entlang und dann zur nächsten.
- Zellen durch Ziehen ausfüllen: Ein kleiner blauer Griff unten rechts an einer Zelle kopiert ihren Wert in die Zellen,
  über die er gezogen wird, die Spalte hinauf oder hinunter, wie in einer Tabellenkalkulation. Die zu füllenden Zellen
  werden umrandet, Escape bricht ab. Jede Spalte, in die man tippen kann, hat einen; berechnete Spalten nicht.
- In einer Ansicht suchen (#126): Eine Lupe in der Werkzeugleiste jeder Datenbankansicht filtert die Zeilen beim
  Tippen, zusätzlich zu den Filtern und der Sortierung der Ansicht, in jedem Layout und auf dem Handy. Gesucht wird im
  Titel, in Text-, URL-, E-Mail- und Telefonspalten und in den Namen der gewählten Optionen; jedes Wort muss vorkommen,
  Groß- und Kleinschreibung und Akzente zählen nicht. Die Suche wird nicht in der Ansicht gespeichert.
- Optionen einer Auswahl-, Mehrfachauswahl- oder Statusspalte neu ordnen (#123): Pfeile nach oben und unten und ein
  Griff in den Spalteneinstellungen, am Computer auch ein Griff an jeder Option im Menü einer Zelle. Die neue
  Reihenfolge gilt überall (Zellmenüs, Board-Gruppen, Filter), und die Zellen behalten ihre Option. Eine Statusoption,
  die in eine andere Kategorie gezogen wird, wechselt dorthin.

- Android-App: Ein Button **Server wechseln** in der Seitenleiste, auf der Anmeldeseite und in der Befehlspalette führt
  zurück zur Serverliste. Bisher ging das nur mit der Zurück-Taste des Systems. Die Serverauswahl der Android-App
  spricht jetzt nur noch von Servern.

### Changed

- Eine Tabellenspalte verschieben geht flüssig: Die ganze Spalte hebt sich und folgt dem Zeiger, die anderen weichen
  aus, um zu zeigen, wo sie landet, und beim Loslassen gleitet sie an ihren Platz. Die Tabelle scrollt an ihren Rändern
  mit, Escape stellt die Spalte zurück. Nichts bewegt sich, wenn das System weniger Bewegung wünscht. Eine Spalte kann
  jetzt auch an die letzte Stelle gelegt werden.
- Menüs von Auswahl-, Mehrfachauswahl- und Statuszellen (#122): Die bereits gewählten Optionen stehen oben, die
  Pfeiltasten gehen durch die Optionen bis zu „Erstellen“, und Enter hakt die markierte ab oder erstellt das Getippte.
  Das Suchfeld hat keine Rechtschreibprüfung und Autokorrektur mehr.
- Das Suchfeld im Menü einer Zelle bleibt an der Zelle, wenn sich das Menü in den unteren Zeilen über ihr öffnet (#124).
- Die Verwaltung hat eine Seite pro Bereich (#121), jede mit eigener Adresse (`/admin/sso`, `/admin/backups`…) zum
  Merken oder Weitergeben. `/admin` öffnet die Benutzer, alte Links (`/admin#sso`) führen zur neuen Seite.

### Fixed

- Android-App: Die Seite liegt nicht mehr unter der Statusleiste und der Navigationsleiste (#127). Seit Android 15 lag
  die Kopfzeile unter der Uhrzeit und das Seitenende unter den Navigationstasten.
- Bildbetrachter auf Touchscreens: Ein Bild abseits seiner Mitte mit zwei Fingern zu zoomen hält die gezoomte Stelle
  zwischen den Fingern, statt das Bild wegrutschen zu lassen (#120).

### Security

- Mehrere Zugriffsprüfungen des Servers wurden verschärft, rund um Gäste und API-Tokens, die Synchronisierung der
  Desktop-App, die Live-Bearbeitung, die Ersteinrichtung und Single Sign-on. Ein Update wird empfohlen.
- Single Sign-on findet und erstellt Konten nur noch anhand des `email`-Claims, nicht mehr anhand von Anmeldenamen wie
  `preferred_username` oder `upn`. Ein Anbieter ohne `email`-Claim meldet bereits verknüpfte Konten weiter an, erstellt
  aber keine neuen mehr.
- Eine verbundene App (zum Beispiel ein KI-Assistent), die 90 Tage lang nichts tut, muss erneut zugelassen werden.

## [6.1.0] - 2026-12-18

### Added

- Ein PDF in seiner Vorschau umbenennen (#112): Ein Stift neben seinem Namen, im Block und im Vollbild, benennt die
  Datei um (den Namen, unter dem sie heruntergeladen wird) und den Titel der Blöcke, die sie zeigen, in allen Seiten,
  die Sie bearbeiten dürfen. Ein Block mit eigenem Titel behält ihn. Enter speichert, Escape bricht ab; ein leerer Name
  wird abgelehnt, die Dateiendung bleibt.
- Angehängte Dateien löschen (#115): **Datei löschen** im Menü eines Bild-, Video-, Audio-, PDF- oder Datei-Blocks und
  eine Schaltfläche neben jeder Datei einer Dateien-Zelle entfernen die Datei nach einer Bestätigung vom Server,
  zusammen mit dem Block (bzw. aus der Zelle). Das wird abgelehnt, solange eine andere Seite, ein Titelbild, eine
  Vorlage… die Datei noch zeigt: Die Meldung sagt, wo. Dateien, die nichts mehr zeigt (gelöschte Blöcke, geleerte
  Zellen, abgelegte, aber nie platzierte Bilder), werden nach 7 Tagen von selbst gelöscht, außer eine ältere Version
  einer Seite zeigt sie noch.
- Audio-Block (#116): `/audio` oder ein hochgeladener, abgelegter oder eingefügter Ton wird in der Seite abgespielt,
  mit Wiedergabe/Pause, Fortschrittsleiste, Zeit, Lautstärke, einer Geschwindigkeitstaste (1× bis 2×) und einer
  Download-Schaltfläche. MP3, M4A, WAV, OGG, Opus, AAC und FLAC. Töne, die schon in Datei-Blöcken liegen, spielen dort
  ebenfalls; Importe aus anderen Werkzeugen, `<audio>`-Tags und allein auf ihrer Zeile verlinkte Töne werden zu
  Audio-Blöcken.

### Fixed

- Smartphones und Tablets: Ein Tippen auf einen Link in einer bearbeitbaren Seite öffnet ihn (#110), wie ein Klick am
  Computer (eine Seite der Website in der App, eine andere Website in einem neuen Tab, eine angehängte Datei in ihrem
  Betrachter). Vorher setzte das Tippen den Cursor in den Link und öffnete die Tastatur. Langes Drücken setzt weiterhin
  den Cursor, um den Link zu bearbeiten.
- Bildbetrachter auf Touchscreens (#108): Zwei Finger zoomen das Bild (bis 6×) statt der ganzen Seite, ein Finger
  verschiebt es im Zoom, doppeltes Tippen zoomt auf die Stelle oder zurück, und Wischen nach unten schließt den
  Betrachter. Ein Tippen auf ein Bild öffnet es (auf einer bearbeitbaren Seite wählt das erste Tippen es aus, das
  zweite öffnet es).
- Bilder öffnen sich auch auf gesperrten Seiten im Vollbild (#109): Ein Klick konnte nichts öffnen.
- PDF-Vorschau auf dem Smartphone (#114): Zwei Finger zoomen die Seiten (50 % bis 300 %) um die gezoomte Stelle, und die
  Zoom-Schaltflächen − und + werden auf kleinen Bildschirmen angezeigt.
- Ein PDF oder Bild im Vollbild zu öffnen nimmt den Cursor aus der Seite (#111): Die Tastatur des Smartphones bleibt
  nicht mehr über der Vorschau, und Tippen ändert nicht mehr die Seite dahinter (auch in Safari, Firefox und der
  macOS-App).
- Links auf angehängte Dateien (`/api/attachments/…`) öffnen sich wie der Block der Datei (#113): ein PDF im Betrachter,
  ein Bild im Bildbetrachter, andere Dateien werden heruntergeladen. Vorher schickten sie die App zur Startseite und
  machten „Zurück“ unbrauchbar (vor allem in der installierten App) oder öffneten aus der Desktop-App die Anmeldeseite
  des Browsers.
- Ein hochgeladenes Seitensymbol in einem Link auf die Seite steht wieder auf Höhe des Textes (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Docker-Image: Das Image von 6.0.0 wurde nie veröffentlicht, weil sein Build bei der Emulation von arm64 abstürzte.
  Jede Plattform wird jetzt auf einer Maschine ihrer Art gebaut, und 6.0.1 bringt das Image für amd64 und arm64.

## [6.0.0] - 2026-12-16

### Added

- Wert-Block für Dashboards und Kennzahlen (#97): „/value“ zeigt eine Zahl aus einer Datenbank, groß. Entweder eine
  Berechnung über die Zeilen einer Ansicht (Anzahl, Summe, Durchschnitt, Median, Min, Max, % angehakt…, wie in der
  Fußzeile einer Tabelle) oder der Wert einer Eigenschaft einer Zeile (auch Formel oder Rollup). Jede Kachel hat eine
  Beschriftung, ein Symbol, drei Größen, eine Farbe und Farben nach Schwellenwert (z. B. rot unter 0, grün ab 1.000).
  Mit einer Datumsspalte zeichnet sie eine kleine Kurve pro Tag, Woche, Monat, Quartal oder Jahr (auf Wunsch kumuliert,
  für einen Saldo) und die Veränderung zur vorigen Periode, in Grün oder Rot (ein Rückgang kann eine gute Nachricht
  sein). Die Kacheln aktualisieren sich live. Die Demoseite und die Vorlage „Budget“ zeigen einige.
- Die Demoseite („Nootion entdecken“) gibt es jetzt auch auf Deutsch, Spanisch und Italienisch.
- Diagramme: Durchschnitt, Minimum oder Maximum einer Spalte neben der Summe, Datumswerte gruppiert nach Tag, Woche,
  Monat, Quartal oder Jahr, eine kumulierte Summe für Linien und Säulen und ein eigener Titel.
- Eine Seite gleich beim Erstellen benennen (#93): Eine neue Seite öffnet sich mit dem Cursor im Titel, der Text
  markiert, aus der Seitenleiste, der Befehlspalette, der Vorlagengalerie oder einer neuen Datenbankzeile; auch der
  Befehl „/page“ öffnet die Unterseite, die er anlegt. Eine persönliche Einstellung, standardmäßig an, unter Mein
  Konto › Darstellung und in der Einführungstour.
- Datenbankseiten: Eigenschaften einer als Seite geöffneten Zeile ausblenden (#98). Jede Eigenschaft kann auf *Immer
  anzeigen*, *Ausblenden, wenn leer* oder *Immer ausblenden* stehen, über ihren Namen auf der Seite oder das Menü ihrer
  Spalte; ausgeblendete landen unter „N weitere Eigenschaften“. Mein Konto › Darstellung und die Einführungstour
  wählen, wie Eigenschaften erscheinen (sichtbar, eingeklappt oder ausgeblendet), und die Seite einer Zeile kann über
  ihr ⋯-Menü für alle wählen. Öffentliche Seiten folgen denselben Einstellungen.
- Datenbanken: Das Menü „Eigenschaften“ jeder Ansicht fügt eine Eigenschaft hinzu und öffnet die Einstellungen jeder
  Eigenschaft (umbenennen, Typ, Optionen, löschen). Auf Telefonen, wo eine Tabelle als Karten ohne Kopfzeile erscheint,
  ging das bisher gar nicht.
- Blöcke in eine Unterseite ziehen: Ein Block oder mehrere markierte Blöcke, an ihrem Griff auf den Link einer
  Unterseite (oder einer beliebigen Seite) gezogen, wandern ans Ende dieser Seite. Strg+Z holt sie zurück. Eine Seite,
  die sie nicht aufnehmen kann (keine Bearbeitungsrechte, gesperrt, eine Datenbank), lässt sie an ihrem Platz und
  sagt, warum.
- Nextcloud-Videos im Video-Block: Einen öffentlichen Nextcloud-Freigabelink einfügen, und das Video wird direkt aus
  Nextcloud abgespielt, für alle, die die Seite öffnen, auch auf öffentlichen Seiten, mit jedem Nextcloud-Server. Mit
  aktiviertem Nextcloud-Plugin wählt dessen Schaltfläche in einem leeren Video-Block ein Video aus und kopiert es in
  die Seite. Für Plugins: `registerFileSource` erhält jetzt `accept` („video/“ in einem Video-Block).
- Eine Android-App für Googlebooks (Intel und Arm), veröffentlicht mit den Installern für Windows, macOS und Linux:
  Sie verbindet sich wie die Desktop-App mit Nootion-Servern, merkt sich mehrere und öffnet den letzten wieder.
- Das Fenster mit den Neuigkeiten nach einem Update erscheint jetzt in Ihrer Sprache (Deutsch, Französisch, Spanisch oder
  Italienisch), nicht mehr nur auf Englisch. Ältere, nie übersetzte Versionen bleiben auf Englisch.
- Mein Konto › Diagnose: die letzten 20 Starts der App auf diesem Gerät (geöffnet, neu geladen, zurück nach dem
  Entladen im Hintergrund), mit der angezeigten Seite und der letzten Geste davor. Bleibt nur auf dem Gerät; eine
  Schaltfläche kopiert die Liste, um sie einem Fehlerbericht beizufügen.

### Fixed

- Telefone: „Zum Aktualisieren ziehen“ lädt die App nicht mehr neu, wenn ein Finger beim Tippen oben in der
  Seitenleiste oder auf einer Seite leicht nach unten rutscht (#95).
- macOS-Desktop-App: Bestätigungen (eine Spalte, eine Ansicht, Zeilen, einen Kommentar löschen…) öffnen sich jetzt in
  einem eigenen Dialog der App. Das macOS-Fenster zeigte gar keinen Dialog an und wertete das als „Abbrechen“, sodass
  die Aktion nie ausgeführt wurde (#103).

## [5.0.1] - 2026-12-14

### Fixed

- Graph auf Telefonen und Tablets: Zwei Finger zoomen den Graphen, ein Finger verschiebt ihn, ohne dass die ganze
  Seite zoomt (Firefox auf Android, auch als installierte App). Wird beim Zoomen ein Finger angehoben, geht das
  Verschieben weiter, und ein Zoom öffnet nicht mehr die Seite unter dem Finger (#96).
- Seitenleiste auf Telefonen: Das Antippen einer Seite oder eines Favoriten lädt nicht mehr manchmal die ganze App neu,
  statt sie zu öffnen (Firefox auf Android, auch als installierte App). Auf Touchscreens werden die Zeilen nicht mehr
  gezogen, und ein App-Link, der dort losgelassen wird, wo ihn nichts annimmt, wird nicht mehr vom Browser geöffnet.
  Favoriten werden dort mit Pfeilen nach oben und unten sortiert. Seiten werden weiterhin über ihr „…“-Menü verschoben
  (#95).
- Datenbanken auf Telefonen: Die Reihe der Ansichts-Tabs und die Werkzeugleiste verbreitern die Seite nicht mehr, die
  sonst seitlich scrollte; jede scrollt in ihrem eigenen Streifen (#94).
