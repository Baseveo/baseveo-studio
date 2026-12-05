# baseveo-studio

Dashboard React (Vite) de Baseveo : éditeur de tables, éditeur SQL, utilisateurs et fichiers. Il passe par le gateway, jamais directement par les services : `/meta/v1` pour le catalogue et le SQL, `/rest/v1` pour les lignes, `/auth/v1/admin` pour les comptes, `/storage/v1` pour les fichiers, toujours avec la clé `service_role`.

## Commandes

- `pnpm dev` : serveur de développement
- `pnpm check` : format, lint, type-check, tests et build, à lancer avant de rendre une modification
- CI (`.github/workflows/check.yml`, à chaque push sur `main` et pull request) : `pnpm check`

## Structure

- `src/api` : client HTTP du gateway (`client.ts`) et schémas zod des réponses (`schemas.ts`). Studio n'utilise pas encore le SDK `@baseveo/baseveo-js` : il n'est pas publié sur npm, et la CI n'a que ce repo.
- `src/connection` : formulaire de connexion, connexion gardée en `sessionStorage`
- `src/tables` : liste des tables, grille paginée, formulaire de ligne, conversions des valeurs (`rowValues.ts`)
- `src/sql` : éditeur SQL et affichage des résultats
- `src/users` : liste paginée des comptes, recherche par email, création et suppression
- `src/files` : buckets, fichiers d'un bucket, envoi, téléchargement et suppression
- `src/test-support` : faux `fetch` et tables de test

## Règles à ne pas casser

- La clé `service_role` reste en `sessionStorage`, jamais en `localStorage` ni dans l'URL.
- Une ligne se modifie ou se supprime par sa clé primaire uniquement ; sans clé primaire, la table est en lecture seule.
- Une suppression (ligne, utilisateur, fichier, bucket) demande une confirmation.

## Conventions

- Code organisé par domaine dans `src/<domaine>/` (composants, types et tests ensemble).
- `strict`, jamais `any` ni `@ts-ignore`, `as const` et `satisfies` pour les données littérales.
- Tests Vitest + Testing Library à côté des composants, en requêtant par rôle accessible.
