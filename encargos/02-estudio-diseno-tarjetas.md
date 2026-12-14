# Encargo 2 para Claude Duet: estudio de diseño de las tarjetas

Repositorio: https://github.com/javierarriagada-cmyk/margen. **Esto es un estudio, no programación.** No toques el código de Margen. Entrega el estudio en una rama `estudio-diseno` y en un pull request, dentro de la carpeta `estudios/diseno-tarjetas/`.

## Para qué

Margen pone tarjetas con citas sobre la cámara de Javier mientras graba videoensayos para YouTube: filosofía, poesía y música latinoamericana, como el análisis verso a verso de una milonga de José Larralde. Hoy las tarjetas se ven correctas, pero sencillas. Javier quiere que el video se vea como un videoensayo profesional y que las tarjetas tengan **variantes** (marcos, letras, composición, entradas) que **se alternen solas** al crear el episodio. Un guion tiene unas 85 citas y no se puede elegir el estilo de cada una a mano.

Lo que fija hoy `AGENTS.md` (grafito `#202120`, marfil `#F3E9D8`, ocre `#C5A679`, Lora e Inter, tarjeta a la izquierda) fue un punto de partida y **se puede superar**. Propón lo que se vea mejor y marca qué cosas rompen esas reglas, para que Javier decida.

Lo que no cambia:
- el presentador es el protagonista y la tarjeta no le tapa la cara;
- la salida de OBS es transparente fuera de la tarjeta;
- todo funciona sin internet, así que las fuentes van incluidas y con licencia libre (SIL OFL o similar).

## 1. Estado actual

Clona el repositorio, construye las tarjetas de una cita corta (un verso) y de una cita larga (una estrofa de 4 versos con ` / ` convertido en salto de línea). Usa `ui/card.css` y `src/card.ts` en un navegador, sobre una foto de una persona hablando a cámara en 1920×1080. Haz una prueba con fondo claro y otra con fondo oscuro. Guarda las capturas como `actual-*.png`.

## 2. Referentes

Estudia al menos **6 canales o videos de videoensayo** reconocidos por cómo muestran citas y textos en pantalla, por ejemplo de filosofía, literatura o música. Para cada uno anota:
- enlace y minuto exacto donde aparece una cita;
- tipografía (serif o sans, peso, tamaño relativo al cuadro), marco o fondo, posición en el cuadro, cuánto ocupa;
- cómo entra y sale (duración aproximada), y si destaca palabras;
- qué lo hace verse profesional, en una línea.

No copies la identidad de ningún canal: se estudian los recursos, no el look de alguien.

## 3. Variantes propuestas

Propón **entre 4 y 6 variantes** de tarjeta de cita que funcionen juntas en un mismo video (una familia, no un muestrario). Para cada una:
- nombre corto;
- maqueta **renderizada en HTML/CSS** con la cita corta y la larga, sobre los dos fondos, guardada como `variante-<nombre>-*.png`. Tienen que ser capturas reales del render, no ilustraciones, porque se van a programar con esos mismos parámetros;
- parámetros exactos: fuente (nombre y licencia), tamaños, colores, marco o fondo (grosor, opacidad, radio), márgenes, posición y animación de entrada y salida;
- para qué tipo de cita sirve mejor (verso suelto, estrofa larga, frase de cierre…);
- qué regla de `AGENTS.md` rompe, si rompe alguna.

### Pedidos explícitos de Javier (agregados el 13-12)

- **Transparencia independiente.** A Javier le gusta que el fondo de la tarjeta sea transparente sin que la letra pierda fuerza. Hoy el fondo parte en 78 % y el texto conserva su opacidad. Todas las variantes tienen que mantener esa separación: la opacidad del fondo y la de la letra se ajustan por separado. Muestra al menos una variante con el fondo muy transparente, o sin fondo, donde la letra se siga leyendo sobre cámara clara y oscura (sombra, contorno suave, desenfoque detrás u otro recurso que encuentres en los referentes).
- **Efectos.** Propón entradas, salidas y transiciones entre citas más trabajadas que las actuales (fundido, ascenso suave, revelado lateral). Por ejemplo: palabra por palabra, verso por verso o desenfoque a foco. Para cada efecto indica la duración y cuándo conviene, pensando en que Javier comenta la cita en cámara mientras está a la vista. Javier considera **básicos todos los efectos actuales**, no solo los de las citas. Incluye también:
  - la **portada**, con el título y el subtítulo del episodio (hoy: fundido, ascenso suave, revelado lateral y título por capas, en `entranceEffects` de `src/model.ts` y su animación en `ui/card.css` y `src/card.ts`). Es lo primero que ve el espectador y debe verse como la apertura de un videoensayo profesional;
  - las tarjetas de **imagen**, **video** y la **despedida**;
  - el **resaltado de frase** dentro de una cita (subrayado y ampliación).

  Para comparar, registra primero cómo se ven hoy (secuencia de cuadros o video corto de cada efecto actual) y después muestra las propuestas de la misma forma. Una captura fija no sirve para juzgar un efecto.
- **Marco de pantalla completa.** Además de la tarjeta, Javier quiere un diseño para el **cuadro entero del video**: un marco, un borde, viñeta, márgenes con textura, una franja con el nombre del canal o del episodio, o lo que veas en los referentes. Se mostraría siempre, o por segmentos, encima de la cámara. Propón entre 2 y 3 marcos, con capturas sobre cámara a 1920×1080, combinados con las variantes de tarjeta. Indica si el marco debe convivir con la tarjeta o cambiar cuando aparece una cita. También es una capa transparente para OBS, así que va en la misma Fuente de navegador.

## 4. Alternancia automática

Propón la regla con que Margen asignaría la variante a cada cita al crear el episodio con **Pegar guion** (ver `encargos/01-pegar-guion.md`). Tiene que poder calcularse sin IA, solo con el texto de la cita y su posición en el episodio: largo, número de líneas, si es la primera o la última, qué variante tuvo la anterior… La idea es que se vea variado sin verse caótico. Muestra cómo quedaría la secuencia de variantes para las 7 citas de `test/fixtures/guion-clipboard.html`. Después Javier podrá cambiar la de cualquier tarjeta a mano.

## Entrega

- `estudios/diseno-tarjetas/ESTUDIO.md` con las secciones 1 a 4 y las imágenes enlazadas;
- las capturas PNG;
- las maquetas HTML/CSS que usaste, para que Claude Code las pueda abrir y medir;
- pull request de la rama `estudio-diseno`. No lo mezcles.
