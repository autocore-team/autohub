import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isTranslationReviewed, loadCatalog, validateCatalog } from '../../scripts/dtc/validate.mjs';

const pilotCodes = [
  'P0101', 'P0117', 'P0118', 'P0133', 'P0171', 'P0172', 'P0174', 'P0175',
  'P0300', 'P0301', 'P0302', 'P0303', 'P0304', 'P0420', 'P0430'
];
const batch2Codes = [
  'P0102', 'P0103', 'P0106', 'P0107', 'P0108', 'P0112', 'P0113',
  'P0305', 'P0306', 'P0307', 'P0308', 'P0335', 'P0336', 'P0340', 'P0341'
];
const batch3Codes = [
  'P0116', 'P0128', 'P0130', 'P0131', 'P0132', 'P0134', 'P0135', 'P0136', 'P0137', 'P0138',
  'P0139', 'P0140', 'P0141', 'P0401', 'P0402', 'P0440', 'P0441', 'P0442', 'P0455', 'P0456'
];
const batch4Codes = [
  'P0010', 'P0011', 'P0013', 'P0014', 'P0016', 'P0017', 'P0018', 'P0020', 'P0021', 'P0024',
  'P0071', 'P0072', 'P0073', 'P0087', 'P0088', 'P0100', 'P0104', 'P0111', 'P0121', 'P0122', 'P0123',
  'P0181', 'P0182', 'P0191', 'P0192', 'P0193', 'P0201', 'P0202', 'P0203', 'P0204', 'P0205', 'P0206',
  'P0207', 'P0208', 'P0221', 'P0222', 'P0223', 'P0234', 'P0236', 'P0237', 'P0238', 'P0261', 'P0262',
  'P0264', 'P0265', 'P0299', 'P0351', 'P0352', 'P0353', 'P0354'
];
const batch5Codes = [
  'P0150', 'P0151', 'P0152', 'P0153', 'P0154', 'P0155', 'P0156', 'P0157', 'P0158', 'P0159',
  'P0160', 'P0161', 'P0263', 'P0266', 'P0267', 'P0268', 'P0270', 'P0271', 'P0273', 'P0274',
  'P0276', 'P0277', 'P0326', 'P0327', 'P0328', 'P0331', 'P0332', 'P0333', 'P0339', 'P0342',
  'P0343', 'P0345', 'P0355', 'P0356', 'P0357', 'P0358', 'P0367', 'P0403', 'P0404', 'P0405',
  'P0406', 'P0444', 'P0451', 'P0452', 'P0453', 'P0506', 'P0507', 'P0562', 'P0563', 'P2181'
];
const batch6Codes = [
  'P0230', 'P0231', 'P0232', 'P0269', 'P0272', 'P0275', 'P0278', 'P0279', 'P0280', 'P0281',
  'P0282', 'P0283', 'P0284', 'P0325', 'P0330', 'P0337', 'P0344', 'P0346', 'P0347', 'P0348',
  'P0349', 'P0359', 'P0360', 'P0361', 'P0362', 'P0365', 'P0366', 'P0368', 'P040B', 'P040C',
  'P040D', 'P0450', 'P0457', 'P0480', 'P0481', 'P0500', 'P0501', 'P0502', 'P0503', 'P0520',
  'P0521', 'P0522', 'P0523', 'P0560', 'P0615', 'P0620', 'P2101', 'P2111', 'P2112', 'P2119'
];
const batch7Codes = [
  'P0700', 'P0705', 'P0706', 'P0707', 'P0708', 'P0709', 'P0710', 'P0711', 'P0712', 'P0713',
  'P0714', 'P0715', 'P0716', 'P0717', 'P0718', 'P0720', 'P0721', 'P0722', 'P0723', 'P0730',
  'P0731', 'P0732', 'P0733', 'P0734', 'P0735', 'P0736', 'P0740', 'P0741', 'P0742', 'P0743',
  'P0744', 'P0745', 'P0746', 'P0747', 'P0748', 'P0750', 'P0751', 'P0752', 'P0753', 'P0754',
  'P0755', 'P0756', 'P0757', 'P0758', 'P0759', 'P0840', 'P0841', 'P0842', 'P0843', 'P0868'
];
const batch8Codes = [
  'P0544', 'P0545', 'P0546', 'P0671', 'P0672', 'P0673', 'P0674', 'P0675', 'P0676', 'P0677',
  'P0678', 'P2002', 'P2031', 'P2032', 'P2033', 'P203A', 'P203B', 'P203C', 'P203D', 'P2047',
  'P2048', 'P2049', 'P204F', 'P205B', 'P205C', 'P205D', 'P207F', 'P20E8', 'P20E9', 'P20EE',
  'P2200', 'P2201', 'P2202', 'P2203', 'P229F', 'P242A', 'P242B', 'P242C', 'P242D', 'P242F',
  'P244A', 'P244B', 'P2452', 'P2453', 'P2454', 'P2455', 'P2456', 'P2458', 'P2459', 'P2463'
];
const batch9Codes = [
  'U0001', 'U0002', 'U0028', 'U0029', 'U0037', 'U0038', 'U0073', 'U0074', 'U0100', 'U0101',
  'U0102', 'U0103', 'U0104', 'U0105', 'U0106', 'U0109', 'U0110', 'U0111', 'U0112', 'U0114',
  'U0115', 'U0121', 'U0122', 'U0126', 'U0129', 'U0131', 'U0140', 'U0146', 'U0151', 'U0155',
  'U0164', 'U0167', 'U0184', 'U0198', 'U0212', 'U0284', 'U0293', 'U029D', 'U029E', 'U0401',
  'U0402', 'U0405', 'U0412', 'U0415', 'U0416', 'U0418', 'U0422', 'U0423', 'U0424', 'U0428'
];
const batch10Codes = [
  'C0001', 'C0002', 'C0003', 'C0004', 'C0010', 'C0011', 'C0014', 'C0015', 'C0018', 'C0019',
  'C001C', 'C001D', 'C0020', 'C0021', 'C0022', 'C0030', 'C0031', 'C0032', 'C0033', 'C0034',
  'C0036', 'C0037', 'C0038', 'C0039', 'C003A', 'C003B', 'C0044', 'C0046', 'C0051', 'C0061',
  'C0062', 'C0063', 'C006A', 'C006B', 'C006C', 'C0073', 'C0077', 'C0079', 'C0083', 'C0500',
  'C0501', 'C0506', 'C0507', 'C050C', 'C050D', 'C0512', 'C0513', 'C0529', 'C052B', 'C052C'
];
const pilot = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain.json', import.meta.url), 'utf8'));
const catalog = loadCatalog();
const currentHonda = 'honda-21-007-v7';
const p0301 = data => data.records.find(record => record.code === 'P0301');
const honda = data => data.sources.find(source => source.id === currentHonda);
const scope = data => structuredClone(honda(data).locators.find(row => row.id === 'my2019-cvt-after-vin').scope);
const verified = { status: 'verified', checkedOn: '2026-12-26' };

function rejects(name, change, reason) {
  test(name, () => {
    const data = structuredClone(catalog);
    change(data, p0301(data));
    assert.match(validateCatalog(data).join('\n'), reason);
  });
}

function addCause(data, record) {
  const claim = {
    id: 'fit-intake-valve-deposits', kind: 'possibleCause', scope: scope(data),
    text: { en: 'Intake valve deposits may contribute to this misfire.' },
    verification: verified, evidence: [currentHonda + '#my2019-cvt-after-vin']
  };
  record.publication = 'hold';
  record.claims = [claim];
  return claim;
}

function addProcedure(data, record) {
  // Synthetic evidence for the policy test, never a service instruction.
  const source = honda(data);
  source.locators.push({
    id: 'test-procedure', section: 'Synthetic fixture', pdfPage: 2,
    supports: ['procedure'], dtcKeys: ['obd2:P0301'], scope: scope(data)
  });
  const claim = {
    id: 'test-step', kind: 'procedure', scope: scope(data),
    text: { en: 'Synthetic fixture with no service instructions.' },
    verification: verified, evidence: [currentHonda + '#test-procedure']
  };
  record.contentLevel = 'vehicleSpecific';
  record.claims = [claim];
  return claim;
}

test('preserves the first 350 codes and adds 50 verified Basic chassis records', () => {
  const batch2 = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain-batch-2.json', import.meta.url), 'utf8'));
  const batch3 = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain-batch-3.json', import.meta.url), 'utf8'));
  assert.deepEqual(pilot.map(record => record.code).sort(), pilotCodes);
  assert.deepEqual(batch2.map(record => record.code).sort(), batch2Codes);
  assert.deepEqual(batch3.map(record => record.code).sort(), batch3Codes);
  assert.deepEqual(catalog.records.map(record => record.code).sort(), [...pilotCodes, ...batch2Codes, ...batch3Codes, ...batch4Codes, ...batch5Codes, ...batch6Codes, ...batch7Codes, ...batch8Codes, ...batch9Codes, ...batch10Codes].sort());
  for (const record of catalog.records) {
    assert.equal(record.definition.verification.status, 'verified');
    assert.equal(record.contentLevel, 'basic');
    assert.equal(record.publication, 'eligible');
    assert.deepEqual(record.checkBeforeYouReplace, []);
  }
  assert.deepEqual(validateCatalog(catalog), []);
});

test('batch 6 through 10 definitions resolve to code-specific citations and reviewed translations', () => {
  const batch6 = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain-batch-6.json', import.meta.url), 'utf8'));
  const batch7 = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain-batch-7-transmission.json', import.meta.url), 'utf8'));
  const batch8 = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain-batch-8-diesel.json', import.meta.url), 'utf8'));
  const batch9 = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-network-batch-9.json', import.meta.url), 'utf8'));
  const batch10 = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-chassis-batch-10.json', import.meta.url), 'utf8'));
  assert.deepEqual(batch10.map(record => record.code), batch10Codes);
  assert.ok(batch10.every(record => record.category === 'chassis' && record.scope.kind === 'standard'));
  assert.deepEqual(batch9.map(record => record.code), batch9Codes);
  assert.deepEqual(batch8.map(record => record.code), batch8Codes);
  assert.deepEqual(batch6.map(record => record.code), batch6Codes);
  assert.deepEqual(batch7.map(record => record.code), batch7Codes);
  const sources = new Map(catalog.sources.map(source => [source.id, source]));
  for (const { code, definition, relatedRecordIds } of [...batch6, ...batch7, ...batch8, ...batch9, ...batch10]) {
    assert.ok(relatedRecordIds.length > 0, code);
    for (const lang of ['es', 'fr', 'de']) assert.ok(isTranslationReviewed(definition, lang), code + ' ' + lang);
    assert.ok(definition.evidence.length > 0, code);
    for (const reference of definition.evidence) {
      const [sourceId, locatorId] = reference.split('#');
      const locator = sources.get(sourceId).locators.find(item => item.id === locatorId);
      if (code.startsWith('C')) {
        assert.ok(locator.section.trim(), reference);
        assert.ok(['full', 'partial'].includes(locator.confirmation), reference);
        if (reference === definition.saeReference) assert.equal(locator.confirmation, 'full');
      } else {
        assert.ok(Number.isInteger(locator.pdfPage) && locator.pdfPage > 0, reference);
      }
      assert.deepEqual(locator.dtcKeys, ['obd2:' + code], reference);
      assert.deepEqual(locator.supports, ['definition'], reference);
    }
    if (code.startsWith('C')) assert.ok(definition.evidence.includes(definition.saeReference), code);
  }
});

test('P0522 and P0523 describe circuit voltage and require separate oil pressure confirmation', () => {
  const phrasing = {
    en: [/voltage was below/, /voltage was above/, /actual oil pressure separately/],
    es: [/tensión .* por debajo/, /tensión .* superó/, /presión real .* comprobación independiente/],
    fr: [/tension .* inférieure/, /tension .* supérieure/, /pression d’huile réelle .* séparément/],
    de: [/Spannung .* unter/, /Spannung .* über/, /tatsächliche Öldruck .* gesondert/]
  };
  for (const [direction, code] of ['P0522', 'P0523'].entries()) {
    const { definition } = catalog.records.find(record => record.code === code);
    for (const [lang, patterns] of Object.entries(phrasing)) {
      assert.match(definition.text[lang].explanation, patterns[direction], code + ' ' + lang);
      assert.match(definition.text[lang].explanation, patterns[2], code + ' ' + lang);
    }
  }
});

test('batch 5 has reviewed translations, related codes, and exact primary source pages', () => {
  const batch = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain-batch-5.json', import.meta.url), 'utf8'));
  assert.deepEqual(batch.map(record => record.code), batch5Codes);
  const sources = new Map(catalog.sources.map(source => [source.id, source]));
  for (const { code, definition, relatedRecordIds } of batch) {
    assert.ok(relatedRecordIds.length > 0, code);
    for (const lang of ['es', 'fr', 'de']) assert.ok(isTranslationReviewed(definition, lang), code + ' ' + lang);
    assert.ok(definition.evidence.length > 0, code);
    for (const reference of definition.evidence) {
      const [sourceId, locatorId] = reference.split('#');
      const locator = sources.get(sourceId).locators.find(item => item.id === locatorId);
      assert.ok(Number.isInteger(locator.pdfPage) && locator.pdfPage > 0, reference);
      assert.deepEqual(locator.dtcKeys, ['obd2:' + code], reference);
      assert.deepEqual(locator.supports, ['definition'], reference);
    }
  }
});

test('P0154 has independent Ford and GM evidence while P0444 has two pages from one Audi edition', () => {
  const sources = new Map(catalog.sources.map(source => [source.id, source]));
  const evidenceFor = code => catalog.records.find(record => record.code === code).definition.evidence.map(reference => {
    const [sourceId, locatorId] = reference.split('#');
    const source = sources.get(sourceId);
    const locator = source.locators.find(item => item.id === locatorId);
    return [source.publisher, locator.pdfPage, locator.section];
  });
  const oxygen = evidenceFor('P0154');
  assert.deepEqual(oxygen.map(([publisher, page]) => [publisher, page]), [['Ford Motor Company', 56], ['General Motors', 34]]);
  assert.match(oxygen[0][2], /No Activity Detected/);
  assert.match(oxygen[1][2], /Insufficient Activity/);

  const purge = evidenceFor('P0444');
  assert.deepEqual(purge.map(([publisher, page]) => [publisher, page]), [['Audi', 198], ['Audi', 227]]);
  assert.match(purge[0][2], /valve A/);
  assert.match(purge[1][2], /low-current criterion/);
});

test('batch 4 definitions resolve to code-specific Audi and Ford pages and reviewed translations', () => {
  const batch = JSON.parse(readFileSync(new URL('../../data/dtc/records/obd2-powertrain-batch-4.json', import.meta.url), 'utf8'));
  assert.deepEqual(batch.map(record => record.code), batch4Codes);
  const publications = new Map(catalog.sources.map(source => [source.id, source]));
  for (const { code, definition, relatedRecordIds } of batch) {
    assert.ok(relatedRecordIds.length > 0, code);
    for (const lang of ['es', 'fr', 'de']) assert.ok(isTranslationReviewed(definition, lang), code + ' ' + lang);
    const publishers = definition.evidence.map(reference => {
      const [sourceId, locatorId] = reference.split('#');
      const source = publications.get(sourceId);
      const locator = source.locators.find(entry => entry.id === locatorId);
      assert.deepEqual(locator.dtcKeys, ['obd2:' + code]);
      assert.deepEqual(locator.scope, { kind: 'standard' });
      assert.ok(locator.pdfPage > 0 && locator.section.includes(code));
      return source.publisher;
    });
    assert.deepEqual(publishers, ['Audi', 'Ford Motor Company']);
  }
});

test('batch 4 keeps the injector open-circuit descriptor without diagnosing a physical break', () => {
  const wording = {
    en: [/open circuit/i, /physical break requires separate confirmation/i],
    es: [/circuito abierto/i, /interrupción física requiere confirmación/i],
    fr: [/circuit ouvert/i, /coupure physique reste à confirmer/i],
    de: [/Unterbrechung/i, /physische Unterbrechung muss separat bestätigt werden/i]
  };
  for (let cylinder = 1; cylinder <= 8; cylinder++) {
    const record = catalog.records.find(row => row.code === 'P020' + cylinder);
    for (const [locale, [open, caution]] of Object.entries(wording)) {
      const { title, explanation } = record.definition.text[locale];
      assert.match(title, new RegExp('\\b' + cylinder + '\\b'));
      assert.match(title, open);
      assert.match(explanation, caution);
    }
  }
});

test('batch 4 distinguishes the Audi coil definition from the Ford primary-circuit monitor', () => {
  const ford = catalog.sources.find(source => source.id === 'ford-obd-my2024-2025');
  for (const [offset, coil] of [...'ABCD'].entries()) {
    const code = 'P0' + (351 + offset);
    const { definition } = catalog.records.find(record => record.code === code);
    assert.equal(definition.text.en.title, 'Ignition coil ' + coil + ' primary or secondary circuit fault');
    assert.match(definition.text.en.explanation, /Audi.*primary or the secondary.*Ford.*primary circuit only/);
    assert.equal(definition.evidence[1], ford.id + '#' + code.toLowerCase());
    const source = ford.locators.find(locator => locator.id === code.toLowerCase());
    assert.equal(source.pdfPage, 131);
    assert.match(source.section, /primary-circuit monitoring only/);
  }
});

test('accepts a complete translation independently of the verification status', () => {
  const data = structuredClone(catalog);
  delete p0301(data).definition.translationReviews.fr;
  p0301(data).definition.text.fr = {
    title: 'Ratés de combustion au cylindre 1',
    explanation: 'Le calculateur moteur a détecté des ratés de combustion au cylindre 1.'
  };
  assert.deepEqual(validateCatalog(data), []);
});

test('accepts the same numeric spelling in distinct legacy and OEM namespaces', () => {
  const data = structuredClone(catalog);
  const identityScope = { kind: 'vehicle', make: 'test-make', model: 'test-model', market: 'US',
    module: 'engine', years: { from: 1998, to: 1999 } };
  for (const kind of ['legacy', 'oem']) {
    data.records.push({
      id: kind + '-test-001', namespace: kind + ':test-make:test-system', code: '001',
      category: 'powertrain', scope: identityScope, contentLevel: 'basic', publication: 'hold',
      definition: { text: { en: { title: 'Fixture', explanation: 'Fixture' } },
        verification: { status: 'research' }, evidence: [] }
    });
  }
  assert.deepEqual(validateCatalog(data), []);
});

test('records the six current Honda, US-market applicability rows without grouping them', () => {
  assert.equal(honda(catalog).edition, 'Version 7');
  assert.equal(honda(catalog).publishedOn, '2023-06-02');
  const applicability = honda(catalog).locators.map(({ scope: row }) => [
    row.years.from, row.years.to, row.transmission ?? null, row.vinRule ?? null
  ]);
  assert.deepEqual(applicability, [
    [2016, 2016, null, 'After 3HG......GM704625 or after JHM......GX026880'],
    [2017, 2017, null, null],
    [2018, 2018, 'manual', null],
    [2019, 2019, 'manual', null],
    [2019, 2019, 'cvt', 'After 3HG......KM710393'],
    [2020, 2020, null, null]
  ]);
});

test('accepts a documented Honda cause at the exact scope in a held record', () => {
  const data = structuredClone(catalog);
  addCause(data, p0301(data));
  assert.deepEqual(validateCatalog(data), []);
});

test('accepts a verified procedure with a precise scope and current evidence', () => {
  const data = structuredClone(catalog);
  addProcedure(data, p0301(data));
  assert.deepEqual(validateCatalog(data), []);
});

test('accepts Extended content with evidence for each scoped symptom, cause and preliminary check', () => {
  const data = structuredClone(catalog);
  const record = p0301(data);
  const cause = addCause(data, record);
  const source = honda(data);
  source.locators.push({
    id: 'test-preliminary-check', section: 'Synthetic fixture', supports: ['preliminaryCheck'],
    dtcKeys: ['obd2:P0301'], scope: scope(data)
  });
  record.publication = 'eligible';
  record.contentLevel = 'extended';
  record.claims.push({ ...cause, id: 'test-symptom', kind: 'symptom', text: { en: 'The MIL illuminates.' } });
  record.checkBeforeYouReplace = [{
    ...cause, id: 'test-check', kind: 'preliminaryCheck', text: { en: 'Synthetic fixture.' },
    evidence: [currentHonda + '#test-preliminary-check']
  }];
  assert.deepEqual(validateCatalog(data), []);
});

rejects('duplicate record IDs', (data, record) => data.records.push(record), /duplicate ID obd2-p0301/);
rejects('a duplicate identity with a different ID', (data, record) => {
  data.records.push({ ...record, id: 'another-p0301' });
}, /duplicate code, namespace and scope/);
rejects('duplicate source IDs', data => data.sources.push(data.sources[0]), /sources: duplicate ID/);
rejects('a malformed OBD-II code', (data, record) => { record.code = 'P4301'; }, /invalid standard OBD-II code/);
rejects('invalid legacy syntax in the schema', (data, record) => { record.code = '../001'; }, /code: invalid format/);
rejects('an invalid code category', (data, record) => { record.category = 'network'; }, /category disagrees/);
rejects('unverified definition marked eligible', (data, record) => {
  record.definition.verification.status = 'research';
}, /eligible definition must be verified/);
rejects('missing evidence on a verified definition', (data, record) => {
  record.definition.evidence = [];
}, /verified content needs evidence/);
rejects('partial Chassis evidence cannot establish a definition or its SAE label', data => {
  const { definition } = data.records.find(record => record.code === 'C0500');
  const reference = definition.evidence.find(ref => ref.startsWith('gm-25-na-019#'));
  definition.evidence = [reference];
  definition.saeReference = reference;
}, /SAE label needs a current, fully confirming standard Chassis citation[\s\S]*partial citations alone/);
rejects('missing evidence locator', (data, record) => {
  record.definition.evidence = ['audi-a4s4-my2014#missing'];
}, /unknown evidence locator/);
rejects('evidence for a different code', (data, record) => {
  record.definition.evidence = ['audi-a4s4-my2014#p0101'];
}, /does not support this claim type and DTC/);
rejects('missing evidence source', (data, record) => {
  record.definition.evidence = ['missing-source#p0301'];
}, /unknown evidence locator missing-source#p0301/);
rejects('P0171 cannot use the P0172 entry from the same Ford table', data => {
  data.records.find(record => record.code === 'P0171').definition.evidence = ['ford-obd-my2024-2025#p0172'];
}, /obd2-p0171: ford-obd-my2024-2025#p0172 does not support this claim type and DTC/);
rejects('a shared table locator cannot stand in for code-specific definition evidence', data => {
  const ford = data.sources.find(source => source.id === 'ford-obd-my2024-2025');
  ford.locators.find(locator => locator.id === 'p0171').dtcKeys.push('obd2:P0172');
}, /definition locator must identify exactly one DTC/);
for (const [code, other] of [['P0301', 'P0302'], ['P0302', 'P0303'], ['P0303', 'P0304'], ['P0304', 'P0301']]) {
  rejects(code + ' cannot use the definition evidence for ' + other, data => {
    data.records.find(record => record.code === code).definition.evidence = ['audi-a4s4-my2014#' + other.toLowerCase()];
  }, /does not support this claim type and DTC/);
}
for (const [code, other] of [
  ['P0305', 'P0306'], ['P0335', 'P0336'], ['P0340', 'P0341'], ['P0102', 'P0103'],
  ['P0106', 'P0107'], ['P0107', 'P0108'], ['P0112', 'P0113'],
  ['P0134', 'P0135'], ['P0135', 'P0141'], ['P0131', 'P0137'], ['P0139', 'P0140'],
  ['P0116', 'P0128'], ['P0401', 'P0402'], ['P0440', 'P0441'], ['P0442', 'P0456'], ['P0455', 'P0456']
]) {
  rejects(code + ' cannot use the definition evidence for ' + other, data => {
    const target = data.records.find(record => record.code === code);
    const neighboring = data.records.find(record => record.code === other);
    target.definition.evidence = neighboring.definition.evidence;
  }, /does not support this claim type and DTC/);
}

rejects('reference to a missing related record', (data, record) => {
  record.relatedRecordIds = ['missing'];
}, /invalid related record/);
rejects('reversed model years', (data, record) => {
  addCause(data, record).scope.years = { from: 2020, to: 2019 };
}, /model year range is reversed/);
rejects('expanding a Honda, US scope to another market', (data, record) => {
  addCause(data, record).scope.market = 'CA';
}, /does not cover the claimed scope/);
rejects('expanding a 2019 Honda scope to earlier years', (data, record) => {
  addCause(data, record).scope.years.from = 2015;
}, /does not cover the claimed scope/);
rejects('replacing a Honda transmission restriction with a different transmission', (data, record) => {
  addCause(data, record).scope.transmission = 'manual';
}, /does not cover the claimed scope/);
rejects('dropping a Honda VIN restriction', (data, record) => {
  delete addCause(data, record).scope.vinRule;
}, /does not cover the claimed scope/);
rejects('turning vehicle-specific evidence into a general claim', (data, record) => {
  addCause(data, record).scope = { kind: 'standard' };
}, /does not cover the claimed scope/);
rejects('an unverified procedure in an eligible record', (data, record) => {
  addProcedure(data, record).verification = { status: 'research' };
}, /eligible record contains unverified claims or procedures/);
rejects('using a definition to support a procedure', (data, record) => {
  addProcedure(data, record).evidence = record.definition.evidence;
}, /not vehicle-scoped evidence for a procedure/);
rejects('using a superseded Honda edition for a verified procedure', (data, record) => {
  const claim = addProcedure(data, record);
  const old = data.sources.find(source => source.id === 'honda-21-007-v1');
  old.locators.push(honda(data).locators.at(-1));
  claim.evidence = [old.id + '#test-procedure'];
}, /is a superseded edition/);
rejects('omitting a known newer revision from metadata', data => {
  delete data.sources.find(source => source.id === 'honda-21-007-v1').supersededBy;
}, /newer registered edition requires supersededBy/);
rejects('rejects a replacement reference to a different document', data => {
  data.sources.find(source => source.id === 'honda-21-007-v1').supersededBy = 'ford-obd-my2024-2025';
}, /registered newer edition of the same document/);
rejects('unsupported check-before-replacement advice', (data, record) => {
  record.publication = 'hold';
  const claim = addCause(data, record);
  record.claims = [];
  record.checkBeforeYouReplace = [{ ...claim, kind: 'replacementGuard', evidence: [] }];
}, /verified content needs evidence/);
