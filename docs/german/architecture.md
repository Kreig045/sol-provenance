# Architektur

Die Ed25519-Signatur umfasst die Repository-ID, die Git-Objekt-ID und deren SHA‑256, den Schlüssel und die gemeldete Zuordnung. Signiert werden der Präfix `sol-provenance:commit:v1`, ein Nullbyte und kompaktes JSON mit sortierten Schlüsseln. Die Einträge bleiben lokal im JSONL-Format.

Die Blätter sind nach vollständiger Commit-ID sortiert. Eine Blattberechnung beginnt mit Byte `00`. Ein innerer Knoten beginnt mit `01`, gefolgt von den Hashes beider Kinder. Bei ungerader Anzahl wird der letzte Knoten dupliziert. Die gemeldeten hinzugefügten Zeilen ergeben einen KI-Anteil in Basispunkten.

Solana speichert die Wurzel, die Anzahl der Commits, den gemeldeten KI-Anteil, den Schlüssel des Maintainers, den optionalen Artefakt-Hash und den Slot. Ein Wiederholungsversuch behält den Veröffentlichungsindex.

<a name="upgrade-example"></a>

## Beispiel für ein Upgrade eines Anchor-Programms von v1 auf v2

Der aktuelle Prototyp erfasst signierte Commit-Attestierungen und prüft die Verankerung eines Releases. Das Beispiel zeigt, wie die geplante Upgrade-Sperre ein Programm eines Teams schützen soll, das Squads verwendet.

1. **v2 bauen.** Das Team baut einen festgelegten Git-Commit und hinterlegt den SHA-256-Hash der ausführbaren Datei beim Release. Der Release-Datensatz enthält auch die Merkle-Wurzel der signierten Git-Attestierungen. Ein reproduzierbarer Build erlaubt einen gesonderten Abgleich zwischen ausführbarer Datei und Quellcode.
2. **Prüfen und freigeben.** Die Person, die den Vorschlag erstellt, lädt v2 in einen Solana-Puffer, das temporäre Konto für die neue ausführbare Datei. Die Maintainer prüfen den Puffer-Hash und sehen Änderungen an Anchor-Instruktionen, Konten und Abhängigkeiten. Die Abstimmung in Squads genehmigt diesen Release für ein bestimmtes Programm und dessen aktuelle Bereitstellung.
3. **v2 installieren.** Die PDA der Sperre hält die Upgrade-Berechtigung. In der Upgrade-Transaktion berechnet die Sperre den Hash der Bytes, die der Solana-Loader installieren soll. Bei einer Übereinstimmung ruft sie den Loader auf. Wird mit derselben Freigabe eine andere Binärdatei eingereicht, weist die Sperre sie ab und v1 bleibt installiert.
4. **Ergebnis prüfen.** Ein Maintainer oder Auditor kann die installierten Bytes mit dem freigegebenen Hash abgleichen und signierte Berichte zum Release prüfen. Die Devnet-Demo prüft zuerst den falschen Puffer und danach v2 mit der noch ungenutzten Freigabe. Veröffentlicht werden Program ID, Freigabe, beide Transaktionssignaturen und die Befehle zur Wiederholung der Prüfungen.

Die [Spezifikation der Upgrade-Sperre](upgrade-guard.md) beschreibt Berechtigung und Wiederherstellung. Die [Roadmap](roadmap.md) enthält den Demoablauf und die Abnahmekriterien.

[Schnellstart](quickstart.md) · [Architektur](architecture.md) · [CLI-Referenz](cli-reference.md) · [Sicherheitsmodell](security-model.md) · [Roadmap](roadmap.md) · [Spezifikation der Upgrade-Sperre](upgrade-guard.md)
