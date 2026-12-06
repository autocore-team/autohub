import { isPublicOilRecord } from '../oil/validate.mjs';

const bodyNames = { sedan: 'Sedan', coupe: 'Coupe', hatchback: 'Hatchback', suv: '5DR SUV' };
const fitmentKeys = ['model', 'modelYear', 'body', 'trim', 'driveType', 'transmission', 'market', 'engineCode', 'modelCode', 'evidence'];
const evidenceKeys = ['oilId', 'sourceId', 'locatorId', 'page'];
const hasKeys = (value, keys) => value && typeof value === 'object'
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const isText = value => typeof value === 'string' && value.trim().length > 0;
const refersTo = (ref, evidence) => ref.sourceId === evidence.sourceId && ref.locatorId === evidence.locatorId;

export function oilModelForFitment(make, model, body) {
  // Honda Part 565 lists Pilot as 5DR SUV; its canonical Oil Guide model is Pilot.
  if (body === 'suv') return make === 'Honda' && model === 'Pilot' ? 'Pilot' : null;
  if (!Object.hasOwn(bodyNames, body)) return null;
  return model + ' ' + bodyNames[body];
}

function coversVehicle(fitment, oil, engine) {
  return oil.make === engine.maker
    && oil.model === oilModelForFitment(engine.maker, fitment.model, fitment.body)
    && oil.productionYears.from === fitment.modelYear && oil.productionYears.to === fitment.modelYear
    && oil.market.length === 1 && oil.market[0] === fitment.market
    && oil.engineIdentity?.type === 'engineeringCode'
    && oil.engineCode === fitment.engineCode && fitment.engineCode === engine.code;
}

function coversModelCode(fitment, application) {
  return application.code === fitment.modelCode && application.trim === fitment.trim
    && application.driveType === fitment.driveType && application.transmission === fitment.transmission;
}

export function additionalFitmentErrors(engine, oilRecords) {
  const fitments = engine.verification?.additionalFitments;
  if (fitments === undefined) return [];
  const label = engine.id + ': verification.additionalFitments';
  if (!Array.isArray(fitments) || !fitments.length || engine.verification.status !== 'verified' || !isText(engine.code)) {
    return [label + ' requires a non-empty list on a verified exact-code engine.'];
  }

  const errors = [];
  const seen = new Set();
  for (const [index, fitment] of fitments.entries()) {
    const rowLabel = label + '[' + index + ']';
    if (!hasKeys(fitment, fitmentKeys) || !hasKeys(fitment.evidence, evidenceKeys)
        || !fitmentKeys.filter(key => !['modelYear', 'evidence'].includes(key)).every(key => isText(fitment[key]))
        || !evidenceKeys.filter(key => key !== 'page').every(key => isText(fitment.evidence[key]))
        || !Number.isInteger(fitment.modelYear) || !Object.hasOwn(bodyNames, fitment.body)
        || !Number.isInteger(fitment.evidence.page) || fitment.evidence.page < 1) {
      errors.push(rowLabel + ' must contain only an exact vehicle tuple and its evidence reference.');
      continue;
    }

    const key = JSON.stringify(fitmentKeys.slice(0, -1).map(field => fitment[field]));
    if (seen.has(key)) errors.push(rowLabel + ' duplicates an additional fitment.');
    seen.add(key);

    // Reuse the reviewed Part 565 model-code row and the canonical structured
    // application it supports. These references never enter engine sourceRefs.
    const evidence = fitment.evidence;
    const oil = oilRecords.get(evidence.oilId);
    if (!oil || oil.status === 'legacyPending' || !isPublicOilRecord(oil) || !coversVehicle(fitment, oil, engine)
        || !oil.applicationEvidence?.applications?.some(application => coversModelCode(fitment, application))) {
      errors.push(rowLabel + ' does not match a confirmed Oil Guide vehicle and model-code tuple.');
      continue;
    }

    const source = oil.sources.find(item => item.id === evidence.sourceId);
    const locator = source?.locators?.find(item => item.id === evidence.locatorId);
    const url = URL.canParse(source?.url) ? new URL(source.url) : null;
    const row = [fitment.modelCode, engine.maker, fitment.trim, fitment.driveType, fitment.transmission,
      oil.model, fitment.engineCode].join(' ').toUpperCase();
    const extracts = locator?.excerpt?.toUpperCase().split('. ').map(part => part.replace(/\.$/, '')) || [];
    if (!url || url.protocol !== 'https:' || url.hostname !== 'vpic.nhtsa.dot.gov' || !url.pathname.startsWith('/mid/home/displayfile/')
        || source.provenanceStatus !== 'confirmed' || !source.scope?.applicationCodes?.includes(fitment.modelCode)
        || !locator?.pageNumbers?.includes(evidence.page)
        || !oil.applicationEvidence.evidenceRefs.some(ref => refersTo(ref, evidence))
        || !oil.fieldEvidence.engineIdentity.evidenceRefs.some(ref => refersTo(ref, evidence))
        || !extracts.includes(row)) {
      errors.push(rowLabel + ' needs the exact reviewed Part 565 page and model-code row.');
    }
  }
  return errors;
}

export function coversAdditionalOilApplication(engine, oil) {
  const fitments = engine.verification?.additionalFitments || [];
  const applications = oil.applicationEvidence?.applications || [];
  return applications.length > 0 && applications.every(application => fitments.some(fitment =>
    fitment.evidence.oilId === oil.id && coversVehicle(fitment, oil, engine) && coversModelCode(fitment, application)
  ));
}
