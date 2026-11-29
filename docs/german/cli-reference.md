# CLI-Referenz

`init` legt den lokalen Speicher an. `keygen` erzeugt einen Schlüssel der Rolle `human` oder `agent`. `sign` signiert Commit und Zuordnung. `bundle` erstellt Merkle-Nachweise. `anchor` verankert auf `localnet` oder `devnet`. `verify` prüft Commit, Signatur und Nachweis.

Bei gemischten Beiträgen beide Angaben `--ai-lines` und `--human-lines` übergeben. Die Netzwerkprüfung benötigt `--network` und die vertrauenswürdige `--authority`, auf Devnet außerdem `--program-id`. `--artifact` speichert oder prüft den Datei-Hash. Alle Optionen stehen in `pvs --help`.

`artifactHashMatches` meldet, dass der Hash der Datei mit dem Beleg übereinstimmt. `artifactVerified` setzt zusätzlich voraus, dass der finalisierte Release mit `--network` geprüft wurde.

[Schnellstart](quickstart.md) · [Architektur](architecture.md) · [CLI-Referenz](cli-reference.md) · [Sicherheitsmodell](security-model.md)
