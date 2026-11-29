# Spezifikation der Upgrade-Sperre

Status: Entwurf. Das [aktuelle Release-Format](architecture.md) kann optional einen Artefakt-Hash verankern. Die Verankerung allein verleiht keine Upgrade-Berechtigung.

## Release-Freigabe

Eine Freigabe verknüpft die Repository- und Release-IDs mit der Program ID des Ziels, dem Slot der aktuellen Bereitstellung sowie dem SHA-256-Hash und der Byte-Länge der vorgeschlagenen ausführbaren Datei. Prüfen Sie, ob die ProgramData-Adresse zum Zielprogramm gehört. Die Freigabe wird auf dem Zielcluster erteilt und gilt für genau ein erfolgreiches Upgrade. Eine Änderung der aktuellen Bereitstellung macht ausstehende Freigaben dafür ungültig.

Die Sperre akzeptiert Freigaben des konfigurierten Maintainer-Quorums oder eines konfigurierten Squads-Vaults. Mit Squads ruft der Vorschlag die Sperre mit den genauen Freigabedaten auf, und Squads setzt sein Mitgliederquorum durch. Die PDA der Sperre hält die Upgrade-Berechtigung und signiert den Loader-Aufruf. Eine Änderung der Freigaberegeln macht ungenutzte Freigaben nach den alten Regeln ungültig.

## Ausführung

Prüfen Sie die Freigabe, das Zielprogramm, die Loader-Eigentümerschaft der Konten, ProgramData und die Pufferberechtigung. Berechnen Sie den Hash der Codebytes im Loader-Puffer ohne den Konto-Header. Vergleichen Sie Hash und Byte-Länge mit den freigegebenen Werten. Beginnen Sie mit einem Puffer, dessen Codebereich genau die freigegebene Länge hat. Verwenden Sie für die Prüfung und den Loader-Aufruf denselben Puffer in einer Transaktion. Verbrauchen Sie die Freigabe erst bei einem erfolgreichen Upgrade.

Berechnen Sie nach dem Upgrade den Hash des ausführbaren Codes in ProgramData anhand der freigegebenen Länge. Alle übrigen Bytes müssen Nullfüllung sein. Unterscheiden Sie den Hash der exakten Bytes von dem Hash, den `solana-verify` ausgibt. Dokumentieren Sie die Umrechnungs- oder Vergleichsregeln anhand von Testfällen mit nachgestellten Nullbytes.

Beginnen Sie mit loader-v3 auf Devnet. Erfassen Sie die verbrauchten Compute Units und die größte Dateigröße, die vollständig mit Sperre und Loader getestet wurde. Weisen Sie Puffer außerhalb des unterstützten Bereichs vor dem Loader-Aufruf zurück. Die Grenzen für den Produktivbetrieb ergeben sich aus den Messungen.

## Release-Prüfung

Vor der Abstimmung zeigt die CLI Zielprogramm und Cluster, den aktuellen und geplanten Release oder Commit, den Freigabestatus, den erwarteten Build-Hash, den tatsächlichen Puffer-Hash und das Vergleichsergebnis. Eine Abweichung ist ein Fehler. Fehlende Daten werden als nicht verfügbar gekennzeichnet.

Wenn beide Releases eine Anchor IDL bereitstellen, vergleichen Sie die Namen der Instruktionen, die Typen und Reihenfolge ihrer Argumente und die Listen der benötigten Konten. Markieren Sie entfernte Instruktionen sowie Änderungen an benötigten Konten, Signatur- oder Schreibkennzeichen und Argumenten. Wenn beide Quellrevisionen verfügbar sind, zeigen Sie an, ob sich `Cargo.lock` geändert hat. Diese Informationen unterstützen die Prüfung. Die Unterschiede betreffen die angegebenen Dateien. Die Maintainer prüfen weiterhin das Programmverhalten und die Abhängigkeiten. Enthält der Release Hashes für die Dateien, gleichen Sie diese ab, bevor Sie die Dateien als verifiziert anzeigen.

## Nachweise und Offenlegung

Eine externe Attestierung nennt den Release, das Zielprogramm, den Hash der ausführbaren Datei, den Hash des Berichts und den Unterzeichner. Das Prüfwerkzeug prüft sie anhand des erwarteten Unterzeichners oder der konfigurierten Regeln. Die Signatur belegt, wer die genannten Bytes attestiert hat. Die Einschätzung der Qualität und der Ergebnisse eines Audits hängt vom Vertrauen in den Unterzeichner ab.

Verwenden Sie für Blätter mit Salt ein versioniertes Beweisformat. Erzeugen Sie pro Blatt einen eigenen zufälligen Salt und bewahren Sie ihn bis zur Offenlegung mit den privaten Beweisdaten auf. Der offengelegte Datensatz und sein Beweis belegen die Aufnahme in den verankerten Baum. Die übrigen Datensätze bleiben privat. Der Beweis bezieht sich nur auf das offengelegte Blatt und belegt nicht, dass der gesamte Release einer Richtlinie entspricht. Das aktuelle Baumformat bleibt prüfbar.

## Vertrauen und Wiederherstellung

Die Sperre kann den Hashabgleich durchsetzen, solange ihre PDA die Upgrade-Berechtigung des Zielprogramms hält und ihr Code und ihre Konfiguration der vorgesehenen Governance unterliegen. Die Freigabe zeigt, dass die konfigurierte Instanz den Hash freigegeben hat. Ein reproduzierbarer Build oder eine unabhängige Build-Attestierung liefert einen gesonderten Nachweis für die Zuordnung zum Quellcode.

Dokumentieren Sie, wie eine ungenutzte Freigabe widerrufen, der Kreis der Freigabeberechtigten geändert und die Kontrolle über ein Testprogramm wiederhergestellt wird. Zeigen Sie die Wiederherstellung mit derselben Governance wie bei Upgrades. Wird der PDA der Sperre die Upgrade-Berechtigung entzogen, endet ihre Durchsetzung. Das Prüfwerkzeug muss daher die aktuelle Berechtigung getrennt vom Freigabeverlauf anzeigen.

Siehe [Bereitstellung von Solana-Programmen](https://solana.com/developers/docs/core/programs/program-deployment), [Programmverwaltung in Squads](https://docs.squads.so/main/navigating-your-squad/developers-assets/programs) und [Solana Verified Builds](https://solana.com/developers/docs/programs/verified-builds).
