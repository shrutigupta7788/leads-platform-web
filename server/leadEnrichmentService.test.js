const test =
  require("node:test");

const assert =
  require(
    "node:assert/strict"
  );

const {
  classifyConfidence,
  scorePdlCandidate,
  mergeSuggestions,
  enrichLead,
} = require(
  "./leadEnrichmentService"
);

const lead = {
  name: "Giulia Quadri",

  company:
    "SARG ORIENTATION TECHNOLOGY",

  job_title:
    "Head of Sales",

  location:
    "Milan, Italy",

  email: "",
  phone: "",
};

function pdlMatch(
  overrides = {}
) {
  return {
    provider: "pdl",
    likelihood: 10,

    matched: [
      "name",
      "company",
    ],

    fullName:
      "Giulia Quadri",

    company:
      "SARG ORIENTATION TECHNOLOGY",

    jobTitle:
      "Head of Sales",

    location:
      "Milan, Italy",

    workEmail:
      "giulia@company.com",

    personalEmail: "",
    personalEmails: [],

    phone:
      "+390000000000",

    linkedinUrl:
      "https://linkedin.com/in/giulia-quadri",

    sourceUrls: [
      "https://linkedin.com/in/giulia-quadri",
    ],

    ...overrides,
  };
}

function tavilyResult(
  overrides = {}
) {
  return {
    provider: "tavily",

    status:
      "likely_match",

    confidence: 85,

    bestMatch: {
      title:
        "Giulia Quadri - Head of Sales",

      url:
        "https://linkedin.com/in/giulia-quadri",

      description:
        "Giulia Quadri is Head of Sales at SARG ORIENTATION TECHNOLOGY in Milan.",

      reasons: [
        "Name found in result",
        "Company found in result",
        "Position found in result",
        "Location found in result",
        "Professional profile result",
      ],
    },

    sources: [
      {
        title:
          "Giulia Quadri - Head of Sales",

        url:
          "https://linkedin.com/in/giulia-quadri",

        confidence: 85,
      },
    ],

    ...overrides,
  };
}

test(
  "classifies confidence thresholds",
  () => {
    assert.equal(
      classifyConfidence(85),
      "strong_match"
    );

    assert.equal(
      classifyConfidence(60),
      "manual_review_required"
    );

    assert.equal(
      classifyConfidence(59),
      "no_reliable_match"
    );
  }
);

test(
  "scores a strong PDL identity match",
  () => {
    const result =
      scorePdlCandidate(
        lead,
        pdlMatch()
      );

    assert.equal(
      result.score,
      85
    );

    assert.equal(
      result.status,
      "strong_match"
    );

    assert.equal(
      result.criticalConflict,
      false
    );

    assert.ok(
      result.matchedFields
        .includes("name")
    );

    assert.ok(
      result.matchedFields
        .includes("company")
    );
  }
);

test(
  "penalizes same name at a different company",
  () => {
    const result =
      scorePdlCandidate(
        lead,

        pdlMatch({
          company:
            "Another Company",

          likelihood: 7,

          jobTitle:
            "Software Engineer",

          location:
            "Berlin, Germany",
        })
      );

    assert.ok(
      result.score < 60
    );

    assert.ok(
      result
        .conflictingFields
        .includes("company")
    );
  }
);

test(
  "returns strong PDL result without spending Tavily credits",
  async () => {
    let tavilyCalled =
      false;

    const result =
      await enrichLead(
        lead,
        {
          fetchPdlPerson:
            async () => ({
              provider: "pdl",

              status:
                "found",

              likelihood: 10,

              match:
                pdlMatch(),
            }),

          findLeadWebMatches:
            async () => {
              tavilyCalled =
                true;

              return tavilyResult();
            },
        }
      );

    assert.equal(
      result.status,
      "strong_match"
    );

    assert.equal(
      result.providerUsed,
      "pdl"
    );

    assert.equal(
      result.fallbackTriggered,
      false
    );

    assert.equal(
      tavilyCalled,
      false
    );

    assert.ok(
      result
        .suggestedUpdates
        .some(
          (item) =>
            item.field ===
            "email"
        )
    );
  }
);

test(
  "uses Tavily when PDL returns no match",
  async () => {
    const result =
      await enrichLead(
        lead,
        {
          fetchPdlPerson:
            async () => ({
              provider: "pdl",

              status:
                "not_found",

              match: null,
              likelihood: 0,
            }),

          findLeadWebMatches:
            async () =>
              tavilyResult(),
        }
      );

    assert.equal(
      result.providerUsed,
      "tavily"
    );

    assert.equal(
      result.fallbackTriggered,
      true
    );

    assert.equal(
      result.fallbackReason,
      "pdl_not_found"
    );

    assert.equal(
      result.status,
      "strong_match"
    );
  }
);

test(
  "uses Tavily to corroborate a low-confidence PDL result",
  async () => {
    const result =
      await enrichLead(
        lead,
        {
          fetchPdlPerson:
            async () => ({
              provider: "pdl",

              status:
                "found",

              likelihood: 6,

              match:
                pdlMatch({
                  likelihood: 6,
                  jobTitle: "",
                  location: "",
                }),
            }),

          findLeadWebMatches:
            async () =>
              tavilyResult(),
        }
      );

    assert.equal(
      result.providerUsed,
      "pdl+tavily"
    );

    assert.equal(
      result.fallbackTriggered,
      true
    );

    assert.equal(
      result.status,
      "strong_match"
    );

    assert.ok(
      result.reasons.includes(
        "PDL and Tavily found the same professional profile"
      )
    );
  }
);

test(
  "returns a graceful result when both providers fail",
  async () => {
    const pdlError =
      new Error(
        "PDL disabled"
      );

    pdlError.code =
      "PDL_ENRICHMENT_DISABLED";

    const tavilyError =
      new Error(
        "Tavily disabled"
      );

    tavilyError.code =
      "TAVILY_SEARCH_DISABLED";

    const result =
      await enrichLead(
        lead,
        {
          fetchPdlPerson:
            async () => {
              throw pdlError;
            },

          findLeadWebMatches:
            async () => {
              throw tavilyError;
            },
        }
      );

    assert.equal(
      result.status,
      "no_reliable_match"
    );

    assert.equal(
      result.providerUsed,
      null
    );

    assert.equal(
      result.warnings.length,
      2
    );

    assert.deepEqual(
      result.providersAttempted,
      [
        "pdl",
        "tavily",
      ]
    );
  }
);

test(
  "merges identical field suggestions from multiple providers",
  () => {
    const result =
      mergeSuggestions([
        {
          field:
            "professional_profile",

          currentValue: "",

          suggestedValue:
            "https://linkedin.com/in/giulia-quadri",

          confidence: 75,

          providers: [
            "pdl",
          ],

          sourceUrls: [
            "https://linkedin.com/in/giulia-quadri",
          ],

          reasons: [
            "PDL profile",
          ],

          conflict: false,

          status:
            "manual_review_required",
        },

        {
          field:
            "professional_profile",

          currentValue: "",

          suggestedValue:
            "https://www.linkedin.com/in/giulia-quadri/",

          confidence: 85,

          providers: [
            "tavily",
          ],

          sourceUrls: [
            "https://linkedin.com/in/giulia-quadri",
          ],

          reasons: [
            "Web profile",
          ],

          conflict: false,

          status:
            "safe_to_accept",
        },
      ]);

    assert.equal(
      result
        .suggestions
        .length,
      1
    );

    assert.deepEqual(
      result
        .suggestions[0]
        .providers,

      [
        "pdl",
        "tavily",
      ]
    );

    assert.equal(
      result
        .suggestions[0]
        .confidence,
      90
    );
  }
);


test(
  "does not suggest a rejected LinkedIn profile again",
  async () => {
    const rejectedUrl =
      "https://linkedin.com/in/giulia-quadri";

    const result =
      await enrichLead(
        {
          ...lead,

          rejected_profile_urls: [
            rejectedUrl,
          ],
        },
        {
          fetchPdlPerson:
            async () => ({
              provider: "pdl",
              status: "not_found",
              match: null,
              likelihood: 0,
            }),

          findLeadWebMatches:
            async () =>
              tavilyResult(),
        }
      );

    assert.equal(
      result.suggestedUpdates.length,
      0
    );

    assert.equal(
      result.status,
      "no_reliable_match"
    );
  }
);

test(
  "removes a rejected LinkedIn profile from returned sources",
  async () => {
    const rejectedUrl =
      "https://linkedin.com/in/giulia-quadri";

    const alternativeUrl =
      "https://linkedin.com/in/giulia-quadri-alternative";

    const result =
      await enrichLead(
        {
          ...lead,

          rejected_profile_urls: [
            rejectedUrl,
          ],
        },
        {
          fetchPdlPerson:
            async () => ({
              provider: "pdl",
              status: "not_found",
              match: null,
              likelihood: 0,
            }),

          findLeadWebMatches:
            async () =>
              tavilyResult({
                sources: [
                  {
                    title:
                      "Rejected Giulia Quadri profile",

                    url:
                      rejectedUrl,

                    confidence: 90,
                  },

                  {
                    title:
                      "Alternative Giulia Quadri profile",

                    url:
                      alternativeUrl,

                    confidence: 75,
                  },
                ],
              }),
        }
      );

    assert.equal(
      result.sources.some(
        (source) =>
          source.url ===
          rejectedUrl
      ),
      false
    );

    assert.equal(
      result.sources.some(
        (source) =>
          source.url ===
          alternativeUrl
      ),
      true
    );
  }
);

test(
  "selects the next reliable LinkedIn profile after rejecting the best result",
  async () => {
    const rejectedUrl =
      "https://linkedin.com/in/giulia-quadri";

    const nextProfileUrl =
      "https://linkedin.com/in/giulia-quadri-next";

    const result =
      await enrichLead(
        {
          ...lead,

          rejected_profile_urls: [
            rejectedUrl,
          ],
        },
        {
          fetchPdlPerson:
            async () => ({
              provider: "pdl",
              status: "not_found",
              match: null,
              likelihood: 0,
            }),

          findLeadWebMatches:
            async () =>
              tavilyResult({
                sources: [
                  {
                    title:
                      "Rejected Giulia Quadri profile",

                    url:
                      rejectedUrl,

                    confidence: 95,
                  },

                  {
                    title:
                      "Giulia Quadri next profile",

                    url:
                      nextProfileUrl,

                    confidence: 85,

                    reasons: [
                      "Name found in result",
                      "Company found in result",
                      "Position found in result",
                      "Professional profile result",
                    ],
                  },
                ],
              }),
        }
      );

    assert.equal(
      result.providerUsed,
      "tavily"
    );

    assert.equal(
      result.confidenceScore,
      85
    );

    assert.equal(
      result.suggestedUpdates.length,
      1
    );

    assert.equal(
      result
        .suggestedUpdates[0]
        .suggestedValue,
      nextProfileUrl
    );

    assert.equal(
      result
        .suggestedUpdates[0]
        .status,
      "safe_to_accept"
    );

    assert.equal(
      result.sources[0].url,
      nextProfileUrl
    );
  }
);