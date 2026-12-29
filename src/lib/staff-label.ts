/**
 * "Ajay (KickoTech)" – staff name with the company from their profile.
 * No company recorded → just the name, without brackets.
 */
export function nameWithCompany(fullName: string, companyName?: string | null): string {
  const company = companyName?.trim();
  return company ? `${fullName} (${company})` : fullName;
}
