# Schnellstart

Installiere Git und Node.js ab Version 22. Führe im Projektstamm `npm --prefix cli ci` und `npm --prefix cli run build` aus. Verwende `node /absoluter/pfad/cli/dist/index.js` als `pvs` in einer Git-Arbeitskopie mit mindestens einem Commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

Die [vollständige Demo](../english/quickstart.md#run-the-full-prototype) signiert fünf Commits, veröffentlicht einen Anker und prüft Transaktion, Artefakt und Manipulation des Protokolls.

[Architektur](architecture.md) · [CLI-Referenz](cli-reference.md) · [Sicherheitsmodell](security-model.md) · [Roadmap](roadmap.md) · [Spezifikation der Upgrade-Sperre](upgrade-guard.md)

<a name="windows-demo"></a>

## Lokale Demo unter Windows x64

Entpacken Sie das portable Windows-x64-Paket und starten Sie `run-demo.cmd`. Das Paket enthält die Werkzeuge und SBF-Dateien und startet einen lokalen Validator. Siehe [Start- und Paketanleitung](../english/quickstart.md#windows-demo).

[Lokale Demo unter Linux x86_64 bauen und ausführen](../english/quickstart.md#linux-demo).

<a name="local-demo"></a>

## Lokale Demo

Die Demo signiert fünf Commits, verankert einen Release und prüft die finalisierte Transaktion und die Build-Datei. Sie zeigt auch, dass Änderungen am signierten Verlauf oder an der Datei erkannt werden. Die [Befehle für die Demo](../english/quickstart.md#run-the-full-prototype) sind auf Englisch verfügbar.
