const {
  normalizeText,
} = require("./leadMatcher");

const {
  fetchPdlPerson,
} = require("./peopleDataLabsProvider");

const {
  findLeadWebMatches,
} = require("./webLeadProvider");

function cleanValue(value = "") {
  if (
    value === null ||
    value === undefined
  ) {
    return "";
  }

  return String(value)
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeEmail(value = "") {
  return cleanValue(value)
    .toLowerCase();
}

function normalizePhone(value = "") {
  return cleanValue(value)
    .replace(/\D/g, "");
}

function normalizeUrl(value = "") {
  const cleaned = cleanValue(value);

  if (!cleaned) {
    return "";
  }

  try {
    const valueWithProtocol =
      /^https?:\/\//i.test(cleaned)
        ? cleaned
        : `https://${cleaned}`;

    const parsed = new URL(
      valueWithProtocol
    );

    parsed.hash = "";

    parsed.hostname = parsed.hostname
      .toLowerCase()
      .replace(/^www\./, "");

    parsed.pathname =
      parsed.pathname === "/"
        ? ""
        : parsed.pathname.replace(
          /\/+$/,
          ""
        );

    return parsed
      .toString()
      .replace(/\/$/, "");
  } catch {
    return "";
  }
}

function uniqueValues(values = []) {
  return [
    ...new Set(
      values
        .map(cleanValue)
        .filter(Boolean)
    ),
  ];
}

function tokenize(value = "") {
  return new Set(
    normalizeText(value)
      .split(" ")
      .filter(Boolean)
  );
}

function tokenSimilarity(
  firstValue,
  secondValue
) {
  const firstTokens =
    tokenize(firstValue);

  const secondTokens =
    tokenize(secondValue);

  if (
    !firstTokens.size ||
    !secondTokens.size
  ) {
    return 0;
  }

  let intersection = 0;

  for (
    const token of firstTokens
  ) {
    if (
      secondTokens.has(token)
    ) {
      intersection += 1;
    }
  }

  const union = new Set([
    ...firstTokens,
    ...secondTokens,
  ]).size;

  return union
    ? intersection / union
    : 0;
}

function textValuesMatch(
  firstValue,
  secondValue,
  threshold = 0.8
) {
  const first =
    normalizeText(firstValue);

  const second =
    normalizeText(secondValue);

  if (!first || !second) {
    return false;
  }

  if (first === second) {
    return true;
  }

  if (
    first.includes(second) ||
    second.includes(first)
  ) {
    return true;
  }

  return (
    tokenSimilarity(
      first,
      second
    ) >= threshold
  );
}

function classifyConfidence(
  score
) {
  if (score >= 85) {
    return "strong_match";
  }

  if (score >= 60) {
    return "manual_review_required";
  }

  return "no_reliable_match";
}

function getLeadProfileUrl(
  lead = {}
) {

  return normalizeUrl(
    lead.linkedin_url ||
    lead.linkedinUrl ||
    lead.professional_profile ||
    lead.professionalProfile ||
    lead.profile ||
    ""
  );
}

function isFeatureEnabled(
  value = ""
) {
  return [
    "true",
    "1",
    "yes",
    "on",
  ].includes(
    cleanValue(value)
      .toLowerCase()
  );
}

function getRejectedProfileUrls(
  lead = {}
) {
  const rawUrls =
    Array.isArray(
      lead.rejected_profile_urls
    )
      ? lead.rejected_profile_urls
      : Array.isArray(
        lead.rejectedProfileUrls
      )
        ? lead.rejectedProfileUrls
        : [];

  return new Set(
    rawUrls
      .map(normalizeUrl)
      .filter(Boolean)
  );
}

function isRejectedProfileUrl(
  lead = {},
  value = ""
) {
  const url = normalizeUrl(value);

  if (!url) {
    return false;
  }

  return getRejectedProfileUrls(
    lead
  ).has(url);
}

function isLowQualityWebSource(
  source = {}
) {
  const url = normalizeUrl(
    source.url
  );

  if (!url) {
    return true;
  }

  /*
   * LinkedIn directory pages contain
   * lists of people, not one verified profile.
   */
  return url.includes(
    "linkedin.com/pub/dir/"
  );
}

function filterWebResultForLead(
  lead = {},
  webResult = {}
) {
  const filteredSources = (
    Array.isArray(webResult.sources)
      ? webResult.sources
      : []
  )
    .filter((source) => {
      const url = normalizeUrl(
        source.url
      );

      const confidence = Number(
        source.confidence
      ) || 0;

      return (
        url &&
        confidence >= 60 &&
        !isRejectedProfileUrl(
          lead,
          url
        ) &&
        !isLowQualityWebSource(
          source
        )
      );
    })
    .sort(
      (first, second) =>
        (Number(
          second.confidence
        ) || 0) -
        (Number(
          first.confidence
        ) || 0)
    );

  const bestMatch =
    filteredSources[0] || null;

  const secondMatch =
    filteredSources[1] || null;

  let status = "not_found";

  if (bestMatch) {
    const bestConfidence =
      Number(
        bestMatch.confidence
      ) || 0;

    const secondConfidence =
      Number(
        secondMatch?.confidence
      ) || 0;

    const hasCompetingMatch =
      Boolean(secondMatch) &&
      bestConfidence -
      secondConfidence <
      10;

    status =
      bestConfidence >= 75 &&
        !hasCompetingMatch
        ? "likely_match"
        : "needs_review";
  }

  return {
    ...webResult,

    status,

    confidence:
      Number(
        bestMatch?.confidence
      ) || 0,

    bestMatch,

    sources: filteredSources,

    totalUniqueResults:
      filteredSources.length,
  };
}

function getPdlLikelihoodPoints(
  likelihood
) {
  const value =
    Number(likelihood) || 0;

  if (value >= 10) return 20;
  if (value === 9) return 17;
  if (value === 8) return 14;
  if (value === 7) return 10;
  if (value === 6) return 6;

  return 0;
}

function scorePdlCandidate(
  lead = {},
  candidate = {}
) {
  let score = 0;

  const reasons = [];
  const matchedFields = [];
  const conflictingFields = [];

  function addMatch(
    field,
    points,
    reason
  ) {
    score += points;

    matchedFields.push(field);
    reasons.push(reason);
  }

  function addConflict(
    field,
    points,
    reason
  ) {
    score -= points;

    conflictingFields.push(
      field
    );

    reasons.push(reason);
  }

  const leadEmail =
    normalizeEmail(lead.email);

  const candidateEmails =
    uniqueValues([
      candidate.workEmail,
      candidate.personalEmail,
      ...(
        candidate.personalEmails ||
        []
      ),
    ]).map(normalizeEmail);

  if (
    leadEmail &&
    candidateEmails.length
  ) {
    if (
      candidateEmails.includes(
        leadEmail
      )
    ) {
      addMatch(
        "email",
        70,
        "Exact email match"
      );
    } else {
      addConflict(
        "email",
        35,
        "Returned email conflicts with the uploaded lead"
      );
    }
  }

  const leadPhone =
    normalizePhone(lead.phone);

  const candidatePhone =
    normalizePhone(
      candidate.phone
    );

  if (
    leadPhone &&
    candidatePhone
  ) {
    if (
      leadPhone ===
      candidatePhone
    ) {
      addMatch(
        "phone",
        70,
        "Exact phone match"
      );
    } else {
      addConflict(
        "phone",
        35,
        "Returned phone conflicts with the uploaded lead"
      );
    }
  }

  const leadProfile =
    getLeadProfileUrl(lead);

  const candidateProfile =
    normalizeUrl(
      candidate.linkedinUrl
    );

  if (
    leadProfile &&
    candidateProfile
  ) {
    if (
      leadProfile ===
      candidateProfile
    ) {
      addMatch(
        "professional_profile",
        75,
        "Exact professional profile match"
      );
    } else {
      addConflict(
        "professional_profile",
        40,
        "Returned professional profile conflicts with the uploaded lead"
      );
    }
  }

  if (
    cleanValue(lead.name) &&
    cleanValue(
      candidate.fullName
    )
  ) {
    if (
      textValuesMatch(
        lead.name,
        candidate.fullName,
        0.75
      )
    ) {
      addMatch(
        "name",
        25,
        "Name matches the uploaded lead"
      );
    } else {
      addConflict(
        "name",
        40,
        "Returned name does not match the uploaded lead"
      );
    }
  }

  if (
    cleanValue(lead.company) &&
    cleanValue(
      candidate.company
    )
  ) {
    if (
      textValuesMatch(
        lead.company,
        candidate.company,
        0.7
      )
    ) {
      addMatch(
        "company",
        20,
        "Company matches the uploaded lead"
      );
    } else {
      addConflict(
        "company",
        25,
        "Returned company conflicts with the uploaded lead"
      );
    }
  }

  if (
    cleanValue(
      lead.job_title
    ) &&
    cleanValue(
      candidate.jobTitle
    )
  ) {
    if (
      textValuesMatch(
        lead.job_title,
        candidate.jobTitle,
        0.55
      )
    ) {
      addMatch(
        "job_title",
        10,
        "Job title matches the uploaded lead"
      );
    } else {
      addConflict(
        "job_title",
        10,
        "Returned job title differs from the uploaded lead"
      );
    }
  }

  if (
    cleanValue(
      lead.location
    ) &&
    cleanValue(
      candidate.location
    )
  ) {
    const leadCity =
      cleanValue(
        lead.location
      ).split(",")[0];

    const candidateCity =
      cleanValue(
        candidate.location
      ).split(",")[0];

    if (
      textValuesMatch(
        leadCity,
        candidateCity,
        0.65
      )
    ) {
      addMatch(
        "location",
        10,
        "Location matches the uploaded lead"
      );
    } else {
      addConflict(
        "location",
        8,
        "Returned location differs from the uploaded lead"
      );
    }
  }

  const likelihoodPoints =
    getPdlLikelihoodPoints(
      candidate.likelihood
    );

  if (likelihoodPoints) {
    score += likelihoodPoints;

    reasons.push(
      `PDL likelihood ${candidate.likelihood}/10`
    );
  }

  score = Math.max(
    0,
    Math.min(score, 100)
  );

  const criticalConflict =
    conflictingFields.some(
      (field) =>
        [
          "name",
          "email",
          "phone",
          "professional_profile",
        ].includes(field)
    );

  return {
    provider: "pdl",
    score,
    status:
      classifyConfidence(score),
    reasons:
      uniqueValues(reasons),

    matchedFields:
      uniqueValues(
        matchedFields
      ),

    conflictingFields:
      uniqueValues(
        conflictingFields
      ),

    criticalConflict,
    candidate,
  };
}

function scoreWebCandidate(
  lead = {},
  webResult = {}
) {
  const bestMatch =
    webResult.bestMatch || null;

  const score = Math.max(
    0,
    Math.min(
      Number(
        webResult.confidence
      ) || 0,
      100
    )
  );

  const reasons =
    uniqueValues([
      ...(
        bestMatch?.reasons ||
        []
      ),

      ...(
        score < 30
          ? [
            "Web result has weak identity evidence",
          ]
          : []
      ),
    ]);

  const reasonToField = {
    "Name found in result":
      "name",

    "Company found in result":
      "company",

    "Position found in result":
      "job_title",

    "Location found in result":
      "location",

    "Professional profile result":
      "professional_profile",
  };

  const matchedFields =
    uniqueValues(
      reasons
        .map(
          (reason) =>
            reasonToField[
            reason
            ]
        )
        .filter(Boolean)
    );

  return {
    provider: "tavily",
    score,
    status:
      classifyConfidence(score),
    reasons,
    matchedFields,
    conflictingFields: [],
    criticalConflict: false,
    candidate: bestMatch,
    result: webResult,
  };
}

function buildPdlSuggestions(
  lead,
  scoredPdl
) {
  if (!scoredPdl?.candidate) {
    return [];
  }

  const candidate =
    scoredPdl.candidate;

  const sources =
    uniqueValues(
      candidate.sourceUrls ||
      []
    );

  const candidateFields = [
    [
      "name",
      lead.name,
      candidate.fullName,
    ],

    [
      "company",
      lead.company,
      candidate.company,
    ],

    [
      "job_title",
      lead.job_title,
      candidate.jobTitle,
    ],

    [
      "location",
      lead.location,
      candidate.location,
    ],

    [
      "email",
      lead.email,
      candidate.workEmail ||
      candidate.personalEmail,
    ],

    [
      "phone",
      lead.phone,
      candidate.phone,
    ],

    [
      "professional_profile",
      getLeadProfileUrl(lead),
      candidate.linkedinUrl,
    ],
  ];

  return candidateFields
    .filter(
      (
        [
          ,
          ,
          suggestedValue,
        ]
      ) =>
        cleanValue(
          suggestedValue
        )
    )
    .filter(
      (
        [
          field,
          currentValue,
          suggestedValue,
        ]
      ) => {

        if (
          field ===
          "professional_profile" &&
          isRejectedProfileUrl(
            lead,
            suggestedValue
          )
        ) {
          return false;
        }

        if (
          !cleanValue(
            currentValue
          )
        ) {
          return true;
        }

        if (
          field === "email"
        ) {
          return (
            normalizeEmail(
              currentValue
            ) !==
            normalizeEmail(
              suggestedValue
            )
          );
        }

        if (
          field === "phone"
        ) {
          return (
            normalizePhone(
              currentValue
            ) !==
            normalizePhone(
              suggestedValue
            )
          );
        }

        if (
          field ===
          "professional_profile"
        ) {
          return (
            normalizeUrl(
              currentValue
            ) !==
            normalizeUrl(
              suggestedValue
            )
          );
        }

        return !textValuesMatch(
          currentValue,
          suggestedValue,
          0.9
        );
      }
    )
    .map(
      (
        [
          field,
          currentValue,
          suggestedValue,
        ]
      ) => {
        const identityField =
          [
            "email",
            "phone",
            "professional_profile",
          ].includes(field);

        const confidence =
          Math.min(
            100,
            scoredPdl.score +
            (
              identityField
                ? 5
                : 0
            )
          );

        return {
          field,

          currentValue:
            cleanValue(
              currentValue
            ),

          suggestedValue:
            cleanValue(
              suggestedValue
            ),

          confidence,

          providers: [
            "pdl",
          ],

          sourceUrls:
            sources,

          reasons:
            scoredPdl.reasons,

          conflict:
            scoredPdl
              .conflictingFields
              .includes(field),

          status:
            confidence >= 85 &&
              !scoredPdl
                .conflictingFields
                .includes(field)
              ? "safe_to_accept"
              : "manual_review_required",
        };
      }
    );
}

function buildWebSuggestions(
  lead,
  scoredWeb
) {
  if (!scoredWeb) {
    return [];
  }

  const webSources =
    Array.isArray(
      scoredWeb?.result?.sources
    )
      ? scoredWeb.result.sources
      : [];

  const linkedinSource =
    webSources.find((source) => {
      const url =
        normalizeUrl(source?.url);

      return (
        url &&
        url.includes(
          "linkedin.com/in/"
        ) &&
        Number(
          source?.confidence
        ) >= 60 &&
        url !==
          getLeadProfileUrl(lead) &&
        !isRejectedProfileUrl(
          lead,
          url
        )
      );
    });

  const candidateUrl =
    normalizeUrl(
      scoredWeb?.candidate?.url
    );

  const fallbackCandidate =
    candidateUrl &&
    candidateUrl.includes(
      "linkedin.com/in/"
    ) &&
    candidateUrl !==
      getLeadProfileUrl(lead) &&
    !isRejectedProfileUrl(
      lead,
      candidateUrl
    )
      ? {
          url: candidateUrl,
          confidence:
            scoredWeb.score,
        }
      : null;

  const profile =
    linkedinSource ||
    fallbackCandidate;

  if (!profile) {
    return [];
  }

  const profileUrl =
    normalizeUrl(profile.url);

  const confidence =
    Math.max(
      0,
      Math.min(
        Number(
          profile.confidence
        ) ||
          scoredWeb.score ||
          0,
        100
      )
    );

  return [
    {
      field:
        "professional_profile",

      currentValue:
        getLeadProfileUrl(lead),

      suggestedValue:
        profileUrl,

      confidence,

      providers: [
        "tavily",
      ],

      sourceUrls: [
        profileUrl,
      ],

      reasons:
        scoredWeb.reasons,

      conflict: false,

      status:
        confidence >= 85
          ? "safe_to_accept"
          : "manual_review_required",
    },
  ];
}

function suggestionKey(
  field,
  value
) {
  if (field === "email") {
    return normalizeEmail(
      value
    );
  }

  if (field === "phone") {
    return normalizePhone(
      value
    );
  }

  if (
    field ===
    "professional_profile"
  ) {
    return normalizeUrl(
      value
    );
  }

  return normalizeText(value);
}

function mergeSuggestions(
  suggestions = []
) {
  const grouped =
    new Map();

  for (
    const suggestion of
    suggestions
  ) {
    if (
      !suggestion?.field ||
      !cleanValue(
        suggestion
          .suggestedValue
      )
    ) {
      continue;
    }

    if (
      !grouped.has(
        suggestion.field
      )
    ) {
      grouped.set(
        suggestion.field,
        []
      );
    }

    grouped
      .get(
        suggestion.field
      )
      .push(suggestion);
  }

  const merged = [];
  const conflictingFields =
    [];

  for (
    const [
      field,
      fieldSuggestions,
    ] of grouped.entries()
  ) {
    const byValue =
      new Map();

    for (
      const suggestion of
      fieldSuggestions
    ) {
      const key =
        suggestionKey(
          field,
          suggestion
            .suggestedValue
        );

      if (!key) {
        continue;
      }

      const existing =
        byValue.get(key);

      if (!existing) {
        byValue.set(
          key,
          {
            ...suggestion,

            providers:
              uniqueValues(
                suggestion
                  .providers ||
                []
              ),

            sourceUrls:
              uniqueValues(
                suggestion
                  .sourceUrls ||
                []
              ),

            reasons:
              uniqueValues(
                suggestion
                  .reasons ||
                []
              ),
          }
        );

        continue;
      }

      existing.providers =
        uniqueValues([
          ...existing.providers,

          ...(
            suggestion
              .providers ||
            []
          ),
        ]);

      existing.sourceUrls =
        uniqueValues([
          ...existing.sourceUrls,

          ...(
            suggestion
              .sourceUrls ||
            []
          ),
        ]);

      existing.reasons =
        uniqueValues([
          ...existing.reasons,

          ...(
            suggestion
              .reasons ||
            []
          ),
        ]);

      existing.confidence =
        Math.min(
          100,

          Math.max(
            existing
              .confidence,

            suggestion
              .confidence
          ) + 5
        );

      existing.status =
        existing.confidence >=
          85 &&
          !existing.conflict
          ? "safe_to_accept"
          : "manual_review_required";
    }

    const values = [
      ...byValue.values(),
    ].sort(
      (
        first,
        second
      ) =>
        second.confidence -
        first.confidence
    );

    if (!values.length) {
      continue;
    }

    if (
      values.length === 1
    ) {
      merged.push(
        values[0]
      );

      continue;
    }

    conflictingFields.push(
      field
    );

    const [
      best,
      ...alternatives
    ] = values;

    merged.push({
      ...best,

      conflict: true,

      status:
        "manual_review_required",

      alternatives:
        alternatives.map(
          (item) => ({
            suggestedValue:
              item
                .suggestedValue,

            confidence:
              item.confidence,

            providers:
              item.providers,

            sourceUrls:
              item.sourceUrls,
          })
        ),
    });
  }

  return {
    suggestions: merged,

    conflictingFields:
      uniqueValues(
        conflictingFields
      ),
  };
}

function calculateProviderAgreement(
  scoredPdl,
  scoredWeb
) {
  if (
    !scoredPdl?.candidate ||
    !scoredWeb?.candidate
  ) {
    return {
      points: 0,
      reasons: [],
    };
  }

  const pdl =
    scoredPdl.candidate;

  const web =
    scoredWeb.candidate;

  const webText = [
    web.title,
    web.description,
    ...(
      web.extraSnippets ||
      []
    ),
  ]
    .filter(Boolean)
    .join(" ");

  let points = 0;
  const reasons = [];

  const pdlProfile =
    normalizeUrl(
      pdl.linkedinUrl
    );

  const webProfile =
    normalizeUrl(web.url);

  if (
    pdlProfile &&
    webProfile &&
    pdlProfile ===
    webProfile
  ) {
    points += 15;

    reasons.push(
      "PDL and Tavily found the same professional profile"
    );
  }

  if (
    pdl.fullName &&
    normalizeText(
      webText
    ).includes(
      normalizeText(
        pdl.fullName
      )
    )
  ) {
    points += 5;

    reasons.push(
      "PDL and Tavily agree on the person name"
    );
  }

  if (
    pdl.company &&
    normalizeText(
      webText
    ).includes(
      normalizeText(
        pdl.company
      )
    )
  ) {
    points += 5;

    reasons.push(
      "PDL and Tavily agree on the company"
    );
  }

  return {
    points:
      Math.min(
        points,
        20
      ),

    reasons,
  };
}

function mapProviderError(
  error,
  provider
) {
  const code =
    cleanValue(error?.code) ||
    `${provider.toUpperCase()}_ERROR`;

  return {
    provider,
    code,

    message:
      cleanValue(
        error?.message
      ) ||
      `${provider} provider failed`,
  };
}

function getPdlFallbackReason(
  pdlResult,
  scoredPdl,
  pdlError
) {
  if (pdlError) {
    return pdlError.code
      .toLowerCase();
  }

  if (
    !pdlResult ||
    pdlResult.status ===
    "not_found"
  ) {
    return "pdl_not_found";
  }

  if (
    scoredPdl?.criticalConflict
  ) {
    return "pdl_identity_conflict";
  }

  if (
    (
      scoredPdl?.score ||
      0
    ) < 85
  ) {
    return "pdl_low_confidence";
  }

  return "";
}

function safePdlCandidate(
  scoredPdl
) {
  const candidate =
    scoredPdl?.candidate;

  if (!candidate) {
    return null;
  }

  return {
    provider: "pdl",

    confidence:
      scoredPdl.score,

    status:
      scoredPdl.status,

    reasons:
      scoredPdl.reasons,

    matchedFields:
      scoredPdl
        .matchedFields,

    conflictingFields:
      scoredPdl
        .conflictingFields,

    data: {
      fullName:
        cleanValue(
          candidate.fullName
        ),

      company:
        cleanValue(
          candidate.company
        ),

      jobTitle:
        cleanValue(
          candidate.jobTitle
        ),

      location:
        cleanValue(
          candidate.location
        ),

      workEmail:
        cleanValue(
          candidate.workEmail
        ),

      personalEmail:
        cleanValue(
          candidate.personalEmail
        ),

      phone:
        cleanValue(
          candidate.phone
        ),

      linkedinUrl:
        normalizeUrl(
          candidate.linkedinUrl
        ),

      likelihood:
        Number(
          candidate.likelihood
        ) || null,

      sourceUrls:
        uniqueValues(
          candidate
            .sourceUrls ||
          []
        ),
    },
  };
}

function safeWebCandidate(
  scoredWeb
) {
  const candidate =
    scoredWeb?.candidate;

  if (!candidate) {
    return null;
  }

  return {
    provider: "tavily",

    confidence:
      scoredWeb.score,

    status:
      scoredWeb.status,

    reasons:
      scoredWeb.reasons,

    matchedFields:
      scoredWeb
        .matchedFields,

    conflictingFields:
      scoredWeb
        .conflictingFields,

    data: {
      title:
        cleanValue(
          candidate.title
        ),

      url:
        normalizeUrl(
          candidate.url
        ),

      description:
        cleanValue(
          candidate.description
        ),

      domain:
        cleanValue(
          candidate.domain
        ),
    },
  };
}

async function enrichLead(
  lead = {},
  dependencies = {}
) {
  if (
    !lead ||
    typeof lead !==
    "object" ||
    Array.isArray(lead)
  ) {
    const error =
      new Error(
        "A valid lead object is required"
      );

    error.code =
      "INVALID_LEAD";

    throw error;
  }

  const hasIdentifier =
    Boolean(
      cleanValue(
        lead.email
      ) ||

      cleanValue(
        lead.phone
      ) ||

      getLeadProfileUrl(
        lead
      ) ||

      (
        cleanValue(
          lead.name
        ) &&

        (
          cleanValue(
            lead.company
          ) ||

          cleanValue(
            lead.location
          )
        )
      )
    );

  if (!hasIdentifier) {
    const error =
      new Error(
        "The lead does not contain enough identifying information"
      );

    error.code =
      "INSUFFICIENT_LEAD_DATA";

    throw error;
  }

  const hasInjectedPdlLookup =
    typeof dependencies
      .fetchPdlPerson ===
    "function";

  const pdlEnabled =
    hasInjectedPdlLookup ||
    isFeatureEnabled(
      process.env
        .PDL_ENRICHMENT_ENABLED
    );

  const pdlLookup =
    dependencies.fetchPdlPerson ||
    fetchPdlPerson;

  const webLookup =
    dependencies
      .findLeadWebMatches ||
    findLeadWebMatches;

  const providersAttempted = [];
  const warnings = [];

  let pdlResult = null;
  let scoredPdl = null;
  let pdlError = null;
  let fallbackReason = "";

  if (pdlEnabled) {
    providersAttempted.push(
      "pdl"
    );

    try {
      pdlResult =
        await pdlLookup(lead);

      if (
        pdlResult?.status ===
        "found" &&
        pdlResult.match
      ) {
        scoredPdl =
          scorePdlCandidate(
            lead,
            pdlResult.match
          );

        const pdlProfile =
          normalizeUrl(
            scoredPdl?.candidate
              ?.linkedinUrl
          );

        /*
         * A rejected profile must not
         * be reused by any provider.
         */
        if (
          pdlProfile &&
          isRejectedProfileUrl(
            lead,
            pdlProfile
          )
        ) {
          pdlResult = {
            status: "not_found",
          };

          scoredPdl = null;
        }
      }
    } catch (error) {
      pdlError =
        mapProviderError(
          error,
          "pdl"
        );

      warnings.push(
        pdlError
      );
    }


    fallbackReason =
      getPdlFallbackReason(
        pdlResult,
        scoredPdl,
        pdlError
      );
  } else {
    fallbackReason =
      "pdl_disabled";
  }

  const shouldUseTavily =
    Boolean(fallbackReason);

  let webResult = null;
  let scoredWeb = null;

  if (shouldUseTavily) {
    providersAttempted.push(
      "tavily"
    );

    try {
      const rawWebResult =
        await webLookup(lead);

      webResult =
        filterWebResultForLead(
          lead,
          rawWebResult
        );

      scoredWeb =
        scoreWebCandidate(
          lead,
          webResult
        );
    } catch (error) {
      warnings.push(
        mapProviderError(
          error,
          "tavily"
        )
      );
    }
  }

  let agreement = {
    points: 0,
    reasons: [],
  };

  if (
    scoredPdl &&
    scoredWeb
  ) {
    agreement =
      calculateProviderAgreement(
        scoredPdl,
        scoredWeb
      );

    if (
      agreement.points
    ) {
      scoredPdl = {
        ...scoredPdl,

        score:
          Math.min(
            100,

            scoredPdl.score +
            agreement.points
          ),

        reasons:
          uniqueValues([
            ...scoredPdl
              .reasons,

            ...agreement
              .reasons,
          ]),
      };

      scoredPdl.status =
        classifyConfidence(
          scoredPdl.score
        );
    }
  }

  const pdlSuggestions =
    buildPdlSuggestions(
      lead,
      scoredPdl
    );

  const webSuggestions =
    buildWebSuggestions(
      lead,
      scoredWeb
    );

  const mergedSuggestions =
    mergeSuggestions([
      ...pdlSuggestions,
      ...webSuggestions,
    ]);

  const confidenceScore =
    Math.max(
      scoredPdl?.score || 0,
      scoredWeb?.score || 0
    );

  const status =
    classifyConfidence(
      confidenceScore
    );

  let providerUsed = null;

  if (
    scoredPdl &&
    scoredWeb &&
    agreement.points
  ) {
    providerUsed =
      "pdl+tavily";
  } else if (
    (
      scoredPdl?.score ||
      0
    ) >=
    (
      scoredWeb?.score ||
      0
    ) &&
    scoredPdl
  ) {
    providerUsed = "pdl";
  } else if (scoredWeb) {
    providerUsed =
      "tavily";
  }

  const matchedFields =
    uniqueValues([
      ...(
        scoredPdl
          ?.matchedFields ||
        []
      ),

      ...(
        scoredWeb
          ?.matchedFields ||
        []
      ),
    ]);

  const conflictingFields =
    uniqueValues([
      ...(
        scoredPdl
          ?.conflictingFields ||
        []
      ),

      ...(
        scoredWeb
          ?.conflictingFields ||
        []
      ),

      ...mergedSuggestions
        .conflictingFields,
    ]);

  const reasons =
    uniqueValues([
      ...(
        scoredPdl
          ?.reasons ||
        []
      ),

      ...(
        scoredWeb
          ?.reasons ||
        []
      ),
    ]);

  const sources = [];

  for (
    const sourceUrl of
    scoredPdl?.candidate?.sourceUrls || []
  ) {
    const url = normalizeUrl(sourceUrl);

    if (
      !url ||
      isRejectedProfileUrl(
        lead,
        url
      )
    ) {
      continue;
    }

    sources.push({
      provider: "pdl",
      title: "People Data Labs source",
      url,
    });
  }

  for (
    const source of
    webResult?.sources || []
  ) {
    const url = normalizeUrl(
      source.url
    );

    const confidence =
      Number(source.confidence) || 0;

    if (
      !url ||
      confidence < 60 ||
      isRejectedProfileUrl(
        lead,
        url
      ) ||
      isLowQualityWebSource(
        source
      )
    ) {
      continue;
    }

    sources.push({
      provider: "tavily",
      title:
        cleanValue(source.title) ||
        url,
      url,
      confidence,
    });
  }

  const sourceMap = new Map();

  for (const source of sources) {
    if (!sourceMap.has(source.url)) {
      sourceMap.set(
        source.url,
        source
      );
    }
  }

  return {
    success: true,
    status,
    confidenceScore,
    providerUsed,
    providersAttempted,

    fallbackTriggered:
      shouldUseTavily,

    fallbackReason:
      shouldUseTavily
        ? fallbackReason
        : null,

    matchedFields,
    conflictingFields,
    reasons,

    suggestedUpdates:
      mergedSuggestions.suggestions,

    candidates: [
      safePdlCandidate(scoredPdl),
      safeWebCandidate(scoredWeb),
    ].filter(Boolean),

    sources: [
      ...sourceMap.values(),
    ],

    warnings,
  };
}

module.exports = {
  cleanValue,
  normalizeEmail,
  normalizePhone,
  normalizeUrl,
  tokenSimilarity,
  textValuesMatch,
  classifyConfidence,
  getLeadProfileUrl,
  getPdlLikelihoodPoints,
  scorePdlCandidate,
  scoreWebCandidate,
  buildPdlSuggestions,
  buildWebSuggestions,
  mergeSuggestions,
  calculateProviderAgreement,
  enrichLead,
  isFeatureEnabled,
  getRejectedProfileUrls,
  isRejectedProfileUrl,
  isLowQualityWebSource,
  filterWebResultForLead,
};
