# AI Visibility

[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-00695f.svg)](LICENSE)

Mit dieser Webanwendung können Teams wiederkehrende Fragen an mehrere KI-Modelle stellen und die Antworten vergleichen. Das Dashboard zeigt, ob die Modelle einen Namen erwähnen, ihn direkt empfehlen oder ein zugehöriges Angebot vorschlagen. Jede Kennzahl führt zu den ausgewerteten Antworten.

## Arbeitsbereich einrichten

Eine Installation gehört einem Team. Alle freigeschalteten Mitglieder können auf alle Profile zugreifen. Unabhängige Organisationen betreiben jeweils eigene Instanzen mit separater Datenbank, Redis und Zugangsdaten. Das [Produktkonzept](KONZEPT.md) beschreibt die Messlogik und den weiteren Ausbau.

1. Das erste Konto verwaltet den Arbeitsbereich. Bei einer leeren Installation öffnet sich anschließend der Assistent mit Vorlagen für Reiseziele, Unternehmen, Produkte, Organisationen und freie Profile.
2. Name, Bedarf, Markt und Sprache angeben. **Ohne KI weiter** ermöglicht die vollständige Einrichtung mit eigenen Angaben und lokalen Vorlagen. **KI-Vorschläge erstellen** sendet nach Bestätigung das fachliche Profil inklusive Beschreibung und Domains an Anthropic. Ein Entwurf kostet laut hinterlegter Kalkulation voraussichtlich unter 0,01 € außerhalb der Messbudgets. Keine persönlichen oder vertraulichen Angaben eingeben.
3. Namensvarianten, zugehörige Angebote, Wettbewerber, Themen und Zielgruppe prüfen. Eigene Domains markieren Zitate. Farbe, Logo und Monatslimit sind optional.
4. Fragen bearbeiten oder ergänzen. Für CSV in UTF-8 und XLSX im ersten Tabellenblatt genügt eine Spalte mit der Überschrift `Frage`. Weitere Spalten heißen `Thema`, `Typ` (Offen, Profil, Planung), `Sprache` (de, en) und `Markt` (DE, AT, CH, UK, US). Maximal 500 neue Fragen pro Import. Offene Fragen dürfen keine beobachteten Namen vorgeben. Die Prüfung markiert auch ähnliche oder möglicherweise suggestive Texte.
5. Das Profil kann ohne Fragen gespeichert werden. Im Messplan die genaue Auswahl und beide Budgets kontrollieren. Erst **Kostenpflichtig starten** beauftragt eine Messung.

## Profile wechseln und verwalten

Ein Klick auf den Profilnamen öffnet die Profilauswahl. Wähle ein anderes Profil, um im gleichen Bereich dessen Daten zu sehen. Die Auswahl gilt für den jeweiligen Tab. Über den Link lässt sich dieselbe Ansicht wieder öffnen. Links ohne Profilkennung öffnen weiterhin das erste Profil.

- **Profil anlegen** startet für das Admin-Konto einen neuen Entwurf. Jedes Profil hat eigene Fragen, Messläufe, Auswertungen, Kosten und ein optionales Monatslimit. Konten und Modellzugänge gelten für das ganze Team.
- **Profil ansehen** öffnet die Einstellungen. Unter **Profil bearbeiten** kann das Admin-Konto einen Entwurf prüfen und speichern. Erst dann gelten Änderungen für das Team. Laufende und abgeschlossene Messungen behalten ihren Profilstand.
- **Als JSON exportieren** erstellt eine JSON-Datei mit den Profileinstellungen und bis zu 500 aktiven Fragen. Vor dem Teilen die Freitexte, das Logo und das Monatslimit prüfen. Zugangsdaten, Nutzer, Messungen und Verbrauchsdaten bleiben in der Installation. **Profilpaket laden** öffnet die Vorschau. Beim Speichern bleiben frühere Fragen bestehen, identische Fragetexte werden übersprungen.

## Bestehende Installation aktualisieren

Vor dem Update die Datenbank sichern und laufende Jobs abschließen lassen. Webdienst und Worker gemeinsam aktualisieren. Bei PostgreSQL führt `npm run db:prepare` die additive Migration aus. Der Railway-Webdienst hat diesen Schritt bereits als Pre-Deploy-Befehl. Die Migration ergänzt das Profil für bestehende Fragen und Messläufe. Alte Messungen behalten das bisherige Verfahren und die bisherigen CSV-Spalten. Neue Läufe speichern den Stand des Profils ohne Logo. Eine fachliche Änderung am bisherigen Spezialprofil aktiviert für kommende Läufe die konfigurierbare Auswertung. Ein Import alter Antworten oder eine erneute KI-Bewertung ist für dieses Update nicht erforderlich.

## Komplettinstallation mit Docker Compose

Für eine neue lokale Installation `.env.example` nach `.env.local` kopieren. Für `POSTGRES_PASSWORD` und `SETUP_TOKEN` jeweils einen eigenen Wert mit `openssl rand -hex 32` erzeugen und eintragen. Schlüssel für Modellaufrufe können später ergänzt werden.

```bash
docker compose --env-file .env.local --profile app up -d --build --wait
```

[Anwendung aufrufen](http://127.0.0.1:3000), Admin mit Einrichtungscode anlegen, danach `SETUP_TOKEN` aus der Datei entfernen und den Compose-Befehl erneut ausführen. Die Modellschlüssel erhält nur der Worker. Web und Worker verwenden die Compose-Datenbank und den Compose-Redis. Bei vorhandenen Volumes den bisherigen Projektnamen und das Datenbankpasswort beibehalten. Für Railway gilt die [separate Anleitung](RAILWAY.md).

## Direkt starten

Voraussetzung: Node.js 22.15 oder neuer und npm.

```bash
npm ci
npm run dev
```

Anwendung: **http://127.0.0.1:3000**

Ohne Konfiguration beginnt der lokale Arbeitsbereich leer. Nutzerverwaltung und Fragenbibliothek sind verfügbar. Für Messläufe PostgreSQL, Redis, Worker und API-Zugänge einrichten. Jeder gestartete Messlauf ruft die gewählten Anbieter kostenpflichtig auf.

Die lokale Speicherung liegt in `.data/observatory.json` und ist für einen einzelnen lokalen App-Prozess gedacht. Sie übersteht einen Neustart. Die Datei enthält Fragen, Rohantworten und Prüfnotizen; sie gehört nicht ins Repository. Für getrennte Web-/Worker-Prozesse oder mehrere Instanzen PostgreSQL verwenden.

## Anmeldung und Nutzerverwaltung

Beim ersten lokalen Aufruf von `npm run dev` unter [127.0.0.1](http://127.0.0.1:3000/login) das Admin-Konto mit eigener E-Mail-Adresse und mindestens zwölf Zeichen langem Passwort anlegen. Das erste Konto gilt für den aktuell gewählten Datenspeicher. PostgreSQL und die lokale Dateispeicherung haben getrennte Benutzerbestände. Die lokale Variante speichert sie in `.data/access.json`. Bei einem bestehenden PostgreSQL-Projekt zuerst `npm run db:prepare` ausführen.

Unter **Einstellungen → Nutzerverwaltung** kann der Admin Konten anlegen, Zugänge sperren und Anfragen freischalten. Ein Einladungslink ist einmalig, gilt 24 Stunden und wird manuell über einen vertraulichen Kanal übermittelt. Ein neuer Link macht den alten ungültig. Eine selbst registrierte E-Mail-Adresse ist ungeprüft. Vor dem Freischalten die Person direkt bestätigen lassen. Es gibt keinen Mailversand und keine automatische Passwortwiederherstellung.

Alle aktiven Konten haben denselben Zugriff auf Fragen, kostenpflichtige Messläufe, Auswertungen und Exporte. Nur das Admin-Konto verwaltet die Konten und das Projektprofil. Passwörter werden mit scrypt und individuellem Salt gehasht. Sitzungen laufen nach zwölf Stunden ab. Sperren beendet alle Sitzungen der Person. Eine Anmeldung ist nach acht Fehlversuchen pro Adresse innerhalb von zehn Minuten vorübergehend gesperrt.

## Enthaltene Funktionen

- **Dashboard** zeigt Nennung, direkte Empfehlung und bei vorhandenen Zuordnungen die Empfehlung eines Angebots. Die Karten öffnen die Textbelege. Der Zeitverlauf erscheint ab zwei vergleichbaren Messwellen.
- **Fragenbibliothek** unterstützt Filter, Importe, Bearbeitung mit Versionsprüfung, Archivierung und Reaktivierung.
- **Messläufe** speichern Fragen, Modellkennungen, Methoden und Preise mit dem Profilstand.
- **Auswertung** bietet Originalantworten, belegte Empfehlungen, Themen, Quellen, Prüfstatus und Notizen.
- **CSV-Export** enthält alle Antworten und Prüfvermerke des ausgewählten Laufs samt Kosten und KI-Auswertung.
- **Einstellungen** zeigen den Konfigurationsstatus ohne Schlüsselwerte.

## Modelle und API-Schlüssel

```bash
cp -n .env.example .env.local
```

In `.env.local` die Werte ergänzen:

```dotenv
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-5.4-mini-2026-03-17
ANTHROPIC_API_KEY=...
ANTHROPIC_MODEL=claude-haiku-5-5
GOOGLE_API_KEY=...
GOOGLE_MODEL=gemini-3.8-flash
```

**Konkrete, für den jeweiligen API-Zugang verfügbare Modellkennungen einsetzen.** Die Modelle müssen die gewählten Tools unterstützen. Es gibt bewusst keine automatische Auswahl eines sich ändernden „latest“-Modells. Schlüssel bleiben serverseitig; `.env.local` ist ignoriert. Für Google liest diese Anwendung `GOOGLE_API_KEY`.

Nach einer Änderung Server und Worker neu starten. „Konfiguriert“ in der Oberfläche bestätigt lediglich vorhandene Variablen. Für die drei Startmodelle begrenzt die Anwendung die Ausgabe auf 4.096 Tokens. Claude und Gemini verwenden dabei einen niedrigen Denkaufwand. Der Webmodus bietet Suche an. Ob das Modell tatsächlich gesucht hat, wird separat gespeichert.

Die erste Version misst direkte API-Antworten. Sie automatisiert nicht die öffentlichen Chat-Oberflächen und misst nicht Google AI Overviews oder AI Mode.

## PostgreSQL und Hintergrundjobs

Docker Compose enthält PostgreSQL 17 mit installiertem pgvector und Redis 7. Ports sind ausschließlich an `127.0.0.1` gebunden. Die Standard-Zugangsdaten sind für lokale Entwicklung vorgesehen.

```bash
docker compose up -d --wait
```

Bei einer bestehenden Installation denselben Compose-Projektnamen wie bisher verwenden. Ein anderer Name kann neue leere Volumes anlegen.

In `.env.local` die Verbindungen eintragen.

```dotenv
DATABASE_URL=postgresql://observatory:observatory@localhost:5432/observatory
REDIS_URL=redis://localhost:6379
```

Dann:

```bash
npm run db:prepare
```

Neue Installationen beginnen mit einer leeren Fragenbibliothek. Ein Wechsel des Datenspeichers übernimmt lokale Daten nicht automatisch.

Webanwendung und Worker in getrennten Terminals starten:

```bash
npm run dev
```

```bash
npm run worker
```

Echte Messungen lassen sich anlegen, wenn PostgreSQL, Redis sowie Schlüssel und Modellkennungen der ausgewählten Anbieter konfiguriert sind. Der Worker muss laufen; der Konfigurationsstatus ist kein Healthcheck. Erfolgreich gespeicherte Beobachtungen werden bei Wiederaufnahme übersprungen. Anbieterfehler werden als Fehlerbeobachtungen gespeichert, nicht als negative Nennung gewertet und nicht automatisch erneut kostenpflichtig abgefragt.

## KI-Analyse

Nach jedem neuen Messlauf bewertet Claude Haiku 5.5 automatisch die gültigen Antworten. Das gilt auch für Teilmessungen mit geklärten Kosten. Frühere Läufe bleiben unverändert. Unter **Auswertung → KI-Analyse** können fehlende Analysen manuell gestartet oder pausierte Analysen fortgesetzt werden. Der Worker verwendet den bestehenden Anthropic-Schlüssel. PostgreSQL und Redis müssen verbunden sein. Webdienst und Worker gemeinsam aktualisieren. Die Analyse nutzt die vorhandenen JSONB-Spalten, die Regelanalyse und die Messwerte bleiben erhalten.

- Der Worker übergibt die gespeicherte Frage und sichtbare Textzeilen ohne Anbieterkennung an Anthropic. Die Analyse führt keine Suche aus. Bei konfigurierbaren Profilen erhält die Analyse zusätzlich Namen, Zuordnungen, Beschreibung, Vorlage und Themen. Die eigentliche Messanfrage enthält nur den Fragetext. Jede KI-Zuordnung wird mit dem Verzeichnis und dem zitierten Antwortabschnitt abgeglichen. Die historische Auswertung verwendet weiterhin ihre gezielte zweite Prüfung. Textfund und inhaltliche Richtigkeit sind getrennt zu prüfen.
- Das Feld `analysisBudgetEur` in `POST /api/runs` begrenzt die zusätzliche KI-Analyse. Ohne Angabe gilt ein separates Budget von 2 Euro. Die Oberfläche zeigt beide Budgets und ihre Summe vor dem kostenpflichtigen Start. Die erste Schätzung beträgt 0,21 Cent je Antwort. Der Worker kalkuliert nach der Messung anhand der Antworttexte neu und pausiert bei zu wenig Budget. Ein Anthropic-Schlüssel ist auch bei reinen OpenAI- oder Gemini-Messungen nötig.
- Der Worker speichert den Analyseauftrag und die letzten Messergebnisse in derselben Transaktion. Er führt beide Schritte im selben Warteschlangenauftrag aus und kann nach einer Unterbrechung an der letzten sicheren Grenze fortsetzen. Bei ungeklärten Messkosten oder einem Tarifwechsel pausiert die automatische Auswertung. Ohne gültige Antworten entstehen keine Analysekosten.
- In der KI-Analyse lassen sich die Rollen des Namens nach Anbieter aufschlüsseln. Die Filter für Klammerzusätze und sonstige Textstellen beschreiben unabhängig davon die Schreibweise. Eine Klammer allein belegt keine Rolle.
- Pro Messlauf ist eine Auswertung möglich. Die Angabe beim Start ist ein separates Gesamtbudget für alle gültigen Antworten, unabhängig von Anzeigefiltern. Die Modellkosten werden aus gemeldeten Tokens berechnet. Bei knapper Reserve pausiert der Worker. Bei ungeklärtem Verbrauch stoppt er, um erneute Kosten zu vermeiden. Eine Unterbrechung während aktiver Aufrufe erfordert die Kontrolle der offenen IDs und des Verbrauchs.
- Die zentralen Kennzahlen verwenden nur offene Fragen. Nach Fragetyp gefilterte Profil- und Planungsantworten liefern eine eigene Inhaltsansicht. Eine Antwort zählt pro Kennzahl einmal. Eine direkte Empfehlung erfordert einen eigenständigen Hauptvorschlag. Bei zugeordneten Angeboten zählen auch empfohlene Alternativen.
- Das Modell ordnet pro Ziel ein Hauptmotiv zu. Innerhalb dieser Kategorien gruppiert die Anwendung ähnliche Begründungen lokal über TF-IDF und Kosinusähnlichkeit über 0,51 zu einer Beispielphrase. Gruppen ab zwei unterschiedlichen Antworten werden angezeigt. Der Filter bestimmt die Textgrundlage. Ein Prüfhinweis kann auch ein verworfenes Ziel oder eine technische Korrektur markieren.
- Im CSV kennzeichnen die Spalten mit Präfix KI die neue Auswertung. Positionsangaben in den JSON-Daten sind UTF-16-Indizes, Beginn inklusive und Ende exklusiv.

## Kostenkontrolle

Der Startdialog zeigt eine Prognose mit 2.000 Ausgabetokens, mindestens 100 Eingabetokens, einer Suche je Webantwort und 5.000 zusätzlichen Eingabetokens für Suchergebnisse bei OpenAI und Claude. Der Kurs von 0,90 Euro pro US-Dollar ist ein fester Planwert. Das Messbudget lässt sich für jeden Lauf ändern. Das optionale Monatslimit summiert pro Profil genehmigte Messbudgets, Analysebudgets und spätere Erhöhungen für alle Nutzer im jeweiligen UTC-Kalendermonat. Unverbrauchte Freigaben bleiben bis Monatsende angerechnet. Wechselkurs und Nettopreise stehen in `src/lib/costs.ts`. Die Anwendung speichert die gültige Preisliste pro Messlauf und prüft das gewählte Modell gegen die Liste. Bei neuen Modellen oder Änderungen der Preise die Tabelle aktualisieren, neu bauen und Worker sowie Webprozess neu starten.

- Vor der ersten Messung die hinterlegten Preise mit den Tarifen der eigenen Anbieterzugänge abgleichen. Bei einem Wechsel der Tarifversion stoppt ein noch laufender Job.
- Die unbekannte Restmenge des geteilten Google-Kontingents wird vorsichtshalber mit dem vollen Listenpreis bewertet. Die Suchanzahl kommt aus Tool-Aufrufen, gemeldeten Suchanfragen oder Google-Suchmetadaten. Eine fehlende Suchanzahl bei Gemini im Webmodus wird als unbekannt ausgewiesen und vorläufig mit einer Suche bewertet.
- Das Backend weist zu niedrige Budgets zurück. Vor einer Gruppe von Aufrufen reserviert der Worker die Summe der Einzelreserven. Je Aufruf kalkuliert er den geschätzten Bedarf für 4.096 Ausgabetokens, die Frage samt 1.024 Tokens Puffer sowie im Webmodus zwei Suchaufrufe und bei OpenAI und Claude zusätzlich 20.000 Eingabetokens. Er stoppt bei zu wenig Restbudget, unbekannten Tokenkosten oder einem ungeklärten vorherigen Aufruf. Abgeschlossene Antworten bleiben erhalten.
- Der Filter auf der Kostenseite nutzt die Zeit des Aufrufs in Europe/Berlin. Die Summen beruhen auf den von den Anbietern gemeldeten Tokenzahlen, einschließlich Denk- und Cachetokens. Sie sind Schätzungen. Bereits gestartete Aufrufe können die Reserve übersteigen. Für verbindliche Abrechnung die Anbieterrechnungen prüfen und verfügbare Ausgabenlimits bei den Anbietern setzen. Das Budget gilt pro Lauf. Mehrere Läufe addieren sich.

Die Datenbank speichert Projektprofil, Fragen, Messläufe und Beobachtungen in getrennten Tabellen mit typisierten JSONB-Dokumenten. Eingefrorene Panels und native Anbieterantworten bleiben dadurch erweiterbar. Für das Pilotvolumen wird pro Operation ein konsistenter Anwendungsstand gelesen; Schreiboperationen werden mit einer PostgreSQL-Advisory-Lock serialisiert. Bei großen Datenmengen sind gezielte Datenbankabfragen und serverseitige Pagination der nächste Skalierungsschritt.

## Projektstruktur

```text
src/app/                 Seiten, Styling und HTTP-API
src/components/          Oberfläche und shadcn-kompatible UI-Grundbausteine
src/lib/domain.ts        Datentypen, Validierung, Zählregeln und Kennzahlen
src/lib/costs.ts         Tarife, Prognosen und Verbrauch
src/lib/store.ts         Lokale und PostgreSQL-Persistenz
src/lib/providers.ts     Direkte Anbieteradapter
src/lib/runner.ts        Messausführung und BullMQ-Anbindung
src/db/schema.ts         Drizzle-Schema
src/worker.ts            Separater Hintergrundprozess
scripts/                 Fragenpanel und Datenbereinigung
tests/                   Fachlogik-, Persistenz- und API-Tests
```

## Prüfung und Produktionsbuild

```bash
npm run typecheck
npm test
npm run format:check
npm run build
npm start
```

Der Produktionsbuild verwendet Webpack, da der Turbopack-Build in der verwendeten eingeschränkten Desktop-Umgebung beim Start eines internen CSS-Prozesses fehlschlug. Der Entwicklungsserver kann Turbopack nutzen. Es werden keine externen Schriftarten oder Bilder zum Rendern benötigt.

Die automatisierten Tests verwenden isolierte Testdaten und benötigen keine kostenpflichtigen Anbieteranfragen. Sie prüfen unter anderem CSV, Anmeldung, Budgetstopp, Preisliste und den Umgang mit fehlenden Verbrauchsdaten.

## Grenzen dieser Version

- Die KI-Analyse verwendet die Profilthemen als Motivkategorien und lokale Textähnlichkeit. Synonyme können getrennte Gruppen bilden.
- Die Regelanalyse sucht nach den konfigurierten Begriffen. Die KI kann Namen übersehen, gleichlautende Begriffe verwechseln und Begründungen missverstehen. Pro Antwort sind bis zu 14 Einträge vorgesehen.
- Prüfnotizen sind gespeichert, verändern aber keine automatischen Klassifikationen. Ein auditiertes Korrekturverfahren ist ein nächster Ausbauschritt.
- Keine Konfidenzintervalle, Signifikanzalarme, automatisierte Faktenprüfung, PDF-Berichte, Aufgabenverwaltung oder zeitgesteuerten wiederkehrenden Messungen.
- Gemischte Modell-/Moduswerte sind gleich gewichtet. Vergleiche nach Sprache, Markt und Fragetyp sind in der Auswertung filterbar. Die Quellenansicht berechnet Domainraten direkt über die gültigen Antworten der Auswahl und zeigt den Nenner an.
- Ein gemeinsamer Arbeitsbereich mit einem Admin. Keine Mandantentrennung, keine Mehrfaktor-Anmeldung und kein automatischer Passwort-Reset.

## Externer Betrieb

1. Mit eigener PostgreSQL-Datenbank und eigenem Redis arbeiten, sichere Zugangsdaten setzen und Backups einrichten. Die lokalen Compose-Standardpasswörter ersetzen.
2. Admin vor externer Freigabe auf derselben Datenbank anlegen. Bei leerer Datenbank im Produktionsbetrieb muss für die Ersteinrichtung ein zufälliger `SETUP_TOKEN` in der Serverumgebung gesetzt sein (z. B. mit `openssl rand -hex 32` erzeugen). Den Code im Formular eingeben und nach der Einrichtung aus der Umgebung entfernen. Ohne Code ist die Ersteinrichtung im Produktionsbetrieb gesperrt. Bei bereits vorhandenem Admin entfällt dieser Schritt.
3. `npm run build`, `npm start` und `npm run worker` verwenden. Den lokalen Server über einen HTTPS-Reverse-Proxy mit korrektem öffentlichem Host-Header und X-Forwarded-Proto bereitstellen. Unbekannte Hostnamen abweisen und Anfragen auf `/api/auth` am Proxy begrenzen. API- und Login-Antworten nicht zwischenspeichern. Das frühere gemeinsame `APP_PASSWORD` hat keine Funktion mehr.
4. Zugänge und Anbieterbudgets vor dem ersten größeren Lauf prüfen. Externe Hostnamen erfordern HTTPS für das Sitzungscookie.

### Hosting mit Railway Hobby

Die [Railway-Anleitung](RAILWAY.md) beschreibt den GitHub-Deploy von Webdienst und Worker in Amsterdam, die privaten Datenbanken, den ersten Admin-Zugang und den geprüften Import über SSH. Beide Dienste verwenden denselben Git-Branch und jeweils ein eigenes Dockerfile.

### Alternative mit Render

Die Datei [render.yaml](render.yaml) beschreibt den Webdienst, den Worker, PostgreSQL und die Warteschlange in Frankfurt. [Einrichtung, Betrieb und Übernahme eines abgeschlossenen Messlaufs](DEPLOYMENT.md). Die erste Einrichtung startet keine Modellanfragen.

## Lizenz

© 2026 Bayern Tourismus Marketing GmbH

Der Quellcode und die zugehörige Dokumentation stehen unter der [MIT-Lizenz](LICENSE). Du darfst die Software auch kommerziell nutzen, verändern und weitergeben. Behalte den Copyright- und Lizenzhinweis in allen Kopien oder wesentlichen Teilen der Software bei.

Die Lizenz räumt keine Nutzungsrechte an Marken, Logos oder individuellen Messdaten ein. Für Abhängigkeiten gelten die jeweiligen Lizenzen.
