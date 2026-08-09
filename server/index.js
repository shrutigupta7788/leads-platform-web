const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const crypto = require("crypto");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const mongoose = require("mongoose");
const { parse } = require("csv-parse/sync");
const { connect } = require("./db");
const Lead = require("./Lead");
const { parseMdTable } = require("./mdParser");
const { normalizeLead } = require("./normalizeLead");

const {
  enrichLead,
} = require("./leadEnrichmentService");

const {
  autoVerifyLead,
} = require("./autoVerificationService");


const {
  findLocalLeadMatches,
} = require("./leadMatcher");

const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

function safeEqual(actual, expected) {
  const left = Buffer.from(actual || "");
  const right = Buffer.from(expected || "");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function authenticate(req, res, next) {
  const header = req.get("authorization") || "";
  if (!header.startsWith("Basic ")) {
    res.set("WWW-Authenticate", 'Basic realm="Leads Platform"');
    return res.status(401).json({ error: "Authentication required" });
  }

  let credentials;
  try {
    credentials = Buffer.from(header.slice(6), "base64").toString("utf8");
  } catch {
    return res.status(401).json({ error: "Invalid authorization header" });
  }
  const separator = credentials.indexOf(":");
  const username = separator >= 0 ? credentials.slice(0, separator) : "";
  const password = separator >= 0 ? credentials.slice(separator + 1) : "";

  const expectedUsername = process.env.API_USERNAME || "shruti";
  const expectedPassword = process.env.API_PASSWORD || "shruti@12345!";

  if (
    !safeEqual(username, expectedUsername) ||
    !safeEqual(password, expectedPassword)
  ) {
    return res.status(401).json({ error: "Invalid username or password" });
  }
  next();
}

function normalizeStatus(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}

function isStrongDuplicateStatus(
  value = ""
) {
  const status =
    normalizeStatus(value);

  const strongStatuses = new Set([
    "duplicate lead found",
    "exact duplicate",
    "exact duplicate found",
    "strong duplicate",
    "strong match",
    "duplicate found",
  ]);

  const negativeStatuses = new Set([
    "no local duplicate found",
    "no duplicate found",
    "no duplicate",
    "not found",
    "no match",
    "no reliable match",
  ]);

  if (
    !status ||
    negativeStatuses.has(status)
  ) {
    return false;
  }

  return strongStatuses.has(status);
}

function getLocalDuplicateCandidates(
  duplicateCheck = {}
) {
  const candidates = [];

  const possibleFields = [
    duplicateCheck.bestMatch,
    duplicateCheck.match,
    duplicateCheck.candidate,
    duplicateCheck.matches,
    duplicateCheck.duplicates,
    duplicateCheck.results,
  ];

  for (const value of possibleFields) {
    if (Array.isArray(value)) {
      candidates.push(...value);
      continue;
    }

    if (
      value &&
      typeof value === "object"
    ) {
      candidates.push(value);
    }
  }

  return candidates.filter(
    (candidate) =>
      candidate &&
      typeof candidate === "object"
  );
}

function getCandidateConfidence(
  candidate = {}
) {
  const possibleValues = [
    candidate.confidence,
    candidate.score,
    candidate.matchConfidence,
    candidate.match_confidence,
    candidate.matchScore,
    candidate.match_score,
  ];

  for (const value of possibleValues) {
    if (
      value === null ||
      value === undefined ||
      value === ""
    ) {
      continue;
    }

    const numericValue = Number(value);

    if (Number.isFinite(numericValue)) {
      return Math.max(
        0,
        Math.min(numericValue, 100)
      );
    }
  }

  return 0;
}

function getBestLocalConfidence(
  duplicateCheck = {}
) {
  const directValues = [
    duplicateCheck.confidence,
    duplicateCheck.score,
    duplicateCheck.matchConfidence,
    duplicateCheck.match_confidence,
  ]
    .filter(
      (value) =>
        value !== null &&
        value !== undefined &&
        value !== ""
    )
    .map(Number)
    .filter(Number.isFinite)
    .map((value) =>
      Math.max(
        0,
        Math.min(value, 100)
      )
    );

  const candidateValues =
    getLocalDuplicateCandidates(
      duplicateCheck
    ).map(getCandidateConfidence);

  return Math.max(
    0,
    ...directValues,
    ...candidateValues
  );
}

function hasStrongLocalDuplicate(
  duplicateCheck = {}
) {
  const topLevelStatus =
    duplicateCheck.status ||
    duplicateCheck.verificationStatus ||
    duplicateCheck.verification_status ||
    duplicateCheck.result ||
    "";

  if (
    isStrongDuplicateStatus(
      topLevelStatus
    )
  ) {
    return true;
  }

  return getLocalDuplicateCandidates(
    duplicateCheck
  ).some((candidate) => {
    const candidateStatus =
      candidate.status ||
      candidate.verificationStatus ||
      candidate.verification_status ||
      candidate.result ||
      "";

    if (
      isStrongDuplicateStatus(
        candidateStatus
      )
    ) {
      return true;
    }

    return (
      getCandidateConfidence(
        candidate
      ) >= 85
    );
  });
}

function getLeadPreview(lead = {}) {
  return {
    _id: lead._id
      ? String(lead._id)
      : undefined,

    name: String(
      lead.name || ""
    ).trim(),

    job_title: String(
      lead.job_title || ""
    ).trim(),

    company: String(
      lead.company || ""
    ).trim(),

    location: String(
      lead.location || ""
    ).trim(),

    email: String(
      lead.email || ""
    ).trim(),

    phone: String(
      lead.phone || ""
    ).trim(),

    linkedin_url: String(
      lead.linkedin_url ||
      lead.linkedinUrl ||
      ""
    ).trim(),

    profile_verification_status: String(
      lead.profile_verification_status ||
      "unverified"
    ).trim(),

    rejected_profile_urls: Array.isArray(
      lead.rejected_profile_urls
    )
      ? lead.rejected_profile_urls
        .map((url) =>
          String(url || "").trim()
        )
        .filter(Boolean)
      : [],

    rejected_profile_history: Array.isArray(
      lead.rejected_profile_history
    )
      ? lead.rejected_profile_history
      : [],

    verification_history: Array.isArray(
      lead.verification_history
    )
      ? lead.verification_history
      : [],


  };
}

function normalizeLinkedInProfileUrl(
  value = ""
) {
  const rawValue = String(
    value || ""
  ).trim();

  if (!rawValue) {
    throw new Error(
      "profileUrl is required"
    );
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(rawValue);
  } catch {
    throw new Error(
      "profileUrl must be a valid URL"
    );
  }

  const hostname = parsedUrl.hostname
    .toLowerCase()
    .replace(/^www\./, "");

  const isLinkedInHost =
    hostname === "linkedin.com" ||
    hostname.endsWith(".linkedin.com");

  const isProfilePath =
    parsedUrl.pathname
      .toLowerCase()
      .startsWith("/in/");

  if (
    !["http:", "https:"].includes(
      parsedUrl.protocol
    ) ||
    !isLinkedInHost ||
    !isProfilePath
  ) {
    throw new Error(
      "Only valid LinkedIn profile URLs are allowed"
    );
  }

  parsedUrl.protocol = "https:";
  parsedUrl.search = "";
  parsedUrl.hash = "";

  parsedUrl.pathname =
    parsedUrl.pathname.replace(
      /\/+$/,
      ""
    );

  return parsedUrl.toString();
}

function normalizeEnrichmentProvider(
  value = ""
) {
  return String(value || "")
    .trim()
    .slice(0, 100);
}

function normalizeEnrichmentConfidence(
  value = 0
) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return 0;
  }

  return Math.max(
    0,
    Math.min(
      Math.round(numericValue),
      100
    )
  );
}

const ALLOWED_REJECTION_REASONS = new Set([
  "wrong_person",
  "wrong_company",
  "outdated_profile",
  "duplicate_profile",
  "insufficient_evidence",
  "other",
]);

function normalizeRejectionReason(value = "") {
  const reason = String(value || "")
    .trim()
    .toLowerCase();

  if (!ALLOWED_REJECTION_REASONS.has(reason)) {
    throw new Error(
      "A valid rejection reason is required"
    );
  }

  return reason;
}

function normalizeRejectionNote(value = "") {
  const note = String(value || "").trim();

  if (note.length > 500) {
    throw new Error(
      "Rejection note cannot exceed 500 characters"
    );
  }

  return note;
}

function parseUpload(file) {
  const filename = file.originalname.toLowerCase();
  const contents = file.buffer.toString("utf8");
  if (filename.endsWith(".json")) {
    const parsed = JSON.parse(contents);
    if (!Array.isArray(parsed)) throw new Error("JSON file must contain an array");
    return parsed;
  }
  if (filename.endsWith(".csv")) {
    return parse(contents, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  }
  if (filename.endsWith(".md") || filename.endsWith(".markdown")) {
    return parseMdTable(contents);
  }
  throw new Error("Only JSON, CSV, MD, or Markdown files are supported");
}

async function importRecords(records) {
  const valid = [];
  const errors = [];
  records.forEach((record, index) => {
    try {
      valid.push(normalizeLead(record));
    } catch (error) {
      errors.push({ row: index + 1, error: error.message });
    }
  });

  let added = 0;
  let skipped = 0;
  if (valid.length) {
    try {
      const inserted = await Lead.insertMany(valid, { ordered: false });
      added = inserted.length;
    } catch (error) {
      added = error.insertedDocs?.length || 0;
      const writeErrors = error.writeErrors || [];
      skipped = writeErrors.filter((item) => item.code === 11000).length;
      for (const item of writeErrors.filter((entry) => entry.code !== 11000)) {
        errors.push({
          row: item.index + 1,
          error: item.errmsg || item.message || "Database rejected the record",
        });
      }
    }
  }

  return {
    added,
    skipped,
    failed: errors.length,
    total: records.length,
    errors: errors.slice(0, 20),
  };
}

function createApp() {
  const app = express();
  const clientDist = path.join(__dirname, "../client/dist");
  const allowedOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  });
  const enrichmentRateLimiter =
    rateLimit({
      windowMs: 15 * 60 * 1000,

      limit: 30,

      standardHeaders: "draft-7",

      legacyHeaders: false,

      message: {
        error:
          "Too many enrichment requests. Please try again later.",
      },
    });

  app.disable("x-powered-by");
  app.disable("etag");
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({
    origin: allowedOrigins.length ? allowedOrigins : false,
    credentials: false,
  }));
  app.use(express.json({ limit: "1mb" }));

  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.removeHeader("ETag");
    next();
  });

  app.use("/api", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }));

  app.get("/api/health", (req, res) => {
    const connected = mongoose.connection.readyState === 1;

    res.json({
      status: connected ? "ok" : "degraded",
      database: connected ? "connected" : "disconnected",
      hasMongoUri: Boolean(process.env.MONGO_URI || req.hasMongoUri),
      connectionError: req.lastDbError || null,
      databaseName: connected ? mongoose.connection.name : null,
      databaseHost: connected ? mongoose.connection.host : null,
    });
  });

  app.use("/api", authenticate);

  app.get("/api/leads", asyncRoute(async (req, res) => {

    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const search = String(req.query.search || "").trim();
    const jobCategory = String(req.query.jobCategory || "").trim().toLowerCase();
    const verificationStatus = String(
      req.query.verificationStatus || ""
    )
      .trim()
      .toLowerCase();

    const enrichmentStatus = String(
      req.query.enrichmentStatus || ""
    )
      .trim()
      .toLowerCase();
    const sortFields = new Set(["createdAt", "name", "company", "company_headcount"]);
    const sortBy = sortFields.has(req.query.sortBy) ? req.query.sortBy : "createdAt";
    const sortOrder = req.query.order === "asc" ? 1 : -1;
    const filter = {};
    if (search) {
      filter.$or = ["name", "company", "location", "company_industry", "email"].map(
        (field) => ({ [field]: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } })
      );
    }
    if (jobCategory === "sales") {
      filter.job_title = { $regex: /\bsales\b/i };
    } else if (jobCategory === "marketing") {
      filter.job_title = { $regex: /\bmarketing\b/i };
    } else if (jobCategory === "other") {
      filter.$and = [
        { job_title: { $exists: true, $ne: "" } },
        { job_title: { $not: /\b(sales|marketing)\b/i } },
      ];
    }
    if (
      ["accepted", "rejected", "unverified"].includes(
        verificationStatus
      )
    ) {
      filter.profile_verification_status =
        verificationStatus;
    }
    if (
      [
        "not_enriched",
        "enriched",
        "needs_review",
        "failed",
      ].includes(enrichmentStatus)
    ) {
      if (enrichmentStatus === "not_enriched") {
        filter.$and = [
          ...(filter.$and || []),
          {
            $or: [
              { "enrichment.status": "not_enriched" },
              { "enrichment.status": { $exists: false } },
              { enrichment: { $exists: false } },
            ],
          },
        ];
      } else {
        filter["enrichment.status"] =
          enrichmentStatus;
      }
    }

  const [
  leads,
  total,
  totalLeads,
  acceptedCount,
  rejectedCount,
  pendingCount,
] = await Promise.all([
  Lead.find(filter)
    .sort({ [sortBy]: sortOrder })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean(),

  Lead.countDocuments(filter),

  Lead.countDocuments({}),

  Lead.countDocuments({
    profile_verification_status: "accepted",
  }),

  Lead.countDocuments({
    profile_verification_status: "rejected",
  }),

  Lead.countDocuments({
    profile_verification_status: "unverified",
  }),
]);
  res.json({
  leads,
  page,
  limit,
  total,
  pages: Math.max(Math.ceil(total / limit), 1),

  summary: {
    total: totalLeads,
    accepted: acceptedCount,
    rejected: rejectedCount,
    pending: pendingCount,
  },
});
  }));

  app.post(
    "/api/leads/auto-verify",

    asyncRoute(async (req, res) => {
      const requestedLimit = Number.parseInt(
        req.body?.limit,
        10
      );

      const limit = Math.min(
        Math.max(
          Number.isFinite(requestedLimit)
            ? requestedLimit
            : 5,
          1
        ),
        10
      );

      const leads = await Lead.find({
        profile_verification_status: "unverified",
      })
        .sort({ createdAt: 1 })
        .limit(limit);

      const summary = {
        requested: limit,
        found: leads.length,
        processed: 0,
        accepted: 0,
        needsReview: 0,
        failed: 0,
        results: [],
      };

      for (const leadDocument of leads) {
        try {
          const lead = leadDocument.toObject();

          const {
            enrichment,
            decision,
          } = await autoVerifyLead(lead);

          summary.processed += 1;

          if (
            decision.action === "accepted" &&
            decision.profileSuggestion
          ) {
            const profileUrl =
              normalizeLinkedInProfileUrl(
                decision.profileSuggestion
                  .suggestedValue
              );

            const provider =
              normalizeEnrichmentProvider(
                decision.profileSuggestion
                  .providers?.[0] ||
                enrichment.providerUsed ||
                "tavily"
              );

            const confidence =
              normalizeEnrichmentConfidence(
                decision.profileSuggestion
                  .confidence ||
                enrichment.confidenceScore
              );

            const now = new Date();

            const updatedLead =
              await Lead.findByIdAndUpdate(
                lead._id,
                {
                $set: {
  linkedin_url: profileUrl,

  profile_verification_status:
    "accepted",

  enrichment_provider:
    provider,

  enrichment_confidence:
    confidence,

  enriched_at:
    now,

  profile_verified_at:
    now,

  "enrichment.status":
    "enriched",

  "enrichment.overall_confidence":
    confidence,

  "enrichment.provider_used":
    provider,

  "enrichment.enriched_at":
    now,

  "enrichment.fields.professional_profile.value":
    profileUrl,

  "enrichment.fields.professional_profile.confidence":
    confidence,

  "enrichment.fields.professional_profile.provider":
    provider,

  "enrichment.fields.professional_profile.source_urls":
    Array.isArray(
      decision.profileSuggestion.sourceUrls
    )
      ? decision.profileSuggestion.sourceUrls
      : [],

  "enrichment.fields.professional_profile.status":
    decision.profileSuggestion.status || "matched",

  "enrichment.fields.professional_profile.updated_at":
    now,
},

                  $pull: {
                    rejected_profile_urls:
                      profileUrl,
                  },

                  $push: {
                    verification_history: {
                      action: "accepted",

                      profile_url:
                        profileUrl,

                      provider,

                      confidence,

                      reason:
                        "high_confidence_match",

                      note:
                        "Automatically accepted by the verification engine.",

                      created_at:
                        now,
                    },
                  },
                },
                {
                  new: true,
                  runValidators: true,
                }
              );

            if (!updatedLead) {
              throw new Error(
                "Lead could not be updated"
              );
            }

            summary.accepted += 1;

            summary.results.push({
              leadId: String(lead._id),
              name: lead.name,
              action: "accepted",
              confidence,
              profileUrl,
            });

            continue;
          }


          const now = new Date();

const provider =
  normalizeEnrichmentProvider(
    enrichment.providerUsed || ""
  );

const confidence =
  normalizeEnrichmentConfidence(
    enrichment.confidenceScore
  );

const professionalProfileSuggestion =
  Array.isArray(enrichment.suggestedUpdates)
    ? enrichment.suggestedUpdates.find(
        (item) =>
          item.field === "professional_profile" &&
          item.suggestedValue
      )
    : null;

const needsReviewUpdate = {
  "enrichment.status": "needs_review",

  "enrichment.overall_confidence":
    confidence,

  "enrichment.provider_used":
    provider,

  "enrichment.providers_attempted":
    Array.isArray(
      enrichment.providersAttempted
    )
      ? enrichment.providersAttempted
      : [],

  "enrichment.enriched_at":
    now,

  "enrichment.matched_fields":
    Array.isArray(
      enrichment.matchedFields
    )
      ? enrichment.matchedFields
      : [],

  "enrichment.conflicting_fields":
    Array.isArray(
      enrichment.conflictingFields
    )
      ? enrichment.conflictingFields
      : [],

  "enrichment.reasons":
    Array.isArray(enrichment.reasons)
      ? enrichment.reasons
      : [],

  "enrichment.sources":
    Array.isArray(enrichment.sources)
      ? enrichment.sources
      : [],

  "enrichment.warnings":
    Array.isArray(enrichment.warnings)
      ? enrichment.warnings
      : [],

  enrichment_provider:
    provider,

  enrichment_confidence:
    confidence,

  enriched_at:
    now,
};

if (professionalProfileSuggestion) {
  needsReviewUpdate[
    "enrichment.fields.professional_profile.value"
  ] =
    professionalProfileSuggestion.suggestedValue;

  needsReviewUpdate[
    "enrichment.fields.professional_profile.confidence"
  ] =
    normalizeEnrichmentConfidence(
      professionalProfileSuggestion.confidence
    );

  needsReviewUpdate[
    "enrichment.fields.professional_profile.provider"
  ] =
    Array.isArray(
      professionalProfileSuggestion.providers
    )
      ? professionalProfileSuggestion.providers.join("+")
      : provider;

  needsReviewUpdate[
    "enrichment.fields.professional_profile.source_urls"
  ] =
    Array.isArray(
      professionalProfileSuggestion.sourceUrls
    )
      ? professionalProfileSuggestion.sourceUrls
      : [];

  needsReviewUpdate[
    "enrichment.fields.professional_profile.status"
  ] =
    professionalProfileSuggestion.status || "";

  needsReviewUpdate[
    "enrichment.fields.professional_profile.updated_at"
  ] =
    now;
}

await Lead.findByIdAndUpdate(
  lead._id,
  {
    $set: needsReviewUpdate,
  },
  {
    runValidators: true,
  }
);
          

          summary.needsReview += 1;

          summary.results.push({
            leadId: String(lead._id),
            name: lead.name,
            action: "needs_review",
            reason: decision.reason,
            confidence:
              Number(
                enrichment.confidenceScore
              ) || 0,
          });
        } catch (error) {
          summary.failed += 1;

          summary.results.push({
            leadId: String(
              leadDocument._id
            ),

            name:
              leadDocument.name,

            action:
              "failed",

            error:
              error.message ||
              "Auto verification failed",
          });
        }
      }

      return res.json(summary);
    })
  );


  app.post(
    "/api/leads/:id/check-duplicates",


    asyncRoute(async (req, res) => {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({
          error: "Invalid lead ID",
        });
      }

      const lead = await Lead.findById(req.params.id).lean();

      if (!lead) {
        return res.status(404).json({
          error: "Lead not found",
        });
      }

      const duplicateCheck = await findLocalLeadMatches(
        lead,
        lead._id
      );

      return res.json({
        lead: {
          _id: lead._id,
          name: lead.name,
          job_title: lead.job_title,
          company: lead.company,
          location: lead.location,
          email: lead.email,
          phone: lead.phone,
        },
        duplicateCheck,
      });
    })
  );

  app.post(
    "/api/leads/:id/enrich",

    enrichmentRateLimiter,

    asyncRoute(async (req, res) => {
      if (
        !mongoose.isValidObjectId(
          req.params.id
        )
      ) {
        return res.status(400).json({
          error: "Invalid lead ID",
        });
      }

      const requestBody =
        req.body &&
          typeof req.body === "object" &&
          !Array.isArray(req.body)
          ? req.body
          : {};

      if (
        Object.prototype.hasOwnProperty.call(
          requestBody,
          "forceExternalLookup"
        ) &&
        typeof requestBody
          .forceExternalLookup !==
        "boolean"
      ) {
        return res.status(400).json({
          error:
            "forceExternalLookup must be a boolean",
        });
      }

      const forceExternalLookup =
        requestBody.forceExternalLookup ===
        true;

      const lead = await Lead.findById(
        req.params.id
      ).lean();

      if (!lead) {
        return res.status(404).json({
          error: "Lead not found",
        });
      }

      if (
        lead.profile_verification_status !==
        "accepted"
      ) {
        return res.status(409).json({
          error:
            "Only accepted leads can be enriched.",
        });
      }

      const leadPreview =
        getLeadPreview(lead);

      /*
       * Local duplicate detection always runs
       * before external enrichment.
       */
      const duplicateCheck =
        await findLocalLeadMatches(
          lead,
          lead._id
        );

      const strongLocalDuplicate =
        hasStrongLocalDuplicate(
          duplicateCheck
        );


      if (
        strongLocalDuplicate &&
        !forceExternalLookup
      ) {
        const localConfidence =
          getBestLocalConfidence(
            duplicateCheck
          ) || 100;

        return res.json({
          lead: leadPreview,

          duplicateCheck,

          enrichment: {
            success: true,

            status:
              "local_duplicate_found",

            confidenceScore:
              localConfidence,

            providerUsed: "local",

            providersAttempted: [],

            fallbackTriggered: false,

            fallbackReason: null,

            matchedFields: [],

            conflictingFields: [],

            reasons: [
              "A strong duplicate was found in the local database. External enrichment providers were not called.",
            ],

            suggestedUpdates: [],

            candidates: [],

            sources: [],

            warnings: [],
          },
        });
      }



      /*
       * External workflow:
       * PDL → Tavily fallback → scoring
       * → filtering → merging.
       */
      const processingStartedAt = new Date();

      await Lead.findByIdAndUpdate(
        lead._id,
        {
          $set: {
            "enrichment.status": "processing",
          },
        },
        {
          runValidators: true,
        }
      );

      try {
        const enrichment =
          await enrichLead(leadPreview);

        const now = new Date();

        const enrichmentStatus =
          enrichment.status === "strong_match"
            ? "enriched"
            : enrichment.status === "manual_review_required"
              ? "needs_review"
              : "failed";

        /*
         * Convert suggestedUpdates into field-level
         * enrichment data for MongoDB.
         */
        const enrichmentFields = {};

        for (
          const suggestion of
          enrichment.suggestedUpdates || []
        ) {
          const allowedFields = new Set([
            "name",
            "job_title",
            "company",
            "location",
            "email",
            "phone",
            "professional_profile",
          ]);

          if (
            !allowedFields.has(
              suggestion.field
            )
          ) {
            continue;
          }

          enrichmentFields[
            suggestion.field
          ] = {
            value:
              suggestion.suggestedValue || "",

            confidence:
              normalizeEnrichmentConfidence(
                suggestion.confidence
              ),

            provider:
              Array.isArray(
                suggestion.providers
              )
                ? suggestion.providers.join("+")
                : "",

            source_urls:
              Array.isArray(
                suggestion.sourceUrls
              )
                ? suggestion.sourceUrls
                : [],

            status:
              suggestion.status || "",

            updated_at: now,
          };
        }

        const setFields = {
          "enrichment.status":
            enrichmentStatus,

          "enrichment.overall_confidence":
            normalizeEnrichmentConfidence(
              enrichment.confidenceScore
            ),

          "enrichment.provider_used":
            normalizeEnrichmentProvider(
              enrichment.providerUsed || ""
            ),

          "enrichment.providers_attempted":
            Array.isArray(
              enrichment.providersAttempted
            )
              ? enrichment.providersAttempted
              : [],

          "enrichment.enriched_at":
            now,

          "enrichment.matched_fields":
            Array.isArray(
              enrichment.matchedFields
            )
              ? enrichment.matchedFields
              : [],

          "enrichment.conflicting_fields":
            Array.isArray(
              enrichment.conflictingFields
            )
              ? enrichment.conflictingFields
              : [],

          "enrichment.reasons":
            Array.isArray(
              enrichment.reasons
            )
              ? enrichment.reasons
              : [],

          "enrichment.sources":
            Array.isArray(
              enrichment.sources
            )
              ? enrichment.sources
              : [],

          "enrichment.warnings":
            Array.isArray(
              enrichment.warnings
            )
              ? enrichment.warnings
              : [],

          /*
           * Keep old fields synchronized.
           */
          enrichment_provider:
            normalizeEnrichmentProvider(
              enrichment.providerUsed || ""
            ),

          enrichment_confidence:
            normalizeEnrichmentConfidence(
              enrichment.confidenceScore
            ),

          enriched_at: now,
        };

        /*
         * Only write fields that actually
         * received enrichment suggestions.
         */
        for (
          const [field, data] of
          Object.entries(enrichmentFields)
        ) {
          setFields[
            `enrichment.fields.${field}`
          ] = data;
        }

        const updatedLead =
          await Lead.findByIdAndUpdate(
            lead._id,
            {
              $set: setFields,

              $push: {
                verification_history: {
                  action: "enriched",

                  profile_url:
                    lead.linkedin_url || "",

                  provider:
                    enrichment.providerUsed || "",

                  confidence:
                    normalizeEnrichmentConfidence(
                      enrichment.confidenceScore
                    ),

                  reason:
                    enrichmentStatus,

                  note:
                    "Lead enrichment completed.",

                  created_at: now,
                },
              },
            },
            {
              new: true,
              runValidators: true,
            }
          );

        return res.json({
          success: true,
          lead: updatedLead,
          duplicateCheck,
          enrichment,
        });
      } catch (error) {
        await Lead.findByIdAndUpdate(
          lead._id,
          {
            $set: {
              "enrichment.status":
                "failed",

              "enrichment.enriched_at":
                processingStartedAt,
            },
          }
        );

        throw error;
      }
    })
  );



  app.patch(
    "/api/leads/:id/profile/accept",

    asyncRoute(async (req, res) => {
      if (
        !mongoose.isValidObjectId(
          req.params.id
        )
      ) {
        return res.status(400).json({
          error: "Invalid lead ID",
        });
      }

      let profileUrl;

      try {
        profileUrl =
          normalizeLinkedInProfileUrl(
            req.body?.profileUrl
          );
      } catch (error) {
        return res.status(400).json({
          error: error.message,
        });
      }

      const provider =
        normalizeEnrichmentProvider(
          req.body?.provider || "tavily"
        );

      const confidence =
        normalizeEnrichmentConfidence(
          req.body?.confidence
        );

      const now = new Date();

      const lead =
        await Lead.findByIdAndUpdate(
          req.params.id,
          {
                   $set: {
  linkedin_url: profileUrl,

  profile_verification_status:
    "accepted",

  enrichment_provider:
    provider,

  enrichment_confidence:
    confidence,

  enriched_at: now,

  profile_verified_at: now,

  "enrichment.status":
    "enriched",

  "enrichment.overall_confidence":
    confidence,

  "enrichment.provider_used":
    provider,

  "enrichment.enriched_at":
    now,

  "enrichment.fields.professional_profile.value":
    profileUrl,

  "enrichment.fields.professional_profile.confidence":
    confidence,

  "enrichment.fields.professional_profile.provider":
    provider,

  "enrichment.fields.professional_profile.source_urls":
    [profileUrl],

  "enrichment.fields.professional_profile.status":
    "accepted",

  "enrichment.fields.professional_profile.updated_at":
    now,
},

            $pull: {
              rejected_profile_urls:
                profileUrl,
            },
            $push: {
              verification_history: {
                action: "accepted",
                profile_url: profileUrl,
                provider,
                confidence,
                reason: "",
                note: "",
                created_at: now,
              },
            },
          },
          {
            new: true,
            runValidators: true,
          }
        );




      if (!lead) {
        return res.status(404).json({
          error: "Lead not found",
        });
      }

      return res.json({
        success: true,
        message:
          "LinkedIn profile accepted successfully.",
        lead,
      });
    })
  );

  app.patch(
    "/api/leads/:id/profile/reject",

    asyncRoute(async (req, res) => {
      if (
        !mongoose.isValidObjectId(
          req.params.id
        )
      ) {
        return res.status(400).json({
          error: "Invalid lead ID",
        });
      }

      let profileUrl;
      let reason;
      let note;

      try {
        profileUrl =
          normalizeLinkedInProfileUrl(
            req.body?.profileUrl
          );

        reason =
          normalizeRejectionReason(
            req.body?.reason
          );

        note =
          normalizeRejectionNote(
            req.body?.note
          );
      } catch (error) {
        return res.status(400).json({
          error: error.message,
        });
      }

      const provider =
        normalizeEnrichmentProvider(
          
          req.body?.provider || "tavily"
        );

      const confidence =
        normalizeEnrichmentConfidence(
          req.body?.confidence
        );

      const existingLead =
        await Lead.findById(
          req.params.id
        );

      if (!existingLead) {
        return res.status(404).json({
          error: "Lead not found",
        });
      }

      const now = new Date();

     const updateFields = {
  profile_verification_status:
    "rejected",

  enrichment_provider:
    provider,

  enrichment_confidence:
    confidence,

  enriched_at:
    now,

  profile_verified_at:
    null,

  "enrichment.status":
    "not_enriched",

  "enrichment.overall_confidence":
    0,

  "enrichment.provider_used":
    "",

  "enrichment.providers_attempted":
    [],

  "enrichment.enriched_at":
    null,

  "enrichment.matched_fields":
    [],

  "enrichment.conflicting_fields":
    [],

  "enrichment.reasons":
    [],

  "enrichment.sources":
    [],

  "enrichment.warnings":
    [],

  "enrichment.fields.professional_profile.value":
    "",

  "enrichment.fields.professional_profile.confidence":
    0,

  "enrichment.fields.professional_profile.provider":
    "",

  "enrichment.fields.professional_profile.source_urls":
    [],

  "enrichment.fields.professional_profile.status":
    "",

  "enrichment.fields.professional_profile.updated_at":
    null,
};

      if (
        String(
          existingLead.linkedin_url || ""
        ).trim() === profileUrl
      ) {
        updateFields.linkedin_url = "";
      }

      const historyEntry = {
        profile_url:
          profileUrl,

        provider,

        confidence,

        reason,

        note,

        rejected_at:
          now,
      };

      const lead =
        await Lead.findByIdAndUpdate(
          req.params.id,
          {
            $set: updateFields,

            $addToSet: {
              rejected_profile_urls:
                profileUrl,
            },

            $push: {
              rejected_profile_history: historyEntry,

              verification_history: {
                action: "rejected",
                profile_url: profileUrl,
                provider,
                confidence,
                reason,
                note,
                created_at: now,
              },
            },
          },
          {
            new: true,
            runValidators: true,
          }
        );

      return res.json({
        success: true,

        message:
          "LinkedIn profile rejected successfully.",

        lead,
      });
    })
  );

  app.post("/api/leads", asyncRoute(async (req, res) => {
    try {
      const lead = await Lead.create(normalizeLead(req.body));
      res.status(201).json({ lead });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ error: "This name and company already exist" });
      }
      throw error;
    }
  }));

  app.post("/api/leads/upload", upload.single("file"), asyncRoute(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    let records;
    try {
      records = parseUpload(req.file);
    } catch (error) {
      return res.status(400).json({ error: `Failed to parse file: ${error.message}` });
    }
    res.json(await importRecords(records));
  }));

  app.post("/api/leads/paste", asyncRoute(async (req, res) => {
    const text = typeof req.body.text === "string" ? req.body.text : "";
    if (!text.trim()) return res.status(400).json({ error: "No text provided" });
    let records;
    try {
      records = parseMdTable(text);
    } catch (error) {
      return res.status(400).json({ error: `Failed to parse: ${error.message}` });
    }
    res.json(await importRecords(records));
  }));

  app.put("/api/leads/:id", asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid lead ID" });
    }
    try {
      const lead = await Lead.findByIdAndUpdate(
        req.params.id,
        normalizeLead(req.body),
        { new: true, runValidators: true }
      );
      if (!lead) return res.status(404).json({ error: "Lead not found" });
      res.json({ lead });
    }

    catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ error: "This name and company already exist" });
      }
      throw error;
    }
  }));

  app.patch("/api/leads/:id/done", asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid lead ID" });
    }
    if (typeof req.body.is_done !== "boolean") {
      return res.status(400).json({ error: "is_done must be a boolean" });
    }
    const lead = await Lead.findByIdAndUpdate(
      req.params.id,
      { is_done: req.body.is_done },
      { new: true, runValidators: true }
    );
    if (!lead) return res.status(404).json({ error: "Lead not found" });
    res.json({ lead });
  }));

  app.delete("/api/leads/:id", asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid lead ID" });
    }
    const lead = await Lead.findByIdAndDelete(req.params.id);
    if (!lead) return res.status(404).json({ error: "Lead not found" });
    res.json({ success: true });
  }));

  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get("*", (req, res) => res.sendFile(path.join(clientDist, "index.html")));
  }

  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
      return res.status(400).json({
        error: error.code === "LIMIT_FILE_SIZE" ? "File exceeds the 2 MB limit" : error.message,
      });
    }
    console.error(error);
    if (res.headersSent) return next(error);
    const status = error.name === "ValidationError" || error.message?.includes("required") ? 400 : 500;
    res.status(status).json({ error: status === 500 ? "Internal server error" : error.message });
  });

  return app;
}

function validateEnvironment() {
  const required = ["MONGO_URI", "API_USERNAME", "API_PASSWORD"];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
}

async function start() {
  validateEnvironment();


  await connect(process.env.MONGO_URI);

  console.log("Connected host:", mongoose.connection.host);




  console.log("Connected database:", mongoose.connection.name);

  const port = Number(process.env.SERVER_PORT) || 4000;

  mongoose.connection.once("open", () => {
    console.log("Connected Host:", mongoose.connection.host);
    console.log("Connected DB:", mongoose.connection.name);
  });
  return createApp().listen(port, "0.0.0.0", () => {
    console.log(`Server running on port ${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Server failed to start:", error.message);
    process.exit(1);
  });
}

module.exports = {
  createApp,
  importRecords,
  parseUpload,
  start,
  validateEnvironment,
  normalizeStatus,
  getLocalDuplicateCandidates,
  getCandidateConfidence,
  getBestLocalConfidence,
  hasStrongLocalDuplicate,
  getLeadPreview,
  isStrongDuplicateStatus,
  normalizeLinkedInProfileUrl,
  normalizeEnrichmentProvider,
  normalizeEnrichmentConfidence,
  normalizeRejectionReason,
  normalizeRejectionNote,
};
