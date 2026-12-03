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
    columns: {
      name: "Name",
      city: "Ort",
      created: "Angelegt",
      runs: "Suchläufe",
      lastRun: "Letzter Suchlauf",
    },
    noRuns: "–",
    open: "Öffnen",
  },
  upload: {
    title: "Neuer Kandidat",
    description:
      "Laden Sie den Lebenslauf als PDF hoch (max. 10 MB). Die Angaben werden automatisch ausgelesen und können anschließend bearbeitet werden.",
    dropzone: "PDF hierher ziehen oder klicken, um eine Datei auszuwählen",
    choose: "Datei auswählen",
    uploading: "Wird hochgeladen … {percent} %",
    extracting: "Lebenslauf wird ausgewertet. Das dauert meist 10–30 Sekunden …",
    errors: {
      type: "Nur PDF-Dateien sind erlaubt.",
      size: "Die Datei ist größer als 10 MB.",
      empty: "Die Datei ist leer.",
      upload: "Der Upload ist fehlgeschlagen. Bitte erneut versuchen.",
      extract: "Der Lebenslauf konnte nicht ausgewertet werden.",
    },
  },
  candidate: {
    title: "Angaben prüfen",
    description:
      "Alle Felder wurden aus dem Lebenslauf übernommen und können bearbeitet werden. Die Suche verwendet diese Angaben.",
    sections: {
      personal: "Persönliche Angaben",
      search: "Suche",
      profile: "Profil",
      profileHint:
        "Fähigkeiten, Sprachen und Kurzprofil fließen in das Matching und die Anschreiben ein.",
    },
    fields: {
      fullName: "Name",
      street: "Straße",
      postalCode: "PLZ",
      city: "Ort",
      email: "E-Mail",
      phone: "Telefon",
      desiredJob: "Gewünschte Stelle",
      suggestions: "Vorschläge aus dem Lebenslauf:",
      applicationsWanted: "Anzahl Bewerbungen",
      searchCity: "Suchort",
      radiusKm: "Umkreis",
      radiusOption: "{km} km",
      threshold: "Mindest-Match in %",
      skills: "Fähigkeiten",
      addSkill: "Fähigkeit hinzufügen",
      removeSkill: "{skill} entfernen",
      languages: "Sprachen",
      languageName: "Sprache",
      languageLevel: "Niveau",
      addLanguage: "Sprache hinzufügen",
      removeLanguage: "Sprache entfernen",
      summary: "Kurzprofil",
    },
    levels: {
      A1: "A1 – Anfänger",
      A2: "A2 – Grundkenntnisse",
      B1: "B1 – Gute Kenntnisse",
      B2: "B2 – Sehr gute Kenntnisse",
      C1: "C1 – Fließend",
      C2: "C2 – Verhandlungssicher",
      NATIVE: "Muttersprache",
    },
    submit: "Suche starten",
    submitting: "Wird gespeichert …",
    errors: {
      invalid: "Bitte prüfen Sie die markierten Felder.",
      save: "Speichern fehlgeschlagen. Bitte erneut versuchen.",
    },
  },
  run: {
    title: "Suchlauf",
    status: {
      QUEUED: "In Warteschlange",
      EXPANDING: "Suchbegriffe werden erstellt",
      FETCHING: "Stellen werden gesucht",
      PREFILTERING: "Stellen werden vorgefiltert",
      ENRICHING: "Stellendetails werden geladen",
      SCORING: "Stellen werden bewertet",
      SELECTING: "Beste Stellen werden ausgewählt",
      WRITING: "Anschreiben werden verfasst",
      REVIEW: "Bereit zur Prüfung",
      PACKAGING: "ZIP wird erstellt",
      DONE: "Fertig",
      FAILED: "Fehlgeschlagen",
      CANCELLED: "Abgebrochen",
    },
  },
} as const;

type Widen<T> = T extends string ? string : { readonly [K in keyof T]: Widen<T[K]> };
export type Messages = Widen<typeof de>;
