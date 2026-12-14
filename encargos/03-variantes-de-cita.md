# Encargo 3: variantes de cita y alternancia automática

Rama: `variantes-de-cita`. Entrega: un PR contra `main`, sin mezclar.

## De dónde sale

El estudio `estudios/diseno-tarjetas/ESTUDIO.md` (PR 2) propuso cinco variantes de cita. Javier las vio
sobre su cámara real (su cabaña, luz baja) y aprobó **las cinco**: Grafito, Verso, Página, Epígrafe y
Cierre. Todas las medidas, colores, letras y curvas salen de `estudios/diseno-tarjetas/maquetas/`
(`variantes.css`, `variantes.js`, `alternancia.js`). Esas maquetas son la referencia visual: el
resultado en Margen tiene que verse igual que sus capturas.

Este encargo cubre **solo las tarjetas de cita**. Portada, imagen, video, despedida, resaltado y marcos
de pantalla quedan para otro encargo, cuando Javier vea los videos de esos efectos.

## Pedidos de Javier al aprobar (14-12)

1. **Página, más transparente.** El papel marfil al 93 % salta demasiado sobre su cámara oscura. Su
   fondo parte en **80 %**. Lo demás de Página no cambia.
2. **Casi todas sus citas llevan audio.** El reproductor del extracto (parlante, barra y tiempo, hoy
   `.card-audio` en `src/card.ts:268`) tiene que verse bien **en las cinco variantes**, diseñado para
   cada una, no pegado igual en todas. Ver la sección Audio.

## Modelo

- `Card` suma `variant?: 'grafito' | 'verso' | 'pagina' | 'epigrafe' | 'cierre'`. Solo tiene sentido en
  `kind: 'quote'`; en otras tarjetas se ignora.
- Una cita **sin `variant`** se dibuja como Grafito. Así los episodios ya guardados se abren sin
  migración y con la tarjeta afinada.
- `Card` suma `textOpacity?: number` (0 a 100, por defecto 100): opacidad de la letra, separada de la
  del fondo. La opacidad del fondo sigue siendo `card.opacity ?? appearance.opacity`, como hoy.
- Opacidad del fondo **por defecto según variante** cuando la cita no tiene `opacity` propia:
  Grafito 72, Verso 50 (el halo), Página 80, Epígrafe 74 (el velo), Cierre 80 (la banda). El deslizador
  de opacidad del editor sigue funcionando sobre esa cifra.
- La validación de `src/store.ts` acepta los campos nuevos y rechaza valores fuera de la lista o del
  rango. Un episodio guardado antes de este cambio tiene que abrirse igual.

## Lo común a las cinco variantes

- Comillas angulares « » en vez de “ ” (`src/card.ts:194` y `:214`).
- Sin la etiqueta «CITA» encima de las citas. Conceptos y preguntas la conservan.
- **Sangría francesa** (`0.9em` o lo que use cada variante en `variantes.css`) para la parte de un
  verso que no cabe en su renglón. Cada salto de línea del texto es un verso.
- **Atribución** = `card.title` de la cita, en Inter 500 versalitas como en las maquetas. Si está
  vacío (es lo que deja Pegar guion), no se dibuja nada ni queda el hueco.
- `--fondo-alpha` y `--letra-alpha` separados. La tarjeta nunca usa `opacity` para su transparencia.
  Cuando el fondo baja de 40 %, la letra recibe el halo de tres sombras del estudio.
- El resaltado de frase que ya existe (subrayado y ampliación) sigue funcionando en las cinco. No se
  rediseña aquí.
- Posición y tamaño por tarjeta (`layout`, arrastrar en la vista previa, restaurar) y tamaño de letra
  (`textSize`) siguen funcionando en las cinco. «Restaurar» vuelve a la posición propia de la variante
  (Epígrafe abajo a la izquierda, Cierre columna de alto completo, el resto a la izquierda y al centro).
- El aviso de texto que desborda sigue funcionando en las cinco.

## Fuentes

- Agregar **Cormorant Garamond** 500, 500 cursiva y 600 cursiva, en woff2, junto a las fuentes que ya
  trae Margen, con su `LICENSE.txt` (OFL 1.1). Los archivos están en
  `estudios/diseno-tarjetas/maquetas/fonts/`. Sin descargas en tiempo de ejecución: Margen funciona sin
  internet.
- Lora e Inter siguen siendo las de siempre. Si faltan pesos que las variantes usan (Lora 500 cursiva,
  Inter 600), se agregan de la misma forma.

## Audio en cada variante

Comportamiento: **no cambia nada**. Mostrar la tarjeta la deja lista; el extracto empieza solo con
`↓`, el parlante o el control Android; suena una vez; cambiar de tarjeta lo corta. Lo que cambia es el
dibujo:

- **Grafito:** como hoy, debajo de la atribución, con su filete ocre fino.
- **Página:** en tinta y ocre oscuro `#7A5A30` sobre el papel (el ocre de Margen no se lee sobre
  marfil). Barra vacía en ocre oscuro al 25 %.
- **Verso, Epígrafe y Cierre** (sin panel): el reproductor va sin caja, alineado con el texto, en ocre
  claro `#E3C99E`, con la misma sombra que la atribución para que se lea sobre la cámara. El parlante
  conserva un área de clic cómoda.
- En las cinco, el reproductor entra **después** de la atribución en la animación de entrada y se va
  con la salida común.
- El tiempo y la barra siguen actualizándose como hoy (`updateCardProgress`).

Mostrarlo en las capturas de verificación (ver abajo) **con audio**: es el caso normal de Javier.

## Entradas y salidas

- Cada variante entra con su efecto del estudio: Grafito verso a verso, Verso de desenfoque a foco,
  Página la hoja que se apoya, Epígrafe la fuente primero y Cierre palabra por palabra. Las duraciones
  son las del estudio, con el tope de 2,8 s.
- Salida común del estudio (renglones en orden inverso, 1,8 s como máximo).
- Entre dos citas de **distinta** variante: salida de una y entrada de la otra con 700 ms de
  solapamiento. Entre dos de la **misma** variante: el estirado de panel actual (`changeQuote`), con
  los versos nuevos entrando uno por uno.
- `↑` (ocultar y recuperar con fundido) sigue igual en las cinco. Recuperar una tarjeta oculta no
  repite la entrada.
- Recargar la Fuente de navegador de OBS o cambiar de escena muestra la tarjeta ya entrada, sin
  animación y sin audio, como hoy.
- La entrada que elija la cita en el editor (`entranceEffect`) deja de aplicarse a las citas: cada
  variante trae la suya. El selector de efecto de entrada se oculta para las citas.

## Alternancia automática

- Pasar `asignarVariantes` de `maquetas/alternancia.js` a un módulo puro en `src/` (por ejemplo
  `src/variants.ts`), tipado, con las mismas reglas y la misma corrección de ritmo.
- **Pegar guion** la aplica al crear las citas: cada cita nueva nace con su `variant`. El diálogo de
  revisión no cambia.
- Una cita creada a mano con «+» nace Grafito.
- La regla solo propone: después de creada, cada cita se cambia a mano y Margen no la vuelve a tocar.

## Editor

- En la ficha de la cita, un selector **Variante** con las cinco, junto a los ajustes que ya existen.
  Al cambiarlo, la vista previa se actualiza al instante.
- Un deslizador **Opacidad de la letra** al lado del de opacidad del fondo, con la misma forma.
- La lista de tarjetas muestra la variante de cada cita en una palabra, para ver la secuencia sin
  abrir cada una.

## `AGENTS.md`

Actualizar «Identidad visual» para que diga lo que Margen hace ahora: cinco variantes de cita, fondo por
variante (ya no siempre 78 %), Cormorant Garamond además de Lora e Inter, Epígrafe abajo y Cierre de
alto completo, y que el lienzo fuera de la tarjeta puede llevar el halo, el velo o la banda de la
variante. No tocar las demás secciones.

## Pruebas

- `asignarVariantes` sobre las 7 citas de `test/fixtures/guion-clipboard.html` da
  `epigrafe, pagina, verso, pagina, verso, grafito, cierre`.
- Las reglas sueltas: una sola cita, dos citas, tres Verso seguidos, tres iguales seguidas.
- Un episodio guardado sin `variant` ni `textOpacity` se abre y valida.
- La validación rechaza `variant: 'otra'` y `textOpacity: 150`.
- `npm test` pasa entero.

## Verificación que entregas

- Capturas a 1920×1080 de las cinco variantes, **cada una con audio**, con la cita corta y la larga
  del estudio, sobre `fondos/placa-oscura.png`, dibujadas por **el código de Margen** (`dist/`), no
  por las maquetas. Van en el PR, en `estudios/diseno-tarjetas/implementado/`.
- La misma captura de Página antes (93 %) y después (80 %).
- Lo que no pudiste comprobar, dicho al final del PR. Windows y OBS los pruebo yo.

## Lo que no se hace

- Nada de portada, imagen, video, despedida, resaltado nuevo ni marcos de pantalla.
- Ningún cambio en el control Android, el servidor ni la grabación de audio.
- Sin dependencias nuevas.
