# Démarrage rapide

Installez Git et Node.js 22 ou une version ultérieure. À la racine du projet, exécutez `npm --prefix cli ci` puis `npm --prefix cli run build`. Utilisez `node /chemin/absolu/cli/dist/index.js` comme commande `pvs`. Exécutez les étapes dans un dépôt Git qui contient au moins un commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

La [démonstration complète](../english/quickstart.md#run-the-full-prototype) signe cinq commits, publie un ancrage et vérifie la transaction, l’artefact et la détection d’une altération du journal.

[Architecture](architecture.md) · [Référence de la CLI](cli-reference.md) · [Modèle de sécurité](security-model.md)
