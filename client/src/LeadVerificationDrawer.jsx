import React, { useEffect, useState } from "react";

function DataRow({ label, value }) {
  return (
    <div className="verification-data-row">
      <span>{label}</span>

      <strong
        className={
          !value ? "verification-missing" : ""
        }
      >
        {value || "Not available"}
      </strong>
    </div>
  );
}

function formatFieldName(field = "") {
  const labels = {
    name: "Name",
    job_title: "Position",
    company: "Company",
    location: "Location",
    email: "Email",
    phone: "Phone",
    professional_profile:
      "Professional profile",
  };

  return (
    labels[field] ||
    String(field)
      .replace(/_/g, " ")
      .replace(/\b\w/g, (character) =>
        character.toUpperCase()
      )
  );
}

function formatProvider(provider = "") {
  const labels = {
    local: "Local database",
    tavily: "Tavily web search",
    pdl: "People Data Labs",
    apollo: "Apollo",
    "pdl+tavily":
      "People Data Labs + Tavily",
  };

  return labels[provider] || provider || "None";
}

function formatHistoryAction(action = "") {
  const labels = {
    accepted: "Profile accepted",
    rejected: "Profile rejected",
    restored: "Profile restored",
    enriched: "Lead enriched",
    manual_update: "Lead manually updated",
  };

  return labels[action] || "Verification updated";
}

function formatHistoryReason(reason = "") {
  const labels = {
    wrong_person: "Wrong person",
    wrong_company: "Wrong company",
    outdated_profile: "Outdated profile",
    duplicate_profile: "Duplicate profile",
    insufficient_evidence: "Insufficient evidence",
    other: "Other",
  };

  return labels[reason] || reason || "Not provided";
}

function formatHistoryDate(value) {
  if (!value) {
    return "Date unavailable";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getEnrichmentStatusContent(
  enrichment,
  enrichmentLoading,
  enrichmentError
) {
  if (enrichmentLoading) {
    return {
      className:
        "verification-enrichment-checking",
      title: "Enriching lead",
      description:
        "Searching available sources and comparing profile information.",
    };
  }

  if (enrichmentError) {
    return {
      className:
        "verification-enrichment-error",
      title: "Enrichment failed",
      description: enrichmentError,
    };
  }

  if (!enrichment) {
    return {
      className:
        "verification-enrichment-idle",
      title: "External enrichment not started",
      description:
        "Run enrichment to search for professional profile information.",
    };
  }

  if (
    enrichment.status ===
    "local_duplicate_found"
  ) {
    return {
      className:
        "verification-enrichment-local",
      title: "Local duplicate found",
      description:
        "External providers were not called because a strong local match already exists.",
    };
  }

  if (
    enrichment.status === "strong_match"
  ) {
    return {
      className:
        "verification-enrichment-success",
      title: "Strong external match",
      description:
        "Reliable matching evidence was found from the available enrichment source.",
    };
  }

  if (
    enrichment.status ===
    "manual_review_required"
  ) {
    return {
      className:
        "verification-enrichment-review",
      title: "Manual review required",
      description:
        "A possible match was found, but it should be verified before accepting it.",
    };
  }

  return {
    className:
      "verification-enrichment-empty",
    title: "No reliable external match",
    description:
      "The available providers did not return enough evidence for a reliable match.",
  };
}

function SuggestionCard({
  suggestion,
  providerUsed,
  profileAction,
  onAcceptProfile,
  onOpenRejectDialog,
  verificationStatus,
}) {
  const sourceUrl =
    suggestion.sourceUrls?.[0] || "";

  const isProfileSuggestion =
    suggestion.field ===
    "professional_profile";

  const profileUrl = isProfileSuggestion
    ? suggestion.suggestedValue ||
    sourceUrl
    : "";

  const provider =
    suggestion.providers?.[0] ||
    providerUsed ||
    "tavily";

  const confidence = Number(
    suggestion.confidence || 0
  );

  const actionPayload = {
    profileUrl,
    provider,
    confidence,
  };

  return (
    <article className="verification-suggestion">
      <div className="verification-suggestion-header">
        <div>
          <span className="verification-suggestion-label">
            {formatFieldName(
              suggestion.field
            )}
          </span>

          <strong>
            {suggestion.suggestedValue ||
              "Not available"}
          </strong>
        </div>

        <span
          className={`verification-suggestion-confidence ${suggestion.status ===
            "safe_to_accept"
            ? "verification-confidence-safe"
            : "verification-confidence-review"
            }`}
        >
          {confidence}%
        </span>
      </div>

      {suggestion.currentValue && (
        <p className="verification-current-value">
          Current: {suggestion.currentValue}
        </p>
      )}

      <div className="verification-suggestion-meta">
        <span>
          Source:{" "}
          {(suggestion.providers || [])
            .map(formatProvider)
            .join(", ") ||
            formatProvider(provider)}
        </span>

        <span>
          {suggestion.status ===
            "safe_to_accept"
            ? "Strong suggestion"
            : "Review required"}
        </span>
      </div>

      {suggestion.reasons?.length > 0 && (
        <ul className="verification-reasons">
          {suggestion.reasons.map(
            (reason, index) => (
              <li
                key={`${reason}-${index}`}
              >
                {reason}
              </li>
            )
          )}
        </ul>
      )}

      {sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="verification-source-link"
        >
          Open source ↗
        </a>
      )}

    {isProfileSuggestion &&
  profileUrl &&
  verificationStatus !== "accepted" &&
  verificationStatus !== "rejected" && (
          <div className="verification-profile-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={() =>
                onAcceptProfile(
                  actionPayload
                )
              }
              disabled={Boolean(
                profileAction
              )}
            >
              {profileAction === "accept"
                ? "Accepting..."
                : "Accept profile"}
            </button>

            <button
              type="button"
              className="button button-danger"
              onClick={() =>
                onOpenRejectDialog(
                  actionPayload
                )
              }
              disabled={Boolean(
                profileAction
              )}
            >
              {profileAction === "reject"
                ? "Rejecting..."
                : "Reject profile"}
            </button>
          </div>
        )}
    </article>
  );
}

function getVerificationRecommendation(enrichment) {
  const score = Number(enrichment?.confidenceScore) || 0;
  const matchedFields = enrichment?.matchedFields || [];

  if (score >= 90) {
    return {
      status: "recommended",
      title: "Recommended to accept",
      description:
        "The available evidence indicates a strong professional profile match.",
      scoreLabel: "High confidence",
      matchedFields,
    };
  }

  if (score >= 70) {
    return {
      status: "review",
      title: "Review before accepting",
      description:
        "A possible match was found, but the profile should be checked manually.",
      scoreLabel: "Medium confidence",
      matchedFields,
    };
  }

  return {
    status: "not-recommended",
    title: "Do not accept yet",
    description:
      "The available evidence is not strong enough to confirm this profile.",
    scoreLabel:
      score > 0 ? "Low confidence" : "Not scored",
    matchedFields,
  };
}

export default function LeadVerificationDrawer({
  lead,
  duplicateCheck,
  loading,
  error,
  enrichment,
  enrichmentLoading,
  enrichmentError,
  profileAction,
  profileActionError,
  profileActionMessage,
  onEnrichLead,
  onAcceptProfile,
  onRejectProfile,
  onClose,
  onSearchWeb,
}) {


  const [rejectDialog, setRejectDialog] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [
    rejectValidationError,
    setRejectValidationError,
  ] = useState("");

  const openRejectDialog = (payload) => {
    setRejectDialog(payload);
    setRejectReason("");
    setRejectNote("");
    setRejectValidationError("");
  };

  const closeRejectDialog = () => {
    if (profileAction) {
      return;
    }

    setRejectDialog(null);
    setRejectReason("");
    setRejectNote("");
    setRejectValidationError("");
  };

  const confirmProfileRejection = async () => {
    if (!rejectReason) {
      setRejectValidationError(
        "Please select a rejection reason."
      );
      return;
    }

    if (!rejectDialog) {
      setRejectValidationError(
        "No profile is selected for rejection."
      );
      return;
    }

    setRejectValidationError("");

    await onRejectProfile({
      ...rejectDialog,
      reason: rejectReason,
      note: rejectNote.trim(),
    });

    setRejectDialog(null);
    setRejectReason("");
    setRejectNote("");
  };

  useEffect(() => {
    if (!lead) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener(
      "keydown",
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [lead, onClose]);

  if (!lead) {
    return null;
  }

  const status = duplicateCheck?.status;
  const bestMatch =
    duplicateCheck?.bestMatch;
  const matchedLead = bestMatch?.lead;

  const getLocalStatusContent = () => {
    if (loading) {
      return {
        className:
          "verification-status-checking",
        title: "Checking database",
        description:
          "Comparing this lead with existing records.",
      };
    }

    if (error) {
      return {
        className:
          "verification-status-error",
        title: "Verification failed",
        description: error,
      };
    }

    if (status === "duplicate") {
      return {
        className:
          "verification-status-duplicate",
        title: "Duplicate lead found",
        description:
          "A strong matching record already exists.",
      };
    }

    if (status === "possible_duplicate") {
      return {
        className:
          "verification-status-review",
        title: "Possible duplicate",
        description:
          "A similar record was found and should be reviewed.",
      };
    }

    return {
      className:
        "verification-status-unique",
      title: "No local duplicate found",
      description:
        "This lead does not strongly match another database record.",
    };
  };

  const localStatusContent =
    getLocalStatusContent();

  const savedProfile =
  lead?.enrichment?.fields?.professional_profile;

const savedProfileSuggestion =
  savedProfile?.value
    ? {
        field: "professional_profile",
        currentValue: lead.linkedin_url || "",
        suggestedValue: savedProfile.value,
        confidence:
          Number(savedProfile.confidence) || 0,
        providers: savedProfile.provider
          ? savedProfile.provider.split("+")
          : [],
        sourceUrls: Array.isArray(
          savedProfile.source_urls
        )
          ? savedProfile.source_urls
          : [],
        status:
          savedProfile.status ||
          "review_required",
        reasons: [],
      }
    : null;

const savedEnrichment =
  lead?.enrichment
    ? {
        status:
          lead.enrichment.status === "needs_review"
            ? "manual_review_required"
            : lead.enrichment.status === "enriched"
              ? "strong_match"
              : lead.enrichment.status,

        confidenceScore:
          Number(
            lead.enrichment.overall_confidence
          ) || 0,

        providerUsed:
          lead.enrichment.provider_used || "",

        providersAttempted:
          lead.enrichment.providers_attempted || [],

        matchedFields:
          lead.enrichment.matched_fields || [],

        conflictingFields:
          lead.enrichment.conflicting_fields || [],

        sources:
          lead.enrichment.sources || [],

        warnings:
          lead.enrichment.warnings || [],

        suggestedUpdates:
          savedProfileSuggestion
            ? [savedProfileSuggestion]
            : [],
      }
    : null;

const effectiveEnrichment =
  enrichment || savedEnrichment;

 const enrichmentStatusContent =
  getEnrichmentStatusContent(
    effectiveEnrichment,
    enrichmentLoading,
    enrichmentError
  );

  const recommendation =
  getVerificationRecommendation(
    effectiveEnrichment
  );

const matchedFields =
  effectiveEnrichment?.matchedFields || [];

const conflictingFields =
  effectiveEnrichment?.conflictingFields || [];

const suggestions =
  effectiveEnrichment?.suggestedUpdates || [];

const sources =
  effectiveEnrichment?.sources || [];

const warnings =
  effectiveEnrichment?.warnings || [];

  const verificationHistory = Array.isArray(
    lead.verification_history
  )
    ? [...lead.verification_history].reverse()
    : Array.isArray(lead.rejected_profile_history)
      ? [...lead.rejected_profile_history]
        .map((entry) => ({
          ...entry,
          action: "rejected",
          created_at: entry.rejected_at,
        }))
        .reverse()
      : [];

  const canRunEnrichment =
  lead.profile_verification_status ===
    "accepted" &&
  !loading &&
  !enrichmentLoading &&
  !profileAction &&
  status !== "duplicate";

  return (
    <div
      className="verification-overlay"
      onMouseDown={(event) => {
        if (
          event.target ===
          event.currentTarget
        ) {
          onClose();
        }
      }}
    >
      <aside
        className="verification-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="verification-title"
      >
        <header className="verification-header">
          <div>
            <p className="eyebrow">
              Lead verification
            </p>

            <h2 id="verification-title">
              Check and enrich lead
            </h2>
          </div>

          <button
            type="button"
            className="verification-close"
            onClick={onClose}
            aria-label="Close verification"
            disabled={Boolean(profileAction)}
          >
            ×
          </button>
        </header>

        <div
          className={`verification-status ${localStatusContent.className}`}
        >
          <strong>
            {localStatusContent.title}
          </strong>

          <span>
            {localStatusContent.description}
          </span>
        </div>

        <div className="verification-columns">
          <section className="verification-column">
            <h3>Selected lead</h3>

            <DataRow
              label="Name"
              value={lead.name}
            />

            <DataRow
              label="Position"
              value={lead.job_title}
            />

            <DataRow
              label="Company"
              value={lead.company}
            />

            <DataRow
              label="Location"
              value={lead.location}
            />

            <DataRow
              label="Email"
              value={lead.email}
            />

            <DataRow
              label="Phone"
              value={lead.phone}
            />

            <DataRow
              label="LinkedIn"
              value={lead.linkedin_url}
            />
          </section>

          <section className="verification-column">
            <h3>
              {matchedLead
                ? "Possible existing lead"
                : "Matching result"}
            </h3>

            {loading ? (
              <div className="verification-loading">
                <span />
                Checking existing records...
              </div>
            ) : matchedLead ? (
              <>
                <DataRow
                  label="Name"
                  value={matchedLead.name}
                />

                <DataRow
                  label="Position"
                  value={matchedLead.job_title}
                />

                <DataRow
                  label="Company"
                  value={matchedLead.company}
                />

                <DataRow
                  label="Location"
                  value={matchedLead.location}
                />

                <DataRow
                  label="Email"
                  value={matchedLead.email}
                />

                <DataRow
                  label="Phone"
                  value={matchedLead.phone}
                />
              </>
            ) : (
              <p className="verification-empty">
                No matching lead was found in
                the local database.
              </p>
            )}
          </section>
        </div>

        {bestMatch && !loading && (
          <section className="verification-evidence">
            <div>
              <span>Match confidence</span>

              <strong>
                {bestMatch.confidence || 0}%
              </strong>
            </div>

            <div>
              <span>Matching reasons</span>

              <strong>
                {bestMatch.reasons?.length
                  ? bestMatch.reasons.join(", ")
                  : "No strong matching evidence"}
              </strong>
            </div>
          </section>
        )}

        <section className="verification-enrichment-section">
          <div className="verification-section-heading">
            <div>
              <p className="eyebrow">
                External enrichment
              </p>

              <h3>
                Professional profile search
              </h3>
            </div>

             {effectiveEnrichment && (
            <span className="verification-provider">
               {formatProvider(
                  effectiveEnrichment.providerUsed
                        )}
              </span>
            )}
          </div>

          <div
            className={`verification-enrichment-status ${enrichmentStatusContent.className}`}
          >
            <strong>
              {enrichmentStatusContent.title}
            </strong>

            <span>
              {enrichmentStatusContent.description}
            </span>
          </div>

          {enrichmentLoading && (
            <div className="verification-loading">
              <span />
              Searching and scoring profile
              information...
            </div>
          )}

        {effectiveEnrichment &&
            !enrichmentLoading && (
              <>
                <div className="verification-enrichment-summary">
                  <div>
                    <span>
                      Confidence score
                    </span>

                    <strong>
                      {effectiveEnrichment.confidenceScore ||
                        0}
                      %
                    </strong>
                  </div>

                  <div>
                    <span>Provider used</span>

                    <strong>
                      {formatProvider(
                       effectiveEnrichment.providerUsed  )}
                    </strong>
                  </div>

                  <div>
                    <span>
                      Fallback search
                    </span>

                    <strong>
                      {effectiveEnrichment.fallbackTriggered
                        ? "Yes"
                        : "No"}
                    </strong>
                  </div>
                </div>

                <section
                  className={`ai-verification-summary ai-summary-${recommendation.status}`}
                >
                  <div className="ai-summary-header">
                    <div>
                      <span className="ai-summary-eyebrow">
                        AI verification summary
                      </span>

                      <h3>{recommendation.title}</h3>
                    </div>

                    <span className="ai-summary-score">
                    {effectiveEnrichment.confidenceScore || 0}%                  
                    </span>
                  </div>

                  <p>{recommendation.description}</p>

                  <div className="ai-summary-confidence">
                    {recommendation.scoreLabel}
                  </div>

                  {recommendation.matchedFields.length > 0 && (
                    <div className="ai-summary-reasons">
                      <strong>Matching evidence</strong>

                      <ul>
                        {recommendation.matchedFields.map((field) => (
                          <li key={field}>
                            {formatFieldName(field)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>

                {matchedFields.length > 0 && (
                  <div className="verification-field-group">
                    <span>
                      Matched fields
                    </span>

                    <div className="verification-tags">
                      {matchedFields.map(
                        (field) => (
                          <span
                            key={field}
                            className="verification-tag verification-tag-match"
                          >
                            {formatFieldName(
                              field
                            )}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                )}

                {conflictingFields.length >
                  0 && (
                    <div className="verification-field-group">
                      <span>
                        Conflicting fields
                      </span>

                      <div className="verification-tags">
                        {conflictingFields.map(
                          (field) => (
                            <span
                              key={field}
                              className="verification-tag verification-tag-conflict"
                            >
                              {formatFieldName(
                                field
                              )}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  )}

                {profileActionMessage && (
                  <div className="verification-profile-message verification-profile-message-success">
                    {profileActionMessage}
                  </div>
                )}

                {profileActionError && (
                  <div className="verification-profile-message verification-profile-message-error">
                    {profileActionError}
                  </div>
                )}

                <div className="verification-suggestions-section">
                  <h4>
                    Suggested updates
                  </h4>

                  {suggestions.length > 0 ? (
                    <div className="verification-suggestions-list">
                      {suggestions.map(
                        (
                          suggestion,
                          index
                        ) => (
                          <SuggestionCard
                             key={`${suggestion.field}-${index}`}
                                   suggestion={suggestion}
                               providerUsed={
                              effectiveEnrichment.providerUsed
                                             }
                           profileAction={profileAction}
                             onAcceptProfile={onAcceptProfile}
                              onOpenRejectDialog={
                                    openRejectDialog
                                          }
                                    verificationStatus={
                                lead.profile_verification_status
                                      }
                                        />
                        )
                      )}
                    </div>
                  ) : (
                    <p className="verification-empty">
                      No new lead values were
                      suggested.
                    </p>
                  )}
                </div>

                {sources.length > 0 && (
                  <div className="verification-sources-section">
                    <h4>Sources</h4>

                    <div className="verification-sources-list">
                      {sources.map(
                        (source, index) => (
                          <a
                            key={`${source.url}-${index}`}
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="verification-source-item"
                          >
                            <span>
                              {source.title ||
                                source.url}
                            </span>

                            <small>
                              {formatProvider(
                                source.provider
                              )}

                              {typeof source.confidence ===
                                "number"
                                ? ` · ${source.confidence}%`
                                : ""}
                            </small>
                          </a>
                        )
                      )}
                    </div>
                  </div>
                )}

                {warnings.length > 0 && (
                  <div className="verification-warnings">
                    <h4>
                      Provider notices
                    </h4>

                    {warnings.map(
                      (warning, index) => (
                        <p
                          key={`${warning.code}-${index}`}
                        >
                          <strong>
                            {formatProvider(
                              warning.provider
                            )}
                            :
                          </strong>{" "}
                          {warning.message}
                        </p>
                      )
                    )}
                  </div>
                )}
              </>
            )}
        </section>

        <section className="verification-history-section">
          <div className="verification-section-heading">
            <div>
              <p className="eyebrow">
                Audit trail
              </p>

              <h3>
                Verification history
              </h3>
            </div>

            <span className="result-count">
              {verificationHistory.length} events
            </span>
          </div>

          {verificationHistory.length > 0 ? (
            <div className="verification-history-list">
              {verificationHistory.map((entry, index) => (
                <article
                  className="verification-history-item"
                  key={entry._id || `${entry.profile_url}-${index}`}
                >
                  <div
                    className={`verification-history-marker history-${entry.action || "updated"}`}
                  >            <span />
                  </div>

                  <div className="verification-history-content">
                    <div className="verification-history-header">
                      <strong>
                        {formatHistoryAction(entry.action)}
                      </strong>
                      <time>
                        {formatHistoryDate(
                          entry.created_at || entry.rejected_at
                        )}
                      </time>
                    </div>

                    <div className="verification-history-grid">
                      {entry.reason && (
                        <div>
                          <span>Reason</span>
                          <strong>
                            {formatHistoryReason(entry.reason)}
                          </strong>
                        </div>
                      )}

                      <div>
                        <span>Provider</span>
                        <strong>
                          {formatProvider(entry.provider)}
                        </strong>
                      </div>

                      <div>
                        <span>Confidence</span>
                        <strong>
                          {Number(entry.confidence) || 0}%
                        </strong>
                      </div>
                    </div>

                    {entry.note && (
                      <p className="verification-history-note">
                        {entry.note}
                      </p>
                    )}

                    {entry.profile_url && (
                      <a
                        href={entry.profile_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="verification-source-link"
                      >
                       Open profile ↗
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="verification-history-empty">
              No verification history is available for this lead.
            </p>
          )}
        </section>

        <footer className="verification-actions">
          <button
            type="button"
            className="button button-ghost"
            onClick={onClose}
            disabled={
              enrichmentLoading ||
              Boolean(profileAction)
            }
          >
            Close
          </button>

          {canRunEnrichment && (
            <button
              type="button"
              className="button button-primary"
              onClick={() =>
                onEnrichLead(false)
              }
            >
             {effectiveEnrichment
                 ? "Run enrichment again"
               : "Enrich lead"}
            </button>
          )}

       {lead.profile_verification_status === "accepted" &&
            effectiveEnrichment &&
                 !enrichmentLoading &&
                     !profileAction &&
                  status !== "duplicate" && (
              <button
                type="button"
                className="button button-ghost"
                onClick={() =>
                  onEnrichLead(true)
                }
              >
                Force external lookup
              </button>
            )}

          {!loading &&
            !error &&
            !profileAction &&
            status !== "duplicate" && (
              <button
                type="button"
                className="button button-ghost"
                onClick={() =>
                  onSearchWeb(lead)
                }
              >
                Google search ↗
              </button>
            )}
        </footer>
        {rejectDialog && (
          <div
            className="reject-dialog-backdrop"
            onMouseDown={(event) => {
              if (
                event.target ===
                event.currentTarget
              ) {
                closeRejectDialog();
              }
            }}
          >
            <section
              className="reject-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reject-dialog-title"
            >
              <div className="reject-dialog-header">
                <div>
                  <p className="eyebrow">
                    Profile verification
                  </p>

                  <h3 id="reject-dialog-title">
                    Reject LinkedIn profile
                  </h3>
                </div>

                <button
                  type="button"
                  className="verification-close"
                  onClick={closeRejectDialog}
                  disabled={Boolean(profileAction)}
                  aria-label="Close rejection dialog"
                >
                  ×
                </button>
              </div>

              <p className="reject-dialog-description">
                Select why this suggested profile is not
                suitable. This information will be stored
                in verification history.
              </p>

              <label className="reject-dialog-label">
                Rejection reason
              </label>

              <select
                value={rejectReason}
                onChange={(event) => {
                  setRejectReason(event.target.value);
                  setRejectValidationError("");
                }}
                disabled={Boolean(profileAction)}
              >
                <option value="">
                  Select a reason
                </option>

                <option value="wrong_person">
                  Wrong person
                </option>

                <option value="wrong_company">
                  Wrong company
                </option>

                <option value="outdated_profile">
                  Outdated profile
                </option>

                <option value="duplicate_profile">
                  Duplicate profile
                </option>

                <option value="insufficient_evidence">
                  Insufficient evidence
                </option>

                <option value="other">
                  Other
                </option>
              </select>

              <label className="reject-dialog-label">
                Note <span>Optional</span>
              </label>

              <textarea
                value={rejectNote}
                onChange={(event) =>
                  setRejectNote(
                    event.target.value.slice(0, 500)
                  )
                }
                placeholder="Add additional information..."
                rows={4}
                maxLength={500}
                disabled={Boolean(profileAction)}
              />

              <div className="reject-note-counter">
                {rejectNote.length}/500
              </div>

              {rejectValidationError && (
                <p className="reject-dialog-error">
                  {rejectValidationError}
                </p>
              )}

              {profileActionError && (
                <p className="reject-dialog-error">
                  {profileActionError}
                </p>
              )}

              <div className="reject-dialog-actions">
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={closeRejectDialog}
                  disabled={Boolean(profileAction)}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="button button-danger-solid"
                  onClick={confirmProfileRejection}
                  disabled={Boolean(profileAction)}
                >
                  {profileAction === "reject"
                    ? "Rejecting..."
                    : "Confirm rejection"}
                </button>
              </div>
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
