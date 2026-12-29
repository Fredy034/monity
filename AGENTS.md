---
description: Instrucciones de desarrollo y mantenimiento de Monity
globs: "*"
alwaysApply: true
---

# Monity

Estas instrucciones se aplican a todo el repositorio. Antes de modificar código, revisa el contexto del cambio en el [README raíz](README.md) y la [guía del propietario](docs/README.md). Usa el código, las migraciones y la configuración como fuentes para comprobar el comportamiento.

## Aplicación y servicios

- Usa pnpm y los scripts de `package.json`. Monity usa Next.js 16 con App Router, React 19, TypeScript estricto y Tailwind CSS 4 con `@tailwindcss/postcss`. Las páginas están en `app/`, las rutas de servidor en `app/api/`, los componentes en `components/` y las reglas financieras en `lib/finance/`.
- Supabase proporciona PostgreSQL y Auth. Los nombres `lib/insforge/`, `insforge/migrations/` y `createServerInsForgeClient` son heredados. El adaptador en `lib/insforge/client.ts` usa `@supabase/supabase-js`. Conserva sus interfaces para los consumidores existentes. No instales el SDK de InsForge ni inicialices otra aplicación.
- Para cambios de integración, contrasta el código y la versión instalada con la documentación oficial de [Supabase](https://supabase.com/docs) o [Vercel](https://vercel.com/docs) según corresponda.
- Para solicitudes de usuarios, utiliza `getApiSessionContext` de `lib/insforge/route-session.ts` y el cliente con la sesión del usuario. Mantén la comprobación de perfil activo, los filtros por propietario, la validación de referencias y las políticas de seguridad por fila (RLS). Revisa `lib/insforge/session.ts` y `cookies.ts` al modificar la renovación o el cierre de sesión.
- Configura `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` según `.env.example`. Reserva `createAdminInsForgeClient` y `SUPABASE_SECRET_KEY` para operaciones privilegiadas del servidor. Mantén también `CRON_SECRET`, `RECURRING_CRON_TOKEN` y `OPENROUTER_API_KEY` en el servidor. Usa datos ficticios en ejemplos y evita incluir secretos o datos personales en archivos y registros.
- Para Google OAuth comprueba la URL de retorno de Supabase en Google y la ruta `/api/auth/oauth/google/callback` autorizada en Supabase. `getAppUrl` prioriza `APP_URL`, luego `NEXT_PUBLIC_APP_URL` y finalmente `http://localhost:3000`. La verificación por correo usa el código de la plantilla de alta de Supabase.
- Vercel aloja Next.js. `vercel.json` programa `GET /api/internal/recurring-expenses/run` a las 06:00 UTC. La ruta valida `CRON_SECRET` o, en su ausencia, `RECURRING_CRON_TOKEN`. Revisa también `lib/finance/recurring.ts` y las consultas que generan gastos pendientes. Las conversiones usan Frankfurter por defecto y el análisis opcional usa OpenRouter.
- Para cambios de esquema añade una migración SQL numerada en `insforge/migrations/`. Revisa su compatibilidad con datos existentes, restricciones, permisos y RLS. Aplica migraciones remotas o publica en producción solo cuando la tarea lo autorice. `pnpm run deploy` ejecuta `vercel deploy --prod`.

## Revisión obligatoria antes de cerrar cada cambio

1. **Revisa ambos README en cada tarea que modifique el repositorio.** Contrasta el cambio con `README.md` y `docs/README.md`. Actualiza en la misma entrega todas las secciones afectadas, incluidos comandos, variables, rutas, ejemplos, migraciones, diagramas, configuración externa y comportamiento. Si ambos siguen siendo correctos, evita cambios de texto innecesarios.
2. **Verifica los ejemplos afectados.** Comprueba comandos y dependencias contra `package.json` y el archivo de bloqueo. Contrasta métodos, parámetros, cuerpos y respuestas con `app/api/` y los validadores de `lib/finance/`. Comprueba las variables contra sus usos y `.env.example`, la agenda contra `vercel.json` y las claves y columnas contra todas las migraciones en orden. Ejecuta los ejemplos seguros en local o en pruebas cuando sea posible. No uses producción para probar ejemplos.
3. **Regenera el esquema cuando cambien las migraciones.** Desde la raíz ejecuta `node docs/schema.mjs`. Revisa el bloque Mermaid actualizado en `docs/README.md` contra el SQL. Si cambia el conjunto de tablas, ajusta las posiciones y los enlaces de migración en `docs/database.mjs`.
4. **Regenera la guía HTML** con `node docs/generate.mjs` si cambia `docs/README.md`, el esquema, los generadores o las rutas enlazadas. Edita los comandos compartidos en `docs/commands.md` y regenera ambos README con el mismo comando. Incluye el resultado en `docs/html/index.html`. Ejecuta `node docs/check.mjs` para comprobar la documentación en una copia temporal, como en GitHub Actions. Abre la guía localmente sin conexión. Si cambian los diagramas o la interfaz, verifica las interacciones afectadas en tamaño móvil y de escritorio.
5. **Comprueba el cambio.** Ejecuta las verificaciones pertinentes de `pnpm test`, `pnpm lint` y `pnpm build` según el alcance. Revisa el diff final y comunica qué comprobaste, qué documentos actualizaste y qué quedó pendiente. Distingue el comportamiento implementado de la configuración externa que no hayas podido verificar.
