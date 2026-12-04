# A file's menu opens where the file is

Right-clicking a file in the tree popped the menu wherever the pointer happened to be. The
same file gave two different menus depending on whether you hit the name or the far end of
the row, and a menu that slides around under the cursor is hard to aim at on a trackpad.

## The decision

**The menu is anchored to the file, not to the pointer.** `FileMenuContent.vue` replaces
`ContextMenuContent` in the two places a file can be right-clicked (the tree row and the
tab), and hands reka a `reference` instead of letting it use the pointer's virtual anchor.
The anchor is a virtual element built by `menuAnchor` in `lib/floating.ts`: horizontally it
lines up with the file's name (`data-menu-anchor` marks it), vertically it sits on the
bottom edge of the row — so the menu grows out of the row rather than out of the text
baseline.

The direction is `side="bottom"`, `align="start"`: the menu hangs under the name, and
floating-ui still flips it up when the row sits near the bottom of the window.

Nothing else moved. The trigger still opens the menu, the row still keeps its
`data-state="open"` tint while it is open, Esc still closes it, and the touch path still
long-presses into the same menu (`pressOpenDelay` is untouched) — a long press now opens
the menu under the file too, instead of under the finger.

`ContextMenuContent.vue` grew one prop: reka's context-menu type omits `side`
(`Omit<MenuContentProps, 'side' | 'align' | …>`), so the direction could not be set from
the outside without a type assertion. The wrapper declares it and defaults it to
`"bottom"`.

## Consequences

- `design/context-menu-check` gained five assertions: the menu lands below the row, its
  left edge lines up with the file name, right-clicking the far end of the row puts the
  menu in exactly the same place as right-clicking the name, and the tab's menu lands
  below the tab the same way.
- The anchor is read from reka's root context (`triggerElement`), which is why the anchor
  lives in its own component instead of inside the tree row: a row cannot inject from a
  provider that is its own child.
- Any future menu that wants the pointer behaviour back passes `side="right"` and no
  `reference` — the two are independent.

## Revisit if

The tree gains a second column of per-file actions that needs its own anchor, or the
menu grows a "remember where I right-clicked" preference — the anchor is a single
function, so that would be a change in one place.
