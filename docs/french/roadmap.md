# Feuille de route

Le prototype actuel signe les attestations de commits Git, les ancre par lot sur Solana et vérifie la version finalisée ainsi que le hachage du binaire, s'il est renseigné. La [démonstration locale](quickstart.md#local-demo) couvre ce parcours. Les jalons suivants décrivent les travaux prévus.

## Vérifications locales avant Devnet

Compilez le projet depuis un clone propre. Exécutez la CLI et la démonstration locale de mise à niveau avec le [paquet portable Windows x64](quickstart.md#windows-demo). Relevez la révision exacte, les versions des outils et les hachages des fichiers SBF. Vérifiez qu’un tampon différent laisse v1 en place et que la même approbation permet ensuite d’installer v2. L’exécution sur Devnet constitue la dernière vérification avant le dépôt de la demande.

## Démonstration sur Devnet

Utilisez un petit programme de test Anchor dont les deux versions sont faciles à distinguer. Compilez les deux depuis un clone propre et approuvez le hachage de l'une d'elles. Faites passer la mise à niveau par le PDA du garde, auquel l'autorité de mise à niveau du programme de test a été confiée.

Publiez le Program ID, les commandes, l'enregistrement de version signé et les signatures des transactions. Le binaire approuvé doit s'installer. Le garde doit rejeter un autre binaire présenté au titre de la même approbation avant d'appeler le chargeur. Vérifiez la version installée et les octets de l'exécutable après chaque tentative. Relevez la taille du binaire et le nombre d'unités de calcul consommées par la transaction réussie.

La démonstration couvre un seul parcours d'approbation. Les jalons financés couvrent la gouvernance en équipe, les protections en production et l'adoption par d'autres équipes.

## Jalon 1 — Approbation des versions et preuves privées

Ajoutez un seuil d'approbation par des clés distinctes de mainteneurs autorisés. Liez chaque approbation au programme cible, à son déploiement et au hachage de l'exécutable. Conservez la lecture des enregistrements de version existants. Ajoutez des preuves de Merkle salées pour permettre la vérification d'une attestation choisie sans transmettre le reste du registre.

**Critères d'acceptation.** Les tests couvrent un quorum de deux sur trois, les clés en double ou révoquées et la réutilisation d'une approbation pour un autre programme ou déploiement. Le destinataire vérifie une feuille divulguée à partir de son seul enregistrement, de son sel, de la preuve et de la racine ancrée. Toute modification de l'enregistrement ou du sel invalide la preuve.

**Livrables.** Publiez les formats versionnés des approbations et des preuves, des exemples au niveau des octets et un test de compatibilité avec les enregistrements de version existants.

## Jalon 2 — Garde de mise à niveau et examen dans Squads

Exécutez la mise à niveau protégée avec Squads v4. Ajoutez à la CLI une commande d'examen qui compare la version actuelle à la version proposée, affiche le hachage approuvé et celui du tampon, et relève les changements d'IDL Anchor et de dépendances avant le vote. Documentez le transfert et la récupération de l'autorité. Mesurez le coût du garde sur de vrais binaires et examinez les règles d'autorité et de protection contre la réutilisation des approbations.

**Critères d'acceptation.** Une proposition approuvée dans Squads installe le tampon approuvé sur Devnet. Une proposition approuvée contenant d'autres octets échoue. Les tests couvrent les approbations obsolètes, l'appel direct au chargeur sans la signature du garde et la procédure de récupération documentée. Publiez la plage de tailles testée, les mesures de calcul et un exemple d'examen signalant un changement d'IDL.

**Livrables.** Publiez un exemple de proposition dans Squads, la sortie de la CLI avant le vote et la procédure de récupération. Relevez les tailles de binaires, les unités de calcul et les versions du validateur testées. Joignez les résultats de la revue de sécurité et le traitement des problèmes relevés.

## Jalon 3 — Builds vérifiés et attestations externes

Publiez une intégration CI qui produit un build vérifié et un enregistrement de version à partir d'une révision déterminée du code source. Permettez à un auditeur ou à un analyseur de joindre à une version le hachage signé d'un rapport. Indiquez au vérificateur la source du rapport et la clé de signature.

**Critères d'acceptation.** Un clone propre permet de reproduire le build de l'exemple public. Le vérificateur associe le build à la version, accepte un rapport valide d'un signataire configuré et rejette un rapport signé pour un autre binaire. L'exemple fonctionne sans service d'analyse hébergé.

**Livrables.** Fixez les versions des outils et publiez le manifeste de build, un exemple de rapport signé et les commandes de vérification. Documentez le rejet attendu d’un rapport associé au hachage d’un autre binaire.

## Jalon 4 — Vérificateur public et pilote

Ajoutez un vérificateur dans le navigateur pour les enregistrements de version et les preuves divulguées. Publiez un guide de déploiement du programme de test et suivez-le sur Devnet avec un mainteneur indépendant de l'écosystème Solana. Relevez les problèmes d'intégration et documentez les outils pris en charge et les limites de déploiement.

**Critères d'acceptation.** Le vérificateur indique les hachages approuvé et installé ainsi que les attestations qu'il peut valider. Une deuxième équipe peut suivre le guide depuis un clone propre et reproduire la réussite et le rejet d'une mise à niveau. Publiez le guide, les résultats et les limites encore ouvertes.

**Livrables.** Publiez le vérificateur statique, le guide pour un clone propre et le compte rendu du pilote. Relevez les blocages rencontrés, leur résolution et les limites restantes.

## Travaux ultérieurs

Les intégrations MCP et éditeur pourront réutiliser les interfaces d'examen et de signature dès qu'elles seront stables. Le déploiement sur Mainnet dépend de l'examen de sécurité, de l'exercice de récupération et des résultats du pilote.
