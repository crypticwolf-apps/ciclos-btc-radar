# Ciclos Crypto: normas del proyecto

Panel en español sobre el ciclo de Bitcoin (React + Vite + Tailwind; funciones de
Vercel en `api/`). Se publica en https://ciclos.cryptoatalaya.com.

## Interfaz

- **En el móvil, fuera de Inicio, todo cuadro se pliega y se despliega.** En
  Ciclos (Ciclo BTC, con la comparativa de ciclos al final, y Altseason), Temperatura, Análisis y Ajustes
  cada tarjeta es un `CollapsibleCard` (o `ChartCard`, que lo usa): nunca un
  `Card` suelto. Solo la pantalla de Inicio lleva tarjetas fijas. La prueba e2e
  «fuera de Inicio, todos los cuadros se pueden plegar» lo vigila. Cuadros
  abiertos de serie, salvo Alertas e Información en Ajustes, que nacen cerrados.
- **En escritorio, todo siempre desplegado y fijo**: los mismos `CollapsibleCard`
  se dibujan sin plegarse dentro de `TarjetasFijas` (la hoja y el panel de
  Ajustes), y el botón de plegar todo no sale. Única excepción: Información,
  al final de Ajustes, se pliega también en escritorio (`plegableEnEscritorio`)
  y nace cerrada, con sus apartados agrupados por temas y cerrados.
- Todo se ve bien en claro y en oscuro (variables CSS de `html.dark`) y en el
  móvil (390 px) sin desbordar.
- **Verde y rojo, solo para bueno o malo** (sube o baja, a favor o en contra).
  Un máximo, un suelo, un funding o una serie que no es ni una cosa ni la otra va
  en neutro, o en los colores de `lib/coloresSerie` si hay que distinguirla. El
  ámbar es la marca y «lo actual».
- **Frescura: un punto de color y «hace X»** (`ui/FreshnessTag`, la única
  etiqueta): verde al día, ámbar «Retrasado», rojo «No disponible» y «En vivo» con
  el WebSocket abierto. «Hace X» es la edad del dato, no la de la consulta.
- Una cifra con zonas conocidas (MVRV, NUPL, Puell) lleva `ui/BarraZonas`, con los
  colores del termómetro. Ningún texto de escritorio se corta con «…».
- **Cuando falta un dato, el cuadro no desaparece ni enseña un 0**: conserva su
  título y usa `ui/CuadroNoDisponible` (etiqueta «No disponible», una frase y
  Reintentar si se puede volver a pedir); una cifra suelta sin dato es «—».
- **Escritorio (desde 1024 px): todo en una sola hoja, sin pestañas ni
  subpestañas y sin repetir ningún cuadro** (`views/HojaEscritorio` y
  `views/ZonasDetalle`). Cada cuadro en su zona, la misma que en las pestañas
  del móvil: Ciclos (precio, ciclos, halvings, fase, comparativa, Altseason),
  Temperatura (termómetro y su detalle) y Análisis (indicadores, con el miedo y
  codicia), cada una con un título fino. Arriba del todo, la franja de resumen
  (`views/FranjaResumen`): seis cifras (precio, fase, temperatura, miedo y
  codicia, Altseason y macro) que llevan a su cuadro; no es un cuadro más. Análisis va en tres bloques, los mismos
  que sus subpestañas del móvil: Mercado, On-chain y Macro. El menú de la barra superior (fija al
  bajar) desliza a cada zona y se marca solo al bajar; «Inicio» solo sube arriba
  del todo. Ajustes no está en la hoja: se abre en un panel por la derecha
  (`layout/PanelAjustes`). Cada zona reparte sus cuadros con `layout/Columnas`
  (2 columnas desde 1024 px, 3 desde 1536 px, 4 desde 2400 px) según su altura
  real (un bloque de pocos cuadros puede limitarse con `maxColumnas`), y los de
  las columnas más cortas se alargan para que la zona quede cuadrada, sin huecos
  y sin que nada se pise. Lo alargado va a los gráficos
  (`data-crece`), no a huecos vacíos al pie. Ciclos va en dos bloques seguidos,
  cada uno cuadrado por su cuenta: el ciclo de Bitcoin (con la comparativa) y el
  Altseason, con su título fino y su ranking al final. Un cuadro nuevo va en su
  zona, una sola vez. El móvil sigue con sus pestañas: Ciclos y Análisis con sus
  subpestañas (`?sub=`; el antiguo `?sub=comparativa` lleva a la comparativa, al
  final de Ciclo BTC) y deslizar hacia abajo para actualizar
  (`layout/DeslizarParaActualizar`); los cambios de escritorio van con `lg:`, por `Columnas`
  o en la hoja, nunca tocan el móvil.
  La prueba `e2e/escritorio.spec.ts` lo vigila.
- Las barras y termómetros líquidos comparten estilos `termo-*` de `index.css`;
  las animaciones se apagan con «reducir movimiento».
- **Atalaya AI** (`api/atalaya.ts`, `api/_lib/atalaya`): el análisis del día lo
  escribe DeepSeek (`deepseek-v4-pro` pensando, respaldo `deepseek-flash`) a las
  04:30 UTC, hora valle, y se guarda en Redis. Solo con datos de la web: el
  servidor verifica que cada cifra salga de la ficha antes de publicarlo. Sin
  `DEEPSEEK_API_KEY` o sin Upstash no sale. Resumen en Inicio; completo, el
  primero de Análisis → Mercado (en escritorio, a todo el ancho al principio de
  Mercado, y su titular al pie de la franja de resumen). **Son las tarjetas más
  destacadas de la app**: marco dorado, el emblema de la torre con su luz
  (`ui/EmblemaAtalaya`, del color del tono del día) y el único botón relleno
  (clases `atalaya*` de `index.css`). Ningún otro cuadro lleva ese marco.

## Trabajo

- Ramas de trabajo `claude/*`; se publica llevando el commit a `main` (avance
  rápido) solo con la CI en verde, y se comprueba el despliegue de Vercel.
- **Publicar siempre al terminar cada cambio**, sin esperar a que lo pidan.
- Nada de maquetas temporales en los commits.
- Sin identificadores de modelo en commits ni en el código.
