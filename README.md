# Cauri

> Gestion transparente des tontines : qui a cotisé, qui reçoit au prochain tour, et un historique impossible à modifier.

🚧 Projet en cours de construction. La documentation complète (captures, architecture, déploiement) arrivera avec la v1.

## Démarrage (développement)

Prérequis : Node.js 22+, pnpm 9, Docker.

```bash
cp .env.example .env
docker compose up -d      # PostgreSQL 18 sur localhost:5436
pnpm install
pnpm --filter @cauri/api db:migrate   # applique les migrations
pnpm --filter @cauri/api db:seed      # données de démonstration
pnpm --filter @cauri/api dev          # API sur http://localhost:4580
pnpm --filter @cauri/web dev          # site sur http://localhost:3580
pnpm check                # format, lint, types, tests
pnpm --filter @cauri/web test:e2e     # parcours complet dans un navigateur (API démarrée)
```

Application mobile (Android et iOS, Expo) : avec l'API démarrée, `pnpm --filter @cauri/mobile dev`, puis scannez le QR code avec Expo Go, sur un téléphone connecté au même Wi-Fi que l'ordinateur. L'application appelle l'API sur l'adresse de l'ordinateur, port 4580. Elle fait tout ce que fait le site : payer, valider les paiements, verser le pot, créer et préparer une tontine, inviter et rejoindre par lien, vérifier le tirage, lire le journal, gérer son profil. Les builds installables (APK Android, iOS) se lancent depuis l'onglet Actions de GitHub, workflow « Mobile builds » (EAS, voir D-039).

Hébergement de l'API : Render, décrit par `render.yaml` (voir D-040). Dans Render, **New > Blueprint**, choisissez ce dépôt, puis renseignez `BREVO_API_KEY`, `MAIL_FROM_EMAIL` et `PUBLIC_URL`. Chaque push sur `main` redéploie l'API.

Avant le premier `test:e2e` : `pnpm --filter @cauri/web exec playwright install chromium`.

Documentation de l'API : http://localhost:4580/docs (spécification OpenAPI : `/api/v1/openapi.json`).

Comptes de démonstration : `+2290197000001` (Akossiwa, organisatrice) à `+2290197000007`, mot de passe `demo-cauri-2026`. Le seed crée une tontine en cours (un retard, des déclarations à valider), une tontine terminée et une tontine en préparation. Tout l'historique passe par les services de l'application : les journaux d'audit et le tirage au sort se vérifient comme des vrais.

## Structure

```
apps/api          API REST Fastify (/api/v1), Prisma, migrations
apps/web          Site Next.js (rendu serveur, server actions, session en cookies httpOnly)
apps/mobile       Application React Native (Expo, Expo Router) pour Android et iOS
packages/domain   Règles métier pures (tours, tirage vérifiable, statuts, journal d'audit)
packages/contracts Schémas Zod partagés web + mobile, codes d'erreur, libellés français
packages/config   Configuration TypeScript et ESLint partagée
docs/decisions.md Journal des décisions techniques
```
