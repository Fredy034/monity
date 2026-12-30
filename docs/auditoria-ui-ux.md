# Auditoría de diseño de sistema y UI/UX

Fecha: 29 de diciembre de 2026. Versión revisada: commit `85ff835`. Es un diagnóstico: no se modificó código de la aplicación.

La tabla describe la versión revisada. Avance de las correcciones: el primer bloque resuelve F-01 a F-03, F-05 a F-10, F-15, F-22 y F-26 a F-30, y la parte de F-43 que unifica las llamadas a la API. El segundo bloque resuelve F-12 a F-14, F-16, F-18 a F-21, F-23 a F-25, F-31 a F-34 y F-36 a F-41. El tercer bloque resuelve F-04, F-11, F-17, F-35, F-42, F-44 y el resto de F-43. Con él quedan resueltos los 44 hallazgos.

## Resumen

Monity tiene una base visual limpia y una lógica financiera más completa que la de una app personal típica. El problema principal no es estético. Quien llega por primera vez encuentra errores antes de ver el producto, y varias cifras o fechas mostradas son incorrectas. Conviene arreglar eso antes de rediseñar.

### Los 5 problemas más importantes

1. **El primer uso está roto.** Con las migraciones 001 a 008 del repositorio, el registro de una persona nueva falla con un error 500 (F-01). Incluso con el perfil creado a mano, el panel de una cuenta vacía muestra solo «The selected currency is not available.» (F-02).
2. **Hay cifras y fechas incorrectas.** El gráfico de saldo acumulado cuenta dos veces ingresos y gastos: mostró 36,3 millones cuando el saldo era 20,5 (F-03). La fecha por defecto es la de mañana durante la noche en Colombia (F-05) y los PDF muestran las fechas un día antes (F-06).
3. **Registrar una transacción es frágil.** Un error al guardar borra todo el panel junto con lo escrito (F-07), cambiar de Gasto a Ingreso provoca ese error (F-08) y un doble toque crea dos transacciones (F-09).
4. **En móvil el contenido queda enterrado.** Los recordatorios ocupan la parte alta de todas las pantallas, incluso cuando no hay ninguno. El panel mide 7.022 px de alto a 375 px, casi 9 pantallas (F-12, F-13).
5. **Los textos y los controles no son consistentes.** La interfaz en español muestra errores, categorías y tipos de cuenta en inglés (F-15, F-16). Los diálogos no gestionan el foco ni Escape (F-19) y casi ningún formulario financiero asocia etiquetas con campos (F-20).

### Qué funciona bien y debe conservarse

- **Marca y tono visual:** paleta verde y gris, tarjetas claras, buena legibilidad general. No hace falta cambiarla.
- **Adaptación básica:** ninguna pantalla autenticada tiene desplazamiento horizontal a 320 px.
- **Privacidad:** ocultar valores está bien resuelto y no muestra cifras antes de leer la preferencia (`components/finance/financial-privacy-provider.tsx:41`).
- **Prevención de errores al eliminar:** el diálogo nombra el elemento y explica la consecuencia. El servidor bloquea borrados que romperían el historial (`lib/finance/delete-validation.ts:88`).
- **Importación CSV:** plantilla, vista previa, detección de duplicados e informe de errores por fila.
- **Consistencia de idiomas:** los diccionarios español e inglés tienen exactamente las mismas claves.
- **Solicitudes obsoletas:** panel y transacciones descartan respuestas antiguas (`dashboard-overview.tsx:196`, `transactions-manager.tsx:189`).
- **Base técnica:** 26 de 26 pruebas pasan, ESLint no informa errores y la compilación termina bien. No se recomienda cambiar de framework ni reescribir.

## Contexto, método y límites

**Confirmado por Fredy:** la usan personas interesadas en sus proyectos personales, en móvil y web. Nada en particular le molesta. Todo se puede cambiar con una justificación válida.

**Suposiciones, por confirmar:** las tareas más importantes son (1) entrar y entender el producto, (2) registrar una transacción, (3) saber cómo va el mes, (4) encontrar o corregir un movimiento y (5) controlar presupuestos y cobros recurrentes. La prioridad de la tabla depende de ese orden.

**Cómo se probó.** Se ejecutó la compilación de producción en local, con PostgreSQL 16, PostgREST y Supabase Auth, las ocho migraciones y datos ficticios. Se tomaron capturas en 375, 768 y 1440 px, en español. Se simularon errores, doble toque, sesión vencida, teclado, modo oscuro y zona horaria de Bogotá. Se pasó axe-core en 11 pantallas.

**Cómo leer la evidencia:**

- **[P]** Probado en la aplicación en ejecución.
- **[C]** Concluido solo a partir del código.
- **[S]** Contiene una suposición, que se indica.

**Sin verificar:** la configuración y los datos de producción, Google OAuth, el envío real de correos, el análisis con OpenRouter, Safari, Firefox, dispositivos físicos y lectores de pantalla. No hubo pruebas con usuarios.

## Exploración

### Stack y estructura

| Área | Estado actual |
| --- | --- |
| Interfaz | Next.js 16 con App Router, React 19, TypeScript estricto |
| Estilos | Tailwind CSS 4. Cadenas de clases en `components/finance/ui.ts` y variables en `app/globals.css` |
| Datos | Cada pantalla usa `fetch` en `useEffect` y guarda los datos en `useState`. Sin caché compartida |
| Estado global | Tres contextos: tema, privacidad y avisos |
| Servidor | Rutas en `app/api/` sobre Supabase, con sesión en cookies y RLS |
| Compartidos | `FinanceShell`, `ActionButton`, `StyledSelect`, `DeleteConfirmDialog`, `PeriodNavigator`, `ToastProvider` |
| Gráficos | Recharts. El panel descarga unos 473 KB de JavaScript comprimido |

### Inventario de pantallas

| Pantalla | Ruta | Propósito | Alto a 375 px |
| --- | --- | --- | --- |
| Inicio | `/` | Presentación y acceso | 1.676 px |
| Registro | `/sign-up` | Crear cuenta | 1.522 px |
| Acceso | `/sign-in` | Entrar con correo o Google | 1.342 px |
| Verificación | `/verify-email` | Código por correo | 1.242 px |
| Panel | `/dashboard` | Resumen, filtros, gráficos y alta rápida | 7.022 px |
| Transacciones | `/transactions` | Alta, filtros, edición, CSV y PDF | 3.171 px con 10 filas |
| Cuentas | `/accounts` | Alta y borrado | 1.855 px |
| Recurrentes | `/recurring-expenses` | Alta, edición, pausa y borrado | 2.555 px |
| Categorías | `/categories` | Alta, edición y borrado | 2.031 px |
| Presupuestos | `/budgets` | Alta y borrado por mes | 1.623 px |
| Perfil | `/settings/profile` | Nombre visible | 1.632 px |

Las pantallas financieras se midieron con cuatro cuentas, tres presupuestos y tres recordatorios activos.

### Flujos de las tareas principales

| Tarea | Recorrido actual | Fricción |
| --- | --- | --- |
| Primer uso | Registro → verificación → panel vacío → menú → Cuentas → crear → menú → Transacciones → abrir formulario → guardar | No hay guía, y F-01 y F-02 cortan el recorrido |
| Registrar un gasto | Abrir la pantalla → bajar → «Mostrar sección de agregado» → 5 o 6 campos → Agregar | La acción principal está oculta. La descripción queda después del botón |
| Ver cómo va el mes | Panel → pasar recordatorios y acciones → tarjetas por moneda → filtros → gráficos | El saldo empieza cerca de los 1.000 px en móvil |
| Corregir un movimiento | Transacciones → filtros → Editar | No se puede cambiar la cuenta ni el tipo |
| Controlar un presupuesto | Presupuestos para fijarlo, Panel para ver el consumo | La pantalla de Presupuestos no muestra lo gastado |

## Hallazgos

Severidad: **Crítica** bloquea una tarea o muestra información financiera falsa. **Alta** causa errores o pérdida de trabajo frecuentes. **Media** añade fricción. **Baja** es un detalle. Esfuerzo: **S** hasta medio día, **M** de uno a tres días, **L** más de tres días. Los esfuerzos son estimaciones para una persona que conoce el código.

### Confianza y tareas principales

| ID | Pantalla | Problema | Evidencia | Impacto | Severidad | Esfuerzo | Solución |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-01 | Registro, acceso | El perfil nuevo se inserta y se lee en la misma operación. La política restrictiva de lectura exige un perfil activo que aún no es visible | [P] 500 `PROFILE_SYNC_FAILED`. Sin pedir la fila de vuelta, la inserción funciona. `lib/insforge/session-policy.ts:55-59`, `insforge/migrations/006_security_remediations.sql:35-37`. [S] Producción puede diferir | Nadie nuevo puede entrar, tampoco reintentando | Crítica | S | Insertar sin `.select()` y leer después, o crear el perfil con un trigger. Añadir una prueba contra Postgres |
| F-02 | Panel | Sin cuentas, la API responde `USD`, el cliente vuelve a pedir con `currency=USD` y la API la rechaza | [P] [Captura 1](auditoria-ui-ux/01-primer-uso-375.jpg). `app/api/dashboard/route.ts:121-123`, `dashboard-overview.tsx:206-208` | La primera pantalla de toda cuenta vacía es un error en inglés | Crítica | S | Aceptar la moneda por defecto si no hay cuentas y mostrar un estado inicial (F-10) |
| F-03 | Panel | «Saldo acumulado» suma `net` y además `cumulative_balance`, que ya incluye ingresos y gastos | [P] Diciembre: 36.269.200 frente a un saldo de 20.538.600 COP. `app/api/dashboard/route.ts:250`, `:262`, `:320`, `:324` | La persona ve un dinero que no tiene | Crítica | S | Sumar cada movimiento una vez y probar que el último mes coincide con el saldo total |
| F-04 | Panel, Cuentas | El saldo se calcula leyendo todas las transacciones sin paginar. Supabase limita por defecto cada respuesta a 1.000 filas | [P] Con ese límite, 1.100 ingresos de 1 dieron un saldo de 1.000. `app/api/dashboard/route.ts:92-95`, `app/api/accounts/route.ts:25-28`. [S] El proyecto conserva el [límite por defecto](https://supabase.com/docs/reference/javascript/v1/select) | A partir de 1.000 movimientos el saldo es falso y no hay aviso | Crítica | M | Calcular saldos y totales con una vista o función SQL |
| F-05 | Panel, Transacciones | La fecha por defecto usa UTC | [P] A las 20:22 del 29 en Bogotá propuso el 30. `transactions-manager.tsx:91`, `dashboard-overview.tsx:110`. Recurrentes sí usa la fecha local | Gastos nocturnos en el día, y a veces el mes, equivocado | Alta | S | Reutilizar `todayDateOnly` de `recurring-expenses-manager.tsx:84`. Aplicarlo también al mes inicial (`dashboard-overview.tsx:85-86`) |
| F-06 | PDF de panel y transacciones | Una fecha sin hora se interpreta en UTC y se imprime en hora local | [P] «Nómina» del 1 de diciembre salió como 30 de noviembre. `lib/finance/use-dashboard-export.ts:383`, `use-transaction-export.ts:67` | El informe contradice la pantalla | Alta | S | Usar un único formateador para fechas sin hora |
| F-07 | Panel | Cualquier error reemplaza la pantalla completa y no hay botón para reintentar | [P] [Captura 2](auditoria-ui-ux/02-errores-375.jpg). Tras fallar el alta quedaron 0 formularios. `dashboard-overview.tsx:330-334`, `:404` | Se pierde lo escrito y hay que recargar | Alta | S | Separar error de carga (con Reintentar) y error de formulario (junto al botón) |
| F-08 | Panel, alta rápida | Al cambiar el tipo se conserva la categoría anterior aunque la lista muestre otra | [P] Mostraba «Freelance» y envió una categoría de gasto: 400. `dashboard-overview.tsx:285-289`, `:448` | Registrar un ingreso falla sin causa visible y activa F-07 | Alta | S | Reiniciar la categoría al cambiar el tipo, como en `transactions-manager.tsx:667` |
| F-09 | Transacciones y otras altas | El botón de envío no se deshabilita mientras guarda | [P] Dos toques crearon 2 transacciones. `transactions-manager.tsx:308`, `:764`. [C] Igual en cuentas, categorías, presupuestos y recurrentes | Movimientos y cuentas duplicados con conexión lenta | Alta | S | Estado de envío compartido y botón deshabilitado con texto «Guardando...» |
| F-10 | Primer uso | Los estados vacíos no ofrecen una acción. Sin cuentas, el formulario muestra un selector vacío | [P] [Captura 1](auditoria-ui-ux/01-primer-uso-375.jpg). Ningún enlace a Cuentas en el contenido. `transactions-manager.tsx:902`, `dashboard-overview.tsx:635` | Una visita curiosa no sabe por dónde empezar | Alta | M | Guía inicial: «Crea tu primera cuenta» → «Registra un movimiento». Valorar una demostración con datos ficticios |
| F-11 | Exportación PDF | Solo exporta lo ya cargado en pantalla. Con muchas filas las comprime y superpone en una página | [P] 10 filas al abrir. Con 150, una sola página ilegible: [captura 9](auditoria-ui-ux/09-pdf-superpuesto.jpg). `use-transaction-export.ts:62`, `pdf-export.ts:133-150`. Falta además la clave `transactions.exportSubtitle` | Un informe incompleto o ilegible que parece completo | Alta | M | Pedir todas las páginas al servidor y dibujar filas con jsPDF, como hace el PDF del panel |

### Navegación, jerarquía y consistencia

| ID | Pantalla | Problema | Evidencia | Impacto | Severidad | Esfuerzo | Solución |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-12 | Todas | Los recordatorios se muestran encima del contenido, también en Perfil y cuando hay cero. Un mismo presupuesto aparece dos veces, al 80 y al 100 % | [P] [Captura 5](auditoria-ui-ux/05-gestion-375.jpg). `finance-shell.tsx:131`, `app/api/reminders/route.ts:66` | Unos 450 px de aviso antes de cada tarea en móvil | Alta | M | Contador en la cabecera con panel desplegable. En el Panel, una línea resumen. Mostrar solo el umbral más alto |
| F-13 | Panel | Orden poco útil: acciones, tarjetas de todas las monedas, filtros, 5 gráficos y, al final, saldos y presupuesto. Los filtros aparecen después de las cifras que cambian | [P] [Captura 3](auditoria-ui-ux/03-panel-375-768-1440.jpg). `dashboard-overview.tsx:414-727` | Responder «¿cómo voy?» exige mucho desplazamiento | Alta | M | Orden: periodo → saldo y neto → presupuestos → recientes → gráficos. En móvil, agrupar gráficos y usar tarjetas de 2 columnas |
| F-14 | Transacciones | «Agregar» es uno de cinco botones con el mismo peso, y se llama «Mostrar sección de agregado». El panel lo llama «Mostrar acceso rápido» | [P] [Captura 4](auditoria-ui-ux/04-transacciones-375-768-1440.jpg). `transactions-manager.tsx:590-612`, `es.ts:126`, `:336` | La tarea más frecuente cuesta encontrarla | Alta | M | Un botón primario «Agregar transacción», fijo en móvil. PDF y CSV dentro de «Exportar» |
| F-15 | Todas, en español | Los mensajes de la API llegan solo en inglés y se muestran tal cual | [P] «Invalid login credentials», «periodMonth must be the first day of month». `lib/insforge/api.ts:3`, `transactions-manager.tsx:324`, `lib/finance/validation.ts:173` | No se entiende qué corregir | Alta | M | Traducir por el código `error` que la API ya devuelve, con un mensaje genérico de respaldo |
| F-16 | Todas, en español | Categorías del sistema en inglés («Food») y tipos de cuenta sin traducir («credit card») | [P] [Captura 5](auditoria-ui-ux/05-gestion-375.jpg). `insforge/migrations/002_finance.sql:69-76`, `accounts-manager.tsx:185` | La app parece a medio traducir | Media | S | Traducir al mostrar cuando `is_system` sea verdadero y usar las etiquetas de tipo que ya existen |
| F-17 | Cuentas, Presupuestos | No se puede editar una cuenta ni archivarla, aunque existen `PATCH` e `is_active`. Un presupuesto no tiene Editar ni muestra lo gastado | [P] `accounts-manager.tsx:192-199`, `budgets-manager.tsx:215-231`, `app/api/accounts/[id]/route.ts:8` | Un nombre mal escrito no tiene arreglo si la cuenta ya tiene movimientos | Alta | M | Añadir Editar y Archivar en cuentas. Barra de consumo y Editar en presupuestos |
| F-18 | Presupuestos | «Mes» pide una fecha completa y solo acepta el día 1. El mismo campo filtra la lista | [P] Con el día 15 falla. `budgets-manager.tsx:147-152`, `lib/finance/validation.ts:173` | Error evitable y lista vacía inesperada | Alta | S | Usar `PeriodNavigator` encima de la lista y quitar la fecha del formulario |

### Accesibilidad y modo oscuro

| ID | Pantalla | Problema | Evidencia | Impacto | Severidad | Esfuerzo | Solución |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-19 | Diálogos y menú móvil | El foco se queda detrás, Tab recorre la página y Escape no cierra. Los modales de edición no tienen `role="dialog"` y el de borrado no tiene nombre | [P] `transactions-manager.tsx:967-975`, `categories-manager.tsx:237-245`, `delete-confirm-dialog.tsx:49`, `finance-shell.tsx:137-147` | Con teclado o lector de pantalla no se puede operar con seguridad. WCAG 2.4.3, 4.1.2 | Alta | M | Un componente `Dialog` sobre el elemento nativo `<dialog>`, sin librería nueva |
| F-20 | Formularios financieros | Las etiquetas no están asociadas a los campos. Los de acceso sí | [P] axe: 11 campos sin nombre en Transacciones con los paneles abiertos y 7 en Recurrentes. `transactions-manager.tsx:664`, `recurring-expenses-manager.tsx:330` | El lector anuncia «lista» o «editar» sin contexto. WCAG 1.3.1, 4.1.2 | Alta | M | Componente `Field` que genere `id`, etiqueta, ayuda y error |
| F-21 | Presupuestos, oscuro | El nombre de la categoría es casi invisible | [P] [Captura 6](auditoria-ui-ux/06-oscuro-y-periodo-375.jpg). Contraste aproximado 1,1:1. `budgets-manager.tsx:216-217` | No se sabe de qué es cada presupuesto | Alta | S | Usar las clases oscuras de `accounts-manager.tsx:183` |
| F-22 | Enlaces | `a { color: inherit }` está fuera de las capas de Tailwind y anula los colores de los enlaces | [P] El botón «Crear cuenta» tiene `text-white` y se ve negro. La pestaña activa pierde el verde. `app/globals.css:94-97` | Botones principales con aspecto distinto según sean enlace o botón | Media | S | Mover la regla a `@layer base`. Hacerlo junto con F-23, porque blanco sobre el verde actual no cumple |
| F-23 | Botones y cifras | Contraste insuficiente en texto pequeño | [P] axe: blanco sobre `emerald-600` 3,65:1, `amber-600` 3,19:1, `cyan-600` 3,61:1, `sky-600` 4,02:1. El mínimo es 4,5:1 | Botones y montos difíciles de leer con baja visión o al sol | Media | S | Pasar a los tonos 700 en claro (el verde sube a 5,36:1) y conservar tonos claros en oscuro |
| F-24 | Gráficos | Ejes con color fijo `#475569`, también en oscuro. Sin alternativa textual, y la tendencia depende del color | [P] Cerca de 2:1 en oscuro. `dashboard-charts.tsx:172-174`, `:237-240` | En oscuro no se lee la escala | Media | M | Usar las variables `--color-text-*` y ofrecer una tabla resumida |
| F-25 | Controles táctiles | Hay botones de 34 y 40 px de alto y enlaces de acceso de 20 px | [P] `ui.ts:15`, `action-button.tsx:12`, `credentials-form.tsx:207` | Toques fallidos. Cumple el mínimo AA de 24 px en los botones, pero no los 44 px recomendados | Media | S | Altura única de 44 px en pantallas táctiles |

### Estados, móvil, textos y rendimiento percibido

| ID | Pantalla | Problema | Evidencia | Impacto | Severidad | Esfuerzo | Solución |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-26 | Panel | Cambiar mes, cuenta o moneda reemplaza todo por un indicador. La carga inicial pide panel y categorías dos veces | [P] La página bajó a 900 px y desaparecieron los gráficos. `dashboard-overview.tsx:263-272`, `:405` | Se pierde la posición y parece lenta | Media | M | Mantener los datos anteriores atenuados, separar la carga de categorías y usar esqueletos |
| F-27 | Todas | Si la sesión vence, aparece un error en inglés y la persona sigue en la página | [P] «You must be signed in to access this resource.», sin redirección. `route-session.ts:24` | Callejón sin salida, con posible pérdida de datos | Alta | M | Tratar el 401 en un solo cliente: avisar, conservar el borrador y llevar a acceso |
| F-28 | Acceso | Tras entrar se va siempre al Panel, aunque la dirección incluya `next` | [P] `/transactions` terminó en `/dashboard`. `credentials-form.tsx:96`, `app/api/auth/login/route.ts:57` | Los enlaces guardados pierden su destino | Media | S | Dar prioridad a `next` si es una ruta interna y validarla |
| F-29 | Verificación | No hay forma de pedir otro código, aunque la ruta existe. El formulario no tiene estilos para modo oscuro | [C] `app/api/auth/resend-verification/route.ts` no tiene uso en la interfaz. `verification-form.tsx:60-111` | Si el correo no llega, el registro termina ahí | Alta | S | Botón «Reenviar código» con espera visible y clases oscuras |
| F-30 | Acceso en móvil | El formulario aparece después del texto comercial y tres tarjetas | [P] [Captura 8](auditoria-ui-ux/08-acceso.jpg). `auth-shell.tsx:50-69` | Quien vuelve debe desplazarse para entrar | Media | S | En móvil, mostrar logotipo y formulario y ocultar las tarjetas |
| F-31 | Avisos en móvil | El aviso se corta por la izquierda y tapa el formulario. Los errores desaparecen a los 3,5 s | [P] Empieza en −16 px a 375 px: [captura 2](auditoria-ui-ux/02-errores-375.jpg). `toast-provider.tsx:42-44`, `:52` | Mensajes incompletos o perdidos | Media | S | `inset-x-4` en móvil. Mantener los errores hasta cerrarlos |
| F-32 | Selector de periodo | El desplegable se sale por la izquierda en móvil | [P] −9 px a 375 px y −26 px a 320 px: [captura 6](auditoria-ui-ux/06-oscuro-y-periodo-375.jpg). `period-navigator.tsx:85` | Contenido recortado | Media | S | Alinear a la izquierda en móvil |
| F-33 | Transacciones | La búsqueda promete cuenta y categoría, pero solo mira la descripción. Falta filtrar por cuenta, que la API ya admite | [P] «Banco Andino» devolvió 0 resultados. `es.ts:346`, `app/api/transactions/route.ts:90`. El README anuncia ese filtro (`README.md:42`) | Se concluye que no hay movimientos cuando sí los hay | Alta | S | Corregir el texto a «Buscar por descripción» y añadir el filtro de cuenta |
| F-34 | Transacciones | Sin resultados se muestra «Aún no hay transacciones». Los montos consultan en cada tecla | [P] Escribir 100000 hizo 6 consultas. `transactions-manager.tsx:218`, `:902` | Mensaje falso y lista que parpadea | Media | S | «Ningún movimiento coincide» con botón para limpiar filtros. Aplicar la misma espera de la búsqueda |
| F-35 | Borrados bloqueados | El error aparece detrás del diálogo, que sigue abierto | [P] [Captura 2](auditoria-ui-ux/02-errores-375.jpg). `accounts-manager.tsx:95-101` | Parece que el botón no hace nada | Media | S | Mostrar el motivo dentro del diálogo y ofrecer Archivar o Pausar |
| F-36 | Perfil | Muestra notas para desarrolladores: «Escalabilidad», «extendiendo el mismo endpoint» | [P] `profile-settings-form.tsx:158-165`, `es.ts` sección `profile` | Resta credibilidad ante visitas del proyecto | Media | S | Quitar el bloque y la descripción sobre «futuras opciones» |
| F-37 | Textos en español | Faltan tildes en decenas de textos y el signo «¿» en 6 títulos o enlaces | [P] «accion», «Codigo», «Eliminar cuenta?». `es.ts:84`, `:96`, `:237-240` | Aspecto descuidado | Baja | S | Revisar el diccionario completo |
| F-38 | Listas y fechas | Fechas en formato `2026-12-21`. El saldo de una tarjeta con deuda se ve en verde | [P] [Captura 3](auditoria-ui-ux/03-panel-375-768-1440.jpg). `dashboard-overview.tsx:640`, `:698`, `accounts-manager.tsx:187` | Lectura lenta y señal de color contradictoria | Media | S | «21 dic 2026». Color neutro para saldos y rojo solo si son negativos |
| F-39 | Modo oscuro | El tema se aplica después de pintar la página | [P] El primer cuadro fue claro en 12 de 13 cargas con el sistema en oscuro. `lib/theme/theme-provider.tsx:58-63` | Destello blanco al abrir | Media | S | Script breve en `<head>` antes de pintar |

### Sistema de diseño y arquitectura

| ID | Pantalla | Problema | Evidencia | Impacto | Severidad | Esfuerzo | Solución |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-40 | Sistema visual | Hay dos sistemas de botones con alturas y radios distintos. `ui-dark.ts` no se usa. En `ui.ts` se repiten las clases con `dark:` | [C] `action-button.tsx:11`, `ui.ts:13-15`, `ui-dark.ts:1` | El mismo botón cambia entre pantallas y F-21 se repite con facilidad | Media | M | Un `Button` con variantes primaria, secundaria, peligro y tamaños. Borrar `ui-dark.ts` |
| F-41 | Sistema visual | Las variables de color existen, pero casi ningún componente las usa. Hay 72 colores hexadecimales en la interfaz (incluye las definiciones de `globals.css`) y 6 radios | [C] `app/globals.css:9-44`, `dashboard-charts.tsx:171` | Cada ajuste de color exige editar muchos archivos | Media | M | Exponer variables semánticas en `@theme` (superficie, texto, borde, acción, ingreso, gasto) y migrar por componente |
| F-42 | Componentes | Archivos muy grandes y piezas duplicadas: `CategoryBadge`, iniciales, modales y formulario de alta | [C] `transactions-manager.tsx` tiene 1.101 líneas, `dashboard-overview.tsx` 768. `CategoryBadge` está en `transactions-manager.tsx:1094` y `dashboard-overview.tsx:758` | Un arreglo llega a una pantalla y no a la otra, como ocurrió en F-08 | Media | L | Extraer un `TransactionForm` único, luego lista y filtros |
| F-43 | Acceso a datos | Cada pantalla repite carga, errores y recarga completa. No hay `error.tsx`, `loading.tsx` ni `not-found.tsx` | [C] 36 llamadas a `fetch(` en los componentes financieros | F-07, F-09, F-15 y F-27 se deben corregir muchas veces | Media | M | Un cliente `apiFetch` y un hook de envío propios. No hace falta otra librería por ahora |
| F-44 | Pruebas | Las 26 pruebas cubren reglas aisladas. No hay pruebas de pantallas ni de migraciones con RLS | [C] `tests/finance/`, `package.json` | F-01, F-02 y F-03 pasaron sin aviso | Alta | M | Prueba de recorrido: registro → cuenta → movimiento → saldo, contra Supabase local |

## Plan propuesto

### 1. Mejoras rápidas

Primero, lo que bloquea o informa mal:

1. Registro y panel vacío: F-01, F-02.
2. Cifras y fechas: F-03, F-05, F-06.
3. Alta segura: F-07, F-08, F-09.
4. Acceso: F-28, F-29, F-30.

Después, lo visible: F-16, F-18, F-21, F-22 con F-23, F-25, F-31, F-32, F-33, F-34, F-35, F-36, F-37, F-38, F-39.

Estimación: de 5 a 8 días para una persona, incluidas pruebas.

### 2. Cambios medianos

1. Saldos calculados en SQL (F-04) y prueba de recorrido (F-44). Van primero porque protegen todo lo demás.
2. Base común: `Dialog`, `Field`, `Button`, `apiFetch` (F-15, F-19, F-20, F-27, F-40, F-43).
3. Registrar sin fricción: guía inicial y botón principal (F-10, F-14).
4. Reordenar panel y recordatorios (F-12, F-13, F-26).
5. Completar gestión e informes (F-11, F-17, F-24).

Estimación: de 3 a 5 semanas.

### 3. Cambios estructurales

1. Variables semánticas de color y migración por componente (F-41).
2. Formulario de transacción compartido y división de los dos archivos grandes (F-42).
3. Navegación inferior en móvil con Panel, Transacciones, Agregar, Presupuestos y Más. Es una propuesta: conviene probarla antes con 3 a 5 personas.

Estimación: de 1 a 2 semanas, después de la base común.

### Qué no se recomienda

- **Reescribir o cambiar de framework.** Los problemas están en reglas y componentes concretos.
- **Adoptar una librería completa de componentes.** Migrar unas 20 piezas costaría más que crear las cuatro comunes. Reconsiderarlo si se necesitan menús o buscadores complejos.
- **Rediseñar la marca.** No se encontró evidencia de que cause problemas.

## Preguntas para Fredy

1. ¿Confirmas el orden de tareas: primer uso, registrar, ver el mes, corregir y controlar presupuestos?
2. ¿Las personas crean cuentas reales o solo exploran? Si exploran, ¿quieres una demostración sin registro?
3. ¿Una persona nueva puede registrarse hoy en producción? Si puede, la base de producción difiere de las migraciones del repositorio y hay que averiguar en qué.
4. ¿Tu proyecto de Supabase conserva el límite de 1.000 filas por respuesta?
5. ¿Cuál es el idioma principal? Hoy el valor por defecto es inglés.
6. ¿El peso colombiano debe mostrar decimales? Quitarlos acortaría los montos en móvil.
7. ¿Se puede archivar una cuenta con historial en lugar de eliminarla?
8. ¿Se usa el PDF, o basta con CSV? De eso depende si vale la pena F-11.
