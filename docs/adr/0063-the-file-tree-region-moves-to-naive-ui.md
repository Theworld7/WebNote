# The file tree region moves to Naive UI, but not its rows

The editor's chrome was the first region on Naive UI (ADR-0062). This record is about the
second one — the file tree region on the left: the workspace row, the search box, the tree's
menus, the tree's buttons, and the three dialogs that hang off the tree. It also records the
one thing in that region that deliberately stays hand-written.

**The decision.** The file tree region is written in Naive UI: `n-input` for the search box,
`n-button` for every button, `n-dropdown` for every menu, `n-tooltip` for the hints, and
`n-modal` (in its `dialog` preset) for the three dialogs. The tree's rows are still drawn by
hand — that is the point of the second half of this record.

**What replaced what.**

| Was | Now |
| --- | --- |
| shadcn `Input` in the search box | `n-input` (the box around it is still a plain div, so the "focused" tint has one source) |
| shadcn `DropdownMenu` / `ContextMenu` | one `n-dropdown` in manual mode, driven by a list of options |
| shadcn `Button` in the sidebar header and in the tree rows | `n-button` |
| reka `Tooltip` in the sidebar header | `n-tooltip` |
| shadcn `AlertDialog` for create / rename / delete | `n-modal` with the `dialog` preset |

**The menu is one list, rendered in two places.** The file menu used to be a component that
rendered reka menu items; it is now a list of options (`useFileMenu`) plus a dispatcher that
runs the chosen key. The tree row's `⋯`, the tree row's right click and the editor tab's right
click all feed that same list, so ADR-0046 still holds — one menu, three entrances. The
`n-dropdown` itself is a single instance mounted at the application root (`FileContextMenu`),
because the sidebar can be collapsed while the tab's menu still has to work.

**Manual mode is what made one instance possible.** The menu is opened with `trigger="manual"`
and an explicit position: the `⋯` button anchors it to its own right edge, a right click
anchors it to the cursor. `n-dropdown` has no context-menu mode of its own, and the position
is the only reason the three entrances can share one component.

**The long press is ours now.** The old menu library had a `pressOpenDelay`; Naive UI has no
such idea. The timer lives in `usePressHold` (`LONG_PRESS_MS`, the same number the row's
`data-[pressed]:duration-500` transition uses), and the click that the browser may still fire
after the finger lifts is swallowed by the same composable, so a long press no longer opens
the file behind it.

**The rows stay hand-written.** `n-tree` was the obvious candidate and was rejected:

- *Keys are not unique.* In the integrated data-table view the same table hangs under every
  note that references it, so the same path appears twice in the tree. `n-tree` keys must be
  unique; two notes referencing one table would break the tree outright.
- *The drag is a move into a folder, not a reorder.* The tree's drag only accepts folders as
  drop targets (ADR-0003), and the drop target is read off the row under the pointer.
  `n-tree`'s own drag model is about placement among siblings.
- *The rows carry things a tree node has no slot for.* Each row has a hover-revealed `+` and
  `⋯`, a long press, a right click, and the level guides drawn in the left margin.

So the row stays a `div` with the project's own classes, and only the widgets inside it move
to Naive UI.

**Naive UI cannot derive a colour from a CSS variable.** Two of its themes compute a shade
from the primary colour in JavaScript (`n-dropdown`'s pressed option, `n-input`'s focus ring),
and it cannot parse `var(--color-brand)` — or `oklch()`, for that matter. Those two components
therefore get a placeholder primary colour used only for the derivation, and the results are
immediately overwritten with our own tokens (`lib/naive-theme.ts`). The placeholder is not a
second palette: it never reaches the screen.

**Consequences.** `FileMenuItems.vue` is gone; its content is `useFileMenu`. The file menu is
no longer a component but a list, so the three entrances share it rather than share a
renderer. The tree's buttons are `n-button`s, whose sizes and radii are inline variables, so
the twenty-pixel buttons in the rows carry their own measurements
(`--n-height: 1.25rem` and friends) instead of a Tailwind class.

**How this was checked.** `pnpm build` (vue-tsc plus the production build) passes. The
self-check pages that cover this region were updated rather than skipped: `context-menu-check`
(the menu's contents, its entrances, the long press, the dialog behind it), `sidebar-check`
(the tooltip and the search box's geometry), `tree-integration-check` (the integrated view),
`create-check` (the `+` buttons), and `menu-check` (the recipe family the file menu belongs
to). The pages that mount the sidebar now mount `NaiveProvider` as well, since the sidebar
needs the theme context.
