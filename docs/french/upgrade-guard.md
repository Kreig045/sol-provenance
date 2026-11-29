# Spécification du garde de mise à niveau

Statut : proposition. Le [format de version actuel](architecture.md) permet d'ancrer le hachage d'un artefact. Cet ancrage seul ne confère aucune autorité de mise à niveau.

## Approbation de la version

Une approbation lie les identifiants du dépôt et de la version au Program ID cible, au slot de son déploiement actuel, au SHA-256 de l'exécutable proposé et à sa longueur en octets. Vérifiez que l'adresse ProgramData correspond au programme cible. L'approbation est émise sur le cluster cible et vaut pour une seule mise à niveau réussie. Tout changement du déploiement actuel invalide les approbations en attente pour ce déploiement.

Le garde accepte les approbations qui atteignent le seuil de mainteneurs configuré ou qui proviennent d'un coffre Squads configuré. Avec Squads, la proposition appelle le garde avec les données exactes de l'approbation, et Squads fait respecter le quorum de ses membres. Le PDA du garde détient l'autorité de mise à niveau et signe l'appel au chargeur. Une modification des règles d'approbation invalide les approbations encore inutilisées sous les anciennes règles.

## Exécution

Vérifiez l'approbation, la cible, la propriété des comptes par le chargeur, ProgramData et l'autorité sur le tampon. Calculez le hachage des octets de code du tampon sans son en-tête de compte, puis comparez le résultat et la longueur aux valeurs approuvées. Commencez avec un tampon dont la zone de code a exactement la longueur approuvée. Utilisez le même tampon pour la vérification et l'appel au chargeur dans une seule transaction. Consommez l'approbation uniquement en cas de réussite.

Après la mise à niveau, calculez le hachage de l'exécutable dans ProgramData à partir de la longueur approuvée. Les octets au-delà de cette longueur doivent être un remplissage de zéros. Distinguez le hachage des octets exacts de celui que renvoie `solana-verify`. Documentez les règles de conversion ou de comparaison avec des cas de test comprenant des zéros en fin de fichier.

Commencez par loader-v3 sur Devnet. Relevez les unités de calcul consommées et la plus grande taille testée de bout en bout, garde et chargeur compris. Rejetez les tampons hors de la plage prise en charge avant d'appeler le chargeur. Les limites de production dépendent de ces mesures.

## Examen de la version

Avant le vote, la CLI affiche le programme et le cluster cibles, la version ou le commit actuel et celui proposé, l'état de l'approbation, le hachage de build attendu, le hachage réel du tampon et le résultat de la comparaison. Une divergence est une erreur. Les données manquantes sont signalées comme indisponibles.

Si les deux versions fournissent un IDL Anchor, comparez le nom des instructions, le type et l'ordre des arguments, et la liste des comptes requis. Signalez les suppressions d'instructions et les changements de comptes requis, d'attributs de signature ou d'écriture et d'arguments. Indiquez si `Cargo.lock` a changé lorsque les deux révisions source sont disponibles. Ces informations facilitent l'examen. Les différences portent sur ces fichiers. Les mainteneurs restent responsables de l'examen du comportement du programme et des dépendances. Si la version contient les hachages de ces fichiers, contrôlez-les avant de présenter les fichiers comme vérifiés.

## Preuves et divulgation

Une attestation externe désigne la version, le programme cible, le hachage de l'exécutable, le hachage du rapport et le signataire. Le vérificateur la contrôle à l'aide du signataire attendu ou des règles configurées. La signature identifie la personne ou le service qui a attesté les octets. La qualité et les conclusions de l'audit dépendent de la confiance accordée au signataire.

Utilisez un format de preuve versionné pour les feuilles salées. Générez un sel aléatoire propre à chaque feuille et conservez-le avec les données privées de la preuve jusqu'à leur divulgation. L'enregistrement divulgué et sa preuve attestent son inclusion dans l'arbre ancré. Les autres enregistrements restent privés. La preuve porte sur la seule feuille divulguée et ne suffit pas à établir que la version entière respecte une politique. Préservez la vérification du format d'arbre actuel.

## Confiance et récupération

Le garde peut imposer la comparaison des hachages tant que son PDA détient l'autorité de mise à niveau du programme cible et que la gouvernance attendue contrôle le code et la configuration du garde. L'approbation établit que l'autorité configurée a approuvé le hachage. Un build reproductible ou une attestation de build indépendante apporte une preuve distincte du lien entre ce hachage et le code source.

Documentez l'annulation d'une approbation inutilisée, le remplacement des approbateurs et la récupération du contrôle d'un programme de test. Démontrez cette récupération avec la gouvernance utilisée pour les mises à niveau. Un transfert qui retire l'autorité au PDA du garde met fin à son contrôle obligatoire. Le vérificateur doit donc afficher l'autorité actuelle séparément de l'historique des approbations.

Voir [le déploiement de programmes Solana](https://solana.com/developers/docs/core/programs/program-deployment), [la gestion des programmes dans Squads](https://docs.squads.so/main/navigating-your-squad/developers-assets/programs) et [Solana Verified Builds](https://solana.com/developers/docs/programs/verified-builds).
