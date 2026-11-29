# Roadmap

Der aktuelle Prototyp signiert Attestierungen für Git-Commits, verankert sie gebündelt in Solana und prüft den finalisierten Release und, falls vorhanden, den Hash des Builds. Die [lokale Demo](quickstart.md#local-demo) zeigt diesen Ablauf. Die folgenden Meilensteine beschreiben die geplanten Arbeiten.

## Devnet-Demo

Verwenden Sie ein kleines Anchor-Testprogramm mit zwei unterscheidbaren Versionen. Bauen Sie beide aus einem frischen Klon und geben Sie den Hash einer Version frei. Führen Sie das Upgrade über die PDA der Upgrade-Sperre aus, der die Upgrade-Berechtigung des Testprogramms übertragen wurde.

Veröffentlichen Sie die Program ID, die Befehle, den signierten Release-Datensatz und die Transaktionssignaturen. Die freigegebene Binärdatei muss installiert werden. Eine andere Binärdatei muss bei derselben Release-Freigabe vor dem Aufruf des Loaders abgewiesen werden. Prüfen Sie nach jedem Versuch die installierte Version und die ausführbaren Bytes. Halten Sie die Dateigröße und die verbrauchten Compute Units der erfolgreichen Transaktion fest.

Die Demo umfasst einen einzelnen Freigabeablauf. Die geförderten Meilensteine betreffen die Verwaltung im Team, Schutzmaßnahmen für den Produktivbetrieb und die Einführung durch weitere Teams.

## Meilenstein 1 — Release-Freigaben und private Beweise

Führen Sie einen Freigabeschwellenwert für unterschiedliche Schlüssel berechtigter Maintainer ein. Binden Sie jede Freigabe an das Zielprogramm, dessen Bereitstellung und den Hash der ausführbaren Datei. Bestehende Release-Datensätze bleiben lesbar. Ergänzen Sie Merkle-Beweise mit Salt, damit Prüfer einzelne Attestierungen ohne den restlichen Verlauf prüfen können.

**Abnahmekriterien.** Die Tests decken ein Zwei-von-drei-Quorum, doppelte und widerrufene Schlüssel sowie die Wiederverwendung einer Freigabe für ein anderes Programm oder eine andere Bereitstellung ab. Ein Empfänger kann ein offengelegtes Blatt mit seinem Datensatz, Salt, Beweis und der verankerten Wurzel prüfen. Ein geänderter Datensatz oder Salt führt zum Fehlschlag.

## Meilenstein 2 — Upgrade-Sperre und Prüfung in Squads

Führen Sie das geschützte Upgrade über Squads v4 aus. Ergänzen Sie die CLI um eine Prüfung vor der Abstimmung. Sie vergleicht den geplanten mit dem aktuellen Release, zeigt den freigegebenen und den tatsächlichen Puffer-Hash und weist auf Änderungen an Anchor IDL und Abhängigkeiten hin. Dokumentieren Sie Übergabe und Wiederherstellung der Berechtigung. Messen Sie den Aufwand anhand echter Builds und prüfen Sie die Regeln zu Berechtigungen und zur Wiederverwendung von Freigaben.

**Abnahmekriterien.** Ein in Squads genehmigter Devnet-Vorschlag installiert den freigegebenen Puffer. Ein ebenfalls genehmigter Vorschlag mit anderen Bytes scheitert. Die Tests decken veraltete Freigaben, den direkten Loader-Aufruf ohne Signatur der Sperre sowie den dokumentierten Wiederherstellungsablauf ab. Veröffentlichen Sie die getestete Größenspanne, die gemessenen Compute Units und ein Prüfbeispiel mit einer IDL-Änderung.

## Meilenstein 3 — Verifizierte Builds und externe Attestierungen

Veröffentlichen Sie eine CI-Integration, die aus einer festgelegten Quellrevision einen verifizierten Build und einen Release-Datensatz erstellt. Auditoren oder Analysewerkzeuge können den signierten Hash ihres Berichts einem Release zuordnen. Zeigen Sie dem Prüfer die Herkunft des Berichts und den Signaturschlüssel an.

**Abnahmekriterien.** Das öffentliche Beispiel lässt sich aus einem frischen Checkout reproduzieren. Das Prüfwerkzeug ordnet den Build dem Release zu, akzeptiert einen gültigen Bericht eines konfigurierten Unterzeichners und weist einen für eine andere Binärdatei signierten Bericht zurück. Das Beispiel funktioniert ohne gehosteten Analysedienst.

## Meilenstein 4 — Öffentliches Prüfwerkzeug und Pilotprojekt

Ergänzen Sie ein Browser-Werkzeug zur Prüfung von Release-Datensätzen und offengelegten Beweisen. Veröffentlichen Sie eine Anleitung zur Bereitstellung des Testprogramms und erproben Sie sie auf Devnet mit einem unabhängigen Solana-Maintainer. Erfassen Sie Integrationsprobleme und dokumentieren Sie die unterstützte Toolchain sowie die Bereitstellungsgrenzen.

**Abnahmekriterien.** Das Werkzeug zeigt den freigegebenen und den installierten Hash sowie die prüfbaren Attestierungen. Ein zweites Team kann die Anleitung von einem frischen Checkout aus durchspielen und sowohl das erfolgreiche als auch das abgelehnte Upgrade nachvollziehen. Veröffentlichen Sie die Anleitung, die Ergebnisse und die bekannten Einschränkungen.

## Weitere Arbeiten

MCP- und Editor-Integrationen können die Prüf- und Signaturschnittstellen wiederverwenden, sobald diese stabil sind. Die Bereitstellung auf Mainnet hängt von der Sicherheitsprüfung, der Wiederherstellungsübung und den Ergebnissen des Pilotprojekts ab.
