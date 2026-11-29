# Démarrage rapide

Installez Git et Node.js 22 ou une version ultérieure. À la racine du projet, exécutez `npm --prefix cli ci` puis `npm --prefix cli run build`. Utilisez `node /chemin/absolu/cli/dist/index.js` comme commande `pvs`. Exécutez les étapes dans un dépôt Git qui contient au moins un commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

La [démonstration complète](../english/quickstart.md#run-the-full-prototype) signe cinq commits, publie un ancrage et vérifie la transaction, l’artefact et la détection d’une altération du journal.

[Architecture](architecture.md) · [Référence de la CLI](cli-reference.md) · [Modèle de sécurité](security-model.md) · [Feuille de route](roadmap.md) · [Spécification du garde de mise à niveau](upgrade-guard.md)

<a name="windows-demo"></a>

## Lancer la démonstration locale sur Windows x64

Extrayez le paquet portable Windows x64 et lancez `run-demo.cmd`. Le paquet contient les outils et les fichiers SBF et lance un validateur local. Consultez les [instructions de lancement et de préparation](../english/quickstart.md#windows-demo).

[Compiler et lancer la démonstration locale sous Linux x86_64](../english/quickstart.md#linux-demo).

<a name="local-demo"></a>

## Démonstration locale

La démonstration signe cinq commits, ancre un enregistrement de version et vérifie la transaction finalisée et l'artefact. Elle vérifie aussi que toute modification des données signées ou de l'artefact est détectée. Consultez les [commandes de la démonstration](../english/quickstart.md#run-the-full-prototype) en anglais.
