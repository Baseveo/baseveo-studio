# baseveo-studio

Dashboard React (Vite) de Baseveo. Il passe par le SDK `@baseveo/baseveo-js` et le gateway, jamais directement par les services.

## Commandes

- `pnpm dev` : serveur de développement
- `pnpm check` : format, lint, type-check, tests et build, à lancer avant de rendre une modification
- CI (`.github/workflows/check.yml`, à chaque push sur `main` et pull request) : `pnpm check`

## Conventions

- Code organisé par domaine dans `src/<domaine>/` (composants, types et tests ensemble).
- `strict`, jamais `any` ni `@ts-ignore`, `as const` et `satisfies` pour les données littérales.
- Tests Vitest + Testing Library à côté des composants, en requêtant par rôle accessible.
