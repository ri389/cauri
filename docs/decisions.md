# Journal des décisions techniques

Chaque entrée suit le même format : **contexte**, **options étudiées**, **décision** et **raison**.
Les entrées ne sont jamais réécrites : si une décision change, une nouvelle entrée la remplace et le signale.

---

## D-001 — Monorepo pnpm + Turborepo

- **Contexte** : la phase 1 livre une API et un site web ; la phase 2 ajoutera une app mobile (Expo) qui doit réutiliser les règles métier et les schémas de validation.
- **Options** : dépôts séparés ; monorepo npm/yarn workspaces ; monorepo pnpm + Turborepo ; Nx.
- **Décision** : monorepo pnpm + Turborepo, organisé en `apps/` (api, web, puis mobile) et `packages/` (domain, contracts, api-client, config).
- **Raison** : partage du code sans publication de paquets, un seul lockfile, cache de tâches de Turborepo (CI plus rapide). pnpm est strict sur les dépendances, ce qui évite les imports « fantômes ». Nx est plus puissant, mais trop lourd pour la taille du projet.

## D-002 — API dans un service séparé (Fastify) plutôt que dans Next.js

- **Contexte** : l'API doit servir le site web maintenant et l'app mobile ensuite. Aucune logique métier ne doit vivre uniquement dans le site.
- **Options** :
  - _Route handlers Next.js_ : un seul déploiement, mais l'API dépend du cycle de vie du site, les tâches de fond (rappels, notifications push) y trouvent mal leur place, et la génération d'OpenAPI n'a pas d'outil standard.
  - _Fastify_ : écosystème Node mûr, `app.inject()` pour les tests d'intégration sans réseau, logs pino natifs, OpenAPI généré depuis Zod (`fastify-type-provider-zod` + `@fastify/swagger`).
  - _Hono_ : élégant, `@hono/zod-openapi` excellent, mais pensé pour l'edge et moins outillé sous Node.
- **Décision** : service séparé avec Fastify.
- **Raison** : contrat d'API stable, versionné et déployé indépendamment du site ; place naturelle pour les tâches de fond de la phase 2. Le site devient un client comme les autres, ce que l'app mobile confirmera. Le coût (un deuxième conteneur) est absorbé par Docker Compose.

## D-003 — Authentification maison : jetons courts + rafraîchissement rotatif, site en BFF

- **Contexte** : la même API doit authentifier un navigateur et une app mobile. Un code SMS sera ajouté plus tard.
- **Options** : Auth.js (centré sur le web, peu adapté au mobile) ; Better Auth (plugins téléphone, OTP et Expo, mais modèle de session imposé et schéma couplé) ; implémentation maison avec `jose` et argon2.
- **Décision** : implémentation maison.
  - Le **jeton d'accès** est un JWT HS256 valable 15 minutes.
  - Le **jeton de rafraîchissement** est opaque et stocké haché (SHA-256). Il tourne à chaque usage, avec détection de réutilisation : la session entière est révoquée, sauf dans une fenêtre de tolérance de 10 secondes pour les requêtes parallèles.
  - La **durée de vie** est de 30 jours sur le web et de 90 jours sur le mobile (prévu pour le hors ligne de la phase 2).
  - L'**API** n'accepte que `Authorization: Bearer`, sans cookie, donc sans surface CSRF.
  - Le **site Next.js joue le rôle de BFF** : il garde les jetons dans des cookies `httpOnly` et appelle l'API côté serveur.
  - Les **mots de passe** sont hachés en argon2id, et les tentatives sont limitées par IP et par numéro de téléphone.
- **Raison** : un seul mécanisme côté API pour les deux clients. Le JavaScript du navigateur ne voit jamais de jeton, ce qui protège du vol par XSS. Le rendu serveur, très léger, convient aux téléphones modestes et aux connexions lentes. Le code reste court (~300 lignes) et entièrement maîtrisé. L'OTP SMS est prévu dès maintenant : `phoneVerifiedAt`, un `passwordHash` qui peut rester vide, et un port `SmsSender`.

## D-004 — L'argent en entiers (FCFA)

- **Contexte** : le FCFA n'a pas de centimes ; les nombres à virgule flottante produisent des erreurs d'arrondi.
- **Décision** : tous les montants sont des `Int` (int4) en FCFA. Des bornes sont validées par Zod et par des contraintes SQL `CHECK` : au plus 5 000 000 FCFA par cotisation et au plus 100 membres. Toutes les opérations liées s'exécutent dans une transaction.
- **Raison** : avec ces bornes, une cagnotte maximale (500 000 000 FCFA) reste sous 2³¹. On évite ainsi `BigInt`, dont la sérialisation JSON est pénible pour les clients web et mobile.

## D-005 — États dépendant du temps calculés, jamais stockés

- **Contexte** : une cotisation est « en retard » selon la date du jour.
- **Décision** : seuls les faits sont stockés : `PENDING`, `DECLARED` et `CONFIRMED`, plus l'historique des déclarations. L'état `LATE` est calculé par le paquet `domain` à partir d'une horloge injectée. Les échéances sont des `DATE` interprétées dans le fuseau `Africa/Porto-Novo`.
- **Raison** : pas de tâche planifiée pour mettre à jour des statuts, pas d'incohérence possible, et des tests déterministes.

## D-006 — Tirage au sort vérifiable par engagement puis révélation (commit-reveal)

- **Contexte** : l'ordre de passage tiré au sort doit être vérifiable par tous les membres.
- **Options** : graine enregistrée après coup (l'organisateur ou le serveur pourrait relancer le tirage) ; engagement puis révélation ; engagement mélangé à une balise publique d'aléa (drand).
- **Décision** : engagement puis révélation en v1, en trois temps.
  1. Quand la liste des membres est validée, le serveur publie `SHA-256(graine)` ainsi que l'empreinte de la liste canonique des participants.
  2. Au démarrage, la graine est révélée et l'ordre est calculé par un mélange de Fisher-Yates. Chaque tirage d'index utilise `HMAC-SHA256(graine, "cauri-draw-v1" ‖ i)`, avec rejet pour éviter le biais du modulo.
  3. Chaque membre peut tout recalculer dans son navigateur.

  Le champ `algorithm` est versionné.

- **Raison** : l'organisateur ne peut ni choisir le résultat ni relancer le tirage (un seul tirage par tontine, garanti par la base, et chaque étape est journalisée). La liste ne peut pas changer après l'engagement. Limite assumée : l'opérateur de la plateforme connaît la graine avant sa révélation. drand pourra être ajouté dans un `cauri-draw-v2` sans casser l'existant.

## D-007 — Journal d'audit en ajout seul avec chaîne de hachage

- **Contexte** : l'historique doit être impossible à modifier, et consultable par chaque membre.
- **Décision** : quatre niveaux de protection.
  1. L'application ne contient aucun code de mise à jour ni de suppression.
  2. Un trigger PostgreSQL refuse `UPDATE`, `DELETE` et `TRUNCATE`.
  3. Le rôle SQL de l'API n'a que les droits `INSERT` et `SELECT` sur la table.
  4. Une chaîne de hachage par tontine : `hash = SHA-256(prevHash ‖ JSON canonique)`. Un endpoint vérifie l'intégrité de la chaîne.

  L'événement est écrit dans la même transaction que l'action.

- **Raison** : les trois premiers niveaux empêchent la modification ; la chaîne de hachage rend détectable toute altération, même faite par un administrateur de la base.

## D-008 — Idempotence des écritures de paiement

- **Contexte** : réseau instable, double clic, nouvel essai de l'app mobile : un paiement ne doit jamais être compté deux fois.
- **Décision** :
  - L'en-tête `Idempotency-Key` est obligatoire sur toute écriture de paiement. L'enregistrement `(utilisateur, clé)` est inséré en premier, dans la transaction métier.
  - Si un doublon concurrent arrive, PostgreSQL le bloque sur la contrainte unique ; il reçoit ensuite la réponse enregistrée.
  - Si la même clé arrive avec un corps différent, l'API répond `422 IDEMPOTENCY_KEY_REUSED`.
  - Les clés sont conservées 7 jours.
  - Défense en profondeur : un index unique partiel interdit deux déclarations actives pour une même cotisation, et `Payout.roundId` est unique.
- **Raison** : la garantie repose sur la base de données, pas sur un verrou applicatif.

## D-009 — Format d'erreur unique inspiré de la RFC 9457

- **Décision** : toutes les erreurs suivent la forme `{ type, status, code, title, detail, requestId, errors? }`. Le champ `code` (par exemple `CONTRIBUTION_ALREADY_CONFIRMED`) est le contrat, exporté par `packages/contracts` avec les messages en français. Un non-membre reçoit `404` plutôt que `403`.
- **Raison** : le web et le mobile traduisent les mêmes codes, et l'existence d'une tontine n'est pas révélée aux non-membres.

## D-010 — Identifiants UUID v7

- **Décision** : clés primaires UUID v7. Exception : le journal d'audit utilise un `BIGINT` auto-incrémenté pour l'ordre global.
- **Raison** : identifiants non devinables (contrairement aux entiers séquentiels exposés dans les URL) et triables dans le temps, ce qui donne de bons index B-tree et une pagination par curseur naturelle.

## D-011 — Règles métier tranchées pour la v1

- Le bénéficiaire cotise aussi pendant son propre tour : la cagnotte vaut N × le montant.
- L'organisateur est toujours un membre participant.
- Le versement au bénéficiaire n'est possible que lorsque toutes les cotisations du tour sont confirmées.
- L'organisateur peut enregistrer directement des espèces reçues en main (déclaration et confirmation en une étape, journalisées).
- Une cotisation passe « en retard » au lendemain de l'échéance si elle n'a pas été déclarée. Le délai de grâce est configurable par tontine (0 par défaut).
- Pas de paiement partiel.
- Bornes : de 2 à 100 membres, de 500 à 5 000 000 FCFA par cotisation.
- Après le démarrage, seul le nom de la tontine reste modifiable.

## D-012 — TypeScript 6.0 plutôt que 7.0

- **Contexte** : TypeScript 7 (le compilateur réécrit en Go) est disponible, mais `typescript-eslint` 8.75 n'accepte que TypeScript `<6.1`.
- **Décision** : TypeScript 6.0.3 en mode strict, avec `noUncheckedIndexedAccess`.
- **Raison** : le lint typé (`strictTypeChecked`) apporte plus que la vitesse de compilation sur un projet de cette taille. On passera à TypeScript 7 quand l'outillage le supportera.

## D-013 — PostgreSQL 18 et Node.js 22 LTS

- **Décision** : `postgres:18-alpine` et Node.js 22 (LTS). Une base `cauri_test` séparée est créée au premier démarrage pour les tests d'intégration.
- **Raison** : ce sont des versions stables et maintenues ; isoler la base de test évite de toucher aux données de développement.

## D-014 — Hébergement : VPS + Docker Compose + Caddy

- **Options** : VPS avec Docker Compose ; plateforme gérée (Railway, Fly.io).
- **Décision** : un VPS avec Docker Compose de production et Caddy (HTTPS automatique). Les migrations tournent dans un job dédié avant le démarrage de l'API.
- **Raison** : cohérent avec la stack Docker exigée, coût prévisible, aucune dépendance à un fournisseur, et une compétence de déploiement à montrer dans le portfolio.

## D-015 — Interface : Tailwind et composants faits main

- **Options** : Tailwind avec shadcn/ui (Radix) ; Tailwind avec des composants faits main.
- **Décision** : Tailwind avec un petit jeu de composants faits main. Les formulaires utilisent les Server Actions, et fonctionnent donc même sans JavaScript.
- **Raison** : le JavaScript envoyé au navigateur reste minimal, ce qui convient aux téléphones d'entrée de gamme et aux connexions lentes.

## D-016 — Variables d'environnement validées au démarrage

- **Décision** : un schéma Zod par application. Les chaînes vides sont traitées comme absentes, et toutes les erreurs sont rapportées en une seule fois. Un `.env.example` documente chaque variable ; le chargement utilise le support natif de Node (`--env-file`), sans dépendance `dotenv`.
- **Raison** : un déploiement mal configuré échoue immédiatement, avec un message lisible, au lieu de planter plus tard.

## D-017 — Paquet `domain` sans dépendance au runtime

- **Contexte** : les mêmes règles doivent tourner dans l'API (Node), dans le navigateur (vérification du tirage et de la chaîne d'audit) et dans l'app mobile (React Native, où `crypto.subtle` n'existe pas).
- **Options** : `node:crypto` (Node uniquement) ; Web Crypto (asynchrone et absent de React Native) ; `@noble/hashes`.
- **Décision** : une seule dépendance, `@noble/hashes` (SHA-256 et HMAC en JavaScript pur, audité et synchrone). Le paquet compile sans les types Node. Les tests comparent ses résultats à `node:crypto` et à une seconde implémentation indépendante de l'algorithme de tirage.
- **Raison** : un tirage ou un journal vérifié sur un téléphone doit donner exactement le même résultat que sur le serveur.

## D-018 — Tests de propriétés pour les invariants métier

- **Décision** : en plus des tests par l'exemple, `fast-check` vérifie les invariants sur des centaines d'entrées aléatoires :
  - le tirage renvoie toujours une permutation des participants ;
  - chaque membre est bénéficiaire exactement une fois ;
  - chaque tour encaisse exactement sa cagnotte ;
  - le calendrier est strictement croissant.

  L'uniformité du tirage est contrôlée statistiquement sur 6 000 graines déterministes. Un résultat de tirage figé (instantané) empêche de modifier l'algorithme par mégarde, ce qui rendrait invérifiables les tirages passés.

- **Raison** : ce sont ces invariants qui, s'ils étaient violés, feraient perdre de l'argent ou la confiance des membres.

## D-019 — Port local de PostgreSQL : 5436

- **Contexte** : sur le poste de développement, les ports 5432 et 5433 sont déjà pris (autre projet Docker et PostgreSQL natif).
- **Décision** : le Compose de développement expose PostgreSQL sur `127.0.0.1:${POSTGRES_PORT:-5436}`. Le port reste configurable dans `.env`.
- **Raison** : éviter les conflits sans rien imposer. La liaison à `127.0.0.1` évite d'exposer la base au réseau local.

## D-020 — Prisma 7 avec adaptateur `pg`, et deux rôles PostgreSQL

- **Contexte** : Prisma 8 n'existe qu'en version candidate (RC). Le journal d'audit doit rester inviolable même si le code de l'API contenait un bug.
- **Décision** : Prisma 7.10 (dernière version stable), avec le générateur `prisma-client` en ESM et l'adaptateur `@prisma/adapter-pg`. Deux rôles PostgreSQL :
  - `cauri` est propriétaire du schéma et exécute les migrations (`DATABASE_MIGRATION_URL`) ;
  - `cauri_app` est le rôle restreint de l'API (`DATABASE_URL`). Il lit et écrit les tables métier, mais ne peut pas modifier le schéma, et n'a ni `UPDATE`, ni `DELETE`, ni `TRUNCATE` sur `audit_events`.

  Tout ce que Prisma ne sait pas exprimer est écrit en SQL dans la migration initiale :
  - les privilèges du rôle applicatif ;
  - les contraintes `CHECK` sur les montants et sur la cohérence des statuts ;
  - l'index unique partiel « une déclaration active par cotisation » ;
  - les triggers qui rendent l'audit immuable.

- **Raison** : le principe du moindre privilège. Même en cas d'injection SQL ou d'erreur de code, l'API ne peut ni réécrire l'historique ni désactiver ses protections. Les tests d'intégration le vérifient avec les deux rôles.

## D-021 — Tests d'intégration sur une vraie base, recréée à chaque exécution

- **Options** : simuler Prisma ; utiliser SQLite ; tester sur un vrai PostgreSQL.
- **Décision** : un vrai PostgreSQL 18 (la base `cauri_test`). Au début de chaque exécution, le schéma est supprimé puis reconstruit par `prisma migrate deploy`, comme lors d'un déploiement. Les fichiers de test s'exécutent l'un après l'autre et créent chacun leurs propres données : rien n'est jamais vidé, ce qui serait de toute façon impossible pour le journal d'audit. La CI utilise un service PostgreSQL et le même script de création des rôles que Docker Compose.
- **Raison** : les garanties les plus importantes (contraintes, triggers, privilèges, concurrence) n'existent que dans PostgreSQL. Une base simulée les rendrait invisibles.

## D-022 — Ports de développement

- **Contexte** : sur le poste de développement, les ports 3000, 3001, 4000 et 4100 sont occupés par d'autres projets.
- **Décision** : l'API écoute sur le port **4580** par défaut, et le site web utilisera le **3580**. Les deux restent configurables.

## D-023 — Services applicatifs sans couche « repository »

- **Contexte** : la proposition initiale prévoyait des repositories pour isoler Prisma.
- **Options** : repositories (une interface par agrégat, qu'on peut simuler) ; services qui utilisent Prisma directement.
- **Décision** : chaque module (`src/modules/<module>`) a un service qui utilise Prisma directement. Les règles métier restent dans `@cauri/domain`, pure et testée à part, et les services sont testés contre un vrai PostgreSQL.
- **Raison** : Prisma est déjà une couche d'accès typée. Ajouter une couche de repositories doublerait le code sans rendre les tests plus fiables : ce sont les garanties de PostgreSQL (verrous, contraintes, privilèges) qu'il faut tester, et une couche simulée les masquerait.

## D-024 — Détails de l'authentification

- **Contrôle de la session à chaque requête** : en plus de la signature du JWT, l'API vérifie que la session existe et n'est pas révoquée (une lecture par clé primaire). Une déconnexion, un changement de mot de passe ou un vol détecté prennent donc effet immédiatement, sans attendre l'expiration des 15 minutes.
- **Rotation atomique** : un jeton de rafraîchissement est consommé par un `UPDATE … WHERE used_at IS NULL`. Quand deux requêtes arrivent en même temps, une seule gagne ; l'autre profite de la fenêtre de tolérance de 10 secondes.
- **Énumération des comptes** : une connexion avec un numéro inconnu vérifie quand même un hash factice. La réponse et le temps de réponse sont ainsi les mêmes que pour un mauvais mot de passe.
- **Limites** :
  - par adresse IP sur les endpoints sensibles (`@fastify/rate-limit`, 10 par minute par défaut) ;
  - par numéro de téléphone après 5 échecs en 15 minutes.

  Le compteur par numéro est gardé en mémoire, ce qui suffit pour une seule instance de l'API ; il passera dans PostgreSQL ou Redis si l'API est répliquée.

- **Mauvais mot de passe actuel** lors d'un changement de mot de passe : l'API répond `422` et non `401`. Un client qui reçoit `401` déconnecte l'utilisateur, ce qui serait ici une erreur.

## D-025 — Cycle de vie d'une tontine et verrou par tontine

- **Verrou** : toute écriture sur une tontine commence par `SELECT … FOR UPDATE` sur sa ligne, dans une transaction. Les écritures concurrentes sur une même tontine (deux démarrages, plusieurs adhésions simultanées) sont ainsi sérialisées, et la chaîne d'audit reste linéaire (numéros de séquence 1, 2, 3… sans trou ni doublon). Les tontines différentes ne se bloquent pas entre elles.
- **Lien d'invitation** : un seul lien actif par tontine (code de 22 caractères base62, environ 131 bits). En créer un nouveau désactive l'ancien. Le lien est désactivé automatiquement quand la liste des membres est verrouillée ou que la tontine est annulée. Un code inconnu, révoqué ou expiré renvoie la même erreur `INVITATION_INVALID`, pour ne rien révéler.
- **Visibilité** : un non-membre reçoit `404` et non `403`, pour ne pas confirmer l'existence d'une tontine. Un membre qui tente une action d'organisateur reçoit `403`.
- **Tirage au sort** : l'engagement (hash de la graine) est publié au verrouillage de la liste ; la graine reste secrète en base jusqu'au démarrage, où elle est révélée et l'ordre calculé. Si la liste est rouverte, l'engagement non révélé est supprimé, et sa valeur est inscrite dans le journal d'audit (`MEMBERS_UNLOCKED`). Un organisateur ne peut donc pas relancer le tirage en cachette : chaque tentative reste visible de tous les membres.
- **Modification des paramètres** : seuls les champs réellement modifiés sont journalisés (avant/après). Une modification sans changement ne crée pas d'événement. Après le démarrage, montant, fréquence, date de début et mode d'ordre sont figés (`FIELD_LOCKED`) ; le nom reste modifiable.

## D-026 — Idempotence des écritures de paiement

- **Contexte** : sur un réseau mobile instable, un client renvoie souvent une requête dont il n'a pas reçu la réponse. Une déclaration ou un versement ne doit jamais être enregistré deux fois.
- **Décision** : les trois écritures qui créent un mouvement d'argent (déclarer un paiement, enregistrer un paiement en espèces, enregistrer un versement) exigent un en-tête `Idempotency-Key`. Sans clé, l'API répond `400 IDEMPOTENCY_KEY_REQUIRED`.
  - La clé est propre à chaque utilisateur. La réponse est enregistrée **dans la même transaction** que l'écriture métier, après le verrou de la tontine : soit les deux sont validées, soit aucune. Une relance concurrente attend le verrou, puis trouve la réponse enregistrée.
  - Même clé et même requête : la réponse d'origine est renvoyée telle quelle, avec l'en-tête `Idempotent-Replayed: true`. Même clé pour une autre requête : `422 IDEMPOTENCY_KEY_REUSED`.
  - Les erreurs ne sont pas enregistrées : une requête refusée n'a rien écrit et peut être relancée avec la même clé une fois le problème réglé.
  - Le rejeu passe avant les contrôles d'état : relancer le dernier versement renvoie la réponse d'origine même si la tontine est déjà terminée.
  - Les clés expirent après 24 heures ; `purgeExpiredIdempotencyRecords` supprime les enregistrements expirés.
- **Ce qui n'en a pas besoin** : confirmer et rejeter une déclaration sont naturellement idempotents, car une déclaration déjà traitée renvoie `409 DECLARATION_ALREADY_REVIEWED`.
- **Dernier filet** : un index unique partiel garantit qu'une contribution n'a jamais plus d'une déclaration active, même en cas de bug dans le code.

## D-027 — Côté lecture : tableaux de bord calculés à la demande

- **Décision** : les tableaux de bord, l'avancement des tours et la situation des membres sont calculés à chaque requête à partir des tours et des contributions, par les fonctions pures de `@cauri/domain` (`summarizeRound`, `computeOverview`, `computeMemberStanding`). Rien n'est dénormalisé.
- **Raison** : le statut « en retard » dépend de la date du jour, il ne peut pas être stocké. Une tontine compte au plus 100 × 100 contributions, une lecture reste donc rapide. Sans compteurs à maintenir, ils ne peuvent pas se désynchroniser.
- **Écrans agrégés** : `GET /tontines/:id/dashboard` et `GET /me/dashboard` renvoient en une seule requête tout ce dont un écran a besoin. Sur un réseau mobile lent, c'est le nombre d'allers-retours qui coûte, pas la taille des réponses.
- **Transparence** : chaque membre voit les contributions de tous les autres et peut lire et vérifier le journal d'audit (`GET /tontines/:id/audit/verification`). C'est cette transparence qui rend une tontine digne de confiance.
- **Seed de démonstration** : il passe par les services, avec une horloge déplacée dans le passé, plutôt que par des insertions directes. L'historique de démo respecte ainsi toutes les règles et produit des chaînes d'audit valides.

## D-028 — Site web : Next.js en « backend for frontend »

- **Contexte** : le site doit rester utilisable sur un téléphone d'entrée de gamme et un réseau lent, sans exposer de jeton au JavaScript du navigateur.
- **Décision** : le site Next.js (App Router) est le seul interlocuteur du navigateur. Les pages sont rendues côté serveur et les écritures passent par des _server actions_. Le navigateur n'appelle jamais l'API directement : aucune configuration CORS n'est nécessaire.
  - **Session** : les jetons d'accès et de rafraîchissement sont dans deux cookies `httpOnly`, `SameSite=Lax`, `Secure` en production. Le proxy Next (`src/proxy.ts`) renouvelle le jeton d'accès 30 secondes avant son expiration et rend le nouveau jeton visible au rendu de la même requête. Un visiteur non connecté est redirigé vers `/connexion?suivant=…`. Seuls des chemins locaux sont acceptés pour `suivant`, pour qu'un lien piégé ne puisse pas rediriger ailleurs.
  - **Contrats partagés** : chaque réponse de l'API est validée par le même schéma Zod (`@cauri/contracts`) que côté serveur, et chaque formulaire est validé par ce schéma avant l'envoi. Les erreurs sont affichées en français, champ par champ.
  - **Idempotence** : la clé `Idempotency-Key` est générée au rendu du formulaire (champ caché). Un double appui ou une relance après une coupure réseau renvoie donc la même clé, et l'API répond avec le premier résultat (D-026).
  - **Retours** : après une action, un cookie éphémère (60 s, non `httpOnly`) transporte le message de confirmation. Le layout racine le lit et le transmet au composant de notification, qui le consomme.
  - **Vérifications côté client** : le tirage au sort est recalculé dans le navigateur avec le code de `@cauri/domain` (`verifyDraw`). Le membre n'a donc pas à faire confiance au serveur.
- **Adresse IP des clients** : l'API voit l'adresse du serveur web, pas celle du navigateur. Le site transmet `X-Forwarded-For`, que l'API ne prend en compte que derrière un proxy de confiance (`TRUST_PROXY`, à régler au déploiement, étape 10). D'ici là, la limite de débit des routes d'authentification s'applique à l'ensemble du site web.
- **Tests** : les fonctions pures (formatage, journal, chemins, jetons) sont couvertes par des tests unitaires. Le parcours complet (inscription, création, invitation, adhésion, démarrage, déclaration, validation, espèces, versement, journal intègre) est couvert par Playwright (`pnpm --filter @cauri/web test:e2e`, API démarrée).

## D-029 — Photos de profil

- **Stockage** : dans PostgreSQL (table `user_avatars`, séparée de `users` pour qu'une lecture d'utilisateur ne charge jamais l'image). Une photo pèse environ 10 Ko après traitement : pas besoin de stockage objet, et elle est sauvegardée avec le reste. `users.avatar_updated_at` sert de version : l'URL change quand la photo change, ce qui permet un cache navigateur « immutable ».
- **Traitement** : l'API reconnaît le format à ses premiers octets (JPEG, PNG, WebP uniquement : un SVG ou un fichier déguisé n'atteint jamais le décodeur), limite le nombre de pixels (bombes de décompression), puis ré-encode avec `sharp` en WebP 256×256, recadré sur la zone la plus intéressante. Le fichier produit ne contient aucune métadonnée : la position GPS qu'un téléphone enregistre dans ses photos disparaît.
- **Envoi** : le navigateur réduit d'abord la photo à 1024 px au plus (quelques centaines de Ko au lieu de 3 à 8 Mo), ce qui compte sur les forfaits mobiles. Cette étape convertit aussi les photos HEIC des iPhone, que Safari sait décoder. L'API accepte au plus 5 Mo.
- **Visibilité** : une photo n'est visible que par son propriétaire et par les membres d'une tontine en commun. Les autres reçoivent la même 404 que pour un compte sans photo. Le navigateur charge les photos via le site (`/avatars/:userId`), qui ajoute la session : le jeton d'accès ne quitte jamais le serveur web (D-028).

## D-030 — Changement du numéro de téléphone

- **Décision** : `POST /me/phone` change le numéro de connexion après vérification du mot de passe actuel. Un numéro déjà utilisé est refusé (`409 PHONE_ALREADY_REGISTERED`), et le numéro repasse à « non vérifié ».
- **Limite assumée** : la possession du nouveau numéro n'est pas prouvée par SMS, comme à l'inscription. Quand un fournisseur SMS sera branché, les deux parcours recevront un code de vérification.

## D-031 — Règles du mot de passe

- **Décision** : un nouveau mot de passe (inscription, changement) compte au moins 8 caractères, dont une majuscule, une minuscule et un chiffre. Les règles sont définies une seule fois (`PASSWORD_RULES` dans `@cauri/contracts`) : l'API les applique, et le site les affiche sous le champ dès la première lettre tapée, en vert quand elles sont remplies et en rouge sinon. La confirmation indique simplement si les deux saisies correspondent.
- **Connexion** : n'importe quel mot de passe est vérifié, sans rappeler les règles, pour ne rien révéler et ne pas bloquer les comptes créés avant cette règle.
- **Affichage** : chaque champ mot de passe a un bouton œil pour afficher ou masquer la saisie.

## D-032 — Nom et prénom(s) séparés

- **Décision** : un compte a un nom (`last_name`) et un ou plusieurs prénoms (`first_name`), saisis séparément à l'inscription et modifiables un par un dans le profil. Le nom affiché aux autres membres (`display_name`, « Prénom(s) Nom ») est recalculé par l'API à chaque changement : les listes, le journal et les paiements continuent de l'utiliser tel quel.
- **Comptes existants** : la migration prend le premier mot de l'ancien nom affiché comme prénom et le reste comme nom. Un compte qui n'avait qu'un mot garde un nom vide, à compléter depuis le profil.

## D-033 — Fréquence libre

- **Décision** : une fréquence est « un tour tous les N jours, semaines ou mois » (`{ unit, interval }`), stockée sur deux colonnes (`frequency_unit`, `frequency_interval`). Le formulaire propose Quotidienne, Hebdomadaire et Mensuelle en un geste, et « Personnalisée » pour le reste (tous les 5 jours, toutes les 2 semaines, tous les 3 mois…).
- **Bornes** : de 1 à 31 jours, 12 semaines ou 12 mois. Les mois restent calculés depuis la date de début (pas de dérive après février).
- **Délai de grâce** : il reste plus court que l'écart entre deux tours (au plus 14 jours), pour qu'une cotisation soit en retard avant l'échéance suivante. Une tontine quotidienne n'a donc pas de délai de grâce. L'API vérifie la règle à la création et à chaque modification de l'un des deux réglages.
- **Existant** : la migration convertit `WEEKLY` en « 1 semaine » et `MONTHLY` en « 1 mois ». Les anciens événements du journal gardent leur valeur d'origine : ils ne sont jamais réécrits.

## D-034 — Mot de passe oublié par code (SMS, remplacé par l'e-mail en D-036)

- **Décision** : `POST /auth/password-reset/request` envoie un code à 6 chiffres par SMS ; `POST /auth/password-reset/confirm` reçoit le numéro, le code et le nouveau mot de passe, puis ouvre une session.
  - Le code est stocké haché (SHA-256, avec l'identifiant du compte) dans `password_reset_codes`. Il vit 15 minutes, supporte 5 essais faux, et seul le dernier code envoyé est valable. Un code s'utilise une seule fois (consommation atomique).
  - Au plus 3 codes par compte et par heure, en plus de la limite par IP. Au-delà, l'API ne dit rien : elle répond toujours `202`, que le numéro ait un compte ou non, pour ne pas révéler les numéros inscrits. Un code faux, expiré ou inconnu donne la même erreur `422 RESET_CODE_INVALID`.
  - En cas de succès, toutes les sessions sont fermées (`PASSWORD_RESET`) : un voleur connecté ailleurs est déconnecté. Recevoir le code prouve la possession du numéro, qui passe à « vérifié ».
- **SMS** : prévu au départ, mais aucun fournisseur SMS gratuit ou bon marché n'a été retenu pour le Bénin (Twilio coûte environ 0,50 $ par SMS vers l'Afrique de l'Ouest). Le code part donc par e-mail (D-036) ; le SMS (API SMS d'Orange, agrégateur local) reste une évolution future.
- **Limite assumée** : la réponse à une demande pour un numéro inconnu est un peu plus rapide (pas d'écriture ni d'envoi). La limite par IP rend cette mesure de temps peu exploitable.

## D-035 — Suppression du compte par anonymisation

- **Contexte** : les paiements, les tours et le journal d'audit (en ajout seul, chaîné, D-007) font référence aux comptes. Supprimer la ligne casserait l'historique des autres membres.
- **Décision** : `DELETE /me` (mot de passe exigé) efface les données personnelles et garde la ligne : numéro (`phone` devient `NULL`, la colonne accepte désormais `NULL`), nom, prénoms, mot de passe, photo, sessions (supprimées, car elles contiennent l'appareil), codes de réinitialisation et clés d'idempotence. Le nom affiché devient « Compte supprimé » et `deleted_at` est renseigné. Le numéro est libéré pour un nouveau compte.
  - Des contraintes `CHECK` garantissent qu'un compte actif a toujours un numéro, et qu'un compte supprimé n'a plus ni numéro ni mot de passe.
  - **Refus** (`409 ACCOUNT_HAS_ACTIVE_TONTINES`) tant que la personne est membre d'une tontine en préparation, verrouillée ou en cours : les autres membres comptent sur elle. Elle doit la quitter, la faire annuler ou attendre sa fin.
- **Limite assumée** : les événements déjà inscrits au journal gardent les noms qu'ils contenaient (ajout, départ, retrait d'un membre). Les réécrire briserait la chaîne de hachage. La page « À propos » le dit.

## D-036 — Codes envoyés par e-mail (Brevo)

- **Contexte** : le compte repose sur le numéro de téléphone, mais aucun fournisseur SMS n'est branché (D-034). Brevo envoie gratuitement jusqu'à 300 e-mails par jour.
- **Décision** : le compte peut porter une adresse e-mail (facultative), qui ne sert qu'aux codes de sécurité.
  - L'adresse est ajoutée ou changée depuis le profil en deux temps : `POST /me/email` (adresse et mot de passe) envoie un code à 6 chiffres à la nouvelle adresse ; `POST /me/email/confirm` l'enregistre une fois le code revenu. Rien ne change sur le compte avant. Mêmes règles que les codes de réinitialisation : haché, 15 minutes, 5 essais, dernier code seul valable, 3 par heure. L'ancienne adresse est prévenue du changement.
  - Une adresse n'appartient qu'à un compte (`409 EMAIL_ALREADY_USED`). Elle est stockée en minuscules ; une contrainte `CHECK` garantit qu'elle n'est présente que confirmée, et effacée à la suppression du compte (D-035).
  - Mot de passe oublié : la personne donne toujours son numéro ; le code part à l'adresse confirmée du compte. Sans adresse, rien n'est envoyé et la réponse reste la même (`202`). Un échec d'envoi est journalisé sans être révélé.
  - Seule la personne voit son adresse : la liste des membres ne la montre pas.
- **Envoi** : port `Mailer`. `BrevoMailer` appelle l'API transactionnelle de Brevo (`BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`). Sans clé, `LogMailer` écrit l'e-mail dans le journal (le code n'apparaît qu'en développement). La clé reste dans `.env`, jamais dans le dépôt.
- **Limite assumée** : un expéditeur en `@gmail.com` envoyé par Brevo peut tomber dans les courriers indésirables. En production, utiliser une adresse sur un domaine à soi, authentifié dans Brevo (SPF, DKIM, DMARC).

## D-037 — Inscription avec e-mail confirmé, connexion par numéro ou e-mail

- **Contexte** : l'adresse e-mail était facultative (D-036) ; sans elle, un mot de passe oublié ne peut pas être récupéré. Le numéro reste indispensable : les membres paient l'organisateur par Mobile Money sur ce numéro.
- **Décision** : l'inscription demande le numéro **et** l'adresse e-mail, confirmée par un code avant que le compte n'existe.
  - `POST /auth/register/code` (numéro, adresse, prénom) vérifie que le numéro et l'adresse sont libres (`409`), puis envoie un code à 6 chiffres. Les codes sont dans `signup_codes`, sans compte : hachés, 15 minutes, 5 essais, dernier code seul valable, 3 par adresse et par heure.
  - `POST /auth/register` reçoit les informations et le code ; le compte est créé avec l'adresse déjà confirmée, dans la même transaction que la consommation du code. Aucun compte à l'adresse non confirmée.
  - Côté web, un seul formulaire en deux étapes : les informations restent dans le formulaire (masquées) pendant la saisie du code, puis repartent avec lui.
  - `POST /auth/login` prend un `identifier` : avec un « @ » c'est une adresse (comparée en minuscules), sinon un numéro. Les échecs comptent par compte, quel que soit l'identifiant tapé ; le message d'erreur ne dit pas lequel était faux.
  - Les comptes créés avant gardent leur connexion par numéro ; ils peuvent ajouter une adresse depuis le profil.
- **Adresses réservées** : l'API n'envoie jamais aux domaines réservés (`.test`, `.example`, `.invalid`, `.localhost`, `example.com/net/org`). En développement seulement, ces e-mails sont gardés en mémoire et lisibles par `GET /api/v1/dev/emails/latest?to=…`, ce qui permet aux tests de bout en bout de lire un code sans vraie boîte aux lettres ni envoi par Brevo.

## D-038 — Mot de passe oublié : on donne son adresse e-mail

- **Contexte** : depuis D-037, chaque nouveau compte a une adresse confirmée. Demander le numéro pour envoyer un code… par e-mail était déroutant.
- **Décision** : la page « Mot de passe oublié » demande l'adresse e-mail du compte (le numéro reste accepté). `POST /auth/password-reset/request` et `/confirm` prennent un `identifier`, lu comme à la connexion. Le code à usage unique (6 chiffres, 15 minutes, 5 essais, 3 par heure) part toujours à l'adresse confirmée du compte ; la réponse reste `202` que le compte existe ou non.
- Le lien de l'e-mail ouvre l'étape du code (`/mot-de-passe-oublie?compte=<adresse>`) ; les anciens liens `?numero=` restent lus. Un nouveau mot de passe lève aussi le blocage après échecs de connexion.

## D-039 — Application mobile : React Native avec Expo

- **Contexte** : les membres d'une tontine suivent surtout depuis leur téléphone. L'application doit tourner sur Android et iOS, et se compiler depuis n'importe quel poste, Windows compris.
- **Décision** : `apps/mobile`, en React Native avec Expo (SDK 58) et Expo Router (routes dans `src/app`). Identifiant `bj.cauri.app` sur les deux plateformes.
  - **Compilation** : les builds natifs passent par EAS, le service de build d'Expo : Android sur Linux, iOS sur macOS, dans le cloud. Aucun Xcode ni Android Studio n'est nécessaire en local. Le workflow GitHub « Mobile builds », lancé à la main, vérifie le code puis demande le build. Il prend l'adresse de l'API et celle du site, et s'authentifie avec le secret `EXPO_TOKEN`, qui n'est jamais dans le dépôt. Profil `preview` : un APK Android installable et une build pour le simulateur iOS. Profil `production` : les builds des stores ; iOS demande alors un compte Apple Developer.
  - **Vérification locale** : `expo export --platform android --platform ios` compile les deux bundles (Hermes) et suffit à vérifier que le code se construit. Le site reste Next.js : pas de cible web dans l'application.
  - **API** : l'application appelle l'API directement (`clientType: MOBILE`), sans passer par le BFF du site. Les jetons sont dans le stockage chiffré du téléphone (`expo-secure-store`). Un jeton d'accès qui expire est renouvelé avant la requête, une seule fois pour les requêtes simultanées. Une session révoquée ramène à la connexion.
  - **Code partagé** : les schémas, les messages d'erreur et les libellés français viennent de `@cauri/contracts`. Les helpers d'affichage (pastilles, échéances, sélection des cotisations à payer) y ont été déplacés depuis le site (`display.ts`), pour que le web et le mobile affichent la même chose.
  - **Interface** : les couleurs du site, Poppins, les mêmes icônes (SVG) et le même champ de code à cases séparées.
- **Premier périmètre** : connexion (numéro ou e-mail), inscription en deux étapes avec code e-mail, mot de passe oublié, accueil (à payer, paiements à valider, mes tontines) et profil en lecture avec déconnexion.
- **Deuxième périmètre** : une tontine (aperçu, tours, membres), le détail d'un tour avec l'historique de chaque paiement, et la déclaration d'un paiement (moyen, référence, numéro de l'organisateur à copier). La déclaration envoie une clé d'idempotence générée une fois par formulaire (`expo-crypto`) : un double appui ou une coupure réseau ne la compte qu'une fois. Les photos de profil sont chargées avec le jeton d'accès.
- **Troisième périmètre** : l'application couvre maintenant tout ce que fait le site.
  - **Organisateur** : valider ou rejeter les paiements déclarés, enregistrer un paiement en espèces, verser le pot du tour (avec une clé d'idempotence, comme la déclaration).
  - **Tontine** : création (fréquence, date de début, ordre de passage, délai de grâce), préparation (membres, verrouillage, ordre, démarrage, annulation, départ), vérification du tirage au sort sur le téléphone (`verifyDraw` de `@cauri/domain`) et journal avec sa vérification d'intégrité. Les phrases du journal (`describeEvent`) ont été déplacées du site vers `@cauri/contracts`, pour que les deux disent la même chose.
  - **Invitations** : le lien se partage par WhatsApp, par la feuille de partage du téléphone ou se copie. Un lien `/rejoindre/<code>` (ou `cauri://rejoindre/<code>`) ouvre l'aperçu de l'invitation. Sans session, le code est gardé le temps de l'inscription ou de la connexion, puis l'invitation s'ouvre.
  - **Profil** : photo (appareil photo ou galerie, `expo-image-picker`, recadrage carré), nom, numéro, e-mail avec code, mot de passe, suppression du compte.
  - **Interface** : chaque valeur se lit telle quelle, et un crayon ouvre une feuille qui monte du bas pour la modifier. Les confirmations passent aussi par ces feuilles, jamais par les alertes du système. Un message bref confirme chaque action.
- **Moteur JavaScript** : l'application tourne sur Hermes, qui n'a pas toutes les nouveautés d'ES2023 (`toSorted` a fait planter l'accueil). `@cauri/contracts` et `@cauri/domain` sont donc typés en ES2022 : le compilateur refuse ce qui manquerait au téléphone.
- **Paquets partagés** : l'application lit leur version compilée (`dist`). `pnpm dev`, `android`, `ios` et `export` de l'application les construisent d'abord (turbo), de même que le build EAS (`eas-build-post-install`).

## D-040 — L'API hébergée sur Render, en attendant le VPS

- **Contexte** : l'APK doit appeler une API joignable de partout, pas seulement depuis le Wi-Fi de l'ordinateur de développement. Le VPS prévu par D-014 n'existe pas encore.
- **Décision** : l'API et sa base PostgreSQL tournent sur Render, décrites dans `render.yaml` (Blueprint), région Francfort, la plus proche du Bénin.
  - **Image** : `apps/api/Dockerfile` construit seulement l'API et les paquets dont elle dépend. La même image servira sur le VPS.
  - **Démarrage** (`dist/hosted.js`) : Render ne donne qu'un propriétaire de base. Au démarrage, ce propriétaire crée le rôle restreint `cauri_app` ou met à jour son mot de passe, puis applique les migrations. L'API se connecte ensuite avec `cauri_app`, qui ne peut toujours ni modifier ni supprimer le journal d'audit.
  - **Secrets** : le secret des jetons et le mot de passe de `cauri_app` sont générés par Render. La clé Brevo, l'adresse d'expédition et l'adresse du site se saisissent dans Render ; aucun n'est dans le dépôt. La base n'accepte aucune connexion venue d'Internet (`ipAllowList: []`).
- **Limites de l'offre gratuite** : l'API s'endort après 15 minutes sans requête et met environ une minute à se réveiller. La base gratuite expire 30 jours après sa création, puis elle est supprimée 14 jours plus tard si elle n'est pas passée en offre payante.
- **Raison** : c'est le moyen le plus rapide de tester l'application sur un vrai téléphone. D-014 reste la cible : le Dockerfile et le script de démarrage y resservent tels quels.
