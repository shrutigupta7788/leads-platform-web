const test = require("node:test");

const assert = require(
  "node:assert/strict"
);

const {
  buildPdlRequestParams,
  hasSufficientPdlInput,
  normalizePdlPersonResponse,
  fetchPdlPerson,
} = require(
  "./peopleDataLabsProvider"
);

const sampleLead = {
  name: "Giulia Quadri",

  company:
    "SARG ORIENTATION TECHNOLOGY",

  job_title: "Head of Sales",

  location: "Milan, Italy",

  email:
    "giulia@example.com",

  phone: "+390000000000",
};

test(
  "builds clean PDL person-enrichment parameters",
  () => {
    const originalMinimum =
      process.env
        .PDL_MIN_LIKELIHOOD;

    process.env
      .PDL_MIN_LIKELIHOOD = "6";

    try {
      const parameters =
        buildPdlRequestParams(
          sampleLead
        );

      assert.equal(
        parameters.name,
        "Giulia Quadri"
      );

      assert.equal(
        parameters.company,
        "SARG ORIENTATION TECHNOLOGY"
      );

      assert.equal(
        parameters.location,
        "Milan, Italy"
      );

      assert.equal(
        parameters.email,
        "giulia@example.com"
      );

      assert.equal(
        parameters.phone,
        "+390000000000"
      );

      assert.equal(
        parameters.min_likelihood,
        6
      );

      assert.equal(
        parameters
          .include_if_matched,
        true
      );
    } finally {
      if (
        originalMinimum ===
        undefined
      ) {
        delete process.env
          .PDL_MIN_LIKELIHOOD;
      } else {
        process.env
          .PDL_MIN_LIKELIHOOD =
          originalMinimum;
      }
    }
  }
);

test(
  "requires enough identifying information",
  () => {
    assert.equal(
      hasSufficientPdlInput({
        name: "Giulia Quadri",
        company:
          "SARG ORIENTATION TECHNOLOGY",
      }),
      true
    );

    assert.equal(
      hasSufficientPdlInput({
        email:
          "giulia@example.com",
      }),
      true
    );

    assert.equal(
      hasSufficientPdlInput({
        name: "Giulia",
      }),
      false
    );
  }
);

test(
  "normalizes a successful PDL response",
  () => {
    const normalized =
      normalizePdlPersonResponse({
        status: 200,
        likelihood: 9,

        matched: [
          "name",
          "company",
        ],

        data: {
          id: "person-123",

          full_name:
            "Giulia Quadri",

          first_name:
            "Giulia",

          last_name:
            "Quadri",

          job_title:
            "Head of Sales",

          job_company_name:
            "SARG ORIENTATION TECHNOLOGY",

          location_name:
            "Milan, Italy",

          work_email:
            "giulia@company.com",

          recommended_personal_email:
            "giulia@example.com",

          mobile_phone:
            "+390000000000",

          linkedin_url:
            "linkedin.com/in/giulia-quadri",

          job_company_website:
            "example.com",
        },
      });

    assert.equal(
      normalized.provider,
      "pdl"
    );

    assert.equal(
      normalized.providerRecordId,
      "person-123"
    );

    assert.equal(
      normalized.likelihood,
      9
    );

    assert.equal(
      normalized.fullName,
      "Giulia Quadri"
    );

    assert.equal(
      normalized.company,
      "SARG ORIENTATION TECHNOLOGY"
    );

    assert.equal(
      normalized.workEmail,
      "giulia@company.com"
    );

    assert.equal(
      normalized.linkedinUrl,
      "https://linkedin.com/in/giulia-quadri"
    );
  }
);

test(
  "sends a secure backend-only PDL request",
  async () => {
    const originalFetch =
      global.fetch;

    const originalKey =
      process.env.PDL_API_KEY;

    const originalEnabled =
      process.env
        .PDL_ENRICHMENT_ENABLED;

    process.env.PDL_API_KEY =
      "pdl-test-key";

    process.env
      .PDL_ENRICHMENT_ENABLED =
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
          status: 200,
          likelihood: 8,

          matched: [
            "name",
            "company",
          ],

          data: {
            id: "person-123",

            full_name:
              "Giulia Quadri",

            job_title:
              "Head of Sales",

            job_company_name:
              "SARG ORIENTATION TECHNOLOGY",

            location_name:
              "Milan, Italy",
          },
        }),
      };
    };

    try {
      const result =
        await fetchPdlPerson(
          sampleLead
        );

      assert.equal(
        capturedUrl,
        "https://api.peopledatalabs.com/v5/person/enrich"
      );

      assert.equal(
        capturedOptions.method,
        "POST"
      );

      assert.equal(
        capturedOptions.headers[
          "X-Api-Key"
        ],
        "pdl-test-key"
      );

      const body = JSON.parse(
        capturedOptions.body
      );

      assert.equal(
        body.name,
        "Giulia Quadri"
      );

      assert.equal(
        result.status,
        "found"
      );

      assert.equal(
        result.likelihood,
        8
      );
    } finally {
      global.fetch =
        originalFetch;

      if (
        originalKey === undefined
      ) {
        delete process.env
          .PDL_API_KEY;
      } else {
        process.env.PDL_API_KEY =
          originalKey;
      }

      if (
        originalEnabled ===
        undefined
      ) {
        delete process.env
          .PDL_ENRICHMENT_ENABLED;
      } else {
        process.env
          .PDL_ENRICHMENT_ENABLED =
          originalEnabled;
      }
    }
  }
);

test(
  "returns not_found for a PDL 404 response",
  async () => {
    const originalFetch =
      global.fetch;

    const originalKey =
      process.env.PDL_API_KEY;

    const originalEnabled =
      process.env
        .PDL_ENRICHMENT_ENABLED;

    process.env.PDL_API_KEY =
      "pdl-test-key";

    process.env
      .PDL_ENRICHMENT_ENABLED =
      "true";

    global.fetch = async () => ({
      ok: false,
      status: 404,

      json: async () => ({
        status: 404,
        error: {
          message:
            "No matching person found",
        },
      }),
    });

    try {
      const result =
        await fetchPdlPerson(
          sampleLead
        );

      assert.equal(
        result.status,
        "not_found"
      );

      assert.equal(
        result.match,
        null
      );
    } finally {
      global.fetch =
        originalFetch;

      if (
        originalKey === undefined
      ) {
        delete process.env
          .PDL_API_KEY;
      } else {
        process.env.PDL_API_KEY =
          originalKey;
      }

      if (
        originalEnabled ===
        undefined
      ) {
        delete process.env
          .PDL_ENRICHMENT_ENABLED;
      } else {
        process.env
          .PDL_ENRICHMENT_ENABLED =
          originalEnabled;
      }
    }
  }
);

test(
  "rejects PDL enrichment when disabled",
  async () => {
    const originalEnabled =
      process.env
        .PDL_ENRICHMENT_ENABLED;

    process.env
      .PDL_ENRICHMENT_ENABLED =
      "false";

    try {
      await assert.rejects(
        () =>
          fetchPdlPerson(
            sampleLead
          ),

        (error) =>
          error.code ===
          "PDL_ENRICHMENT_DISABLED"
      );
    } finally {
      if (
        originalEnabled ===
        undefined
      ) {
        delete process.env
          .PDL_ENRICHMENT_ENABLED;
      } else {
        process.env
          .PDL_ENRICHMENT_ENABLED =
          originalEnabled;
      }
    }
  }
);

test(
  "rejects PDL enrichment when API key is missing",
  async () => {
    const originalKey =
      process.env.PDL_API_KEY;

    const originalEnabled =
      process.env
        .PDL_ENRICHMENT_ENABLED;

    delete process.env
      .PDL_API_KEY;

    process.env
      .PDL_ENRICHMENT_ENABLED =
      "true";

    try {
      await assert.rejects(
        () =>
          fetchPdlPerson(
            sampleLead
          ),

        (error) =>
          error.code ===
          "PDL_API_KEY_MISSING"
      );
    } finally {
      if (
        originalKey === undefined
      ) {
        delete process.env
          .PDL_API_KEY;
      } else {
        process.env.PDL_API_KEY =
          originalKey;
      }

      if (
        originalEnabled ===
        undefined
      ) {
        delete process.env
          .PDL_ENRICHMENT_ENABLED;
      } else {
        process.env
          .PDL_ENRICHMENT_ENABLED =
          originalEnabled;
      }
    }
  }
);