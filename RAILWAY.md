# AI Visibility auf Railway

## 1. Projekt und Datenbanken

1. Im [Railway-Dashboard](https://railway.com/dashboard) ein Projekt mit der Umgebung `production` anlegen. Für die Beispiele heißt das Projekt `ai-visibility`. Beim Verknüpfen über die CLI den tatsächlichen Projektnamen oder die Projekt-ID verwenden. Der Railway-GitHub-App Zugriff auf das eigene Repository geben.
2. Einen Tarif für vier Dienste und zwei persistente Volumes prüfen. Unter **Usage** die verfügbaren Ausgabenwarnungen und Limits kontrollieren. Die Modellanbieter rechnen ihre API-Aufrufe separat ab.
3. PostgreSQL und Redis aus den Railway-Vorlagen anlegen. Die Dienste `Postgres` und `Redis` nennen. Für beide die gewünschte Region und je ein persistentes Volume prüfen. Beide Dienste nur im privaten Projektnetz betreiben. Für BullMQ bei Redis die Richtlinie `noeviction` verwenden.
4. Beide Datenbanken starten und ihre Verfügbarkeit prüfen, bevor die anderen Dienste auf sie verweisen. Die für den Tarif verfügbaren Sicherungen prüfen. Wenn Zeitpläne fehlen, regelmäßige eigene Sicherungen und einen Wiederherstellungstest einplanen. Vor und nach einem Import jeweils einen gesicherten Datenstand anlegen.

## 2. Zwei Dienste aus demselben Repository

Den Webdienst und einen separaten Worker anlegen. Beide mit demselben GitHub-Repository und dem Branch `main` verbinden. Das Repository-Stammverzeichnis beibehalten. Die folgenden Werte direkt in den Diensteinstellungen hinterlegen. Die älteren Dateien `railway.web.json` und `railway.worker.json` sind für neue Projekte kein Einrichtungsschritt.

| Einstellung | Webdienst | Worker |
| --- | --- | --- |
| Builder | Dockerfile | Dockerfile |
| Dockerfile-Pfad | [`Dockerfile.web`](Dockerfile.web) | [`Dockerfile.worker`](Dockerfile.worker) |
| Pre-deploy Command | `npm run db:prepare` | leer |
| Healthcheck | `/api/health`, 120 Sekunden | keiner |
| Zeit zum Herunterfahren | Standard | 180 Sekunden, 0 Sekunden Überlappung |
| Öffentlicher Zugriff | **Settings → Networking → Generate Domain** | keiner |

Pro Dienst eine laufende Instanz in derselben Region wie die Datenbanken vorsehen. Die Dockerfiles enthalten die Startbefehle. `PORT` wird von Railway bereitgestellt. Vor dem ersten Deploy die Variablen aus Schritt 3 eintragen. Zuerst den Webdienst starten. Die Migration ergänzt das Projektprofil, vorhandene Fragen und Messdaten bleiben erhalten. Bei einer neuen Installation richtet das erste Admin-Konto das Profil im Assistenten ein. Danach den Worker starten.

Für beide Dienste unter **Settings → Source** automatische Deploys und **Wait for CI** aktivieren. Der [GitHub-Workflow](.github/workflows/ci.yml) prüft bei jedem Push auf `main` Formatierung, Tests, Build und Typen. Es sind keine Railway- oder Modellschlüssel in GitHub erforderlich. Deployments möglichst zwischen Messläufen durchführen.

## 3. Variablen je Dienst vor dem Start setzen

Auf dem Mac im lokalen Projektordner **jeweils einen** der folgenden Befehle ausführen. Der [Helfer](scripts/railway-env.mjs) kopiert die Variablen des gewählten Dienstes in die Zwischenablage. Sie enthalten Geheimnisse. Nur in **Variables → RAW Editor** des passenden Dienstes einfügen. Anschließend die Zwischenablage mit `pbcopy < /dev/null` leeren. Bei aktiver Zwischenablage-Historie oder Synchronisierung besser einzeln aus einem Passwortmanager eintragen.

**Webdienst bei der Ersteinrichtung**

```bash
node --env-file=.env.local scripts/railway-env.mjs web
```

Der Befehl erzeugt bei jedem Aufruf einen neuen zufälligen `SETUP_TOKEN`. Den eingesetzten Wert im Railway-Dashboard für das erste Login bereithalten. Nach der Einrichtung den Helfer für den Webdienst nur bei Bedarf verwenden und das Token weglassen.

**Worker**

```bash
node --env-file=.env.local scripts/railway-env.mjs worker
```

Alternativ die folgenden Werte manuell eintragen. Die Referenzen setzen die Dienstnamen aus Schritt 1 voraus. Bei abweichenden Namen die Variablenauswahl von Railway nutzen. Lokale Datenbankadressen und die vollständige `.env.local` bleiben auf dem Mac.

| Variable | Dienst | Wert |
| --- | --- | --- |
| `DATABASE_URL` | beide | `${{Postgres.DATABASE_URL}}` |
| `REDIS_URL` | beide | `${{Redis.REDIS_URL}}` |
| `WORKER_MANAGED_KEYS` | web | `true` |
| `SETUP_TOKEN` | web | einmaliger Zufallswert, z. B. aus `openssl rand -hex 32` |
| `OPENAI_MODEL` | web | `gpt-5.4-mini-2026-03-17` |
| `ANTHROPIC_MODEL` | web | `claude-haiku-5-5` |
| `GOOGLE_MODEL` | web | `gemini-3.8-flash` |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY` | worker | jeweils den lokalen Schlüssel als eigene Variable |
| `MEASUREMENT_PARALLELISM` | worker | `6` |

## 4. Inbetriebnahme prüfen

1. Unter der HTTPS-Domain des Webdienstes `/api/health` aufrufen. `ok` bestätigt das PostgreSQL-Schema und das Vorhandensein der Redis-Konfiguration.
2. Unter `/login` mit dem eingesetzten `SETUP_TOKEN` das erste Admin-Konto anlegen. Anschließend das Token aus dem Webdienst entfernen und die Änderung deployen. Lokale Konten werden beim Import ausgelassen.
3. Unter **Einstellungen** prüfen, ob alle drei Anbieter gemeldet werden. Der Worker erneuert seinen Status alle 20 Sekunden über Redis. Damit sind die Verbindung und das Vorhandensein der Schlüssel überprüft. Die Gültigkeit der Schlüssel wird erst bei echten Anfragen geprüft.
4. Für den Import keine neue Messung starten. Weitere Personen erst nach dem Datenabgleich freischalten.

## 5. Vorhandenen Messlauf über einen privaten SSH-Tunnel übernehmen

Die lokale PostgreSQL-Instanz mit den bisherigen Daten muss laufen. `DATABASE_URL` in `.env.local` bleibt die Quelle. Den Zielzugang nur vorübergehend lokal ablegen. Das Protokoll des Tunnels enthält Zugangsdaten und gehört weder in Tickets noch in den Chat.

**Terminal 1** im Projektordner öffnen. Die CLI über npm starten. Projekt und Umgebung beim Verknüpfen kontrollieren.

```bash
npx --yes @railway/cli@5.90.8 login
npx --yes @railway/cli@5.90.8 link --project ai-visibility --environment production
npx --yes @railway/cli@5.90.8 connect Postgres --environment production --tunnel-only --port 15432
```

Bei der ersten Verbindung ggf. den öffentlichen SSH-Schlüssel bei Railway registrieren. Das Terminal offen lassen. Die ausgegebene lokale PostgreSQL-URL inklusive Benutzer, Passwort und Datenbank in der Git-ignorierten Datei `.env.transfer.local` als `TARGET_DATABASE_URL` eintragen. Der Host ist `127.0.0.1` oder `localhost`, der Port `15432`. Falls die Datei fehlt, in Terminal 2 mit `touch .env.transfer.local && chmod 600 .env.transfer.local` anlegen.

**Terminal 2** im gleichen Ordner öffnen. Die UUID des abgeschlossenen Laufs steht in der lokalen Messlaufansicht bzw. in PostgreSQL. Die Befehle einzeln ausführen und jeweils die Ausgabe prüfen.

```bash
RUN_ID='<UUID des lokalen Messlaufs>'
npm run db:transfer -- "$RUN_ID" --dry-run
npm run db:transfer -- "$RUN_ID" --import
npm run db:transfer -- "$RUN_ID" --verify
```

- Der Probelauf schreibt in einer Transaktion, vergleicht den Lauf und alle Beobachtungen und rollt alles zurück.
- Der Import liest die Quelle in einem konsistenten, schreibgeschützten Datenbankstand. Er übernimmt das eingefrorene Fragenpanel, Modellantworten, Quellen, Rohdaten, Prüfnotizen, KI-Auswertungen und Kostendaten. Fehlende Fragen legt er an. Vorhandene Bibliothekseinträge bleiben erhalten. Es werden keine Benutzer, Sitzungen, Schlüssel oder Queue-Jobs kopiert. Der Import löst keine API-Anfragen aus.
- Die letzte Prüfung liest beide Seiten erneut und vergleicht den vollständigen Messlauf, alle Antwortdokumente inklusive KI-Daten sowie das Vorhandensein der Fragen-IDs. Bei einem Verbindungsabbruch während des Commits zuerst `--verify` verwenden. Eine bereits vorhandene Messlauf-ID wird nie überschrieben.
- Die Anzahl der Fragen, Antworten und gültigen KI-Auswertungen mit dem jeweiligen Originallauf vergleichen. Danach den Lauf in der Anwendung öffnen und die Kennzahlen prüfen. Den Tunnel mit **Ctrl+C** schließen, `TARGET_DATABASE_URL` leeren, die Zwischenablage leeren und eine neue PostgreSQL-Sicherung anlegen.

Die Region gilt für die Anwendungsdienste und Datenbanken. Für die Modellaufrufe gelten die jeweiligen Anbietereinstellungen.
