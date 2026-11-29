# Architecture

La signature Ed25519 couvre l’identifiant du dépôt, l’identifiant et le SHA‑256 de l’objet Git, la clé et l’attribution déclarée. Le message signé comprend le préfixe `sol-provenance:commit:v1`, un octet nul et le JSON compact dont les clés sont triées. Le journal local est au format JSONL.

Les feuilles sont triées par identifiant de commit complet. Leur calcul commence par l’octet `00`. Le calcul d’un parent commence par `01`, puis combine les deux hachages enfants. Un niveau impair duplique le dernier nœud. La part déclarée de l’IA est calculée en points de base à partir des lignes ajoutées.

Solana conserve la racine, le nombre de commits, la part déclarée de l’IA, la clé du responsable, le hachage facultatif de l’artefact et le créneau d’exécution. Le client réutilise l’indice de publication lors d’une nouvelle tentative.

[Démarrage rapide](quickstart.md) · [Architecture](architecture.md) · [Référence de la CLI](cli-reference.md) · [Modèle de sécurité](security-model.md) · [Feuille de route](roadmap.md) · [Spécification du garde de mise à niveau](upgrade-guard.md)
