# Schnellstart

Installiere Git und Node.js ab Version 22. Führe im Projektstamm `npm --prefix cli ci` und `npm --prefix cli run build` aus. Verwende `node /absoluter/pfad/cli/dist/index.js` als `pvs` in einer Git-Arbeitskopie mit mindestens einem Commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

Die [vollständige Demo](../english/quickstart.md#run-the-full-prototype) signiert fünf Commits, veröffentlicht einen Anker und prüft Transaktion, Artefakt und Manipulation des Protokolls.

[Architektur](architecture.md) · [CLI-Referenz](cli-reference.md) · [Sicherheitsmodell](security-model.md)
