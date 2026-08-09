const {
  enrichLead,
} = require("./leadEnrichmentService");

function getProfessionalProfileSuggestion(
  enrichment = {}
) {
  const suggestions = Array.isArray(
    enrichment.suggestedUpdates
  )
    ? enrichment.suggestedUpdates
    : [];

  return (
    suggestions.find(
      (suggestion) =>
        suggestion.field ===
          "professional_profile" &&
        suggestion.suggestedValue
    ) || null
  );
}

function decideVerificationAction(
  enrichment = {}
) {
  const confidenceScore =
    Number(enrichment.confidenceScore) || 0;

  const conflictingFields = Array.isArray(
    enrichment.conflictingFields
  )
    ? enrichment.conflictingFields
    : [];

  const profileSuggestion =
    getProfessionalProfileSuggestion(
      enrichment
    );

if (
  confidenceScore >= 85 &&
  conflictingFields.length === 0 &&
  profileSuggestion
) {
  return {
    action: "accepted",
    reason: "high_confidence_match",
    profileSuggestion,
  };
}

  return {
    action: "needs_review",
    reason:
      conflictingFields.length > 0
        ? "conflicting_fields"
        : !profileSuggestion
          ? "profile_not_found"
          : "confidence_below_threshold",
    profileSuggestion,
  };
}

async function autoVerifyLead(
  lead,
  dependencies = {}
) {
  const enrichment = await enrichLead(
    lead,
    dependencies
  );

  const decision =
    decideVerificationAction(enrichment);

  return {
    enrichment,
    decision,
  };
}

module.exports = {
  getProfessionalProfileSuggestion,
  decideVerificationAction,
  autoVerifyLead,
};
