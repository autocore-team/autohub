import { pathToFileURL } from 'node:url';
import { loadCanonical } from '../oil/validate.mjs';
import { additionalFitmentErrors } from './additional-fitments.mjs';
import {
  LANGUAGES,
  EMPTY_REGIONS,
  LEGACY_CANONICAL_PATH,
  REGIONS,
  SOURCE_SCHEMA_PATH,
  VERIFIED_ENGINE_ID,
  assertCondition,
  formatCounts,
  readSourceData,
  readText,
  sourceRegionFilePath
} from './lib.mjs';
import {
  VERIFICATION_STATUSES,
  validateRecordVerificationPolicy
} from './verification-policy.mjs';

function normalizeIdentityValue(value) {
  return String(value || '').normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function normalizedIdentityValues(record) {
  return new Set([
    record?.identity?.value,
    record?.code,
    ...(record?.aliases || [])
  ].map(normalizeIdentityValue).filter(Boolean));
}

function normalizedApplicationScope(record) {
  const cosmetic = /\b(sport|luxury|premium|base|trim|grade|automatic|manual|awd|4wd|2wd|rwd|fwd|sedan|saloon|coupe|wagon|estate|hatchback|transmission|drivetrain)\b/gi;
  return (record?.applications || [])
    .map((value) => String(value).toLowerCase().replace(cosmetic, '').replace(/\b(?:19|20)\d{2}\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim())
    .sort()
    .join('|');
}

function calibrationSignature(record, includeMarkets = true) {
  const signature = {
    displacement: record?.displacement,
    layout: record?.layout,
    fuelKey: record?.fuelKey,
    aspirationKey: record?.aspirationKey,
    injectionKey: record?.injectionKey,
    performance: record?.performance
  };
  if (includeMarkets) signature.markets = [...(record?.verification?.scope?.markets || [])].sort();
  return JSON.stringify(signature);
}

export function engineIdentityCollisionErrors(records) {
  const errors = [];
  for (let leftIndex = 0; leftIndex < records.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < records.length; rightIndex += 1) {
      const left = records[leftIndex];
      const right = records[rightIndex];
      if (!left?.identity && !right?.identity) continue;
      const overlap = [...normalizedIdentityValues(left)].find((value) => normalizedIdentityValues(right).has(value));
      const sameApplication = normalizedApplicationScope(left) === normalizedApplicationScope(right);
      const sameCalibration = calibrationSignature(left) === calibrationSignature(right);
      const sameApplicationSpecification = calibrationSignature(left, false) === calibrationSignature(right, false);
      const sameMaker = normalizeIdentityValue(left?.maker) === normalizeIdentityValue(right?.maker);
      const sameSemanticScope = sameMaker && sameApplication && sameCalibration;
      const applicationSpecificationCollision = sameMaker
        && sameApplicationSpecification
        && left?.identity?.type === 'applicationScopedSpecification'
        && right?.identity?.type === 'applicationScopedSpecification';
      if (applicationSpecificationCollision || sameSemanticScope || (overlap && sameCalibration)) {
        const collision = overlap ? `normalized identity ${overlap}` : 'one semantic engine scope through different identity types';
        errors.push(`${left.id || 'record'} and ${right.id || 'record'} reuse ${collision} without a documented material calibration or market-specific specification difference.`);
      }
    }
  }
  return errors;
}

export function validateEngineData(sourceData = readSourceData()) {
  const records = sourceData.records || [];
  const errors = [];
  const oilRecords = records.some(record => record?.verification?.additionalFitments !== undefined)
    ? new Map(loadCanonical().records.map(record => [record.id, record]))
    : new Map();

  const requiredStringFields = [
    'id',
    'maker',
    'regionKey',
    'years',
    'displacement',
    'layout',
    'fuelKey',
    'aspirationKey',
    'injectionKey',
    'blockKey',
    'timingKey',
    'consumption',
    'declaredLifeKey',
    'typicalLife',
    'oilRecord',
    'statusKey'
  ];

  try {
    JSON.parse(readText(SOURCE_SCHEMA_PATH));
  } catch (error) {
    errors.push(`schema.json must exist and be valid JSON: ${error.message}`);
  }

  try {
    readText(LEGACY_CANONICAL_PATH);
    errors.push('data/engines/canonical.json must not exist; source data lives in data/engines/source/regions/*.json.');
  } catch (error) {
    if (error.code !== 'ENOENT') errors.push(`Unable to check legacy canonical path: ${error.message}`);
  }

  assertCondition(Array.isArray(sourceData.regionFiles), 'sourceData.regionFiles must be an array.', errors);
  assertCondition(Array.isArray(records), 'records must be an array.', errors);
  assertCondition(records.length >= 100, `records must contain at least 100 entries, got ${records.length}.`, errors);

  for (const [regionIndex, region] of REGIONS.entries()) {
    const sourceFile = sourceData.regionFiles?.[regionIndex];
    const sourceLabel = sourceRegionFilePath(region);
    assertCondition(sourceFile?.schemaVersion === 1, `${sourceLabel}: schemaVersion must be 1.`, errors);
    assertCondition(sourceFile?.region === region, `${sourceLabel}: region must be ${region}.`, errors);
    assertCondition(Array.isArray(sourceFile?.records), `${sourceLabel}: records must be an array.`, errors);
    if (!EMPTY_REGIONS.has(region)) {
      assertCondition((sourceFile?.records || []).length >= 25, `${sourceLabel}: expected at least 25 records, got ${(sourceFile?.records || []).length}.`, errors);
    }
    for (const record of sourceFile?.records || []) {
      assertCondition(record.regionKey === region, `${sourceLabel}: ${record.id || 'record'} has regionKey ${record.regionKey}.`, errors);
    }
  }

  const ids = new Set();
  for (const [index, record] of records.entries()) {
    const label = record?.id || `record at index ${index}`;
    assertCondition(record && typeof record === 'object' && !Array.isArray(record), `${label}: record must be an object.`, errors);
    if (!record || typeof record !== 'object') continue;

    const usesNonCodeIdentity = ['officialPublicDesignation', 'applicationScopedSpecification'].includes(record.identity?.type);
    assertCondition(
      usesNonCodeIdentity || typeof record.code === 'string',
      `${label}: code must be a string unless identity.type is a supported non-code identity.`,
      errors
    );

    for (const field of requiredStringFields) {
      assertCondition(typeof record[field] === 'string', `${label}: ${field} must be a string.`, errors);
    }

    assertCondition(REGIONS.includes(record.regionKey), `${label}: unknown regionKey ${record.regionKey}.`, errors);
    assertCondition(!ids.has(record.id), `${label}: duplicate id.`, errors);
    ids.add(record.id);

    for (const arrayField of ['aliases', 'applications']) {
      assertCondition(Array.isArray(record[arrayField]), `${label}: ${arrayField} must be an array.`, errors);
      if (Array.isArray(record[arrayField])) {
        record[arrayField].forEach((value, valueIndex) => {
          assertCondition(typeof value === 'string', `${label}: ${arrayField}[${valueIndex}] must be a string.`, errors);
        });
      }
    }

    assertCondition(record.text && typeof record.text === 'object', `${label}: text must be an object.`, errors);
    for (const lang of LANGUAGES) {
      const localized = record.text?.[lang];
      assertCondition(localized && typeof localized === 'object', `${label}: missing text.${lang}.`, errors);
      for (const textField of ['construction', 'issues', 'pros', 'cons']) {
        assertCondition(typeof localized?.[textField] === 'string' && localized[textField].length > 0, `${label}: text.${lang}.${textField} must be a non-empty string.`, errors);
      }
    }

    const verification = record.verification;
    validateRecordVerificationPolicy(record, label, errors);
    errors.push(...additionalFitmentErrors(record, oilRecords));

    if (record.id === VERIFIED_ENGINE_ID) {
      assertCondition(verification?.status === 'verified', `${label}: B5202S must be verified.`, errors);
      assertCondition(verification?.sources.length === 1, `${label}: verified source must be present.`, errors);
      const source = verification?.sources?.[0];
      assertCondition(source?.type === 'manufacturer', `${label}: source type must be manufacturer.`, errors);
      assertCondition(source?.title === 'Volvo S70 Specifications 1997', `${label}: source title must match Volvo S70 Specifications 1997.`, errors);
      assertCondition(source?.publisher === 'Volvo Car Corporation', `${label}: source publisher must be Volvo Car Corporation.`, errors);
      assertCondition(source?.year === 1997, `${label}: source year must be 1997.`, errors);
      assertCondition(source?.url === 'https://www.volvoclub.org.uk/tech/S70Specifications1997.pdf', `${label}: source URL must match the Volvo S70 Specifications 1997 PDF.`, errors);
      assertCondition(source?.page === 2, `${label}: source page must be 2.`, errors);
      assertCondition(source?.checkedAt === '2026-08-22', `${label}: source checkedAt must be 2026-08-22.`, errors);
      assertCondition(Array.isArray(source?.fields), `${label}: source fields must be an array.`, errors);
      assertCondition(source?.fields?.includes('performance.powerKw'), `${label}: source must link performance.powerKw.`, errors);
      assertCondition(source?.fields?.includes('performance.torqueNm'), `${label}: source must link performance.torqueNm.`, errors);
      assertCondition(source?.fields?.includes('code'), `${label}: source must link code.`, errors);
      assertCondition(record.performance?.powerKw?.min === 93 && record.performance?.powerKw?.max === 93, `${label}: verified power must be 93 kW.`, errors);
      assertCondition(record.performance?.powerKw?.rpm?.min === 6250 && record.performance?.powerKw?.rpm?.max === 6250, `${label}: verified power rpm must be 6250.`, errors);
      assertCondition(record.performance?.torqueNm?.min === 170 && record.performance?.torqueNm?.max === 170, `${label}: verified torque must be 170 Nm.`, errors);
      assertCondition(record.performance?.torqueNm?.rpm?.min === 4800 && record.performance?.torqueNm?.rpm?.max === 4800, `${label}: verified torque rpm must be 4800.`, errors);
    }
  }

  const counts = formatCounts(records);
  errors.push(...engineIdentityCollisionErrors(records));
  for (const region of REGIONS) {
    if (!EMPTY_REGIONS.has(region)) {
      assertCondition(counts[region] >= 25, `${region}: expected at least 25 records, got ${counts[region]}.`, errors);
    }
  }

  return { errors, counts, records };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { errors, counts, records } = validateEngineData();

  if (errors.length) {
    console.error('Engine data validation failed:');
    errors.forEach((error) => console.error(`- ${error}`));
    process.exit(1);
  }

  const statusCounts = Object.fromEntries(VERIFICATION_STATUSES.map((status) => [
    status,
    records.filter((record) => record.verification.status === status).length
  ]));
  console.log(`Engine data validation passed: ${records.length} records.`);
  console.log(`Region counts: ${REGIONS.map((region) => `${region}=${counts[region]}`).join(', ')}.`);
  console.log(`Verification states: ${VERIFICATION_STATUSES.map((status) => `${status}=${statusCounts[status]}`).join(', ')}.`);
  console.log('B5202S source: Volvo S70 Specifications 1997 (manufacturer, checked 2026-08-22), page 2.');
}
