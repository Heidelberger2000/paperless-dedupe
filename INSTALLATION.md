# Paperless Dedupe installieren

Für die Installation genügt eine einzige Datei. Die [compose.yaml](https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/compose.yaml) verwendet immer das öffentliche Image `ghcr.io/heidelberger2000/paperless-dedupe:latest`. Docker wählt automatisch Linux AMD64 oder ARM64. Ein GitHub-Konto und ein lokaler Build sind nicht erforderlich.

## Schnellstart mit Docker Compose

Voraussetzung ist ein laufender Docker-Dienst mit Linux-Containern und aktuellem Compose-Plugin. Prüfe die Installation mit `docker compose version`. Wähle einen freien Port auf dem Host. Standard ist 8787.

**Linux oder macOS** · In einem neuen Ordner ausführen.

```sh
mkdir paperless-dedupe
cd paperless-dedupe
curl -fL https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/compose.yaml -o compose.yaml
docker compose up -d --pull always --wait
docker compose ps
```

**Windows mit Docker Desktop** · In PowerShell ausführen.

```powershell
New-Item -ItemType Directory -Path paperless-dedupe
Set-Location paperless-dedupe
Invoke-WebRequest -Uri https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/compose.yaml -OutFile compose.yaml
docker compose up -d --pull always --wait
docker compose ps
```

**Portainer** · Unter **Stacks → Add stack** den Namen `paperless-dedupe` vergeben, den vollständigen Inhalt der [compose.yaml](https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/compose.yaml) in den Web-Editor kopieren und **Deploy the stack** wählen. Eigene Variablen sind nicht erforderlich. Der Port ist nur auf dem Docker-Host erreichbar. Für Server und NAS siehe [Zugriff per SSH](#remote).

Sobald der Dienst als `healthy` erscheint, öffne [http://127.0.0.1:8787](http://127.0.0.1:8787). Der [Healthcheck](http://127.0.0.1:8787/health) liefert `{"ok":true}`.

<a id="start"></a>
## Paperless-ngx verbinden

1. Die Website startet im **Demo-Modus**. Teste zunächst den Dokumentvergleich und die Mehrfachauswahl mit Beispieldaten.
2. Öffne in Paperless-ngx **Mein Profil** und kopiere den API-Token eines Kontos mit Leserechten für die gewünschten Dokumente.
3. Öffne in Dedupe **Einstellungen**. Gib die Paperless-Basisadresse ohne `/api` ein, beispielsweise `https://paperless.example.de`. Füge dort den API-Token ein und wähle **Verbinden**. Halte den Token aus der Compose-Datei und aus Git heraus.
4. Wähle **Scan starten**. Prüfe die Vorschläge und bei ähnlichen Dokumenten auch die OCR-Unterschiede. Für eine echte Löschung sind Löschrechte erforderlich. Prüfe zuerst mit entbehrlichen Testdokumenten, dass das gewünschte Exemplar erhalten bleibt und die gelöschte Kopie im Paperless-Papierkorb erscheint.

Die Anwendung läuft als eigener Container und greift über die REST-API auf Paperless-ngx zu. Die Dokumente bleiben in Paperless. Token und Verlauf liegen im Arbeitsspeicher. **Trennen** oder ein Neustart beendet die Sitzung.

<a id="remote"></a>
## Zugriff auf einen Server oder ein NAS

Die Anwendung hat keine eigene Benutzeranmeldung. Die mitgelieferte Compose-Datei bindet den Port ausschließlich an `127.0.0.1` auf dem Docker-Host. Für einen entfernten Host starte auf deinem Arbeitsplatz einen SSH-Tunnel. Ersetze `benutzer@server` durch deinen SSH-Zugang zum Docker-Host.

```sh
ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 benutzer@server
```

Lasse das Terminal geöffnet und rufe [http://127.0.0.1:8787](http://127.0.0.1:8787) auf dem Arbeitsplatz auf. Für dauerhaften Netzwerkzugriff verwende einen Reverse Proxy mit TLS, eigener Zugangskontrolle, unverändertem Host-Header und fest eingestellter Paperless-Adresse.

<a id="config"></a>
## Einstellungen direkt in compose.yaml

Für den Standardbetrieb kannst du die Datei unverändert lassen. Wenn du bereits eine ältere Installation verwendest, übertrage vor dem Wechsel einen abweichenden Hostport, eine feste Paperless-Adresse oder einen Proxy-Hostnamen direkt in die neue Compose-Datei. Frühere Variablendateien sind ab Version 0.1.1 überflüssig.

**Hostport ändern** · Ersetze unter `ports` die mittlere Zahl. Die folgende Zeile macht Dedupe unter [http://127.0.0.1:8790](http://127.0.0.1:8790) erreichbar. Der Container verwendet weiterhin Port 8787.

```yaml
    ports:
      - "127.0.0.1:8790:8787"
```

**Feste Paperless-Adresse** · Entferne in der mitgelieferten Compose-Datei das Kommentarzeichen vor `environment` und `PAPERLESS_URL` und passe die Adresse an. Aktiviere `APP_HOSTNAME` nur bei einem Reverse Proxy. Trage dafür den Namen der Dedupe-Website ohne Protokoll und Port ein. Der Abschnitt steht unter `services.dedupe` auf derselben Ebene wie `ports`.

```yaml
    environment:
      PAPERLESS_URL: "https://paperless.example.de"
      APP_HOSTNAME: "dedupe.example.de"
```

Prüfe und übernimm die Änderungen im Installationsordner.

```sh
docker compose config --quiet
docker compose up -d --wait
```

## Aktualisieren und stoppen

Mit folgendem Befehl ruft Docker das aktuelle Image ab und aktualisiert den Container bei Bedarf. Der Tag bleibt immer `latest`. Ein laufender Container aktualisiert sich erst, wenn du den Befehl erneut ausführst.

```sh
docker compose up -d --pull always --wait
```

Status und Protokoll anzeigen mit `docker compose ps` und `docker compose logs --tail=80 dedupe`. Beenden mit `docker compose down`.

<a id="release"></a>
## Offline-Installation aus dem Release-Archiv

Verwende für diese Variante [Release v0.1.1 oder neuer](https://github.com/Heidelberger2000/paperless-dedupe/releases/latest). Ein Rechner mit Internetzugang kann die Dateien herunterladen und auf den Docker-Host übertragen.

1. Ermittle auf dem Docker-Host mit `docker info --format '{{.Architecture}}'` die Architektur. Wähle **amd64** bei `x86_64` oder `amd64`, **arm64** bei `aarch64` oder `arm64`.
2. Lade die `compose.yaml`, `SHA256SUMS` und genau ein passendes Image-Archiv herunter. Lege alle drei Dateien in einem Ordner ab.
3. Prüfe unter Linux mit `sha256sum -c --ignore-missing SHA256SUMS`, dass **beide** vorhandenen Dateien mit `OK` bestätigt werden. Unter Windows vergleiche die Ausgabe von `Get-FileHash -Algorithm SHA256 .\*.tar.gz, .\compose.yaml` mit `SHA256SUMS`. Bei Abweichungen abbrechen.
4. Importiere das komprimierte Archiv. Ersetze auf ARM64 im ersten Befehl `amd64` durch `arm64`.

```sh
docker load -i paperless-dedupe-linux-amd64.tar.gz
docker compose up -d --pull never --wait
docker compose ps
```

Das Archiv enthält das Image unter demselben lokalen Tag `latest` wie die Registry. Mit `--pull never` verwendet Docker diese lokale Kopie. Wiederhole zum Offline-Update den Import mit dem neuen Archiv und den Start mit `--pull never`. Bewahre das ältere Archiv für einen möglichen Rückwechsel auf.

<a id="build"></a>
## Optional aus dem Quellcode bauen

```sh
git clone https://github.com/Heidelberger2000/paperless-dedupe.git
cd paperless-dedupe
docker compose -f compose.yaml -f compose.build.yaml up -d --build --wait
```

Die zusätzliche Datei baut das lokale Image `paperless-dedupe:latest`. Verwende für diese Variante auch bei weiteren Compose-Befehlen beide `-f`-Optionen.

## Fehlerbehebung

| Problem | Lösung |
| --- | --- |
| Port belegt | Den Hostport unter `ports` ändern und bei Bedarf den SSH-Tunnel anpassen. |
| Paperless nicht erreichbar | Im Container verweist `localhost` auf Dedupe selbst. Nutze eine vom Container erreichbare HTTPS-Adresse oder unter Docker Desktop gegebenenfalls `host.docker.internal`. Prüfe Zertifikat und direkte Zieladresse. Weiterleitungen werden abgelehnt. |
| HTTP 401 oder 403 | Token und Dokumentberechtigungen in Paperless prüfen. Bei einem Reverse Proxy auch den Host-Header und `APP_HOSTNAME` prüfen. |
| Offline-Start meldet fehlendes Image | Das Archiv ab v0.1.1 mit `docker load` importieren. Den Tag mit `docker compose config --images` und `docker image ls` vergleichen. |
| `exec format error` | Prüfe die Architektur des Docker-Servers und lade das dazu passende Release-Archiv. |

Weitere Details stehen im [Handbuch zur Duplikaterkennung](README.md#erstes-archiv-prüfen) und in der [offiziellen Paperless-API-Dokumentation](https://docs.paperless-ngx.com/api/).
