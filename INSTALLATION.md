# Paperless Dedupe installieren

Für die Installation genügt eine einzige Datei. Die [docker.yaml](https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/docker.yaml) verwendet immer das öffentliche Image `ghcr.io/heidelberger2000/paperless-dedupe:latest`. Docker wählt automatisch Linux AMD64 oder ARM64. Ein GitHub-Konto und ein lokaler Build sind nicht erforderlich.

## Schnellstart mit Docker Compose

Voraussetzung ist ein laufender Docker-Dienst mit Linux-Containern und aktuellem Compose-Plugin. Prüfe die Installation mit `docker compose version`. Wähle einen freien Port auf dem Host. Standard ist 8787.

**Linux oder macOS** · In einem neuen Ordner ausführen.

```sh
mkdir paperless-dedupe
cd paperless-dedupe
curl -fL https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/docker.yaml -o docker.yaml
docker compose -f docker.yaml up -d --pull always --wait
docker compose -f docker.yaml ps
```

**Windows mit Docker Desktop** · In PowerShell ausführen.

```powershell
New-Item -ItemType Directory -Path paperless-dedupe
Set-Location paperless-dedupe
Invoke-WebRequest -Uri https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/docker.yaml -OutFile docker.yaml
docker compose -f docker.yaml up -d --pull always --wait
docker compose -f docker.yaml ps
```

**Portainer** · Unter **Stacks → Add stack** den Namen `paperless-dedupe` vergeben, den vollständigen Inhalt der [docker.yaml](https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/docker.yaml) in den Web-Editor kopieren und **Deploy the stack** wählen. Eigene Variablen sind nicht erforderlich. Der Port ist nur auf dem Docker-Host erreichbar. Für Server und NAS siehe [Zugriff per SSH](#remote).

Sobald der Dienst als `healthy` erscheint, öffne [http://127.0.0.1:8787](http://127.0.0.1:8787). Der [Healthcheck](http://127.0.0.1:8787/health) liefert `{"ok":true}`.

<a id="start"></a>
## Paperless-ngx verbinden

1. Ohne vorkonfigurierten Token startet die Website standardmäßig im **Demo-Modus**. Teste zunächst den Dokumentvergleich und die Mehrfachauswahl mit Beispieldaten.
2. Öffne in Paperless-ngx **Mein Profil** und kopiere den API-Token eines Kontos mit Leserechten für die gewünschten Dokumente.
3. Öffne in Dedupe **Einstellungen**. Gib die Paperless-Basisadresse ohne `/api` ein, beispielsweise `https://paperless.example.de`. Füge dort den API-Token ein und wähle **Verbinden**. Für eine dauerhafte Verbindung siehe unten.
4. Wähle **Scan starten**. Prüfe die Vorschläge und bei ähnlichen Dokumenten auch die OCR-Unterschiede. Für eine echte Löschung sind Löschrechte erforderlich. Prüfe zuerst mit entbehrlichen Testdokumenten, dass das gewünschte Exemplar erhalten bleibt und die gelöschte Kopie im Paperless-Papierkorb erscheint.

Die Anwendung läuft als eigener Container und greift über die REST-API auf Paperless-ngx zu. Die Dokumente bleiben in Paperless. Manuell eingegebene Token und Verlauf liegen im Arbeitsspeicher. **Trennen** oder ein Neustart beendet die Sitzung.

<a id="remote"></a>
## Zugriff auf einen Server oder ein NAS

Ohne APP_PASSWORD hat die Anwendung keine Benutzeranmeldung. Die mitgelieferte Compose-Datei bindet den Port ausschließlich an `127.0.0.1` auf dem Docker-Host. Für einen entfernten Host starte auf deinem Arbeitsplatz einen SSH-Tunnel. Ersetze `benutzer@server` durch deinen SSH-Zugang zum Docker-Host.

```sh
ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 benutzer@server
```

Lasse das Terminal geöffnet und rufe [http://127.0.0.1:8787](http://127.0.0.1:8787) auf dem Arbeitsplatz auf. Für dauerhaften Netzwerkzugriff verwende einen Reverse Proxy mit TLS, eigener Zugangskontrolle, unverändertem Host-Header und fest eingestellter Paperless-Adresse.

<a id="config"></a>
## Einstellungen direkt in docker.yaml

Bearbeite eine private Kopie der [docker.yaml](docker.yaml). Die bisherige Datei `compose.yaml` bleibt als gleichwertige Vorlage verfügbar. Verwende nur eine der beiden. Die Befehle in dieser Anleitung wählen ausdrücklich `docker.yaml`.

| Eintrag unter environment | Wirkung |
| --- | --- |
| PAPERLESS_URL | Feste API-Basisadresse ohne /api, erreichbar aus dem Container |
| PAPERLESS_TOKEN | Optionaler API-Token. Nur mit fester URL. Bei jeder neuen Sitzung verbindet sich Dedupe automatisch. Leer lassen für die manuelle Anmeldung. |
| PAPERLESS_PUBLIC_URL | Abweichende Browseradresse für Links zum Original, etwa bei Docker-internem API-Namen |
| APP_HOSTNAME | Zusätzlicher Hostname oder IP ohne Port für den Zugriff auf Dedupe |
| APP_PASSWORD | Passwort für die HTTP-Anmeldung mit Benutzer `admin`. Leer deaktiviert die Anmeldung. |
| DEMO_ENABLED | Ohne Token Beispieldaten anzeigen oder bei `false` direkt den Verbindungsdialog öffnen |
| AUTO_SCAN | Bei `true` nach erfolgreicher Verbindung einmal pro neuer Sitzung scannen |
| OCR_ENABLED, OCR_THRESHOLD, OCR_MIN_WORDS | Textvergleich aktivieren, Mindestähnlichkeit 75–100 %, Mindestlänge 14–10000 Wörter |
| LOCK_SCAN_SETTINGS | Bei `true` OCR-Vorgaben auch gegenüber Browseränderungen erzwingen |
| KEEP_STRATEGY | Vorschlag nach Alter (`oldest`, `newest`), Tag-Anzahl (`most_tags`) oder Größe (`largest`) |
| DEFAULT_FILTER, DEFAULT_SORT | Startfilter `all`, `file`, `ocr` und Sortierung `new`, `score`, `size`, `name` |
| ALLOW_DELETE, MAX_DELETE_BATCH | Mit `false` Löschen sperren. Optional 1–10000 Dokumente je Auftrag, 0 ohne zusätzliche Grenze. Bestätigung und OCR-Prüfung bleiben Pflicht. |
| API_PAGE_SIZE, API_CONCURRENCY, API_TIMEOUT_SECONDS | Dokumente je Seite, parallele Metadatenabrufe und Zeitlimit je API-Aufruf |
| SESSION_MINUTES, HISTORY_LIMIT | Inaktivitätszeit und maximale Anzahl der Verlaufseinträge, 0 Einträge deaktiviert den Verlauf |

**Zugang schützen** · Ein fest hinterlegter Token gilt für jeden Besucher. Setze vorab APP_PASSWORD und verwende im Netzwerk HTTPS mit Zugriffskontrolle oder einen SSH-Tunnel. Token und Passwort stehen im Klartext in deiner lokalen YAML und sind für Docker-Administratoren sichtbar. Niemals mit echten Zugangsdaten veröffentlichen. Schreibe ein Dollarzeichen als `$$` in Compose. Ein Neustart beendet Sitzungen, behält aber konfigurierte Zugangsdaten.

Ändere den Hostport direkt unter `ports`, etwa auf `"127.0.0.1:8790:8787"`. Für ein Update aus einer älteren Installation übertrage deine Werte direkt in die neue Datei. Prüfe und übernimm die Änderungen im Installationsordner.

```sh
docker compose -f docker.yaml config --quiet
docker compose -f docker.yaml up -d --wait
```

## Aktualisieren und stoppen

Mit folgendem Befehl ruft Docker das aktuelle Image ab und aktualisiert den Container bei Bedarf. Der Tag bleibt immer `latest`. Ein laufender Container aktualisiert sich erst, wenn du den Befehl erneut ausführst.

```sh
docker compose -f docker.yaml up -d --pull always --wait
```

Status und Protokoll anzeigen mit `docker compose -f docker.yaml ps` und `docker compose -f docker.yaml logs --tail=80 dedupe`. Beenden mit `docker compose -f docker.yaml down`.

<a id="release"></a>
## Offline-Installation aus dem Release-Archiv

Verwende für diese Variante [Release v0.2.0 oder neuer](https://github.com/Heidelberger2000/paperless-dedupe/releases/latest). Ein Rechner mit Internetzugang kann die Dateien herunterladen und auf den Docker-Host übertragen.

1. Ermittle auf dem Docker-Host mit `docker info --format '{{.Architecture}}'` die Architektur. Wähle **amd64** bei `x86_64` oder `amd64`, **arm64** bei `aarch64` oder `arm64`.
2. Lade die `docker.yaml`, `SHA256SUMS` und genau ein passendes Image-Archiv herunter. Lege alle drei Dateien in einem Ordner ab.
3. Prüfe unter Linux mit `sha256sum -c --ignore-missing SHA256SUMS`, dass **beide** vorhandenen Dateien mit `OK` bestätigt werden. Unter Windows vergleiche die Ausgabe von `Get-FileHash -Algorithm SHA256 .\*.tar.gz, .\docker.yaml` mit `SHA256SUMS`. Bei Abweichungen abbrechen.
4. Importiere das komprimierte Archiv. Ersetze auf ARM64 im ersten Befehl `amd64` durch `arm64`.

```sh
docker load -i paperless-dedupe-linux-amd64.tar.gz
docker compose -f docker.yaml up -d --pull never --wait
docker compose -f docker.yaml ps
```

Das Archiv enthält das Image unter demselben lokalen Tag `latest` wie die Registry. Mit `--pull never` verwendet Docker diese lokale Kopie. Wiederhole zum Offline-Update den Import mit dem neuen Archiv und den Start mit `--pull never`. Bewahre das ältere Archiv für einen möglichen Rückwechsel auf.

<a id="build"></a>
## Optional aus dem Quellcode bauen

```sh
git clone https://github.com/Heidelberger2000/paperless-dedupe.git
cd paperless-dedupe
docker compose -f docker.yaml -f compose.build.yaml up -d --build --wait
```

Die zusätzliche Datei baut das lokale Image `paperless-dedupe:latest`. Verwende für diese Variante auch bei weiteren Compose-Befehlen beide `-f`-Optionen.

## Fehlerbehebung

| Problem | Lösung |
| --- | --- |
| Port belegt | Den Hostport unter `ports` ändern und bei Bedarf den SSH-Tunnel anpassen. |
| Paperless nicht erreichbar | Im Container verweist `localhost` auf Dedupe selbst. Nutze eine vom Container erreichbare HTTPS-Adresse oder unter Docker Desktop gegebenenfalls `host.docker.internal`. Prüfe Zertifikat und direkte Zieladresse. Weiterleitungen werden abgelehnt. |
| HTTP 401 oder 403 | Token und Dokumentberechtigungen in Paperless prüfen. Bei einem Reverse Proxy auch den Host-Header und `APP_HOSTNAME` prüfen. |
| Offline-Start meldet fehlendes Image | Das Archiv ab v0.2.0 mit `docker load` importieren. Den Tag mit `docker compose -f docker.yaml config --images` und `docker image ls` vergleichen. |
| `exec format error` | Prüfe die Architektur des Docker-Servers und lade das dazu passende Release-Archiv. |

Weitere Details stehen im [Handbuch zur Duplikaterkennung](README.md#erstes-archiv-prüfen) und in der [offiziellen Paperless-API-Dokumentation](https://docs.paperless-ngx.com/api/).
