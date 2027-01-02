import type { AppLocale } from './config.ts';

type LocalizedText = Record<AppLocale, string>;

const INVALID_CATEGORY: LocalizedText = {
  en: 'That category is not available. Choose another one.',
  es: 'Esa categoría no está disponible. Elige otra.',
};
const INVALID_ACCOUNT: LocalizedText = {
  en: 'That account is not available. Choose another one.',
  es: 'Esa cuenta no está disponible. Elige otra.',
};
const INVALID_REMINDER_SETTINGS: LocalizedText = {
  en: 'Those reminder settings are not valid. Check them and try again.',
  es: 'Esa configuración de recordatorios no es válida. Revísala e inténtalo de nuevo.',
};
const AI_UNAVAILABLE: LocalizedText = {
  en: 'Deeper analysis is not available right now. The recommendations from Monity are still visible.',
  es: 'El análisis más profundo no está disponible ahora. Las recomendaciones de Monity siguen visibles.',
};
const WRONG_CREDENTIALS: LocalizedText = {
  en: 'The email or password is incorrect.',
  es: 'El correo o la contraseña no son correctos.',
};
const EMAIL_IN_USE: LocalizedText = {
  en: 'An account with this email already exists. Sign in instead.',
  es: 'Ya existe una cuenta con este correo. Inicia sesión.',
};
const TOO_MANY_ATTEMPTS: LocalizedText = {
  en: 'Too many attempts. Wait a minute and try again.',
  es: 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.',
};
const PROFILE_NOT_READY: LocalizedText = {
  en: 'We could not prepare your profile. Try again in a moment.',
  es: 'No pudimos preparar tu perfil. Inténtalo de nuevo en un momento.',
};
const GOOGLE_FAILED: LocalizedText = {
  en: 'Google sign-in could not be completed. Try again.',
  es: 'No se pudo completar el acceso con Google. Inténtalo de nuevo.',
};

/** Errors the person can act on. Codes left out, such as *_READ_FAILED, use the screen's own message. */
export const API_ERROR_TEXT: Record<string, LocalizedText> = {
  NETWORK_ERROR: {
    en: 'We could not reach Monity. Check your connection and try again.',
    es: 'No pudimos conectar con Monity. Revisa tu conexión e inténtalo de nuevo.',
  },
  UNAUTHENTICATED: {
    en: 'Your session ended. Sign in again to continue.',
    es: 'Tu sesión terminó. Inicia sesión de nuevo para continuar.',
  },
  ACCOUNT_INACTIVE: { en: 'This account is inactive.', es: 'Esta cuenta está inactiva.' },
  PROFILE_SYNC_FAILED: PROFILE_NOT_READY,

  ACCOUNT_NOT_FOUND: { en: 'This account no longer exists.', es: 'Esta cuenta ya no existe.' },
  BUDGET_NOT_FOUND: { en: 'This budget no longer exists.', es: 'Este presupuesto ya no existe.' },
  CATEGORY_NOT_FOUND: { en: 'This category no longer exists.', es: 'Esta categoría ya no existe.' },
  RECURRING_NOT_FOUND: { en: 'This recurring expense no longer exists.', es: 'Este gasto recurrente ya no existe.' },
  TRANSACTION_NOT_FOUND: { en: 'This transaction no longer exists.', es: 'Esta transacción ya no existe.' },

  ACCOUNT_DELETE_BLOCKED: {
    en: 'This account has transactions, recurring expenses or investments. Archive it to keep your history.',
    es: 'Esta cuenta tiene transacciones, gastos recurrentes o inversiones. Archívala para conservar tu historial.',
  },
  ACCOUNT_HAS_ACTIVE_RECURRING: {
    en: 'This account still pays recurring expenses. Pause them or move them to another account first.',
    es: 'Esta cuenta todavía paga gastos recurrentes. Páusalos o pásalos a otra cuenta primero.',
  },
  INVALID_ID: {
    en: 'That item is not available. Reload the page and try again.',
    es: 'Ese elemento no está disponible. Recarga la página e inténtalo de nuevo.',
  },
  PASSWORD_LENGTH: {
    en: 'The password must have between 8 and 72 characters.',
    es: 'La contraseña debe tener entre 8 y 72 caracteres.',
  },
  WRONG_CURRENT_PASSWORD: {
    en: 'The current password is not correct.',
    es: 'La contraseña actual no es correcta.',
  },
  same_password: {
    en: 'The new password must be different from the current one.',
    es: 'La contraseña nueva debe ser distinta de la actual.',
  },
  EMAIL_DELIVERY_DISABLED: {
    en: 'Monity does not send emails yet. Continue with Google.',
    es: 'Monity todavía no envía correos. Continúa con Google.',
  },
  CAPTCHA_FAILED: {
    en: 'We could not verify that you are a person. Try again.',
    es: 'No pudimos comprobar que eres una persona. Inténtalo de nuevo.',
  },
  LEGAL_ACCEPTANCE_REQUIRED: {
    en: 'Accept the terms and the privacy policy to continue. Reload the page if you do not see them.',
    es: 'Acepta los términos y la política de datos para continuar. Recarga la página si no los ves.',
  },
  LEGAL_VERSION_CHANGED: {
    en: 'The legal texts changed. Reload the page and read them again.',
    es: 'Los textos legales cambiaron. Recarga la página y léelos de nuevo.',
  },
  CONFIRMATION_MISMATCH: {
    en: 'The email does not match the one of this account.',
    es: 'El correo no coincide con el de esta cuenta.',
  },
  ACCOUNT_CURRENCY_LOCKED: {
    en: 'The currency of an account cannot be changed. Create another account with the new currency.',
    es: 'La moneda de una cuenta no se puede cambiar. Crea otra cuenta con la moneda nueva.',
  },
  ACCOUNT_ARCHIVED: {
    en: 'The account of this recurring expense is archived. Restore it or choose another account.',
    es: 'La cuenta de este gasto recurrente está archivada. Restáurala o elige otra cuenta.',
  },
  CATEGORY_DELETE_BLOCKED: {
    en: 'This category is used by transactions, budgets or recurring expenses. Change or delete them first.',
    es: 'Esta categoría se usa en transacciones, presupuestos o gastos recurrentes. Cámbialos o elimínalos primero.',
  },
  RECURRING_DELETE_BLOCKED: {
    en: 'This recurring expense already created transactions. Pause it to keep your history.',
    es: 'Este gasto recurrente ya generó transacciones. Páusalo para conservar tu historial.',
  },

  INVESTMENT_NOT_FOUND: { en: 'This CDT no longer exists.', es: 'Este CDT ya no existe.' },
  INVESTMENT_STATUS_CHANGED: {
    en: 'This CDT changed in the meantime. Reload the page and try again.',
    es: 'Este CDT cambió mientras tanto. Recarga la página e inténtalo de nuevo.',
  },
  INVESTMENT_RENEWED: {
    en: 'This CDT was renewed. Delete the new one first.',
    es: 'Este CDT se renovó. Elimina primero el nuevo.',
  },
  INVALID_CLOSING_DATE: {
    en: 'The date cannot be before the CDT was opened.',
    es: 'La fecha no puede ser anterior a la apertura del CDT.',
  },
  INVESTMENT_HAS_PAYOUTS: {
    en: 'The monthly payments you recorded do not allow this change. Undo them first.',
    es: 'Los pagos mensuales que registraste no permiten este cambio. Deshazlos primero.',
  },
  INVESTMENT_NO_PAYOUT_DUE: {
    en: 'This CDT has no monthly payment left to record.',
    es: 'Este CDT no tiene más pagos mensuales por registrar.',
  },
  TRANSACTION_FROM_INVESTMENT: {
    en: 'This transaction belongs to a CDT. Change it in Investments.',
    es: 'Este movimiento es de un CDT. Cámbialo en Inversiones.',
  },

  INVALID_ACCOUNT,
  INVALID_ACCOUNT_SCOPE: INVALID_ACCOUNT,
  INVALID_TRANSFER_ACCOUNT: {
    en: 'That destination account is not available. Choose another one.',
    es: 'Esa cuenta de destino no está disponible. Elige otra.',
  },
  TRANSFER_AMOUNT_MISMATCH: {
    en: 'Both accounts use the same currency, so the sent and received amounts must match.',
    es: 'Ambas cuentas usan la misma moneda, así que el monto enviado y el recibido deben ser iguales.',
  },
  INVALID_CATEGORY,
  INVALID_REFERENCE: {
    en: 'That account or category is not available. Choose another one.',
    es: 'Esa cuenta o categoría no está disponible. Elige otra.',
  },
  INVALID_CURRENCY: {
    en: 'Use a currency from one of your accounts.',
    es: 'Usa la moneda de una de tus cuentas.',
  },
  INVALID_CURRENCY_SCOPE: {
    en: 'None of your accounts use that currency. Choose another one.',
    es: 'Ninguna de tus cuentas usa esa moneda. Elige otra.',
  },
  INVALID_FILTER: { en: 'One of the filters is not valid.', es: 'Uno de los filtros no es válido.' },
  INVALID_START_DATE: {
    en: 'The start date cannot be moved to the past.',
    es: 'La fecha de inicio no se puede mover al pasado.',
  },
  INVALID_EFFECTIVE_DATE: {
    en: 'The new amount must start today or later.',
    es: 'El nuevo monto debe aplicarse desde hoy o una fecha posterior.',
  },
  EXCHANGE_RATE_UNAVAILABLE: {
    en: 'The exchange rate is not available right now. Try again later or use the account currency.',
    es: 'La tasa de cambio no está disponible ahora. Inténtalo más tarde o usa la moneda de la cuenta.',
  },
  INVALID_REMINDER_SETTINGS,
  INVALID_REMINDER: INVALID_REMINDER_SETTINGS,

  AI_ANALYSIS_FAILED: AI_UNAVAILABLE,
  AI_NOT_CONFIGURED: AI_UNAVAILABLE,
  AI_QUOTA_UNAVAILABLE: AI_UNAVAILABLE,

  CSV_DUPLICATE_SCAN_TOO_LARGE: {
    en: 'This file covers too many transactions. Split it into shorter date ranges.',
    es: 'Este archivo abarca demasiadas transacciones. Divídelo en rangos de fechas más cortos.',
  },
  CSV_HAS_INVALID_ROWS: {
    en: 'Correct every row with errors before importing.',
    es: 'Corrige todas las filas con errores antes de importar.',
  },
  CSV_NO_NEW_ROWS: {
    en: 'Every transaction in this file is already in Monity.',
    es: 'Todas las transacciones de este archivo ya están en Monity.',
  },
  CSV_ROW_LIMIT_EXCEEDED: {
    en: 'This file has too many rows. Split it into smaller files.',
    es: 'Este archivo tiene demasiadas filas. Divídelo en archivos más pequeños.',
  },
  EMPTY_CSV_IMPORT: { en: 'This file has no transactions.', es: 'Este archivo no contiene transacciones.' },
  INVALID_CSV_FORMAT: {
    en: 'This file does not follow the Monity template. Download the template and copy your data into it.',
    es: 'Este archivo no sigue la plantilla de Monity. Descarga la plantilla y copia tus datos en ella.',
  },
  INVALID_CSV_IMPORT: {
    en: 'Choose a CSV file that uses the Monity template and is not too large.',
    es: 'Elige un archivo CSV que use la plantilla de Monity y no sea demasiado grande.',
  },

  // Supabase Auth codes, passed through by the sign-in routes.
  invalid_credentials: WRONG_CREDENTIALS,
  INVALID_CREDENTIALS: WRONG_CREDENTIALS,
  user_already_exists: EMAIL_IN_USE,
  email_exists: EMAIL_IN_USE,
  email_not_confirmed: {
    en: 'Confirm your email before signing in.',
    es: 'Confirma tu correo antes de iniciar sesión.',
  },
  email_address_invalid: { en: 'Enter a valid email address.', es: 'Escribe un correo válido.' },
  weak_password: {
    en: 'Choose a stronger password, with at least 8 characters.',
    es: 'Elige una contraseña más segura, de al menos 8 caracteres.',
  },
  signup_disabled: {
    en: 'New accounts are not being accepted right now.',
    es: 'Por ahora no se aceptan cuentas nuevas.',
  },
  otp_expired: {
    en: 'The code is incorrect or has expired. Check it or request a new one.',
    es: 'El código no es correcto o ya venció. Revísalo o pide uno nuevo.',
  },
  over_email_send_rate_limit: {
    en: 'We just sent you an email. Wait a minute before asking for another code.',
    es: 'Acabamos de enviarte un correo. Espera un minuto antes de pedir otro código.',
  },
  over_request_rate_limit: TOO_MANY_ATTEMPTS,

  // Codes the Google callback adds to /sign-in?error=…
  access_denied: { en: 'You cancelled Google sign-in.', es: 'Cancelaste el acceso con Google.' },
  oauth_callback_invalid: GOOGLE_FAILED,
  oauth_exchange_failed: GOOGLE_FAILED,
  account_inactive: { en: 'This account is inactive.', es: 'Esta cuenta está inactiva.' },
  profile_sync_failed: PROFILE_NOT_READY,
};

const INVALID_FORM: LocalizedText = {
  en: 'Some of the data is not valid. Check the form and try again.',
  es: 'Algunos datos no son válidos. Revisa el formulario e inténtalo de nuevo.',
};
const AMOUNT_ABOVE_ZERO: LocalizedText = {
  en: 'The amount must be greater than 0.',
  es: 'El monto debe ser mayor que 0.',
};

/** VALIDATION_ERROR covers many cases, so these are told apart by the server's message. */
export const VALIDATION_ERROR_TEXT: Record<string, LocalizedText> = {
  'Invalid payload.': INVALID_FORM,
  'The name is too long.': { en: 'Use a name of up to 120 characters.', es: 'Usa un nombre de hasta 120 caracteres.' },
  'The description is too long.': {
    en: 'Use a description of up to 500 characters.',
    es: 'Usa una descripción de hasta 500 caracteres.',
  },
  'At least one field is required for update.': { en: 'There are no changes to save.', es: 'No hay cambios por guardar.' },
  'Account name is required.': { en: 'Enter a name for the account.', es: 'Escribe un nombre para la cuenta.' },
  'Invalid account type.': { en: 'Choose an account type.', es: 'Elige un tipo de cuenta.' },
  'Invalid active status.': INVALID_FORM,
  'Invalid currency.': {
    en: 'Use a 3-letter currency code, such as USD.',
    es: 'Usa un código de moneda de 3 letras, como COP.',
  },
  'Invalid recurring currency.': {
    en: 'Use a 3-letter currency code, such as USD.',
    es: 'Usa un código de moneda de 3 letras, como COP.',
  },
  'A valid budget currency is required.': { en: 'Choose a currency for the budget.', es: 'Elige una moneda para el presupuesto.' },
  'Invalid initial balance.': { en: 'Enter a valid opening balance.', es: 'Escribe un saldo inicial válido.' },
  'Category name is required.': { en: 'Enter a name for the category.', es: 'Escribe un nombre para la categoría.' },
  'Invalid category type.': { en: 'Choose income or expense.', es: 'Elige ingreso o gasto.' },
  'Category is required.': { en: 'Choose a category.', es: 'Elige una categoría.' },
  'Associated category is required.': { en: 'Choose a category.', es: 'Elige una categoría.' },
  'Associated account is required.': { en: 'Choose an account.', es: 'Elige una cuenta.' },
  'Amount must be greater than 0.': AMOUNT_ABOVE_ZERO,
  'Invalid transaction amount.': AMOUNT_ABOVE_ZERO,
  'Budget limit must be greater than 0.': {
    en: 'The limit must be greater than 0.',
    es: 'El límite debe ser mayor que 0.',
  },
  'Destination amount must be greater than 0.': {
    en: 'The received amount must be greater than 0.',
    es: 'El monto recibido debe ser mayor que 0.',
  },
  'Choose a different destination account.': {
    en: 'Choose a destination account other than the source.',
    es: 'Elige una cuenta de destino distinta de la de origen.',
  },
  'Income and expenses cannot include transfer fields.': INVALID_FORM,
  'Transfers cannot have a category.': INVALID_FORM,
  'A balance adjustment requires a reason and no category or transfer fields.': {
    en: 'Describe the reason for the balance adjustment.',
    es: 'Escribe el motivo del ajuste de saldo.',
  },
  'Invalid transaction type.': { en: 'Choose a transaction type.', es: 'Elige un tipo de transacción.' },
  'Invalid transaction date.': { en: 'Choose a valid date.', es: 'Elige una fecha válida.' },
  'The amount is too large.': { en: 'The amount is too large.', es: 'El monto es demasiado grande.' },
  'The rate must be between 0 and 100.': {
    en: 'Enter a rate between 0 and 100.',
    es: 'Escribe una tasa entre 0 y 100.',
  },
  'Invalid term.': { en: 'Choose a term.', es: 'Elige un plazo.' },
  'Invalid start date.': { en: 'Choose a valid start date.', es: 'Elige una fecha de inicio válida.' },
  'Invalid amount effective date.': {
    en: 'Choose a valid date for the new amount.',
    es: 'Elige una fecha válida para el nuevo monto.',
  },
  'Invalid recurring frequency.': { en: 'Choose how often it repeats.', es: 'Elige cada cuánto se repite.' },
  'Invalid recurring timezone.': { en: 'Choose a valid time zone.', es: 'Elige una zona horaria válida.' },
  'Recurring expense name is required.': {
    en: 'Enter a name for the recurring expense.',
    es: 'Escribe un nombre para el gasto recurrente.',
  },
  'periodMonth must be the first day of month (YYYY-MM-01).': { en: 'Choose a valid month.', es: 'Elige un mes válido.' },
  'displayName is required and must be 1-80 characters.': {
    en: 'Your name must have between 1 and 80 characters.',
    es: 'Tu nombre debe tener entre 1 y 80 caracteres.',
  },
  'Email and password are required.': {
    en: 'Enter your email and password.',
    es: 'Escribe tu correo y tu contraseña.',
  },
  'Email and verification code are required.': {
    en: 'Enter your email and the code.',
    es: 'Escribe tu correo y el código.',
  },
  'Email is required.': { en: 'Enter your email.', es: 'Escribe tu correo.' },
};

type ApiErrorLike = { code?: string | null; message?: string };

/** Never shows the server's raw English text: unknown errors use the screen's own fallback. */
export function apiErrorText(error: unknown, locale: AppLocale, fallback: string) {
  if (!error || typeof error !== 'object') return fallback;
  const { code, message } = error as ApiErrorLike;
  if (!code) return fallback;
  if (code === 'VALIDATION_ERROR') return (VALIDATION_ERROR_TEXT[message ?? ''] ?? INVALID_FORM)[locale];
  return API_ERROR_TEXT[code]?.[locale] ?? fallback;
}
