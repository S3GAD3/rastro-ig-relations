<p align="center">
  <img src="img/logo.png" alt="RASTRO IG-RELATIONS" width="300">
</p>

<p align="center">
  <b>Captura local, análisis en grafo y exportación con registro de integridad de las relaciones de Instagram.</b><br>
  Extensión para Chrome y Edge (Manifest V3) orientada a ciberinteligencia y OSINT.
</p>

<p align="center">
  <img alt="Versión" src="https://img.shields.io/badge/versión-0.4.1-00ECFA">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-F404FA">
  <img alt="Navegadores" src="https://img.shields.io/badge/Chrome%20%7C%20Edge-compatible-4C8DFF">
  <img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-7CF29A">
</p>

---

## Índice

- [Qué es](#qué-es)
- [Qué hace y qué no hace](#qué-hace-y-qué-no-hace)
- [Funcionalidades](#funcionalidades)
- [Instalación](#instalación)
- [Guía rápida (5 minutos)](#guía-rápida-5-minutos)
- [Guía de uso detallada](#guía-de-uso-detallada)
  - [1. Datos del caso](#1-datos-del-caso)
  - [2. Captura en Instagram](#2-captura-en-instagram)
  - [3. Tabla](#3-tabla)
  - [4. Grafo de relaciones](#4-grafo-de-relaciones)
  - [5. Vista centrada y coincidencias](#5-vista-centrada-y-coincidencias)
  - [6. Etiquetas, notas y rutas](#6-etiquetas-notas-y-rutas)
  - [7. Exportación e integridad](#7-exportación-e-integridad)
  - [8. Trasladar o fusionar casos](#8-trasladar-o-fusionar-casos)
- [Conceptos: categorías y relaciones](#conceptos-categorías-y-relaciones)
- [Atajos de teclado](#atajos-de-teclado)
- [Formatos de exportación](#formatos-de-exportación)
- [Verificar las huellas SHA-256](#verificar-las-huellas-sha-256)
- [Privacidad y almacenamiento](#privacidad-y-almacenamiento)
- [Límites y consideraciones metodológicas](#límites-y-consideraciones-metodológicas)
- [Solución de problemas](#solución-de-problemas)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Historial de versiones](#historial-de-versiones)
- [Uso responsable](#uso-responsable)
- [Licencia](#licencia)

---

## Qué es

**RASTRO IG-RELATIONS** registra los **seguidores** y **seguidos** que Instagram muestra a la sesión del investigador, los fusiona en un mismo caso aunque haya varios perfiles objetivo y los representa en un **grafo de relaciones interactivo**. Con él se identifican rápidamente:

- **Perfiles recíprocos**: los que siguen al objetivo y a la vez son seguidos por él. Suelen ser el círculo más cercano.
- **Perfiles comunes**: los que están conectados con dos o más objetivos. Son puntos de unión entre personas investigadas.
- **Vínculos directos** entre objetivos y **rutas** entre dos perfiles cualesquiera.

Todo se procesa **en el navegador del investigador**. Cada captura y cada exportación quedan anotadas en un **registro de actividad**, y los ficheros exportados llevan **hash SHA-256**, para documentarlos en informes de investigación.

## Qué hace y qué no hace

| Sí | No |
|---|---|
| Registra lo que la interfaz web de Instagram ya muestra en pantalla | No accede a cuentas privadas ni a listas restringidas |
| Captura mientras **el investigador** desplaza la lista | No desplaza, no navega y no hace clic por su cuenta |
| Guarda todo en el almacenamiento local del navegador | No envía datos a ningún servidor |
| Excluye la sección «Sugerencias para ti» | No usa la API privada, proxies ni rotación de cuentas |
| Compara lo capturado con la cifra declarada en el perfil (cobertura) | No garantiza que Instagram haya mostrado la lista completa |

## Funcionalidades

**Captura**
- Panel flotante dentro de Instagram con el objetivo detectado, contador y **cobertura** frente a la cifra declarada (p. ej., `812 / 1.234 · 66 %`).
- **Captura continua al desplazar**, activada por defecto, y captura manual con `Alt+Shift+C`.
- Varios objetivos por caso: cada lista queda asociada a su perfil (`@usuario · Seguidores/Seguidos`).
- Aviso al llegar al final de la lista, con la cobertura alcanzada.
- **Fotos de perfil preservadas**: las URL del CDN de Instagram caducan en días, así que la extensión guarda una copia local.

**Análisis**
- **Tabla** con búsqueda, filtros por objetivo, categoría, etiqueta, verificados y notas, además de selección múltiple y etiquetado masivo.
- **Grafo** con motor propio en canvas, sin dependencias externas y probado con unos 6.000 perfiles. Ofrece tres disposiciones (*Agrupada*, *Fuerzas* y *Anillos*).
- **Vista centrada en el investigado**: el perfil en el centro, sus recíprocos alrededor y, a cada lado, quién le sigue y a quién sigue.
- **Destacar coincidencias**: recíprocos y comunes resaltados con anillo; el resto atenuado.
- Vecinos comunes a una selección, ruta más corta, aislamiento de vecindarios y perfiles fijados u ocultos.
- Etiquetas (*Sospechoso*, *De interés*, *Identificado*, *Víctima / testigo*, *Descartado*) y notas por perfil.

**Exportación**
- **Paquete de evidencias (.zip)** con todos los formatos y `SHA256SUMS.txt`.
- **Informe HTML imprimible / PDF**.
- Excel, CSV de perfiles y aristas (Maltego, i2 Analyst's Notebook, Gephi), GEXF con posiciones, GraphML y PNG en alta resolución.
- Caso completo en `.json` para copia de seguridad o traslado a otro equipo.

## Instalación

La extensión se instala en modo desarrollador; no está publicada en la Chrome Web Store.

1. Descarga el último `RASTRO-IG-RELATIONS-vX.Y.Z.zip` desde [Releases](https://github.com/S3GAD3/rastro-ig-relations/releases), o clona el repositorio.
2. Descomprímelo en una carpeta **permanente**, por ejemplo `Documentos\RASTRO\rastro-ig-relations`.
3. Abre `chrome://extensions` (o `edge://extensions`) y activa **Modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y selecciona la carpeta que contiene `manifest.json`.
5. Fija el icono de RASTRO en la barra del navegador. Si tenías Instagram abierto, recarga la pestaña (F5).

> [!IMPORTANT]
> **Actualizar sin perder datos.** En una extensión descomprimida los datos dependen de la carpeta desde la que se cargó. Para actualizar, **sustituye los archivos dentro de la misma carpeta** y pulsa **Recargar** en `chrome://extensions`. Si cargas la nueva versión desde otra carpeta, el navegador la trata como una extensión distinta y empieza sin datos. Antes de actualizar, exporta el caso (`.json` o paquete `.zip`) por precaución.

Si usas git:

```bash
git clone https://github.com/S3GAD3/rastro-ig-relations.git
# para actualizar más adelante:
cd rastro-ig-relations && git pull
```

## Guía rápida (5 minutos)

1. **Popup → Caso**: escribe la referencia del caso, tu identificador de investigador y tu organización o equipo (campos «Investigador / ID» y «Organización o equipo»).
2. En Instagram, entra en el perfil investigado y pulsa **seguidores**. Aparece el panel de RASTRO abajo a la derecha.
3. Pulsa **Iniciar captura** en el panel o `Alt+Shift+C`.
4. **Desplaza la lista hasta el final.** Se registra sola mientras bajas. Vigila la barra de cobertura.
5. Pulsa **Finalizar**, abre **seguidos** y repite los pasos 3 y 4.
6. Pulsa **Ver en grafo**. Se abre el grafo con el perfil en el centro. Elige **⇄ Recíprocos** para ver solo los coincidentes.
7. **Exportar → Paquete de evidencias (.zip)**.

Para cruzar varios objetivos, repite la captura con otros perfiles (por ejemplo, recíprocos de interés). Se fusionan solos en el mismo caso, y los perfiles que comparten pasan a la categoría **Común**.

## Guía de uso detallada

### 1. Datos del caso

En el popup, la sección **Caso** recoge la referencia del caso, el identificador del investigador, la organización o equipo y unas observaciones. Estos datos aparecen en los nombres de fichero, en la hoja *Resumen* del Excel, en la cabecera de los PNG y en el informe. Los cambios quedan en el registro de actividad.

El popup muestra tres pasos (**Datos del caso → Abrir lista en Instagram → Capturar desplazando**) y marca en qué punto estás.

### 2. Captura en Instagram

| Elemento del panel | Función |
|---|---|
| **Objetivo · lista** | Perfil y lista detectados a partir de la URL o del título del diálogo |
| Chips *Seguidores / Seguidos* | Estado de cada lista del objetivo (✓ = finalizada) |
| **Capturados / declarados · %** | Cobertura frente a la cifra que muestra el perfil |
| **Iniciar / Continuar captura** | Abre la sesión de captura; si ya había datos, los conserva y continúa |
| **Capturar visibles** | Registra lo que hay cargado en ese momento |
| **Finalizar** | Cierra la lista y la marca como finalizada |
| **Reiniciar** | Borra esa lista y empieza de cero (queda en el registro) |
| **Captura continua al desplazar** | Registra automáticamente mientras desplazas |
| **–** / `Alt+Shift+R` | Minimiza o muestra el panel |

Buenas prácticas:
- Desplaza a un ritmo moderado. Instagram carga la lista por tramos.
- Solo puede haber **una captura abierta a la vez**. Al iniciar otra, la anterior queda en pausa.
- Si la cobertura no llega al 100 % al final de la lista, Instagram no ha mostrado todos los perfiles. Deja constancia de la diferencia.
- La extensión no captura ni el propio objetivo ni los perfiles de «Sugerencias para ti».

### 3. Tabla

Se abre desde **Popup → Tabla · Exportar**.

- **Tarjetas superiores**: objetivos, perfiles relacionados, comunes, recíprocos, relaciones y etiquetados. Al hacer clic en una, la tabla se filtra.
- **Fichas de objetivo**: cobertura de cada lista, número de recíprocos (al pulsarlo se filtra la tabla) y acceso **◎ grafo**.
- **Filtros**: objetivo, categoría (incluido *Recíproco con algún objetivo*), etiqueta, verificados, con nota y búsqueda (`/`).
- **Edición en línea**: etiqueta y nota de cada perfil. Selecciona varios para etiquetarlos a la vez o verlos en el grafo.
- **Registro de actividad** al pie, exportable a CSV.

### 4. Grafo de relaciones

Se abre desde **Popup → Grafo de relaciones**.

- **Leyenda**: un clic oculta o muestra una categoría; doble clic deja solo esa.
- **Objetivos**: activa o desactiva objetivos y sus relaciones. **◎** abre su vista centrada.
- **Filtros**: mínimo de objetivos conectados (p. ej., 2 para ver solo comunes), verificados, etiquetados y por etiqueta.
- **Disposición**:
  - *Agrupada*: cada objetivo en el centro de su nube y los comunes entre ellos. Es determinista y la más legible.
  - *Fuerzas*: simulación física (Barnes-Hut).
  - *Anillos*: anillos concéntricos por categoría.
- **Visualización**: etiquetas, tamaño (por nº de objetivos, grado o uniforme), fotos, flechas, aristas y **Destacar coincidencias**.
- **Panel derecho**: sin selección, resumen y análisis del caso; con un perfil, su ficha; con varios, sus vecinos comunes.

Interacción con el ratón:

| Acción | Resultado |
|---|---|
| Clic | Seleccionar perfil |
| `Shift` + clic | Añadir o quitar de la selección |
| `Shift` + arrastrar | Seleccionar por área |
| Arrastrar un nodo | Moverlo y fijarlo |
| Doble clic | Abrir el perfil en Instagram (sobre el fondo: encajar) |
| Clic derecho | Menú contextual |
| Rueda | Zoom |

La disposición (posiciones, fijados y ocultos) se guarda y se restaura al volver a abrir el grafo. Si capturas en otra pestaña, el grafo y la tabla se actualizan solos.

### 5. Vista centrada y coincidencias

Es la forma más directa de analizar a un investigado: lo coloca **en el centro** con sus relaciones alrededor.

```
                ⇄ Recíprocos (anillos interiores)
                       ·  ·  ·  ·
   ← Le siguen     ·   @investigado   ·     Sigue a →
  (solo seguidores)    ·  ·  ·  ·     (solo seguidos)
```

- **⇄ Recíprocos**: solo los perfiles que le siguen y a los que él sigue (seguidores y seguidos coincidentes).
- **◆ Comunes**: solo los perfiles que también están conectados con otros objetivos.
- **Todas**: todas sus relaciones.

Los colores indican la relación con el perfil central: cian = se siguen mutuamente, azul = le sigue, verde = lo sigue. Un **anillo ámbar** marca a los perfiles comunes con otros objetivos.

Formas de abrirla:
- Grafo → barra lateral **Vista centrada en el investigado**.
- Botón **◎** junto a cada objetivo, o el panel **Coincidencias por objetivo**.
- Ficha de un perfil → **◎ Vista centrada** / **◎ Recíprocos**.
- Clic derecho sobre un perfil, o las teclas `E` (todas) y `R` (recíprocos).
- Desde Instagram (**Ver en grafo**), el popup o la tabla (**◎ grafo**).

`Esc` o **✕ Salir** vuelven a la vista general y restauran la disposición anterior. Lo que exportes estando en la vista centrada (Excel, informe, ZIP, PNG…) contiene solo esa vista, y el nombre del fichero lo indica (`_centrado-usuario-mutual`).

### 6. Etiquetas, notas y rutas

- **Etiquetar**: desde la ficha, el menú contextual, la tabla o con las teclas `1`–`5` (`0` quita la etiqueta). Admite selección múltiple.
- **Notas**: en la ficha del perfil o en la tabla. Se guardan al salir del campo.
- **Ruta más corta**: en el panel de análisis escribe origen y destino, o usa el clic derecho → *Ruta: marcar como origen* / *calcular hasta aquí*.
- **Vecinos comunes**: selecciona dos o más perfiles y el panel muestra a quién siguen o quién les sigue en común.

### 7. Exportación e integridad

Cada exportación se descarga con un nombre del tipo `RASTRO-IG_<caso>_<fecha-hora>...`. La extensión calcula su **SHA-256**, lo muestra en pantalla (con botón *Copiar*) y lo anota en el registro de actividad.

| Dónde | Qué exporta |
|---|---|
| **Tabla → Exportar** | Caso completo o la vista filtrada de la tabla |
| **Grafo → Exportar** | Lo visible en el grafo (filtros o vista centrada) |
| **Panel de vista centrada** | Informe, Excel o ZIP de esa vista |

Recomendación para entregar: **Paquete de evidencias (.zip)**. Imprime en PDF el informe que va dentro (Ctrl+P → «Guardar como PDF») y conserva `SHA256SUMS.txt`.

El registro de actividad recoge el inicio, la reanudación y el fin de cada captura, cada bloque registrado, las anotaciones, las vistas centradas, las rutas, las importaciones y cada exportación con su hash. **Nunca se recorta** y se conserva aunque borres los datos capturados.

### 8. Trasladar o fusionar casos

- **Exportar → Caso completo .json** genera una copia de seguridad completa (capturas, notas, objetivos, registro y fotos).
- **Tabla → Importar caso…** fusiona un `.json` con el caso actual: añade las filas nuevas, conserva tus notas y anota el hash del fichero importado.

## Conceptos: categorías y relaciones

| Categoría | Color | Significado |
|---|---|---|
| **Objetivo** | magenta | Perfil cuya lista se ha capturado |
| **Común (≥2 objetivos)** | ámbar | Conectado con dos o más objetivos |
| **Recíproco** | cian | Sigue a un objetivo y es seguido por él |
| **Solo seguidor** | azul | Aparece solo en *Seguidores* de un objetivo |
| **Solo seguido** | verde | Aparece solo en *Seguidos* de un objetivo |

Un perfil común también puede ser recíproco con uno o varios objetivos. Por eso, con **Destacar coincidencias** activo, se le añade un **anillo cian**. En las relaciones: `→` sigue a, `←` le sigue, `⇄` recíproco.

## Atajos de teclado

**En Instagram** (configurables en `chrome://extensions/shortcuts`):

| Tecla | Acción |
|---|---|
| `Alt+Shift+C` | Iniciar captura o capturar visibles |
| `Alt+Shift+R` | Mostrar u ocultar el panel |

**En el grafo**:

| Tecla | Acción | Tecla | Acción |
|---|---|---|---|
| `/` | Buscar perfil | `F` | Encajar (selección o todo) |
| `E` | Vista centrada en el seleccionado | `R` | Vista centrada: solo recíprocos |
| `N` | Aislar vecindario | `H` / `Supr` | Ocultar |
| `P` | Fijar / soltar | `L` | Cambiar modo de etiquetas |
| `1`–`5` | Etiquetar | `0` | Quitar etiqueta |
| `O` | Abrir en Instagram | `Ctrl+A` | Seleccionar todos los visibles |
| `Espacio` | Pausar/animar (modo Fuerzas) | `+` / `-` | Zoom |
| `Esc` | Limpiar selección → salir de vista centrada → salir de vista aislada | | |

## Formatos de exportación

| Formato | Contenido | Uso típico |
|---|---|---|
| **ZIP de evidencias** | Todo lo siguiente + `SHA256SUMS.txt` | Entrega y archivo |
| **Informe HTML** | Datos del caso, imagen del grafo, cobertura, vínculos entre objetivos, matriz de comunes, recíprocos por objetivo, etiquetados, registro de capturas y hashes | Informe de investigación (imprimible en PDF) |
| **Excel (.xlsx)** | Hojas: *Resumen*, *Objetivos*, *Perfiles*, *Comunes (matriz)*, *Recíprocos por objetivo*, *Relaciones*, *Etiquetados*, una hoja por lista capturada y *Registro actividad* | Análisis y filtrado |
| **CSV perfiles** | Una fila por perfil con categoría, recíprocos, etiqueta y nota | Hojas de cálculo |
| **CSV aristas** | `Source;Target` dirigidas «sigue a», con nombres, categorías, recíproca y URL | Maltego, i2 Analyst's Notebook, Gephi |
| **GEXF** | Grafo con atributos, colores, tamaños y **posiciones** | Gephi |
| **GraphML** | Grafo con atributos | yEd, Cytoscape, NodeXL |
| **PNG** | Vista actual o grafo completo en alta resolución, con cabecera y leyenda | Presentaciones e informes |
| **Caso .json** | Copia completa del caso | Copia de seguridad o traslado |

Los CSV usan `;` como separador y UTF-8 con BOM, de modo que Excel en español los abre directamente. Las celdas que empiezan por `=`, `+`, `-` o `@` se neutralizan para evitar la inyección de fórmulas.

## Verificar las huellas SHA-256

Descomprime el paquete y ejecuta en la carpeta:

```bash
# Linux / macOS / Git Bash
sha256sum -c SHA256SUMS.txt
```

```powershell
# Windows PowerShell
Get-FileHash -Algorithm SHA256 .\RASTRO-IG_*.xlsx
```

El hash del propio `.zip` es el que aparece en pantalla al exportarlo y queda anotado en el registro de actividad.

## Privacidad y almacenamiento

- Todos los datos se guardan en `chrome.storage.local` del perfil del navegador. **No se envían a ningún servidor.** La extensión solo se comunica con `instagram.com` y con su CDN de imágenes, para preservar las fotos.
- Permisos: `storage` y `unlimitedStorage` (casos grandes y fotos), `scripting` y `tabs` (detectar la pestaña de Instagram e inyectar el panel), y acceso a `instagram.com`, `cdninstagram.com` y `fbcdn.net`.
- **Popup → Ajustes → Borrar todos los datos locales** elimina capturas, anotaciones y fotos. Conserva el **registro de actividad** y los **datos del caso**.
- Desinstalar la extensión borra todos sus datos. Exporta antes el caso.

## Límites y consideraciones metodológicas

- Solo se registra lo que la interfaz web de Instagram muestra a la sesión del investigador.
- Instagram puede limitar o cortar la visualización de listas largas. La **cobertura** es el indicador que debe constar en el informe.
- Una captura finalizada **no certifica** que la lista esté completa.
- Hay un límite preventivo de perfiles por lista (10.000 por defecto, configurable entre 100 y 100.000 en Ajustes).
- La estructura de la web de Instagram cambia con el tiempo. Si la detección falla, usa **Diagnóstico de la pestaña** (ver abajo).

## Solución de problemas

| Síntoma | Solución |
|---|---|
| No aparece el panel en Instagram | Recarga la pestaña (F5). Comprueba que estás en `instagram.com/<usuario>/`. Pulsa `Alt+Shift+R` por si está minimizado |
| «La extensión se ha actualizado. Recarga la pestaña» | Tras recargar la extensión, pulsa F5 en Instagram |
| «No encuentro la lista abierta» | Abre el diálogo de *seguidores* o *seguidos* y espera a que carguen las primeras filas |
| La cobertura se queda por debajo del 100 % | Sigue desplazando despacio; si Instagram ya no carga más, deja constancia de la diferencia |
| No aparece la cifra declarada | El perfil no la muestra o está abreviada; la captura funciona igualmente |
| He perdido los datos tras actualizar | Seguramente cargaste la extensión desde otra carpeta. Vuelve a cargar la carpeta anterior o importa el `.json` exportado |
| El grafo va lento con muchos perfiles | Desactiva *Fotos* y *Flechas*, usa la disposición *Agrupada* o filtra por mínimo de objetivos |

**Popup → Ajustes → Diagnóstico de la pestaña** copia al portapapeles lo que detecta la extensión (URL, diálogo, lista y muestra de filas). Adjúntalo al abrir una [incidencia](https://github.com/S3GAD3/rastro-ig-relations/issues), pero **revisa antes que no contenga datos sensibles del caso**.

## Estructura del proyecto

```
manifest.json      Declaración de la extensión (MV3)
background.js      Service worker: almacenamiento, sesiones de captura, registro, fotos
content.js         Script en instagram.com: detección de listas y panel flotante
popup.html/.js     Ventana del icono: caso, estado de la pestaña y objetivos
results.html/.js   Tabla, filtros, anotaciones e importación/exportación
graph.html/.js     Motor de grafo en canvas, vista centrada, análisis y exportación
lib/core.js        Modelo de relaciones y exportadores (Excel, CSV, GEXF, GraphML, informe, ZIP)
lib/xlsx.js        Generador XLSX y ZIP propio (sin dependencias)
lib/theme.css      Estilos comunes
img/               Logotipo e iconos
```

No hay dependencias externas ni paso de compilación: el código se carga tal cual.

## Historial de versiones

**0.4.1**
- Textos de interfaz e informes con lenguaje neutro de investigación en fuentes abiertas.

**0.4.0**
- Vista centrada en el investigado (recíprocos, comunes, todas) y opción *Destacar coincidencias*.
- Paquete de evidencias `.zip` con `SHA256SUMS.txt`, informe HTML imprimible y Excel con matriz de comunes y recíprocos por objetivo.
- Popup guiado, panel de Instagram con indicaciones, captura continua por defecto y `Alt+Shift+C` para iniciar la captura.
- Rendimiento: envío incremental, deduplicación en memoria, registro por bloques y actualización por eventos.
- Correcciones: el registro de actividad ya no se recorta, la hoja *Relaciones* de la vista filtrada se limita a la vista, la importación valida y normaliza los datos, y las lecturas vacías del perfil ya no borran las cifras declaradas.

**0.3.1**
- Inyección automática del script en pestañas abiertas antes de instalar, detección de listas más robusta y botón de diagnóstico.

**0.3.0**
- Identidad visual, multi-objetivo, panel flotante con cobertura, captura continua, exclusión de sugerencias, fotos preservadas, datos del caso, registro de actividad, etiquetas y notas, importación y exportación de casos y grafo de relaciones.

Las notas completas de cada versión están en [Releases](https://github.com/S3GAD3/rastro-ig-relations/releases).

## Uso responsable

Esta herramienta está pensada para investigaciones **legítimas y autorizadas** (ciberinteligencia, OSINT profesional, ciberseguridad, periodismo de investigación e investigación académica). Quien la utilice es responsable de:

- disponer de la base legal o la autorización necesarias para tratar los datos;
- cumplir la normativa de protección de datos aplicable (RGPD, LOPDGDD u otras);
- respetar las condiciones de uso de Instagram y los derechos de las personas afectadas.

No la uses para acosar, vigilar ni perfilar a personas sin una justificación legítima.

## Licencia

Distribuido bajo la **licencia MIT**. Consulta el fichero [`LICENSE`](LICENSE).

```
MIT License · Copyright (c) 2026 S3GAD3
```

Puedes usar, copiar, modificar y distribuir el software libremente, siempre que conserves el aviso de copyright y de licencia. Se proporciona «tal cual», sin garantía de ningún tipo.
