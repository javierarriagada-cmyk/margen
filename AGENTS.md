# Margen

Margen es una aplicación local para Windows que acompaña la grabación de videoensayos filosóficos en OBS Studio. Permite preparar episodios, recorrerlos durante la grabación y mostrar tarjetas audiovisuales sobre la cámara. Prioriza la calidad estética, la simplicidad de uso y la estabilidad. El presentador es siempre el protagonista.

## Flujo de trabajo

- El editor permite crear, editar, guardar y reabrir episodios. Eliminar un episodio guardado requiere confirmación y mueve su carpeta a la Papelera de Windows. Cada episodio comienza con una portada con título y subtítulo, y termina con una tarjeta de despedida. Entre ambas se pueden agregar y ordenar libremente citas, conceptos, preguntas, imágenes y videos locales.
- Una cita puede incluir un audio local y mostrar su reproductor discreto al pie de la tarjeta. Mostrar la tarjeta la deja lista para reproducir. El clip empieza solo por una acción explícita y se detiene al llegar al final. La misma tarjeta queda visible y en silencio mientras el presentador comenta el extracto. Repetir el clip requiere otra acción explícita y vuelve a reproducirlo desde el inicio. Cambiar de tarjeta o salir del modo grabación detiene el clip. Al volver a una tarjeta, la reproducción sigue siendo manual y parte desde el inicio.
- Desde el editor de una cita se puede grabar una toma con el micrófono de Windows o importar un archivo. El recorte permite marcar inicio y final, escuchar el tramo y adjuntarlo por decisión explícita. Descartar conserva el audio previamente asignado. El acceso al micrófono se reserva al editor local y la captura termina al detener o cancelar la toma.
- El recorte usa los valores escritos en Inicio y Final, con hasta un decimal. Ofrece un parlante visible al pie de la cita para escuchar el audio. Durante la grabación, el parlante controla la reproducción de la fuente de OBS.
- El modo grabación ofrece controles claros para avanzar, retroceder y reproducir o pausar el audio. La navegación por teclado debe funcionar con OBS en primer plano. Activa los atajos globales solo durante la grabación, informa los conflictos de registro y conserva los controles en pantalla. Escribir en el editor debe ser independiente de la navegación.
- En modo grabación, `←` va a la tarjeta anterior, `→` a la siguiente y `↓` reproduce o pausa el extracto. Cada acción se hace con una sola tecla. Si la Fuente de navegador está desconectada, reproduce el extracto por la salida local para permitir el ensayo y muestra el destino del audio.
- En modo grabación, `↑` oculta y recupera la tarjeta activa con un fundido en la misma escena de OBS. El audio o video queda en pausa al ocultar la tarjeta y requiere una acción manual para continuar. Avanzar o retroceder muestra la nueva tarjeta.
- Los videos se reproducen y pausan con `↓`. Al terminar, mantienen visible el último fotograma. Repetirlos requiere una acción manual y cambiar de tarjeta detiene su audio. Usa la salida de Margen en OBS para el video y su sonido.
- Una cita puede tener un video asociado con posición y tamaño propios. `↓` lo muestra y reproduce en la misma escena, con la cita visible. Al finalizar, solo el video se desvanece. Si la cita también tiene un extracto de audio, permite reproducirlo por separado y evita mezclar las dos reproducciones.
- El editor incluye una vista previa silenciosa del mismo diseño que recibe OBS. Durante la grabación, el mezclador de OBS recibe el audio de las citas desde la fuente de Margen. La cámara, el micrófono y la grabación siguen a cargo de OBS.
- El control para Android es opcional y se activa desde el modo grabación. Usa un puerto aparte que escucha en la dirección privada seleccionada y un código temporal. Da acceso a los controles de la tarjeta activa y se cierra al salir del modo grabación. La fuente de OBS sigue en el puerto de loopback y la edición permanece en Windows.
- En una cita se puede marcar una frase en el editor. Durante la grabación, un control independiente activa o quita su subrayado suave sin mover la tarjeta ni intervenir en la reproducción. La marca se guarda en el episodio y cada visita a la tarjeta comienza con el subrayado desactivado.

## Identidad visual

- Mantén una estética editorial, filosófica, cinematográfica y minimalista. Usa grafito `#202120`, marfil `#F3E9D8` y ocre `#C5A679`. Usa Lora para el contenido editorial e Inter para controles y textos auxiliares. Incluye las fuentes y sus licencias en la distribución local.
- Coloca las tarjetas a la izquierda del encuadre y deja espacio para el presentador. El resto del lienzo debe ser transparente. El tamaño de la tarjeta y la opacidad del fondo son configurables. El fondo parte en 78 % y el texto conserva su opacidad para favorecer la lectura.
- Usa márgenes consistentes, una jerarquía tipográfica clara y fundidos suaves de entrada y salida de aproximadamente 1,6 segundos. Comprueba la legibilidad sobre video claro y oscuro. En el editor, avisa si un texto desborda y permite corregirlo antes de grabar. Mantén el contenido íntegro en los datos del episodio.
- Sitúa la portada en la parte superior izquierda. Dale una jerarquía propia de título de apertura, con un título considerablemente más grande que el de las tarjetas intermedias y el subtítulo debajo.
- Dale presencia al subtítulo de la portada y permite elegir y previsualizar el efecto de entrada de la portada, las imágenes y los videos. Las imágenes y los videos conservan su proporción al redimensionar la tarjeta.
- Permite mover y redimensionar cada tarjeta directamente en la vista previa. Guarda el ajuste por tarjeta, represéntalo también en OBS y ofrece una opción para restaurar la posición y el tamaño predeterminados.
- Permite agrandar y achicar la letra de cada tarjeta en la vista previa de forma independiente del tamaño de la tarjeta.

## Arquitectura inicial

- Usa una aplicación de escritorio Electron con TypeScript, HTML y CSS. Mantén una ventana de edición y grabación, un modelo de episodios tipado y una vista de tarjetas compartida con OBS. Expón al editor solo las operaciones necesarias del proceso principal mediante una interfaz IPC acotada.
- El proceso principal gestiona los archivos, la sesión de grabación y un servidor HTTP integrado que escucha exclusivamente en `127.0.0.1`. Usa una URL estable para la Fuente de navegador de OBS. El servidor entrega la vista transparente, los recursos empaquetados y los audios autorizados por identificador. Reserva la edición y los controles de grabación a la aplicación de escritorio.
- Sincroniza la tarjeta activa y los ajustes visuales con eventos del servidor (SSE). Al reconectar, la fuente recupera el estado visual actual sin disparar la reproducción. Los comandos de audio son puntuales y corresponden a la tarjeta activa. La salida aparece transparente y silenciosa cuando no hay una sesión activa.
- Guarda cada episodio como JSON versionado en la carpeta de datos de Margen y copia los audios, imágenes y videos importados a carpetas del episodio. Usa identificadores estables y referencias relativas. Valida los datos al abrir y reemplaza los archivos de forma atómica al guardar. Conserva el último guardado válido si falla una escritura.
- La aplicación y los episodios deben funcionar sin conexión a internet. Excluye cuentas, servicios externos, inteligencia artificial, telemetría y funciones ajenas a la preparación y grabación de episodios.

## Verificación en Windows y OBS

- Antes de construir el editor completo, valida una tarjeta semitransparente encima de la cámara mediante una Fuente de navegador con las dimensiones del lienzo de OBS. Comprueba que el espacio fuera de la tarjeta conserva la transparencia.
- Graba una muestra corta con micrófono y audio de cita. Verifica que el clip empieza manualmente, suena una sola vez, deja la cita visible y en silencio al terminar, y solo vuelve a sonar por una acción explícita. Comprueba la pausa, el corte al cambiar de tarjeta y que recargar la fuente o cambiar de escena conserva o recupera la tarjeta sin iniciar ni repetir un audio.
- Comprueba los atajos con OBS en primer plano, y prueba que un episodio con audio importado se reabre después de reiniciar Margen. Antes de distribuir, prueba el paquete en Windows y comprueba que incluye sus recursos locales.
