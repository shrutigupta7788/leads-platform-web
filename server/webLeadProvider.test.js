const test = require("node:test");

const assert = require(
  "node:assert/strict"
);

const {
  buildLeadSearchQuery,
  canonicalizeUrl,
  scoreWebResult,
  deduplicateWebResults,
  fetchTavilyResults,
} = require("./webLeadProvider");

const sampleLead = {
  name: "Giulia Quadri",

  company:
    "SARG ORIENTATION TECHNOLOGY",

  job_title: "Head of Sales",

  location:
    "Milan, Milano, Italy, Lombardia, Europe",
};

test(
  "builds a focused lead web-search query",
  () => {
    const query =
      buildLeadSearchQuery(
        sampleLead
      );

    assert.equal(
      query,
      '"Giulia Quadri" "SARG ORIENTATION TECHNOLOGY" Head of Sales Milan'
    );
  }
);

test(
  "removes tracking parameters from URLs",
  () => {
    const result =
      canonicalizeUrl(
        "https://www.linkedin.com/in/giulia-quadri/?utm_source=test#profile"
      );

    assert.equal(
      result,
      "https://linkedin.com/in/giulia-quadri"
    );
  }
);

test(
  "scores a strong matching web result",
  () => {
    const match =
      scoreWebResult(
        sampleLead,
        {
          title:
            "Giulia Quadri - Head of Sales",

          url:
            "https://linkedin.com/in/giulia-quadri",

          description:
            "Giulia Quadri is Head of Sales at SARG ORIENTATION TECHNOLOGY in Milan.",

          extraSnippets: [],
        }
      );

    assert.equal(
      match.score,
      100
    );

    assert.ok(
      match.reasons.includes(
        "Name found in result"
      )
    );

    assert.ok(
      match.reasons.includes(
        "Company found in result"
      )
    );
  }
);

test(
  "gives a low score to an unrelated person",
  () => {
    const match =
      scoreWebResult(
        sampleLead,
        {
          title:
            "Another sales professional",

          url:
            "https://example.com/profile",

          description:
            "A software engineer working in Berlin.",

          extraSnippets: [],
        }
      );

    assert.ok(
      match.score < 30
    );
  }
);

test(
  "removes duplicate URLs from web results",
  () => {
    const results =
      deduplicateWebResults([
        {
          title:
            "Giulia Quadri",

          url:
            "https://www.linkedin.com/in/giulia-quadri/?utm_source=google",

          description:
            "Short result",
        },

        {
          title:
            "Giulia Quadri",

          url:
            "https://linkedin.com/in/giulia-quadri",

          description:
            "Longer description for the same result",
        },
      ]);

    assert.equal(
      results.length,
      1
    );

    assert.equal(
      results[0].description,
      "Longer description for the same result"
    );
  }
);

test(
  "sends a backend-only Tavily search request",
  async () => {
    const originalFetch =
      global.fetch;

    const originalApiKey =
      process.env.TAVILY_API_KEY;

    const originalEnabled =
      process.env
        .TAVILY_SEARCH_ENABLED;

    process.env.TAVILY_API_KEY =
      "tvly-test-key";

    process.env
      .TAVILY_SEARCH_ENABLED =
      "true";

    let capturedUrl;
    let capturedOptions;

    global.fetch = async (
      url,
      options
    ) => {
      capturedUrl = url;
      capturedOptions =
        options;

      return {
        ok: true,
        status: 200,

        json: async () => ({
          results: [
            {
              title:
                "Matching profile",

              url:
                "https://example.com/profile",

              content:
                "Matching lead information",

              score: 0.92,
            },
          ],
        }),
      };
    };

    try {
      const results =
        await fetchTavilyResults(
          '"Giulia Quadri" "SARG ORIENTATION TECHNOLOGY"'
        );

      assert.equal(
        capturedUrl,
        "https://api.tavily.com/search"
      );

      assert.equal(
        capturedOptions.method,
        "POST"
      );

      assert.equal(
        capturedOptions.headers
          .Authorization,
        "Bearer tvly-test-key"
      );

      const requestBody =
        JSON.parse(
          capturedOptions.body
        );

      assert.equal(
        requestBody.search_depth,
        "basic"
      );

      assert.equal(
        requestBody.max_results,
        10
      );

      assert.equal(
        requestBody.include_answer,
        false
      );

      assert.equal(
        results.length,
        1
      );
    } finally {
      global.fetch =
        originalFetch;

      if (
        originalApiKey ===
        undefined
      ) {
        delete process.env
          .TAVILY_API_KEY;
      } else {
        process.env
          .TAVILY_API_KEY =
          originalApiKey;
      }

      if (
        originalEnabled ===
        undefined
      ) {
        delete process.env
          .TAVILY_SEARCH_ENABLED;
      } else {
        process.env
          .TAVILY_SEARCH_ENABLED =
          originalEnabled;
      }
    }
  }
);

test(
  "rejects Tavily search when provider is disabled",
  async () => {
    const originalEnabled =
      process.env
        .TAVILY_SEARCH_ENABLED;

    process.env
      .TAVILY_SEARCH_ENABLED =
      "false";

    try {
      await assert.rejects(
        () =>
          fetchTavilyResults(
            "test lead"
          ),

        (error) =>
          error.code ===
          "TAVILY_SEARCH_DISABLED"
      );
    } finally {
      if (
        originalEnabled ===
        undefined
      ) {
        delete process.env
          .TAVILY_SEARCH_ENABLED;
      } else {
        process.env
          .TAVILY_SEARCH_ENABLED =
          originalEnabled;
      }
    }
  }
);

test(
  "rejects Tavily search when API key is missing",
  async () => {
    const originalApiKey =
      process.env.TAVILY_API_KEY;

    const originalEnabled =
      process.env
        .TAVILY_SEARCH_ENABLED;

    delete process.env
      .TAVILY_API_KEY;

    process.env
      .TAVILY_SEARCH_ENABLED =
      "true";

    try {
      await assert.rejects(
        () =>
          fetchTavilyResults(
            "test lead"
          ),

        (error) =>
          error.code ===
          "TAVILY_API_KEY_MISSING"
      );
    } finally {
      if (
        originalApiKey ===
        undefined
      ) {
        delete process.env
          .TAVILY_API_KEY;
      } else {
        process.env
          .TAVILY_API_KEY =
          originalApiKey;
      }

      if (
        originalEnabled ===
        undefined
      ) {
        delete process.env
          .TAVILY_SEARCH_ENABLED;
      } else {
        process.env
          .TAVILY_SEARCH_ENABLED =
          originalEnabled;
      }
    }
  }
);