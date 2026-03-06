# Clause Benchmark Database

## What This Is

This directory contains the **market-standard clause benchmark database** used by ClearContract's legal analysis engine. It provides reference data that the LLM uses to compare and score clauses found in uploaded documents.

**This is NOT client data.** It is static reference material describing what market-standard language looks like across common contract types.

## Contents

- `clause_benchmarks.json` — The complete benchmark database

## Structure

The JSON file contains benchmarks organized by document type:

| Document Type | Key | Clause Count |
|---|---|---|
| NDA / Confidentiality Agreement | `nda` | 8 |
| Vendor / Service Agreement | `vendor_agreement` | 8 |
| Employment Agreement | `employment_agreement` | 6 |
| Commercial Lease | `commercial_lease` | 8 |
| Consulting Agreement | `consulting_agreement` | 5 |
| Licensing Agreement | `licensing_agreement` | 6 |

Each clause entry includes:

- **displayName** — Human-readable clause name
- **marketStandard** — Description of what market-standard language looks like
- **riskIndicators** — Patterns that signal risk, each with a severity level (LOW, MEDIUM, HIGH, CRITICAL) and explanation
- **redFlags** — Specific conditions that warrant immediate attention

## How It Is Used

1. The benchmark database is pre-loaded into the CVM (Confidential Virtual Machine) Docker image at build time.
2. When a document is uploaded for analysis, the legal analysis system prompt (see `cvm/prompts/`) injects these benchmarks into the LLM context.
3. The LLM compares each clause in the uploaded document against the relevant benchmarks to determine risk levels and generate redline suggestions.
4. All processing happens inside the TEE (Trusted Execution Environment) — the benchmarks never leave the enclave alongside client data.

## Versioning

The file includes a `version` field and `lastUpdated` timestamp. When benchmarks are updated, bump the version following semver:

- **Patch** (1.0.x): Typo fixes, minor wording improvements
- **Minor** (1.x.0): New clauses added to existing document types, new risk indicators
- **Major** (x.0.0): New document types, structural changes to the schema
