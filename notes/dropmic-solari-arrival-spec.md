# Solari prompt-board arrival — motion spec (v3)

Status: implemented in `src/features/solari/SolariBoard.tsx`, uncommitted, simulator-verified. Presentation only: no change to prompt selection, scoring, Quick Read, or Take Two logic.
History: v1 was a single diagonal flip wave (~0.5s). v2 moved to a split-flap mechanism matching the owner's reference (~2s). v3 (this spec) keeps v2's mechanism and timing, adds a repeat-reveal skip and the dark/cream palette, both requested by the owner after reviewing v2.

## Mechanism (unchanged from v2)
Every tile is a split-flap module stepping on one shared clock (80ms/step). Tiles count from blank through the drum to their character; steps per tile = 3 + column + a fixed 0–3 jitter, each row starting one step after the row above, so the board lands unevenly, top rows and left columns first. Total arrival is under 2s by the model for every catalog prompt; measured about 2s on the simulator.

## Repeat-reveal skip (new in v3)
A `(revealKey, prompt)` pair already shown in this app session renders settled immediately on remount — no flip, no decoy characters, synchronous `onComplete`. This covers the back button from duration selection to the same prompt (which previously unmounted and remounted the board, re-running the full ~2s drum every time). A genuinely new prompt (a fresh `revealKey` from New Drop, or a free-prompt/skill-pack pick) still gets the full arrival. Tracked in a module-level `Set`, the same pattern already used by `ScoreReveal`/`TakeTwoCompare` (`hasRevealedSolari`/`resetRevealedSolariForTests`).

"Let's Go!" was never gated on the animation's completion to begin with (`onComplete` is ignored by the screen; the button calls `onContinue` directly) — confirmed by code inspection and by tapping it immediately after New Drop! on the simulator, which advances to duration selection without waiting for any part of the arrival.

## Palette (new in v3)
Tiles are DropMic's existing dark-neutral/warm-cream pair: `colors.board` (#0B2235) background, `colors.boardCell` (#FFF4DE) letters — both reused tokens already in the theme, not new hex values. Contrast is ~14.9:1 (WCAG AAA for normal text, well above the 3:1 floor for large text), identical in portrait and compact-landscape since only tile size changes between densities, not color. Tile border/divider moved to `colors.boardRail` for a subtle dark-on-dark seam. The board's own light cream background and hairline rules (the cabinet around the grid) are unchanged.

## Readability and interruption (unchanged from v2)
The board's accessibility label is the full prompt from the first frame; tiles stay hidden from VoiceOver. The visual prompt is readable once the board lands (~2s), a deliberate trade the owner accepted against v1's near-instant reveal. Reduced Motion keeps the instant static swap, verified again on the new palette. Leaving the foreground lands every tile at once; unmount stops the clock and the flap animation.

## Exports
`SOLARI_FLIP_DURATION_MS = 80`, `SOLARI_ROW_START_STEPS`, `SOLARI_MIN_TILE_STEPS`, `SOLARI_CHARACTER_ORDER`, `solariTileSteps`, `solariTileStart`, `solariFlipSequence`, `solariRevealSteps`, `solariRevealDuration(rows)`, `hasRevealedSolari(revealId)`, `resetRevealedSolariForTests()`.

## Density (this pass)
Checked on an iPad simulator (tablet density, `styles.characterTablet`) in both orientations and on the iPhone simulator in compact-landscape, all on the current split-flap mechanism and dark/cream palette. Every density renders cleanly, every "I" present, no clipping. `topic_reveal` never uses the two-column layout regardless of device (`displayedPhase !== 'topic_reveal'` gates `useTwoColumns`), so the board is always full-width — there is no iPad two-column + board combination to separately verify.

## Still a release gate
Physical-iPhone judgment of the hinge seam and the ~2s timing, per the owner's request. An occasional single-frame hinge seam (a half-glyph visible for one frame as a flap crosses edge-on) is expected and acceptable, the same way a real split-flap board looks; a visibly broken letter at rest is not and would be a defect.
