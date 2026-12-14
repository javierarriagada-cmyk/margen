# Encargo 8: no perder un episodio al cerrar, y no dejar archivos sueltos

Rama nueva desde `main`: **`archivos-sin-guardar`**. Un PR nuevo.

## El problema, medido

En la carpeta de datos de Javier (`%APPDATA%\Margen\episodios`), el 14-12 había:

| carpeta | `episode.json` | contenido | peso |
|---|---|---|---|
| `5b9a992d…` | no | `audio`, `song` | 45 MB |
| `bc6028b1…` | no | `audio` | 0,4 MB |
| `c4a1aa74…` | no | `videos` | 1,9 MB |
| `a67dbce5…` | sí | 2 archivos que no usa ninguna tarjeta | 1,5 MB |
| `e59d5d42…` | sí | 2 archivos que no usa ninguna tarjeta | 3,7 MB |

El caso de `5b9a992d`: Javier armó un episodio con la canción, marcó tramos y cerró la ventana sin guardar.
**Margen se cerró sin preguntar** y el trabajo se perdió. La canción copiada y los WAV de tramos quedaron en
una carpeta que `EpisodeStore.list()` salta en silencio porque no tiene `episode.json`, así que no aparece en
ningún lado y nadie la va a borrar.

Dónde nace, en el código:

- `src/editor.ts` sabe si hay cambios (`dirty`) y pregunta antes de cambiar de episodio (línea ~681) y antes
  de pegar un guion (~771), pero **nada pregunta al cerrar la ventana**. `src/main.ts` no tiene un `close`
  sobre la ventana del editor.
- `importAudio`, `importImage`, `importVideo`, `importSong`, `saveSongPeaks`, `saveSongClip` y `saveClip` copian
  o escriben en la carpeta del episodio **antes** de que exista `episode.json`. Es correcto, porque el
  guardado comprueba que los archivos existan. Pero si nunca se guarda, nada los recoge.
- `collect()` limpia solo lo de la canción y solo lo que se registró en `pending` durante la misma sesión.
  Lo de una sesión que se cerró sin guardar queda para siempre.

## Comportamiento

### 1. Preguntar al cerrar con cambios sin guardar

- Si hay cambios sin guardar y se cierra la ventana (botón ×, Alt+F4 o cerrar desde la barra de tareas),
  Margen pregunta antes de cerrar. Usa el diálogo nativo de Electron (`dialog.showMessageBox`), con tres
  botones: **Guardar**, **No guardar** y **Cancelar**. Cancelar es el botón por defecto y el de Esc.
- **Guardar:** guarda como el botón Guardar. Si guardar falla (por ejemplo, falta un archivo), no cierra y el
  error se ve como siempre.
- **No guardar:** cierra.
- Sin cambios pendientes, cierra sin preguntar, igual que hoy.
- Vale también si se está en modo grabación: primero se sale del modo grabación como hoy, con la misma
  pregunta.
- Textos en español neutro, por ejemplo: «Hay cambios sin guardar en este episodio.» y «¿Quieres guardarlos
  antes de cerrar Margen?».

### 2. Limpiar al abrir Margen

Al iniciar, **antes de mostrar la lista de episodios y antes de cualquier edición**, Margen revisa
`episodios\`. Como la aplicación es de una sola instancia, en ese momento no hay nada a medio editar.

- **Carpeta sin `episode.json`** (nombre de id válido, sin `episode.json`, solo subcarpetas conocidas
  `audio`, `song`, `images` y `videos` y archivos `.tmp`): se envía entera a la **Papelera de Windows** con
  `shell.trashItem`, igual que eliminar un episodio. **No se borra en forma definitiva.**
- **Episodio guardado:** los archivos de `audio`, `song`, `images` y `videos` que no use el `episode.json` se
  envían a la Papelera. Se consideran usados la canción, su `.peaks` y el `audio`, `image` o `video` de cada
  tarjeta. También van a la Papelera los `.tmp` que hayan quedado de un guardado interrumpido.
- **No se toca nada más:**
  - un `episode.json` ilegible o inválido deja la carpeta entera como está, porque hoy se lista como
    «Episodio ilegible»;
  - una carpeta con nombres que no son de id, o con subcarpetas o archivos desconocidos, también queda como
    está.
- **Nada en silencio:** si se envió algo a la Papelera, la línea de estado del editor lo dice una vez, por
  ejemplo «Se enviaron a la Papelera 7 archivos de episodios sin guardar (52 MB).». Si un envío falla, sigue
  con el resto, lo cuenta en esa misma línea y Margen abre igual.
- La lógica de qué se borra vive en `src/store.ts`, separada de `shell.trashItem`, como `trashEpisode`, para
  poder probarla sin Electron.

## Pruebas (solo de lógica)

- Una carpeta sin `episode.json`, con `audio` y `song`, se envía a la Papelera entera.
- Una carpeta sin `episode.json` con un archivo desconocido en la raíz no se toca.
- En un episodio guardado se envían los archivos no usados, incluidos los `.tmp`. Se quedan la canción, el
  `.peaks` y el audio, la imagen y el video de cada tarjeta.
- Un episodio con `episode.json` inválido no se toca.
- Si falla el envío de un archivo, el resto se envía igual y el error se cuenta.
- Cerrar sin cambios no pregunta. Con cambios: Cancelar no cierra, No guardar cierra, y Guardar guarda y
  cierra, salvo que guardar falle, y entonces no cierra.
- Nada de pruebas de posición o de apariencia: lo visual lo juzga Javier.

## Entrega

- En el informe: qué se probó en la aplicación y qué no.
- `AGENTS.md`: una línea en «Flujo de trabajo»: cerrar con cambios sin guardar pregunta si guardarlos, y al
  abrir, los archivos que no usa ningún episodio guardado van a la Papelera de Windows.

## Fuera del encargo

Guardado automático, recuperar episodios no guardados, cambios en la canción, en los tramos o en el control
Android.
