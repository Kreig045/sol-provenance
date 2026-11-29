# Modèle de sécurité

## Modèle de menace et hypothèses de confiance

- **Clé et déclaration.** Une signature Ed25519 désigne la clé qui a signé le manifeste du commit et permet de détecter une modification des octets signés. Le lien entre cette clé et une personne ou un agent exige une preuve indépendante. Quiconque contrôle la clé privée peut signer des indications d’attribution ou de relecture erronées.
- **Ancrage et temps.** Une inscription finalisée sur Solana contient l’attestation du responsable et le créneau d’exécution. Une signature valide et une preuve de Merkle démontrent que l’enregistrement signé correspondant existait au plus tard à ce créneau. L’heure du réseau est approximative. L’heure locale de signature est déclarée par le signataire.
- **Portée de la vérification.** Le contrat conserve la racine et les mesures déclarées. Le contrôle de l’inclusion exige les données et leurs preuves. Le contrôle d’un hachage d’artefact exige le binaire. La vérification indépendante de la part attribuée à l’IA nécessite des preuves issues du processus de développement.
- **Autorité et révocation.** La vérification repose sur le réseau attendu, l’identifiant du programme, les règles de mise à niveau, l’autorité du dépôt et les clés des responsables. En version 0.1, un responsable enregistré dont la clé est valide peut ancrer une version. La révocation bloque les ancrages futurs par cette clé dans le dépôt. Si le premier ancrage est effectué au créneau de révocation ou après, une preuve indépendante d’inclusion avant la révocation est nécessaire.
- **Publication via Git.** Le hook local contrôle les noms de chemins dans tout l’historique envoyé, y compris les fichiers supprimés plus tard. Le contrôle dépend de son installation et de son exécution. Un secret portant un nom inattendu peut passer le filtre.

La [spécification du garde de mise à niveau](upgrade-guard.md) décrit les hypothèses de confiance et les modalités de récupération en cas de transfert de l'autorité au garde proposé.
