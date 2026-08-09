import React, {
  useCallback,
  useEffect,
  useState,
} from "react";

import {
  checkLeadDuplicates,
  enrichLead,
  acceptLeadProfile,
  rejectLeadProfile,
} from "./api";

import LeadVerificationDrawer from "./LeadVerificationDrawer";

function formatProvider(provider = "") {
  const labels = {
    tavily: "Tavily",
    pdl: "PDL",
    manual: "Manual",
    "pdl+tavily": "PDL + Tavily",
  };

  return labels[provider] || provider || "—";
}

function formatDate(value) {
  if (!value) return "Never";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Never";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function getVerificationStatus(lead) {
  const status = lead.profile_verification_status || "unverified";

  const labels = {
    accepted: "Accepted",
    rejected: "Rejected",
    unverified: "Unverified",
  };

  return {
    value: status,
    label: labels[status] || "Unverified",
  };
}


function getEnrichmentStatus(lead) {
  const status =
    lead.enrichment?.status || "not_enriched";

  const labels = {
    not_enriched: "Not Enriched",
    processing: "Processing",
    enriched: "Enriched",
    needs_review: "Needs Review",
    failed: "Failed",
  };

  return {
    value: status,
    label: labels[status] || "Not Enriched",
  };
}


function getConfidenceLevel(score = 0) {
  const numericScore = Number(score) || 0;

  if (numericScore >= 90) {
    return {
      className: "confidence-high",
      label: "High",
    };
  }

  if (numericScore >= 70) {
    return {
      className: "confidence-medium",
      label: "Medium",
    };
  }

  return {
    className: "confidence-low",
    label: numericScore > 0 ? "Low" : "Not scored",
  };
}

export default function LeadsTable({
  leads,
  onDelete,
  onLeadUpdated,
}) {
  const [selectedLead, setSelectedLead] = useState(null);
  const [duplicateCheck, setDuplicateCheck] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState("");
  const [enrichmentResult, setEnrichmentResult] = useState(null);
  const [enrichmentLoading, setEnrichmentLoading] = useState(false);
  const [enrichmentError, setEnrichmentError] = useState("");
  const [profileAction, setProfileAction] = useState("");
  const [profileActionError, setProfileActionError] = useState("");
  const [profileActionMessage, setProfileActionMessage] = useState("");
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  const [bulkEnrichmentLoading, setBulkEnrichmentLoading] = useState(false);
  const [bulkEnrichmentResult, setBulkEnrichmentResult] = useState(null);
  const [bulkEnrichmentError, setBulkEnrichmentError] = useState("");
  const [bulkProgress, setBulkProgress] = useState({
    current: 0,
    total: 0,
  });

  const bulkEligibleLeads = leads.filter(
    (lead) =>
      lead.profile_verification_status === "accepted" &&
      (
        !lead.enrichment?.status ||
        lead.enrichment?.status === "not_enriched"
      )
  );

  const allEligibleSelected =
    bulkEligibleLeads.length > 0 &&
    bulkEligibleLeads.every((lead) =>
      selectedLeadIds.includes(lead._id)
    );

  const toggleLeadSelection = (leadId) => {
    const eligible = bulkEligibleLeads.some(
      (lead) => lead._id === leadId
    );

    if (!eligible) {
      return;
    }

    setSelectedLeadIds((current) =>
      current.includes(leadId)
        ? current.filter((id) => id !== leadId)
        : [...current, leadId]
    );
  };

  const toggleSelectAll = () => {
    const eligibleIds = bulkEligibleLeads.map(
      (lead) => lead._id
    );

    if (allEligibleSelected) {
      setSelectedLeadIds((current) =>
        current.filter(
          (id) => !eligibleIds.includes(id)
        )
      );
    } else {
      setSelectedLeadIds((current) => [
        ...new Set([...current, ...eligibleIds]),
      ]);
    }
  };

  const runBulkEnrichment = async () => {
    if (!selectedLeadIds.length || bulkEnrichmentLoading) {
      return;
    }

    setBulkEnrichmentLoading(true);
    setBulkEnrichmentError("");
    setBulkEnrichmentResult(null);
    setBulkProgress({
      current: 0,
      total: selectedLeadIds.length,
    });


    const results = {
      processed: 0,
      enriched: 0,
      needsReview: 0,
      failed: 0,
    };

    try {
      for (const leadId of selectedLeadIds) {
        try {
          const response = await enrichLead(
            leadId,
            false
          );

          results.processed += 1;

          const status =
            response.lead?.enrichment?.status;

          if (status === "enriched") {
            results.enriched += 1;
          } else if (
            status === "needs_review"
          ) {
            results.needsReview += 1;
          } else {
            results.failed += 1;
          }

          if (response.lead) {
            onLeadUpdated?.(response.lead);
          }
        } catch {
          results.processed += 1;
          results.failed += 1;
        }
        setBulkProgress((current) => ({
          ...current,
          current: current.current + 1,
        }));
      }

      setBulkEnrichmentResult(results);
      setSelectedLeadIds([]);
    } catch (error) {
      setBulkEnrichmentError(
        error.message ||
        "Bulk enrichment failed."
      );
    } finally {
  setBulkEnrichmentLoading(false);

  setBulkProgress({
    current: 0,
    total: 0,
  });
}
  };

  useEffect(() => {
    setSelectedLeadIds((current) =>
      current.filter((id) =>
        leads.some(
          (lead) =>
            lead._id === id &&
            lead.profile_verification_status === "accepted" &&
            (
              !lead.enrichment?.status ||
              lead.enrichment?.status === "not_enriched"
            )
        )
      )
    );
  }, [leads]);

  const closeVerification = useCallback(() => {
    setSelectedLead(null);
    setDuplicateCheck(null);
    setDrawerError("");
    setDrawerLoading(false);
    setEnrichmentResult(null);
    setEnrichmentError("");
    setEnrichmentLoading(false);
    setProfileAction("");
    setProfileActionError("");
    setProfileActionMessage("");
  }, []);

  const checkExactLead = async (lead) => {
    setSelectedLead(lead);
    setDuplicateCheck(null);
    setDrawerError("");
    setDrawerLoading(true);
    setEnrichmentResult(null);
    setEnrichmentError("");
    setEnrichmentLoading(false);
    setProfileAction("");
    setProfileActionError("");
    setProfileActionMessage("");

    try {
      const response = await checkLeadDuplicates(lead._id);
      setDuplicateCheck(response.duplicateCheck);
    } catch (error) {
      setDrawerError(
        error.message ||
        "Unable to check this lead for duplicates."
      );
    } finally {
      setDrawerLoading(false);
    }
  };

  const runLeadEnrichment = async (
    forceExternalLookup = false
  ) => {
    if (!selectedLead?._id) {
      setEnrichmentError(
        "No lead is selected for enrichment."
      );
      return;
    }

    setEnrichmentLoading(true);
    setEnrichmentError("");
    setProfileActionError("");

    try {
      const response = await enrichLead(
        selectedLead._id,
        forceExternalLookup
      );

      setDuplicateCheck(response.duplicateCheck || null);
      setEnrichmentResult(response.enrichment || null);

      if (response.lead) {
        setSelectedLead(response.lead);
        onLeadUpdated?.(response.lead);
      }
    } catch (error) {
      setEnrichmentError(
        error.message || "Unable to enrich this lead."
      );
    } finally {
      setEnrichmentLoading(false);
    }
  };

  const handleAcceptProfile = async ({
    profileUrl,
    provider = "tavily",
    confidence = 0,
  }) => {
    if (!selectedLead?._id) {
      setProfileActionError("No lead is selected.");
      return;
    }

    if (!profileUrl) {
      setProfileActionError(
        "No LinkedIn profile URL is available."
      );
      return;
    }

    setProfileAction("accept");
    setProfileActionError("");
    setProfileActionMessage("");

    try {
      const response = await acceptLeadProfile(
        selectedLead._id,
        {
          profileUrl,
          provider,
          confidence,
        }
      );

      if (response.lead) {
        setSelectedLead(response.lead);
        onLeadUpdated?.(response.lead);
      }

      setProfileActionMessage(
        response.message ||
        "LinkedIn profile accepted successfully."
      );
    } catch (error) {
      setProfileActionError(
        error.message ||
        "Unable to accept this profile."
      );
    } finally {
      setProfileAction("");
    }
  };

  const handleRejectProfile = async ({
    profileUrl,
    provider = "tavily",
    confidence = 0,
    reason,
    note = "",
  }) => {
    if (!selectedLead?._id) {
      setProfileActionError("No lead is selected.");
      return;
    }

    if (!profileUrl) {
      setProfileActionError(
        "No LinkedIn profile URL is available."
      );
      return;
    }

    setProfileAction("reject");
    setProfileActionError("");
    setProfileActionMessage("");

    try {
      const response = await rejectLeadProfile(
        selectedLead._id,
        {
          profileUrl,
          provider,
          confidence,
          reason,
          note,
        }
      );

      if (response.lead) {
        setSelectedLead(response.lead);
        onLeadUpdated?.(response.lead);
      }

      setProfileActionMessage(
        response.message ||
        "LinkedIn profile rejected successfully."
      );
    } catch (error) {
      setProfileActionError(
        error.message ||
        "Unable to reject this profile."
      );
    } finally {
      setProfileAction("");
    }
  };

  const openExactGoogleSearch = (lead) => {
    const cleanValue = (value = "") =>
      String(value).replace(/\s+/g, " ").trim();

    const name = cleanValue(lead.name);
    const company = cleanValue(lead.company);
    const position = cleanValue(lead.job_title);
    const city = cleanValue(lead.location)
      .split(",")[0]
      .trim();

    const query = [
      name ? `"${name}"` : "",
      company ? `"${company}"` : "",
      position,
      city,
    ]
      .filter(Boolean)
      .join(" ");

    const searchUrl =
      `https://www.google.com/search?q=${encodeURIComponent(query)}`;

    const openedWindow = window.open(
      searchUrl,
      "_blank",
      "noopener,noreferrer"
    );

    if (!openedWindow) {
      window.alert(
        "The browser blocked the search tab. Please allow pop-ups for this website."
      );
      return;
    }

    closeVerification();
  };

  if (!leads.length) {
    return (
      <div className="empty-state">
        <div>⌕</div>
        <h3>No leads found</h3>
        <p>Try changing your search or verification filter.</p>
      </div>
    );
  }

  return (
    <>
      {selectedLeadIds.length > 0 && (
        <div className="bulk-action-bar">

          <span>
            {selectedLeadIds.length} selected
          </span>

          <button
            type="button"
            className="button button-primary"
            onClick={runBulkEnrichment}
            disabled={
              bulkEnrichmentLoading ||
              selectedLeadIds.length === 0
            }
          >
            {bulkEnrichmentLoading
              ? `Enriching ${bulkProgress.current} / ${bulkProgress.total}`
              : `Enrich Selected (${selectedLeadIds.length})`}
          </button>
        </div>
      )}

      {bulkEnrichmentResult && (
        <div className="bulk-enrichment-result">
          <strong>Bulk enrichment complete</strong>

          <span>
            Processed: {bulkEnrichmentResult.processed}
          </span>

          <span>
            Enriched: {bulkEnrichmentResult.enriched}
          </span>

          <span>
            Needs Review: {bulkEnrichmentResult.needsReview}
          </span>

          <span>
            Failed: {bulkEnrichmentResult.failed}
          </span>

          <button
            type="button"
            className="button button-ghost"
            onClick={() => setBulkEnrichmentResult(null)

            }

          >
            Dismiss
          </button>
        </div>
      )}

      {bulkEnrichmentError && (
        <p className="notice notice-error">
          {bulkEnrichmentError}
        </p>
      )}


      <div className="table-wrap">
        <table className="leads-table leads-table-professional">
          <thead>
            <tr>
              <th className="selection-column">
                <input
                  type="checkbox"
                  aria-label="Select all eligible leads"
                  checked={allEligibleSelected}
                  onChange={toggleSelectAll}
                  disabled={bulkEligibleLeads.length === 0}
                />
              </th>
              <th>Lead</th>
              <th>Company</th>
              <th>Location</th>
              <th>Verification</th>
              <th>Enrichment</th>
              <th>Confidence</th>
              <th>Provider</th>
              <th>Last Updated</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {leads.map((lead) => {
              const isChecking =
                drawerLoading &&
                selectedLead?._id === lead._id;

              const verification =
                getVerificationStatus(lead);

              const enrichment =
                getEnrichmentStatus(lead);

              const confidence =
                getConfidenceLevel(
                  lead.enrichment_confidence
                );

              return (
                <tr key={lead._id}>
                  <td className="selection-column">
                    <input
                      type="checkbox"
                      aria-label={`Select ${lead.name}`}
                      checked={selectedLeadIds.includes(lead._id)}
                      onChange={() => toggleLeadSelection(lead._id)}
                      disabled={
                        verification.value !== "accepted" ||
                        enrichment.value !== "not_enriched"
                      }
                    />
                  </td>
                  <td>
                    <div className="person-cell">
                      <span className="avatar">
                        {lead.name
                          ?.charAt(0)
                          .toUpperCase()}
                      </span>

                      <span>
                        <strong>{lead.name}</strong>
                        <small>
                          {lead.job_title ||
                            "Job title unavailable"}
                        </small>
                      </span>
                    </div>
                  </td>


                  <td>
                    <strong className="company-name">
                      {lead.company}
                    </strong>

                    <small className="cell-subtitle">
                      {lead.company_type || "—"}
                    </small>
                  </td>

                  <td>{lead.location || "—"}</td>

                  <td>
                    <span
                      className={`verification-badge verification-${verification.value}`}
                    >
                      <span
                        className="verification-badge-dot"
                        aria-hidden="true"
                      />
                      {verification.label}
                    </span>
                  </td>

                  <td>
                    <span
                      className={`enrichment-badge enrichment-${enrichment.value}`}
                    >
                      <span
                        className="enrichment-badge-dot"
                        aria-hidden="true"
                      />
                      {enrichment.label}
                    </span>
                  </td>

                  <td>
                    <div className="confidence-cell">
                      <strong>
                        {Number(
                          lead.enrichment_confidence
                        ) || 0}
                        %
                      </strong>

                      <span
                        className={`confidence-label ${confidence.className}`}
                      >
                        {confidence.label}
                      </span>
                    </div>
                  </td>

                  <td>
                    <span className="provider-chip">
                      {formatProvider(
                        lead.enrichment_provider
                      )}
                    </span>
                  </td>

                  <td>
                    <span className="verified-date">
                      {formatDate(
                        lead.enrichment?.enriched_at ||
                        lead.profile_verified_at ||
                        lead.enriched_at
                      )}
                    </span>
                  </td>

                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="table-action table-action-search"
                        onClick={() =>
                          checkExactLead(lead)
                        }
                        disabled={drawerLoading}
                      >
                        {isChecking
                          ? "Checking..."
                          : verification.value ===
                            "accepted"
                            ? "View"
                            : "Verify"}
                      </button>

                      {verification.value === "accepted" && (
                        <button
                          type="button"
                          className="table-action table-action-enrich"
                          onClick={() => checkExactLead(lead)}
                        >
                          {enrichment.value === "enriched"
                            ? "Re-Enrich"
                            : "Enrich"}
                        </button>
                      )}

                      {lead.linkedin_url && (
                        <a
                          href={lead.linkedin_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="icon-button linkedin-button"
                          title="Open LinkedIn profile"
                          aria-label={`Open ${lead.name}'s LinkedIn profile`}
                        >
                          in
                        </a>
                      )}

                      <button
                        type="button"
                        className="icon-button delete-button"
                        onClick={() =>
                          onDelete(lead._id)
                        }
                        title="Delete lead"
                        aria-label={`Delete ${lead.name}`}
                      >
                        ×
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <LeadVerificationDrawer
        lead={selectedLead}
        duplicateCheck={duplicateCheck}
        loading={drawerLoading}
        error={drawerError}
        enrichment={enrichmentResult}
        enrichmentLoading={enrichmentLoading}
        enrichmentError={enrichmentError}
        onEnrichLead={runLeadEnrichment}
        profileAction={profileAction}
        profileActionError={profileActionError}
        profileActionMessage={profileActionMessage}
        onAcceptProfile={handleAcceptProfile}
        onRejectProfile={handleRejectProfile}
        onClose={closeVerification}
        onSearchWeb={openExactGoogleSearch}
      />
    </>
  );
}