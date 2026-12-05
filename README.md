# baseveo-studio

Dashboard web de Baseveo. Aujourd'hui : éditeur de tables (lister, ajouter, modifier, supprimer des lignes) et éditeur SQL. À venir : utilisateurs, fichiers, politiques d'accès, logs.

## Lancer

```bash
pnpm install && pnpm dev
```

Studio s'ouvre sur un formulaire de connexion : URL de l'API du projet (`http://127.0.0.1:54400` pour une pile lancée par `baseveo start`), sa clé `service_role` (dans `baseveo/.env`) et le schéma exposé. La clé reste en `sessionStorage` : elle disparaît à la fermeture de l'onglet.

Le gateway doit autoriser l'origine de Studio (`CORS_ALLOWED_ORIGINS`) ; la pile locale du CLI les autorise toutes.

## Ce qu'il faut savoir

- Les lignes passent par `/rest/v1` avec la clé `service_role` : la RLS ne filtre rien. Seules les tables avec une clé primaire se modifient ; les vues et les tables sans clé sont en lecture seule.
- Les champs sont envoyés en texte et convertis par Postgres dans le type de la colonne ; un champ vide à l'ajout laisse la valeur par défaut, la case NULL envoie `null`, et les colonnes `json` et `jsonb` attendent du JSON.
- L'éditeur SQL passe par `/meta/v1/query` : le script s'exécute avec le propriétaire de la base, sans RLS, dans une transaction (décision 0010). `Ctrl+Entrée` ou `Cmd+Entrée` l'exécute.

## Vérifier

```bash
pnpm check
```

Lance Prettier, ESLint, le type-check, Vitest puis le build Vite.

## Licence

Apache-2.0, voir `LICENSE`. Contributions signées avec `git commit -s` (DCO), voir `baseveo-docs/CONTRIBUTING.md`.
