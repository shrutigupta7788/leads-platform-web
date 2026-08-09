const BASE = "";
const CREDENTIALS_KEY = "leadsCredentials";

export const getCredentials = () => sessionStorage.getItem(CREDENTIALS_KEY);
export const setCredentials = (username, password) => {
  const encoded = btoa(`${username}:${password}`);
  sessionStorage.setItem(CREDENTIALS_KEY, encoded);
  return encoded;
};
export const clearCredentials = () => sessionStorage.removeItem(CREDENTIALS_KEY);

async function request(path, options = {}) {
  const credentials = getCredentials();
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(credentials ? { Authorization: `Basic ${credentials}` } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const getLeads = ({
  page = 1,
  limit = 25,
  search = "",
  jobCategory = "",
  verificationStatus = "",
  enrichmentStatus = "",
  sortBy = "createdAt",
  order = "desc",
} = {}) => {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    sortBy,
    order,
  });

  if (search) {
    query.set("search", search);
  }

  if (jobCategory) {
    query.set("jobCategory", jobCategory);
  }

  if (verificationStatus) {
    query.set(
      "verificationStatus",
      verificationStatus
    );
  }

  if (enrichmentStatus) {
  query.set(
    "enrichmentStatus",
    enrichmentStatus
  );
}

  return request(
    `/api/leads?${query.toString()}`
  );
};

export const createLead = (lead) =>
  request("/api/leads", { method: "POST", body: JSON.stringify(lead) });

export const pasteLeads = (text) =>
  request("/api/leads/paste", { method: "POST", body: JSON.stringify({ text }) });

export const uploadLeads = (file) => {
  const body = new FormData();
  body.append("file", file);
  return request("/api/leads/upload", { method: "POST", body });
};

export const deleteLead = (id) =>
  request(`/api/leads/${id}`, { method: "DELETE" });

export const setLeadDone = (id, isDone) =>
  request(`/api/leads/${id}/done`, {
    method: "PATCH",
    body: JSON.stringify({ is_done: isDone }),
  });

export const checkLeadDuplicates = (id) =>
  request(`/api/leads/${id}/check-duplicates`, {
    method: "POST",
  });

export const enrichLead = (
  id,
  forceExternalLookup = false
) =>
  request(`/api/leads/${id}/enrich`, {
    method: "POST",
    body: JSON.stringify({
      forceExternalLookup,
    }),
  });

export const acceptLeadProfile = (
  id,
  {
    profileUrl,
    provider = "tavily",
    confidence = 0,
  }
) =>
  request(
    `/api/leads/${id}/profile/accept`,
    {
      method: "PATCH",
      body: JSON.stringify({
        profileUrl,
        provider,
        confidence,
      }),
    }
  );

export const rejectLeadProfile = (
  id,
  {
    profileUrl,
    provider = "tavily",
    confidence = 0,
    reason,
    note = "",
  }
) =>
  request(
    `/api/leads/${id}/profile/reject`,
    {
      method: "PATCH",
      body: JSON.stringify({
        profileUrl,
        provider,
        confidence,
        reason,
        note,
      }),
    }
  );

export const autoVerifyLeads = (limit = 5) =>
  request("/api/leads/auto-verify", {
    method: "POST",
    body: JSON.stringify({
      limit,
    }),
  });

