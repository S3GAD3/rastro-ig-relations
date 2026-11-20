# RASTRO IG-RELATIONS 0.4.0

Extensión Manifest V3 para Chrome y Edge orientada a ciberinteligencia. Registra los seguidores y seguidos que Instagram muestra a la sesión del investigador, fusiona varios perfiles objetivo en un mismo caso, los representa en un **grafo de relaciones interactivo** y exporta a Excel, CSV, GEXF, GraphML o JSON con **hash SHA-256 y registro de actividad**.

## Novedades de la 0.4.0

**Coincidencias y vista centrada**
- **Vista centrada en el investigado**: el perfil elegido queda en el centro; sus **recíprocos** (aparecen a la vez en sus seguidores y en sus seguidos) en los anillos interiores, *le siguen* a la izquierda y *sigue a* a la derecha. Tres modos: **Recíprocos**, **Comunes con otros objetivos** y **Todas sus relaciones**. Se abre desde la barra lateral, el botón ◎ de cada objetivo, el panel de perfil, el menú contextual, las teclas `E` / `R`, el popup o el panel de Instagram («Ver en grafo»). `Esc` sale y restaura la disposición anterior.
- **Destacar coincidencias** (activado por defecto): los perfiles recíprocos y comunes se agrandan y llevan anillo (cian = recíproco con algún objetivo, ámbar = común a varios objetivos); los que solo siguen o solo son seguidos se atenúan.
- Panel **Coincidencias por objetivo** con el número de recíprocos y comunes de cada objetivo y acceso directo a su vista centrada.
- Tabla: tarjeta y filtro **«Recíproco con algún objetivo»** (combinable con el filtro por objetivo) y resaltado ⇄ en la relación.

**Exportación**
- **Paquete de evidencias (.zip)**: Excel, informe HTML, PNG, CSV de perfiles y aristas, GEXF, GraphML, registro CSV, caso .json y `SHA256SUMS.txt` para verificar cada fichero.
- **Informe HTML imprimible / PDF**: datos del caso, imagen del grafo, cobertura por objetivo, vínculos entre objetivos, matriz de comunes, recíprocos por objetivo, etiquetados, registro de capturas y huellas SHA-256 de las exportaciones.
- Excel ampliado: hoja **Comunes (matriz)** (una columna por objetivo con Seguidor/Seguido/Recíproco), hoja **Recíprocos por objetivo**, columnas de recíprocos en *Objetivos* y *Perfiles*.
- Todo lo que se exporta desde el grafo respeta la vista actual (filtros o vista centrada) y lo indica en el nombre del fichero.
- GEXF y GraphML incluyen el atributo de reciprocidad en nodos y aristas; el CSV de aristas añade las URL.

**Operativa**
- Popup guiado en tres pasos (caso → abrir lista → capturar) y campo de observaciones del caso.
- Panel de Instagram con indicaciones paso a paso, aviso de fin de lista con la cobertura alcanzada y botones «Ver en grafo».
- **Captura continua activada por defecto**; captura también mientras se desplaza, no solo al detenerse.
- `Alt+Shift+C` inicia la captura si aún no hay ninguna abierta.

**Rendimiento**
- El panel de Instagram solo envía los perfiles nuevos en cada desplazamiento (antes reenviaba la lista entera).
- La deduplicación se hace en memoria; ya no se reescribe la lista completa de vistos en cada bloque.
- El popup, la tabla y el grafo reaccionan a los cambios en lugar de sondear cada 1,5 s; las fotos nuevas se aplican sin recargar el caso y se cargan una sola vez.
- Registro de actividad en bloques: añadir una entrada no reescribe todo el registro.

**Correcciones**
- El registro de actividad ya no se recorta a 20.000 entradas: la cadena de custodia se conserva completa (el registro anterior se migra automáticamente).
- La hoja «Relaciones» del Excel de una vista filtrada solo incluye relaciones entre perfiles de la vista.
- Importación de casos: se validan los usernames y se normalizan las claves de notas y fotos.
- Una lectura incompleta del perfil (p. ej., cifra no visible) ya no borra los datos declarados obtenidos antes.
- El nuevo límite de perfiles por lista se aplica también a las capturas existentes.
- Errores que podían dejar el panel bloqueado tras actualizar la extensión o borrar una captura abierta.

## Cambios en la 0.3.1

- Corregido: «Iniciar captura» quedaba bloqueado si la pestaña de Instagram ya estaba abierta al instalar o actualizar la extensión. Ahora el script se inyecta automáticamente.
- Detección de la lista más robusta (listas cortas que no se desplazan, diálogos sin /followers/ en la URL: se deduce del título).
- Los botones ya no se desactivan por la detección; si algo falla, se explica el motivo.
- Botón **Diagnóstico de la pestaña** (Ajustes) que copia al portapapeles lo que ve la extensión.

## Novedades de la 0.3.0

- **Logo e identidad visual** RASTRO IG-RELATIONS en el icono, el popup, el panel en Instagram, la tabla, el grafo y los PNG exportados.
- **Multi-objetivo**: cada captura queda asociada a su perfil (`@usuario · Seguidores/Seguidos`). Se pueden capturar tantos objetivos como se quiera y se cruzan de forma automática.
- **Panel flotante en Instagram** con el objetivo detectado, contador, **cobertura frente a la cifra declarada** (p. ej. 812 / 1.234 · 66 %) y botones de captura.
- **Captura continua al desplazar**: el investigador desplaza la lista y la extensión registra lo que va apareciendo. La extensión no desplaza ni navega por su cuenta.
- **Atajos**: `Alt+Shift+C` captura lo visible · `Alt+Shift+R` muestra u oculta el panel.
- **Exclusión de «Sugerencias para ti»**: al final de la lista Instagram mezcla perfiles sugeridos; la extensión los detecta y no los captura.
- **Fotos de perfil preservadas** (las URL del CDN caducan en días): se guardan localmente para la tabla, el grafo y los informes.
- **Datos del caso** (referencia de diligencias, TIP/ID, unidad) incluidos en nombres de fichero, Excel y PNG.
- **Registro de actividad (cadena de custodia)**: inicio/fin de capturas, cada bloque, anotaciones, rutas, importaciones y cada exportación con su SHA-256.
- **Etiquetas y notas** por perfil: Sospechoso, De interés, Identificado, Víctima/testigo, Descartado.
- **Importar/exportar caso (.json)** para trasladar o fusionar casos entre equipos.

## Grafo de relaciones

Motor propio en canvas (sin dependencias externas), probado con ~6.000 perfiles y ~6.400 relaciones.

- **Categorías**: Objetivo · Común (conectado a ≥2 objetivos) · Recíproco · Solo seguidor · Solo seguido. También puede colorearse **por objetivo**.
- **Disposiciones**: *Agrupada* (cada objetivo en el centro de su nube, comunes entre ellos; determinista y la más legible), *Fuerzas* (Barnes-Hut) y *Anillos* (concéntricos por categoría).
- **Filtros**: categorías (clic en la leyenda; doble clic para dejar solo una), activar/desactivar objetivos, mínimo de objetivos conectados, verificados, etiquetados y por etiqueta.
- **Panel de análisis**: vínculos directos entre objetivos, **perfiles comunes ordenados por prioridad**, etiquetados y **ruta más corta** entre dos perfiles.
- **Ficha de perfil**: foto, nombre, categoría, fuente (lista y posición), relaciones con dirección (→ sigue a, ← le sigue, ⇄ recíproco), etiqueta y nota.
- **Selección múltiple**: muestra los **vecinos comunes a todos los seleccionados** (por ejemplo, selecciona dos perfiles y obtén sus contactos compartidos).
- **Interacción**: rueda para zoom, arrastrar para mover, arrastrar un nodo para fijarlo, `Shift`+clic para añadir, `Shift`+arrastrar para seleccionar por área, doble clic para abrir el perfil en Instagram, clic derecho para el menú contextual.
- **Teclado**: `/` buscar · `F` encajar · `E` vista centrada · `R` vista centrada solo recíprocos · `Espacio` pausar disposición · `N` aislar vecindario · `H` ocultar · `P` fijar/soltar · `L` modo de etiquetas · `1`–`5` etiquetar · `0` quitar etiqueta · `O` abrir en Instagram · `Ctrl+A` seleccionar todo · `Esc` limpiar.
- **En vivo**: si capturas en otra pestaña, el grafo y la tabla se actualizan solos.
- **Disposición persistente**: posiciones, nodos fijados y ocultos se guardan.
- **Exportación**: PNG de la vista o del grafo completo en alta resolución (con cabecera del caso y leyenda), Excel/CSV de lo visible, CSV de aristas para Maltego / i2 Analyst's Notebook / Gephi, GEXF con posiciones y GraphML.

## Instalación

1. Usa la carpeta `rastro-ig-relations-v0.3.0` (conserva ese nombre: si ya tienes la extensión cargada desde ella, basta con pulsar **Recargar** en `chrome://extensions` y los datos se mantienen; cambiar la carpeta crea una extensión nueva sin datos).
2. Abre `chrome://extensions` (o `edge://extensions`) y activa **Modo de desarrollador**.
3. Si tenías la 0.2 cargada, pulsa **Actualizar/Recargar** sobre ella apuntando a la nueva carpeta, o quítala y carga la nueva. Los datos de la 0.2 se migran automáticamente si se conserva la misma extensión.
4. **Cargar descomprimida** → selecciona la carpeta `rastro-ig-relations-v0.3.0`.
5. Recarga (F5) las pestañas de Instagram abiertas.

## Uso operativo

1. En el popup, rellena **Caso** (referencia, TIP, unidad).
2. En Instagram abre el perfil objetivo y su lista de **Seguidores** o **Seguidos**. Aparece el panel RASTRO abajo a la derecha.
3. Pulsa **Iniciar captura**, activa **Captura continua al desplazar** y desplaza la lista hasta el final (o usa `Alt+Shift+C` tras cada desplazamiento).
4. Vigila la **cobertura**. Si no llega al 100 %, sigue desplazando o deja constancia de la diferencia.
5. **Finalizar** y repite con la otra lista y con otros objetivos (por ejemplo, perfiles comunes o recíprocos de interés para pivotar).
6. Abre **Grafo de relaciones** o **Tabla · Exportar** para analizar, etiquetar y exportar.
7. Para ver las coincidencias de un investigado: en el grafo elige el perfil en **Vista centrada en el investigado** (o pulsa ◎) y el modo **Recíprocos**.
8. Para entregar: **Exportar → Paquete de evidencias (.zip)** y adjunta `SHA256SUMS.txt` o el informe HTML impreso en PDF.

## Datos y límites

- Campos por perfil: username, nombre visible, verificado, URL, URL de foto, foto preservada, fecha y posición de captura, objetivo y lista de origen.
- Límite preventivo configurable por lista (10.000 por defecto; Ajustes del popup).
- Solo se registra lo que la interfaz muestra a la sesión del investigador: no da acceso a cuentas privadas ni a listas restringidas.
- La captura sigue siendo manual (desplazamiento del usuario). No usa API privada, proxies ni rotación de cuentas. Meta puede igualmente limitar la visualización de listas largas.
- Una captura finalizada no certifica la totalidad de la lista; la cobertura frente a la cifra declarada es el indicador a reflejar.

## Privacidad

Todos los datos se guardan en `chrome.storage.local` del navegador y no se envían a ningún servidor. «Borrar todos los datos locales» elimina capturas, anotaciones y fotos, conservando el registro de actividad y los datos del caso.

## Licencia

MIT. Ver `LICENSE`.
