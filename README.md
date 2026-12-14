# Margen

Aplicación local para Windows. Prepara tarjetas para un videoensayo y superponlas sobre tu cámara en OBS Studio.

## Preparar un episodio

1. Escribe el título y el subtítulo de la portada. Añade citas, conceptos, preguntas, imágenes o videos desde la lista de tarjetas. En una tarjeta de imagen o video, importa el archivo y agrega un pie si lo necesitas. La portada, las imágenes y los videos admiten **Fundido**, **Ascenso suave** y **Revelado lateral**. Pulsa **Probar efecto** para verlo en la vista previa.
2. En una cita, usa **Grabar audio** para capturar una toma desde el micrófono de Windows, o **Importar audio** para adjuntar un archivo. Después de grabar, o al pulsar **Recortar audio**, escribe **Inicio** y **Final** en segundos con hasta un decimal. Pulsa **Escuchar recorte** y luego **Aplicar recorte a la cita**. Puedes **Descartar toma** antes de asignarla o pulsar **Eliminar audio** junto al archivo adjunto. Pulsa el parlante al pie de la tarjeta para escuchar el audio asignado.
3. En la vista previa, arrastra la tarjeta para moverla o tira de su esquina inferior derecha para cambiar el tamaño. Usa **Restaurar** para recuperar la posición y el tamaño predeterminados. Usa **A−** y **A+** debajo de la vista previa para cambiar la letra de la tarjeta. Ajusta la opacidad del episodio y selecciona **Guardar episodio**.

Para eliminar un episodio, ábrelo desde **Episodios**, pulsa **Eliminar episodio** y confirma **Mover a la Papelera**. La carpeta con el episodio y sus archivos importados queda en la Papelera de Windows.

## Conectar OBS y grabar

1. Abre Margen y copia la URL que aparece en **Salida para OBS**.
2. En OBS, agrega una **Fuente de navegador** encima de la cámara. Pega la URL, asigna el ancho y alto del lienzo de OBS y activa **Controlar el audio a través de OBS**. Deja el CSS predeterminado para conservar la transparencia. Si usas Margen en varias escenas, agrega la misma fuente existente a cada escena.
3. En Margen, abre **Modo grabación**. Inicia la grabación desde OBS. Pulsa `←` para volver a la tarjeta anterior, `→` para avanzar y `↓` para reproducir o pausar una cita. Pulsa `↑` para ocultar la tarjeta y despejar la cámara. Pulsa `↑` otra vez para mostrar la misma tarjeta. El audio o video queda en pausa al ocultarla y se reanuda con `↓`. Las flechas funcionan también con OBS en primer plano. Si la fuente todavía está desconectada, el audio se escucha por la salida de este equipo para que puedas ensayar.
4. También puedes pulsar el parlante al pie de la cita en Margen o en la ventana **Interactuar** de la Fuente de navegador de OBS. Al acabar el extracto, la cita sigue visible y en silencio mientras das tu análisis. Pulsa el parlante, **Repetir extracto** o el atajo para escucharlo de nuevo desde el inicio. Cambiar de tarjeta corta el audio.
5. En una tarjeta de video, pulsa `↓` para reproducir o pausar. Al terminar, queda visible el último fotograma. Puedes importar MP4 con H.264 o WebM compatible. El sonido del video usa el mismo canal de Margen en el mezclador de OBS.

En una **Cita**, puedes usar **Importar video** en la sección **Video asociado**. Ajusta ambos recuadros en la vista previa. En grabación, `↓` muestra y reproduce el video. Al terminar, el recuadro desaparece y la cita queda visible. Si la cita también tiene un audio, puedes reproducirlo por separado con su parlante.

En OBS, usa los medidores del mezclador para ajustar el volumen del extracto y el micrófono. Para escuchar el clip en tus auriculares durante la grabación, selecciona **Monitorización y salida** para Margen en las propiedades avanzadas de audio de OBS. Comprueba que OBS recoja el clip una sola vez si también capturas el audio del escritorio.

## Usar el control remoto en Android

1. Copia `Margen-Control.apk` al celular e instálalo. Abre **Margen Control**.
2. Conecta el PC y el celular a la misma red privada. En Windows abre **Modo grabación**, despliega **Control remoto** y pulsa **Activar control remoto**. Si hay varias redes, elige la que comparte el PC con el celular.
3. Escribe en el celular la dirección del PC y el código de seis dígitos que aparecen en Margen. Pulsa **Conectar**.

Puedes avanzar, volver, ocultar o mostrar tarjetas, reproducir extractos y destacar una frase marcada. OBS muestra las transiciones configuradas en el episodio. El código caduca al desactivar el control remoto o salir del modo grabación. Si Windows pide acceso de red para Margen, permite el acceso en tu red privada.

## Ejecutar desde el proyecto

Con Node.js y npm instalados, ejecuta `npm ci` y después `npm start`. La instalación de desarrollo descarga las dependencias y Electron. La salida de OBS usa la red de bucle local. El control remoto opcional usa el puerto 17379 en la dirección privada seleccionada.

`npm test` verifica la persistencia local y el ciclo de audio de la salida. `npm run package` crea una carpeta de distribución en `release` con `Margen.exe` y sus recursos. Conserva la carpeta completa para ejecutarlo.

Para compilar el APK, ejecuta `scripts/build-android.ps1` con un JDK y Android SDK Platform 36 y Build-Tools 36.0.0. Conserva la clave de firma local en `android-control/.build` para actualizar la instalación con futuras versiones.
