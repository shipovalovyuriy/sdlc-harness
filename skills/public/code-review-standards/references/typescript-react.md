# TypeScript And React Standards

## TypeScript

- Prefer project-configured `tsconfig` strictness and existing typing style.
- Avoid `any` unless it is isolated at an external boundary and documented by the surrounding code pattern.
- Validate untrusted runtime data; TypeScript types do not validate JSON, URL params, storage, or API responses at runtime.
- Model state and API results with explicit unions where that reduces invalid combinations.
- Avoid non-null assertions when control flow can prove the value or when an explicit guard is safer.
- Keep public types stable when other modules consume them.
- Type every component's props and every API request/response explicitly; no implicit `any` and no untyped `props`.
- Keep `strict`, `noImplicitAny`, `noUnusedLocals`, and `noUnusedParameters` on. Match `moduleResolution` and path aliases to the bundler and TypeScript version actually in use.
- Export shared types from regular `.ts` modules. Reserve `.d.ts` for ambient declarations: env variables, asset imports, untyped packages.
- Follow the project's naming convention. Where none exists, do not prefix interfaces with `I` or types with `T`; enforce whichever is chosen with `@typescript-eslint/naming-convention`, not by review comments.

## React

- Follow the Rules of Hooks and project lint rules.
- Keep components pure during render.
- Keep effects minimal and explain external synchronization.
- Avoid overusing memoization; use it when there is a real identity/performance reason or project convention. "Memoize these components" is a valid finding only with a profile or a named unstable prop behind it.
- Keep controlled/uncontrolled form behavior consistent.
- Prefer accessible native controls before custom interaction widgets.

## Redux Toolkit

- Create the store with `configureStore`; extend middleware with `getDefaultMiddleware().concat(...)`. Do not mix in `applyMiddleware` or put middleware in `enhancers`.
- Register the reducer and middleware of every RTK Query API slice; a missing middleware silently breaks caching, invalidation, and polling.
- Keep `serializableCheck` and `immutableCheck` on. Narrow them with `ignoredActions`/`ignoredPaths` instead of switching them off.
- Import RTK Query from `@reduxjs/toolkit/query`; the `@rtk-incubator/rtk-query` package is obsolete.

## Sources

- TypeScript Handbook: https://www.typescriptlang.org/docs/handbook/intro.html
- ESLint rules: https://eslint.org/docs/latest/rules/
- typescript-eslint rules/configs: https://typescript-eslint.io/rules/
- React pure components: https://react.dev/learn/keeping-components-pure
- React hooks linting: https://react.dev/reference/eslint-plugin-react-hooks
- React `memo`: https://react.dev/reference/react/memo
- Google TypeScript Style Guide: https://google.github.io/styleguide/tsguide.html
- Redux Style Guide: https://redux.js.org/style-guide
- Redux Toolkit `getDefaultMiddleware`: https://redux-toolkit.js.org/api/getDefaultMiddleware

