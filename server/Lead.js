const mongoose = require("mongoose");

const leadSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    job_title: {
      type: String,
      trim: true,
    },

    company: {
      type: String,
      required: true,
      trim: true,
    },

    location: {
      type: String,
      trim: true,
    },

    company_headcount: Number,

    company_industry: {
      type: String,
      trim: true,
    },

    company_type: {
      type: String,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
    },

    /*
     * Accepted professional profile URL.
     */
    linkedin_url: {
      type: String,
      trim: true,
      default: "",
    },

    /*
     * Current verification state of the profile.
     */
    profile_verification_status: {
      type: String,
      enum: [
        "unverified",
        "accepted",
        "rejected",
      ],
      default: "unverified",
    },

    /*
     * External provider that found the profile.
     * Example: tavily
     */
    enrichment_provider: {
      type: String,
      trim: true,
      default: "",
    },

    /*
     * Confidence score returned during enrichment.
     */
    enrichment_confidence: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },

    /*
     * Last successful enrichment time.
     */
    enriched_at: {
      type: Date,
      default: null,
    },

    /*
 * Detailed AI enrichment state and field-level results.
 */
    enrichment: {
      status: {
        type: String,
        enum: [
          "not_enriched",
          "processing",
          "enriched",
          "needs_review",
          "failed",
        ],
        default: "not_enriched",
      },

      overall_confidence: {
        type: Number,
        min: 0,
        max: 100,
        default: 0,
      },

      provider_used: {
        type: String,
        trim: true,
        default: "",
      },

      providers_attempted: {
        type: [String],
        default: [],
      },

      enriched_at: {
        type: Date,
        default: null,
      },

      matched_fields: {
        type: [String],
        default: [],
      },

      conflicting_fields: {
        type: [String],
        default: [],
      },

      reasons: {
        type: [String],
        default: [],
      },

      fields: {
        name: {
          value: {
            type: String,
            trim: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          source_urls: {
            type: [String],
            default: [],
          },
          status: {
            type: String,
            trim: true,
            default: "",
          },
          updated_at: {
            type: Date,
            default: null,
          },
        },

        job_title: {
          value: {
            type: String,
            trim: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          source_urls: {
            type: [String],
            default: [],
          },
          status: {
            type: String,
            trim: true,
            default: "",
          },
          updated_at: {
            type: Date,
            default: null,
          },
        },

        company: {
          value: {
            type: String,
            trim: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          source_urls: {
            type: [String],
            default: [],
          },
          status: {
            type: String,
            trim: true,
            default: "",
          },
          updated_at: {
            type: Date,
            default: null,
          },
        },

        location: {
          value: {
            type: String,
            trim: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          source_urls: {
            type: [String],
            default: [],
          },
          status: {
            type: String,
            trim: true,
            default: "",
          },
          updated_at: {
            type: Date,
            default: null,
          },
        },

        email: {
          value: {
            type: String,
            trim: true,
            lowercase: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          source_urls: {
            type: [String],
            default: [],
          },
          status: {
            type: String,
            trim: true,
            default: "",
          },
          updated_at: {
            type: Date,
            default: null,
          },
        },

        phone: {
          value: {
            type: String,
            trim: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          source_urls: {
            type: [String],
            default: [],
          },
          status: {
            type: String,
            trim: true,
            default: "",
          },
          updated_at: {
            type: Date,
            default: null,
          },
        },

        professional_profile: {
          value: {
            type: String,
            trim: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          source_urls: {
            type: [String],
            default: [],
          },
          status: {
            type: String,
            trim: true,
            default: "",
          },
          updated_at: {
            type: Date,
            default: null,
          },
        },
      },

      sources: {
        type: [
          {
            provider: {
              type: String,
              trim: true,
              default: "",
            },

            title: {
              type: String,
              trim: true,
              default: "",
            },

            url: {
              type: String,
              trim: true,
              default: "",
            },

            confidence: {
              type: Number,
              min: 0,
              max: 100,
              default: 0,
            },
          },
        ],
        default: [],
      },

      warnings: {
        type: [
          {
            provider: {
              type: String,
              trim: true,
              default: "",
            },

            code: {
              type: String,
              trim: true,
              default: "",
            },

            message: {
              type: String,
              trim: true,
              default: "",
            },
          },
        ],
        default: [],
      },
    },


    /*
     * Time when the profile was manually accepted.
     */
    profile_verified_at: {
      type: Date,
      default: null,
    },

    /*
     * Rejected URLs are stored so the same profile
     * can be identified during future searches.
     */
    rejected_profile_urls: {
      type: [
        {
          type: String,
          trim: true,
        },
      ],
      default: [],
    },

    rejected_profile_history: {
      type: [
        {
          profile_url: {
            type: String,
            trim: true,
            required: true,
          },
          provider: {
            type: String,
            trim: true,
            default: "",
          },
          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },
          reason: {
            type: String,
            enum: [
              "wrong_person",
              "wrong_company",
              "outdated_profile",
              "duplicate_profile",
              "insufficient_evidence",
              "other",
            ],
            required: true,
          },
          note: {
            type: String,
            trim: true,
            maxlength: 500,
            default: "",
          },
          rejected_at: {
            type: Date,
            default: Date.now,
          },
        },
      ],
      default: [],
    },

    verification_history: {
      type: [
        {
          action: {
            type: String,
            enum: [
              "accepted",
              "rejected",
              "restored",
              "enriched",
              "manual_update",
            ],
            required: true,
          },

          profile_url: {
            type: String,
            trim: true,
            default: "",
          },

          provider: {
            type: String,
            trim: true,
            default: "",
          },

          confidence: {
            type: Number,
            min: 0,
            max: 100,
            default: 0,
          },

          reason: {
            type: String,
            trim: true,
            default: "",
          },

          note: {
            type: String,
            trim: true,
            maxlength: 500,
            default: "",
          },

          created_at: {
            type: Date,
            default: Date.now,
          },
        },
      ],
      default: [],
    },

    is_done: {
      type: Boolean,
      default: false,
    },

  },
  {
    timestamps: true,
  }
);

/*
 * Duplicate prevention:
 * same name + company = duplicate.
 */
leadSchema.index(
  {
    name: 1,
    company: 1,
  },
  {
    unique: true,
    collation: {
      locale: "en",
      strength: 2,
    },
  }
);

module.exports = mongoose.model(
  "Lead",
  leadSchema
);