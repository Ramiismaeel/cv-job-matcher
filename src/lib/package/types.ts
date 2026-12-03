import type { LetterContent } from "@/lib/letters/content";

export interface PackageCandidate {
  fullName: string;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
}

export interface PackageRow {
  position: number;
  title: string;
  company: string;
  street: string | null;
  postalCode: string | null;
  city: string;
  distanceKm: number | null;
  score: number | null;
  applyType: "EXTERNAL_URL" | "EMAIL" | "PORTAL";
  applyUrl: string | null;
  applyEmail: string | null;
  contactPerson: string | null;
  referenceNumber: string | null;
  letter: LetterContent;
}

export interface PackageInput {
  candidate: PackageCandidate;
  params: { desiredJob: string; searchCity: string; radiusKm: number; threshold: number };
  rows: PackageRow[];
  createdAt: Date;
  timeZone: string;
}
