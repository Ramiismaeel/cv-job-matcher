import type { CandidateProfile } from "@/lib/cv/profile-schema";

/**
 * The candidate profile as prompt text for matching and letters. Contact data
 * (name, email, phone, street) is left out: the model does not need it to judge
 * fit, and data minimisation keeps it out of third-party requests.
 */
export function profileForPrompt(profile: CandidateProfile, desiredJob?: string): string {
  const lines: string[] = [];
  const push = (label: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && String(value).trim() !== "") {
      lines.push(`${label}: ${value}`);
    }
  };
  push("Gewünschte Stelle", desiredJob);
  push("Aktuelle Position", profile.currentTitle);
  push("Berufserfahrung (Jahre)", profile.yearsOfExperience);
  push("Wohnort", profile.address.city);
  push("Kurzprofil", profile.summary);
  push("Fachliche Kenntnisse", profile.skills.join(", "));
  push("Soziale Kompetenzen", profile.softSkills.join(", "));
  push(
    "Sprachen",
    profile.languages
      .map((l) => `${l.name} (${l.level === "NATIVE" ? "Muttersprache" : l.level})`)
      .join(", "),
  );
  if (profile.experience.length > 0) {
    lines.push("Berufserfahrung:");
    for (const e of profile.experience) {
      const period = [e.from, e.to].filter(Boolean).join(" – ");
      lines.push(`- ${e.title}, ${e.company}${period ? ` (${period})` : ""}`);
      for (const h of e.highlights) lines.push(`  • ${h}`);
    }
  }
  if (profile.education.length > 0) {
    lines.push("Ausbildung:");
    for (const e of profile.education) {
      lines.push(`- ${e.degree}, ${e.institution}${e.year ? ` (${e.year})` : ""}`);
    }
  }
  push("Zertifikate", profile.certifications.join(", "));
  push("Führerschein", profile.drivingLicense);
  push("Frühester Eintritt", profile.earliestStartDate);
  push("Gehaltsvorstellung", profile.salaryExpectation);
  return lines.join("\n");
}
