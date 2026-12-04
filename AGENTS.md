# baseforge-studio

Dashboard React (Vite) de Baseforge. Il passe par le SDK `@baseforge/baseforge-js` et le gateway, jamais directement par les services.

## Commandes

- `pnpm dev` : serveur de développement
- `pnpm check` : format, lint, type-check, tests et build, à lancer avant de rendre une modification

## Conventions

- Code organisé par domaine dans `src/<domaine>/` (composants, types et tests ensemble).
- `strict`, jamais `any` ni `@ts-ignore`, `as const` et `satisfies` pour les données littérales.
- Tests Vitest + Testing Library à côté des composants, en requêtant par rôle accessible.
