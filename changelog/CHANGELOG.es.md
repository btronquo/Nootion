# Registro de cambios (español)

Traducción de las notas de versión de [CHANGELOG.md](../CHANGELOG.md), mostrada en la ventana «Novedades de Nootion» tras una
actualización. Una versión que falta aquí se muestra en inglés.

## [6.5.0] - 2027-01-01

### Added

- Las pestañas de vistas de una base de datos pueden mostrar otra base: el «+» tras las pestañas abre una cuadrícula de
  diseños y luego *Otra fuente de datos*, para añadir una pestaña que muestre una base existente del espacio, o una
  nueva creada al lado. En esa pestaña, la cuadrícula crea vistas de la base que muestra, indicada arriba del menú. La
  pestaña tiene su propio diseño, icono, filtros y ordenaciones; sus filas y columnas son las de la otra base, y se
  editan con los permisos que se tienen allí. Quien no puede abrir esa base no ve la pestaña, que también se oculta
  mientras esa base está en la papelera y en los enlaces públicos que no la publican. La API REST (`sourceId`,
  `newSource`) y las herramientas MCP (`dataSource`) también lo hacen.
- Los asistentes conectados por MCP pueden añadir archivos a una página (#153): la herramienta `attach_file` sube una
  imagen, una captura, un PDF, un sonido o cualquier documento, en base64 o como URL `data:`, y lo muestra al final de
  la página (una imagen, un reproductor o un bloque de archivo), o solo lo sube y devuelve el Markdown para colocarlo en
  otro sitio. Se aplica el límite de subida del servidor, y las conexiones de solo lectura no tienen la herramienta.
- Los asistentes conectados por MCP pueden deshacer sus errores (#154): `list_trash` y `restore_page` recuperan una
  página, base o fila enviada a la papelera, con sus subpáginas; `list_page_history` lista las versiones de una página,
  `read_page` lee una anterior con su `versionId`, y `restore_page_version` la restaura. El contenido actual se guarda
  antes en el historial, y la versión restaurada lleva el nombre del agente. Por la API REST, los tokens pueden listar
  la papelera de un espacio (`GET /api/workspaces/:id/trash`), y leer una versión también la da en Markdown.
- Los asistentes conectados por MCP pueden participar en una revisión con comentarios (#154): `list_comments` lee los
  hilos de una página, `add_comment` comenta una página o responde en un hilo, y `resolve_comment` resuelve uno, algo
  que los agentes solo hacen si se les pide, para que una observación no desaparezca antes de que hayas comprobado el
  cambio. Un comentario escrito o un hilo resuelto con un token muestra *via Claude* (el nombre del token) junto al
  nombre de la persona, en la aplicación y por la API (`agent`, `resolvedByAgent`).
- Los asistentes conectados por MCP pueden remodelar una base, no solo llenarla (#155): `add_column` añade una columna
  (con sus opciones, descripción, fórmula o prefijo), `update_column` renombra una, cambia su descripción o fórmula, y
  añade, renombra o cambia el color de opciones conservando las demás y las celdas que las usan; `create_view`,
  `update_view` y `delete_view` gestionan vistas con sus filtros, ordenaciones, agrupación y columnas ocultas, indicados
  por nombres de columnas y opciones, y `get_database` ahora muestra esos ajustes. `duplicate_row` copia una fila justo
  después de ella, `move_database_row` reordena filas y `add_database_row` acepta la fila tras la que poner la nueva.
  Una base bloqueada conserva sus columnas y vistas.
- Los asistentes conectados por MCP pueden eliminar una columna (`delete_column`), cambiar su tipo o quitar opciones
  (`update_column`), lo que puede borrar valores para siempre (#155). La herramienta primero se niega y dice cuántas
  celdas se vaciarían o convertirían, y los agentes deben preguntarte antes de volver a llamarla con `confirm: true`;
  una columna sin valores se elimina al momento. Por la API REST, `PATCH` y
  `DELETE /api/databases/:id/properties/:propId` aceptan una prueba que dice lo mismo sin cambiar nada.
- En el móvil, las celdas abren sus opciones en un panel que sube desde la parte inferior de la pantalla (#157): las
  celdas de selección, selección múltiple, estado, persona y relación muestran una lista a todo lo ancho con filas
  grandes, sin abrir primero el teclado. Un toque elige una opción única y cierra el panel; Listo cierra una selección
  múltiple. La búsqueda solo aparece a partir de 9 opciones, y una fila «Nueva opción» crea una. Las relaciones
  mantienen su búsqueda a la vista, sin foco. Las celdas de fecha y de archivo se abren en el mismo panel, con filas y
  botones grandes, y el selector de fecha del móvil solo se abre al tocar una fecha. En ordenadores y tabletas no
  cambia nada.
- Bases de datos: una columna de archivos puede dar su portada a cada fila (#164). Marca *Usar como portada* en el menú
  de la columna, y la primera imagen de la celda de cada fila se convierte en la portada de su página, de su tarjeta de
  galería y de su página pública; los PDF y otros archivos se omiten. La portada sigue a la columna cada vez que cambia
  la imagen. Una fila cuya celda no tiene imagen conserva la portada puesta en su página (o, en una galería, la primera
  imagen de su contenido), y desmarcar la opción recupera todas las portadas puestas a mano. Como mucho una columna de
  archivos tiene la opción.
- Bases de datos: una plantilla de fila puede aplicarse a filas que ya existen (#165), por ejemplo filas importadas
  desde otras herramientas. Una fila vacía ofrece las plantillas de su base bajo sus propiedades, la predeterminada
  primero; una fila con contenido las encuentra en el menú de su página o de la fila, y el contenido de la plantilla se
  coloca tras el suyo, sin quitar nada. Varias filas marcadas pueden recibir una plantilla a la vez desde la barra de
  selección. La plantilla solo rellena celdas vacías: se conservan los valores, títulos, iconos y portadas ya puestos.
  Las filas bloqueadas y las de solo lectura se omiten.
- Los atajos de teclado de la aplicación se pueden cambiar (Mi cuenta › Atajos): búsqueda y comandos (Ctrl+K), mostrar
  u ocultar la barra lateral (Ctrl+\\), la nota de hoy (Ctrl+Alt+J) y la captura rápida (Ctrl+Alt+N). Haz clic en un
  atajo y pulsa las nuevas teclas, Supr lo quita, y la flecha restaura el predeterminado. Se guardan con la cuenta, así
  que te siguen en cada ordenador, y los menús y consejos muestran los tuyos. Ctrl+P puede sustituir a Ctrl+K, como en
  otras herramientas; los atajos del editor (Ctrl+B, Ctrl+Z…) no se pueden usar.
- La búsqueda encuentra una frase exacta entre comillas rectas: `"tarta de manzana"` solo encuentra páginas donde esas
  palabras van seguidas, en ese orden, mientras que `tarta manzana` sigue encontrando todas las páginas con ambas
  palabras. Unas comillas abiertas mientras se escribe ya buscan la frase; las comillas tipográficas y « » también
  funcionan. También se aplica a la búsqueda de los minisitios.
- Los Favoritos, los espacios y «Compartido conmigo» de la barra lateral se pliegan y despliegan con un clic en su
  nombre, y se quedan así en este dispositivo.
- Bases de datos: las pestañas de vistas se pueden arrastrar a otro lugar, y cada vista puede tener su propio icono
  (un emoji, un icono de la biblioteca o uno subido), elegido junto a su nombre en el menú de la pestaña, que también
  tiene *Mover a la izquierda* y *Mover a la derecha*. Por la API, `PUT /api/databases/:id/views/order` pone las vistas
  en un nuevo orden.
- Bases de datos: un clic en Filtrar u Ordenar oculta la barra de filtros y ordenaciones bajo las pestañas, y la
  vuelve a mostrar, sin desactivarlos; los botones siguen azules mientras se aplican. Las ordenaciones de la vista
  aparecen como una etiqueta en esa barra.
- Mi cuenta › Idioma › **Moneda predeterminada**: las columnas de moneda que creas empiezan en esa moneda, en lugar del
  euro. Las columnas de moneda ofrecen 25 monedas.
- Un cuarto nivel de títulos, *Título muy pequeño*: desde el menú «/», `####` seguido de un espacio, Ctrl+Alt+4, o el
  menú «Convertir en» de un bloque, también como título desplegable 4. El Markdown y el HTML importados (importaciones
  desde otras herramientas, API, MCP) conservan sus títulos de cuarto nivel, que pasaban a nivel 3, y los más
  profundos pasan a nivel 4.
- Varios bloques seleccionados se pueden convertir a la vez: el menú de su asa ofrece ahora «Convertir en», para texto,
  títulos, listas, citas, bloques destacados o código, en un solo paso que Ctrl+Z deshace. Convertidos en lista, pasan
  a ser los elementos de una sola lista; cada uno conserva su color y sus enlaces, y siguen seleccionados.
- Una base dentro de una página se puede convertir en una tabla simple, desde el menú de su bloque (**Convertir en
  tabla simple**): una fila de encabezado con los nombres de las columnas, y luego una fila por cada fila de la base con
  el texto de sus celdas, en el orden y con las columnas de la vista mostrada. Se confirma antes, porque las vistas, los
  filtros, los tipos de columna y el contenido de la página de cada fila no se conservan, y la base va a la papelera,
  desde donde se puede restaurar. Una vista vinculada también se convierte en tabla, pero deja su base donde está.

### Changed

- En el móvil, una fila de una base se abre como su propia página en lugar de en un panel lateral que cubría toda la
  pantalla con menos de lo que tiene la página (#156). Un enlace copiado en un ordenador con `?peek=` también abre la
  página de la fila, con la base detrás, para que volver atrás regrese allí.

### Fixed

- Convertir una columna de texto en una columna de fecha ya no borra las fechas que no sabía leer (#163). Las fechas
  escritas con letras, tal como otras herramientas las exportan («18 de octubre de 2018», «October 18, 2018 3:00 PM»),
  se entienden en los cinco idiomas de la interfaz, con día de la semana, hora o el final de un periodo; «03/15/2026»
  se lee con el mes primero cuando las fechas de la columna solo pueden leerse así. No se inventa nada sin año. Antes
  de cualquier cambio de tipo, la confirmación dice ahora cuántos valores, de cuántos, no se pueden convertir y se
  borrarían. Las hojas de cálculo importadas como bases leen sus fechas de la misma forma.
- El icono de una columna de moneda sigue su moneda ($, £, ¥…) en lugar de mostrar siempre €.
- Un texto resaltado en varias líneas ya no vuelve a una sola línea al hacer clic en el asa (⋮⋮) de una de ellas: los
  bloques que cubre quedan seleccionados, y el menú actúa sobre todos.
- El panel lateral, donde una fila de una base se abre junto a su página, también vuelve a donde lo dejaste (#131): al
  ir atrás o adelante, de una fila a otra, tras recargar y al cambiar de pestaña en la barra de pestañas. Volvía arriba.
  Una fila abierta desde su base sigue empezando arriba.
- Un bloque que se arrastra puede llegar al principio o al final de una página larga: la página se desplaza cuando el
  puntero se acerca a su borde superior o inferior, más rápido cuanto más cerca está, y con la rueda del ratón donde el
  navegador lo permite.
- Bloques de código: *Ajustar líneas* muestra su etiqueta en la barra del bloque, la barra de desplazamiento horizontal
  de un bloque largo aparece mientras el ratón está sobre el código, y seleccionar más allá de su borde izquierdo o
  derecho lo desplaza.

## [6.4.0] - 2026-12-27

### Added

- Bases de datos: la acción **Editar** de la barra de selección también cambia las columnas de relación y de persona en
  todas las filas seleccionadas: añadir filas relacionadas o personas a las de cada fila, quitar algunas, reemplazarlas
  o vaciarlas; una relación bidireccional se actualiza en el otro lado (#150).
- Mi cuenta › Apariencia › **Crear las páginas a ancho completo**: las páginas, bases de datos, filas, notas de la
  bandeja de entrada y notas diarias que creas empiezan a ancho completo, en lugar de activar Ancho completo página
  tras página (#146). Cada página puede cambiarlo en su menú.
- Asistentes conectados por MCP: la herramienta `whoami` indica en nombre de qué usuario actúa la conexión (id, nombre,
  rol) y a qué puede acceder, para ponerse en una columna Persona o filtrar una búsqueda por autor (#147).
  `update_page` también cambia el ancho completo, la fuente y la descripción de una base de datos, y las herramientas de
  escritura aceptan el JSON del editor (`content`) para lo que Markdown no puede expresar; `read_page` lo da con
  `format: "json"`.
- API: la lista de páginas de un espacio da `fullWidth`, `locked`, `font` y `description` de cada página, y una fila
  nueva acepta `content` (el JSON del editor) además de `markdown`.

### Fixed

- Aplicación de escritorio en macOS: el espacio en este ordenador se abre al iniciar en lugar de mostrar
  `{"error":"not_found","message":"Not found"}` (#151).
- El Markdown enviado por la API y las herramientas MCP conserva los bloques destacados (`> [!note]`, o una cita que
  empieza por un emoji), los desplegables `<details>`, el `==resaltado==` y el `<u>subrayado</u>`, como ya hacía la
  importación de archivos: una página exportada en Markdown y enviada de nuevo conserva su diseño (#145).
- MCP: `read_page` muestra los valores de cualquier fila; en una base de datos de más de 1000 filas, las que pasaban
  del millar parecían páginas normales (#148).

## [6.3.1] - 2026-12-25

### Fixed

- Abrir una página ya nunca borra los bloques que la aplicación no conoce. Una ventana abierta antes de instalar (o
  actualizar) un plugin borraba sus bloques de la página para todos en cuanto la mostraba; ahora vuelve a cargar los
  plugins y los muestra. Los bloques de un plugin desinstalado se conservan como marcadores en lugar de borrarse, y los
  bloques de una versión más reciente de Nootion dejan la página en solo lectura hasta que se recarga. Lo mismo en los
  bloques sincronizados.
- Arrastrar un bloque destacado, un bloque de cita o un desplegable por el asa de su primera línea mueve el bloque
  entero. Esa línea salía sola del bloque, como texto simple: el bloque destacado desaparecía entonces, y el título de un
  desplegable dejaba atrás un desplegable sin título.
- Sacar el único bloque de una columna elimina la columna que deja vacía; si solo queda una columna, sus bloques ocupan
  el lugar de las columnas, como ya hacía Retroceso en una columna vacía.
- La búsqueda del menú **Convertir en** encuentra también cada tipo de bloque por su nombre en inglés y otras palabras,
  como el menú «/» («callout» encuentra el bloque destacado), e ignora los acentos.
- Teléfonos: las tarjetas de la vista de tabla se pueden seleccionar (#143). Una pulsación larga marca una tarjeta,
  después un toque marca o desmarca otras en lugar de abrirlas, y la barra de selección (editar, seleccionar todo,
  borrar) aparece encima.

## [6.3.0] - 2026-12-24

### Added

- Bloques bajo un bloque de texto (#139): Tab coloca cualquier bloque bajo el bloque de texto de encima, Mayús+Tab lo
  saca, para escribir notas como un esquema. El padre parece texto normal y se lleva a sus hijos cuando se mueve, se
  copia o se elimina; convertir un hijo en otro tipo de bloque (código, título, lista) lo mantiene bajo su padre. La
  flecha a la izquierda de un padre (o Ctrl+Intro en él) pliega sus hijos; como con los desplegables, cada dispositivo
  lo recuerda sin cambiar la página para los demás. Las páginas importadas desde otras herramientas conservan sus
  bloques sangrados.
- Modificar varias filas a la vez (#133): las filas marcadas en una vista tienen una acción **Modificar**, para darles a
  todas el mismo valor de una columna. Las casillas, selecciones y estados se asignan, las selecciones múltiples pueden
  añadir, quitar o reemplazar opciones, y todas se pueden vaciar. Las automatizaciones se ejecutan para cada fila.
- Seleccionar también tarjetas en las vistas de tablero, galería, lista, calendario y cronología (#134): una casilla al
  pasar el ratón, una pulsación larga en pantallas táctiles o Mayús+clic, con la misma barra de selección que las tablas
  (modificar, seleccionar todo, eliminar, Escape para anular).
- Automatizaciones en una página (#132): una página que no es una base de datos, como la bandeja de entrada, tiene sus
  automatizaciones (⋯ › Automatizaciones) con el disparador «Se añade una página bajo esta»: creada ahí, capturada en la
  bandeja de entrada (captura rápida, compartir con la app, API, asistente) o movida ahí. En la bandeja de entrada,
  envía cada nota capturada a otro servicio en cuanto llega (n8n, Zapier, Home Assistant…). `{{page.content}}` da el
  contenido de la página en Markdown, y un webhook sin cuerpo también lo envía.
- Webhooks firmados: una casilla **Firmar la petición** en el paso webhook añade las cabeceras [Standard
  Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`). Los
  administradores crean, reemplazan o quitan el secreto de firma en Administración › Seguridad; se guarda cifrado y
  nunca aparece en un botón. Un paso que pide firma falla cuando el servidor no tiene secreto, en lugar de enviar una
  petición sin firmar.
- Columnas de tabla, desde su menú: **Fijar hasta esta columna** mantiene visibles las primeras columnas cuando la tabla
  se desplaza de lado, **Insertar a la izquierda / a la derecha** añade una columna al lado, y **Duplicar propiedad** la
  copia con sus ajustes y valores (la copia de una relación bidireccional es unidireccional). **Ajustar contenido**
  muestra todo el contenido de una columna en varias líneas. Fijar y ajustar se configuran por vista.
- Descripciones de propiedades: el ⓘ junto al nombre de una propiedad dice para qué sirve; la descripción aparece al
  pasar el ratón por el encabezado de la columna y por la propiedad en la página de una fila.
- Los destacados aceptan cualquier icono: un clic en el icono abre el selector de iconos de página, con emojis, imágenes
  subidas al servidor, una nueva pestaña **Iconos** con unos 300 iconos de trazo sobrios del color del texto del
  destacado, o ningún icono.
- Barras de desplazamiento finas, redondeadas y con los colores del tema, visibles cuando el ratón está sobre lo que se
  desplaza. Mi cuenta › Apariencia › Barras de desplazamiento ofrece «Al pasar el ratón» (por defecto), «Siempre
  visibles» u «Ocultas». Teléfonos y tabletas conservan las suyas.
- Al dejar el ratón sobre un enlace se ve adónde lleva: la dirección de un enlace web, o la página (icono, título y
  páginas superiores) de un enlace a una página, con un botón para copiar la dirección y, en una página editable, otro
  para modificar el enlace.

### Changed

- La cabecera de la página se queda arriba al desplazarse (#135), también en ordenador: la ruta de navegación y los
  botones de la página ya no se van con el contenido.
- Las columnas de casilla no son más anchas que su casilla (#136), con solo el icono en su encabezado (el nombre aparece
  al pasar el ratón) y casillas centradas. Las columnas cuyo ancho ya estaba ajustado lo conservan.
- Los enlaces toman el color del texto que los rodea, con un subrayado suave, en lugar del azul intenso; los enlaces a
  páginas solo subrayan su título.
- Tareas y su widget de inicio solo listan las tareas previstas: las que tienen fecha, repetición o una mención a ti (o
  a uno de tus grupos). Una línea dice cuántas casillas se dejan fuera, y la opción **Todas las casillas**, recordada en
  el dispositivo, las vuelve a mostrar todas. `GET /api/tasks?planned=1` hace lo mismo para los scripts.
- Reordenar las opciones de una selección o un estado: los tiradores siempre se ven, y la opción levantada sigue al
  puntero mientras las demás se apartan, como las columnas de las tablas. Una opción de estado se puede dejar al
  principio o al final de cualquier categoría, aunque esté vacía.
- La barra de herramientas de las vistas puede mostrar solo iconos (desmarcar «Mostrar el nombre de las herramientas» en
  el menú ⋯ de la vista), y el botón «N ocultas» del encabezado de una tabla se puede quitar y recuperar desde el menú
  Propiedades de la vista.
- Una app que quedó abierta durante la actualización del servidor (una pestaña del navegador, la app de escritorio o de
  Android) ya no puede editar páginas: pide recargarse. Su editor antiguo habría borrado los tipos de bloque que aún no
  conoce. La app de escritorio y el servidor con el que se sincroniza deben estar ahora ambos al día: el más antiguo se
  rechaza, con un mensaje que dice cuál.

### Fixed

- Abrir una página con cientos de bloques de código ya no congela el editor (#137): cada lenguaje se carga una sola vez
  para toda la página, y un lenguaje que no se puede descargar (sin conexión) ya no se pide una y otra vez.
- La búsqueda de texto completo encuentra las palabras de listas anidadas, citas, celdas de tabla y destacados (#138):
  su texto estaba pegado al de los bloques que contienen («Start» + «0001» daba «Start0001»). Las páginas existentes se
  vuelven a indexar en segundo plano tras la actualización.
- App de Android: un servidor de la red local (un NAS en 192.168.1.20:3000, por ejemplo) ya no respondía en Android 17,
  aunque el navegador del teléfono llegaba a él. Android 17 pide ahora a las apps el permiso Dispositivos cercanos (red
  local): la app lo pide al abrirse por primera vez.
- Atrás y Adelante (#131), recargar la app o cambiar de pestaña en la barra de pestañas muestran la página donde la
  dejaste. Volvía arriba, o desplazada como la página que dejabas. Los enlaces siguen abriendo las páginas arriba.
- El título de una página ya no pierde letras con una conexión lenta: la respuesta a un guardado anterior volvía a poner
  el título antiguo encima de lo que se había escrito desde entonces. El título de una fila cambiado justo antes de
  cerrar su panel lateral también se guarda.
- Cerrar una fila abierta junto a la página ya no deja un paso en el historial: una sola pulsación de Atrás sale de la
  página, en lugar de dos.
- La barra lateral recuerda qué páginas están desplegadas tras recargar, y se despliega hasta la página abierta desde un
  enlace o la búsqueda.
- Atrás y Adelante cierran la ventana abierta sobre la página (búsqueda, visor de imágenes o de PDF, confirmación…), que
  se quedaba sobre la página siguiente. Una captura rápida ya empezada sigue abierta.
- Al volver a una página, se recuperan las palabras escritas en la búsqueda de sus vistas de base de datos. Una nueva
  visita empieza sin ellas.

### Security

- Los formularios públicos de botones solo ejecutan los pasos aprobados. Un formulario actúa con los permisos de la
  persona que creó su enlace; ese enlace guarda ahora una huella de los pasos y preguntas aprobados. Si otra persona los
  cambia, el formulario se suspende («Este formulario no existe o ya no está abierto») hasta que alguien vuelva a
  aprobar los pasos desde los ajustes del botón; entonces actúa con los permisos de esa persona. Guardar tu propio botón
  aprueba sus pasos, así que para ti no cambia nada. Los ajustes del enlace indican con los permisos de quién se
  ejecutan las respuestas. Solo esa persona puede quitar la contraseña o la fecha de fin sin volver a aprobar los pasos,
  y los invitados ya no pueden crear, aprobar ni eliminar el enlace público de un formulario. Los enlaces existentes
  aprueban los pasos que tiene su botón al primer arranque tras la actualización.
- Las páginas públicas y la galería de plantillas del servidor solo muestran un bloque sincronizado de otra página si
  todas las personas que pueden editar la página publicada pueden leerlo. Si no, se muestra «Sin acceso a este
  contenido» en su lugar.
- Una invitación deja de funcionar si su autor ha perdido el derecho a crearla (acceso a la página retirado, cuenta
  desactivada, rol de administrador retirado). Las invitaciones pendientes de una cuenta desactivada o degradada se
  eliminan.
- Duplicar una fila, o crearla desde una plantilla de fila, solo conserva sus enlaces de relación bidireccional hacia
  las bases de datos que puedes editar.
- Una plantilla recurrente o una automatización ya no copia una plantilla en una página que algunos de sus editores no
  pueden editar: se detiene y los nombra, y esa recurrencia no se puede guardar.
- En la edición en directo, una mención se atribuye siempre a quien la escribió, y ya no se puede programar un
  recordatorio para otra persona.
- Se recomienda actualizar.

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
