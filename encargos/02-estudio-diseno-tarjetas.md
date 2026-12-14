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

## 4. Alternancia automática

Propón la regla con que Margen asignaría la variante a cada cita al crear el episodio con **Pegar guion** (ver `encargos/01-pegar-guion.md`). Tiene que poder calcularse sin IA, solo con el texto de la cita y su posición en el episodio: largo, número de líneas, si es la primera o la última, qué variante tuvo la anterior… La idea es que se vea variado sin verse caótico. Muestra cómo quedaría la secuencia de variantes para las 7 citas de `test/fixtures/guion-clipboard.html`. Después Javier podrá cambiar la de cualquier tarjeta a mano.

## Entrega

- `estudios/diseno-tarjetas/ESTUDIO.md` con las secciones 1 a 4 y las imágenes enlazadas;
- las capturas PNG;
- las maquetas HTML/CSS que usaste, para que Claude Code las pueda abrir y medir;
- pull request de la rama `estudio-diseno`. No lo mezcles.
