const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeLead } = require("./normalizeLead");

test("normalizes supported fields and headcount", () => {
  assert.deepEqual(
    normalizeLead({
      name: "  Ada Lovelace ",
      company: " Analytical Engines ",
      company_headcount: "1,250",
      ignored: "value",
    }),
    {
      name: "Ada Lovelace",
      company: "Analytical Engines",
      company_headcount: 1250,
    }
  );
});

test("requires a name and company", () => {
  assert.throws(() => normalizeLead({ company: "Acme" }), /Name is required/);
  assert.throws(() => normalizeLead({ name: "Ada" }), /Company is required/);
});

test("rejects invalid headcount and email", () => {
  assert.throws(
    () => normalizeLead({ name: "Ada", company: "Acme", company_headcount: "-1" }),
    /non-negative/
  );
  assert.throws(
    () => normalizeLead({ name: "Ada", company: "Acme", email: "not-an-email" }),
    /Email is invalid/
  );
});
