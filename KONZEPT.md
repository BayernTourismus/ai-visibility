# AI Visibility

## Die Frage hinter der Messung

Ein Team möchte wissen, in welchen Entscheidungssituationen KI-Assistenten sein Angebot ins Spiel bringen. Nennt ein Assistent die Organisation von sich aus? Empfiehlt er sie für den geschilderten Bedarf? Oder schlägt er ein passendes Angebot vor, ohne die Organisation dahinter zu nennen?

Die Anwendung stellt ausgewählten Modellen dieselben Fragen. Sie macht jede Kennzahl bis zur einzelnen Antwort überprüfbar. Im Mittelpunkt steht die Entscheidung, welche Zielgruppen, Themen und Angebote das Team genauer untersuchen will.

Die Anwendung unterstützt pro Installation einen gemeinsamen Arbeitsbereich mit mehreren Profilen. Dieses Dokument beschreibt die Messmethodik und das Zielbild für den weiteren Ausbau. Eine Organisation betreibt ihn mit eigenen Zugangsdaten, einer eigenen Datenbank und getrennten Budgets pro Profil.

## Vom ersten Start zur ersten Messung

Nach der technischen Installation richtet die erste Person das Admin-Konto ein. Ein Assistent führt anschließend durch vier Entscheidungen. Das erste Profil lässt sich auch ohne Modellzugang speichern. Über die Profilauswahl kann das Admin-Konto weitere Profile anlegen. Alle Teammitglieder können zwischen den Profilen wechseln. Die Auswahl gilt jeweils für den geöffneten Tab. Fragen, Messläufe, Auswertungen und Verbrauchsdaten bleiben dem jeweiligen Profil zugeordnet.

| Schritt | Frage an den Nutzer | Ergebnis |
| --- | --- | --- |
| 1. Gegenstand | Was möchtest du beobachten? | Name und Vorlage für Reiseziel, Unternehmen, Produkt, Organisation oder ein freies Thema |
| 2. Kontext | Wer sucht in welcher Situation nach einer Lösung? | Zielgruppe, Markt, Sprache und Themen |
| 3. Fragen | Welche Fragen würden diese Menschen tatsächlich stellen? | Bearbeitbare Vorschläge, eigene Fragen oder ein CSV-Import |
| 4. Messung | Welche Modelle sollen wie oft antworten? | Vorschau mit Anzahl der Anfragen, Websuche, Auswertung und Kostenrahmen |

Für einen ersten Entwurf genügen Name, Kategorie und ein typischer Bedarf. Weitere Schreibweisen, eigene Domains, zugehörige Angebote und Wettbewerber sind optional. Der Assistent erklärt bei jeder Ergänzung, wie sich die Auswertung verändert. Wer bereits einen fertigen Fragenkatalog hat, kann die Vorschläge überspringen.

Erst die ausdrückliche Bestätigung der Kosten startet eine Messung. Vorlagen und manuelle Eingaben funktionieren ohne externe Modellaufrufe. Wenn das Team KI-Vorschläge anfordert, sieht es vorher, welche Angaben an welchen Anbieter gehen und was die Erstellung voraussichtlich kostet.

## Ein Messverfahren für unterschiedliche Aufgaben

Die Vorlage liefert passende Begriffe, Beispielthemen und Zuordnungsregeln. Das Team kann alle fachlichen Vorgaben ändern. Die folgenden Beispiele sind fiktiv.

| Profil | Beobachteter Name | Zugeordnete Angebote | Offene Frage |
| --- | --- | --- | --- |
| Reiseziel | Küstenland | Hafenstadt, Inselweg | Wo kann ich im Herbst mit Kindern ohne Auto am Meer Urlaub machen? |
| Softwareunternehmen | Werkraum | Planbrett, Zeitbuch | Welche Werkzeuge eignen sich für die Schichtplanung in einer kleinen Werkstatt? |
| Einzelprodukt | Zeitbuch | keine | Wie kann ein kleines Team seine Arbeitszeit unterwegs erfassen? |

Ein Name kann in einem Projekt ein einzelnes Produkt und in einem anderen ein Angebot einer Dachmarke sein. Die Zuordnung gilt deshalb immer für das jeweilige Projekt. Der Assistent fragt bei Mehrdeutigkeiten nach. Ein Treffer für „Werkraum“ im Zusammenhang mit einem Schulgebäude reicht für eine Zuordnung zum Softwareunternehmen nicht aus.

Eigene Domains helfen beim Einordnen zitierter Webseiten. Eine zitierte Herstellerseite allein zählt weder als sichtbare Namensnennung noch als Empfehlung. Ändert das Team später die Zuordnung eines Angebots, bleibt die ursprüngliche Bewertung für abgeschlossene Messungen erhalten.

## Fragen entwickeln und prüfen

Die Bibliothek trennt drei Absichten. Nur die erste Gruppe liefert die Grundlage für die Kennzahlen zur spontanen Sichtbarkeit.

| Absicht | Beispiel | Was die Antwort zeigen kann |
| --- | --- | --- |
| Offene Suche | Welche Programme helfen einem Handwerksbetrieb beim Schichttausch? | Welche Lösungen ohne Vorgabe auftauchen und empfohlen werden |
| Profil | Welche Stärken und Schwächen hat Werkraum für kleine Betriebe? | Welche Eigenschaften und Vorbehalte das Modell mit dem Namen verbindet |
| Konkrete Aufgabe | Wie plane ich mit Planbrett eine Urlaubsvertretung? | Welche Funktionen, Schritte und Einschränkungen das Modell beschreibt |

Der Assistent schlägt zunächst wenige unterschiedliche Fragen pro Thema vor. Er verwendet dafür den geschilderten Bedarf, die Zielgruppe und die Rahmenbedingungen. Die interne Liste beobachteter Namen und Wettbewerber bleibt bei offenen Fragen aus der Modellanfrage heraus. Vor der Freigabe markiert die Anwendung vorgegebene Namen, suggestive Formulierungen und beinahe identische Fragen. Das Team entscheidet, ob es einen Vorschlag ändert, übernimmt oder verwirft.

Für den Import reicht eine Spalte mit dem Fragetext. Eine Vorschau ordnet weitere Spalten für Thema, Fragetyp, Sprache und Markt zu. Unklare Einträge bleiben im Entwurf. Die Anwendung zeigt den endgültigen Wortlaut vor dem Start an. Personenbezogene Angaben aus echten Kundenanfragen sollten vor der Übernahme entfernt werden.

Ein fester Fragenbestand dient dem Vergleich über die Zeit. Neue Ideen lassen sich getrennt ausprobieren. Änderungen an bereits gemessenen Fragen erzeugen eine neue Version.

## Messumfang und Budget

Die Zahl der geplanten Antworten ergibt sich aus der Summe aller ausgewählten Kombinationen aus Frage, Modell, Suchmodus und Wiederholung. Bei gleicher Auswahl für alle Fragen gilt folgende Rechnung.

**10 Fragen × 3 Modelle × 2 Suchmodi × 1 Wiederholung = 60 geplante Antworten.**

Für einen ersten Funktionstest reichen zwei Fragen mit einem Modell in einem Modus. Die Vorschau unterscheidet geplante Antworten, mögliche Websuchen und zusätzliche Analyseaufrufe. Eine Antwort kann mehrere Prüfschritte erfordern. Daher ist die Zahl der Modellanfragen für die Auswertung separat auszuweisen.

- Der technische Betreiber hinterlegt Zugangsdaten und verfügbare Modelle. Fachliche Nutzer wählen innerhalb dieses Rahmens.
- Die Anwendung zeigt Kostenprognose, Messbudget und Auswertungsbudget vor dem Start an. Das optionale Monatslimit jedes Profils gilt für alle Personen im Team zusammen.
- Der Hintergrundprozess reserviert das Budget für die nächste Gruppe von Anfragen. Unklare Abrechnungen bleiben als offene Reserve sichtbar. Bereits gespeicherte Ergebnisse bleiben bei einer Unterbrechung erhalten.
- Die Messung erfasst je Antwort, ob die Websuche angeboten, erkennbar verwendet und mit Zitaten belegt wurde. Wo ein Anbieter keine Angaben liefert, bleibt der Wert unbekannt.

## Drei Kennzahlen und ihre Belege

Jede Kennzahl verwendet dieselbe Auswahl gültiger, ausgewerteter Antworten auf offene Fragen. Die Anwendung zeigt immer Zähler und Nenner an. Pro Antwort und Kennzahl ist höchstens ein Treffer möglich. Die Kennzahlen können sich überschneiden.

| Kennzahl | Ein Treffer liegt vor, wenn … |
| --- | --- |
| Nennung | der beobachtete Name oder eine bestätigte Variante eindeutig im sichtbaren Antworttext steht. |
| Direkte Empfehlung | das Modell den beobachteten Gegenstand selbst als passende Wahl für den Bedarf empfiehlt. |
| Empfehlung eines zugeordneten Angebots | das Modell mindestens eines der hinterlegten Angebote empfiehlt. |

Bei einem Reiseziel kann die dritte Karte „Regionale Empfehlung“ heißen, bei einem Unternehmen „Produktempfehlung“. Für ein Einzelprodukt ohne zugeordnete Angebote entfällt die Karte. Eine fehlende Zuordnung ist kein gemessener Nullwert.

**Beispiel für die Auswertung einer Antwort**

> Für wechselnde Schichten empfehle ich Planbrett von Werkraum. Mitarbeitende können dort Dienste tauschen.

Im Unternehmensprofil zählt diese Antwort als Nennung von Werkraum und als Empfehlung von Planbrett. Der Zusatz „von Werkraum“ beschreibt den Anbieter. Für eine direkte Empfehlung des Unternehmens fehlt ein eigenständiger Beleg. Im Einzelproduktprofil für Planbrett ist derselbe Satz eine direkte Empfehlung. Die Aussage zum Funktionsumfang bleibt gesondert prüfbar.

Bei zehn geplanten Antworten, einem technischen Fehler und einer noch ausstehenden Bewertung stehen acht Antworten für die Kennzahlen zur Verfügung. Drei Nennungen ergeben 3 von 8 oder 37,5 %. Die Abdeckung beträgt 8 von 10. Solange keine Antwort auswertbar ist, zeigt das Dashboard „Noch keine Daten“.

## Auswertung im Arbeitsalltag

Das Dashboard beginnt mit den Fragen, für die das Team eine Entscheidung treffen will. Ein Klick auf eine Kennzahl öffnet die passenden Antworten mit markierten Textstellen. Modell, Thema, Sprache, Markt und Suchmodus bleiben als Filter erhalten.

1. **Nachvollziehen.** Die Detailansicht zeigt die gestellte Frage, den Originaltext, die erkannte Rolle und die Begründung. Unklare Zuordnungen gehen in eine Prüfliste. Manuelle Korrekturen bleiben mit Zeitpunkt und Begründung nachvollziehbar.
2. **Vergleichen.** Eine Tabelle stellt gleichartige Wettbewerber gegenüber. Neu erkannte Alternativen können in die nächste Vergleichsgruppe aufgenommen werden. Ein Wechsel der Gruppe bleibt sichtbar.
3. **Muster erkennen.** Das Team sieht pro Thema wiederkehrende Gründe für Empfehlungen und Vorbehalte. Jede Gruppe zeigt ihre Größe und konkrete Textbeispiele. Einzelbeobachtungen bleiben einzeln einsehbar.
4. **Zitate prüfen.** Die Anwendung unterscheidet vom Anbieter gelieferte Zitate und bloße Links im Text. Mehrere Zitate derselben Domain innerhalb einer Antwort zählen für die Domainabdeckung einmal.
5. **Nachmessen.** Das Team kann eine Beobachtung als Aufgabe festhalten und später denselben Fragenbestand erneut ausführen. Änderungen in den Antworten belegen für sich allein keine Wirkung der Maßnahme.

## Technische Trennung und Wiederverwendung

Die allgemeine Anwendung verwaltet Anmeldung, Fragenversionen, Modellzugriffe, Warteschlange, Kosten und Exporte. Ein Projektprofil enthält Namen, Beziehungen, Begriffe, Kategorien und Bewertungsregeln. Oberfläche, Analyse und Export lesen dasselbe Profil.

Für jeden Messlauf speichert die Anwendung eine Kopie des Profils, der ausgewählten Fragen, der Modelle, der Preisannahmen und der Auswertungsmethode. Eine spätere Änderung überschreibt keine frühere Messung. Zeitreihen kennzeichnen Unterschiede in diesen Einstellungen. Sie vergleichen nur fachlich zusammenpassende Messungen.

Ein exportierbares Vorlagenpaket enthält auf Wunsch Fragen, Themen und fachliche Einstellungen. Konten, API-Schlüssel, Sitzungen, Modellantworten und Verbrauchsdaten bleiben in der jeweiligen Installation. Der Import zeigt vor dem Speichern an, welche Einträge er ergänzt und wo Konflikte bestehen.

Für eine später gemeinsam gehostete Plattform braucht jede Organisation eine eigene Zugriffsgrenze. Diese muss bei Datenbankabfragen, Hintergrundaufträgen, Exporten, API-Zugängen und Budgets durchgesetzt und getestet werden. Ein Projektumschalter allein genügt dafür nicht.

## Einführung in drei Schritten

1. **Bestehende Installation erhalten.** Das bisherige Fachprofil erhält eine eigene Version. Ein Vergleichstest prüft unveränderte Kennzahlen, Belegstellen, Kosten und Exportwerte für abgeschlossene Läufe.
2. **Neue Installationen öffnen.** Sie starten ohne vorgegebene Marke und ohne vorbelegte Fragen. Eine Reisevorlage und ein freies Profil durchlaufen dieselben Schritte bis zum Export. Eine Änderung des Namens muss alle Ansichten, Regeln und Bewertungen erreichen.
3. **Verteilung vereinfachen.** Eine gemeinsame Startkonfiguration für Webdienst, Worker, Datenbank und Warteschlange erleichtert den Betrieb. Ein Systemcheck zeigt fehlende Verbindungen und Modellzugänge an. Die Einrichtung lässt sich bis zur Kostenvorschau ohne kostenpflichtige Anfrage testen.

Als Abnahmetest richtet ein zweites Team eine Installation ohne Änderungen am Quellcode ein. Es erstellt eigene Fragen, prüft die Vorschau, führt einen kleinen Messlauf durch und kann jede Kennzahl an den zugrunde liegenden Antworten erklären.
