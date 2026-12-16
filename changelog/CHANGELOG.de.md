# Änderungsprotokoll (Deutsch)

Übersetzung der Versionshinweise aus [CHANGELOG.md](../CHANGELOG.md), angezeigt im Fenster „Neu in Nootion“ nach einem
Update. Eine Version, die hier fehlt, wird auf Englisch angezeigt.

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
