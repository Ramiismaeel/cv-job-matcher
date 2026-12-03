/**
 * All German UI strings. Add a sibling file (e.g. `en.ts`) with the same shape
 * to support another language; `Messages` keeps them in sync at compile time.
 */
export const de = {
  app: {
    name: "Bewerbungsassistent",
    tagline: "Lebenslauf hochladen, passende Stellen finden, Anschreiben erstellen.",
  },
  nav: {
    candidates: "Kandidaten",
    newCandidate: "Neuer Kandidat",
  },
  common: {
    loading: "Wird geladen …",
    save: "Speichern",
    cancel: "Abbrechen",
    delete: "Löschen",
    back: "Zurück",
    retry: "Erneut versuchen",
    error: "Etwas ist schiefgelaufen.",
    notFound: "Nicht gefunden.",
  },
  login: {
    title: "Bitte melden Sie sich an.",
    username: "Benutzername",
    password: "Passwort",
    submit: "Anmelden",
    submitting: "Anmeldung läuft …",
    logout: "Abmelden",
    errors: {
      missingFields: "Bitte Benutzername und Passwort eingeben.",
      invalidCredentials: "Benutzername oder Passwort ist falsch.",
      tooManyAttempts:
        "Zu viele fehlgeschlagene Anmeldeversuche. Bitte versuchen Sie es in 15 Minuten erneut.",
    },
  },
  home: {
    title: "Kandidaten",
    empty: "Noch keine Kandidaten. Laden Sie einen Lebenslauf hoch, um zu beginnen.",
  },
} as const;

type Widen<T> = T extends string ? string : { readonly [K in keyof T]: Widen<T[K]> };
export type Messages = Widen<typeof de>;
