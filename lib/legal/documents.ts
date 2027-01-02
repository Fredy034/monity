import type { AppLocale } from '@/lib/i18n/config';

import type { LegalConfig } from './config';

// BORRADOR. Estos textos necesitan la revisión de un profesional jurídico antes de publicarse.
// DRAFT. These texts need the review of a legal professional before they are published.

export type LegalDocument = { title: string; sections: Array<{ heading: string; paragraphs: string[] }> };
export type LegalDocumentName = 'privacy' | 'terms';

export function getLegalDocument(name: LegalDocumentName, locale: AppLocale, config: LegalConfig): LegalDocument {
  const { controller, location, contactEmail, phone, dataRegions } = config;
  const effectiveDate = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(config.effectiveDate),
  );

  const captcha = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    ? {
        es: ' Cloudflare comprueba en el registro que eres una persona y recibe datos técnicos de tu navegador.',
        en: ' Cloudflare checks at sign-up that you are a person and receives technical data from your browser.',
      }
    : { es: '', en: '' };

  const documents: Record<AppLocale, Record<LegalDocumentName, LegalDocument>> = {
    es: {
      privacy: {
        title: 'Política de tratamiento de datos personales',
        sections: [
          {
            heading: 'Quién es responsable',
            paragraphs: [
              `${controller} es responsable del tratamiento de los datos que guardas en Monity y atiende directamente las consultas, solicitudes y reclamos.`,
              `Domicilio: ${location}, Colombia. Correo: ${contactEmail}. Teléfono: ${phone}.`,
            ],
          },
          {
            heading: 'Qué datos se tratan',
            paragraphs: [
              'Datos de tu cuenta: correo, nombre y, si entras con Google, la foto de tu perfil. La contraseña la guarda el servicio de acceso de forma cifrada irreversible y Monity no puede leerla.',
              'Datos financieros que tú escribes o importas: cuentas, saldos, movimientos, categorías, presupuestos, gastos recurrentes, inversiones y recordatorios. Monity no se conecta a tu banco ni pide números de tarjeta.',
              'Datos técnicos: fecha del último acceso, textos que aceptaste, número de análisis con IA por hora y los registros que generan los proveedores de alojamiento, como la dirección IP.',
              'Medición de visitas: página visitada, página desde la que llegas, fecha, ubicación aproximada, navegador, sistema y tipo de dispositivo. No incluye tu correo, tus finanzas ni lo que escribes.',
              'No escribas en las descripciones datos sensibles, como los de salud, ni datos de otras personas. No son necesarios para usar Monity.',
            ],
          },
          {
            heading: 'Para qué se usan',
            paragraphs: [
              'Para crear tu cuenta, mostrarte tus finanzas, generar los gastos recurrentes que programas, proteger el servicio y responder tus solicitudes. No se venden, no se usan para publicidad.',
              'Vercel Web Analytics cuenta las visitas a cada página para saber cómo se usa Monity. Muestra solo totales, no usa cookies, no te sigue en otros sitios y descarta a las 24 horas el código con el que distingue una visita.',
              'El tratamiento se basa en la autorización que das al crear la cuenta. Puedes retirarla cuando quieras eliminando tu cuenta.',
            ],
          },
          {
            heading: 'Análisis con inteligencia artificial',
            paragraphs: [
              'Es opcional y solo ocurre cuando lo pides. Se envían a OpenRouter y al proveedor del modelo totales del periodo: ingresos, gastos, moneda y presupuestos, con categorías numeradas. No se envían tu nombre, tu correo, las descripciones ni los nombres de cuentas y categorías.',
              'Monity pide a OpenRouter que use solo proveedores que no conserven la solicitud ni la usen para entrenar modelos.',
            ],
          },
          {
            heading: 'Quién más interviene y dónde',
            paragraphs: [
              `Supabase guarda la base de datos y gestiona el acceso. Vercel aloja la aplicación y cuenta las visitas. Google interviene si eliges entrar con tu cuenta de Google. OpenRouter y el proveedor del modelo intervienen si pides un análisis con IA. El servicio de tipos de cambio solo recibe códigos de moneda.${captcha.es}`,
              `Estos proveedores tratan datos fuera de Colombia. Ubicaciones: ${dataRegions}.`,
            ],
          },
          {
            heading: 'Cuánto tiempo se conservan',
            paragraphs: [
              'Los datos de tu cuenta y tus finanzas se conservan mientras la cuenta exista. Al eliminarla se borran de la base de datos en ese momento. Las copias de seguridad del proveedor pueden conservarlos hasta que se reemplacen.',
              'El conteo de análisis con IA se borra a los 30 días y los recordatorios descartados a los 13 meses.',
            ],
          },
          {
            heading: 'Tus derechos',
            paragraphs: [
              'Puedes conocer, actualizar, corregir y eliminar tus datos, pedir prueba de tu autorización, saber cómo se han usado y revocar la autorización. En Perfil puedes descargar todos tus datos y eliminar tu cuenta sin pedir permiso.',
              `También puedes escribir a ${contactEmail}. Las consultas se responden en un máximo de diez días hábiles y los reclamos en un máximo de quince días hábiles, con las prórrogas que permite la ley.`,
              'Si no quedas conforme, puedes presentar una queja ante la Superintendencia de Industria y Comercio de Colombia, después de haber acudido primero a Monity.',
            ],
          },
          {
            heading: 'Cookies y almacenamiento en tu dispositivo',
            paragraphs: [
              'Monity usa solo cookies propias y necesarias: dos mantienen tu sesión, hasta 30 días, y una temporal de diez minutos protege el acceso con Google. Otra recuerda durante un año el idioma, solo si lo eliges.',
              'El navegador guarda también preferencias de pantalla, como el tema o si ocultas los importes, y tu correo mientras verificas la cuenta. No hay cookies de publicidad ni de analítica.',
            ],
          },
          {
            heading: 'Seguridad y edad',
            paragraphs: [
              'La conexión va cifrada y las reglas de la base impiden que una cuenta lea los datos de otra. Ningún sistema es infalible: si un incidente te afecta, se te informará y se avisará a la autoridad cuando corresponda.',
              'Monity es para mayores de 18 años.',
            ],
          },
          {
            heading: 'Vigencia y cambios',
            paragraphs: [
              `Esta política rige desde el ${effectiveDate}. La base de datos se conserva mientras Monity esté en funcionamiento, y los datos de cada persona, mientras exista su cuenta.`,
              'Si esta política cambia de forma importante, se te pedirá aceptarla de nuevo antes de seguir.',
            ],
          },
        ],
      },
      terms: {
        title: 'Términos de uso',
        sections: [
          {
            heading: 'Quién ofrece Monity',
            paragraphs: [`Monity es un proyecto personal de ${controller}. Contacto: ${contactEmail}.`],
          },
          {
            heading: 'Qué es y qué no es',
            paragraphs: [
              'Monity es una herramienta gratuita para registrar y organizar tus finanzas personales. No es un banco, no mueve dinero y no ofrece asesoría financiera, contable, tributaria ni legal.',
              'Los saldos dependen de lo que registras. Los tipos de cambio son de referencia y pueden diferir de los de tu banco.',
              'Los análisis con IA pueden equivocarse. Compruébalos antes de tomar una decisión.',
            ],
          },
          {
            heading: 'Tu cuenta',
            paragraphs: [
              'Debes ser mayor de 18 años, usar un correo propio y cuidar tu contraseña. Avisa si crees que alguien más entró a tu cuenta.',
              'No intentes entrar a datos de otras personas, interrumpir el servicio ni usarlo para actividades ilegales. Una cuenta que lo haga puede quedar suspendida.',
            ],
          },
          {
            heading: 'Tus datos',
            paragraphs: [
              'Lo que registras es tuyo. Puedes descargarlo y eliminar tu cuenta cuando quieras desde Perfil. La política de tratamiento de datos explica cómo se usa.',
            ],
          },
          {
            heading: 'Disponibilidad y responsabilidad',
            paragraphs: [
              'El servicio puede cambiar, fallar o terminar. Si termina, se avisará con tiempo para que descargues tus datos. Conserva una copia de la información que necesites.',
              'Nada en estos términos limita los derechos que la ley te reconoce como consumidor o como titular de datos.',
            ],
          },
          {
            heading: 'Cambios y ley aplicable',
            paragraphs: [
              'Si los términos cambian de forma importante, se te pedirá aceptarlos de nuevo. Se aplica la ley de Colombia, sin perjuicio de las normas de protección que te correspondan donde vives.',
            ],
          },
        ],
      },
    },
    en: {
      privacy: {
        title: 'Privacy policy',
        sections: [
          {
            heading: 'Who is responsible',
            paragraphs: [
              `${controller} is responsible for the data you keep in Monity and personally answers questions, requests and complaints.`,
              `Location: ${location}, Colombia. Email: ${contactEmail}. Phone: ${phone}.`,
            ],
          },
          {
            heading: 'What data is processed',
            paragraphs: [
              'Account data: email, name and, if you sign in with Google, your profile picture. The sign-in service stores your password as an irreversible hash, and Monity cannot read it.',
              'Financial data that you write or import: accounts, balances, transactions, categories, budgets, recurring expenses, investments and reminders. Monity does not connect to your bank or ask for card numbers.',
              'Technical data: the date of your last sign-in, the texts you accepted, the number of AI analyses per hour, and the logs that hosting providers create, such as the IP address.',
              'Visit measurement: the page visited, the page you come from, the date, the approximate location, the browser, the system and the type of device. It does not include your email, your finances or what you write.',
              'Do not write sensitive data, such as health data, or data about other people in the descriptions. Monity does not need it.',
            ],
          },
          {
            heading: 'What it is used for',
            paragraphs: [
              'To create your account, show you your finances, create the recurring expenses you schedule, protect the service and answer your requests. It is not sold or used for advertising.',
              'Vercel Web Analytics counts the visits to each page to know how Monity is used. It only shows totals, uses no cookies, does not follow you on other sites, and discards after 24 hours the code that tells one visit from another.',
              'The processing is based on the authorization you give when you create the account. You can withdraw it at any time by deleting your account.',
            ],
          },
          {
            heading: 'Analysis with artificial intelligence',
            paragraphs: [
              'It is optional and only happens when you ask for it. Totals of the period are sent to OpenRouter and the model provider: income, expenses, currency and budgets, with numbered categories. Your name, your email, the descriptions and the names of accounts and categories are not sent.',
              'Monity asks OpenRouter to use only providers that do not keep the request or train models with it.',
            ],
          },
          {
            heading: 'Who else takes part, and where',
            paragraphs: [
              `Supabase stores the database and manages sign-in. Vercel hosts the app and counts the visits. Google takes part if you choose to sign in with your Google account. OpenRouter and the model provider take part if you ask for an AI analysis. The exchange rate service only receives currency codes.${captcha.en}`,
              `These providers process data outside Colombia. Locations: ${dataRegions}.`,
            ],
          },
          {
            heading: 'How long it is kept',
            paragraphs: [
              'Your account and financial data are kept while the account exists. When you delete it, they are deleted from the database at that moment. The backups of the provider may keep them until they are replaced.',
              'The count of AI analyses is deleted after 30 days, and dismissed reminders after 13 months.',
            ],
          },
          {
            heading: 'Your rights',
            paragraphs: [
              'You can know, update, correct and delete your data, ask for proof of your authorization, know how it has been used and withdraw the authorization. In Profile you can download all your data and delete your account without asking.',
              `You can also write to ${contactEmail}. Questions are answered within ten business days and complaints within fifteen business days, with the extensions that the law allows.`,
              'If you are not satisfied, you can complain to the Superintendence of Industry and Commerce of Colombia, after contacting Monity first.',
            ],
          },
          {
            heading: 'Cookies and storage on your device',
            paragraphs: [
              'Monity only uses its own necessary cookies: two keep your session, for up to 30 days, and a temporary one of ten minutes protects sign-in with Google. Another one remembers the language for a year, only if you choose it.',
              'The browser also keeps display preferences, such as the theme or whether amounts are hidden, and your email while you verify the account. There are no advertising or analytics cookies.',
            ],
          },
          {
            heading: 'Security and age',
            paragraphs: [
              'The connection is encrypted, and the rules of the database stop one account from reading the data of another. No system is infallible: if an incident affects you, you will be told, and the authority will be notified when required.',
              'Monity is for people over 18.',
            ],
          },
          {
            heading: 'Validity and changes',
            paragraphs: [
              `This policy applies from ${effectiveDate}. The database is kept while Monity is running, and the data of each person, while their account exists.`,
              'If this policy changes in an important way, you will be asked to accept it again before you continue.',
            ],
          },
        ],
      },
      terms: {
        title: 'Terms of use',
        sections: [
          {
            heading: 'Who offers Monity',
            paragraphs: [`Monity is a personal project of ${controller}. Contact: ${contactEmail}.`],
          },
          {
            heading: 'What it is and what it is not',
            paragraphs: [
              'Monity is a free tool to record and organize your personal finances. It is not a bank, it does not move money, and it does not give financial, accounting, tax or legal advice.',
              'Balances depend on what you record. Exchange rates are for reference and may differ from those of your bank.',
              'AI analyses can be wrong. Check them before you make a decision.',
            ],
          },
          {
            heading: 'Your account',
            paragraphs: [
              'You must be over 18, use your own email and take care of your password. Tell us if you think someone else has entered your account.',
              'Do not try to reach the data of other people, interrupt the service or use it for illegal activities. An account that does so may be suspended.',
            ],
          },
          {
            heading: 'Your data',
            paragraphs: [
              'What you record is yours. You can download it and delete your account at any time from Profile. The privacy policy explains how it is used.',
            ],
          },
          {
            heading: 'Availability and liability',
            paragraphs: [
              'The service may change, fail or end. If it ends, you will be told in time to download your data. Keep a copy of the information you need.',
              'Nothing in these terms limits the rights that the law gives you as a consumer or as the owner of your data.',
            ],
          },
          {
            heading: 'Changes and applicable law',
            paragraphs: [
              'If the terms change in an important way, you will be asked to accept them again. The law of Colombia applies, without prejudice to the protection rules of the place where you live.',
            ],
          },
        ],
      },
    },
  };

  return documents[locale][name];
}
