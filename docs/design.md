# Design

## References, in short

Read before the models were written. Both Wikipedia links loaded, but the tool that fetched them cut the long articles short, so those two summaries cover only the part that was read.

**[`pkg/verify/README.md`](https://github.com/anomalyco/blood)**. A model is a start state, a set of actions, a step function and an invariant. The checker walks every reachable state breadth first, so the first violation it meets has a shortest path, returned as a `Trace`. Verdicts are `Proved`, `Bounded`, `Sampled`, `Violated` or `Unknown`. `Bounded` and `Sampled` are never proofs. A state with no legal action is a deadlock when the `deadlock` option is on.

**[Model checking](https://en.wikipedia.org/wiki/Model_checking)**. Decides whether a finite-state model meets a specification by searching its graph of states and transitions. A failure yields a counterexample. The main obstacle is state explosion: the number of states grows combinatorially with the number of parts. The actors slider exists to make that visible.

**[TLA+](https://en.wikipedia.org/wiki/TLA%2B)**. Leslie Lamport's specification language. A system is a start state plus a next-state relation. Safety says bad things never happen, liveness says good things eventually do. Its checker, TLC, searches breadth first and prints the trace to a violation. Heisenbleed checks safety and deadlock only, not liveness.

## How a run works

1. `hb_run` explores the model with its invariant on. This gives the verdict and the shortest path.
2. It explores again with the invariant off, because the first walk may stop at the violation. This gives every state.
3. It applies the model's own actions to every state to rebuild the edges.
4. It places the states in layers by distance from the start. Order inside a layer comes from an integer barycentre sweep, with no randomness.
5. It writes everything as 32-bit integers. JavaScript turns codes into words and pictures.

The WASM module holds no text, imports nothing and runs in a Web Worker.

## The models

| Bug | Invariant | Fix |
| --- | --- | --- |
| Double Spend | the balance is never negative | check and withdraw in one step |
| Double Charge | the customer is charged at most once | idempotency key |
| Deadlock | someone can always move | one fixed lock order |
| Stale Cache | an old value never stays in the cache after the invalidation | version check |
| Lost Job | an acknowledged job was done or still has a worker on it, and never runs twice | acknowledge after, idempotent handler |

Every pseudocode line is one model action. A test fails if a line has no action or an action has no line.

## States found

Output of the checker, broken / fixed. The page never reads this table.

| Bug | 2 actors | 3 actors | 4 actors |
| --- | --- | --- | --- |
| Double Spend | 11 / 5 | 45 / 13 | 191 / 33 |
| Double Charge | 12 / 12 | 28 / 28 | 60 / 60 |
| Deadlock | 13 / 12 | 36 / 32 | 96 / 80 |
| Stale Cache | 17 / 17 | 93 / 97 | 497 / 557 |
| Lost Job | 17 / 19 | 49 / 58 | 125 / 153 |

A fix does not always shrink the graph. The idempotency key changes what a repeated charge does, not how many orders exist. The version check and the late acknowledgement add information or retries, so they add states.

## Decisions

- **`web/heisenbleed.wasm` is committed**, so the page runs without Blood installed.
- **All five models were written before the page.** They share one state shape, so doing them together was simpler than reshaping it later.
- **Deadlock has a fourth line, "once all are done: exit".** The checker reports any state without a next action as a deadlock. This step, which changes nothing, tells a finished program from a stuck one. TLA+ specifications use the same idea.
- **In Stale Cache, actor B is the writer** and the others are readers.
- **In Lost Job, at least one worker survives.** If all of them crash, no fix can help.
- **In Double Charge, the last attempt never gives up**, so the story always has an ending.
- **The limit is 20,000 states.** Reaching it reads as "not proved".
- **In Break It Yourself, broken states are not marked** until you reach one.
- **Fonts are system fonts.** No downloads, and accents are covered.
- **`playwright-core` is the only dependency**, for development only. It drives the Chrome already installed.
- **Link preview tags assume** `https://felipebossolani.github.io/heisenbleed/`. Change them in `web/index.html` if the page lives elsewhere. The preview is static and in English, because crawlers do not run JavaScript.
