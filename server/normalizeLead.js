const ALLOWED_FIELDS = [
  "name",
  "job_title",
  "company",
  "location",
  "company_headcount",
  "company_industry",
  "company_type",
  "phone",
  "email",
];

function normalizeLead(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Each lead must be an object");
  }

  const lead = {};
  for (const field of ALLOWED_FIELDS) {
    const value = input[field];
    if (value === undefined || value === null || value === "") continue;
    lead[field] = typeof value === "string" ? value.trim() : value;
  }

  if (!lead.name) throw new Error("Name is required");
  if (!lead.company) throw new Error("Company is required");

  if (lead.company_headcount !== undefined) {
    const parsed = Number(String(lead.company_headcount).replace(/,/g, ""));
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error("Company headcount must be a non-negative number");
    }
    lead.company_headcount = parsed;
  }

  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) {
    throw new Error("Email is invalid");
  }

  return lead;
}

module.exports = { ALLOWED_FIELDS, normalizeLead };
