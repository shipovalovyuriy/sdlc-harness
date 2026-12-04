# Data Grids And Editable Tables

Use this reference for wide tables (months, periods, many measures), spreadsheet-like editing,
and any table where users type values into cells. Pair it with
[content volume](content-volume.md) for where the table's actions and totals live.

## Match The Product's Existing Table First

Before styling a new grid, open the most similar table already in the product (the one users
edit most) and copy its header style, cell padding, number alignment, editing behavior, and
modified-cell marking. Users carry keyboard habits between tables; a second behavior for the
same gesture is a defect, not a variation.

## Horizontal Overflow Must Be Visible

- Keep the row-label column sticky so values never lose their row.
- When columns do not fit, show round previous/next arrow buttons over the header edge of the
  scrolling area, one column per click, visible only when scrolling in that direction is
  possible. A thin scrollbar at the bottom of a long table is not discoverable.
- Give the scroller `scroll-padding-left` equal to the sticky column width so keyboard
  navigation never parks the focused cell under it.
- Keep horizontal scroll local to the table; the page itself should not pan.

## Header, Rows, And Totals

- Column headers: one label line plus at most one quiet status line. Move counts, links, and
  long explanations into tooltips or a details panel; a five-line header steals working rows.
- Row-label cells are often `th`; reset their browser-default bold. Bold only group and total rows.
- Put the total directly under the rows it sums and name its unit ("Total, cpu"). Derived or
  money rows that are not part of that sum come after it.
- Blank means blank. Do not print dashes or placeholder glyphs in empty cells when the legend
  already says "empty = no data"; the noise hides real zeros.
- Row actions such as delete stay in the row (end column or revealed on hover); do not add
  a column per action.

## Cell Editing Behavior

- Focusing a cell selects its whole value so typing replaces it. In Chrome the `mouseup` of the
  focusing click collapses a selection made in `focus`; record on `mousedown` that the input was
  not focused yet and call `preventDefault()` plus `select()` on that first `mouseup` only.
- `Enter` commits and moves down in the same column; `Shift+Enter` moves up; `Tab` moves right,
  skipping locked cells; `Esc` reverts the cell to its value on entry.
- Arithmetic input (`1 200/12`, `2+3`): show the result as a small floating hint under the cell
  while typing, not as a second line inside the cell. `Enter` and blur collapse the expression
  into its result; an incomplete expression keeps focus in the cell and says so.
- Mark modified-but-unsaved cells the same way the product's main table does, and keep the
  focus ring distinct from that mark.
- Locked cells (closed period, no permission) look read-only and explain why on hover.

## Quick Checks

- Does the grid match the product's primary editable table in look and keyboard behavior?
- With 12-24 period columns on a laptop, are the arrows visible and does each click move one column?
- Is every typed formula replaced by its value after `Enter`?
- Do totals sit under the rows they sum, and do empty cells stay empty?
