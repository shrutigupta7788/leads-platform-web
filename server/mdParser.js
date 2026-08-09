// Parses Obsidian/Fullenrich markdown table export into lead records.
// Handles "domain  CompanyName" prefix, "+1"/"+2" title suffixes, junk columns.

function cleanCompany(val) {
  return (val || "").replace(/^domain\s+/i, "").trim();
}

function cleanTitle(val) {
  return (val || "").replace(/\s+\+\d+$/, "").replace(/,\s*$/, "").trim();
}

function parseHeadcount(val) {
  const n = parseInt(String(val || "").replace(/,/g, ""), 10);
  return isNaN(n) ? null : n;
}

function splitRow(line) {
  // Split on | then drop first and last empty elements from outer pipes
  const parts = line.split("|");
  return parts.slice(1, parts.length - 1).map((c) => c.trim());
}

function parseMdTable(text) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|"));

  if (lines.length < 2) throw new Error("No markdown table found");

  // Raw headers — keep all cells including blank leading ones
  const rawHeaders = splitRow(lines[0]).map((h) =>
    h.toLowerCase().replace(/\s+/g, "_")
  );

  // Find column index by name variants
  const idx = (candidates) => {
    for (const c of candidates) {
      const i = rawHeaders.findIndex((h) => h === c);
      if (i !== -1) return i;
    }
    return -1;
  };

  const nameIdx     = idx(["name_north", "name"]);
  const titleIdx    = idx(["job_title", "title"]);
  const companyIdx  = idx(["company", "company_name"]);
  const locationIdx = idx(["location_north", "location"]);
  const headcountIdx= idx(["company_headcount"]);
  const industryIdx = idx(["company_industry"]);
  const typeIdx     = idx(["company_type"]);

  if (nameIdx === -1 || companyIdx === -1) throw new Error("Missing Name or Company column");

  const records = [];

  for (let i = 2; i < lines.length; i++) {
    const cells = splitRow(lines[i]);

    const get = (colIdx) => (colIdx !== -1 ? cells[colIdx] || "" : "");

    const name    = get(nameIdx);
    const company = cleanCompany(get(companyIdx));

    // Skip separator, junk, or empty rows
    if (!name || name.startsWith("---") || name.toLowerCase().includes("auto_awesome")) continue;
    if (!company) continue;

    const lead = {
      name,
      job_title:          cleanTitle(get(titleIdx))      || undefined,
      company,
      location:           get(locationIdx).replace(/ north$/i, "").trim() || undefined,
      company_headcount:  parseHeadcount(get(headcountIdx)) ?? undefined,
      company_industry:   get(industryIdx)               || undefined,
      company_type:       get(typeIdx)                   || undefined,
    };

    // Drop undefined keys
    Object.keys(lead).forEach((k) => { if (lead[k] === undefined) delete lead[k]; });

    records.push(lead);
  }

  return records;
}

module.exports = { parseMdTable };
