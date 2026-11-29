# Architecture

La signature Ed25519 couvre l’identifiant du dépôt, l’identifiant et le SHA‑256 de l’objet Git, la clé et l’attribution déclarée. Le message signé comprend le préfixe `sol-provenance:commit:v1`, un octet nul et le JSON compact dont les clés sont triées. Le journal local est au format JSONL.

Les feuilles sont triées par identifiant de commit complet. Leur calcul commence par l’octet `00`. Le calcul d’un parent commence par `01`, puis combine les deux hachages enfants. Un niveau impair duplique le dernier nœud. La part déclarée de l’IA est calculée en points de base à partir des lignes ajoutées.

Solana conserve la racine, le nombre de commits, la part déclarée de l’IA, la clé du responsable, le hachage facultatif de l’artefact et le créneau d’exécution. Le client réutilise l’indice de publication lors d’une nouvelle tentative.

<a name="upgrade-example"></a>

## Exemple de mise à niveau d’un programme Anchor de v1 à v2

Le prototype actuel enregistre des attestations de commits signées et vérifie l’ancrage d’une version. L’exemple montre comment le garde prévu protégerait la mise à niveau d’un programme maintenu par une équipe utilisant Squads.

1. **Compiler v2.** L’équipe compile un commit Git fixé à l’avance et associe le SHA-256 du binaire à la version. L’enregistrement de version contient aussi la racine des attestations Git signées. Reproduire le build permet de vérifier séparément le lien entre le binaire et le code source.
2. **Examiner et approuver.** L’auteur de la proposition charge v2 dans un tampon Solana, le compte temporaire qui contient le nouvel exécutable. Les mainteneurs vérifient le hachage du tampon et repèrent les changements d’instructions, de comptes Anchor et de dépendances. Le vote dans Squads autorise cette version pour un programme donné et son déploiement actuel.
3. **Installer v2.** Le PDA du garde détient l’autorité de mise à niveau du programme. Dans la transaction, le garde calcule le hachage des octets que le chargeur Solana doit installer. Si le hachage correspond, il appelle le chargeur. Si la même approbation est présentée avec un autre binaire, le garde le rejette et v1 reste installée.
4. **Vérifier le résultat.** Un mainteneur ou un auditeur peut comparer les octets installés au hachage approuvé et vérifier les rapports signés associés à la version. La démonstration sur Devnet testera d’abord le mauvais tampon, puis v2 avec l’approbation encore inutilisée. Elle publiera le Program ID, l’approbation, les signatures des deux transactions et les commandes pour reproduire les vérifications.

La [spécification du garde](upgrade-guard.md) décrit les règles d’autorité et de récupération. La [feuille de route](roadmap.md) présente la démonstration et les critères d’acceptation.

[Démarrage rapide](quickstart.md) · [Architecture](architecture.md) · [Référence de la CLI](cli-reference.md) · [Modèle de sécurité](security-model.md) · [Feuille de route](roadmap.md) · [Spécification du garde de mise à niveau](upgrade-guard.md)
