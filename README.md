# Heisenbleed

**English** · [Português](README.pt-BR.md) · [Español](README.es.md)

Concurrency bugs, made visible. Every possible execution order becomes a graph, and the path to the bug bleeds.

**[Open Heisenbleed](https://felipebossolani.github.io/heisenbleed/)**

[![Three bugs in Heisenbleed: one click, by hand, and with more readers](web/media/heisenbleed.gif)](https://felipebossolani.github.io/heisenbleed/media/heisenbleed.mp4)

Click to watch the 41-second video.

Some bugs only show up when things happen in an unlucky order. Heisenbleed tries every order, shows the shortest one that breaks, and then shows the fixed version being proved for the same small model.

Five bugs, each broken and fixed: Double Spend, Double Charge, Deadlock, Stale Cache and Lost Job.

"Proved for this model" means every state of that model was checked. It says nothing about code outside the model.

## Run it

Needs Node 22 or later. The compiled engine is in the repo.

```sh
npm start
```

Then open http://127.0.0.1:4173.

## Build the engine

Needs **Blood 0.0.28**, clang 16 or later and `wasm-ld`.

```sh
curl -fsSL https://blood-lang.org/install.sh | sh -s -- --version 0.0.28
npm run build
```

The build prints the size of the module and fails above 80 KB gzipped.

## Test it

Needs Blood and Google Chrome. If Chrome is somewhere unusual, set `CHROME_PATH`.

```sh
npm ci
npm test
```

## Where things are

- `engine/`: models, exploration, graph and layout, in Blood
- `web/`: the page, in plain JavaScript, with all copy in `web/i18n/`
- `tests/`: checks for the engine, the copy and the page
- `docs/design.md`: how it works, and why

## Credits

Created by Felipe Bossolani · [X](https://x.com/felipebossolani) · [GitHub](https://github.com/felipebossolani)

Made with [Blood](https://github.com/anomalyco/blood). Thanks to its `verify` package, which does the checking, and to [TLA+](https://en.wikipedia.org/wiki/TLA%2B) for the inspiration. Heisenbleed is not affiliated with either.

## License

[MIT](LICENSE), copyright 2026 Felipe Bossolani. Third-party code and icons keep their own licenses, listed in [`web/third-party-licenses.txt`](web/third-party-licenses.txt).
