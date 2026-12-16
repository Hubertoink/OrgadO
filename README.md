# OrgadO

OrgadO ist eine lokal nutzbare Windows- und Web-App für die Organisationsplanung. Hier lässt sich ein Organigramm erstellen, als Variante kopieren und mit dem Ist-Stand vergleichen. Zu jeder Einheit können Aufgaben, Sozialraum, Zielgruppen und fachliche Zuständigkeiten erfasst werden.

## Ziel

OrgadO soll Teams helfen, die Folgen einer Umorganisation gemeinsam zu beurteilen. Welche Aufgaben wechseln das Sachgebiet? Wer ist künftig für eine Einrichtung zuständig? Die Vergleichsansicht stellt die Änderungen für jede betroffene Einheit gegenüber. Offene Fragen lassen sich direkt bei der jeweiligen Variante festhalten.

## Beispiel Jugendförderung

Wie könnten aus neun Sachgebieten acht werden? Das mitgelieferte Beispiel zeigt zwei Wege. Die Namen, Aufgaben und Zuordnungen sind Platzhalter.

| Entwurf | Was ändert sich? | Offene Frage |
| --- | --- | --- |
| Variante 1 | Das Sachgebiet „Medien & Projekte“ entfällt. Die Medienpädagogik wechselt zum Querschnitt, der Campus Neckarstadt-West zum Sachgebiet West. | Reicht die Leitungszeit im Westen auch für den Campus? |
| Variante 2 | Nord und Nordost erhalten eine gemeinsame Leitung. | Wie bleibt die Leitung in beiden Sozialräumen präsent? |

## Start

- **Windows x64** lade die Setup-EXE aus dem [aktuellen GitHub-Release](https://github.com/Hubertoink/OrgadO/releases/latest) herunter. Schließe eine laufende Version und starte den Installationsassistenten. Danach öffnest du OrgadO im Startmenü. Die App enthält die Laufzeit. Der Installer ist nicht digital signiert, deshalb kann Windows einen unbekannten Herausgeber anzeigen.
- **Als Web-App** startest du OrgadO im Projektverzeichnis mit `npm start` und öffnest [OrgadO im Browser](http://127.0.0.1:4178/). Dafür reicht Node.js. Die fertige App liegt bereits im Repository. Der Server lauscht nur auf diesem Rechner. Nach dem ersten vollständigen Laden kann die App auch offline starten, wenn der Browser Service Worker und lokalen Speicher zulässt.
- **Zur Installation** wählst du in unterstützten Browsern **Projekt → OrgadO installieren** oder die Installationsfunktion des Browsers.
- **Als Einzeldatei** kannst du [OrgadO.html](OrgadO.html) direkt per Doppelklick öffnen. Dafür brauchst du weder Node.js noch einen Server.

Für eine eigene Planung wählst du **Projekt → Leeres Projekt**. Mit dem **+** neben den Varianten kopierst du den gesamten aktiven Stand. Über **Vergleich** kannst du die Änderungen gegenüber dem Ist-Stand oder einer anderen Variante prüfen.

Rechtsklick auf **Ist-Stand** oder einen Variantenreiter öffnet das Ringmenü für genau diesen Stand. Auf Touchscreens lange drücken, mit der Tastatur **Umschalt+F10** verwenden. Damit lassen sich auch inaktive Stände duplizieren, Varianten bearbeiten oder löschen und die Notiz des Ist-Stands ändern. Bei vielen Varianten blättert das Mausrad über der Leiste durch die Reiter.

**Ist-Stand → Zurücksetzen** entfernt nach Bestätigung die Inhalte des Ist-Stands bis auf den Abteilungsnamen. Die anderen Varianten bleiben erhalten. Mit **Strg+Z** kannst du das Zurücksetzen in derselben Sitzung rückgängig machen.

## Updates unter Windows

Ab Version 0.5.0 sucht die installierte Windows-App beim Start auf GitHub nach einer neuen stabilen Version. Dazu werden keine Projektdaten oder Chats übertragen. Ein grüner Hinweis bei **Projekt** zeigt an, dass ein Update verfügbar ist. Unter **Projekt → Nach Updates suchen** kannst du die Suche auch manuell starten und die automatische Prüfung ausschalten.

1. Wähle **Projekt → Update verfügbar → Herunterladen**. Während des Downloads kannst du weiterarbeiten.
2. Wähle **Installieren und neu starten**, wenn es gerade passt. Über **Später** kommst du zurück ins Projekt. Normales Schließen der App startet keine Installation.
3. OrgadO prüft den Installer vor dem Start anhand der SHA-512-Prüfsumme aus dem Release. Nach dem Neustart öffnet sich der lokal gesicherte Arbeitsstand.

Bei älteren Versionen musst du den neuen Installer einmal selbst ausführen. Die portable Ausgabe und die Web-App verwenden diesen Windows-Updater nicht.

## Arbeiten auf der Fläche

Das Organigramm lässt sich bis direkt unter die Hauptnavigation verschieben. Zwischen Projekttitel und Variantenreitern kannst du Karten anklicken und ziehen. **Einpassen** berücksichtigt den Platz, den Titel, Sachgebietszahlen und Varianten tatsächlich belegen.

| Aktion | Bedienung |
| --- | --- |
| Freie Einheit anlegen | **Einheit hinzufügen** wählen. Über das Ringmenü auf einer freien Stelle kannst du den Ort vorgeben. |
| Direkt unterordnen | Das **+** an einer Karte fügt dort eine Untereinheit hinzu. |
| Bearbeiten | Karte anklicken oder antippen. Ein Klick oder Tipp außerhalb des Editors verwirft ungespeicherte Eingaben. |
| Personen und Leitung | Öffne die Einheit und wähle **Personen und Leitung → + Person**. Erfasse Name, Funktion und optional die HTTPS-Quelle. Die erste Leitungsrolle oder die erste eingetragene Person erscheint auf der Karte. Weitere Personen sind im Editor sichtbar. |
| Stabsstelle oder Referat anlegen | Im Feld **Typ** den gewünschten Eintrag wählen. Die Karte zeigt den Typ mit einem eigenen Symbol und dem optionalen Kürzel. |
| Stabsstelle seitlich anzeigen | Eine Stabsstelle direkt an die Abteilungsleitung ziehen. Sie erscheint links am Verbindungsstrang oberhalb der Sachgebiete. Unter **Position unter der Abteilungsleitung** kannst du sie auch in die Reihe der Sachgebiete setzen. Die Zuordnung bleibt dabei erhalten. |
| Kartenfarbe wählen | Im Ringmenü **Kartenfarbe** wählen und einen der zwölf Farbtöne antippen. Die Auswahl gilt sofort für diese Einheit im aktiven Stand. Im Editor wird sie erst mit **Speichern** übernommen. **Standardfarbe** stellt die automatische Farbwahl anhand von Typ und Ausrichtung wieder her. |
| Reihenfolge ändern | Auf derselben Ebene zum Rand einer Nachbarkarte ziehen. Die grüne Linie zeigt an, wo beim Loslassen eingefügt wird. Alle Untereinheiten bleiben zugeordnet. Mit der Tastatur eine Karte fokussieren und **Alt + Pfeiltaste** drücken. |
| Andocken | Die Karte auf eine andere Einheit ziehen und bei grüner Markierung loslassen. Die Untereinheiten ziehen mit. |
| Lösen | Auf freier Fläche ablegen oder im Ringmenü **Lösen** wählen. Die gestrichelte Umrandung kennzeichnet einen freien Zweig. Über **… frei** unten springst du zum nächsten freien Zweig. |
| Kopieren | Wähle im Ringmenü **Kopieren** oder drücke **Strg+C** auf der fokussierten Karte. Bei untergeordneten Einheiten wählst du **Nur diese Einheit** oder **Ganzer Zweig**. Eine einzelne Karte ohne Untereinheiten wird direkt kopiert. |
| Zweig per Ziehen kopieren | Mit **Strg** oder **⌘** ziehen. Für eine Kopie in einem anderen Stand die Karte direkt auf dessen Reiter ziehen. Bestehende Einheiten bleiben erhalten. |
| Ringmenü | Rechtsklick oder etwa eine halbe Sekunde lang drücken. Mit der Tastatur eine Karte fokussieren und **Umschalt+F10** drücken. **Kopieren** und **Einfügen** funktionieren auch nach einem Variantenwechsel. |
| Ansicht | Das Mausrad gedrückt halten und ziehen, auch über einer Karte oder einem Pluszeichen. Auf freier Fläche geht das auch mit der linken Maustaste. Per Zwei-Finger-Geste, **Strg** + Mausrad oder den Zoomtasten skalieren. |
| Abbrechen und korrigieren | **Esc** bricht das Ziehen ab oder schließt das Menü. **Strg+Z** macht die letzte Änderung rückgängig, **Strg+Y** wiederholt sie. |

Die Abteilung bleibt der feste Ausgangspunkt des Organigramms. Bei Platzkonflikten verschiebt OrgadO freie Zweige so, dass sich die Karten nicht überdecken. Die Option für reduzierte Bewegung im Betriebssystem wird berücksichtigt.

### Zweige sperren

Bewege den Mauszeiger über eine Karte und klicke oben rechts auf das offene Schloss. Das geschlossene Schloss bleibt am Anfang des gesperrten Zweigs sichtbar. Auf Touchgeräten kannst du im Ringmenü **Sperren** wählen oder im Editor **Zweig sperren** aktivieren und speichern.

Die Sperre schützt die Einheit und alle Untereinheiten vor Änderungen, Löschen, Verschieben und dem Andocken weiterer Einheiten. Auch übergeordnete Zweige lassen sich dann nicht mehr verschieben. Andere Zweige kannst du weiter bearbeiten. Die automatische Anordnung auf der Fläche bleibt flexibel. Zum Entsperren klicke auf das geschlossene Schloss. Eigene Sperren weiter unten im Zweig bleiben bestehen.

Sperren werden mit dem jeweiligen Stand gespeichert und in neue Varianten übernommen. Der KI-Assistent erhält sie im Projektkontext. OrgadO prüft auch früher erstellte Entwürfe vor der Übernahme und weist Vorschläge zurück, die eine Sperre verletzen.

### Aufgaben direkt vergleichen

Klicke unten links auf das Dokumentsymbol einer Karte. Öffne weitere Aufgabenkarten zum Vergleichen. Die Karten liegen über dem Organigramm, du kannst weiter zoomen und die Ansicht verschieben. Ein erneuter Klick auf das Dokument oder das Kreuz schließt die Aufgabenkarte.

Klicke ins Textfeld und speichere mit dem Diskettensymbol oder **Strg + S**. Die Änderung gilt im aktuellen Stand und lässt sich rückgängig machen. In gesperrten Zweigen kannst du die Aufgaben lesen. Ein orange markiertes Dokument enthält ungespeicherte Änderungen. Diese bleiben beim Zuklappen und beim Wechsel der Variante im Arbeitsspeicher. Speichere sie vor einem Projektwechsel oder vor dem Schließen der App.

### Eine Einheit in mehreren Ständen bearbeiten

Im Editor ist unter **Bearbeitet wird** zunächst der aktuelle Stand ausgewählt. Markiere weitere Stände einzeln oder wähle **Alle verfügbaren**. Eine ausgegraute Zeile bedeutet, dass die Einheit in diesem Stand fehlt. OrgadO erkennt sie an ihrer internen Kennung. Ein abweichender Name steht unter dem Namen der Variante.

Nur geänderte Felder werden übertragen. Wenn du etwa die VK änderst, bleiben die abweichenden Namen und Zuordnungen der Varianten erhalten. Die Personenliste gilt dabei als ein Feld. Bei einer ungültigen Zuordnung zeigt OrgadO den betroffenen Stand an und wartet auf eine Korrektur. **Rückgängig** nimmt den gesamten Speichervorgang zurück. Hinzufügen und Löschen gelten nur für den aktuellen Stand.

## Stellenanteile (VK)

Im Editor jeder Organisationseinheit kannst du unter **Eigene Stellenanteile (VK)** eine Zahl mit Komma oder Punkt und bis zu vier Nachkommastellen eintragen. 1 VK entspricht einer Vollzeitstelle. Ein leeres Feld bedeutet, dass der Wert unbekannt ist. Eine ausdrücklich eingetragene Null erscheint als 0 VK.

Jede Einheit addiert ihre eigenen VK zu den Summen ihrer direkt untergeordneten Einheiten. Zum Beispiel ergeben 0,5 VK für die Sachgebietsleitung und 1,25 sowie 0,75 VK in zwei Einrichtungen zusammen 2,5 VK für das Sachgebiet. Die Abteilung übernimmt diese 2,5 VK genau einmal. Bereits auf Einrichtungen verteilte Stellenanteile dürfen nicht zusätzlich als eigene VK im Sachgebiet stehen.

- **Σ** kennzeichnet eine Summe mit Anteilen aus Untereinheiten. Bei fehlenden Einträgen ist die Summe ein Zwischenstand. Öffne eine Karte, um den eigenen Anteil und die Summe der Untereinheiten zu prüfen.
- Der Schalter **VK** neben dem Zoom blendet die Anzeigen auf den Karten ein oder aus. Die Einstellung wird im Projekt gespeichert und gilt auch für SVG und Druck.
- Freie Zweige haben eine eigene Summe. Beim Andocken, Verschieben oder Lösen werden die Summen neu berechnet. Seitliche Stabsstellen zählen zu ihrer übergeordneten Einheit.
- Der Variantenvergleich zeigt veränderte Eigenanteile und Summen. Der Assistent erhält im vollständigen Kontext beide Werte und kann Stellenanteile in Entwürfen vorschlagen. Bei älteren Projekten bleiben VK-Angaben im Freitext unverändert.

## KI-Assistent

Über **KI-Assistent → Lokaler Strukturcheck** erhältst du ohne Internet und Schlüssel eine Übersicht über freie Zweige, Leitungsspannen und fehlende Aufgabenbeschreibungen.

Für den Chat öffnest du die EXE oder die Web-App mit `npm start`. Wähle **KI-Assistent → KI einrichten**, gib deinen OpenAI-API-Schlüssel ein und wähle **Prüfen und verbinden**. Voreingestellt ist **GPT-6.2 Sol**. Du kannst auch **GPT-6.2 Astra** und **GPT-6.3 Astra** auswählen. Der Modellzugriff hängt vom verwendeten API-Konto ab. Der Chat und die Websuche können Kosten verursachen.

Nach der Einrichtung schreibst du direkt in den Chat. Der Assistent entscheidet je nach Auftrag, ob er antwortet, im Web recherchiert oder eine Variante vorschlägt. Du kannst im Chat Grenzen vorgeben, etwa „Nur erklären“ oder „Ohne Websuche“. Für eine verbindliche Einschränkung der Datenübertragung nutze die Einstellungen **vor dem Senden**.

- „Vergleiche die Leitungsspannen in allen Varianten.“ Der Assistent kann die Stände anhand der Projektdaten vergleichen.
- „Wer leitet aktuell die Jugendförderung und die Sachgebiete in Mannheim?“ Bei einer Webrecherche zeigt der Chat die verfügbaren Quellen als Links. Prüfe Veröffentlichungsdatum und Funktion vor der Übernahme einer Besetzung.
- „Entwirf eine Variante mit acht Sachgebieten und begründe die Zuordnung der Einrichtungen.“ Die Vorschau zeigt die vorgeschlagenen Änderungen am aktiven Stand. Du kannst im Chat nachbessern lassen. **Als neue Variante übernehmen** erzeugt eine Kopie und erhält die bisherigen Stände.
- „Passe in Variante 4 die Aufgaben und die Ausrichtung an.“ Öffne zuerst Variante 4. In der Vorschau kannst du die bisherigen Aufgaben aufklappen. **In „Variante 4“ übernehmen** ändert die angezeigten Einheiten und erhält den Namen und die Notiz der Variante. Mit **Rückgängig** kannst du die gesamte Übernahme zurücknehmen. Für den Ist-Stand und bei einem Import steht nur die Kopie zur Verfügung.

**Automatisch · Gesamtes Projekt** übermittelt bei jeder Chatnachricht den aktuellen Stand und alle weiteren Varianten einschließlich Zuordnungen, Aufgaben, fachlicher Profile, Notizen, Personen, Funktionen und Quellen an OpenAI. Die Anfrage enthält bis zu sieben vorherige Frage-Antwort-Paare und berücksichtigt bisherige Vorschläge. Der lokale Strukturcheck übermittelt nichts.

Klappe **Automatisch** auf, um die Websuche auszuschalten, die Analysetiefe zu ändern (Standard **Gründlich**) oder den Kontext auf **Aktueller Stand**, **Aktuelle Struktur** oder **Nur Chat** zu begrenzen. **Nur Chat** schließt Variantenentwürfe aus. Du kannst Personenfelder separat ausschließen. Namen in Freitexten wie Notizen und Nachrichten werden dabei nicht gefiltert. Ein Wechsel des Kontexts oder der Personenfreigabe beginnt ein neues Gespräch, damit der bisherige Verlauf bei einer Einschränkung nicht erneut gesendet wird. Prüfe vor dem Senden, welche Daten du teilen darfst.

### Verbindung und Einstellungen

Die Windows-App verwendet für die KI eine eigene Electron-Sitzung und standardmäßig die Proxy-Einstellungen von Windows. Das gilt auch für bereits gespeicherte Verbindungen. Der separate Node.js-Webstarter verwendet weiterhin seine eigene Netzwerkverbindung.

Bei Verbindungsproblemen öffne **KI-Assistent → Einstellungen → Netzwerk und Proxy → Netzwerk testen**. Der Test fragt die Modellliste bei `api.openai.com` ohne API-Schlüssel, Chat oder Projektdaten ab. Die erwartete Antwort auf eine Anfrage ohne Schlüssel bestätigt die Erreichbarkeit. Prüfe danach mit **Prüfen und verbinden** den Modellzugriff. Der Test zeigt die von Windows ermittelte Route. `DIRECT` bedeutet, dass dafür kein Proxy vorgesehen ist.

Falls die IT eine feste Proxy-Adresse vorgegeben hat, wähle **Firmenproxy manuell eintragen**. HTTP, HTTPS, SOCKS4 und SOCKS5 sind möglich. Trage keine Anmeldedaten ein. Die Zertifikatsprüfung bleibt aktiv. Bei einer Sperre oder Zertifikatsfehlern kann die IT die Freigabe und Zertifikatskette für `api.openai.com` prüfen. Projekte, SVG-Exporte und KI-Verläufe enthalten keine Proxy-Einstellungen.

In der **Windows-App** ist **Auf diesem PC angemeldet bleiben** vorausgewählt. Nach erfolgreicher Prüfung speichert OrgadO Schlüssel, Modell und gegebenenfalls Proxy-Adresse verschlüsselt in `%APPDATA%\OrgadO\KI-Verbindung.bin`. Beim nächsten Start lädt die App diese Verbindung lokal, ohne eine Anfrage an OpenAI zu schicken. Die Speicherung bleibt beim Wechsel der EXE unter demselben Windows-Konto und im selben App-Profil erhalten. [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) nutzt den Schutz des Windows-Benutzerkontos. Wer unter diesem Konto arbeitet, kann die KI verwenden.

- In den KI-Einstellungen lässt du zum Modellwechsel das Schlüsselfeld leer. Ein neuer Schlüssel ersetzt den gespeicherten erst nach erfolgreicher Prüfung.
- **Verbindung löschen** entfernt den gespeicherten Zugang und trennt die aktive Sitzung. Projekte und Gespräche bleiben erhalten. Einen Schlüssel beim Anbieter zu widerrufen ist ein separater Schritt.
- Auf gemeinsam genutzten Rechnern kannst du das Häkchen vor dem Verbinden entfernen. Die Sitzung endet dann beim Schließen oder nach zwei Stunden ohne Aktivität. Eine frühere Speicherung wird beim erfolgreichen Verbinden ohne Häkchen gelöscht. Falls die Verschlüsselung fehlschlägt, zeigt die App einen Hinweis und speichert keinen unverschlüsselten Schlüssel.
- In der **Web-App** kann derselbe Tab nach einem Neuladen die laufende Sitzung über eine zufällige Sitzungskennung fortsetzen. Der Schlüssel bleibt im Arbeitsspeicher des lokalen Servers. **Trennen**, das Beenden des Servers oder zwei Stunden Inaktivität beenden die Sitzung.

OrgadO merkt sich Modell, Analysetiefe, Websuche, Kontext und Personenfreigabe lokal. Beim Öffnen eines früheren Chats gelten dessen Kontext- und Analyseoptionen. Den Verlauf kannst du optional mit dem Projekt speichern. Der API-Schlüssel bleibt auf dem Gerät. Die einzeln geöffnete HTML-Datei unterstützt den lokalen Check.

### Chatverlauf

Mit **KI-Assistent rechts andocken** in der Kopfzeile des Chats bleibt das Organigramm links bedienbar. Du kannst zoomen, Einheiten bearbeiten und Varianten vergleichen, während rechts die Antwort erscheint. **KI-Assistent lösen** öffnet den Chat wieder über der Arbeitsfläche. Auf schmalen Bildschirmen wechselt OrgadO vorübergehend in diese Ansicht.

Mit **Chat vergrößern** wechselst du zur vollen Fensterbreite und wieder zurück. Ziehe den linken Rand oder nutze dort die Pfeiltasten, um die Breite zu ändern. Ein Doppelklick setzt die Breite zurück. OrgadO merkt sich die Ansicht auf diesem Gerät. Gespräch und Verlauf verwenden eine feste Schriftgröße von 14 px.

Die drei Punkte zeigen an, dass die Antwort noch läuft. Während OrgadO eine Variante erstellt oder eine Vorlage übernimmt, zeigt ein animierter Balken über dem Eingabefeld den aktuellen Arbeitsschritt. Er bleibt sichtbar, wenn du zum Lesen nach oben scrollst. Mit **Stoppen** kannst du die Anfrage abbrechen. Varianten lassen sich erst nach der Prüfung des vollständigen Entwurfs übernehmen.

Unter **Offene Fragen** kannst du im Chat und in der Leseansicht auf eine Frage klicken und direkt darunter antworten. Ein Häkchen markiert ausgefüllte Fragen. Klicke erneut, um die Antwort zu ändern oder zu leeren. Über dem Chatfeld kannst du die **Vorschau** aufklappen. **Gesammelt senden** verschickt alle ausgefüllten Fragen des Gesprächs samt Antworten und einer optionalen Ergänzung als eine Nachricht. Leere Felder bleiben außen vor. Ungesendete Antworten bleiben beim Wechsel zwischen Chats im Arbeitsspeicher, bis du die App schließt oder neu lädst.

**Bild mitgesendet** kennzeichnet Nachrichten, bei denen OrgadO ein Bild an die KI geschickt hat. Im Verlauf bleibt die Art des Anhangs erhalten. Für einen späteren Zugriff auf das Original musst du es erneut anhängen. Direkte Webbelege stehen an der jeweiligen Textstelle. Unter **Aufgerufene Webseiten** findest du weitere Seiten aus der Websuche, die keiner einzelnen Aussage zugeordnet sind. Ein Hinweis auf fehlende Weblinks betrifft nur externe Angaben.

Das Schließen des Assistenten, der Wechsel zwischen Vergleich und Organigramm, die Auswahl einer anderen Variante und das Rückgängigmachen von Änderungen lassen das Gespräch bestehen. **Neuer Chat** beginnt ein weiteres Gespräch. Beim Öffnen eines anderen Projekts beginnt ebenfalls ein neuer Chat. Unter **Verlauf** lassen sich ältere Gespräche öffnen, fortsetzen und mit dem Papierkorb und einer zweiten Bestätigung löschen.

Das Fortsetzen verwendet den aktuell geöffneten Stand mit den Einstellungen des gewählten Gesprächs. Die alten Chatnachrichten bleiben lesbar. Das Organigramm wird dabei nicht zurückgesetzt. Unter **Früherer Entwurf** berechnet OrgadO die Vorschau aus dem gespeicherten Vorschlag und dem aktuellen Stand der zugehörigen Variante neu. Das funktioniert lokal ohne weitere KI-Anfrage. Prüfe vor der Übernahme auch zwischenzeitlich geänderte Felder. Bei fehlenden Einheiten oder einer uneindeutigen Zuordnung bleibt die Übernahme gesperrt. Die letzte Unterhaltung wird beim Neustart wieder geöffnet. Du kannst den Verlauf ohne API-Schlüssel lesen.

Die Windows-App speichert Verlauf, Quellen und Vorschläge lokal im Benutzerprofil unter `%APPDATA%\OrgadO\Chatverlauf.json`. Die Web-App nutzt dafür den lokalen Browserspeicher. Der Verlauf wird separat gesichert. Eine automatische Synchronisierung zwischen Geräten findet nicht statt.

### Projekt mit KI-Verlauf weitergeben

1. Wähle **Projekt → Projekt speichern** oder drücke **Strg+S**. Wenn Gespräche vorhanden sind, kannst du **KI-Verlauf mitspeichern** aktivieren. Bei jedem Speichern ist die Option zunächst aus.
2. Prüfe die ausgewählten Gespräche. Du kannst einzelne abwählen oder unter **Weitere lokale Gespräche** ältere Unterhaltungen ergänzen. Dort stehen auch Chats aus anderen Projekten und aus früheren Versionen ohne eindeutige Projektzuordnung.
3. Speichere die JSON-Datei. Sie enthält alle Projektstände und die ausgewählten Gespräche mit Antworten, Quellen, lokalen Strukturchecks und Vorschlägen. **Die Texte sind im Klartext lesbar und können personenbezogene Angaben enthalten.** Zugangsschlüssel und Originalanhänge werden nicht mitgespeichert.
4. Öffne die Datei ab OrgadO 0.4.3 über **Projekt → Datei öffnen**. Mit **KI-Verlauf lokal übernehmen** ergänzt du den Verlauf des Geräts. Du kannst das Häkchen entfernen und nur das Projekt öffnen. Bereits vorhandene Gespräche bleiben erhalten. Zum Lesen brauchst du keinen Schlüssel, zum Fortsetzen eine eingerichtete KI-Verbindung.

Beim Import bleiben strengere lokale Einstellungen zu Projektkontext, Personen und Websuche erhalten. Auch importierte Vorschläge werden vor der Übernahme am zugehörigen Stand geprüft. Die Datei enthält eine Momentaufnahme der abgeschlossenen Nachrichten. Spätere Änderungen und Löschungen wirken sich nicht auf bereits gespeicherte Dateien aus.

### Entwurf prüfen und Alternative entwickeln

Die gleichnamige Schaltfläche im Chat bereitet eine Frage vor. Ergänze vor dem Senden eigene Rahmenbedingungen, etwa eine feste Zahl von Sachgebieten, eine Vorgabe zu Leitungsstellen oder Angebote, die zusammenbleiben müssen. Du kannst dieselbe Aufgabe auch frei formulieren.

Bei komplexen Beratungsaufträgen soll der Assistent zuerst die bestehende Lösung würdigen und anschließend einen Gegenentwurf mit eigenem Ordnungsprinzip vorlegen. Dazu gehören die wichtigsten Zielkonflikte, eine begründete Empfehlung, das stärkste Gegenargument und offene Entscheidungsfragen. Eine reine Einschätzung erhältst du mit dem Zusatz „Bitte nur bewerten“. Bei einer Vorschau berechnet OrgadO die Zahl und Ausrichtung der Sachgebiete, die direkten Unterstellungen und die erfassten VK anhand der beiden Stände. Prüfe, ob die vorgeschlagenen Zuordnungen deine Vorgaben erfüllen.

In der **Leseansicht** kannst du Antworten in einem breiten Fenster lesen, kopieren oder als Markdown-Datei speichern. In der neuen Variante bleibt eine Kurznotiz erhalten. Die ausführliche Bewertung findest du weiterhin im Verlauf.

### Organigramm aus einer Vorlage

1. Im Chat **Anhängen** wählen, Dateien ins Chatfenster ziehen oder einen Screenshot mit **Strg+V** einfügen. Möglich sind PNG, JPEG, WebP, Word und PDF. Pro Nachricht sind bis zu vier Dateien mit insgesamt 12 MB einschließlich separat übermittelter Bilder möglich.
2. Beispielsweise „Erstelle aus dem Bild eine neue Variante. Frag nach, wenn eine Verbindung unklar ist.“ schreiben oder die Vorlage direkt ohne Text senden. Bei der Einstellung **Nur Chat** kannst du die Datei besprechen. Für eine Variante wird Projektkontext benötigt.
3. Rückfragen im Chat beantworten und die Importvorschau prüfen. **Einheiten und Zuordnungen prüfen** zeigt die Details. **Als neue Variante übernehmen** legt das erkannte Organigramm separat an. Vorhandene Stände werden dabei nicht verändert.

Die App sendet angehängte Dateien vollständig an OpenAI, auch bei deaktivierten Personenfeldern. Sie bleiben für Rückfragen sichtbar und werden mit jeder Nachricht erneut übertragen, bis du sie entfernst oder den Chat zurücksetzt. Sie werden nicht in der Projektdatei gespeichert. Bereits besprochene Inhalte können im Verlauf stehen. Anhänge und API-Schlüssel werden nicht im Verlauf gespeichert. Bei einem späteren Wechsel zurück zu einer Unterhaltung musst du die Datei bei Bedarf erneut hinzufügen.

Bei DOCX liest OrgadO eingebettete PNG-, JPEG- und WebP-Bilder im Hauptdokument zusätzlich als Bild ein. DOC enthält für die KI nur Text. Für mit Word-Formen oder SmartArt gezeichnete Organigramme ist ein PDF oder ein Screenshot am zuverlässigsten, damit die Verbindungslinien sichtbar sind. Siehe auch [Dateieingaben bei OpenAI](https://developers.openai.com/api/docs/guides/file-inputs/).

## Daten und Export

Die Windows-App sichert den Arbeitsstand automatisch als JSON im Benutzerprofil unter `%APPDATA%\OrgadO\Arbeitsstand.json` und stellt ihn beim nächsten Start wieder her. Über **Strg+S** lässt sich eine separate Datei an einem frei gewählten Ort speichern. Diese Kopie wird nicht automatisch aktualisiert. Der Browser, die Desktop-App und die direkt geöffnete HTML-Datei haben getrennte Speicherbereiche. Für den Wechsel oder eine Sicherung wählst du **Projekt → Projekt speichern** und öffnest die JSON-Datei am Ziel mit **Projekt → Datei öffnen**. Sie enthält alle Varianten, freien Zweige und deren gespeicherte Positionen. Alte Projekte im Format `OrgadO-1` lassen sich weiterhin laden.

Der SVG-Export und der Ausdruck des Organigramms einschließlich PDF enthalten die mit der Abteilung verbundenen Einheiten. Freie Zweige bleiben im Projekt.

## Entwicklung

Für die Entwicklung mit Node.js 24 im Projektverzeichnis ausführen.

```sh
npm ci
npx playwright install chromium
npm test
```

Die Quellen liegen in `src/`. `npm run build` erzeugt daraus die eigenständig nutzbare `OrgadO.html`. `npm test` baut sie neu und prüft die Bedienung in Chromium. Das Manifest, die App-Symbole und der Service Worker liegen in `public/`.

Unter Windows x64 startet `npm run desktop` die Electron-Version. `npm run release` baut nach den Tests den Windows-Installer in `release/desktop/`. `npm run release:portable` erstellt auf Wunsch eine portable EXE. `node tests/desktop.mjs` prüft die lokale Sicherung und den Neustart mit einem isolierten Profil. `npm run release:web` erstellt optional das frühere Web-Paket mit Node.js-Laufzeit und Lizenz. Die Chat-Tests simulieren OpenAI und benötigen keinen Schlüssel.

Für Windows-Updates den Installer `OrgadO-Setup-X.Y.Z-x64.exe`, die zugehörige `.exe.blockmap` und `latest.yml` aus demselben Build gemeinsam als stabiles GitHub-Release mit Tag `vX.Y.Z` veröffentlichen. Vorher prüft `node tests/update-desktop.mjs` den Download mit den lokalen Release-Dateien. Nach der Veröffentlichung prüft `node tests/update-desktop.mjs --live` die GitHub-Quelle. Beide Tests verwenden ein temporäres Profil und fangen den Installer-Aufruf ab.
