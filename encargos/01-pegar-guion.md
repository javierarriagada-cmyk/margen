# Encargo 1 para Claude Duet: Pegar guion

Repositorio: https://github.com/javierarriagada-cmyk/margen. Trabaja en una rama nueva, `pegar-guion`, a partir de `main`. No toques `main`. Al terminar, sube la rama y abre un pull request. No lo mezcles: eso lo hace Claude Code después de revisarlo y probarlo en Windows con OBS.

Lee `AGENTS.md` antes de empezar. Sus reglas valen todas: sin internet, sin IA, sin dependencias nuevas, textos de la interfaz en español neutro.

## Qué se quiere

Javier escribe sus guiones en Google Docs. En la versión final:
- el título del video tiene el estilo **Título 1**;
- cada verso o cita que debe ir en una tarjeta está en **rojo** (`#ff0000`), entre « », con ` / ` donde se corta la línea;
- todo lo demás, en negro, es lo que él lee en cámara y **no** va a ninguna tarjeta.

Hoy arma cada episodio a mano, tarjeta por tarjeta (un guion tiene unas 85 citas). Se quiere un botón **Pegar guion**: Javier hace Ctrl+A y Ctrl+C en Google Docs, pulsa el botón y Margen arma el episodio.

## Comportamiento

1. **Botón.** `Pegar guion`, en `ui/editor.html`, en la cabecera de **Episodios**, junto a `+ Nuevo` (mismo estilo `button small`).
2. **Cambios sin guardar.** Si hay cambios sin guardar, pide confirmación igual que al cambiar de episodio (`src/editor.ts`, el `confirm` que dice «Hay cambios sin guardar…»).
3. **Lectura.** El proceso principal lee el portapapeles con `clipboard.readHTML()`. Agrega un canal IPC nuevo y acotado, `editor:read-script`, que devuelve solo ese HTML, y exponlo en `src/preload.cts` y en `MargenApi` (`src/model.ts`). Si el portapapeles no trae HTML o no trae nada en rojo, muestra un aviso claro («No encontré texto en rojo en lo que copiaste. Copia el guion desde Google Docs con Ctrl+A y Ctrl+C.») y no crea nada.
4. **Interpretación.** Va en dos capas, para poder probarla sin navegador:
   - en `src/editor.ts`, un recorrido corto del HTML con `DOMParser` que produzca una lista de fragmentos `{ texto, rojo: boolean, titulo: boolean, finDeParrafo: boolean }`. El rojo se lee del estilo en línea `color` del elemento o de sus ancestros. Cuenta como rojo cualquier color con R ≥ 200, G ≤ 80 y B ≤ 80, para tolerar tonos cercanos;
   - un módulo puro nuevo, `src/script-import.ts`, sin DOM ni Electron, con `buildScript(fragmentos)` que devuelva `{ titulo, citas: Propuesta[], avisos: string[] }`.
5. **Reglas de `buildScript`:**
   - **Portada:** el primer texto con estilo de título. Si no hay ninguno, la portada queda vacía y se agrega un aviso.
   - **Cita:** los fragmentos rojos seguidos dentro de un mismo párrafo forman una sola cita. Pueden venir partidos en varios trozos, por ejemplo `«…Perro que lo han cascoteao a` + `l` + ` amague se hace…`.
   - **Cita partida en dos párrafos:** si un párrafo rojo abre « y no la cierra, y el siguiente párrafo rojo la cierra con », se unen con salto de línea. Ejemplo real: «Donde morir es apenas un proceso inadvertido / Por ley del haber nacido bicho viviente y mortal” en un párrafo y “Y la gloria es tan cabal como la ley del olvido»” en el siguiente.
   - **Limpieza:** se quitan las comillas de los bordes (« » “ ” " y un punto final pegado afuera), porque la tarjeta ya pone sus propias comillas (`src/card.ts`). Cada ` / ` pasa a ser un salto de línea.
   - **Basura:** un fragmento rojo que, después de limpiarlo, queda sin letras (una comilla suelta, un punto) se descarta y se anota en `avisos`. Nada se descarta en silencio.
   - **Repetición:** si una cita está contenida entera en la cita anterior (sin distinguir mayúsculas ni signos), se marca `repetida: true`. No se descarta. Ejemplo real: «allí comienza mi vida de testigo trovador» justo después de la estrofa que termina con ese verso.
   - El negro nunca entra a una tarjeta.
6. **Revisión antes de crear.** Muestra un diálogo con el título detectado, la lista numerada de citas con una casilla cada una (marcadas, salvo las `repetida`, que van desmarcadas con la etiqueta «repetida») y los avisos. Debe tener dos botones: `Crear episodio` y `Cancelar`. Con 85 citas el diálogo tiene que poder recorrerse con la rueda del ratón.
7. **Resultado.** Al pulsar `Crear episodio` se arma un episodio nuevo con `api.create()`, igual que `+ Nuevo`, y se reemplazan sus tarjetas:
   - portada con `title` = título, `text` vacío y `entranceEffect: 'editorial'`;
   - una tarjeta `quote` por cita marcada, en orden, con `title` vacío y `text` = la cita limpia;
   - la despedida que trae el episodio nuevo.

   No se guarda solo: queda con cambios sin guardar (`dirty = true`) para que Javier lo revise y pulse **Guardar episodio**. Si una cita desborda la tarjeta, se usa el aviso de desborde que ya existe y no hay que hacer nada nuevo.

## Prueba

- Archivo nuevo `test/script-import.test.mjs` (`node --test`, como los demás) contra `buildScript`, con fragmentos armados a mano. Tiene que cubrir: título, cita simple, cita en varios trozos, cita partida en dos párrafos, ` / ` a salto de línea, comillas quitadas, comilla suelta descartada con aviso, repetición marcada, negro ignorado y guion sin rojo.
- `test/fixtures/guion-clipboard.html` es un trozo de una copia real del portapapeles de Windows (Google Docs, Ctrl+A, Ctrl+C), tal como lo entrega `clipboard.readHTML()`. Ojo: el negro también viene con color explícito (`color:#000000`) y los espacios a veces llegan como `&nbsp;`. Agrega una prueba que lo pase por el recorrido HTML y luego por `buildScript`. El resultado esperado es:
  - título `Reyes que no quieren reyes pero que reinan lo mismo`;
  - 7 citas en este orden: «Nubarrón…», «Donde termina la idea…», «allí comienza mi vida de testigo trovador» (`repetida: true`), «Donde morir es apenas…» unida con «Y la gloria es tan cabal…» en una sola cita de tres líneas, «No choco por chocador…», «De cuadrarse me prevengo…» y «Si no hay pa' comer…»;
  - ningún texto negro en las citas: ni «Gracias.», ni el comentario.

  Esa prueba necesita DOM. Si no puedes correrla en tu entorno, déjala escrita y dilo en el pull request.
- `npm test` tiene que pasar entero.

## Terminado es

- Rama `pegar-guion` subida y pull request abierto, que explique qué archivos tocó y qué no pudo probar. No puedes ejecutar Electron con un portapapeles real de Windows: dilo.
- Sin dependencias nuevas, `package.json` sin cambios salvo que sea indispensable (y explicado).
- Comentarios en español que expliquen el porqué, no el qué.
- Fuera de alcance, no lo hagas: subtítulo automático, autor de la cita, audios, otros colores u otras marcas.
