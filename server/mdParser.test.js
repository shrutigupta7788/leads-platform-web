const test = require("node:test");
const assert = require("node:assert/strict");
const { parseMdTable } = require("./mdParser");

test("parses and cleans a markdown lead table", () => {
  const table = [
    "| Name north | Job title | Company | Location north | Company headcount |",
    "| --- | --- | --- | --- | --- |",
    "| Ada Lovelace | Engineer +2 | domain Acme | London north | 1,234 |",
  ].join("\n");

  assert.deepEqual(parseMdTable(table), [{
    name: "Ada Lovelace",
    job_title: "Engineer",
    company: "Acme",
    location: "London",
    company_headcount: 1234,
  }]);
});

test("rejects a table without required columns", () => {
  assert.throws(
    () => parseMdTable("| Title |\n| --- |\n| Engineer |"),
    /Missing Name or Company/
  );
});
