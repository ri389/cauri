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
pnpm --filter @cauri/api dev          # API sur http://localhost:4580
pnpm check                # format, lint, types, tests
```

Documentation de l'API : http://localhost:4580/docs (spécification OpenAPI : `/api/v1/openapi.json`).

## Structure

```
apps/api          API REST Fastify (/api/v1), Prisma, migrations
packages/domain   Règles métier pures (tours, tirage vérifiable, statuts, journal d'audit)
packages/contracts Schémas Zod partagés web + mobile, codes d'erreur, libellés français
packages/config   Configuration TypeScript et ESLint partagée
docs/decisions.md Journal des décisions techniques
```
