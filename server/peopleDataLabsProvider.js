const PDL_PERSON_ENRICH_ENDPOINT =
  "https://api.peopledatalabs.com/v5/person/enrich";

function cleanValue(value = "") {
  if (
    value === null ||
    value === undefined ||
    typeof value === "boolean"
  ) {
    return "";
  }

  return String(value)
    .replace(/\s+/g, " ")
    .trim();
}

function isPdlEnrichmentEnabled() {
  return ["true", "1", "yes", "on"].includes(
    String(
      process.env.PDL_ENRICHMENT_ENABLED ||
        ""
    )
      .trim()
      .toLowerCase()
  );
}

function getPdlMinLikelihood() {
  const configuredValue = Number.parseInt(
    process.env.PDL_MIN_LIKELIHOOD ||
      "6",
    10
  );

  if (
    !Number.isInteger(configuredValue) ||
    configuredValue < 1 ||
    configuredValue > 10
  ) {
    return 6;
  }

  return configuredValue;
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

function getStringArray(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return [
    ...new Set(
      value
        .map(cleanValue)
        .filter(Boolean)
    ),
  ];
}

function getProfileInput(lead = {}) {
  const possibleProfiles = [
    lead.linkedin_url,
    lead.linkedinUrl,
    lead.professional_profile,
    lead.professionalProfile,
    lead.profile,
  ]
    .map(normalizeUrl)
    .filter(Boolean);

  return [
    ...new Set(possibleProfiles),
  ];
}

function hasSufficientPdlInput(
  parameters = {}
) {
  if (
    cleanValue(parameters.email) ||
    cleanValue(parameters.phone)
  ) {
    return true;
  }

  if (
    Array.isArray(parameters.profile) &&
    parameters.profile.length > 0
  ) {
    return true;
  }

  const hasName =
    Boolean(cleanValue(parameters.name));

  const hasSupportingIdentity =
    Boolean(
      cleanValue(parameters.company) ||
        cleanValue(parameters.location)
    );

  return (
    hasName && hasSupportingIdentity
  );
}

function buildPdlRequestParams(
  lead = {}
) {
  const parameters = {
    name: cleanValue(lead.name),
    company: cleanValue(lead.company),
    location: cleanValue(
      lead.location
    ),
    email: cleanValue(lead.email),
    phone: cleanValue(lead.phone),
    profile: getProfileInput(lead),

    min_likelihood:
      getPdlMinLikelihood(),

    include_if_matched: true,
    titlecase: true,
  };

  for (const key of Object.keys(
    parameters
  )) {
    const value = parameters[key];

    if (
      value === "" ||
      value === null ||
      value === undefined ||
      (Array.isArray(value) &&
        value.length === 0)
    ) {
      delete parameters[key];
    }
  }

  return parameters;
}

function createPdlError(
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

function getFirstPhone(data = {}) {
  const mobilePhone = cleanValue(
    data.mobile_phone
  );

  if (mobilePhone) {
    return mobilePhone;
  }

  const possiblePhoneLists = [
    data.phone_numbers,
    data.phones,
  ];

  for (const list of possiblePhoneLists) {
    if (!Array.isArray(list)) {
      continue;
    }

    for (const item of list) {
      if (typeof item === "string") {
        const phone = cleanValue(item);

        if (phone) {
          return phone;
        }
      }

      if (
        item &&
        typeof item === "object"
      ) {
        const phone = cleanValue(
          item.number ||
            item.phone ||
            item.value
        );

        if (phone) {
          return phone;
        }
      }
    }
  }

  return "";
}

function normalizeProfiles(data = {}) {
  const profiles = [];

  const directProfiles = [
    {
      network: "linkedin",
      url: data.linkedin_url,
    },
    {
      network: "twitter",
      url: data.twitter_url,
    },
    {
      network: "github",
      url: data.github_url,
    },
    {
      network: "facebook",
      url: data.facebook_url,
    },
  ];

  for (const profile of directProfiles) {
    const url = normalizeUrl(
      profile.url
    );

    if (!url) {
      continue;
    }

    profiles.push({
      network: profile.network,
      url,
    });
  }

  if (Array.isArray(data.profiles)) {
    for (const profile of data.profiles) {
      if (
        !profile ||
        typeof profile !== "object"
      ) {
        continue;
      }

      const url = normalizeUrl(
        profile.url
      );

      if (!url) {
        continue;
      }

      profiles.push({
        network: cleanValue(
          profile.network
        ),
        url,
      });
    }
  }

  const uniqueProfiles = new Map();

  for (const profile of profiles) {
    uniqueProfiles.set(
      profile.url,
      profile
    );
  }

  return [
    ...uniqueProfiles.values(),
  ];
}

function normalizePdlPersonResponse(
  responseData = {}
) {
  const data =
    responseData.data &&
    typeof responseData.data === "object"
      ? responseData.data
      : {};

  const personalEmails =
    getStringArray(
      data.personal_emails
    );

  const recommendedPersonalEmail =
    cleanValue(
      data.recommended_personal_email
    );

  const workEmail = cleanValue(
    data.work_email
  );

  const linkedinUrl = normalizeUrl(
    data.linkedin_url
  );

  const professionalProfiles =
    normalizeProfiles(data);

  const companyWebsite =
    normalizeUrl(
      data.job_company_website
    );

  const companyLinkedinUrl =
    normalizeUrl(
      data.job_company_linkedin_url
    );

  const sourceUrls = [
    linkedinUrl,
    companyWebsite,
    companyLinkedinUrl,
    ...professionalProfiles.map(
      (profile) => profile.url
    ),
  ].filter(Boolean);

  const restrictedFields = [];

  if (
    typeof data.work_email ===
    "boolean"
  ) {
    restrictedFields.push(
      "work_email"
    );
  }

  if (
    typeof data.mobile_phone ===
    "boolean"
  ) {
    restrictedFields.push(
      "mobile_phone"
    );
  }

  if (
    typeof data.personal_emails ===
    "boolean"
  ) {
    restrictedFields.push(
      "personal_emails"
    );
  }

  return {
    provider: "pdl",

    providerRecordId: cleanValue(
      data.id
    ),

    likelihood:
      Number.isInteger(
        responseData.likelihood
      )
        ? responseData.likelihood
        : null,

    matched: getStringArray(
      responseData.matched
    ),

    fullName: cleanValue(
      data.full_name
    ),

    firstName: cleanValue(
      data.first_name
    ),

    lastName: cleanValue(
      data.last_name
    ),

    company: cleanValue(
      data.job_company_name
    ),

    jobTitle: cleanValue(
      data.job_title
    ),

    location: cleanValue(
      data.location_name
    ),

    workEmail,

    personalEmail:
      recommendedPersonalEmail ||
      personalEmails[0] ||
      "",

    personalEmails,

    phone: getFirstPhone(data),

    linkedinUrl,

    professionalProfiles,

    companyWebsite,

    companyLinkedinUrl,

    sourceUrls: [
      ...new Set(sourceUrls),
    ],

    restrictedFields,

    evidence: {
      jobLastVerified: cleanValue(
        data.job_last_verified
      ),

      jobLastChanged: cleanValue(
        data.job_last_changed
      ),

      industry: cleanValue(
        data.industry
      ),

      companyIndustry: cleanValue(
        data.job_company_industry
      ),
    },
  };
}

async function fetchPdlPerson(lead = {}) {
  if (!isPdlEnrichmentEnabled()) {
    throw createPdlError(
      "People Data Labs enrichment is disabled",
      "PDL_ENRICHMENT_DISABLED"
    );
  }

  const apiKey = cleanValue(
    process.env.PDL_API_KEY
  );

  if (!apiKey) {
    throw createPdlError(
      "PDL_API_KEY is not configured",
      "PDL_API_KEY_MISSING"
    );
  }

  const parameters =
    buildPdlRequestParams(lead);

  if (
    !hasSufficientPdlInput(
      parameters
    )
  ) {
    throw createPdlError(
      "The lead does not contain enough information for PDL enrichment",
      "PDL_INSUFFICIENT_INPUT"
    );
  }

  let response;

  try {
    response = await fetch(
      PDL_PERSON_ENRICH_ENDPOINT,
      {
        method: "POST",

        headers: {
          Accept: "application/json",

          "Content-Type":
            "application/json",

          "X-Api-Key": apiKey,
        },

        body: JSON.stringify(
          parameters
        ),

        signal:
          AbortSignal.timeout(12000),
      }
    );
  } catch (error) {
    if (
      error?.name === "AbortError" ||
      error?.name === "TimeoutError"
    ) {
      throw createPdlError(
        "People Data Labs request timed out",
        "PDL_TIMEOUT"
      );
    }

    throw createPdlError(
      "Unable to connect to People Data Labs",
      "PDL_NETWORK_ERROR"
    );
  }

  const responseData = await response
    .json()
    .catch(() => ({}));

  if (response.status === 404) {
    return {
      provider: "pdl",
      status: "not_found",
      match: null,
      likelihood: 0,
      matched: [],
    };
  }

  if (!response.ok) {
    let code = "PDL_API_ERROR";

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      code = "PDL_AUTH_ERROR";
    } else if (
      response.status === 429
    ) {
      code = "PDL_RATE_LIMITED";
    } else if (
      response.status === 402
    ) {
      code = "PDL_CREDIT_ERROR";
    } else if (
      response.status === 400
    ) {
      code = "PDL_BAD_REQUEST";
    }

    const message =
      responseData?.error?.message ||
      responseData?.message ||
      responseData?.error ||
      `PDL enrichment failed with status ${response.status}`;

    throw createPdlError(
      typeof message === "string"
        ? message
        : `PDL enrichment failed with status ${response.status}`,
      code,
      response.status
    );
  }

  if (
    !responseData.data ||
    typeof responseData.data !==
      "object"
  ) {
    throw createPdlError(
      "People Data Labs returned an invalid response",
      "PDL_INVALID_RESPONSE"
    );
  }

  const normalizedMatch =
    normalizePdlPersonResponse(
      responseData
    );

  return {
    provider: "pdl",
    status: "found",
    likelihood:
      normalizedMatch.likelihood ||
      0,
    matched:
      normalizedMatch.matched,
    match: normalizedMatch,
  };
}

module.exports = {
  cleanValue,
  isPdlEnrichmentEnabled,
  getPdlMinLikelihood,
  normalizeUrl,
  getStringArray,
  getProfileInput,
  hasSufficientPdlInput,
  buildPdlRequestParams,
  getFirstPhone,
  normalizeProfiles,
  normalizePdlPersonResponse,
  fetchPdlPerson,
};