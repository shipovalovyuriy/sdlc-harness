# Frontend Standards

Use with `typescript-react.md` for React/TypeScript UI work.

## Implementation Checks

- Reuse existing design-system components, icons, tokens, routes, loaders, and data hooks before adding new primitives.
- Place code in the existing UI ownership structure: page/route for composition, component for reusable view, hook for reusable state/effects, service/client for I/O.
- Keep UI state explicit: loading, empty, error, permission-denied, partial data, success, and optimistic states when relevant.
- Avoid side effects during render. Put effects in the proper lifecycle/hook and make dependencies intentional.
- Preserve accessibility: semantic controls, labels, focus order, keyboard access, visible error text, and sufficient contrast.
- Avoid layout shifts from dynamic labels, hover states, async data, or long text.
- Keep data fetching, transformation, and view rendering separated according to local project patterns.
- Do not hardcode mock data in production paths unless the workorder explicitly calls for fixture/demo mode.
- Avoid unnecessary render churn from unstable object/function props, broad context updates, or expensive work inside render.
- Extract shared components only when there are at least two real uses or a clear domain boundary.
- Use one UI kit and one styling approach per project. Do not add a second kit, CSS-in-JS library, or preprocessor next to the existing one.
- Take colors, spacing, typography, shadows, and breakpoints from the theme/tokens. Hardcoded values that duplicate a token are a finding.
- Never render unsanitized HTML. `dangerouslySetInnerHTML` and equivalents need a sanitizer with an explicit tag/attribute allowlist.
- Wrap routes in an error boundary so a failed render or lazy chunk shows a fallback, not a blank page. Handle errors in one central place, not per component.
- Handle auth failures (401/403, token refresh) in one interceptor or middleware, not in each request.
- Read hosts, URLs, and keys from environment config. No hardcoded IPs or base URLs; every declared env variable is used, typed, and documented.
- Compare roles, statuses, and other domain codes through named constants or enums, never bare numbers or strings.
- Keep shareable view state (active tab, filters, sort, page) in the URL when users expect links and reload to restore it.
- Paginate or virtualize lists whose size is unbounded.
- Leave no dead weight: unused dependencies, exports, files, hooks, commented-out code, stub providers, or `console.log`. One library per job (no `lodash` plus `lodash.debounce`, no library and a hand-written copy of it).
- Keep page and feature folders in one consistent shape; follow the layout already in the repo instead of introducing a new one.

## Review Checks

- Does the UI match `02-ui-spec.md` and accepted `02-ui-prototype.md` states?
- Does browser verification cover the primary flow and required states?
- Are forms validated on client and server where applicable?
- Are destructive actions confirmed or reversible according to product requirements?
- Are hidden/disabled controls still protected by backend permissions?
- Is new UI code using existing components/hooks/services instead of duplicating behavior?
- Does the implementation avoid obvious unnecessary re-renders or repeated data transformations?
- Does every pending request show a loader and block duplicate submits, and does every empty result show a message?
- Are spacing, field sizes, and filter/search controls consistent with the same patterns elsewhere in the app?
- Is lint actually enforced? Lint disabled in the build (for example `DISABLE_ESLINT_PLUGIN`) is acceptable only when CI runs it; errors-as-warnings need `--max-warnings 0` or equivalent.
- Is each finding backed by a lint rule, official doc, or written project convention? Team preferences without one (wrapper component instead of `div`, a specific preprocessor, name prefixes) are non-blocking suggestions.

## Tooling For Evidence

- Dead code and unused dependencies: `knip` or `depcheck`.
- Duplication: `jscpd`.
- Oversized components: ESLint `max-lines`, `max-lines-per-function`, or a complexity rule with an agreed threshold. Without a threshold, "split this component" needs a named mixed responsibility.

## Sources

- React docs: https://react.dev/learn/keeping-components-pure
- React ESLint plugin: https://react.dev/reference/eslint-plugin-react-hooks
- React error boundaries: https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary
- OWASP XSS prevention: https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html
- Knip: https://knip.dev/
- WCAG quick reference: https://www.w3.org/WAI/WCAG22/quickref/
