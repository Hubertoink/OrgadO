# OrgadO

OrgadO ist ein interaktiver Entwurf für die Organisationsplanung. Im Browser lässt sich ein Organigramm erstellen, als Variante kopieren und mit dem Ist-Stand vergleichen. Zu jeder Einheit können Aufgaben, Sozialraum, Zielgruppen und fachliche Zuständigkeiten erfasst werden.

## Ziel

OrgadO soll Teams helfen, die Folgen einer Umorganisation gemeinsam zu beurteilen. Welche Aufgaben wechseln das Sachgebiet? Wer ist künftig für eine Einrichtung zuständig? Die Vergleichsansicht stellt die Änderungen für jede betroffene Einheit gegenüber. Offene Fragen lassen sich direkt bei der jeweiligen Variante festhalten.

## Beispiel Jugendförderung

Wie könnten aus neun Sachgebieten acht werden? Das mitgelieferte Beispiel zeigt zwei Wege. Die Namen, Aufgaben und Zuordnungen sind Platzhalter.

| Entwurf | Was ändert sich? | Offene Frage |
| --- | --- | --- |
| Variante 1 | Das Sachgebiet „Medien & Projekte“ entfällt. Die Medienpädagogik wechselt zum Querschnitt, der Campus Neckarstadt-West zum Sachgebiet West. | Reicht die Leitungszeit im Westen auch für den Campus? |
| Variante 2 | Nord und Nordost erhalten eine gemeinsame Leitung. | Wie bleibt die Leitung in beiden Sozialräumen präsent? |

## Ausprobieren

1. [OrgadO.html herunterladen](https://raw.githubusercontent.com/Hubertoink/OrgadO/main/OrgadO.html) und die gespeicherte Datei im Browser öffnen. Die Anwendung läuft ohne Installation oder Server.
2. **Variante 1** oder **Variante 2** auswählen und unter **Vergleich** den **Ist-Stand** als Bezug wählen.
3. Für eine eigene Planung über **Projekt → Leeres Projekt** beginnen. Mit dem **+** neben den Varianten lässt sich der aktuelle Stand unabhängig weiterbearbeiten.

OrgadO speichert Änderungen lokal im Browser, sofern dieser das zulässt. Über **Projekt → Projekt speichern** lässt sich das gesamte Projekt mit allen Varianten als JSON-Datei sichern und später über **Datei öffnen** wieder laden. Das Organigramm kann als SVG exportiert oder über den Druckdialog als PDF gespeichert werden.
