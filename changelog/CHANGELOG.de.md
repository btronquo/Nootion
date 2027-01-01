# Änderungsprotokoll (Deutsch)

Übersetzung der Versionshinweise aus [CHANGELOG.md](../CHANGELOG.md), angezeigt im Fenster „Neu in Nootion“ nach einem
Update. Eine Version, die hier fehlt, wird auf Englisch angezeigt.

## [6.5.0] - 2027-01-01

### Added

- Die Ansichts-Tabs einer Datenbank können eine andere Datenbank zeigen: Das „+“ hinter den Tabs öffnet ein Raster von
  Layouts, dann *Andere Datenquelle*, um einen Tab hinzuzufügen, der eine vorhandene Datenbank des Bereichs zeigt, oder
  eine neue, die daneben angelegt wird. Auf einem solchen Tab erstellt das Raster Ansichten der gezeigten Datenbank,
  die oben im Menü genannt wird. Der Tab hat sein eigenes Layout, Symbol, eigene Filter und Sortierungen; seine Zeilen
  und Spalten sind die der anderen Datenbank und werden mit den Rechten bearbeitet, die man dort hat. Wer diese
  Datenbank nicht öffnen kann, sieht den Tab nicht; er verschwindet auch, solange die Datenbank im Papierkorb liegt,
  und auf öffentlichen Links, die sie nicht veröffentlichen. Die REST-API (`sourceId`, `newSource`) und die MCP-Tools
  (`dataSource`) können das auch.
- Über MCP verbundene Assistenten können einer Seite Dateien hinzufügen (#153): Das Tool `attach_file` lädt ein Bild,
  einen Screenshot, ein PDF, eine Tondatei oder ein beliebiges Dokument hoch, in Base64 oder als `data:`-URL, und zeigt
  es am Ende der Seite (als Bild, Player oder Dateiblock), oder lädt es nur hoch und gibt das Markdown zurück, um es
  anderswo zu platzieren. Die Upload-Grenze des Servers gilt, und schreibgeschützte Verbindungen erhalten das Tool
  nicht.
- Über MCP verbundene Assistenten können ihre Fehler rückgängig machen (#154): `list_trash` und `restore_page` holen
  eine Seite, Datenbank oder Zeile mit ihren Unterseiten aus dem Papierkorb zurück; `list_page_history` listet die
  Versionen einer Seite, `read_page` liest eine frühere mit ihrer `versionId`, und `restore_page_version` stellt sie
  wieder her. Der aktuelle Inhalt wird zuerst im Verlauf gesichert, und die wiederhergestellte Version trägt den Namen
  des Agenten. Über die REST-API können Tokens den Papierkorb eines Bereichs auflisten
  (`GET /api/workspaces/:id/trash`), und das Lesen einer Version liefert sie auch als Markdown.
- Über MCP verbundene Assistenten können sich mit Kommentaren an einer Durchsicht beteiligen (#154): `list_comments`
  liest die Threads einer Seite, `add_comment` kommentiert eine Seite oder antwortet in einem Thread, und
  `resolve_comment` löst einen auf, was Agenten nur auf Wunsch tun sollen, damit eine Anmerkung nicht verschwindet,
  bevor Sie die Änderung geprüft haben. Ein mit einem Token geschriebener Kommentar oder aufgelöster Thread zeigt
  *via Claude* (den Namen des Tokens) neben dem Namen der Person, in der App und über die API (`agent`,
  `resolvedByAgent`).
- Über MCP verbundene Assistenten können eine Datenbank umbauen, nicht nur füllen (#155): `add_column` fügt eine Spalte
  hinzu (mit Optionen, Beschreibung, Formel oder Präfix), `update_column` benennt eine um, ändert ihre Beschreibung oder
  Formel und fügt Optionen hinzu, benennt sie um oder färbt sie neu, wobei die anderen und die Zellen, die sie nutzen,
  erhalten bleiben; `create_view`, `update_view` und `delete_view` verwalten Ansichten mit Filtern, Sortierungen,
  Gruppierung und ausgeblendeten Spalten, angegeben über Spalten- und Optionsnamen, und `get_database` zeigt diese
  Einstellungen jetzt an. `duplicate_row` kopiert eine Zeile direkt dahinter, `move_database_row` ordnet Zeilen neu,
  und `add_database_row` nimmt die Zeile an, hinter die die neue kommt. Eine gesperrte Datenbank behält ihre Spalten
  und Ansichten.
- Über MCP verbundene Assistenten können eine Spalte löschen (`delete_column`), ihren Typ ändern oder Optionen
  entfernen (`update_column`), was Werte endgültig löschen kann (#155). Das Tool lehnt zuerst ab und sagt, wie viele
  Zellen geleert oder umgewandelt würden, und Agenten sollen Sie fragen, bevor sie es mit `confirm: true` erneut
  aufrufen; eine Spalte ohne Werte wird sofort gelöscht. Über die REST-API nehmen `PATCH` und
  `DELETE /api/databases/:id/properties/:propId` einen Probelauf an, der dasselbe sagt, ohne etwas zu ändern.
- Auf dem Telefon öffnen Zellen ihre Auswahl in einem Blatt, das vom unteren Bildschirmrand aufsteigt (#157): Auswahl-,
  Mehrfachauswahl-, Status-, Personen- und Relationszellen zeigen eine Liste in voller Breite mit großen Zeilen, ohne
  zuerst die Tastatur zu öffnen. Ein Tippen wählt eine Einzelauswahl und schließt das Blatt; Fertig schließt eine
  Mehrfachauswahl. Die Suche erscheint erst ab 9 Optionen, und eine Zeile „Neue Option“ legt eine an. Relationen
  behalten ihre Suche im Blick, ohne Fokus. Datums- und Dateizellen öffnen sich im selben Blatt, mit großen Zeilen und
  Schaltflächen, und die Datumsauswahl des Telefons öffnet sich erst, wenn ein Datum angetippt wird. Auf Computern und
  Tablets bleibt alles wie bisher.
- Datenbanken: Eine Dateispalte kann jeder Zeile ihr Titelbild geben (#164). Haken Sie *Als Titelbild verwenden* im
  Menü der Spalte an, und das erste Bild in der Zelle jeder Zeile wird zum Titelbild ihrer Seite, ihrer Galeriekarte
  und ihrer öffentlichen Seite; PDFs und andere Dateien werden übersprungen. Das Titelbild folgt der Spalte, sobald
  sich das Bild ändert. Eine Zeile ohne Bild in der Zelle behält das auf ihrer Seite gesetzte Titelbild (oder, in einer
  Galerie, das erste Bild ihres Inhalts), und das Abwählen der Option bringt alle von Hand gesetzten Titelbilder
  zurück. Höchstens eine Dateispalte trägt die Option.
- Datenbanken: Eine Zeilenvorlage lässt sich auf bereits vorhandene Zeilen anwenden (#165), etwa aus anderen Tools
  importierte Zeilen. Eine leere Zeile bietet die Vorlagen ihrer Datenbank unter ihren Eigenschaften an, die
  Standardvorlage zuerst; eine Zeile mit Inhalt findet sie im Menü ihrer Seite oder im Zeilenmenü, und der Inhalt der
  Vorlage kommt hinter ihren eigenen, ohne etwas zu entfernen. Mehrere angehakte Zeilen können über die Auswahlleiste
  auf einmal eine Vorlage erhalten. Die Vorlage füllt nur leere Zellen: bereits gesetzte Werte, Titel, Symbole und
  Titelbilder bleiben erhalten. Gesperrte und nur lesbare Zeilen werden übersprungen.
- Die Tastenkürzel der App lassen sich ändern (Mein Konto › Tastenkürzel): Suche und Befehle (Strg+K), Seitenleiste
  ein- und ausblenden (Strg+\\), die Notiz von heute (Strg+Alt+J) und die Schnellerfassung (Strg+Alt+N). Klicken Sie auf
  ein Kürzel und drücken Sie die neuen Tasten, Entf entfernt es, und der Pfeil stellt den Standard wieder her. Sie
  werden mit dem Konto gespeichert, folgen Ihnen also auf jeden Computer, und Menüs und Tipps zeigen Ihre eigenen.
  Strg+P kann Strg+K ersetzen, wie in anderen Tools; die Kürzel des Editors (Strg+B, Strg+Z…) können nicht belegt
  werden.
- Die Suche findet einen genauen Ausdruck in geraden Anführungszeichen: `"Apfel Kuchen"` findet nur Seiten, auf denen
  diese Wörter in dieser Reihenfolge aufeinander folgen, während `Apfel Kuchen` weiterhin jede Seite mit beiden Wörtern
  findet. Ein beim Tippen offen gelassenes Anführungszeichen sucht schon den Ausdruck; typografische und « »
  Anführungszeichen funktionieren auch. Das gilt auch für die Suche der Mini-Sites.
- Die Favoriten, die Bereiche und „Mit mir geteilt“ in der Seitenleiste klappen mit einem Klick auf ihren Namen zu und
  auf und bleiben auf diesem Gerät so.
- Datenbanken: Ansichts-Tabs lassen sich an eine neue Stelle ziehen, und jede Ansicht kann ihr eigenes Symbol haben
  (ein Emoji, ein Symbol aus der Bibliothek oder ein hochgeladenes), gewählt neben ihrem Namen im Menü des Tabs, das
  auch *Nach links verschieben* und *Nach rechts verschieben* bietet. Über die API bringt
  `PUT /api/databases/:id/views/order` die Ansichten in eine neue Reihenfolge.
- Datenbanken: Ein Klick auf Filter oder Sortieren blendet die Leiste der Filter und Sortierungen unter den Tabs aus
  und wieder ein, ohne sie abzuschalten; die Schaltflächen bleiben blau, solange sie gelten. Die Sortierungen der
  Ansicht erscheinen als Chip in dieser Leiste.
- Mein Konto › Sprache › **Standardwährung**: Die Währungsspalten, die Sie anlegen, starten in dieser Währung statt in
  Euro. Währungsspalten bieten 25 Währungen.
- Eine vierte Überschriftenebene, *Sehr kleine Überschrift*: über das „/“-Menü, `####` gefolgt von einem Leerzeichen,
  Strg+Alt+4 oder das Menü „Umwandeln in“ eines Blocks, auch als aufklappbare Überschrift 4. Importiertes Markdown und
  HTML (Importe aus anderen Tools, API, MCP) behält seine Überschriften der vierten Ebene, die bisher zu Ebene 3
  wurden, und tiefere werden zu Ebene 4.
- Mehrere ausgewählte Blöcke lassen sich auf einmal umwandeln: Das Menü ihres Griffs bietet jetzt „Umwandeln in“, für
  Text, Überschriften, Listen, Zitate, Hinweisblöcke oder Code, in einem Schritt, den Strg+Z rückgängig macht. Zu einer
  Liste gemacht, werden sie die Einträge einer einzigen Liste; jeder behält seine Farbe und seine Links, und sie
  bleiben ausgewählt.
- Eine Datenbank in einer Seite lässt sich in eine einfache Tabelle umwandeln, über das Menü ihres Blocks (**In
  einfache Tabelle umwandeln**): eine Kopfzeile mit den Spaltennamen, dann eine Zeile pro Datenbankzeile mit dem Text
  ihrer Zellen, in der Reihenfolge und mit den Spalten der angezeigten Ansicht. Es wird zuerst bestätigt, da Ansichten,
  Filter, Spaltentypen und der Inhalt der Seite jeder Zeile nicht mitkommen, und die Datenbank wandert in den
  Papierkorb, aus dem sie wiederhergestellt werden kann. Eine verknüpfte Ansicht wird auch zur Tabelle, lässt ihre
  Datenbank aber, wo sie ist.

### Changed

- Auf dem Telefon öffnet sich eine Datenbankzeile als eigene Seite statt in einem Seitenbereich, der den ganzen
  Bildschirm bedeckte und weniger bot als die Seite (#156). Ein auf dem Computer kopierter Link mit `?peek=` öffnet
  ebenfalls die Seite der Zeile, mit der Datenbank dahinter, sodass Zurück dorthin führt.

### Fixed

- Wird eine Textspalte in eine Datumsspalte umgewandelt, gehen die Daten, die sie nicht lesen konnte, nicht mehr
  verloren (#163). Ausgeschriebene Daten, wie andere Tools sie exportieren („18. Oktober 2018“, „October 18, 2018 3:00
  PM“), werden in den fünf Sprachen der Oberfläche verstanden, mit Wochentag, Uhrzeit oder dem Ende eines Zeitraums;
  „03/15/2026“ wird mit dem Monat zuerst gelesen, wenn sich die Daten der Spalte nur so lesen lassen. Ohne Jahr wird
  nichts erfunden. Vor jeder Typänderung sagt die Bestätigung jetzt, wie viele von wie vielen Werten nicht umgewandelt
  werden können und gelöscht würden. Als Datenbanken importierte Tabellen lesen ihre Daten auf dieselbe Weise.
- Das Symbol einer Währungsspalte folgt ihrer Währung ($, £, ¥…), statt immer € zu zeigen.
- Über mehrere Zeilen markierter Text springt nicht mehr auf eine Zeile zurück, wenn der Griff (⋮⋮) einer davon
  angeklickt wird: Die abgedeckten Blöcke werden ausgewählt, und das Menü wirkt auf alle.
- Der Seitenbereich, in dem sich eine Datenbankzeile neben ihrer Seite öffnet, kehrt auch dorthin zurück, wo Sie ihn
  verlassen haben (#131): beim Zurück- oder Vorwärtsgehen, von einer Zeile zur anderen, nach dem Neuladen und beim
  Wechseln der Tabs in der Tableiste. Er kam oben wieder. Eine aus ihrer Datenbank geöffnete Zeile beginnt weiterhin
  oben.
- Ein gezogener Block kann an den Anfang oder das Ende einer langen Seite: Die Seite scrollt, wenn sich der Zeiger
  ihrem oberen oder unteren Rand nähert, umso schneller, je näher er ist, und mit dem Mausrad, wo der Browser es
  durchlässt.
- Codeblöcke: *Zeilen umbrechen* zeigt seine Beschriftung in der Leiste des Blocks, die waagerechte Bildlaufleiste
  eines langen Blocks erscheint, solange die Maus über dem Code ist, und eine Auswahl über den linken oder rechten Rand
  hinaus scrollt ihn.

## [6.4.0] - 2026-12-27

### Added

- Datenbanken: Die Aktion **Bearbeiten** der Auswahlleiste ändert auch Relations- und Personenspalten in allen
  ausgewählten Zeilen: verknüpfte Zeilen oder Personen zu denen jeder Zeile hinzufügen, welche entfernen, sie ersetzen
  oder leeren; eine beidseitige Relation folgt auf der anderen Seite (#150).
- Mein Konto › Darstellung › **Neue Seiten in voller Breite anlegen**: Seiten, Datenbanken, Datenbankzeilen,
  Posteingangsnotizen und Tagesnotizen, die Sie anlegen, starten in voller Breite, statt Volle Breite Seite für Seite
  einzuschalten (#146). Jede Seite lässt sich weiterhin über ihr Menü umstellen.
- Per MCP verbundene Assistenten: Das Werkzeug `whoami` sagt, in wessen Namen die Verbindung handelt (ID, Name, Rolle)
  und was sie erreicht, um sich in eine Personenspalte einzutragen oder eine Suche nach Autor zu filtern (#147).
  `update_page` ändert auch die volle Breite, die Schrift und die Beschreibung einer Datenbank, und die
  Schreibwerkzeuge nehmen das JSON des Editors (`content`) für das, was Markdown nicht ausdrücken kann; `read_page`
  liefert es mit `format: "json"`.
- API: Die Seitenliste eines Bereichs nennt zu jeder Seite `fullWidth`, `locked`, `font` und `description`, und eine
  neue Datenbankzeile nimmt neben `markdown` auch `content` (das JSON des Editors).

### Fixed

- Desktop-App unter macOS: Der Bereich auf diesem Computer öffnet sich beim Start, statt
  `{"error":"not_found","message":"Not found"}` anzuzeigen (#151).
- Markdown, das über die API und die MCP-Werkzeuge geschickt wird, behält Hervorhebungsblöcke (`> [!note]` oder ein
  Zitat, das mit einem Emoji beginnt), `<details>`-Aufklappblöcke, `==Markierungen==` und `<u>Unterstreichungen</u>`,
  wie es der Import von Dateien schon tat: Eine als Markdown exportierte und zurückgeschickte Seite behält ihr
  Layout (#145).
- MCP: `read_page` zeigt die Werte jeder Datenbankzeile; in einer Datenbank mit mehr als 1000 Zeilen sahen die Zeilen
  nach den ersten tausend wie gewöhnliche Seiten aus (#148).

## [6.3.1] - 2026-12-25

### Fixed

- Das Öffnen einer Seite löscht nie mehr Blöcke, die die App nicht kennt. Ein Fenster, das vor der Installation (oder
  dem Update) eines Plugins geöffnet wurde, entfernte dessen Blöcke für alle von der Seite, sobald es sie anzeigte; es
  lädt die Plugins jetzt neu und zeigt sie an. Blöcke eines deinstallierten Plugins bleiben als Platzhalter erhalten,
  statt gelöscht zu werden, und Blöcke aus einer neueren Nootion-Version lassen die Seite schreibgeschützt, bis sie neu
  geladen wird. Ebenso in synchronisierten Blöcken.
- Ein hervorgehobener Block, ein Zitatblock oder ein aufklappbarer Block, der am Griff seiner ersten Zeile gezogen wird,
  wird als Ganzes verschoben. Diese Zeile verließ den Block bisher allein, als einfacher Text: Der hervorgehobene Block
  verschwand dann, und der Titel eines aufklappbaren Blocks ließ einen aufklappbaren Block ohne Titel zurück.
- Wird der einzige Block aus einer Spalte gezogen, verschwindet die leere Spalte; bleibt nur eine Spalte übrig, nehmen
  ihre Blöcke den Platz der Spalten ein, wie es die Rücktaste in einer leeren Spalte schon tat.
- Die Suche im Blockmenü **Umwandeln in** findet jede Blockart auch über ihren englischen Namen und andere Wörter, wie
  das Menü „/“ („callout“ findet den hervorgehobenen Block), und ignoriert Akzente.
- Smartphones: Die Karten der Tabellenansicht lassen sich auswählen (#143). Langes Drücken markiert eine Karte, danach
  markiert oder entmarkiert ein Tippen weitere, statt sie zu öffnen, und die Auswahlleiste (bearbeiten, alle auswählen,
  löschen) erscheint darüber.

## [6.3.0] - 2026-12-24

### Added

- Blöcke unter einem Textblock (#139): Tab setzt einen beliebigen Block unter den Textblock darüber, Umschalt+Tab holt
  ihn wieder heraus, um Notizen als Gliederung zu schreiben. Der übergeordnete Block sieht aus wie normaler Text und
  nimmt seine untergeordneten Blöcke mit, wenn er verschoben, kopiert oder gelöscht wird; wird ein untergeordneter Block
  in eine andere Art umgewandelt (Code, Überschrift, Liste), bleibt er darunter. Der Pfeil links neben einem
  übergeordneten Block (oder Strg+Enter darin) klappt die untergeordneten zu; wie bei aufklappbaren Blöcken merkt sich
  das jedes Gerät, ohne die Seite für andere zu ändern. Aus anderen Tools importierte Seiten behalten ihre eingerückten
  Blöcke.
- Mehrere Zeilen auf einmal bearbeiten (#133): In einer Ansicht markierte Zeilen bekommen die Aktion **Bearbeiten**, um
  allen denselben Wert einer Spalte zu geben. Kontrollkästchen, Auswahl und Status werden gesetzt, Mehrfachauswahlen
  können Optionen hinzufügen, entfernen oder ersetzen, und alle können geleert werden. Automationen laufen für jede
  Zeile.
- Auch Karten in Board-, Galerie-, Listen-, Kalender- und Zeitleistenansichten auswählen (#134): ein Kästchen beim
  Überfahren, langes Drücken auf Touchscreens oder Umschalt+Klick, mit derselben Auswahlleiste wie in Tabellen
  (bearbeiten, alle auswählen, löschen, Escape zum Aufheben).
- Automationen auf einer Seite (#132): Eine Seite, die keine Datenbank ist, etwa der Posteingang, hat eigene
  Automationen (⋯ › Automationen) mit dem Auslöser „Unter dieser Seite wird eine Seite hinzugefügt“: dort erstellt, in
  den Posteingang erfasst (Schnellnotiz, Teilen an die App, API, Assistent) oder dorthin verschoben. Auf dem Posteingang
  schickt sie jede erfasste Notiz sofort an einen anderen Dienst (n8n, Zapier, Home Assistant…). `{{page.content}}`
  liefert den Inhalt der Seite in Markdown, und ein Webhook ohne Body sendet ihn ebenfalls.
- Signierte Webhooks: Ein Kästchen **Anfrage signieren** im Webhook-Schritt fügt die [Standard
  Webhooks](https://www.standardwebhooks.com)-Header hinzu (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
  Administratoren erstellen, ersetzen oder entfernen das Signaturgeheimnis unter Verwaltung › Sicherheit; es wird
  verschlüsselt gespeichert und erscheint nie in einem Button. Ein Schritt, der eine Signatur verlangt, schlägt fehl,
  wenn der Server kein Geheimnis hat, statt eine unsignierte Anfrage zu senden.
- Tabellenspalten, aus ihrem Menü: **Bis zu dieser Spalte fixieren** hält die ersten Spalten sichtbar, wenn die Tabelle
  seitlich scrollt, **Links / Rechts einfügen** fügt daneben eine Spalte hinzu, und **Eigenschaft duplizieren** kopiert
  sie mit Einstellungen und Werten (die Kopie einer beidseitigen Relation ist einseitig). **Inhalt umbrechen** zeigt den
  ganzen Inhalt einer Spalte auf mehreren Zeilen. Fixieren und Umbrechen gelten je Ansicht.
- Beschreibungen von Eigenschaften: Das ⓘ neben dem Namen einer Eigenschaft sagt, wofür sie da ist; die Beschreibung
  erscheint beim Überfahren der Spaltenüberschrift und der Eigenschaft auf der Seite einer Zeile.
- Hinweisboxen nehmen jedes Symbol: Ein Klick auf das Symbol öffnet die Symbolauswahl der Seiten, mit Emojis, auf den
  Server geladenen Bildern, einem neuen Tab **Symbole** mit rund 300 schlichten Strichsymbolen in der Textfarbe der Box,
  oder ganz ohne Symbol.
- Bildlaufleisten sind schmal, abgerundet und in den Farben des Themas, sichtbar, wenn die Maus über dem steht, was
  scrollt. Mein Konto › Darstellung › Bildlaufleisten bietet „Beim Überfahren“ (Standard), „Immer sichtbar“ oder
  „Ausgeblendet“. Telefone und Tablets behalten ihre eigenen.
- Bleibt die Maus auf einem Link, sieht man, wohin er führt: die Adresse eines Weblinks oder die Seite (Symbol, Titel
  und übergeordnete Seiten) eines Links auf eine Seite, mit einem Button zum Kopieren der Adresse und, auf einer
  bearbeitbaren Seite, einem zum Ändern des Links.

### Changed

- Der Seitenkopf bleibt beim Scrollen oben (#135), auch am Computer: Brotkrumen und Buttons der Seite wandern nicht mehr
  mit dem Inhalt weg.
- Kontrollkästchen-Spalten sind nur so breit wie ihr Kästchen (#136), mit nur dem Symbol in der Überschrift (der Name
  erscheint beim Überfahren) und zentrierten Kästchen. Spalten mit bereits eingestellter Breite behalten sie.
- Links nehmen die Farbe des umgebenden Textes an, mit einer sanften Unterstreichung statt kräftigem Blau; Links auf
  Seiten unterstreichen nur ihren Titel.
- Aufgaben und das zugehörige Widget der Startseite listen nur geplante Aufgaben: solche mit Datum, Wiederholung oder
  einer Erwähnung von Ihnen (oder einer Ihrer Gruppen). Eine Zeile sagt, wie viele Kästchen ausgelassen werden, und die
  Option **Alle Kästchen**, auf dem Gerät gespeichert, zeigt wieder alle. `GET /api/tasks?planned=1` tut dasselbe für
  Skripte.
- Optionen einer Auswahl- oder Statusspalte umsortieren: Die Griffe sind immer sichtbar, und die angehobene Option folgt
  dem Zeiger, während die anderen ausweichen, wie bei Tabellenspalten. Eine Statusoption kann an den Anfang oder das
  Ende jeder Kategorie gelegt werden, auch einer leeren.
- Die Werkzeugleiste der Datenbankansichten kann nur Symbole zeigen („Namen der Werkzeuge anzeigen“ im ⋯-Menü der
  Ansicht abwählen), und der Button „N ausgeblendet“ im Tabellenkopf kann entfernt und über das Menü Eigenschaften der
  Ansicht zurückgeholt werden.
- Eine App, die während des Server-Updates offen blieb (ein Browser-Tab, die Desktop- oder Android-App), kann keine
  Seiten mehr bearbeiten: Sie bittet um ein Neuladen. Ihr älterer Editor hätte die Blockarten gelöscht, die er noch
  nicht kennt. Die Desktop-App und der Server, mit dem sie synchronisiert, müssen jetzt beide aktuell sein: Der ältere
  wird abgelehnt, mit einer Meldung, welcher es ist.

### Fixed

- Eine Seite mit Hunderten von Codeblöcken lässt den Editor beim Öffnen nicht mehr einfrieren (#137): Jede Sprache wird
  einmal für die ganze Seite geladen, und eine Sprache, die nicht heruntergeladen werden kann (offline), wird nicht mehr
  endlos neu angefordert.
- Die Volltextsuche findet Wörter in verschachtelten Listen, Zitaten, Tabellenzellen und Hinweisboxen (#138): Ihr Text
  klebte am Text der Blöcke, die sie enthalten („Start“ + „0001“ ergab „Start0001“). Bestehende Seiten werden nach dem
  Update im Hintergrund neu indexiert.
- Android-App: Ein Server im lokalen Netz (ein NAS unter 192.168.1.20:3000, zum Beispiel) antwortete unter Android 17
  nicht mehr, obwohl der Browser des Telefons ihn erreichte. Android 17 verlangt von Apps jetzt die Berechtigung Geräte
  in der Nähe (lokales Netz): Die App fragt beim ersten Start danach.
- Zurück und Vor (#131), ein Neuladen der App oder ein Wechsel des Tabs in der Tableiste zeigen eine Seite dort, wo man
  sie verlassen hat. Sie kam oben zurück oder so weit gescrollt wie die Seite, die man verließ. Links öffnen Seiten
  weiterhin oben.
- Der Titel einer Seite verliert bei langsamer Verbindung keine Buchstaben mehr: Die Antwort auf ein früheres Speichern
  setzte den alten Titel über das, was inzwischen getippt wurde. Der Titel einer Zeile, der kurz vor dem Schließen ihres
  Seitenbereichs geändert wurde, wird ebenfalls gespeichert.
- Das Schließen einer neben der Seite geöffneten Zeile hinterlässt keinen Schritt mehr im Verlauf: Ein Druck auf Zurück
  verlässt die Seite, statt zwei.
- Die Seitenleiste merkt sich nach einem Neuladen, welche Seiten aufgeklappt sind, und klappt bis zu der Seite auf, die
  über einen Link oder die Suche geöffnet wird.
- Zurück und Vor schließen das über der Seite geöffnete Fenster (Suche, Bild- oder PDF-Ansicht, Bestätigung…), das auf
  der nächsten Seite stehen blieb. Eine begonnene Schnellnotiz bleibt offen.
- Beim Zurückkehren zu einer Seite sind die Suchwörter ihrer Datenbankansichten wieder da. Ein neuer Besuch beginnt ohne
  sie.

### Security

- Öffentliche Formulare von Buttons führen nur noch die freigegebenen Schritte aus. Ein Formular handelt mit den Rechten
  der Person, die seinen Link erstellt hat; der Link speichert jetzt einen Fingerabdruck der freigegebenen Schritte und
  Fragen. Ändert jemand anderes sie, wird das Formular angehalten („Dieses Formular existiert nicht oder ist nicht mehr
  geöffnet“), bis eine Person die Schritte in den Einstellungen des Buttons erneut freigibt; es handelt dann mit ihren
  Rechten. Das Speichern des eigenen Buttons gibt seine Schritte frei, für Sie ändert sich also nichts. Die
  Einstellungen des Links zeigen, mit wessen Rechten die Antworten ausgeführt werden. Nur diese Person kann Passwort
  oder Enddatum entfernen, ohne die Schritte neu freizugeben, und Gäste können den öffentlichen Link eines Formulars
  nicht mehr erstellen, freigeben oder löschen. Bestehende Links geben beim ersten Start nach dem Update die aktuellen
  Schritte ihres Buttons frei.
- Öffentliche Seiten und die Vorlagengalerie des Servers zeigen einen synchronisierten Block aus einer anderen Seite nur
  noch, wenn alle, die die veröffentlichte Seite bearbeiten können, ihn lesen dürfen. Sonst steht „Kein Zugriff auf
  diesen Inhalt“ an seiner Stelle.
- Eine Einladung funktioniert nicht mehr, wenn ihr Urheber das Recht dazu inzwischen verloren hat (Zugriff auf die Seite
  entzogen, Konto deaktiviert, Administratorrolle entzogen). Offene Einladungen eines deaktivierten oder herabgestuften
  Kontos werden gelöscht.
- Das Duplizieren einer Zeile oder das Erstellen aus einer Zeilenvorlage behält ihre beidseitigen Relationen nur zu
  Datenbanken, die Sie bearbeiten dürfen.
- Eine wiederkehrende Vorlage oder eine Automatisierung kopiert keine Vorlage mehr in eine Seite, die einige Bearbeiter
  der Vorlage nicht bearbeiten können: Sie hält an und nennt sie, und eine solche Wiederholung kann nicht gespeichert
  werden.
- Bei der Live-Bearbeitung wird eine Erwähnung immer der Person zugeschrieben, die sie geschrieben hat, und eine
  Erinnerung kann nicht mehr für jemand anderen gesetzt werden.
- Das Update wird empfohlen.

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
