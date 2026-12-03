import type { PackageInput } from "@/lib/package/types";

const paragraph =
  "in Ihrer Anzeige suchen Sie eine Entwicklerin, die React-Oberflächen mit TypeScript zuverlässig umsetzt und eng mit Design und Backend zusammenarbeitet. Genau das ist seit vier Jahren mein Arbeitsalltag bei der Beispiel GmbH in Göttingen, wo ich die Kundenoberfläche einer Logistikplattform verantworte und die Ladezeit spürbar gesenkt habe.";

export const sampleInput: PackageInput = {
  candidate: {
    fullName: "Lena Müller-Lüdenscheidt",
    street: "Weender Straße 12",
    postalCode: "37073",
    city: "Göttingen",
    phone: "0551 1234567",
    email: "lena.mueller@example.de",
  },
  params: {
    desiredJob: "Frontend-Entwicklerin",
    searchCity: "Göttingen",
    radiusKm: 50,
    threshold: 70,
  },
  createdAt: new Date("2026-12-03T10:00:00Z"),
  timeZone: "Europe/Berlin",
  rows: [
    {
      position: 1,
      title: "Frontend-Entwickler (m/w/d) React & TypeScript",
      company: "Süßwaren Größe & Söhne GmbH",
      street: "Rohrweg 33",
      postalCode: "37671",
      city: "Höxter, Nordrhein-Westfalen",
      distanceKm: 45.6,
      score: 87,
      applyType: "EMAIL",
      applyUrl: null,
      applyEmail: "bewerbung@suesswaren.example",
      contactPerson: "Frau Dr. Anna Schmidt",
      referenceNumber: "10000-1206302328-S",
      letter: {
        subject:
          "Bewerbung als Frontend-Entwickler (m/w/d) React & TypeScript – Referenznummer 10000-1206302328-S",
        salutation: "Sehr geehrte Frau Dr. Schmidt,",
        paragraphs: [
          paragraph,
          paragraph,
          paragraph,
          "Über die Gelegenheit, Sie in einem persönlichen Gespräch von mir zu überzeugen, freue ich mich sehr.",
        ],
        closing: "Mit freundlichen Grüßen",
        signatureName: "Lena Müller-Lüdenscheidt",
      },
    },
    {
      position: 2,
      title: "Webentwickler:in",
      company: "=cmd|' /C calc'!A0 AG",
      street: null,
      postalCode: null,
      city: "Kassel, Hessen",
      distanceKm: null,
      score: 74,
      applyType: "EXTERNAL_URL",
      applyUrl:
        "https://www.yourfirm.de/job/detail/YF-48852/?utm_source=bundesagentur&utm_medium=unpaid-partner&utm_campaign=000",
      applyEmail: null,
      contactPerson: null,
      referenceNumber: null,
      letter: {
        subject: "Bewerbung als Webentwickler:in",
        salutation: "Sehr geehrte Damen und Herren,",
        paragraphs: [paragraph, paragraph, paragraph],
        closing: "Mit freundlichen Grüßen",
        signatureName: "Lena Müller-Lüdenscheidt",
      },
    },
  ],
};
