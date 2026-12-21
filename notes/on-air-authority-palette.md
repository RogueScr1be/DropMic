# On-Air Authority palette (locked 2026-12-20)

Full dark-theme repaint of the app around the DropMic icon/splash colors: Vanta
Charcoal `#0C0E12`, Studio Cream `#F5EFE6`, On-Air Crimson `#FF2D46`. Retires
the light-cream app background, the royal-purple completion-burst dot, and the
deep-navy "results dashboard" surfaces.

## Where the tokens live

`src/ui/theme.ts` is still the single source of truth. New semantic tokens
(`bgCanvas`, `bgSurface`, `bgElevated`, `borderHairline`, `borderStrong`,
`flapSeam`, `textPrimary`, `textSecondary`, `textMuted`, `textInverse`,
`textOnCrimson`, `onAir`, `onAirPressed`, `onAirGlow`, `shine`, `shineTint`,
`work`, `workTint`) are the ones to reach for in new code. Every pre-existing
token name (`ink`, `background`, `coral`, `board`, `stage`, ...) is kept as an
alias onto the new values so the whole app repaints without a rename pass —
do not add new call sites for the legacy names.

## Hazards hit doing this pass (read before touching theme.ts again)

Several legacy tokens were overloaded with two unrelated meanings depending on
which style property they sat in — a straight value swap on the token broke
one of the two meanings every time. If you touch a legacy token's value,
re-grep every call site's surrounding property name first, don't assume the
name tells you how it is used:

- `ink`/`inkStrong` were both "primary text on the app's cream background" AND
  "this one card's intentionally-dark navy background" (results hero cards,
  score badges, Settings icon, challenge CTAs). Text usages became
  `textPrimary`; background usages were split per call site into `onAir`
  (actual CTA fills), `bgSurface`/`bgElevated` (cards), or `flapSeam`
  (shade/overlay fills) — never a single alias.
- `boardCell`/`boardCellBorder` read like "tile face" colors but are only ever
  used as *foreground* (letter/caption text) against the `board`/`boardChassis`
  tile background, in every file that uses them (`SolariBoard`,
  `SolariTickerRow`, `WelcomeScreen`). They alias to `textPrimary`/
  `textSecondary`, not a background value.
- `successSoft`/`coralSoft`/`dangerSoft` are used as plain opaque
  foreground colors (checkmarks, eyebrow labels, soft body text) in several
  places, not only as tinted badge backgrounds — they stayed opaque pastel
  tones, not translucent. The new `shineTint`/`workTint`/`onAirGlow` tokens
  are the ones to use for an actual translucent badge fill in new code.
- Any card that filled with `dangerSoft` as a light pink background (delete
  confirmation, Take Two retry-unavailable notice, three auth/age-gate/settings
  error banners) was switched to a dark `bgElevated` card with a `danger`
  left-accent border instead of keeping a light card — a light-on-dark alert
  card dragged every text color sitting on it into a second contrast bug.
- Any "selected" pill/segment that fills with `textPrimary` (duration picker,
  Take 1/Take 2 selector, the two Welcome screens' Start CTA) needs its label
  flipped to `textInverse`/`textOnCrimson` — the fill used to be dark, so the
  label used to be light; now the fill is light.

## Deliberately left alone

- `ScoreReveal`'s four dimension colors (`structure` lavender `#A98BC0`,
  `specificity` coral `#E86F61`) are a separate, recently-locked design
  decision (see `dropmic-score-reveal-spec.md`) — not the retired royal
  purple (`#482252`, which only ever appeared in the completion-burst dot
  array and is gone now). Left as their own hex values on purpose.
- `flow` (`#E4572E`, the "Flow: N days" badge/ring accent) is a separate,
  previously-approved brand color, not part of this palette's token set.
  Left unchanged.

## Status

Code-level repaint + contrast pass only. `npm run typecheck`, `npm run lint`,
`npm test` (850/850), and `npm run web:export` all pass clean. No simulator or
device pass has been done — per this repo's own contract, visual acceptance on
a dark theme this broad (every screen's background/text/border relationship
inverted) needs a real device/simulator pass before it ships, same as any
other UI claim here.
