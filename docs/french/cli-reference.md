# Référence de la CLI

`init` prépare le stockage local. `keygen` crée une clé de rôle `human` ou `agent`. `sign` signe le commit et l’attribution. `bundle` construit les preuves de Merkle. `anchor` publie sur `localnet` ou `devnet`. `verify` contrôle le commit, la signature et la preuve.

Pour une contribution mixte, indiquez `--ai-lines` et `--human-lines` ensemble. La vérification en réseau requiert `--network` et la clé de confiance `--authority`, ainsi que `--program-id` sur Devnet. `--artifact` enregistre ou vérifie le hachage du fichier. Consultez `pvs --help`.

`artifactHashMatches` indique que le hachage du fichier correspond à celui du reçu. `artifactVerified` exige aussi la vérification de la publication finalisée avec `--network`.

[Démarrage rapide](quickstart.md) · [Architecture](architecture.md) · [Référence de la CLI](cli-reference.md) · [Modèle de sécurité](security-model.md)
