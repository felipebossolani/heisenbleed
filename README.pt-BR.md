# Heisenbleed

[English](README.md) · **Português** · [Español](README.es.md)

Bugs de concorrência que dá para ver. Cada ordem de execução possível vira um grafo, e o caminho até o bug sangra.

**[Abrir o Heisenbleed](https://felipebossolani.github.io/heisenbleed/?lang=pt-BR)**

[![Três bugs no Heisenbleed: com um clique, à mão e com mais leitores](web/media/heisenbleed.gif)](https://felipebossolani.github.io/heisenbleed/media/heisenbleed.mp4)

Clique para ver o vídeo de 41 segundos (em inglês).

Alguns bugs só aparecem quando as coisas acontecem numa ordem azarada. O Heisenbleed testa todas as ordens, mostra a mais curta que quebra e depois mostra a versão corrigida sendo provada para o mesmo modelo pequeno.

São cinco bugs, cada um com a versão com bug e a corrigida: gasto duplo, cobrança dupla, deadlock, cache velho e tarefa perdida.

"Provado para este modelo" quer dizer que todos os estados daquele modelo foram verificados. Isso não diz nada sobre o código fora do modelo.

## Como rodar

Precisa do Node 22 ou mais novo. O motor já compilado está no repositório.

```sh
npm start
```

Depois abra http://127.0.0.1:4173.

## Como compilar o motor

Precisa do **Blood 0.0.28**, do clang 16 ou mais novo e do `wasm-ld`.

```sh
curl -fsSL https://blood-lang.org/install.sh | sh -s -- --version 0.0.28
npm run build
```

O build mostra o tamanho do módulo e falha se ele passar de 80 KB com gzip.

## Como testar

Precisa do Blood e do Google Chrome. Se o Chrome estiver num lugar diferente, defina `CHROME_PATH`.

```sh
npm ci
npm test
```

## Onde fica cada coisa

- `engine/`: modelos, exploração, grafo e layout, em Blood
- `web/`: a página, em JavaScript puro, com todos os textos em `web/i18n/`
- `tests/`: testes do motor, dos textos e da página
- `docs/design.md`: como funciona e por quê (em inglês)

## Créditos

Criado por Felipe Bossolani · [X](https://x.com/felipebossolani) · [GitHub](https://github.com/felipebossolani)

Feito com [Blood](https://github.com/anomalyco/blood). Obrigado ao pacote `verify`, que faz a verificação, e à [TLA+](https://en.wikipedia.org/wiki/TLA%2B), pela inspiração. O Heisenbleed não tem vínculo com nenhum dos dois.

## Licença

[MIT](LICENSE), copyright 2026 Felipe Bossolani. O código e os ícones de terceiros mantêm as próprias licenças, listadas em [`web/third-party-licenses.txt`](web/third-party-licenses.txt).
