const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeText,
  normalizeEmail,
  normalizePhone,
  calculateLeadMatch,
} = require("./leadMatcher");

test("normalizes text, email, and phone values", () => {
  assert.equal(
    normalizeText("  Johan Lönn, "),
    "johan lonn"
  );

  assert.equal(
    normalizeEmail("  TEST@Example.COM "),
    "test@example.com"
  );

  assert.equal(
    normalizePhone("+44 7888-864-637"),
    "447888864637"
  );
});

test("returns 100 confidence for the same email", () => {
  const result = calculateLeadMatch(
    {
      name: "Giulia Quadri",
      company: "SARG Technology",
      email: "giulia@example.com",
    },
    {
      name: "G. Quadri",
      company: "Another Company",
      email: "GIULIA@example.com",
    }
  );

  assert.equal(result.score, 100);
  assert.equal(result.matchType, "exact_identifier");
  assert.deepEqual(result.reasons, [
    "Same email address",
  ]);
});

test("returns 100 confidence for the same phone number", () => {
  const result = calculateLeadMatch(
    {
      name: "Andrew Sands",
      company: "Commercial Solar",
      phone: "+44 7888 864637",
    },
    {
      name: "A. Sands",
      company: "Another Company",
      phone: "44-7888-864-637",
    }
  );

  assert.equal(result.score, 100);
  assert.equal(result.matchType, "exact_identifier");
});

test("detects exact name and company as a strong duplicate", () => {
  const result = calculateLeadMatch(
    {
      name: "Johan Lönn",
      company: "Finity People",
      job_title: "Head of Sales",
      location: "Stockholm, Sweden",
    },
    {
      name: "Johan Lonn",
      company: "Finity People",
      job_title: "Head of Sales",
      location: "Stockholm, Sweden",
    }
  );

  assert.ok(result.score >= 95);
  assert.ok(result.reasons.includes("Same name"));
  assert.ok(result.reasons.includes("Same company"));
});

test("does not mark the same name at a different company as an exact duplicate", () => {
  const result = calculateLeadMatch(
    {
      name: "Rahul Sharma",
      company: "ABC Technologies",
      job_title: "Sales Manager",
      location: "Mumbai",
    },
    {
      name: "Rahul Sharma",
      company: "XYZ Solutions",
      job_title: "Software Engineer",
      location: "Delhi",
    }
  );

  assert.ok(result.score < 65);
});