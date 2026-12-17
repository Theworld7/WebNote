# Naive UI joins as an on-demand library, and nothing is replaced yet

The editor's chrome is Tailwind v4 plus a hand-assembled set of shadcn-vue components under
`src/components/ui`. Each of those files is ours: a button, a dialog, a tooltip, a popover — written
out by hand, styled with our tokens.

**The decision.** Naive UI is installed as a second component library and wired in through
unplugin-auto-import and unplugin-vue-components' `NaiveUiResolver`, so that a component can be
written as `<n-button>` in a template and an API as `useMessage()` in a script, with no import
anywhere. **No part of the interface is replaced yet.** The migration goes region by region — one
region at a time, each verified on its own — and the plumbing exists so the first region can start
without a setup commit.

**Two ways in, and why both.** A component in a template is resolved by
`unplugin-vue-components` + `NaiveUiResolver`, which injects the import of naive-ui's `NButton` and
friends. An API in a script is injected by `unplugin-auto-import`, from the list in
`vite.config.ts`. The list is explicit rather than the whole library: only the five provider-bound
APIs, the two themes and the four locale packs are offered, because those are the ones a component
of ours would reach for.

**Types are derived, not generated.** unplugin-vue-components can write a `components.d.ts`, but
only for the components the *current build* saw. A component introduced today would have no prop
types until a build had run — the type gate would pass on a prop that does not exist.
`src/naive-ui.d.ts` instead maps over `typeof import("naive-ui")` and registers every `N`-prefixed
export with Vue's `GlobalComponents`, so a component's type is there from the moment it is named,
and the list of components is naive-ui's own export table rather than a second copy of it.
`unplugin-vue-components` is left with `dts: false` — it still resolves and injects, it just does
not write the declaration file.

**Vue's own APIs are not auto-imported.** unplugin-auto-import's `vue` preset is deliberately not
enabled: every file in this project imports `ref`, `computed` and the rest from `vue` explicitly,
and turning that on would be a sweeping change to every file for no gain.

**The plugin must not scan `src/components`.** `dirs: []` — the local components stay explicitly
imported, so "what is registered" has one answer per file.

**Three things the library wants that the app does not have yet.**

- *Providers.* `useMessage`, `useDialog`, `useNotification`, `useLoadingBar` and `useModal` throw
  when there is no matching provider above them (`[naive/use-message]: No outer <n-message-provider
  /> founded.`). The throw happens in `setup`, so the whole component fails to render — it is not a
  console warning, and the region that uses one of these APIs disappears with it. Each of them needs
  its provider (`n-message-provider` and the rest) mounted once, near the root.
- *A theme.* naive-ui has a theme of its own, and the app has its own tokens (`--color-brand` and
  the rest, ADR-0010). Without an `n-config-provider` carrying ours, a naive-ui component is drawn
  in naive-ui's default light theme, whatever the app's appearance is.
- *A font.* naive-ui's common theme sets `fontFamily` to its own stack. The project keeps exactly
  one font stack (ADR-0027), so a naive-ui component has to be given ours.

**Consequences.** The bundle does not move: nothing imports naive-ui yet, so `vite build` produces
the same output as before. The type gate costs about half a second more (9.4s → 10.0s) because the
whole naive-ui type graph is now loaded. The three gaps above are what the first region has to
close, and closing them belongs to that region, not to this one.

**How this was checked.** A throwaway component using `<n-button>` and `useMessage()`: `vue-tsc`
rejected `type="nope"` and `message.info()` with no arguments, so the component and the API both
resolve and carry types; `vite build` put naive-ui's CSS variables (`--n-`) into the main chunk;
and the dev server, driven over CDP with `design/cdp-dump.mjs`, rendered a `.n-button` into the DOM
— once a provider was in place, and not before.
