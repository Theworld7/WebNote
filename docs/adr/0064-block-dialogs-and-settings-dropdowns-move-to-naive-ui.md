# Block dialogs and the settings dropdowns move to Naive UI

The window chrome was the first region on Naive UI (ADR-0062), the file tree the second
(ADR-0063). This record is about the third: the dialogs that live inside a block, and the
dropdowns that live inside a block's settings menu.

**The decision.** The eight dialogs that blocks open are Naive UI's `n-modal` in its card
preset, wrapped in one thin component (`components/BlockDialog.vue`). The dropdowns in the
block settings menus are Naive UI's `n-select`, reached through the one component that
already owned that job (`settings-menu/MenuSelect.vue`).

| Was | Now |
| --- | --- |
| shadcn `AlertDialog` in the bookmark, gallery, playlist, vault, data-table and ledger blocks | `n-modal` (card preset) through `BlockDialog` |
| a native `<select>` in `MenuSelect` | `n-select` |
| a native `<select>` written out in the gallery, subscription, kanban, playlist, bookmark and ledger settings menus | `MenuSelect` (so there is one place that knows how a settings dropdown looks) |

**Why a wrapper for the dialogs.** Eight dialogs share one skeleton — a title, a line of
explanation, a body, and a row of buttons under a divider. The skeleton lives in one place;
each dialog declares its title, its width and its buttons. The wrapper draws the body and the
footer itself and leaves `Card` with nothing but the shell: the surface, the border, the
radius (`--rad-block`) and the shadow. `preset="dialog"` was rejected — that preset brings its
own title bar and its own confirm/cancel buttons, and these dialogs need a destructive
variant, a disabled variant and a body that scrolls.

**What stays a native `<select>`.** Four places keep the platform control, and the reason is
the keyboard model, not the looks:

- The bookmark form and the "add a song" form pick a column's *options*; the whole point of
  ADR-0059 is that an option can be created where it is picked, and that the field is walked
  with Tab rather than expanded by Tab.
- The single-select cell in the data table editor is a cell: it must not drop a filled
  rectangle into every row, and the popover must not fight the cell's own focus.
- The code block's language picker sits in the editing state, where `mousedown.prevent` keeps
  the focus inside the editor so that the block does not commit before the picker reacts
  (ADR-0018). A custom dropdown takes the focus; that is the wrong thing here.
- The "reselect the data table" control in a notice bar is a plain control in a sentence, and
  ADR-0020's colour rules already make its platform popover legible.

**Naive UI cannot derive a colour from a CSS variable — and the peer themes are worse.** Two
of Naive UI's themes compute a shade from the primary colour in JavaScript, and it cannot
parse `var(--color-brand)` (or `oklch()`). ADR-0063 handled this for `n-dropdown` and
`n-input` with a placeholder primary colour. A select is worse: the computation lives in the
*peer* theme (`InternalSelection`), and a peer theme's `self` function runs **before** the
overrides are merged in. An override of the computed value therefore arrives too late — the
`changeColor` call has already thrown, and the component renders nothing at all. The
placeholder has to reach the peer's own `common`, and the two shadows that the peer computes
have to be written out as `color-mix` instead of being computed.

**Naive UI's global preflight is a hazard on pages without a provider.** `useStyle` mounts a
global stylesheet (`n-global`) whenever a Naive UI component is rendered and there is no
`NConfigProvider` above it — that stylesheet sets `body`'s margin, font size, font family and
line height. The font family is the one that hurts: the project has exactly one font stack
(ADR-0027) and the root font size scales with the "base font size" preference (ADR-0043), so
a page that renders a Naive UI component without a provider would silently get Naive UI's own
`v-sans, system-ui, …` and a fixed 14px. The application mounts `NaiveProvider` (so the
preflight is disabled there), the self-check pages that mount block views now mount it too,
and `style.css` carries a last line of defence — an unlayered `html body` rule that restores
the project's values.

**Consequences.** ADR-0020 is narrowed rather than replaced: native selects remain in four
places, and their platform popovers are still the platform's. `MenuSelect` is now the only
place that knows what a settings dropdown looks like; the settings menus of the gallery,
subscription, kanban, playlist, bookmark and ledger blocks declare their options as
`{ value, label }` and let it draw them.

**How this was checked.** `pnpm build` (vue-tsc plus the production build) passes. The
self-check pages that cover these regions were updated rather than skipped: `bookmark-select-check`
(the dialog is a `role="dialog"` now, and the form's native select is asserted to stay native),
`playlist-edit-check` (same, plus the dialog's 250ms leave transition), `ledger-filter-check`
(the settings dropdowns are driven through Naive UI's panel, and the panel's options are read
from the one that is visible), and the pages that mount block views now mount
`NaiveProvider` — `bookmark-select-check`, `playlist-edit-check`, `ledger-edit-check`,
`vault-check` and `data-table-check`.
