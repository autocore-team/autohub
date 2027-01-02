# Adding diagnostic trouble codes

## Files and local checks

- Add or update records in `data/dtc/records/*.json`. Keep one JSON array per batch or diagnostic system.
- Add source editions and page or section locators to `data/dtc/sources.json`. Check the assembled catalog against `data/dtc/schema.json`.
- Run `npm run dtc:validate` to validate the catalog, `npm run dtc:test` to exercise the rules, or `npm run dtc:check` to run both. The full `npm test` also runs both DTC checks. Validation is offline.
- Run `npm run dtc:generate` after changing a definition, source or translation review. Commit the generated `assets/js/dtc-index.js` and `assets/dtc/*.json` with the inputs. The offline check rejects stale search assets. Diagnostics uses these assets to display verified, eligible OBD-II definitions. Reviewed standalone articles have separate editorial JSON records.

## Record and review workflow

1. Give the record a stable ID and preserve the original code, including leading zeroes, separators and variant suffixes. Store uppercase code symbols. Use the `obd2` namespace for standardized codes and `oem:<make>:<system>` or `legacy:<make>:<system>` for their own systems. Verify the assignment from documentation. For standardized five-character codes, P, B, C and U map to Powertrain, Body, Chassis and Network. Link related codes by record ID. Equal spelling across namespaces is valid and does not establish equivalence.
2. Store the checked definition and an original plain-language explanation in `definition.text.en`. A translation can be added as `es`, `fr` or `de` when both title and explanation are ready. Keep the scope and evidence shared with the definition. Once the translated technical meaning has been reviewed against the English definition, record the review date and fingerprint for that locale under `definition.translationReviews`. The fingerprint covers the English and translated title and explanation. If any of those strings change, remove the stale approval until the translation is reviewed again. Generate a new fingerprint only after that review, using `translationFingerprint(record.definition.text, locale)` from `scripts/dtc/validate.mjs`. A translation without a current approval stays out of the public index. For additional claims, store each language under that claim's `text`.
3. Give every verified statement its own evidence references and verification date. Use `source-id#locator-id` for the precise passage. The locator declares which type of statement and DTC it supports. A definition locator must identify exactly one DTC, even when several codes appear on the same page or in the same table. A standardized-code definition locator can use `kind: standard` for the published meaning in an OEM chart. Vehicle observations, limits, and repair instructions from the same document must carry their own applicable vehicle scopes.
4. Choose the content level independently of verification. Keep a partial record on `hold`. Use `eligible` only after reviewing the definition and all included claims. Private notes and documents belong outside the tracked or deployed tree. `hold` does not protect a tracked file from disclosure.

| Content level | Required for eligibility |
| --- | --- |
| `basic` | A verified definition and plain-language explanation. Extra technical claims can wait. |
| `extended` | Verified symptoms, possible causes and at least one preliminary check. |
| `vehicleSpecific` | At least one verified procedure with a precise vehicle scope and vehicle-scoped evidence. Every included claim must be verified. |

Use `checkBeforeYouReplace` for `preliminaryCheck`, `measurement`, `replacementGuard` and `diyLimit` claim types. Each needs its own applicability, text, verification status and evidence. Keep the array empty when advice is unverified. Service procedures belong in `claims` with kind `procedure`; unsupported safety and driving advice should be omitted. For occupational procedures, carry the source's audience and prerequisites in the reviewed text.

## Applicability and source revisions

Vehicle scopes specify an exact make, model, market, control module and inclusive model-year interval. Add engine, generation, trim, transmission and exact VIN conditions whenever the published passage restricts any of them. Use one locator for each distinct application row. Every cited locator must cover the entire claim. Split claims when several sources support different scopes. Scope containment can narrow the model years, but it does not interpret masked VIN patterns. Carry the exact documented condition forward. Follow the service procedure's own applicability and requirements in addition to the bulletin's affected-vehicles table.

Register the publisher, document title and number, publication date, edition, public HTTPS URL, last checked date, and one or more locators. Use the publicly assigned archive identifier if no manufacturer document number is visible. A month-only date or null edition preserves the precision available in the document. When a later version is known, add it and point the old entry to it through `supersededBy`. This link can point to the newest confirmed replacement when intervening editions have not all been registered. Keep old evidence for provenance and use the newer text for verified vehicle claims and service steps.

### Honda 21-007

The latest public copy located in the NHTSA archive and indexed manufacturer documents as of 2026-12-26 was Version 7, dated June 2, 2023. No more recent edition was located. Version 7 prints a supersession date of February 18, 2022, and the archive also contains Version 6 dated June 1, 2022. The registry records the known historical editions rather than inferring a direct revision sequence. There is also a separate bulletin, Honda 23-042, for certain 2018–2019 Fit CVT vehicles subject to a Honda VIN eligibility check. It is not a newer edition of 21-007.

Version 7's affected-vehicles table covers the US-market applications below. Its corrective-action table splits the checks and repairs again by model years and transmission. The six registry locators for Version 7 support symptoms and possible causes only. This pilot does not include procedures, parts advice or warranty claims.

| Model year | Version 7 affected-vehicle row |
| --- | --- |
| 2016 | After `3HG......GM704625` or after `JHM......GX026880` |
| 2017 | All VINs |
| 2018 | Manual transmission only |
| 2019 | Manual transmission |
| 2019 | CVT after `3HG......KM710393` |
| 2020 | All VINs in the affected-vehicles table |

[Honda 21-007 V7, PDF page 1](https://static.nhtsa.gov/odi/tsbs/2023/MC-10237806-0001.pdf#page=1) · [V6, PDF page 1](https://static.nhtsa.gov/odi/tsbs/2022/MC-10215233-0001.pdf#page=1) · [Honda 23-042, PDF page 1](https://static.nhtsa.gov/odi/tsbs/2023/MC-10237807-0001.pdf#page=1)

## What offline checks can establish

The checks enforce the data contract, including that definition evidence points to a single registered code. The pilot has no structured cylinder-number field. The validator does not interpret English prose or verify that the cited passage actually says what the record claims. The wording and cylinder numbers in titles and explanations, source authenticity, translation quality, technical accuracy and whether a new source revision has appeared still require editorial review. The schema checker implements the subset of JSON Schema used here and rejects unsupported keywords encountered during validation. No external package or browser is needed for the DTC checks.

## Static reference pages

The English reference at `dtc/p0420.html` combines the published definition from the canonical record with reviewed editorial content in `data/dtc/reference-pages/p0420.json`. The basic catalog record and public search index do not include the editorial claims. Each claim cites a document, PDF page and section. Each document records its applicability. Cite a catalog document via its existing ID and use the exact source passage for each additional claim.

1. Add a separate JSON file under `data/dtc/reference-pages/` for the exact ID of a verified, eligible, unambiguous OBD-II record. Files in this directory are publication inputs. Keep editorial drafts elsewhere.
2. Follow `data/dtc/reference-page.schema.json`. Review the original text, applicability, sources and cited passages, then record the review date. Include a current catalog source for the canonical definition even if the article uses its own definition wording. Cite a page number for PDF evidence.
3. Run `npm run dtc:pages:generate`. It validates the catalog and editorial inputs before writing, renders the article at `dtc/<lowercase-code>.html`, and updates related article links, Diagnostic Guides, the links used by Diagnostics for **Full guide**, and `sitemap-core.xml`. Only codes with reviewed editorial records receive an article link. The existing search language support remains EN, ES, FR and DE, and the standalone articles are English.
4. Run `npm run dtc:pages:check` to compare the complete publication without writing files, and `npm test` before publishing. Include the editorial JSON and generated changes in the same release. The site contract derives the expected article URLs from the editorial inputs.

Keep the stable record ID for each published article. The generator refuses to proceed if an existing article, Diagnostic Guide entry or core sitemap URL loses its editorial record. Any intentional retirement requires a separately reviewed URL policy. Offline checks validate evidence references and source metadata. They cannot confirm what an external document says or whether it has since been superseded.
