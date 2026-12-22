# Registro de cambios (español)

Traducción de las notas de versión de [CHANGELOG.md](../CHANGELOG.md), mostrada en la ventana «Novedades de Nootion» tras una
actualización. Una versión que falta aquí se muestra en inglés.

## [6.2.0] - 2026-12-22

### Added

- Teclado como en una hoja de cálculo en las tablas (#125): las flechas pasan de una celda a otra (Ctrl/Cmd + flecha
  hasta el borde), Inicio y Fin a lo largo de la fila, Intro o F2 edita, Intro guarda y Escape cancela sin salir de la
  celda. Escribir una letra empieza a editar la celda con ella, o busca en las opciones de una celda de selección,
  selección múltiple o estado. Espacio o Intro marca una casilla y pulsa un botón. La tabla es una sola parada de
  tabulación: Tab avanza por la fila y luego pasa a la siguiente.
- Rellenar celdas arrastrando: un pequeño tirador azul abajo a la derecha de una celda copia su valor en las celdas por
  las que se arrastra, hacia arriba o hacia abajo de la columna, como en una hoja de cálculo. Las celdas que se van a
  rellenar se enmarcan, Escape cancela. Todas las columnas en las que se puede escribir tienen uno; las calculadas no.
- Buscar en una vista (#126): una lupa en la barra de herramientas de cada vista de base de datos filtra sus filas
  mientras se escribe, además de los filtros y el orden de la vista, en todas las disposiciones y en el móvil. Busca en
  el título, las columnas de texto, URL, correo y teléfono y los nombres de las opciones elegidas; cada palabra debe
  aparecer, sin importar mayúsculas ni acentos. La búsqueda no se guarda en la vista.
- Reordenar las opciones de una columna de selección, selección múltiple o estado (#123): flechas para subir y bajar y
  un tirador en los ajustes de la columna, y en el ordenador un tirador en cada opción del menú de una celda. El nuevo
  orden se ve en todas partes (menús de las celdas, grupos del tablero, filtros) y las celdas conservan su opción. Una
  opción de estado arrastrada a otra categoría pasa a ella.

- App de Android: un botón **Cambiar de servidor**, en la barra lateral, en la página de inicio de sesión y en la paleta
  de comandos, vuelve a la lista de servidores. Antes solo lo hacía el botón atrás del sistema. El selector de
  servidor de la app de Android ya solo habla de servidores.

### Changed

- Mover una columna de una tabla es fluido: toda la columna se levanta y sigue al puntero, las demás se apartan para
  mostrar dónde caerá, y al soltarla se desliza a su sitio. La tabla se desplaza cerca de sus bordes y Escape devuelve
  la columna a su lugar. Nada se mueve cuando el sistema pide reducir el movimiento. Ahora una columna también puede
  dejarse en el último lugar.
- Menús de las celdas de selección, selección múltiple y estado (#122): las opciones ya elegidas aparecen primero, las
  flechas recorren las opciones hasta «Crear», e Intro marca la resaltada o crea lo escrito. El campo de búsqueda ya no
  usa el corrector ni la corrección automática.
- El campo de búsqueda del menú de una celda se queda junto a la celda cuando el menú se abre encima, en las últimas
  filas (#124).
- La administración tiene una página por sección (#121), cada una con su dirección (`/admin/sso`, `/admin/backups`…)
  para guardar en favoritos o enviar. `/admin` se abre en Usuarios, y los enlaces antiguos (`/admin#sso`) llevan a la
  nueva página.

### Fixed

- App de Android: la página ya no queda bajo la barra de estado ni bajo la barra de navegación (#127). Desde Android 15,
  la cabecera quedaba bajo la hora y el final de las páginas bajo los botones de navegación.
- Visor de imágenes en pantallas táctiles: al pellizcar una imagen lejos de su centro, el punto pellizcado se queda
  entre los dedos en lugar de que la imagen se escape (#120).

### Security

- Se han reforzado varios controles de acceso del servidor, en torno a los invitados y los tokens de API, la
  sincronización de la aplicación de escritorio, la edición en directo, la primera instalación y el inicio de sesión
  único. Se recomienda actualizar.
- El inicio de sesión único (SSO) encuentra y crea las cuentas solo a partir del claim `email`, ya no a partir de
  nombres de inicio de sesión como `preferred_username` o `upn`. Un proveedor que no envía `email` sigue conectando las
  cuentas ya vinculadas, pero ya no crea cuentas nuevas.
- Una aplicación conectada (un asistente de IA, por ejemplo) que no hace nada durante 90 días tiene que autorizarse de
  nuevo.

## [6.1.0] - 2026-12-18

### Added

- Cambiar el nombre de un PDF desde su vista previa (#112): un lápiz junto a su nombre, en el bloque y en pantalla
  completa, cambia el nombre del archivo (el nombre con el que se descarga) y el título de los bloques que lo muestran,
  en todas las páginas que puedes editar. Un bloque con un título propio lo conserva. Intro guarda, Escape cancela; un
  nombre vacío se rechaza y la extensión se mantiene.
- Eliminar archivos adjuntos (#115): **Eliminar archivo** en el menú de un bloque de imagen, vídeo, audio, PDF o
  archivo, y un botón junto a cada archivo de una celda de archivos, quitan el archivo del servidor junto con el bloque
  (o de la celda), tras una confirmación. Se rechaza mientras otra página, una portada, una plantilla… siga mostrando el
  archivo: el mensaje dice dónde. Los archivos que ya nada muestra (bloques eliminados, celdas vaciadas, imágenes
  soltadas antes de colocarse) se eliminan solos a los 7 días, salvo si una versión anterior de una página aún los
  muestra.
- Bloque de audio (#116): `/audio`, o un sonido subido, soltado o pegado en una página, se reproduce en la página con
  reproducir/pausa, barra de progreso, tiempo, volumen, un botón de velocidad (1× a 2×) y un botón de descarga. MP3,
  M4A, WAV, OGG, Opus, AAC y FLAC. Los sonidos que ya están en bloques de archivo también se reproducen allí, y las
  importaciones desde otras herramientas, las etiquetas `<audio>` y los sonidos enlazados solos en su línea se
  convierten en bloques de audio.

### Fixed

- Móviles y tabletas: tocar un enlace en una página editable lo abre (#110), como un clic en el ordenador (una página
  del sitio en la aplicación, otro sitio en una pestaña nueva, un archivo adjunto en su visor). Antes, el toque ponía el
  cursor en el enlace y abría el teclado. Una pulsación larga sigue poniendo el cursor para editar el enlace.
- Visor de imágenes en pantallas táctiles (#108): dos dedos amplían la imagen (hasta 6×) y no toda la página, un dedo la
  mueve una vez ampliada, un doble toque amplía ese punto o vuelve atrás, y deslizar hacia abajo cierra el visor. Tocar
  una imagen la abre (en una página editable, un primer toque la selecciona y un segundo la abre).
- Las imágenes también se abren a pantalla completa en páginas bloqueadas (#109): un clic podía no abrir nada.
- Vista previa de PDF en el móvil (#114): dos dedos amplían las páginas (del 50 % al 300 %) alrededor del punto pellizcado,
  y los botones de zoom − y + se muestran en pantallas pequeñas.
- Abrir un PDF o una imagen a pantalla completa saca el cursor de la página (#111): el teclado del móvil ya no se queda
  sobre la vista previa, y lo que se escribe ya no modifica la página de detrás (también en Safari, Firefox y la
  aplicación de macOS).
- Los enlaces a archivos adjuntos (`/api/attachments/…`) se abren como el bloque del archivo (#113): un PDF en el visor,
  una imagen en el visor de imágenes, los demás archivos se descargan. Antes devolvían la aplicación al inicio y rompían
  el botón Atrás (sobre todo en la aplicación instalada), o abrían la página de inicio de sesión del navegador desde la
  aplicación de escritorio.
- El icono subido de una página vuelve a estar alineado con el texto en un enlace a esa página (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Imagen Docker: la imagen de la 6.0.0 nunca se publicó, porque su compilación fallaba al emular arm64. Cada
  plataforma se compila ahora en una máquina de su tipo, y la 6.0.1 trae la imagen para amd64 y arm64.

## [6.0.0] - 2026-12-16

### Added

- Bloque de valor para paneles e indicadores (#97): «/value» muestra una cifra de una base de datos, en grande. O bien
  un cálculo sobre las filas de una vista (recuento, suma, media, mediana, mín., máx., % marcadas…, como el pie de una
  tabla), o bien el valor de una propiedad de una fila (fórmula o rollup incluidos). Cada tarjeta tiene una etiqueta,
  un icono, tres tamaños, un color y colores por umbral (por ejemplo, rojo por debajo de 0, verde a partir de 1000).
  Con una columna de fecha dibuja una pequeña curva por día, semana, mes, trimestre o año (acumulada si se quiere, para
  un saldo) y la variación respecto al periodo anterior, en verde o en rojo (una bajada puede ser una buena noticia).
  Las tarjetas se actualizan en directo. La página de demostración y la plantilla Presupuesto muestran algunas.
- La página de demostración («Descubre Nootion») está ahora también en alemán, español e italiano.
- Gráficos: media, mínimo o máximo de una columna además de la suma, fechas agrupadas por día, semana, mes, trimestre
  o año, total acumulado para líneas y columnas, y un título propio.
- Poner nombre a una página nada más crearla (#93): una página nueva se abre con el cursor en su título y el texto
  seleccionado, desde la barra lateral, la paleta de comandos, la galería de plantillas o una fila nueva de una base;
  el comando «/page» también abre la subpágina que crea. Un ajuste personal, activado por defecto, en Mi cuenta ›
  Apariencia y en la visita guiada.
- Páginas de base de datos: ocultar las propiedades de una fila abierta como página (#98). Cada propiedad puede estar
  en *Mostrar siempre*, *Ocultar si está vacía* u *Ocultar siempre*, desde su nombre en la página o desde el menú de su
  columna; las ocultas pasan a «N propiedades más». Mi cuenta › Apariencia y la visita guiada eligen cómo se muestran
  las propiedades (visibles, plegadas u ocultas), y la página de una fila puede elegir para todos desde su menú ⋯. Las
  páginas públicas siguen las mismas opciones.
- Bases de datos: el menú Propiedades de cada vista añade una propiedad y abre los ajustes de cada una (renombrar,
  tipo, opciones, eliminar). En el teléfono, donde una tabla se muestra como tarjetas sin encabezado, no había forma
  de hacerlo.
- Arrastrar bloques a una subpágina: un bloque, o varios seleccionados, arrastrados por su asa sobre el enlace de una
  subpágina (o de cualquier página) pasan al final de esa página. Ctrl+Z los devuelve. Una página que no puede
  recibirlos (sin permiso para editarla, bloqueada, una base de datos) los deja donde estaban y explica por qué.
- Vídeos de Nextcloud en el bloque de vídeo: pega un enlace público de Nextcloud y el vídeo se reproduce directamente
  desde Nextcloud, para todos los que abran la página, páginas públicas incluidas, con cualquier servidor Nextcloud.
  Con el plugin de Nextcloud activado, su botón en un bloque de vídeo vacío elige un vídeo y lo copia en la página.
  Para los plugins, `registerFileSource` recibe ahora `accept` («video/» en un bloque de vídeo).
- Una app Android para Googlebooks (Intel y Arm), publicada con los instaladores de Windows, macOS y Linux: se conecta
  a servidores Nootion como la app de escritorio, recuerda varios y vuelve a abrir el último.
- La ventana de novedades que aparece tras una actualización está ahora en tu idioma (español, francés, alemán o
  italiano), y no solo en inglés. Las versiones antiguas nunca traducidas siguen en inglés.
- Mi cuenta › Diagnóstico: los 20 últimos arranques de la app en este dispositivo (abierta, recargada, de vuelta tras
  ser descargada en segundo plano), con la página mostrada y el último gesto justo antes. Se guarda solo en el
  dispositivo; un botón lo copia para adjuntarlo a un informe de error.

### Fixed

- Teléfonos: tirar para actualizar ya no recarga la app cuando un dedo baja un poco al tocar la parte superior de la
  barra lateral o de una página (#95).
- App de escritorio para macOS: las confirmaciones (eliminar una columna, una vista, filas, un comentario…) se abren
  ahora en un diálogo propio de la app. La ventana de macOS no mostraba ningún diálogo y lo tomaba como «Cancelar», así
  que la acción nunca se realizaba (#103).

## [5.0.1] - 2026-12-14

### Fixed

- Grafo en teléfonos y tabletas: dos dedos hacen zoom en el grafo y un dedo lo desplaza, sin que se amplíe toda la
  página (Firefox en Android, app instalada incluida). Levantar un dedo durante el zoom sigue desplazando, y un zoom ya
  no abre la página que hay bajo el dedo (#96).
- Barra lateral en teléfonos: tocar una página o un favorito ya no recarga a veces toda la app en lugar de abrirlo
  (Firefox en Android, app instalada incluida). En pantallas táctiles las filas ya no se arrastran, y un enlace de la
  app soltado donde nada lo recibe ya no lo abre el navegador. Los favoritos se ordenan allí con flechas arriba y
  abajo. Las páginas se siguen moviendo desde su menú «…» (#95).
- Bases de datos en teléfonos: la fila de pestañas de vista y la barra de herramientas ya no ensanchan la página, que
  se desplazaba de lado; cada una se desplaza dentro de su propia franja (#94).
