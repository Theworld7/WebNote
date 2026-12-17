# The window chrome is the first region on Naive UI

The editor's chrome is a hand-assembled set of shadcn-vue components under `src/components/ui`,
and the application has a second component library on the side (ADR-0061). This record is about
the first region that moves over, and about the two pieces of plumbing every later region will
need.

**The decision.** The window chrome — the 44px title bar, with its brand mark, the five global
actions, undo and redo, the new-version entry, the page-style entry and the word count — is
written in Naive UI: `n-button` for every button, `n-tooltip` for every hint, `n-text` for the
two pieces of text. A single `n-config-provider` (`src/components/NaiveProvider.vue`) sits above
the whole application and carries our theme. Nothing else in the application has moved yet, and
the migration continues region by region.

**Why the chrome goes first.** It is the most separable region in the application: one row, no
editing state, every button with a single job. It also has a self-check page of its own
(`design/chrome-check.html`), so a mistake shows up as a red line rather than as a feeling.
Regions that hold text are later, because those are the ones where a library's opinion about
typography is most likely to fight ours.

**The theme is our tokens, not a second palette.** `src/lib/naive-theme.ts` maps Naive UI's
variable names onto ours, and every value in it is a `var(--token)` reference rather than a
copied hex. The colours therefore keep their single source in `style.css` and keep following
the `.dark` class at runtime — the override file itself never changes with the appearance. What
does change with the appearance is Naive UI's own base theme (`lightTheme` / `darkTheme`),
because the values it derives — disabled opacity, shadow density — are only sensible next to a
base of the right depth. ADR-0010's lesson applies in reverse: a second palette would have
needed a second dark variant, and nobody would have remembered to update it.

**The base theme is not enough on its own.** `preflight-style-disabled` is set on the config
provider: Naive UI's global stylesheet rewrites `body`'s font size, family and line height, and
this project's `body` is governed by `style.css` and by the base-size preference (which scales
the root font size). Letting the library rewrite it would split the typography specification in
two. `abstract` is set as well, so the provider adds no wrapper element around the
application.

**Per-instance tweaks are inline variables.** Naive UI writes its theme values into the
element's own inline custom properties (`--n-text-color` and friends), and an inline value
outranks a class rule. So a button that wants its own hover colour or its own corner radius
must say so in an inline style, not in a stylesheet rule. The global defaults — sizes, colours,
hover background — live in the theme override; the handful of per-button exceptions live in a
named constant next to the button (`ACTION_STYLE` in `TitleBar.vue`, `STYLE` in
`NewVersionButton.vue`). A `color` prop is not an alternative: Naive UI treats it as a colour
string and derives hover and pressed shades from it in JavaScript, which `var(...)` cannot
survive.

**Two things in the chrome stay hand-written.** The three window buttons on Windows reproduce
the platform's own caption buttons — full row height, square corners, the close button turning
red on hover. Naive UI has no component for that, and dressing an `n-button` up to match would
give the three buttons a radius, a hover tint and a focus ring the system's three do not have.
The cross-browser notice in the middle of the bar is a pill with a Chinese "close" label on its
button; `n-alert` is a bordered box with a close icon of its own, and turning it into that pill
would mean overriding more of it than drawing it. Both are content of the platform rather than
generic widgets.

**One accessibility rule is ours.** Naive UI turns the outline off on its buttons
(`.n-button { outline: none }`), so the focus ring is restored in `style.css` — the brand
colour, the same one every other focusable element uses.

**Consequences.** Naive UI is in the bundle for the first time; the previous statement in
ADR-0061 ("the bundle does not move") holds only until the first region moves. The five
provider-bound APIs (`useMessage` and the rest) are still unmounted: this region needs none of
them, and mounting a provider that nothing uses is not free. The rule from ADR-0061 still
stands — a missing provider throws in `setup` and takes the whole region down with it — so the
provider comes with the region that first calls the API.

**How this was checked.** `pnpm build` (vue-tsc plus the production build) passes. The chrome
self-check gained a section that pins the migration itself: the action button is an
`n-button`, the brand mark and the word count are `n-text`, the action button is still 24px
square, and its corner radius is the control step rather than a circle. The existing chrome
assertions — height, drag surface, word-count width, the new-version button's place in the
cluster — still pass unchanged. The pages that mount the title bar (`chrome-check`,
`tab-housing-check`, `theme-mode-check`) and the ones that mount its children
(`update-check`, `page-style-check`) now mount the provider as well, which is the same rule
the self-check pages already follow for `provideWorkspace` and `provideSettings`.
