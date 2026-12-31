# Plan

- [x] Setup: tools checked, Blood pinned to 0.0.28, private GitHub repo
- [x] Stage 1: Double Spend end to end, copy in i18n from the start
- [x] Stage 2: the other four bugs
- [x] Stage 3: Break It Yourself, actors slider, deep links, sharing, touch, languages, credits
- [x] Stage 4: visual polish, optional sound, shareable image
- [ ] Stage 5: public repo and GitHub Pages (needs explicit approval)

## Review

- The WASM module is 27,862 bytes gzipped, against a limit of 81,920. It did not change after stage 2, because later stages are JavaScript only.
- Stages 1 to 4 were built together and pushed at the end, not one by one.
- Tests at 360 px found controls running off the screen and a bottom sheet covering the buttons in Break It Yourself. Both are fixed and covered.
- Decisions are in `docs/design.md`.
