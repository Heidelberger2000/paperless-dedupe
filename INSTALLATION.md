# Paperless Dedupe mit Docker installieren

Die Website läuft als eigener Container neben Paperless-ngx. Sie benötigt lediglich Zugriff auf dessen REST-API. Die Dokumente bleiben in Paperless. Das [Docker-Image](https://github.com/Heidelberger2000/paperless-dedupe/pkgs/container/paperless-dedupe) ist öffentlich. Du brauchst weder ein GitHub-Konto noch einen lokalen Build.

## Schnellstart mit Docker Compose

Lade die [Compose-Datei](https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/compose.yaml) als `compose.yaml` in einen leeren Ordner herunter. Öffne dort ein Terminal und führe folgenden Befehl aus.

```sh
docker compose up -d --wait
```

Öffne danach [http://127.0.0.1:8787](http://127.0.0.1:8787) und [verbinde Paperless-ngx](#start). Docker wählt die zur CPU passende Variante von `latest` automatisch. Bei einem entfernten Server hilft der [SSH-Tunnel](#remote).

| Umgebung | Passende Installation |
| --- | --- |
| Linux, NAS, Raspberry Pi (64 Bit) oder Docker Desktop | [Aus der Registry installieren](#registry) |
| Linux mit separatem Image-Archiv | [Release herunterladen](#release) |
| Windows oder macOS mit separatem Image-Archiv | [Manueller Download](#desktop) |
| Eigener Build aus dem Git-Repository | [Aus dem Quellcode bauen](#build) |

## Voraussetzungen

Docker mit Linux-Containern und aktuellem Compose-Plugin muss laufen. Prüfe beides auf dem Docker-Host.

```sh
docker info --format '{{.OSType}}/{{.Architecture}}'
docker compose version
```

Für `linux/x86_64` oder `linux/amd64` wähle **amd64**. Für `linux/aarch64` oder `linux/arm64` wähle **arm64**. Port 8787 muss auf dem Host frei sein. Die Anwendung bindet ihn an `127.0.0.1`. Für einen entfernten Docker-Host nutze den [SSH-Tunnel](#remote).

<a id="release"></a>
## 1. Release unter Linux ohne GitHub-Anmeldung installieren

Die folgenden Befehle in einer Bash-Sitzung ausführen. Sie wählen die Architektur des Docker-Servers aus und laden nur das passende Image. Die Versionsdatei legt für Compose den Tag des geladenen Images fest.

```bash
mkdir -p paperless-dedupe
cd paperless-dedupe
(
  set -eu
  case "$(docker info --format '{{.Architecture}}')" in
    x86_64|amd64) arch=amd64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) echo "Für diese Architektur gibt es kein fertiges Image."; exit 1 ;;
  esac
  base=https://github.com/Heidelberger2000/paperless-dedupe/releases/latest/download
  file="paperless-dedupe-linux-$arch.tar.gz"
  for asset in "$file" compose.yaml release.env SHA256SUMS; do
    curl -fL --retry 3 "$base/$asset" -o "$asset"
  done
  grep -F -e "  $file" -e '  compose.yaml' -e '  release.env' SHA256SUMS | sha256sum -c -
  docker load -i "$file"
  docker compose --env-file release.env config --quiet
  docker compose --env-file release.env up -d --pull never --wait
  docker compose --env-file release.env ps
)
```

Der Container sollte als `healthy` erscheinen. Weiter mit [Website öffnen](#start). Behalte `compose.yaml` und `release.env` im selben Verzeichnis. Verwende für eigene Einstellungen die [separate Konfiguration](#config).

<a id="desktop"></a>
## 2. Manueller Download für Docker Desktop und NAS

1. Unter [Releases](https://github.com/Heidelberger2000/paperless-dedupe/releases/latest) die Dateien `compose.yaml`, `release.env`, `SHA256SUMS` sowie **ein** passendes Image herunterladen. Wähle `paperless-dedupe-linux-amd64.tar.gz` oder `paperless-dedupe-linux-arm64.tar.gz`.
2. Alle vier Dateien im gleichen Ordner ablegen. Das Image komprimiert lassen. Ein Terminal in diesem Ordner öffnen.
3. Unter Windows die Prüfsummen in PowerShell mit `Get-FileHash -Algorithm SHA256 .\*.tar.gz, .\compose.yaml, .\release.env` ermitteln. Unter macOS `shasum -a 256 *.tar.gz compose.yaml release.env` verwenden. Die drei Ergebnisse mit `SHA256SUMS` vergleichen. Bei Abweichungen abbrechen.
4. Zum Starten diese Befehle ausführen. Auf ARM64 im ersten Befehl `amd64` durch `arm64` ersetzen.

```sh
docker load -i paperless-dedupe-linux-amd64.tar.gz
docker compose --env-file release.env up -d --pull never --wait
docker compose --env-file release.env ps
```

<a id="registry"></a>
## 3. Direkt aus der GitHub Container Registry installieren

Das Image heißt `ghcr.io/heidelberger2000/paperless-dedupe`. Der Tag `latest` folgt dem getesteten Stand von `main`. Releases tragen einen Versionstag wie `v0.1.0`. Mit `sha-<vollständige Commit-ID>` lässt sich ein bestimmter Build wählen. Docker wählt die Plattform automatisch aus.

Der Download funktioniert anonym. Gib den Paperless-Token ausschließlich in der Weboberfläche ein.

Lade die [Compose-Datei](https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/compose.yaml) in einen eigenen Ordner herunter. Unter Linux geht das direkt im Terminal.

```sh
mkdir -p paperless-dedupe
cd paperless-dedupe
curl -fL https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/compose.yaml -o compose.yaml
docker compose pull
docker compose up -d --wait
docker compose ps
```

Für einen einzelnen Container ohne Compose genügt alternativ dieser Befehl.

```sh
docker run -d --name paperless-dedupe --restart unless-stopped --init --read-only --cap-drop ALL --security-opt no-new-privileges:true -p 127.0.0.1:8787:8787 ghcr.io/heidelberger2000/paperless-dedupe:latest
```

<a id="build"></a>
## 4. Aus dem Quellcode bauen

```sh
git clone https://github.com/Heidelberger2000/paperless-dedupe.git
cd paperless-dedupe
docker compose -f compose.yaml -f compose.build.yaml up -d --build --wait
```

Das zusätzliche Compose-File wählt das lokal gebaute Image `paperless-dedupe:local`. Verwende bei weiteren Compose-Befehlen für diese Variante beide `-f`-Optionen.

<a id="start"></a>
## Website öffnen und Paperless verbinden

1. Öffne [http://127.0.0.1:8787](http://127.0.0.1:8787). Die Website startet im **Demo-Modus**. Du kannst einen Scan, die Mehrfachauswahl und eine simulierte Löschung ausprobieren. Der [Healthcheck](http://127.0.0.1:8787/health) liefert `{"ok":true}`.
2. Öffne in Paperless-ngx das Benutzermenü und **Mein Profil**. Kopiere den API-Token eines Kontos, das die gewünschten Dokumente lesen darf. Für den ersten Scan genügen Leserechte. Erzeuge nur dann einen neuen Token, wenn du noch keinen hast.
3. Öffne in Dedupe **Einstellungen**. Trage die Paperless-Basisadresse ohne `/api` ein, zum Beispiel `https://paperless.example.de`. Füge den Paperless-Token ein und wähle **Verbinden**.
4. Klicke **Scan starten**. Prüfe bei ähnlichen Dokumenten die OCR-Unterschiede und kontrolliere das vollständige Original in Paperless. Für eine echte Löschung sind Löschrechte erforderlich. Prüfe beim ersten Test mit entbehrlichen Testdokumenten, dass das gewünschte Exemplar erhalten bleibt und die gelöschte Kopie im Paperless-Papierkorb erscheint.

Die Anwendung speichert Token und Verlauf nur im Arbeitsspeicher. **Trennen** oder ein Neustart beendet die Sitzung. Der Healthcheck bestätigt die Erreichbarkeit von Dedupe. Die Paperless-Verbindung wird separat beim Verbinden geprüft.

<a id="remote"></a>
## Zugriff auf einen Server oder ein NAS

Ist Docker auf einem anderen Rechner installiert, starte auf deinem Arbeitsplatz einen SSH-Tunnel. Ersetze `benutzer@server` durch deinen SSH-Zugang zum Docker-Host.

```sh
ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 benutzer@server
```

Lasse das Terminal geöffnet und rufe [http://127.0.0.1:8787](http://127.0.0.1:8787) auf dem Arbeitsplatz auf. Für dauerhaften Netzwerkzugriff verwende einen Reverse Proxy mit TLS, eigener Zugangskontrolle, unverändertem Host-Header und fest eingestellter Paperless-Adresse. Die Anwendung selbst hat keine Benutzeranmeldung.

<a id="config"></a>
## Optionale Konfiguration

Lege eine Datei `.env` neben `compose.yaml` an. Nur benötigte Zeilen eintragen. Im Beispiel ist die Anwendung danach unter Port 8790 erreichbar.

```dotenv
DEDUPE_PORT=8790
PAPERLESS_URL=https://paperless.example.de
# APP_HOSTNAME=dedupe.example.de
```

- `DEDUPE_PORT` ist der Port auf dem Host. Der Port im Container bleibt 8787.
- `PAPERLESS_URL` legt eine feste Zieladresse für alle Sitzungen fest. Die Adresse muss aus dem Container erreichbar sein. Eine auch im Browser gültige Adresse ermöglicht direkte Links zu den Dokumenten.
- `APP_HOSTNAME` erlaubt einen zusätzlichen Hostnamen ohne Protokoll und Port für den Reverse Proxy.
- `DEDUPE_TAG` wählt beim Registry-Betrieb den Image-Tag. Bei der Download-Variante steht dieser Wert in `release.env`.

Bei der Download-Variante beide Dateien einlesen, sobald eine eigene `.env` existiert.

```sh
docker compose --env-file .env --env-file release.env up -d --pull never --wait
```

Beim Registry-Betrieb liest `docker compose up -d --wait` die Datei `.env` automatisch ein. Keine API-Token in Compose-Dateien oder Git eintragen.

## Aktualisieren, prüfen und stoppen

**Release-Download** · Lade die neue Version in einem separaten Ordner herunter und prüfe sie wie oben. Bewahre die alte Versionsdatei und das bisherige Image für einen Rückwechsel auf. Ersetze im bisherigen Installationsordner `compose.yaml` und `release.env` durch die geprüften neuen Dateien, importiere das neue Image mit `docker load -i DATEINAME.tar.gz` und wiederhole den Startbefehl. Eigene Einstellungen bleiben in `.env`. Für einen Rückwechsel die früheren Dateien und den früheren Tag verwenden.

**Registry** · Führe im Installationsordner `docker compose pull` und anschließend `docker compose up -d --wait` aus. Bei einem festen Versions-Tag zuvor `DEDUPE_TAG` anpassen.

**Diagnose und Stopp** · Für die Download-Variante gelten folgende Befehle. Bei der Registry-Variante `--env-file release.env` weglassen.

```sh
docker compose --env-file release.env ps
docker compose --env-file release.env logs --tail=80 dedupe
docker compose --env-file release.env down
```

| Problem | Lösung |
| --- | --- |
| `denied` beim Pull | Für den Release-Download das Image zuerst mit `docker load` importieren und mit `--env-file release.env` und `--pull never` starten. |
| Port belegt | `DEDUPE_PORT` ändern und bei Bedarf den SSH-Tunnel anpassen. |
| Paperless nicht erreichbar | Im Container verweist `localhost` auf Dedupe selbst. Nutze eine erreichbare HTTPS-Adresse oder unter Docker Desktop gegebenenfalls `host.docker.internal`. Prüfe Zertifikat und direkte Zieladresse. Weiterleitungen werden abgelehnt. |
| HTTP 401 oder 403 | Token und Dokumentberechtigungen in Paperless prüfen. Bei einem Reverse Proxy auch den Host-Header und `APP_HOSTNAME` prüfen. |
| `exec format error` | Prüfe die Architektur des Docker-Servers und lade das dazu passende Release-Archiv. |

Weitere Details stehen im [Handbuch zur Duplikaterkennung](README.md#erstes-archiv-prüfen) und in der [offiziellen Paperless-API-Dokumentation](https://docs.paperless-ngx.com/api/).
