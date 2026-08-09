const {
  normalizeText,
} = require("./leadMatcher");

const TAVILY_SEARCH_ENDPOINT =
  "https://api.tavily.com/search";

function cleanValue(value = "") {
  return String(value)
    .replace(/\s+/g, " ")
    .trim();
}

function isTavilySearchEnabled() {
  return ["true", "1", "yes", "on"].includes(
    String(
      process.env.TAVILY_SEARCH_ENABLED || ""
    )
      .trim()
      .toLowerCase()
  );
}

function buildLeadSearchQuery(lead = {}) {
  const name = cleanValue(lead.name);
  const company = cleanValue(lead.company);
  const position = cleanValue(lead.job_title);

  // Full location query ko overly restrictive hone se bachata hai.
  const city = cleanValue(lead.location)
    .split(",")[0]
    .trim();

  return [
    name ? `"${name}"` : "",
    company ? `"${company}"` : "",
    position,
    city,
  ]
    .filter(Boolean)
    .join(" ");
}

function canonicalizeUrl(value = "") {
  if (!value) return "";

  try {
    const parsed = new URL(value);

    parsed.hash = "";

    const trackingParameters = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "gclid",
      "fbclid",
    ];

    trackingParameters.forEach((parameter) => {
      parsed.searchParams.delete(parameter);
    });

    parsed.hostname = parsed.hostname
      .toLowerCase()
      .replace(/^www\./, "");

    parsed.pathname =
      parsed.pathname === "/"
        ? ""
        : parsed.pathname.replace(/\/+$/, "");

    return parsed
      .toString()
      .replace(/\/$/, "");
  } catch {
    return cleanValue(value);
  }
}

function getDomain(value = "") {
  if (!value) return "";

  try {
    return new URL(value)
      .hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return "";
  }
}

function scoreWebResult(lead, result) {
  const searchableText = normalizeText(
    [
      result.title,
      result.description,
      ...(result.extraSnippets || []),
    ]
      .filter(Boolean)
      .join(" ")
  );

  const normalizedName = normalizeText(
    lead.name
  );

  const normalizedCompany = normalizeText(
    lead.company
  );

  const normalizedPosition = normalizeText(
    lead.job_title
  );

  const city = normalizeText(
    cleanValue(lead.location)
      .split(",")[0]
  );

  let score = 0;
  const reasons = [];

  if (
    normalizedName &&
    searchableText.includes(normalizedName)
  ) {
    score += 40;
    reasons.push("Name found in result");
  }

  if (
    normalizedCompany &&
    searchableText.includes(normalizedCompany)
  ) {
    score += 30;
    reasons.push("Company found in result");
  }

  if (
    normalizedPosition &&
    searchableText.includes(normalizedPosition)
  ) {
    score += 15;
    reasons.push("Position found in result");
  }

  if (
    city &&
    searchableText.includes(city)
  ) {
    score += 10;
    reasons.push("Location found in result");
  }

  const domain = getDomain(result.url);

  if (
    domain.endsWith("linkedin.com") &&
    result.url?.includes("/in/")
  ) {
    score += 5;
    reasons.push(
      "Professional profile result"
    );
  }

  return {
    score: Math.min(score, 100),
    reasons,
  };
}

function deduplicateWebResults(
  results = []
) {
  const uniqueResults = new Map();

  for (const result of results) {
    const canonicalUrl = canonicalizeUrl(
      result.url
    );

    const domain = getDomain(result.url);

    const normalizedTitle = normalizeText(
      result.title
    );

    const key =
      canonicalUrl ||
      `${domain}|${normalizedTitle}`;

    if (!key) continue;

    const existing =
      uniqueResults.get(key);

    /*
     * Same URL multiple times aaye to
     * richer description wala result preserve hoga.
     */
    if (
      !existing ||
      cleanValue(result.description).length >
        cleanValue(
          existing.description
        ).length
    ) {
      uniqueResults.set(key, {
        ...result,
        url:
          canonicalUrl ||
          result.url,
        domain,
      });
    }
  }

  return [...uniqueResults.values()];
}

function createProviderError(
  message,
  code,
  status
) {
  const error = new Error(message);

  error.code = code;

  if (status) {
    error.status = status;
  }

  return error;
}

async function fetchTavilyResults(query) {
  if (!isTavilySearchEnabled()) {
    throw createProviderError(
      "Tavily search is disabled",
      "TAVILY_SEARCH_DISABLED"
    );
  }

  const apiKey = cleanValue(
    process.env.TAVILY_API_KEY
  );

  if (!apiKey) {
    throw createProviderError(
      "TAVILY_API_KEY is not configured",
      "TAVILY_API_KEY_MISSING"
    );
  }

  const normalizedQuery =
    cleanValue(query);

  if (!normalizedQuery) {
    return [];
  }

  let response;

  try {
    response = await fetch(
      TAVILY_SEARCH_ENDPOINT,
      {
        method: "POST",

        headers: {
          Accept: "application/json",
          "Content-Type":
            "application/json",
          Authorization:
            `Bearer ${apiKey}`,
        },

        body: JSON.stringify({
          query: normalizedQuery,
          topic: "general",
          search_depth: "basic",
          max_results: 10,
          include_answer: false,
          include_raw_content: false,
          include_images: false,
        }),

        signal:
          AbortSignal.timeout(12000),
      }
    );
  } catch (error) {
    if (
      error?.name === "AbortError" ||
      error?.name === "TimeoutError"
    ) {
      throw createProviderError(
        "Tavily search timed out",
        "TAVILY_TIMEOUT"
      );
    }

    throw createProviderError(
      "Unable to connect to Tavily",
      "TAVILY_NETWORK_ERROR"
    );
  }

  const responseData = await response
    .json()
    .catch(() => ({}));

  if (!response.ok) {
    let code = "TAVILY_API_ERROR";

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      code = "TAVILY_AUTH_ERROR";
    } else if (
      response.status === 429
    ) {
      code = "TAVILY_RATE_LIMITED";
    } else if (
      response.status === 400
    ) {
      code = "TAVILY_BAD_REQUEST";
    }

    throw createProviderError(
      responseData?.detail?.error ||
        responseData?.detail ||
        responseData?.message ||
        `Tavily search failed with status ${response.status}`,
      code,
      response.status
    );
  }

  if (
    !Array.isArray(responseData.results)
  ) {
    throw createProviderError(
      "Tavily returned an invalid response",
      "TAVILY_INVALID_RESPONSE"
    );
  }

  return responseData.results;
}

async function findLeadWebMatches(
  lead
) {
  const query =
    buildLeadSearchQuery(lead);

  const rawResults =
    await fetchTavilyResults(query);

  const normalizedResults =
    rawResults.map((result) => ({
      provider: "tavily",

      title: cleanValue(
        result.title
      ),

      url: cleanValue(
        result.url
      ),

      description: cleanValue(
        result.content
      ),

      extraSnippets: [],

      providerScore:
        typeof result.score === "number"
          ? result.score
          : null,
    }));

  const uniqueResults =
    deduplicateWebResults(
      normalizedResults
    );

  const scoredResults =
    uniqueResults
      .map((result) => {
        const match =
          scoreWebResult(
            lead,
            result
          );

        return {
          ...result,
          confidence:
            match.score,
          reasons:
            match.reasons,
        };
      })
      .sort(
        (first, second) =>
          second.confidence -
          first.confidence
      );

  const bestMatch =
    scoredResults[0] || null;

  const secondMatch =
    scoredResults[1] || null;

  let status = "not_found";

  if (bestMatch) {
    const hasCompetingMatch =
      secondMatch &&
      bestMatch.confidence -
        secondMatch.confidence <
        10;

    if (
      bestMatch.confidence >= 75 &&
      !hasCompetingMatch
    ) {
      status = "likely_match";
    } else {
      status = "needs_review";
    }
  }

  return {
    provider: "tavily",
    query,
    status,

    confidence:
      bestMatch?.confidence || 0,

    bestMatch,

    sources:
      scoredResults.slice(0, 5),

    totalUniqueResults:
      scoredResults.length,
  };
}

module.exports = {
  cleanValue,
  isTavilySearchEnabled,
  buildLeadSearchQuery,
  canonicalizeUrl,
  getDomain,
  scoreWebResult,
  deduplicateWebResults,
  fetchTavilyResults,

  /*
   * Temporary compatibility alias.
   * Existing code agar fetchBraveResults import
   * karta hai to break nahi hoga.
   */
  fetchBraveResults:
    fetchTavilyResults,

  findLeadWebMatches,
};