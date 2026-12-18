# AI Visibility auf Render

Der [Blueprint](render.yaml) liest das verbundene GitHub-Repository und dessen Branch `main`. Er legt in Frankfurt vier kostenpflichtige Ressourcen an. Preise vor dem Anlegen im Render-Dashboard prüfen.

| Dienst | Aufgabe | Startkonfiguration |
| --- | --- | --- |
| Webdienst | Next.js mit HTTP-API | 0,5 CPU, 512 MB |
| Worker | BullMQ und Modellaufrufe | 0,5 CPU, 512 MB |
| Datenbank | PostgreSQL 17 | 0,1 CPU, 256 MB, 1 GB Speicher |
| Warteschlange | Render Key Value | 256 MB, persistent, noeviction |

## Einmalige Einrichtung

1. Im [Render-Dashboard](https://dashboard.render.com/) unter **New → Blueprint** das eigene GitHub-Repository verbinden. Die Namen der Dienste stehen im Blueprint. Bei einer Umbenennung auch alle internen Verweise im Blueprint anpassen. Branch `main` und `render.yaml` verwenden. Für die automatischen Deploys GitHub Actions aktivieren und im Blueprint die automatische Synchronisierung nutzen.
2. Beim Einrichten die drei Secrets `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` und `GOOGLE_API_KEY` nur für den Worker in Render eintragen. Im Repository liegen lediglich Modellkennungen. Interne Datenbank- und Queue-Adressen verbindet Render automatisch. Beide Speicher erlauben standardmäßig keine öffentlichen IP-Adressen.
3. Dienste, Region und Gebühren prüfen, dann den Blueprint anwenden. Vor dem Webstart führt Render `npm run db:prepare` aus. Die Migration ergänzt das Projektprofil, vorhandene Fragen und Messdaten bleiben erhalten. Bei einer neuen Installation richtet das erste Admin-Konto das Profil im Assistenten ein. Wiederholte Ausführung lässt vorhandene Daten unverändert. Weitere Schemaänderungen als neue Migration ergänzen. Keine interaktiven Schema-Pushes in Produktion durchführen.
4. Über die HTTPS-Adresse des Webdiensts `/api/health` prüfen. HTTP 200 bestätigt den Zugriff auf das Datenbankschema. Danach den von Render automatisch erzeugten `SETUP_TOKEN` aus der Webdienst-Umgebung verwenden und unter `/login` das erste Admin-Konto anlegen. Sobald ein Konto vorhanden ist, sperrt der Server die Einrichtung. Anschließend den Einrichtungscode aus der aktiven Konfiguration entfernen und den Webdienst erneut bereitstellen. Nutzer und Sitzungen sind getrennt von der lokalen Instanz.
5. In **Einstellungen** die drei Anbieter prüfen. Der Worker meldet die konfigurierten Anbieter alle 20 Sekunden über die Warteschlange. Nach spätestens 60 Sekunden ohne Meldung lässt der Webdienst keine neuen Messungen mehr zu. Der Status bestätigt die Konfiguration. Zum Prüfen des Startdialogs auf **Kosten → Messlauf planen** gehen und abbrechen. Ein Klick auf **Kostenpflichtig starten** erzeugt einen neuen Lauf.
6. Vor dem Teambetrieb Datenbank-Backups und Wiederherstellung, Zugang zur Admin-Adresse, Freigabeprozess, Ausgabenlimits der Anbieter und Schutz gegen zu viele Anmeldeversuche prüfen. Frankfurt bezeichnet die App-Infrastruktur. Die KI-Anbieter verarbeiten die gesendeten Fragen nach den jeweiligen Kontoeinstellungen.

## GitHub und Updates

Jeder Pull Request nach `main` und jeder Push auf `main` startet [Application checks](.github/workflows/ci.yml). Nach erfolgreichen Checks aktualisiert Render Webdienst und Worker automatisch. GitHub benötigt weder Anbieter- noch Render-Schlüssel. Wenn die Checks ausbleiben, GitHub-Berechtigungen, verfügbare Actions-Minuten und `checksPass` im Dashboard prüfen. Keine parallelen Deploy-Hooks konfigurieren.

Der Worker verarbeitet einen Messlauf zur Zeit und reserviert das Budget für höchstens sechs parallele Anfragen pro Gruppe. Bei SIGTERM schließt er die laufende Gruppe ab und stellt den Job vor der nächsten Gruppe zurück. Bei einem harten Abbruch mit offener Reservierung hält der nächste Worker den Lauf zur Kostenklärung an. Keine ungeprüfte Wiederholung auslösen. Bei Änderungen des Schemas zunächst abwärtskompatibel migrieren. Ein Rollback der Dienste stellt die Datenbank nicht zurück.

## Bereits abgeschlossene Messung übernehmen

Daten liegen außerhalb von Git. Die Produktionsdatenbank startet ohne Messwerte. Für den Umzug eines vollständigen Laufs ist kein erneuter API-Aufruf erforderlich.

1. Im Render-Dashboard für die Zieldatenbank nur die aktuelle eigene IP vorübergehend zulassen. Das lokale `.env.local` muss weiter auf die lokale Quelldatenbank zeigen. Die externe PostgreSQL-URL der Render-Zieldatenbank als `TARGET_DATABASE_URL` in der Git-ignorierten Datei `.env.transfer.local` mit restriktiven Dateirechten hinterlegen.
2. Lokal `npm run db:transfer -- <Messlauf-UUID>` aufrufen. Das Skript übernimmt den vollständigen Messlauf samt Fragenstand, Antworten, Rohdaten, Prüfnotizen und Kostendaten. Fehlende Fragen legt es an. Bestehende Fragen bleiben unverändert. Doppelte Lauf-IDs führen zum Abbruch. Der Import ist transaktional und überträgt keine Konten, Sitzungscookies oder Warteschlangenjobs.
3. Anzahl und Lauf-ID im Ziel prüfen. Die IP-Freigabe wieder entfernen und die temporäre Verbindungsdatei löschen.
