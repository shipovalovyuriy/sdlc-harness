# Working In An Existing Product

Read this before any design or code when the repository already ships UI: a components
folder, a theme or token file, a UI kit dependency (Primer, MUI, Ant, shadcn, Chakra), or other
pages. In that case the product is the design system. Your job is to extend it, not to
restyle it, and "make it better" means "make it consistent and clearer with what exists".

## Study Before You Design

Spend the first part of the task reading code, not writing it.

1. Project rules: `CLAUDE.md`, `AGENTS.md`, `DESIGN.md`, `docs/design*`, contribution notes.
   Treat their component, token, and styling rules as constraints.
2. The shared layer: the components index or barrel file, layout primitives (page shell,
   paper or card, section header, split panel, table shell), form controls, dialogs, drawers,
   toasts, empty-state and loading components, icon sets, and the global CSS variables or theme.
3. The styling stack actually in use (for example `sx` props plus CSS variables). Use the same
   stack; never add a second styling system for one screen.
4. Two or three sibling screens closest to the task: same section of the app, same pattern
   (rail plus editor, period table, filter drawer, create dialog). Read their code, not only
   screenshots, and note spacing, header structure, button sizes and variants, where save and
   add actions live, how success and errors are shown, and what empty states look like.

## Write A Reuse Inventory

Before coding, list each part of the new UI and the existing piece it will use, with a file
path. Typical rows:

| Part | Reuse |
| --- | --- |
| Page or panel layout | split panel, rail, main column, page shell |
| Header and action bar | the editor action bar of the sibling screen |
| List, rail rows, search | the rail row and rail search used elsewhere |
| Table or grid | the main table's styles, scroll arrows, cell editor |
| Forms, selects, amount inputs | shared field components and their validation display |
| Dialogs and drawers | the product's dialog component and footer button pattern |
| Empty, loading, error | the shared empty-state component and skeleton style |
| Feedback | the toast mechanism already mounted in the app |
| Colors, spacing, type, radius | existing tokens and CSS variables |
| Icons | the icon set already imported |

Any row without an existing answer is a gap. Fill gaps in this order: use an existing component
as is; add a prop or variant to it; compose existing primitives; only then create a new
component, placed in the shared layer if another screen could use it. State each gap and the
reason in your summary.

## What Not To Do In An Existing Product

- Rebuild a component that exists (a second empty state, toolbar, rail row, or table header).
- Copy a shared component into a feature folder and tweak it.
- Hardcode colors, shadows, or font sizes that a token or CSS variable already covers.
- Add a new spacing scale, radius, font, icon set, or feedback mechanism.
- Give one screen its own "personality" or decorative motif; personality and density are inherited.
- Redesign the shell or navigation when the task is one screen.

## Verify Against The Sibling Screen

Render the new screen and its closest sibling side by side at the same viewport. Paddings,
header height, button sizes and variants, table typography, empty state, and feedback should
match unless a difference was deliberate and named. If a reviewer could tell the screen was
built by someone else, it is not done.
