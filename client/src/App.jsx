import React, { useCallback, useEffect, useState } from "react";
import PasteData from "./PasteData";
import LeadsTable from "./LeadsTable";
import {
  autoVerifyLeads,
  clearCredentials,
  deleteLead as apiDelete,
  getCredentials,
  getLeads,
  setCredentials,
} from "./api";
import "./app.css";

function getPageItems(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

  const pages = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((page) => pages.add(page));
  if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((page) => pages.add(page));

  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const items = [];
  sorted.forEach((page, index) => {
    if (index && page - sorted[index - 1] > 1) items.push(`ellipsis-${page}`);
    items.push(page);
  });
  return items;
}

function Login({ onLogin, error }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  return (
    <main className="login-shell">
      <section className="login-card">
        <div className="brand-mark">L</div>
        <div>
          <p className="eyebrow">Welcome back</p>
          <h1>Leads Portal</h1>
          <p className="muted">Sign in to access your workspace.</p>
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          onLogin(username, password);
        }}>
          <label>Username</label>
          <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required />
          <label>Password</label>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
          <button className="button button-primary button-wide" type="submit">Sign in</button>
          {error && <p className="notice notice-error">{error}</p>}
        </form>
      </section>
    </main>
  );
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(Boolean(getCredentials()));
  const [authError, setAuthError] = useState("");
  const [leads, setLeads] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [jobCategory, setJobCategory] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("");
  const [enrichmentStatus, setEnrichmentStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [autoVerifyLimit, setAutoVerifyLimit] = useState(5);
  const [autoVerifyLoading, setAutoVerifyLoading] = useState(false);
  const [autoVerifyResult, setAutoVerifyResult] = useState(null);
  const [autoVerifyError, setAutoVerifyError] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search);
    }, 300);

    return () => clearTimeout(timer);
  }, [search]);

  const fetchLeads = useCallback(async () => {
    if (!authenticated) return;
    setLoading(true);
    setError("");
    try {
      const data = await getLeads({
        page,
        search: debouncedSearch,
        jobCategory,
        verificationStatus,
        enrichmentStatus,
      });

      setLeads(data.leads);
      setMeta(data);
      setAuthError("");
    } catch (requestError) {
      if (requestError.status === 401) {
        clearCredentials();
        setAuthenticated(false);
        setAuthError("Incorrect username or password.");
      } else {
        setError(requestError.message);
      }

    } finally {
      setLoading(false);
    }
  }, [
    authenticated,
    page,
    debouncedSearch,
    jobCategory,
    verificationStatus,
    enrichmentStatus,
  ]);
  useEffect(() => { fetchLeads(); }, [fetchLeads]);

  const login = (username, password) => {
    setCredentials(username, password);
    setAuthError("");
    setAuthenticated(true);
  };

  const logout = () => {
    clearCredentials();
    setAuthenticated(false);
    setLeads([]);
  };

  const deleteLead = async (id) => {
    if (!window.confirm("Delete this lead permanently?")) return;
    try {
      await apiDelete(id);
      await fetchLeads();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const handleAutoVerify = async () => {
    if (autoVerifyLoading) {
      return;
    }

    setAutoVerifyLoading(true);
    setAutoVerifyError("");
    setAutoVerifyResult(null);

    try {
      const result = await autoVerifyLeads(autoVerifyLimit);

      setAutoVerifyResult(result);

      await fetchLeads();
    } catch (requestError) {
      setAutoVerifyError(
        requestError.message || "Auto verification failed."
      );
    } finally {
      setAutoVerifyLoading(false);
    }
  };



 const updateLead = useCallback(
  async (updatedLead) => {
    if (!updatedLead?._id) {
      return;
    }

    setLeads((currentLeads) =>
      currentLeads.map((lead) =>
        lead._id === updatedLead._id
          ? updatedLead
          : lead
      )
    );

    await fetchLeads();
  },
  [fetchLeads]
);

  if (!authenticated) return <Login onLogin={login} error={authError} />;

const acceptedCount =
  meta.summary?.accepted || 0;

const rejectedCount =
  meta.summary?.rejected || 0;

const pendingCount =
  meta.summary?.pending || 0;

const totalLeadCount =
  meta.summary?.total || 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark brand-mark-small">L</div>
          <div>
            <strong>Leads Portal</strong>
            <span>Prospecting workspace</span>
          </div>
        </div>
        <button onClick={logout} className="button button-ghost">Sign out</button>
      </header>

      <main className="page">
        <section className="hero">
          <div>
            <p className="eyebrow">Lead management</p>
            <h1>Find your next conversation.</h1>
            <p className="muted">Import prospect lists, focus your search, and track outreach in one place.</p>
          </div>
          <div className="stat-grid">

            <article className="stat-card">
              <span>Total Leads</span>
              <strong>{totalLeadCount}</strong>
            </article>

            <article className="stat-card stat-card-green">
              <span>Accepted</span>
              <strong>{acceptedCount}</strong>
            </article>

            <article className="stat-card stat-card-red">
              <span>Rejected</span>
              <strong>{rejectedCount}</strong>
            </article>

            <article className="stat-card stat-card-blue">
              <span>Pending Review</span>
              <strong>{pendingCount}</strong>
            </article>

          </div>
        </section>

        <PasteData onDone={fetchLeads} />


        <section className="auto-verify-card">
          <div className="auto-verify-header">
            <div>
              <p className="eyebrow">AI automation</p>
              <h2>Auto Verify Leads</h2>
              <p className="muted">
                Automatically enrich unverified leads and accept only
                high-confidence professional profile matches.
              </p>
            </div>

            <div className="auto-verify-controls">
              <label>
                Batch size

                <select
                  value={autoVerifyLimit}
                  onChange={(event) =>
                    setAutoVerifyLimit(Number(event.target.value))
                  }
                  disabled={autoVerifyLoading}
                >
                  <option value={1}>1 lead</option>
                  <option value={5}>5 leads</option>
                  <option value={10}>10 leads</option>
                </select>
              </label>

              <button
                type="button"
                className="button button-primary"
                onClick={handleAutoVerify}
                disabled={autoVerifyLoading}
              >
                {autoVerifyLoading
                  ? "Verifying leads..."
                  : `Auto Verify ${autoVerifyLimit} Leads`}
              </button>
            </div>
          </div>

          {autoVerifyLoading && (
            <div className="auto-verify-progress">
              <span className="auto-verify-spinner" />

              <div>
                <strong>AI verification is running</strong>
                <p>
                  Leads are being enriched and evaluated. Do not refresh
                  this page.
                </p>
              </div>
            </div>
          )}

          {autoVerifyError && (
            <p className="notice notice-error">
              {autoVerifyError}
            </p>
          )}

          {autoVerifyResult && (
            <div className="auto-verify-results">
              <div className="auto-verify-result-heading">
               <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                     <strong>Auto verification complete</strong>
                       <span>
                             {autoVerifyResult.processed || 0} leads processed
                      </span>
                     </div>

                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => setAutoVerifyResult(null)}
                >
                  Dismiss
                </button>
              </div>

              <div className="auto-verify-stats">
                <article>
                  <span>Processed</span>
                  <strong>{autoVerifyResult.processed || 0}</strong>
                </article>

                <article className="auto-verify-stat-accepted">
                  <span>Accepted</span>
                  <strong>{autoVerifyResult.accepted || 0}</strong>
                </article>

                <article className="auto-verify-stat-review">
                  <span>Needs Review</span>
                  <strong>{autoVerifyResult.needsReview || 0}</strong>
                </article>

                <article className="auto-verify-stat-failed">
                  <span>Failed</span>
                  <strong>{autoVerifyResult.failed || 0}</strong>
                </article>
              </div>

              {Array.isArray(autoVerifyResult.results) &&
                autoVerifyResult.results.length > 0 && (
                  <div className="auto-verify-result-list">
                    {autoVerifyResult.results.map((result) => (
                      <div
                        className="auto-verify-result-row"
                        key={result.leadId}
                      >
                        <div className="auto-verify-result-info">
                          <strong>
                            {result.name || "Unknown lead"}
                          </strong>

                          {result.reason && (
                            <span className="auto-verify-result-reason">
                              {result.reason.replaceAll("_", " ")}
                            </span>
                          )}

                          {result.profileUrl && (
                            <a
                              href={result.profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="auto-verify-result-link"
                            >
                              Open LinkedIn profile ↗
                            </a>
                          )}
                        </div>

                        <span
                          className={`auto-verify-status auto-verify-status-${result.action}`}
                        >
                          {result.action === "accepted"
                            ? "Accepted"
                            : result.action === "needs_review"
                              ? "Needs Review"
                              : "Failed"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
            </div>
          )}
        </section>
        <section className="content-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Directory</p>
              <h2>Lead database</h2>
            </div>
            <span className="result-count">{meta.total} results</span>
          </div>

          <div className="filters">
            <div className="search-field">
              <span aria-hidden="true">⌕</span>
              <input
                aria-label="Search leads"
                placeholder="Search people, companies, locations…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <select
              aria-label="Filter by job category"
              value={jobCategory}
              onChange={(event) => {
                setJobCategory(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All job titles</option>
              <option value="sales">Sales</option>
              <option value="marketing">Marketing</option>
              <option value="other">Other job titles</option>
            </select>

            <select
              aria-label="Filter by verification status"
              value={verificationStatus}
              onChange={(event) => {
                setVerificationStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">
                All verification statuses
              </option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
              <option value="unverified">Unverified</option>
            </select>

            <select
              aria-label="Filter by enrichment status"
              value={enrichmentStatus}
              onChange={(event) => {
                setEnrichmentStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All enrichment statuses</option>
              <option value="not_enriched">Not Enriched</option>
              <option value="enriched">Enriched</option>
              <option value="needs_review">Needs Review</option>
              <option value="failed">Failed</option>
            </select>

          </div>

          {error && <p className="notice notice-error">{error}</p>}
          {loading ? (
            <div className="loading"><span /> Loading leads…</div>
          ) : (
            <LeadsTable
              leads={leads}
              total={meta.total}
              onDelete={deleteLead}
              onLeadUpdated={updateLead}
            />)}

          <nav className="pagination" aria-label="Lead pages">
            <button className="button button-ghost" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>← Previous</button>
            <div className="page-numbers">
              {getPageItems(meta.page, meta.pages).map((item) =>
                typeof item === "string" ? (
                  <span className="page-ellipsis" key={item}>…</span>
                ) : (
                  <button
                    key={item}
                    className={`page-button ${item === meta.page ? "page-button-active" : ""}`}
                    onClick={() => setPage(item)}
                    aria-current={item === meta.page ? "page" : undefined}
                  >
                    {item}
                  </button>
                )
              )}
            </div>
            <button className="button button-ghost" disabled={page >= meta.pages} onClick={() => setPage((value) => value + 1)}>Next →</button>
          </nav>
        </section>
      </main>
    </div>
  );
}
