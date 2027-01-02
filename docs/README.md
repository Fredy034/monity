# Monity · Guía del propietario

Monity ayuda a una persona a llevar sus cuentas de banco, efectivo y tarjetas. Registra ingresos, gastos y transferencias, concilia diferencias, fija presupuestos, anticipa cobros y separa lo invertido en CDT. El panel resume el mes y permite explorar tendencias. Un pago recurrente crea un apunte contable en Monity.

## Índice

- [Arquitectura](#arquitectura) · [Dónde intervenir](#dónde-intervenir) · [Modelo de datos](#modelo-de-datos)
- [Acceso y sesiones](#acceso-y-sesiones) · [Google paso a paso](#google-paso-a-paso)
- [Finanzas](#finanzas) · [Transacción paso a paso](#transacción-paso-a-paso) · [Inversiones](#inversiones)
- [Pagos recurrentes](#pagos-recurrentes) · [Cobro paso a paso](#cobro-paso-a-paso)
- [Desarrollo y despliegue](#desarrollo-y-despliegue) · [Diagnóstico](#diagnóstico) · [Guía sin conexión](#guía-sin-conexión)

## Arquitectura

El navegador muestra componentes de React y solicita datos a Next.js. Vercel aloja la aplicación y programa la tarea diaria. Supabase identifica al usuario y guarda sus datos en PostgreSQL, una base de datos relacional. Google proporciona la identidad cuando se elige ese acceso.

```mermaid
flowchart TD
N[Navegador] -->|Páginas y formularios| V[Vercel · Next.js]
V[Vercel · Next.js] -->|Sesión y consultas| S[Supabase]
S[Supabase] -->|Identidad federada| G[Google]
S[Supabase] -->|Filas autorizadas| V
V[Vercel · Next.js] -->|Pantalla y resultados| N
V[Vercel · Next.js] -->|Pares de monedas| F[Frankfurter]
V[Vercel · Next.js] -->|Análisis opcional| O[OpenRouter]
C[Agenda de Vercel] -->|06 UTC| V
```

La API es el conjunto de rutas que recibe solicitudes y devuelve datos estructurados en JSON. Por ejemplo, [DashboardOverview](../components/finance/dashboard-overview.tsx) pide el panel a [GET /api/dashboard](../app/api/dashboard/route.ts). La ruta valida la sesión, genera gastos pendientes, consulta las tablas y calcula los totales. El navegador dibuja los [gráficos](../components/finance/dashboard-charts.tsx). Los saldos se actualizan al consultar de nuevo.

**InsForge es un nombre heredado.** Las [instrucciones de mantenimiento](../AGENTS.md) describen la integración con Supabase y Vercel y la revisión obligatoria de la documentación. [createServerInsForgeClient](../lib/insforge/client.ts) usa hoy el kit de desarrollo de Supabase, @supabase/supabase-js. Adapta los nombres y formatos de autenticación que esperan las rutas y expone database para consultas. createAdminInsForgeClient usa la clave privilegiada para tareas del servidor. Las [migraciones](../insforge/migrations/) son scripts SQL para Supabase.

La guía describe el código revisado. Los servicios, permisos efectivos, agenda y variables de producción dependen de configuración externa. El [README raíz](../README.md) conserva ejemplos y pautas de marca. Las diferencias detectadas se indican en cada tema.

## Dónde intervenir

### Mapa del repositorio

[package.json](../package.json) define comandos y dependencias. Next.js 16 usa App Router, donde cada carpeta de [app](../app/) representa un tramo de URL. page.tsx presenta una pantalla y route.ts atiende solicitudes. [layout](../app/layout.tsx) envuelve las páginas. [TypeScript](../tsconfig.json) comprueba tipos en modo estricto y @/ apunta a la raíz. [Tailwind 4](../postcss.config.mjs) y [globals.css](../app/globals.css) dan estilo. [public](../public/) contiene recursos de marca.

[proxy.ts](../proxy.ts) elige el idioma desde la preferencia guardada o el navegador. Por ejemplo, /es/dashboard se resuelve internamente como /dashboard. Las rutas /api quedan fuera. Cambia los textos en [diccionarios](../lib/i18n/dictionaries/), el tema en [theme-provider](../lib/theme/theme-provider.tsx) y los avisos breves en [toast-provider](../components/ui/toast-provider.tsx).

### Del botón a la regla

- [Panel](../app/dashboard/page.tsx) → [DashboardOverview](../components/finance/dashboard-overview.tsx) → [dashboard](../app/api/dashboard/route.ts). Para cambiar la navegación común, edita [FinanceShell](../components/finance/finance-shell.tsx).
- [Cuentas](../app/accounts/page.tsx) → [AccountsManager](../components/finance/accounts-manager.tsx) → [accounts](../app/api/accounts/route.ts). Para editar o borrar una cuenta concreta, revisa [la ruta por identificador](../app/api/accounts/[id]/route.ts).
- [Categorías](../app/categories/page.tsx) → [CategoriesManager](../components/finance/categories-manager.tsx) → [categories](../app/api/categories/route.ts) y [edición](../app/api/categories/[id]/route.ts).
- [Movimientos](../app/transactions/page.tsx) → [TransactionsManager](../components/finance/transactions-manager.tsx) → [transactions](../app/api/transactions/route.ts) y [edición](../app/api/transactions/[id]/route.ts).
- [Presupuestos](../app/budgets/page.tsx) → [BudgetsManager](../components/finance/budgets-manager.tsx) → [budgets](../app/api/budgets/route.ts) y [edición](../app/api/budgets/[id]/route.ts).
- [Inversiones](../app/investments/page.tsx) → [InvestmentsManager](../components/finance/investments-manager.tsx) y [formularios](../components/finance/investment-forms.tsx) → [investments](../app/api/investments/route.ts), [edición](../app/api/investments/[id]/route.ts) y [cobro o renovación](../app/api/investments/[id]/close/route.ts) e [intereses mensuales](../app/api/investments/[id]/payouts/route.ts).
- [Recurrentes](../app/recurring-expenses/page.tsx) → [RecurringExpensesManager](../components/finance/recurring-expenses-manager.tsx) → [reglas](../app/api/recurring-expenses/route.ts) y [edición](../app/api/recurring-expenses/[id]/route.ts).
- [Perfil](../app/settings/profile/page.tsx) → [ProfileSettingsForm](../components/finance/profile-settings-form.tsx) → [PATCH /api/user/me](../app/api/user/me/route.ts). El formulario muestra correo y avatar. La edición guarda el nombre visible.

Para añadir una regla de negocio, empieza en [lib/finance](../lib/finance/) y revisa las rutas que la usan. Si cambia lo que se admite en la base, añade una migración y comprueba los casos en [tests/finance](../tests/finance/). Por ejemplo, un tipo de movimiento nuevo afecta a validación, importación, saldos, informes y restricciones SQL.

## Modelo de datos

El diagrama incluye las 14 tablas públicas de las migraciones 001 a 014. De auth.users, administrada por Supabase, solo se muestra id, la columna que usa Monity. El esquema refleja los scripts del repositorio.

Una clave primaria (PK) identifica una fila. Una clave foránea (FK) apunta a otra fila. NULL indica que la columna admite un valor ausente. En Mermaid, || significa uno, o| cero o uno y o{ cero o muchos. El guion bajo en NUMERIC(14_2) representa la coma de NUMERIC(14,2), un número de hasta 14 dígitos con dos decimales.

En la guía HTML, elige una tabla y selecciona una columna. Cada línea conecta la FK (punto sólido) con la PK (círculo vacío). Al elegir una FK se resaltan ambos extremos. Al elegir una PK se muestran todas sus referencias. Selecciona el encabezado para ver los vínculos de la tabla. Usa Tab y Enter para navegar con el teclado y Escape para limpiar la selección. Por ejemplo, transactions.account_id identifica la cuenta de origen y transactions.transfer_account_id la de destino. Ambas apuntan a accounts.id.

Dos tablas usan claves primarias compuestas. En ai_insight_usage, user_id y window_start identifican la cuota de una hora. En finance_reminder_dismissals, user_id y reminder_key identifican un aviso descartado. exchange_rates tiene clave primaria propia y se consulta por monedas y fecha, sin clave foránea.

```mermaid
erDiagram
  auth_users {
    UUID id PK
  }
  user_profiles {
    UUID user_id PK, FK
    TEXT email
    TEXT display_name "NULL"
    TEXT status
    TIMESTAMPTZ last_login_at "NULL"
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
  }
  accounts {
    UUID id PK
    UUID user_id FK
    TEXT name
    TEXT type
    NUMERIC(14_2) initial_balance "NUMERIC(14,2)"
    CHAR(3) currency
    BOOLEAN is_active
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
  }
  categories {
    UUID id PK
    UUID user_id FK "NULL"
    TEXT name
    TEXT type
    TEXT color "NULL"
    TEXT icon "NULL"
    BOOLEAN is_system
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
  }
  transactions {
    UUID id PK
    UUID user_id FK
    UUID account_id FK
    UUID category_id FK "NULL"
    TEXT type
    NUMERIC(14_2) amount "NUMERIC(14,2)"
    TEXT description "NULL"
    DATE transaction_date
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
    UUID recurring_expense_id FK "NULL"
    UUID recurring_occurrence_id FK "NULL"
    UUID transfer_account_id FK "NULL"
    NUMERIC(14_2) transfer_amount "NUMERIC(14,2) · NULL"
    NUMERIC(18_8) exchange_rate "NUMERIC(18,8) · NULL"
    CHAR(3) transfer_source_currency "NULL"
    CHAR(3) transfer_destination_currency "NULL"
    UUID investment_id FK "NULL"
    INTEGER payout_number "NULL"
  }
  budgets {
    UUID id PK
    UUID user_id FK
    UUID category_id FK
    DATE period_month
    NUMERIC(14_2) limit_amount "NUMERIC(14,2)"
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
    CHAR(3) currency
  }
  recurring_expenses {
    UUID id PK
    UUID user_id FK
    TEXT name
    UUID account_id FK
    UUID category_id FK
    TEXT frequency
    DATE start_date
    BOOLEAN is_active
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
    CHAR(3) currency
    TEXT timezone
    DATE frequency_effective_from
  }
  recurring_expense_amounts {
    UUID id PK
    UUID recurring_expense_id FK
    UUID user_id FK
    NUMERIC(14_2) amount "NUMERIC(14,2)"
    DATE effective_from
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
  }
  recurring_expense_occurrences {
    UUID id PK
    UUID recurring_expense_id FK
    UUID user_id FK
    DATE occurrence_month
    DATE scheduled_date
    NUMERIC(14_2) amount "NUMERIC(14,2)"
    TEXT name_snapshot
    UUID account_id FK
    UUID category_id FK
    UUID transaction_id FK "NULL"
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
    CHAR(3) source_currency
    NUMERIC(14_2) source_amount "NUMERIC(14,2)"
    CHAR(3) account_currency
    NUMERIC(14_2) account_amount "NUMERIC(14,2)"
    NUMERIC(18_8) exchange_rate "NUMERIC(18,8)"
    TIMESTAMPTZ executed_at
  }
  exchange_rates {
    UUID id PK
    CHAR(3) base_currency
    CHAR(3) quote_currency
    NUMERIC(18_8) rate "NUMERIC(18,8)"
    DATE rate_date
    TEXT provider
    TIMESTAMPTZ fetched_at
    TIMESTAMPTZ created_at
  }
  ai_insight_usage {
    UUID user_id PK, FK
    TIMESTAMPTZ window_start PK
    INTEGER request_count
  }
  finance_reminder_settings {
    UUID user_id PK, FK
    BOOLEAN recurring_enabled
    INTEGER recurring_lead_days
    BOOLEAN budget_enabled
    INTEGER[] budget_thresholds
    TIMESTAMPTZ updated_at
  }
  finance_reminder_dismissals {
    UUID user_id PK, FK
    TEXT reminder_key PK
    TIMESTAMPTZ dismissed_at
  }
  user_acceptances {
    UUID user_id PK, FK
    TEXT document PK
    TEXT version PK
    TIMESTAMPTZ accepted_at
  }
  investments {
    UUID id PK
    UUID user_id FK
    UUID account_id FK
    NUMERIC(14_2) principal "NUMERIC(14,2)"
    NUMERIC(14_2) contributed "NUMERIC(14,2)"
    NUMERIC(6_3) annual_rate "NUMERIC(6,3)"
    DATE start_date
    INTEGER term_months
    DATE maturity_date
    BOOLEAN is_deducted
    TEXT status
    NUMERIC(14_2) final_amount "NUMERIC(14,2) · NULL"
    DATE closed_on "NULL"
    UUID renewed_from_id FK "NULL"
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
    TEXT payout
    NUMERIC(6_3) nominal_rate "NUMERIC(6,3) · NULL"
  }
  auth_users ||--o| user_profiles : user_id
  auth_users ||--o{ accounts : user_id
  auth_users o|--o{ categories : user_id
  auth_users ||--o{ transactions : user_id
  accounts ||--o{ transactions : account_id
  categories o|--o{ transactions : category_id
  recurring_expenses o|--o{ transactions : recurring_expense_id
  recurring_expense_occurrences o|--o| transactions : recurring_occurrence_id
  accounts o|--o{ transactions : transfer_account_id
  investments o|--o{ transactions : investment_id
  auth_users ||--o{ budgets : user_id
  categories ||--o{ budgets : category_id
  auth_users ||--o{ recurring_expenses : user_id
  accounts ||--o{ recurring_expenses : account_id
  categories ||--o{ recurring_expenses : category_id
  recurring_expenses ||--o{ recurring_expense_amounts : recurring_expense_id
  auth_users ||--o{ recurring_expense_amounts : user_id
  recurring_expenses ||--o{ recurring_expense_occurrences : recurring_expense_id
  auth_users ||--o{ recurring_expense_occurrences : user_id
  accounts ||--o{ recurring_expense_occurrences : account_id
  categories ||--o{ recurring_expense_occurrences : category_id
  transactions o|--o{ recurring_expense_occurrences : transaction_id
  auth_users ||--o{ ai_insight_usage : user_id
  auth_users ||--o| finance_reminder_settings : user_id
  auth_users ||--o{ finance_reminder_dismissals : user_id
  auth_users ||--o{ user_acceptances : user_id
  auth_users ||--o{ investments : user_id
  accounts ||--o{ investments : account_id
  investments o|--o{ investments : renewed_from_id
```

### Propiedad y acceso

[001](../insforge/migrations/001_auth.sql) vincula user_profiles.user_id con auth.users.id, representado arriba como auth_users. El perfil guarda nombre, correo, estado y último acceso. [002](../insforge/migrations/002_finance.sql) crea cuentas, categorías, transacciones y presupuestos con identificadores UUID, valores únicos para distinguir registros. Una categoría del sistema puede tener user_id vacío y se comparte para lectura.

La seguridad por fila (RLS) limita qué registros puede leer o modificar cada identidad. Las políticas comparan auth.uid() con user_id. [006](../insforge/migrations/006_security_remediations.sql) añade is_active_user, restringe cambios de estado y protege escrituras financieras. Las rutas también filtran por usuario y [verifyTransactionReferences](../lib/finance/transaction-references.ts) comprueba cuentas y categorías. Esto importa porque una clave foránea por sí sola solo garantiza que la fila exista. [010](../insforge/migrations/010_security_fixes.sql) repite la comprobación en la base con disparadores, y copia el correo del perfil desde Supabase Auth.

[003](../insforge/migrations/003_recurring_expenses.sql) enlaza reglas, importes y ocurrencias, cada una correspondiente a una fecha de cobro. La ocurrencia también guarda transaction_id. [005](../insforge/migrations/005_recurring_expenses_timezone_currency.sql) añade exchange_rates por par y fecha. [006](../insforge/migrations/006_security_remediations.sql) registra la cuota de análisis en ai_insight_usage. [007](../insforge/migrations/007_finance_multi_currency_transfers.sql) añade preferencias y descartes de avisos por usuario. [008](../insforge/migrations/008_balance_adjustments.sql) admite ajustes sin categoría. [009](../insforge/migrations/009_monthly_movements.sql) añade finance_monthly_movements, una función que solo suma las filas de quien la llama y que no admite solicitudes sin sesión. [013](../insforge/migrations/013_investments.sql) añade investments y transactions.investment_id, que une cada movimiento con su CDT. [014](../insforge/migrations/014_investment_payouts.sql) añade la forma de pago de los intereses y la tasa nominal, y numera los pagos mensuales en payout_number.

## Acceso y sesiones

### Google paso a paso

OAuth permite delegar el acceso en Google. PKCE vincula el código de autorización con un valor secreto temporal creado al iniciar el flujo.

1. En [inicio de sesión](../app/sign-in/page.tsx), [startGoogleOAuth](../components/auth/credentials-form.tsx) solicita GET /api/auth/oauth/google/start.
2. [start](../app/api/auth/oauth/google/start/route.ts) llama a signInWithOAuth, guarda el verificador y devuelve la URL. El navegador sigue esa dirección.
3. Supabase Auth lleva al usuario a Google. Google devuelve el resultado a Supabase, que redirige a /api/auth/oauth/google/callback con un código.
4. [callback](../app/api/auth/oauth/google/callback/route.ts) recupera el verificador. [exchangeOAuthCode](../lib/insforge/client.ts) lo entrega con el código a exchangeCodeForSession.
5. [upsertUserProfile](../lib/insforge/session.ts) sincroniza user_profiles. Si está activo, el servidor borra el verificador, [guarda la sesión](../lib/insforge/cookies.ts) y redirige a /dashboard.

```mermaid
flowchart TD
A[Formulario] -->|start| B[Supabase Auth]
B[Supabase Auth] -->|Consentimiento| C[Google]
C[Google] -->|Respuesta| B
B[Supabase Auth] -->|Código| D[callback]
D[callback] -->|Código y verificador| E[Sesión]
E[Sesión] -->|Perfil activo| F[Dashboard]
```

### Correo y renovación

Las cuentas nuevas se crean con Google mientras [EMAIL_DELIVERY](../lib/email-delivery.ts) no sea true. Sin esa variable, el formulario de registro, la verificación y la recuperación por correo no están disponibles y sus rutas responden 403 con EMAIL_DELIVERY_DISABLED. Quien ya tiene contraseña puede seguir entrando y cambiarla desde Perfil. Antes de activarla configura un servicio SMTP en Supabase, porque su correo básico solo llega al equipo del proyecto. Lo que sigue describe el registro por correo con la variable activa.

[Registro](../app/sign-up/page.tsx) → [register](../app/api/auth/register/route.ts) → signUp. Si Supabase devuelve sesión, se abre el panel. Si requiere confirmación, [VerificationForm](../components/auth/verification-form.tsx) envía correo y código de un solo uso a [verify-email](../app/api/auth/verify-email/route.ts). El adaptador usa verifyOtp. [resend-verification](../app/api/auth/resend-verification/route.ts) solicita otro mensaje desde el botón Reenviar código, que espera 60 segundos entre envíos. Tras entrar, [safeNextPath](../lib/safe-next-path.ts) devuelve a la página pedida solo si es una ruta de Monity. Configura el envío de correo en Supabase y la plantilla de alta con {{ .Token }}. El correo pasa a la pantalla de verificación por [almacenamiento de la pestaña](../lib/pending-email.ts), no por la dirección.

[Recuperar la contraseña](../app/reset-password/page.tsx) pide un código en [forgot](../app/api/auth/password/forgot/route.ts) y la cambia en [reset](../app/api/auth/password/reset/route.ts). La respuesta es la misma exista o no la cuenta. La plantilla de recuperación de Supabase también necesita {{ .Token }}. Desde Perfil, [password](../app/api/user/password/route.ts) exige la contraseña actual. Ambas cierran las demás sesiones y exigen entre 8 y 72 caracteres. Configura también el mínimo de 8 en Supabase.

[proxy.ts](../proxy.ts) rechaza los cambios que llegan desde otro sitio o sin JSON, según [request-guard](../lib/request-guard.ts). Las peticiones sin origen, como las de la agenda, continúan. El idioma solo se recuerda en una cookie cuando se elige en el selector.

Dos protecciones son opcionales. [Turnstile](../lib/captcha.ts) comprueba en el registro que hay una persona y necesita NEXT_PUBLIC_TURNSTILE_SITE_KEY y TURNSTILE_SECRET_KEY. Con FORWARD_CLIENT_IP=true, [auth-client](../lib/insforge/auth-client.ts) envía a Supabase la dirección de quien se conecta para que limite los intentos por persona. Necesita Vercel, una clave sb_secret_ y activar el reenvío de IP en los límites de Supabase Auth.

[login](../app/api/auth/login/route.ts) usa contraseña. [cookies.ts](../lib/insforge/cookies.ts) guarda pequeños valores que el navegador devuelve al servidor. HttpOnly impide leerlos desde JavaScript, SameSite=Lax limita el envío entre sitios y Secure exige HTTPS en producción. Los plazos del navegador son 10 minutos para monity_oauth_code_verifier, un día para monity_access_token y 30 días para monity_refresh_token. Supabase determina la validez real de los tokens.

[getResolvedSession](../lib/insforge/session.ts) comprueba la identidad con getCurrentUser y exige un perfil activo. Si falla el acceso y hay token de renovación, intenta refreshSession. [getApiSessionContext](../lib/insforge/route-session.ts) responde 401 sin sesión y withSessionCookies escribe las cookies en la respuesta. También existe [POST refresh](../app/api/auth/refresh/route.ts), que lee el token solo de la cookie. [logout](../app/api/auth/logout/route.ts) revoca la sesión en Supabase, la renueva antes si el acceso venció, y limpia las cookies. La [página protegida](../app/dashboard/page.tsx) redirige al acceso si falta sesión. Si la sesión termina con la página abierta, [SessionExpiredNotice](../components/finance/session-expired-notice.tsx) lo avisa sin borrar lo escrito.

En el primer acceso, [synchronizeUserProfile](../lib/insforge/session-policy.ts) inserta el perfil y lo lee en otra consulta. La política de lectura de [006](../insforge/migrations/006_security_remediations.sql) rechaza una inserción que devuelva la fila en la misma instrucción.

### Componentes y colores

Usa [Button](../components/ui/button.tsx) con las variantes primary, secondary y danger, [Field](../components/ui/field.tsx) para unir etiqueta, control y ayuda, y [Dialog](../components/ui/dialog.tsx) para cualquier ventana. Dialog usa el elemento nativo del navegador, que retiene el foco, se cierra con Escape y devuelve el foco al botón de origen.

Los colores son variables semánticas de [globals.css](../app/globals.css), como surface, line, content, action, positive y negative. Cada una tiene un valor claro y otro oscuro, así que los componentes no necesitan clases dark:. Los gráficos usan las variables chart. [theme-script](../lib/theme/theme-script.ts) aplica el tema guardado antes de pintar la página.

Las categorías incluidas se guardan en inglés. [category-names](../lib/i18n/category-names.ts) las traduce al mostrarlas y las personales conservan su nombre. Al añadir una categoría incluida, añade su traducción en systemCategories. Una prueba comprueba que ambos diccionarios tengan los mismos textos.

### Llamadas desde las pantallas

Los componentes llaman a la API con [apiJson y apiRequest](../lib/api-client.ts), que convierten cualquier fallo en ApiError. [api-errors.ts](../lib/i18n/api-errors.ts) traduce los códigos sobre los que la persona puede actuar. Los demás usan el mensaje de la pantalla y nunca el texto del servidor. Al añadir un mensaje en [validation.ts](../lib/finance/validation.ts), añade su traducción. Una prueba lo exige. [usePendingAction](../lib/use-pending-action.ts) evita envíos duplicados. Para cargar datos al abrir una pantalla usa [useLoadEffect](../lib/use-load-effect.ts), y para partir de un valor que solo conoce el navegador, como una preferencia guardada, [useDeviceState](../lib/use-device-state.ts). Así ningún efecto cambia el estado directamente, que es lo que exige el lint.

## Finanzas

### Transacción paso a paso

Ejemplo ficticio. Una cuenta tiene 500 EUR y se registra un gasto de 35 EUR en alimentación.

1. [TransactionsManager](../components/finance/transactions-manager.tsx) carga cuentas y categorías. onCreate envía tipo expense, importe 35, fecha, cuenta y categoría a POST /api/transactions.
2. [POST](../app/api/transactions/route.ts) obtiene la sesión. [parseTransactionPayload](../lib/finance/validation.ts) valida los campos y [verifyTransactionReferences](../lib/finance/transaction-references.ts) confirma propiedad y tipo de categoría.
3. La ruta inserta una fila en transactions con user_id de la sesión. amount se guarda positivo. La pantalla vuelve a pedir la lista con fetchTransactions.
4. Al consultar [GET /api/accounts](../app/api/accounts/route.ts), signedAmount convierte el gasto en −35. El servidor suma los movimientos a initial_balance y devuelve current_balance de 465 EUR.
5. [GET /api/dashboard](../app/api/dashboard/route.ts) recalcula el saldo y atribuye 35 EUR al gasto del mes. El alta rápida de [DashboardOverview](../components/finance/dashboard-overview.tsx) llama a onAddTransaction y luego a fetchDashboard.

```mermaid
flowchart TD
A[onCreate] -->|35 EUR| B[POST transactions]
B[POST transactions] -->|Validar e insertar| C[transactions]
C[transactions] -->|Consulta posterior| D[GET accounts]
D[GET accounts] -->|500 menos 35| E[465 EUR]
C[transactions] -->|Mes y categoría| F[Dashboard]
```

### Saldos y transferencias

Los [cálculos de cuentas](../app/api/accounts/route.ts) y [panel](../app/api/dashboard/route.ts) suman saldo inicial + ingresos − gastos + ajustes con signo − transferencias enviadas + transferencias recibidas. Redondean el resultado a dos decimales. Ambos parten de [loadMonthlyMovements](../lib/finance/movements.ts), que pide a la base el historial ya sumado por mes, cuenta, categoría y tipo. Si falta la migración 009, lee todas las filas por páginas y obtiene los mismos totales con más tiempo de espera. No hay límite de fecha explícito. Una operación futura puede entrar en el saldo actual aunque el informe mensual la excluya. El gráfico de evolución suma cada movimiento una vez, por lo que el último mes coincide con el saldo salvo que haya movimientos en años posteriores. Las fechas por defecto de los formularios del panel y de transacciones son las del dispositivo.

Una transferencia es una sola fila. Enviar 100 EUR y recibir 110 USD resta amount de account_id y suma transfer_amount a transfer_account_id. [POST](../app/api/transactions/route.ts) guarda ambas monedas y exchange_rate de 1,1, calculado como recibido dividido por enviado a ocho decimales. En la misma moneda exige importes iguales. El usuario indica cuánto recibió.

Un ajuste de −5 EUR por diferencia de caja deja el ejemplo en 460 EUR. [Validación](../lib/finance/validation.ts) y [008](../insforge/migrations/008_balance_adjustments.sql) exigen importe distinto de cero, motivo y ausencia de categoría y destino. Transferencias y ajustes afectan al saldo, pero quedan fuera de ingresos, gastos, flujo neto y consumo presupuestario.

### Inversiones

Un CDT es un depósito con tasa y plazo fijos. Ejemplo ficticio. Una cuenta tiene 1.500.000 COP y se registra un CDT de 200.000 COP al 10 % efectivo anual por 12 meses.

1. [save_investment](../insforge/migrations/013_investments.sql) guarda la fila en investments y un ajuste de −200.000 con investment_id. El saldo queda en 1.300.000 y el panel muestra 200.000 en Invertido. Patrimonio es la suma de ambos. Si se marca que el dinero ya estaba descontado, no se crea el ajuste.
2. [estimatePayment](../lib/finance/investments.ts) calcula 20.000 de ganancia estimada, antes de impuestos. Solo se muestra. No entra en el saldo ni en el patrimonio.
3. Al registrar el cobro de 219.200, collect_investment crea un ajuste de +200.000 y un ingreso de 19.200 en la categoría incluida Investments. Si se recibe menos que el capital, vuelve lo recibido y no hay ingreso.
4. Si se renueva, renew_investment termina el primer CDT y abre otro con el valor total. Ningún saldo cambia. contributed conserva lo que salió de las cuentas, y toda la ganancia es ingreso cuando se cobra el último.

El CDT también puede pagar los intereses cada mes. payout vale maturity o monthly. En el mensual, estimatePayment calcula 1.595 por mes, 19.140 en total, menos que los 20.000 al vencer porque los intereses pagados no generan más. Los pesos se redondean sin centavos, como hacen los bancos. nominal_rate es opcional: si la persona escribe la tasa nominal de su banco, cada pago es capital × tasa nominal × meses / 12. Si no, sale de la efectiva anual con nominalRate, que equivale a 11,206 % mensual para un 11,8 % efectivo. [record_investment_payout](../insforge/migrations/014_investment_payouts.sql) guarda el valor que confirma la persona como ingreso en la cuenta elegida y el capital sigue en Invertido. Cada pago lleva su número, no puede haber más pagos que meses y undo_investment_payout quita el último. Al vencer, el cobro propone solo el capital. Con pagos registrados no se puede volver a maturity ni acortar el plazo por debajo de ellos.

Cada función cambia el CDT y sus movimientos en una sola operación, con los permisos de la persona. Por eso las [rutas de movimientos](../app/api/transactions/[id]/route.ts) responden TRANSACTION_FROM_INVESTMENT si se intenta editar o eliminar uno de ellos. Un cobro se puede deshacer y una renovación se deshace al eliminar el CDT nuevo. El plazo se guarda en meses y las inversiones no tienen recordatorios.

### Informes y presupuestos

[period.ts](../lib/finance/period.ts) maneja year y month. [transaction-period](../lib/finance/transaction-period.ts) permite sustituir el mes por fechas personalizadas. [GET transactions](../app/api/transactions/route.ts) usa un cursor, una marca de fecha e identificador para pedir la página siguiente. [canLoadMoreTransactions](../lib/finance/transaction-pagination.ts) controla la carga adicional.

La búsqueda libre de [movimientos](../app/api/transactions/route.ts) y [exportación CSV](../app/api/transactions/export/route.ts) consulta solo la descripción. Para buscar por cuenta o categoría, usa sus filtros independientes. Por ejemplo, escribir «Banco» solo encuentra movimientos cuya descripción contiene esa palabra.

El [panel](../app/api/dashboard/route.ts) separa monedas y filtra el análisis por moneda y, opcionalmente, cuenta. El neto es ingreso menos gasto. [dashboard-analytics](../lib/finance/dashboard-analytics.ts) calcula tendencias y comparaciones. [POST budgets](../app/api/budgets/route.ts) exige una moneda de las cuentas y el primer día del mes. La clave de actualización es usuario, categoría, mes y moneda. Con 35 EUR gastados de 100 EUR, el uso es 35 %. Se marca exceso solo al superar 100 EUR. [Presupuestos](../components/finance/budgets-manager.tsx) muestra ese consumo y permite corregir el límite.

Una cuenta con historial o con inversiones no se elimina, se archiva desde [Cuentas](../components/finance/accounts-manager.tsx). Conserva sus movimientos y sigue contando en el saldo total, pero no se ofrece para registros nuevos. [PATCH accounts](../app/api/accounts/[id]/route.ts) exige pausar antes sus gastos recurrentes activos. La moneda no se puede cambiar, y la ruta responde ACCOUNT_CURRENCY_LOCKED si se intenta.

[Recordatorios](../app/api/reminders/route.ts) calculan próximos cobros y umbrales de presupuesto dentro de la aplicación. Para presupuestos usan el mes UTC hasta hoy. [Ajustes](../app/api/reminders/settings/route.ts) y [descartes](../app/api/reminders/[id]/dismiss/route.ts) se guardan por usuario. [crossedBudgetThresholds](../lib/finance/reminders.ts) identifica los avisos.

### Importación, privacidad y análisis

El [formato CSV](../lib/finance/transaction-csv.ts) usa columnas separadas por comas. [Importar](../app/api/transactions/import/route.ts) valida hasta 500 filas, resuelve nombres y revisa duplicados antes de confirmar. [Exportar](../app/api/transactions/export/route.ts) recorre páginas con filtros. El [modo de privacidad](../components/finance/financial-privacy-provider.tsx) oculta cifras en pantalla. Los archivos conservan valores reales. Los PDF se preparan en el navegador con [exportación del panel](../lib/finance/use-dashboard-export.ts) y [de movimientos](../lib/finance/transaction-export.ts). El de movimientos incluye todas las filas que cumplen los filtros, aunque la pantalla muestre solo las primeras. Las categorías incluidas se aceptan por su nombre en inglés o en español. Si una categoría personal usa ese nombre en español, se elige la personal.

[buildDeterministicInsights](../lib/finance/insights.ts) aplica reglas locales. Para análisis opcional, [POST insights](../app/api/insights/route.ts) exige currency además del período, recarga datos y consulta OpenRouter. [buildAiInsightPayload](../lib/finance/ai-insights.ts) selecciona resúmenes sin identificadores ni descripciones. [consume_ai_insight_quota](../insforge/migrations/006_security_remediations.sql) limita a diez solicitudes por usuario y hora.

El primer análisis muestra un aviso, porque los totales salen hacia OpenRouter. La ruta responde AI_NOTICE_REQUIRED hasta que se acepta y pide [proveedores sin retención](../lib/finance/ai-insights.ts). Si el modelo elegido no tiene ninguno, la solicitud falla.

### Datos personales y textos legales

En [Perfil](../components/finance/privacy-controls.tsx) cada persona puede [descargar todos sus datos](../app/api/user/export/route.ts) o [eliminar su cuenta](../app/api/user/me/route.ts). Eliminarla escribe el correo como confirmación, borra todo en una sola operación y no se puede deshacer.

La [política y los términos](../lib/legal/documents.ts) son borradores que necesitan revisión profesional. Permanecen ocultos hasta que [siete variables](../lib/legal/config.ts) tengan valor: LEGAL_VERSION, LEGAL_EFFECTIVE_DATE (con formato 2027-01-31), LEGAL_CONTROLLER, LEGAL_LOCATION (ciudad y departamento), LEGAL_CONTACT_EMAIL, LEGAL_PHONE y LEGAL_DATA_REGIONS. Aplica antes la migración 011. Desde entonces el registro exige aceptarlos y quien ya tenía cuenta los acepta en su siguiente visita. Cambia LEGAL_VERSION para pedir la aceptación de nuevo.

La tarea diaria borra el conteo de análisis con más de 30 días y los recordatorios descartados hace más de 13 meses. No borra cuentas inactivas.

[Analytics](../components/analytics.tsx) cuenta las visitas con Vercel Web Analytics, sin cookies y sin los parámetros de la dirección. Solo se carga en Vercel y necesita que Web Analytics esté activado en el proyecto. La política de datos lo describe.

## Pagos recurrentes

### Fechas e importes

[parseRecurringExpensePayload](../lib/finance/validation.ts) valida cuenta, categoría de gasto, importe positivo, moneda, fecha, frecuencia y zona horaria. Por defecto usa mensual, USD y UTC. El [formulario](../components/finance/recurring-expenses-manager.tsx) toma la zona del navegador. [POST recurrentes](../app/api/recurring-expenses/route.ts) guarda primero la regla y después el importe inicial con effective_from igual a start_date.

[nextRecurringChargeDate](../lib/finance/recurring.ts) calcula la próxima fecha visible. [007](../insforge/migrations/007_finance_multi_currency_transfers.sql) genera fechas desde el inicio cada 7 o 14 días, o cada 1, 3 o 12 meses. Un inicio el 31 de enero de 2026 produce el 28 de febrero y el 31 de marzo. Cada fecha se compara con el día local de la regla.

[PATCH](../app/api/recurring-expenses/[id]/route.ts) guarda cambios de importe desde hoy o una fecha posterior. El cobro usa el último importe vigente en su fecha programada. Si cambia la frecuencia, la nueva vigencia comienza mañana o en el inicio futuro indicado. En altas nuevas, frequency_effective_from tiene por defecto CURRENT_DATE en la base. Un inicio anterior puede quedar recortado por ese límite.

### Cobro paso a paso

1. [vercel.json](../vercel.json) programa GET /api/internal/recurring-expenses/run cada día a las 06:00 UTC. [run](../app/api/internal/recurring-expenses/run/route.ts) acepta también POST y comprueba el secreto en Authorization Bearer o x-cron-token.
2. [applyRecurringForAllUsers](../lib/finance/recurring.ts) usa el cliente administrador. syncRecurringExchangeRates prepara las conversiones con Frankfurter y guarda exchange_rates. Si falla la sincronización, la ejecución devuelve error.
3. [apply_due_recurring_expenses_for_all](../insforge/migrations/005_recurring_expenses_timezone_currency.sql) recorre usuarios con reglas activas y llama a [apply_due_recurring_expenses](../insforge/migrations/007_finance_multi_currency_transfers.sql). La función busca fechas vencidas desde la vigencia de la frecuencia.
4. Para un cobro de 10 USD en una cuenta EUR, una tasa ficticia de 0,90 produce 9 EUR. Se usa la última tasa disponible hasta el día UTC de ejecución. Sin tasa aplicable, la fecha se omite. En la misma moneda se usa 1.
5. La función inserta en recurring_expense_occurrences. La clave única de regla y scheduled_date, junto con ON CONFLICT DO NOTHING, impide repetir un cobro. Solo las filas nuevas producen un expense en transactions con fecha programada y vínculo recurring_occurrence_id.

```mermaid
flowchart TD
A[Agenda de Vercel] -->|Secreto válido| B[run]
B[run] -->|Todos los usuarios| C[Función SQL]
D[Consulta del panel] -->|Usuario actual| C
C[Función SQL] -->|Fecha vencida| E[Ocurrencia]
E[Ocurrencia] -->|Nueva| F[Gasto]
E[Ocurrencia] -->|Ya existe| G[Sin inserción]
```

También se ejecuta applyRecurringForUser al consultar [cuentas](../app/api/accounts/route.ts), [panel](../app/api/dashboard/route.ts), [movimientos](../app/api/transactions/route.ts), [exportación](../app/api/transactions/export/route.ts) y [recurrentes](../app/api/recurring-expenses/route.ts), y al crear o editar reglas. Una consulta puede generar gastos aunque la agenda haya fallado.

## Desarrollo y despliegue

### Entorno local

Usa Node.js 24 y pnpm. El [README raíz](../README.md) reúne la instalación y los comandos de operación. Desde la raíz, instala dependencias y crea .env.local a partir de [.env.example](../.env.example) con valores de un proyecto de desarrollo. Los nombres con NEXT_PUBLIC_ pueden llegar al navegador. Mantén los secretos en el servidor. La configuración de Next.js envía los encabezados de seguridad. [proxy.ts](../proxy.ts) añade a cada página la [política de contenido (CSP)](../lib/content-security-policy.ts) con un valor de un solo uso, y solo se ejecutan los scripts en línea que lo llevan. Si añades un servicio externo al navegador, permítelo en ese archivo.

- [Cliente](../lib/insforge/client.ts) · NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY para el proyecto. SUPABASE_SECRET_KEY para administración. getAppUrl prioriza APP_URL, luego NEXT_PUBLIC_APP_URL y finalmente http://localhost:3000.
- [Agenda](../app/api/internal/recurring-expenses/run/route.ts) · CRON_SECRET o, en su ausencia, RECURRING_CRON_TOKEN. [Conversión](../lib/finance/recurring.ts) · FX_RATE_API_URL opcional, por defecto https://api.frankfurter.dev. Debe responder a /v2/rates como Frankfurter v2. Una moneda sin tipo de cambio no detiene a las demás: se usa el último tipo guardado o el cobro queda pendiente, y la pantalla de recurrentes lo avisa.
- [Análisis](../app/api/insights/route.ts) · OPENROUTER_API_KEY y OPENROUTER_CHAT_MODEL opcional, por defecto openai/gpt-4o.

Instala las dependencias y arranca el servidor. Ejecuta las pruebas y el análisis de código en otra terminal mientras el servidor esté activo.

<!-- commands:local -->
```bash
pnpm install
pnpm dev
pnpm test
pnpm lint
```
<!-- /commands:local -->

Para probar la compilación localmente, detén el servidor de desarrollo y ejecuta estos comandos.

<!-- commands:build -->
```bash
pnpm build
pnpm start
```
<!-- /commands:build -->

El [script de pruebas](../package.json) usa Node con eliminación experimental de tipos de TypeScript. Cubre [sesión](../tests/finance/session-security.test.ts), [períodos](../tests/finance/period.test.ts), [fechas](../tests/finance/transaction-period.test.ts), [paginación](../tests/finance/transaction-pagination.test.ts), [métricas](../tests/finance/dashboard-analytics.test.ts), [recomendaciones](../tests/finance/insights.test.ts), [datos para IA](../tests/finance/ai-insights.test.ts), [fechas locales](../tests/finance/dates.test.ts), [errores traducidos](../tests/finance/api-errors.test.ts), [destino tras el acceso](../tests/finance/safe-next-path.test.ts) y [suma de movimientos](../tests/finance/movements.test.ts). Estos casos prueban lógica aislada.

La [prueba de recorrido](../tests/journey/journey.test.mjs) comprueba el camino completo: registro, cuenta, movimientos, saldo, archivo de cuentas, más de 1.000 filas y aislamiento entre dos personas. Su [lanzador](../tests/journey/run.mjs) crea PostgreSQL, Supabase Auth y PostgREST temporales con Docker, aplica las migraciones, compila Monity y lo elimina todo al terminar. No usa el proyecto de .env.local. Sustituye la compilación de .next, así que ejecuta pnpm build antes de volver a usar pnpm start. [GitHub Actions](../.github/workflows/journey.yml) la ejecuta en cada pull request.

<!-- commands:journey -->
```bash
pnpm test:journey
```
<!-- /commands:journey -->

Google, el correo real, la agenda y la configuración de Supabase requieren las comprobaciones de publicación.

### Migraciones y publicación

1. Comprueba qué scripts ya se aplicaron en Supabase. En un proyecto nuevo, ejecuta los [SQL](../insforge/migrations/) en orden 001 a 014 mediante el editor SQL. En uno existente aplica solo los pendientes, primero en pruebas. [004](../insforge/migrations/004_transactions_pagination_indexes.sql) añade índices para paginar. 005 añade zonas y monedas, 006 seguridad, 007 transferencias y avisos, 008 ajustes, 009 la suma de movimientos y [010](../insforge/migrations/010_security_fixes.sql) refuerza permisos y referencias. [011](../insforge/migrations/011_privacy.sql) añade aceptaciones, eliminación de cuentas y limpieza de registros técnicos. [012](../insforge/migrations/012_text_limits.sql) limita la longitud de los textos nuevos. [013](../insforge/migrations/013_investments.sql) añade las inversiones y se aplica antes de publicar la versión que las usa, porque el panel y los movimientos leen sus columnas. La versión anterior sigue funcionando después de aplicarla. [014](../insforge/migrations/014_investment_payouts.sql) añade los intereses mensuales y se aplica justo después. La aplicación funciona antes y después de aplicar 010 y 012. Sin 011 no se puede eliminar una cuenta y el aviso de IA se muestra cada vez.
2. Antes de publicar, revisa la asignación de moneda de presupuestos antiguos en [007](../insforge/migrations/007_finance_multi_currency_transfers.sql). Usa la primera cuenta del usuario o USD. Los ajustes requieren 008. Los scripts de package.json carecen de una fase automática de migración.
3. Si GitHub está conectado a Vercel, revisa la rama de producción y las variables por entorno en el proyecto. Un cambio enviado a una rama de trabajo puede generar una vista previa. Tras las pruebas y la migración compatible, integra el cambio en la rama configurada para producción. Vercel compila y publica según esa configuración.
4. La publicación manual requiere la herramienta de línea de comandos de Vercel, autenticación y proyecto vinculado. El siguiente comando publica en producción. Comprueba antes el proyecto de destino. La conexión con GitHub, la rama, las variables y el estado de la base publicada dependen de la configuración externa.

<!-- commands:deploy -->
```bash
pnpm run deploy
```
<!-- /commands:deploy -->

### Comprobación de una publicación

Usa una vista previa conectada a un proyecto de Supabase de pruebas. Prepara dos usuarios ficticios y cuentas sin otros movimientos. Registra el resultado de cada comprobación antes de integrar el cambio.

1. **Google.** Entra desde [sign-in](../app/sign-in/page.tsx) y completa el acceso. Debes llegar al panel con un perfil activo. Al cerrar sesión y volver a abrir el panel, debes regresar al acceso.
2. **Aislamiento.** Crea una cuenta con el primer usuario. En otra sesión, comprueba que el segundo usuario no la ve en [cuentas](../app/api/accounts/route.ts). Intenta registrar un movimiento con el identificador de esa cuenta. La [ruta](../app/api/transactions/route.ts) debe rechazarlo y el saldo original debe mantenerse.
3. **Transferencia.** Envía 100 EUR desde una cuenta con 500 EUR a otra con 20 USD e indica 110 USD recibidos. Debe existir una sola fila con tasa 1,1. Los saldos deben quedar en 400 EUR y 130 USD. El gasto, el ingreso y el consumo presupuestario deben mantenerse.
4. **Cobro repetido.** Crea una regla activa con vencimiento de hoy en la zona elegida. El alta puede generar el primer gasto. Invoca [run](../app/api/internal/recurring-expenses/run/route.ts) dos veces en el entorno aislado con el secreto de pruebas. Ambas respuestas deben ser 200 y debe existir una sola ocurrencia y un solo gasto para esa regla y fecha.
5. **Agenda publicada.** Tras la publicación, revisa el dominio y el registro de la llamada de Vercel a las 06:00 UTC antes de abrir el panel. Comprueba el estado HTTP y la hora de ejecución. La visita al panel también puede generar cobros pendientes.

## Diagnóstico

### Google vuelve al inicio

Revisa [start](../app/api/auth/oauth/google/start/route.ts) y [callback](../app/api/auth/oauth/google/callback/route.ts). En Google configura la URL de retorno de Supabase Auth. En Supabase habilita Google y permite el origen de Monity con /api/auth/oauth/google/callback. Comprueba que APP_URL coincida con el dominio de inicio. oauth_callback_invalid indica ausencia de código o verificador. Revisa cookies, cambio de dominio y el plazo de diez minutos. oauth_exchange_failed apunta al intercambio. Para account_inactive o profile_sync_failed comprueba [estado y permisos](../lib/insforge/session-policy.ts).

### El saldo difiere

Compara initial_balance y las filas de transactions para la cuenta, incluyendo transfer_account_id. Revisa fechas futuras, ajustes, moneda, cuentas inactivas y filtros. Contrasta [accounts](../app/api/accounts/route.ts) con [dashboard](../app/api/dashboard/route.ts). Ambos leen movimientos sin paginación explícita. Si hay mucho historial, comprueba la cantidad de filas devueltas frente al límite de la API de Supabase. Un resumen mensual y un saldo acumulado responden a preguntas distintas.

### Falta un gasto recurrente

1. En Vercel comprueba que la agenda de producción haya llamado a [run](../app/api/internal/recurring-expenses/run/route.ts) a las 06 UTC. Un 401 apunta al secreto, un 503 al cliente administrador y un 500 a la generación. Revisa los permisos de servicio de [006](../insforge/migrations/006_security_remediations.sql).
2. Un 200 informa execution_time y processed_users, el número de usuarios procesados. failed_users cuenta los que fallaron sin detener al resto (desde la migración 010) y failed_rates los pares de monedas sin respuesta. Comprueba el registro de la tarea antes de abrir el panel, porque esa visita también genera movimientos.
3. En una base de pruebas, prepara una regla activa que venza hoy. Comprueba zona, start_date, frequency_effective_from, historial de importes y tasa. Busca la fecha en recurring_expense_occurrences y su gasto en transactions. Repite la ejecución y confirma una sola pareja de filas.
4. Si se borró la transacción, [003](../insforge/migrations/003_recurring_expenses.sql) permite que transaction_id quede vacío. La ocurrencia existente sigue bloqueando otra inserción. Si falta el importe inicial, revisa el error de la segunda escritura en [POST](../app/api/recurring-expenses/route.ts).

### Errores y eventos de seguridad

Cuando algo falla en el servidor, la respuesta lleva un código y un mensaje general. El detalle queda en el registro de Vercel como una línea JSON escrita por [security-log](../lib/security-log.ts), sin correos, importes ni identificadores de personas. Busca el campo event: api_error, login_failed, account_inactive, captcha_failed, request_refused, password_changed, account_deleted o recurring_job_failed. Conviene crear una alerta para recurring_job_failed.

Cada pull request ejecuta [revisiones de seguridad](../.github/workflows/security.yml): lint, avisos en dependencias de producción y CodeQL. Si aparece un aviso nuevo sin solución publicada, la revisión fallará hasta que exista o se decida qué hacer.

## Guía sin conexión

Abre [html/index.html](html/index.html) directamente en el navegador. El texto, buscador y diagramas funcionan sin red. Los enlaces al código requieren conservar la estructura del repositorio. Edita este Markdown para cambiar el contenido y [commands.md](commands.md) para cambiar los comandos compartidos. Desde la raíz, ejecuta el primer paso si cambian las migraciones y revisa el esquema. Después genera la guía y comprueba el resultado.

<!-- commands:docs -->
```bash
node docs/schema.mjs
node docs/generate.mjs
node docs/check.mjs
```
<!-- /commands:docs -->

La [verificación](check.mjs) reconstruye el esquema, los bloques de comandos y el HTML en una copia temporal. Compara los resultados con ambos README y la guía, y comprueba enlaces locales, anclas y nombres de scripts. [GitHub Actions](../.github/workflows/documentation.yml) ejecuta la misma comprobación en cada envío, solicitud de integración o ejecución manual.

El [generador](generate.mjs) usa solo Node. Comprueba rutas y anclas, crea el índice desde los títulos y convierte los diagramas Mermaid de este documento en relaciones visibles. Mantén los títulos de segundo nivel únicos, las listas numeradas para recorridos y una relación por línea en los diagramas. El HTML se sobrescribe al regenerar.

El [lector de migraciones](schema.mjs) reconoce los formatos SQL usados por Monity. Si señala una declaración desconocida, revisa el archivo indicado y adapta el lector antes de volver a generar el esquema. Si hay tablas nuevas, añade su posición y migración en [database.mjs](database.mjs).
