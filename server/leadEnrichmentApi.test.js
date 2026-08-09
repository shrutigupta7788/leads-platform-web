const test = require("node:test");

const assert = require(
  "node:assert/strict"
);

const {
  normalizeStatus,
  getCandidateConfidence,
  getBestLocalConfidence,
  hasStrongLocalDuplicate,
  getLeadPreview,
} = require("./index");

test(
  "normalizes duplicate statuses",
  () => {
    assert.equal(
      normalizeStatus(
        "DUPLICATE_LEAD_FOUND"
      ),

      "duplicate lead found"
    );
  }
);

test(
  "detects a strong local duplicate from status",
  () => {
    const result =
      hasStrongLocalDuplicate({
        status:
          "Duplicate Lead Found",

        confidence: 92,
      });

    assert.equal(
      result,
      true
    );
  }
);

test(
  "detects a strong duplicate from candidate confidence",
  () => {
    const result =
      hasStrongLocalDuplicate({
        status:
          "Possible Duplicate",

        matches: [
          {
            confidence: 91,
          },
        ],
      });

    assert.equal(
      result,
      true
    );
  }
);

test(
  "does not treat a weak possible duplicate as strong",
  () => {
    const result =
      hasStrongLocalDuplicate({
        status:
          "Possible Duplicate",

        matches: [
          {
            confidence: 63,
          },
        ],
      });

    assert.equal(
      result,
      false
    );
  }
);

test(
  "returns the highest local confidence",
  () => {
    const confidence =
      getBestLocalConfidence({
        confidence: 70,

        matches: [
          {
            confidence: 82,
          },

          {
            score: 91,
          },
        ],
      });

    assert.equal(
      confidence,
      91
    );
  }
);

test(
  "reads supported candidate confidence fields",
  () => {
    assert.equal(
      getCandidateConfidence({
        match_score: 88,
      }),

      88
    );
  }
);

test(
  "returns a safe lead preview",
  () => {
    const preview =
      getLeadPreview({
        _id:
          "507f1f77bcf86cd799439011",

        name:
          " Giulia Quadri ",

        company:
          " Example Company ",

        job_title:
          " Head of Sales ",

        email:
          "giulia@example.com",

        password:
          "must-not-be-returned",
      });

    assert.equal(
      preview.name,
      "Giulia Quadri"
    );

    assert.equal(
      preview.company,
      "Example Company"
    );

    assert.equal(
      preview.job_title,
      "Head of Sales"
    );

    assert.equal(
      Object.prototype.hasOwnProperty.call(
        preview,
        "password"
      ),

      false
    );
  }
);