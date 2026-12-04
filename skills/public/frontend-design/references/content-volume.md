# Content Volume And Action Placement

Read this before placing any action, form, banner, or summary on a page that holds a table,
list, grid, or other region that can grow. Most "the button disappeared" failures are not
visual bugs: the control was placed after content whose size was never estimated.

## Run The Volume Pass First

Do this on paper before writing layout code, and repeat it when a review adds new controls.

1. List every growing region and estimate its largest realistic size, not the sample data:
   rows x row height, columns x column width, wrapped labels, expanded rows, stacked banners.
   A year of months, a few hundred recipients, or ten validation errors are ordinary cases.
2. Compare that size with an ordinary laptop viewport (about 1440x800, minus app chrome) and
   a narrow mobile viewport.
3. List every action, form, total, and message rendered after or inside that region.
4. For each item, answer: at maximum volume, can the user see it or reach it in one obvious
   step from where they are working? If the answer is "scroll past all the data", move it.

## Anchor Actions To The Viewport, Not To The End Of Content

| Item | Put it here | Not here |
| --- | --- | --- |
| Commit actions (Save, Cancel, Apply) for edits made in a table or form | A sticky bar at the top of the working area, next to the object's name | A bar after the table, or a sticky bottom bar inside a column that also scrolls |
| Add-entry for a growing collection ("Add row", "Add recipient") | A stable entry point: the toolbar, or a fixed "+ Add" row the user already knows | An inline form appended after the last row |
| The form that an add-entry opens | A dialog or drawer anchored to the viewport | Below the table, where it opens off-screen |
| Totals for the rows above | Directly after the rows they sum, sticky when the region scrolls | After unrelated derived sections |
| Page-level hints and legends | One short line near the region they explain | Repeated per row or per cell |

Keep commit controls present and disabled when there is nothing to save, and show a quiet
"Unsaved: N" hint beside them. Controls that appear only after the first edit push the
content down while the user is typing in it.

## Feedback Must Not Push The Work Down

- Transient success ("Saved", "Deleted") is a toast or an inline status line, not a banner
  stacked above the content. It should disappear on its own.
- Use a persistent banner only for a state that still needs action (conflict, failed save,
  missing permission). Place it next to what it concerns and give it the action.
- Never show the same message twice ("Saved" banner plus "Saved, recalculation queued" banner).
  Merge them or drop one.
- Read-only mode, scope, and similar standing facts are a quiet label beside the title, not a
  full-width banner.
- Per-item status that is already visible in the data (a column header, a row badge) does not
  need a summary banner as well.

## Make The Normal State Quiet

Status repeated in every column or row (recalculated, synced, ok) should be a muted line or a
small icon. Reserve pills and color fills for exceptions: errors, pending work, locked or
closed periods. When every header carries a green pill, the one red pill stops standing out.

## Verify At Maximum Volume

- Render the page with realistic maximum content: long periods, many rows, long names,
  several warnings at once. Seed or mock data if the environment has only a few rows.
- From the initial viewport, reach each action, form, and total without scrolling through the
  data first. Open the add form from the last row and check it appears in view.
- Make an edit and confirm nothing jumps under the cursor and the save control is visible.
- Check the same on a narrow viewport, where toolbars wrap and push content further down.
