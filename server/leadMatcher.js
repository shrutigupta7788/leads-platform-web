const Lead = require("./Lead");


function normalizeText(value = "") {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeEmail(value = "") {
  return String(value).trim().toLowerCase();
}

function normalizePhone(value = "") {
  return String(value).replace(/\D/g, "");
}


function tokenSimilarity(firstValue, secondValue) {
  const first = normalizeText(firstValue);
  const second = normalizeText(secondValue);

  if (!first || !second) return 0;
  if (first === second) return 1;

  const firstTokens = new Set(first.split(" "));
  const secondTokens = new Set(second.split(" "));

  const sharedTokens = [...firstTokens].filter((token) =>
    secondTokens.has(token)
  );

  const allTokens = new Set([
    ...firstTokens,
    ...secondTokens,
  ]);

  return allTokens.size
    ? sharedTokens.length / allTokens.size
    : 0;
}

/**
 * Compares two lead records and calculates a confidence score.
 */
function calculateLeadMatch(inputLead, candidateLead) {
  const reasons = [];
  let score = 0;

  const inputEmail = normalizeEmail(inputLead.email);
  const candidateEmail = normalizeEmail(candidateLead.email);

  const inputPhone = normalizePhone(inputLead.phone);
  const candidatePhone = normalizePhone(candidateLead.phone);

  // Email and phone are strong identifiers.
  if (
    inputEmail &&
    candidateEmail &&
    inputEmail === candidateEmail
  ) {
    return {
      score: 100,
      reasons: ["Same email address"],
      matchType: "exact_identifier",
    };
  }

  if (
    inputPhone &&
    candidatePhone &&
    inputPhone === candidatePhone
  ) {
    return {
      score: 100,
      reasons: ["Same phone number"],
      matchType: "exact_identifier",
    };
  }

  const nameSimilarity = tokenSimilarity(
    inputLead.name,
    candidateLead.name
  );

  const companySimilarity = tokenSimilarity(
    inputLead.company,
    candidateLead.company
  );

  const titleSimilarity = tokenSimilarity(
    inputLead.job_title,
    candidateLead.job_title
  );

  const locationSimilarity = tokenSimilarity(
    inputLead.location,
    candidateLead.location
  );

  const exactName =
    normalizeText(inputLead.name) ===
    normalizeText(candidateLead.name);

  const exactCompany =
    normalizeText(inputLead.company) ===
    normalizeText(candidateLead.company);

  if (exactName) {
    score += 35;
    reasons.push("Same name");
  } else if (nameSimilarity >= 0.8) {
    score += 27;
    reasons.push("Very similar name");
  }

  if (exactCompany) {
    score += 35;
    reasons.push("Same company");
  } else if (companySimilarity >= 0.7) {
    score += 27;
    reasons.push("Similar company");
  }

  if (
    inputLead.job_title &&
    candidateLead.job_title
  ) {
    if (
      normalizeText(inputLead.job_title) ===
      normalizeText(candidateLead.job_title)
    ) {
      score += 15;
      reasons.push("Same job title");
    } else if (titleSimilarity >= 0.7) {
      score += 10;
      reasons.push("Similar job title");
    }
  }

  if (
    inputLead.location &&
    candidateLead.location
  ) {
    if (
      normalizeText(inputLead.location) ===
      normalizeText(candidateLead.location)
    ) {
      score += 15;
      reasons.push("Same location");
    } else if (locationSimilarity >= 0.6) {
      score += 8;
      reasons.push("Similar location");
    }
  }

  // Exact name and exact company together are a very strong match.
  if (exactName && exactCompany) {
    score = Math.max(score, 95);
  }

  return {
    score: Math.min(score, 100),
    reasons,
    matchType: "combined_fields",
  };
}

/**
 * Searches the local MongoDB database for possible duplicate leads.
 *
 * excludeLeadId prevents the selected lead from matching itself.
 */
async function findLocalLeadMatches(
  inputLead,
  excludeLeadId = null
) {
  const filter = {};

  if (excludeLeadId) {
    filter._id = { $ne: excludeLeadId };
  }

  /*
   * Current dataset is small, so local comparison is safe.
   * Limit protects the server if the database grows.
   */
  const candidates = await Lead.find(filter)
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();

  const matches = candidates
    .map((candidate) => {
      const match = calculateLeadMatch(
        inputLead,
        candidate
      );

      return {
        lead: candidate,
        confidence: match.score,
        reasons: match.reasons,
        matchType: match.matchType,
      };
    })
    .filter((result) => result.confidence >= 50)
    .sort((first, second) => {
      return second.confidence - first.confidence;
    });

  const bestMatch = matches[0] || null;

  let status = "unique";

  if (bestMatch?.confidence >= 85) {
    status = "duplicate";
  } else if (bestMatch?.confidence >= 65) {
    status = "possible_duplicate";
  }

  return {
    status,
    bestMatch,
    matches: matches.slice(0, 5),
  };
}

module.exports = {
  normalizeText,
  normalizeEmail,
  normalizePhone,
  tokenSimilarity,
  calculateLeadMatch,
  findLocalLeadMatches,
};6