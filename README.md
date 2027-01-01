# Paperless Dedupe

Deutschsprachige Webanwendung zur Prüfung und Stapellöschung von Duplikaten in Paperless-ngx. Die lokale Demo ändert nur Beispieldaten. Die Anwendung benötigt weder eine Datenbank noch einen externen KI-Dienst.

[**Installation mit Docker**](INSTALLATION.md) · [Fertige Images für AMD64 und ARM64](https://github.com/Heidelberger2000/paperless-dedupe/releases/latest) · [Builds und Tests](https://github.com/Heidelberger2000/paperless-dedupe/actions/workflows/docker.yml)

![Dokumentvergleich in der Demo](docs/desktop.png)

## Start mit Docker Compose

Das [öffentliche Docker-Image](https://github.com/Heidelberger2000/paperless-dedupe/pkgs/container/paperless-dedupe) unterstützt Linux auf AMD64 und ARM64. Lade nur die [docker.yaml](https://raw.githubusercontent.com/Heidelberger2000/paperless-dedupe/main/docker.yaml) in einen leeren Ordner. Sie verwendet immer `ghcr.io/heidelberger2000/paperless-dedupe:latest`. Alle Einstellungen stehen direkt in der Compose-Datei oder in der Weboberfläche.

```sh
docker compose -f docker.yaml up -d --pull always --wait
docker compose -f docker.yaml ps
```

Öffne [http://127.0.0.1:8787](http://127.0.0.1:8787) und wähle **Einstellungen**. Die [Installationsanleitung](INSTALLATION.md) erklärt die Verbindung zu Paperless-ngx, den Zugriff auf einen entfernten Docker-Host, die Installation aus einem Release-Archiv und Updates.

### Optional selbst bauen

Wer direkt aus dem Quellcode bauen möchte, führt im Projektordner diese Befehle aus.

```sh
docker compose -f docker.yaml -f compose.build.yaml config --quiet
docker compose -f docker.yaml -f compose.build.yaml up -d --build --wait
docker compose -f docker.yaml -f compose.build.yaml ps
```

Sobald der Dienst als `healthy` erscheint, [die Website öffnen](http://127.0.0.1:8787). Beenden mit `docker compose -f docker.yaml -f compose.build.yaml down`. Ein Neustart verwirft alle Sitzungen.

## Start mit Node.js

Node.js 22 oder neuer genügt. Es gibt keine npm-Abhängigkeiten.

```sh
node server.js
```

[Lokale Website](http://127.0.0.1:8787) öffnen. Mit Strg+C beenden. Die Variable `PORT` ändert den Port. Unter PowerShell beispielsweise `$env:PORT='8788'` vor dem Start setzen.

## Erstes Archiv prüfen

1. **Einstellungen** öffnen. Eine Paperless-Basisadresse wie `https://paperless.example.de` und den API-Token aus „Mein Profil“ eingeben. Die API-Adresse muss vom Server aus erreichbar sein. Für den ersten Test ist ein Konto mit reinem Lesezugriff sinnvoll. Für Löschungen braucht es zusätzlich die entsprechenden Rechte auf den jeweiligen Dokumenten.
2. **Verbinden** und **Scan starten**. Die Erkennung verwendet standardmäßig 90 % OCR-Ähnlichkeit. Unter Einstellungen lassen sich 75 bis 100 % wählen oder die Textsuche ausschalten. Ein neuer Scan übernimmt die Einstellung. Ein Abbruch behält das letzte vollständige Ergebnis.
3. Eine Gruppe öffnen und Titel, Datum, ID, Dateigröße, Tag-Anzahl, Archivnummer und Seiten prüfen, soweit die API sie liefert. Die Vorschau zeigt das Paperless-Vorschaubild. Über das externe Link-Symbol das vollständige Dokument in Paperless öffnen. Im Zweifel die Originale in Paperless vergleichen, insbesondere bei mehrseitigen Dateien.
4. Das älteste hinzugefügte Dokument ist zunächst zum Behalten vorgesehen. Bei zwei Dateien wechselt der Doppelpfeil das Exemplar. Bei größeren Gruppen **Behalten** am gewünschten Dokument wählen. **Überspringen** stellt die Gruppe für den aktuellen Seitenbesuch zurück. Der Filter zeigt zurückgestellte Gruppen wieder an.
5. Die Kontrollkästchen links markieren die Kopien ganzer Gruppen. **Alle identischen auswählen** bezieht sich auf gefilterte Gruppen mit übereinstimmenden Originalprüfsummen und Größen. Die Auswahl bleibt beim Wechsel des Filters bestehen. Bei größeren Gruppen lassen sich einzelne Kopien markieren. Für Gruppen mit OCR-Treffern ist zuerst die Sichtprüfung zu bestätigen.
6. **Auswahl löschen** öffnet die vollständige Liste aller betroffenen IDs, einschließlich zuvor markierter und jetzt ausgefilterter Gruppen. Die Schaltfläche direkt unter einem Vergleich betrifft nur die angezeigte Gruppe. Erst **Jetzt löschen** sendet Löschaufträge. Die Anwendung leert den Paperless-Papierkorb nie. Eine Wiederherstellung erfolgt in Paperless vor Ablauf der dort konfigurierten Aufbewahrungsfrist.

![Prüfung ähnlicher Scans](docs/ocr.png)

## Erkennung und Grenzen

- Der Server ruft die Dokumentliste seitenweise und pro Dokument die Metadaten ab. Standardmäßig maximal drei Metadatenanfragen laufen pro Scan gleichzeitig. Umfangreiche Archive können entsprechend lange dauern. Erkennbare Dateiversionen, Wurzeldokumente mit weiteren Versionen und gelöschte Dateien sind ausgeschlossen.
- Gleiche `original_checksum` und `original_size` bilden eine Dateigruppe. Archive, Tags, Notizen und Berechtigungen der Dokumente können trotzdem verschieden sein. Beim Löschen erfolgt keine Übertragung dieser Daten.
- Der Textabgleich normalisiert Unicode, Großschreibung, Leerraum und Satzzeichen im vorhandenen Paperless-Text. Standardmäßig ab 24 Wörtern und 12 unterschiedlichen Dreierfolgen ermittelt er den Sørensen-Dice-Wert über bis zu 2.048 sortierte Fingerabdrücke von Wortfolgen. Ein Index grenzt die Kandidaten ein. Die Anzeige nennt den kleinsten Vergleichswert innerhalb der Gruppe von Dateivertretern. Bei Überlappungen wird die beste passende Gruppe gewählt. Gemischte Gruppen gelten als OCR-Treffer.
- 100 % Textähnlichkeit beweist keine Dateigleichheit. Andere Rechnungsnummern, Beträge oder Unterschriften können entscheidend sein. Die Zahlenhinweise zeigen je Datei bis zu acht abweichende Werte aus den ersten 200 unterschiedlichen Zahlen. Der Textvergleich markiert fehlende Wörter und Zahlen. Reihenfolge und Wiederholungen bleiben bei dieser Markierung unberücksichtigt. Es gibt keine eigene Bilderkennung oder erneute OCR.
- Das Einsparpotenzial summiert die Originalgrößen aller vorgeschlagenen Kopien. Papierkorb, Archivdateien und interne Speicherverwaltung beeinflussen den tatsächlich freigegebenen Platz.
- Vor jedem einzelnen DELETE werden der Löschkandidat und ein verbleibendes Exemplar neu eingelesen. Mindestens eine Datei muss je Gruppe bleiben. Bei Änderungen oder Fehlern hält der Stapel an. Bereits bestätigte Löschungen stehen im Sitzungsverlauf. Nach einem Verbindungsabbruch den Zustand per Scan und in Paperless prüfen. Prüfung und Löschung bilden keine atomare Transaktion. Parallele Änderungen am Archiv vermeiden.
- Die Demo verwendet vorbereitete Gruppen und Beispielwerte. Sie simuliert auch Löschungen und kann in den Einstellungen zurückgesetzt werden.

## Betrieb und Datenschutz

Die [zentrale Konfiguration](INSTALLATION.md#config) umfasst auch API-Token, Passwortschutz, OCR, Scanverhalten und Löschgrenzen. Die Anwendung ist für den lokalen Einzelplatz gedacht. Die Compose-Datei veröffentlicht den Port ausschließlich auf der Loopback-Adresse. Der Container läuft ohne Root-Rechte, mit schreibgeschütztem Dateisystem und ohne zusätzliche Linux-Capabilities. Optional schützt ein gemeinsames Passwort den Dienst. Er kann die im Verbindungsdialog angegebene Adresse vom Server aus aufrufen. Keinen ungeschützten Zugang aus dem LAN oder Internet einrichten.

Den Hostport änderst du direkt unter `ports` in der [docker.yaml](docker.yaml). Für eine feste Paperless-Adresse und einen zusätzlichen Hostnamen gibt es dort einen auskommentierten `environment`-Abschnitt. Für den Zugriff über einen Reverse Proxy vorher eine feste Paperless-Adresse, Zugangskontrolle und TLS einrichten. Den ursprünglichen Host-Header weiterreichen. [Konfigurationsbeispiele](INSTALLATION.md#config)

Im Container bezeichnet localhost den Container selbst. Eine vom Container und vom Browser erreichbare HTTPS-Adresse vereinfacht auch die Links zum vollständigen Dokument. Für lokale Paperless-Installationen unter Docker Desktop kann `host.docker.internal` als Ziel dienen, sofern Paperless dort erreichbar ist. Zertifikatsprüfung ist aktiv. Weiterleitungen werden abgelehnt.

Bei manueller Anmeldung sendet der Browser den Token an den lokalen Server. Ein in docker.yaml eingetragener Token bleibt serverseitig verfügbar. Dieser hält ihn im Arbeitsspeicher und sendet ihn an die konfigurierte Paperless-Instanz. Sitzungen verwenden ein HttpOnly-Cookie. **Trennen** entfernt die aktuelle Sitzung. Inaktive Sitzungen verfallen nach etwa zwei Stunden. Verlauf und Treffer sind flüchtig. Vorschaubilder können bis zu zwei Minuten im privaten Browsercache bleiben. Kein Token gehört ins Projektarchiv.

## Prüfung und Referenzen

```sh
node --test
```

Die Tests starten lokale HTTP-Server mit erfundenen Daten. Sie prüfen Erkennung, Pagination, Zugriff, Abbruch, Auswahlregeln, geänderte Dateien und Teilfehler. Für einen Abnahmetest ein Testarchiv mit zwei ähnlichen Scans verwenden, zuerst die IDs vergleichen und anschließend ausschließlich die Testkopie in den Papierkorb verschieben und dort wiederherstellen.

[Paperless-ngx REST API](https://docs.paperless-ngx.com/api/) · [Dokumentversionen und Papierkorb](https://docs.paperless-ngx.com/usage/#document-trash) · [Mobile Ansicht](docs/mobile.png)

Die lokal eingebundenen Schriften und Symbole unterliegen den mitgelieferten Lizenzen [Inter](LICENSE-inter) und [Lucide](LICENSE-lucide).
