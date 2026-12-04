# Anti-Patterns

Read this before final delivery. If the design depends on several of these mistakes, rework it instead of polishing harder.

## Structural Anti-Patterns

- Starting with the navbar, sidebar, or page shell before the core feature is clear
- Filling the whole screen because the display is large
- Making every section equally loud
- Giving several actions "primary" treatment on the same surface
- Using borders everywhere instead of grouping with spacing and background contrast
- Stacking large peer tables or lists at full length so an earlier block buries another
  important task, without a visible direct route to it
- Replacing those stacks with tabs when users need to compare the hidden content, or squeezing
  wide tables into equal columns that make their data unreadable
- Imposing the same tiny preview limit on every list, or forcing all section headings above
  the fold at the expense of a useful working area
- Giving a secondary panel the same space and emphasis as the main work without a task reason
- Adding nested vertical scroll regions or sticky bars to compensate for a weak page structure
- Filling the first viewport with oversized page headers, summary cards, and toolbars so the
  actual task starts below them
- Rendering repeated identical records as separate rows instead of collapsing them into one
  row with a count
- Placing Save and Cancel, an add form, or a summary after a table or list that can grow, so
  it drops out of view at realistic volume
- Showing commit controls only after the first edit, so the content jumps under the cursor
- Opening an inline add form below a long list instead of in a dialog or drawer
- Testing placement with three sample rows and calling it verified
- Ignoring how the same problem is already solved on sibling screens and inventing a new
  empty state, rail, save bar, or feedback style

## Hierarchy Anti-Patterns

- Solving hierarchy only with larger font sizes
- Using gray text on saturated or tinted backgrounds where contrast collapses
- Making labels as visually strong as the values they describe
- Letting semantic heading levels dictate visual size in app UI

## System Anti-Patterns

- Building a screen from scratch inside an existing app: new wrappers, own empty state or
  toolbar, a second styling system, or hardcoded values that tokens already cover
- Copying a shared component into a feature folder and tweaking it instead of adding a variant
- Giving one screen of an existing product its own personality, motif, or density
- Choosing spacing, font sizes, radii, or shadows one pixel at a time
- Mixing unrelated radii, shadow styles, or color ramps without a system
- Creating ad hoc lightened and darkened colors instead of stable shade tokens

## Readability Anti-Patterns

- Center-aligning long-form text
- Stretching forms or prose too wide
- Using too many font sizes
- Relying on accent-colored links everywhere in interfaces where almost everything is interactive

## Feedback And State Anti-Patterns

- Communicating success and failure only with color
- Treating empty states as an afterthought
- Stacking full-width success banners above the work, or showing the same message in two banners
- Turning standing facts such as read-only mode into a full-width banner instead of a quiet label
- Giving the routine state a loud pill in every column or row, so real exceptions stop standing out
- Assuming clean marketing imagery or perfect user-uploaded images

## Form And Interaction Anti-Patterns

- Mirroring the final output so literally that the form loses labels, validation, logical order, or mobile usability
- Using identical field widths when they actively misrepresent the expected length of stable inputs
- Styling selectable cards without preserving radio-group semantics, focus visibility, or a clear selected state
- Treating a small icon as the entire touch target
- Placing a frequent mobile CTA in a hard-to-reach area without a task or platform reason

## Table And Grid Anti-Patterns

- Hiding horizontal overflow behind a scrollbar at the bottom of a tall table, with no arrows
- Printing dashes or placeholders in empty cells when blank already means "no data"
- Letting browser-default bold on `th` make every row label as loud as the totals
- Putting the total after unrelated derived rows instead of under the rows it sums
- Five-line column headers that push the working rows below the fold
- Editable cells that append to the old value on click, keep `2+3` as text after Enter, or
  show the formula result as a clipped second line inside the cell
- A second keyboard behavior for the same gesture than the product's main editable table

## Navigation Anti-Patterns

- Adding icons, descriptions, or images to every dropdown item until nothing is visually prioritized
- Building a multi-column menu without clear category headings or predictable reading order
- Shrinking a desktop mega menu onto mobile instead of designing a mobile disclosure pattern

## AI Slop Anti-Patterns

- Defaulting to the same centered hero, soft gradient blob, and three-card feature grid regardless of context
- Reaching for novelty before the task flow is understandable
- Adding decorative motion, glass effects, or glow to disguise weak information architecture

If the interface still looks exciting after muting the accents and removing the polish, the structure is probably strong.
