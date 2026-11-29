# Architektur

Die Ed25519-Signatur umfasst die Repository-ID, die Git-Objekt-ID und deren SHA‑256, den Schlüssel und die gemeldete Zuordnung. Signiert werden der Präfix `sol-provenance:commit:v1`, ein Nullbyte und kompaktes JSON mit sortierten Schlüsseln. Die Einträge bleiben lokal im JSONL-Format.

Die Blätter sind nach vollständiger Commit-ID sortiert. Eine Blattberechnung beginnt mit Byte `00`. Ein innerer Knoten beginnt mit `01`, gefolgt von den Hashes beider Kinder. Bei ungerader Anzahl wird der letzte Knoten dupliziert. Die gemeldeten hinzugefügten Zeilen ergeben einen KI-Anteil in Basispunkten.

Solana speichert die Wurzel, die Anzahl der Commits, den gemeldeten KI-Anteil, den Schlüssel des Maintainers, den optionalen Artefakt-Hash und den Slot. Ein Wiederholungsversuch behält den Veröffentlichungsindex.

[Schnellstart](quickstart.md) · [Architektur](architecture.md) · [CLI-Referenz](cli-reference.md) · [Sicherheitsmodell](security-model.md) · [Roadmap](roadmap.md) · [Spezifikation der Upgrade-Sperre](upgrade-guard.md)
