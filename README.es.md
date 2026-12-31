# Heisenbleed

[English](README.md) · [Português](README.pt-BR.md) · **Español**

Errores de concurrencia que se pueden ver. Cada orden de ejecución posible se convierte en un grafo, y el camino hasta el error sangra.

**[Abrir Heisenbleed](https://felipebossolani.github.io/heisenbleed/?lang=es)**

[![Tres errores en Heisenbleed: con un clic, a mano y con más lectores](web/media/heisenbleed.gif)](https://felipebossolani.github.io/heisenbleed/media/heisenbleed.mp4)

Haz clic para ver el video de 41 segundos (en inglés).

Algunos errores solo aparecen cuando las cosas pasan en un orden desafortunado. Heisenbleed prueba todos los órdenes, muestra el más corto que falla y luego muestra cómo la versión corregida queda demostrada para el mismo modelo pequeño.

Son cinco errores, cada uno con su versión con error y su versión corregida: doble gasto, doble cobro, interbloqueo, caché vieja y tarea perdida.

"Demostrado para este modelo" significa que se revisaron todos los estados de ese modelo. No dice nada del código que queda fuera.

## Cómo ejecutarlo

Necesita Node 22 o posterior. El motor ya compilado está en el repositorio.

```sh
npm start
```

Después abre http://127.0.0.1:4173.

## Cómo compilar el motor

Necesita **Blood 0.0.28**, clang 16 o posterior y `wasm-ld`.

```sh
curl -fsSL https://blood-lang.org/install.sh | sh -s -- --version 0.0.28
npm run build
```

La compilación muestra el tamaño del módulo y falla si supera los 80 KB con gzip.

## Cómo probarlo

Necesita Blood y Google Chrome. Si Chrome está en otro lugar, define `CHROME_PATH`.

```sh
npm ci
npm test
```

## Dónde está cada cosa

- `engine/`: modelos, exploración, grafo y diseño, en Blood
- `web/`: la página, en JavaScript puro, con todos los textos en `web/i18n/`
- `tests/`: pruebas del motor, de los textos y de la página
- `docs/design.md`: cómo funciona y por qué (en inglés)

## Créditos

Creado por Felipe Bossolani · [X](https://x.com/felipebossolani) · [GitHub](https://github.com/felipebossolani)

Hecho con [Blood](https://github.com/anomalyco/blood). Gracias a su paquete `verify`, que hace la verificación, y a [TLA+](https://en.wikipedia.org/wiki/TLA%2B) por la inspiración. Heisenbleed no tiene relación con ninguno de los dos.

## Licencia

[MIT](LICENSE), copyright 2026 Felipe Bossolani. El código y los iconos de terceros conservan sus propias licencias, que están en [`web/third-party-licenses.txt`](web/third-party-licenses.txt).
