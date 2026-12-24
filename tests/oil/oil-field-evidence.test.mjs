import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { assessOilEvidence, technicalFields } from '../../scripts/oil/evidence.mjs';
import { loadCanonical, validateCanonical, isPublicOilRecord } from '../../scripts/oil/validate.mjs';
import { toPublicOilData, generatedOilFile, generatedOilFileMatches } from '../../scripts/oil/generate.mjs';
const ui = createRequire(import.meta.url)('../../assets/js/oil-guide.js');
const engineLinks = createRequire(import.meta.url)('../../data/engine-oil-links.js');
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/field-evidence.json', import.meta.url)));
const data = loadCanonical();
const publicData = toPublicOilData(data);
const sha = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const partial = data.records.find((r) => r.id === fixture.partialIds[0]);
const ref = (sourceId, locatorId) => ({ sourceId, locatorId });
const copy = () => structuredClone(partial);
const invalid = (mutate, pattern) => { const r = copy(); mutate(r); assert.throws(() => assessOilEvidence(r), pattern); assert.equal(isPublicOilRecord(r), false); };
assert.equal(data.records.length, fixture.selectableCount);
assert.equal(data.researchRecords.length, fixture.researchCount);
assert.equal(data.legacyRecords.length, 59);
assert.equal(sha(data.records.slice(0,29)), fixture.baselineRecordsHash);
assert.equal(sha(data.records.slice(0,29).filter((r) => r.make === 'Toyota')), fixture.toyotaHash);
assert.equal(sha(data.records.slice(0,4)), fixture.foundationHash);
assert.equal(sha(data.legacyRecords), fixture.legacyQuarantineHash);
assert.equal(sha(data.researchRecords), fixture.remainingResearchHash);
assert.equal(new Set([...data.records, ...data.researchRecords].map((r) => r.id)).size, 148);
for (const id of fixture.partialIds) {
  const source = data.records.find((r) => r.id === id), pub = publicData.records.find((r) => r.id === id);
  assert.equal(source.status, 'preliminary');
  assert.equal(Object.hasOwn(source.engineIdentity, 'value'), false);
  assert.equal(ui.engineLabel(pub), source.engineCode);
  assert.equal(pub.status, 'preliminary');
  const assessment = assessOilEvidence(source);
  assert.equal(assessment.eligible, true);
  assert.equal(assessment.application, 'confirmed');
  assert.equal(assessment.fields.serviceFillCapacity, 'unknown');
  assert.equal(assessment.completeness.state, 'partial');
  assert.equal(assessment.completeness.confirmedFields, 6);
  assert.equal(pub.serviceFillCapacity, null);
  assert.equal(pub.capacityUnit, null);
  assert.equal(pub.capacityNote, null);
  assert.equal(pub.serviceInterval, null);
  assert.deepEqual(pub.industrySpecifications, {acea:[], api:['API Certification Seal'], ilsac:[]});
  assert.equal(pub.sources.length, 2);
  assert.ok(!JSON.stringify(pub).includes('laboratoryb.org'));
  assert.ok(!JSON.stringify(pub).includes('WORKING COPY'));
  assert.equal(ui.resolveUrlState(publicData, `https://d3orient.com/oil-guide.html?engine=${id}&lang=de`).record.id, id);
  assert.equal(ui.findRecord(publicData, id).value.id, id);
}
for (const r of publicData.records.slice(0,29)) {
  assert.equal(r.evidenceAssessment.mode, 'legacyUnassessed');
  assert.equal(r.evidenceAssessment.application, 'notAssessed');
  assert.ok(Object.values(r.evidenceAssessment.fields).every((s) => s === 'notAssessed'));
}
assert.ok(generatedOilFileMatches(fs.readFileSync(new URL('../../oil-data.js', import.meta.url),'utf8'), generatedOilFile(data)));
console.log('PASS immutable Toyota/foundation/quarantine, 13 research-only records, original two scoped preliminary partial cards, safe unknown fields and legacy-unassessed state');

for (const state of ['unknown','conflict']) {
  const r=copy();r.applicationEvidence.state=state;
  if(state==='conflict') {const s=r.sources[0];s.locators.push({...structuredClone(s.locators[0]),id:'other-app'});r.applicationEvidence.evidenceRefs.push(ref(s.id,'other-app'));}
  assert.equal(assessOilEvidence(r).eligible,false);
  assert.equal(isPublicOilRecord(r),false);
  const c=structuredClone(data);c.records[c.records.findIndex(x=>x.id===r.id)]=r;
  assert.throws(()=>validateCanonical(c),/unresolved research evidence/);
  assert.ok(!toPublicOilData(c).records.some(x=>x.id===r.id));
}
for (const state of ['unknown','conflict']) {const r=copy();r.oilRequirements.state=state;assert.equal(assessOilEvidence(r).eligible,false);assert.equal(isPublicOilRecord(r),false);}
invalid(r=>{r.applicationEvidence.review.unambiguous=false;},/unambiguous scope review/);
invalid(r=>{r.applicationEvidence.applications[0].transmission='9AT';},/not bound/);
invalid(r=>{r.applicationEvidence.applications[0].transmission='CVT';},/not bound/);
invalid(r=>{r.engineIdentity.value=r.engineCode;},/duplicate value is forbidden/);
invalid(r=>{r.displacementLiters=24;},/absent from cited excerpt/);
invalid(r=>{r.market=['EU'];},/trusted scoped/);
invalid(r=>{r.productionYears={from:2018,to:2018};},/trusted scoped/);
invalid(r=>{r.fieldEvidence.allowedSaeViscosities.evidenceRefs=[];},/lacks trusted/);
invalid(r=>{r.allowedSaeViscosities=['5W-30'];},/absent from cited excerpt/);
invalid(r=>{r.fieldEvidence.allowedSaeViscosities.evidenceRefs[0].sourceId='missing';},/Invalid source ID/);
invalid(r=>{r.fieldEvidence.industrySpecifications.evidenceRefs[0].locatorId='missing';},/Invalid source ID/);
invalid(r=>{r.sources[0].locators[0].pageNumbers=[999];},/Locator pages/);
invalid(r=>{r.sources[1].id=r.sources[0].id;},/unique source IDs/);
invalid(r=>{r.sources[2].identityBindingRef='archival-working-copy';},/Invalid supplemental identity binding/);
invalid(r=>{r.sources[2].scope.engineClasses=['hybrid'];},/exact bound engine class/);
invalid(r=>{r.sources[2].url='https://example.com/copied-honda-faq';},/trusted scoped/);
invalid(r=>{r.sources[2].documentSha256='not-a-hash';},/trusted scoped/);
invalid(r=>{r.oilRequirements.expression.anyOf=r.oilRequirements.expression.allOf;delete r.oilRequirements.expression.allOf;},/operator is not supported/);
invalid(r=>{r.completeness={state:'complete'};},/completeness is computed/);
console.log('PASS unknown/conflicting application or requirements block publication; scoped sources, literal values, typed locators and computed completeness enforced');
const globalIssue=copy();globalIssue.researchIssues=['Unresolved application review'];assert.equal(isPublicOilRecord(globalIssue),false);
const invalidStatus=copy();invalidStatus.status='trusted';assert.equal(isPublicOilRecord(invalidStatus),false);

const conflict=copy();const archive=conflict.sources[1];archive.locators=[
 {id:'candidate-a',pageNumbers:[3],fields:['serviceFillCapacity'],excerpt:'Candidate oil fill 4.4 US qt with filter.'},
 {id:'candidate-b',pageNumbers:[3],fields:['serviceFillCapacity'],excerpt:'Conflicting candidate oil fill 5.0 US qt with filter.'}
];
conflict.fieldEvidence.serviceFillCapacity={state:'conflict',evidenceRefs:[ref(archive.id,'candidate-a'),ref(archive.id,'candidate-b')]};
assert.equal(assessOilEvidence(conflict).eligible,true);
const conflictData=structuredClone(data);conflictData.records[conflictData.records.findIndex(r=>r.id===conflict.id)]=conflict;
const safe=toPublicOilData(conflictData).records.find(r=>r.id===conflict.id);
assert.equal(safe.serviceFillCapacity,null);assert.equal(safe.capacityUnit,null);
assert.equal(safe.fieldEvidence.serviceFillCapacity.state,'conflict');
assert.deepEqual(safe.fieldEvidence.serviceFillCapacity.evidenceRefs,[]);
assert.ok(!JSON.stringify(safe).includes('5.0 US qt'));
assert.ok(!JSON.stringify(safe).includes('4.4 US qt'));
assert.ok(!JSON.stringify(safe).includes('candidate-a'));
assert.doesNotMatch(ui.renderOilCard(safe,'en'),/4\.4|5\.0|Verified/);
console.log('PASS optional conflicting capacity remains withheld, including candidate numbers and unconfirmed source locators');

// Synthetic in-memory source text exercises grammar; it is never added to production data.
const choice=copy(),faq=choice.sources[2];
choice.allowedSaeViscosities.push('5W-30');faq.locators[0].excerpt+=' Synthetic alternative SAE 5W-30.';
faq.locators.push({id:'alternative-rule',section:'Synthetic alternatives',fields:['oilRequirements'],relation:'anyOf',excerpt:'Use the first oil path or the second oil path.'},
 {id:'cold-condition',section:'Synthetic condition',fields:['oilRequirements'],excerpt:'Below zero Celsius use the second path.',condition:{en:'Below 0 °C',es:'Por debajo de 0 °C',fr:'Sous 0 °C',de:'Unter 0 °C'}});
const first=structuredClone(choice.oilRequirements.expression),second=structuredClone(first);second.allOf[0].index=1;second.conditionRef=ref(faq.id,'cold-condition');
choice.oilRequirements.expression={anyOf:[first,second],evidenceRefs:[ref(faq.id,'alternative-rule')]};
assert.equal(assessOilEvidence(choice).eligible,true);
const choiceData=structuredClone(data);choiceData.records[choiceData.records.findIndex(r=>r.id===choice.id)]=choice;
const choicePublic=toPublicOilData(choiceData).records.find(r=>r.id===choice.id);
assert.ok(choicePublic.oilRequirements.expression.anyOf);
assert.ok(choicePublic.oilRequirements.expression.anyOf.every(n=>n.allOf));
for(const [lang,word] of Object.entries({en:'or',es:'o',fr:'ou',de:'oder'})){
 const rendered=ui.renderRequirements(choicePublic,lang);
 assert.match(rendered,/data-operator="anyOf"/);assert.match(rendered,/data-operator="allOf"/);assert.ok(rendered.includes(`>${word}</strong>`));
 assert.ok(rendered.includes(ui.evidenceText[lang].when));
 assert.ok(rendered.includes(faq.locators.at(-1).condition[lang]));
}
console.log('PASS nested conditional allOf/anyOf remains structured and localized, without flattening alternative requirements');

const vin=copy();vin.engineIdentity={type:'vinEngineSymbol',value:'Z'};
assert.throws(()=>assessOilEvidence(vin),/must not masquerade/);
delete vin.engineCode;
assert.throws(()=>assessOilEvidence(vin),/Locator does not cover|trusted scoped/);
vin.engineIdentity.type='engineeringCode';delete vin.engineIdentity.value;vin.engineCode='Z';
assert.throws(()=>assessOilEvidence(vin),/literal evidence/);
const displayed=structuredClone(publicData.records.find(r => r.id === fixture.partialIds[1]));delete displayed.engineCode;displayed.engineIdentity={type:'vinEngineSymbol',value:'Z'};
assert.ok(ui.engineLabel(displayed).includes('VIN engine symbol'));
const vinHtml=ui.renderOilCard(displayed,'en');assert.match(vinHtml, /data-field="engineIdentity"[\s\S]*?VIN engine symbol[\s\S]*?class="spec-value">Z<\/div>/);assert.doesNotMatch(vinHtml,/Engineering code: Z/);
console.log('PASS VIN symbols cannot substitute for engineering codes or borrow engineering-code evidence');

const complete=copy(),completeSource=complete.sources[2];
Object.assign(complete,{requiredManufacturerApprovals:[],preferredManufacturerApprovals:[],serviceFillCapacity:4.2,capacityUnit:'L',capacityNote:{en:'With filter',es:'Con filtro',fr:'Avec filtre',de:'Mit Filter'},serviceInterval:{distanceKm:10000,months:12,note:{en:'Normal',es:'Normal',fr:'Normal',de:'Normal'}},climateLimitations:[],emissionsEquipment:{dpf:'absent',gpf:'absent',catalyst:'present'}});
for(const field of technicalFields.filter(f=>complete.fieldEvidence[f].state!=='confirmed')){
 const id='synthetic-'+field;completeSource.fields.push(field);completeSource.locators.push({id,section:'Synthetic completeness fixture',fields:[field],excerpt:'Service fill with filter: '+JSON.stringify(complete[field])+'; no separate limits or approvals.'});
 complete.fieldEvidence[field]={state:'confirmed',evidenceRefs:[ref(completeSource.id,id)]};
}
const full=assessOilEvidence(complete);assert.equal(full.completeness.state,'complete');assert.equal(full.completeness.confirmedFields,technicalFields.length);
const ambiguousFill=structuredClone(complete);ambiguousFill.sources[2].locators.find(l=>l.id==='synthetic-serviceFillCapacity').excerpt='Engine oil capacity 4.2 L';assert.throws(()=>assessOilEvidence(ambiguousFill),/explicit service-fill-with-filter/);
complete.fieldEvidence.serviceInterval={state:'unknown',evidenceRefs:[]};assert.equal(assessOilEvidence(complete).completeness.state,'partial');
for(const lang of ['en','es','fr','de']){
 assert.deepEqual(Object.keys(ui.evidenceText[lang]).sort(),Object.keys(ui.evidenceText.en).sort());
 const html=ui.renderOilCard(publicData.records.find(r => r.id === fixture.partialIds[1]),lang);
 assert.ok(html.includes(ui.evidenceText[lang].unknown));assert.ok(html.includes(ui.evidenceText[lang].documentedPath));assert.ok(html.includes(ui.evidenceText[lang].completeness));assert.match(html,/field-sources/);assert.match(html,/#page=6/);assert.doesNotMatch(html,/>Verified</);
 const state=ui.resolveUrlState(publicData,`https://d3orient.com/oil-guide.html?engine=${fixture.partialIds[0]}&lang=${lang}`);
 assert.equal(state.record.id,fixture.partialIds[0]);assert.equal(state.lang,lang);
 const reset=ui.resetUrl(ui.selectionUrl('https://d3orient.com/oil-guide.html',state,lang).href,lang);assert.equal(reset.searchParams.get('engine'),null);assert.equal(reset.searchParams.get('lang'),lang);
}
for(const r of data.researchRecords)assert.equal(ui.resolveUrlState(publicData,`https://d3orient.com/oil-guide.html?engine=${r.id}`).record,null);
console.log('PASS computed complete/partial, field sources, EN/ES/FR/DE, partial-card URL state and research URL exclusion');

// Exercise the real browser controller without a network or a DOM package.
class Element {
  constructor(id) { this.id=id; this.options=[{value:''}]; this.value=''; this.listeners={}; this.dataset={}; this.classList={toggle(){}}; }
  appendChild(option) { this.options.push(option); }
  remove(index) { this.options.splice(index,1); }
  addEventListener(name, handler) { this.listeners[name]=handler; }
  setAttribute(name,value) { this[name]=value; }
  click() { return this.listeners.click?.(); }
}
const ids=['makeSelect','modelSelect','variantSelect','engineSelect','oilQuickSearch','oilSearchSuggestions','findButton','resetButton','copyLinkButton','requestLink','finderSummary','resultPanel','resultContent'];
const elements=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
const buttons=['en','es','fr','de'].map(language=>{const e=new Element(language);e.dataset.lang=language;return e;});
const doc={documentElement:{},getElementById:id=>elements[id],createElement:()=>new Element('option'),querySelector:()=>new Element('meta'),querySelectorAll:selector=>selector==='[data-lang]'?buttons:[]};
let copied='';const events={};
const win={AUTOHUB_OIL_DATA:publicData,D3_ENGINE_OIL_LINKS:engineLinks,AUTOHUB_OIL_TRANSLATIONS:{en:{}},location:{href:`https://d3orient.com/oil-guide.html?engine=${fixture.partialIds[0]}&lang=en`},navigator:{clipboard:{async writeText(value){copied=value;}}},addEventListener:(name,handler)=>{events[name]=handler;}};
win.history={pushState(_state,_title,url){win.location.href=new URL(url,win.location.href).href;},replaceState(_state,_title,url){win.location.href=new URL(url,win.location.href).href;}};
ui.initBrowser(win,doc);
assert.equal(elements.engineSelect.value,fixture.partialIds[0]);
assert.ok(elements.resultContent.innerHTML.includes('API Certification Seal'));
assert.ok(elements.resultContent.innerHTML.includes(ui.evidenceText.en.unknown));
assert.doesNotMatch(elements.resultContent.innerHTML,/4\.4 US qt/);
buttons.find(b=>b.dataset.lang==='de').click();
assert.equal(doc.documentElement.lang,'de');
assert.ok(elements.resultContent.innerHTML.includes(ui.evidenceText.de.documentedPath));
await elements.copyLinkButton.click();assert.equal(copied,win.location.href);
const beforeReset=win.location.href;
elements.resetButton.click();assert.equal(elements.resultPanel.hidden,true);assert.equal(new URL(win.location.href).searchParams.get('engine'),null);
win.location.href=beforeReset;events.popstate();assert.equal(elements.resultPanel.hidden,false);assert.equal(elements.engineSelect.value,fixture.partialIds[0]);
win.location.href=`https://d3orient.com/oil-guide.html?engine=${data.researchRecords[0].id}&lang=de`;events.popstate();assert.equal(elements.resultPanel.hidden,true);
win.location.href=beforeReset;events.popstate();
elements.oilQuickSearch.value=fixture.partialIds[1];elements.oilQuickSearch.listeners.keydown({key:'Enter'});
assert.equal(elements.engineSelect.value,fixture.partialIds[1]);assert.equal(new URL(win.location.href).searchParams.get('engine'),fixture.partialIds[1]);
assert.ok(elements.resultContent.innerHTML.includes('CR3F8'));assert.doesNotMatch(elements.resultContent.innerHTML,/4\.5 US qt/);
console.log('PASS real controller selector, language switch, Copy link, Reset, Back/Forward, research URL blocking and Enter quick search');

function showById(id) {
  elements.oilQuickSearch.value = id;
  elements.findButton.click();
  assert.equal(elements.engineSelect.value, id);
}
const optionLabel = (select, value = elements[select].value) =>
  elements[select].options.find((option) => option.value === value)?.textContent;
const selectorCases = [
  ['toyota-corolla-sedan-2024-ca-m20a-fks', 'unknown|||2024-2024', 'M20A-FKS'],
  ['volvo-v90-2021-b420t', 'unknown|||2021-2021', 'B420T — B6 AWD'],
  ['honda-civic-hatchback-2017-l15ba', 'FK7|||2017-2017', 'L15BA — LX'],
  ['honda-accord-sedan-2017-j35y1', 'CR3|||2017-2017', 'J35Y1']
];
const unknownGeneration = {
  en: 'Generation not specified', es: 'Generación no indicada',
  fr: 'Génération non précisée', de: 'Generation nicht angegeben'
};
for (const [id, variant, label] of selectorCases) {
  win.location.href = `https://d3orient.com/oil-guide.html?engine=${id}&variant=${encodeURIComponent(variant)}`;
  events.popstate();
  for (const [lang, heading] of Object.entries(unknownGeneration)) {
    buttons.find((button) => button.dataset.lang === lang).click();
    assert.equal(elements.engineSelect.value, id);
    assert.equal(elements.variantSelect.value, variant);
    assert.equal(new URL(win.location.href).searchParams.get('variant'), variant);
    const [generation, years] = variant.split('|||');
    assert.equal(optionLabel('variantSelect'), `${generation === 'unknown' ? heading : generation} · ${years.split('-')[0]}`);
    assert.equal(optionLabel('engineSelect'), label);
    if (id === 'volvo-v90-2021-b420t') {
      assert.equal(optionLabel('engineSelect', 'volvo-v90-2021-d420t8'), 'D420T8');
    }
  }
}
console.log('PASS Selector labels preserve URL keys and identify only unambiguous documented variants');
buttons.find(b => b.dataset.lang === 'en').click();
showById('volvo-xc40-2021-b3154t9');
const selectedQuantity = () => elements.resultContent.innerHTML.match(/<section class="oil-quantity">([\s\S]*?)<\/section>/)[1];
assert.match(selectedQuantity(), /Approx\. 5\.6 L including the filter\./);
showById('volvo-v90-2021-b420t');
assert.match(selectedQuantity(), /Approx\. 6\.1 L including the filter\./);
assert.doesNotMatch(selectedQuantity(), /Approx\. 5\.6 L|data-evidence-state="unknown"/);
showById('bmw-e46-m54b25');
assert.doesNotMatch(selectedQuantity(), /oil-volume-reference|Approx\. 6\.1 L/);
assert.match(selectedQuantity(), /data-evidence-state="unknown"/);
console.log('PASS selected Volvo volume updates and clears on a card without a reference value');

const selectedDetails = () => elements.resultContent.innerHTML.match(/<details class="result-secondary">([\s\S]*?)<\/details>/)?.[1];
for (const lang of ['en', 'es', 'fr', 'de']) {
  buttons.find(b => b.dataset.lang === lang).click();
  showById('volvo-v90-2021-b420t');
  assert.equal(selectedDetails(), undefined);
  showById('honda-accord-sedan-2017-k24w1');
  const details = selectedDetails();
  assert.ok(details.startsWith('<summary>' + ui.evidenceText[lang].secondary + '</summary>'));
  assert.deepEqual([...details.matchAll(/data-field="([^"]+)"/g)].map(match => match[1]), ['displacementLiters', 'fuelType', 'aspiration']);
  assert.equal([...details.matchAll(/data-evidence-state="confirmed"/g)].length, 3);
  assert.equal([...details.matchAll(/class="spec-value"/g)].length, 3);
  showById('volvo-v90-2021-b420t');
  assert.equal(selectedDetails(), undefined);
}
console.log('PASS vehicle details show only confirmed values and disappear when switching to Volvo V90 in EN/ES/FR/DE');

// Exercise the documented primary pair in memory. This is not a production application or a complete manual.
const oilSchema = JSON.parse(fs.readFileSync(new URL('../../data/oil/schema.json', import.meta.url), 'utf8'));
const standardSchema = oilSchema.$defs.record.properties.industrySpecifications;
assert.equal(standardSchema.properties.jaso.type, 'array');
assert.equal(standardSchema.required.includes('jaso'), false);

const jasoRecord = structuredClone(data.records.find(r => r.id === 'toyota-corolla-sedan-2020-ca-m20a-fks'));
const jasoManual = jasoRecord.sources[0];
const jasoSelection = ref(jasoManual.id, 'selection');
jasoManual.locators.find(locator => locator.id === 'selection').excerpt =
  'M20A-FKS. Oil grade and viscosity. Oil grade: JASO GLV-1. Recommended viscosity: SAE 0W-8.';
jasoRecord.allowedSaeViscosities = ['0W-8'];
jasoRecord.industrySpecifications = { acea: [], api: [], ilsac: [], jaso: ['JASO GLV-1'] };
jasoRecord.fieldEvidence.allowedSaeViscosities.evidenceRefs = [jasoSelection];
jasoRecord.oilRequirements.expression = {
  allOf: [{ field: 'allowedSaeViscosities', index: 0 }, { field: 'industrySpecifications.jaso', index: 0 }],
  evidenceRefs: [jasoSelection]
};
const withJaso = structuredClone(data);
const jasoRecordIndex = withJaso.records.findIndex(record => record.id === jasoRecord.id);
withJaso.records[jasoRecordIndex] = jasoRecord;
validateCanonical(withJaso);
const jasoPublic = toPublicOilData(withJaso).records[jasoRecordIndex];
const jasoLegacy = { ...publicData.records[4], industrySpecifications: jasoRecord.industrySpecifications };
assert.deepEqual(jasoPublic.industrySpecifications.jaso, ['JASO GLV-1']);
assert.deepEqual(jasoPublic.requiredManufacturerApprovals, []);
assert.equal(Object.hasOwn(jasoPublic, 'oemOilSpecifications'), false);
for (const lang of ['en', 'es', 'fr', 'de']) {
  const html = ui.renderOilCard(jasoPublic, lang);
  const requirements = html.match(/<section class="oil-selection"[^>]*>([\s\S]*?)<\/section>/)[1];
  assert.match(requirements, /data-operator="allOf"/);
  assert.ok(requirements.includes('<span class="requirement-value">0W-8</span>'));
  assert.ok(requirements.includes('<strong class="requirement-operator">' + ui.evidenceText[lang].and + '</strong>'));
  assert.ok(requirements.includes('<span class="requirement-value">JASO GLV-1</span>'));
  assert.doesNotMatch(requirements, /data-operator="anyOf"|Manufacturer approvals|OEM oil-quality specification/);
  assert.match(html, /<h4>API \/ ACEA \/ ILSAC \/ JASO<\/h4>/);
  assert.match(ui.renderOilCard(jasoLegacy, lang), /<div class="spec-value">JASO GLV-1<\/div>/);
}
const absentGrade = structuredClone(jasoRecord);
absentGrade.industrySpecifications.jaso[0] = 'JASO GLV-2';
assert.throws(() => assessOilEvidence(absentGrade), /industrySpecifications value is absent/);

for (const malformed of ['JASO GLV-1', [' '], ['JASO GLV-1', 'JASO GLV-1']]) {
  const malformedData = structuredClone(data);
  malformedData.records.find(record => record.status === 'verified').industrySpecifications.jaso = malformed;
  assert.throws(() => validateCanonical(malformedData), /JASO specifications must be unique non-empty strings/);
}

// OM02684U gives a conditional viscosity, but does not state a quality grade for the temporary branch.
const jasoWithTemporary = structuredClone(jasoRecord);
const temporaryRef = ref(jasoManual.id, 'temporary');
const temporary = jasoWithTemporary.sources[0].locators.find(locator => locator.id === temporaryRef.locatorId);
const temporaryText = 'If SAE 0W-8 is not available, SAE 0W-16 oil may be used. However, it must be replaced with SAE 0W-8 at the next oil change.';
temporary.excerpt = 'M20A-FKS. ' + temporaryText;
temporary.condition = {
  en: temporaryText,
  es: 'Si no hay SAE 0W-8, puede usarse SAE 0W-16. Debe volver a SAE 0W-8 en el próximo cambio de aceite.',
  fr: 'Si la SAE 0W-8 est indisponible, la SAE 0W-16 peut être utilisée. Revenez à la SAE 0W-8 à la prochaine vidange.',
  de: 'Wenn SAE 0W-8 nicht verfügbar ist, kann SAE 0W-16 verwendet werden. Beim nächsten Ölwechsel wieder SAE 0W-8 einfüllen.'
};
jasoWithTemporary.allowedSaeViscosities.push('0W-16');
jasoWithTemporary.fieldEvidence.allowedSaeViscosities.evidenceRefs.push(temporaryRef);
jasoWithTemporary.oilRequirements.expression = {
  anyOf: [jasoWithTemporary.oilRequirements.expression, { field: 'allowedSaeViscosities', index: 1, conditionRef: temporaryRef }],
  evidenceRefs: [temporaryRef]
};
assert.equal(assessOilEvidence(jasoWithTemporary).eligible, false);
assert.equal(isPublicOilRecord(jasoWithTemporary), false);
console.log('PASS JASO stays paired with SAE in four languages, requires evidence, and does not permit a viscosity-only temporary branch');

assert.equal(sha(data.records.slice(0, 132)), 'ec824a543eb7aac15f9e33e8732735d58cf8e867baf14bc0375f7a7f4007a15d');
assert.equal(sha(publicData.records.slice(0, 132)), '0fc6f2a49b1f1b8d8453c64133690966070645d3df9cf3e3c4df1ebb83d983f0');

const temporaryCases = [
  ['toyota-corolla-sedan-2024-ca-m20a-fks', '0W-8', '0W-16', 'JASO GLV-1', 4.2, 'OM02684U', 390],
  ['toyota-corolla-hatchback-2022-ca-m20a-fks', '0W-16', '0W-20', 'ILSAC GF-6B', 4.6, 'OM12Q05U', 518],
  ['toyota-corolla-hybrid-2024-ca-2zr-fxe', '0W-16', '0W-20', 'ILSAC GF-6B', 4.2, 'OM12S09U', 421]
];
assert.equal(elements.oilSearchSuggestions.options.length - 1, 131);
assert.ok(!elements.oilSearchSuggestions.options.some(option => option.value === 'M54B22 · BMW 3 Series'));
elements.oilQuickSearch.value = 'M20A-FKS · Toyota Corolla Hatchback';
elements.oilQuickSearch.listeners.keydown({ key: 'Enter' });
assert.equal(elements.engineSelect.value, temporaryCases[1][0]);
assert.match(elements.resultContent.innerHTML, /data-temporary-viscosity/);
elements.resetButton.click();
elements.makeSelect.value = 'Toyota';
elements.makeSelect.listeners.change();
assert.ok(elements.modelSelect.options.some(option => option.value === 'Corolla Hatchback'));
assert.ok(elements.modelSelect.options.some(option => option.value === 'Corolla Hybrid'));

const temporaryWording = {
  en: /only if .* is unavailable.*at the next oil change.*no separate quality grade/,
  es: /solo si .* no está disponible.*en el próximo cambio de aceite.*no indica una clase de calidad específica/,
  fr: /uniquement si .* est indisponible.*à la prochaine vidange.*ne précise pas de classe de qualité/,
  de: /nur verwenden, wenn .* nicht verfügbar ist.*Beim nächsten Ölwechsel.*keine eigene Qualitätsklasse/
};
for (const [id, preferredSae, temporarySae, quality, litres, publication, page] of temporaryCases) {
  const record = data.records.find(record => record.id === id);
  const published = publicData.records.find(record => record.id === id);
  assert.deepEqual(published.market, ['CA']);
  assert.deepEqual(published.allowedSaeViscosities, [preferredSae]);
  assert.equal(published.evidenceAssessment.fields.serviceFillCapacity, 'confirmed');
  assert.equal(published.serviceFillCapacity, litres);
  assert.equal(published.capacityUnit, 'L');
  assert.equal(published.status, 'preliminary');
  assert.equal(published.completeness.state, 'partial');
  assert.deepEqual(published.oilRequirements.temporaryViscosity, record.oilRequirements.temporaryViscosity);
  assert.deepEqual(published.requiredManufacturerApprovals, []);
  for (const [lang, wording] of Object.entries(temporaryWording)) {
    const html = ui.renderOilCard(published, lang);
    const quantity = html.match(/<section class="oil-quantity">([\s\S]*?)<\/section>/)[1];
    assert.ok(quantity.includes((lang === 'en' ? String(litres) : String(litres).replace('.', ',')) + ' L'));
    assert.match(quantity, /with filter|con filtro|avec filtre|mit Filter/);
    const requirements = html.match(/<section class="oil-selection"[^>]*>([\s\S]*?)<\/section>/)[1];
    const [main, supplemental] = requirements.split('data-temporary-viscosity');
    assert.ok(main.includes('<span class="requirement-value">' + preferredSae + '</span>'));
    assert.ok(main.includes('<span class="requirement-value">' + quality + '</span>'));
    assert.ok(!main.includes(temporarySae));
    assert.ok(supplemental.includes('SAE ' + temporarySae));
    assert.equal(supplemental.split('SAE ' + preferredSae).length - 1, 2);
    assert.match(supplemental, wording);
    assert.doesNotMatch(supplemental, /GLV-1|GF-6B|requirement-value|data-operator/);
    assert.ok(supplemental.includes('https://www.toyota.ca/content/dam/toyota/documents/manuals/en/' + publication + '/' + publication + '.pdf#page=' + page));
  }
  for (const [key, error] of [
    ['evidenceRef', /trusted source locator/],
    ['condition', /unavailability condition/],
    ['returnAt', /return at the next oil change/],
    ['qualityGrade', /unspecified quality grade/]
  ]) {
    const incomplete = structuredClone(record);
    delete incomplete.oilRequirements.temporaryViscosity[key];
    assert.throws(() => assessOilEvidence(incomplete), error);
  }
  const wrongExcerpt = structuredClone(record);
  const note = wrongExcerpt.oilRequirements.temporaryViscosity;
  const temporaryLocator = wrongExcerpt.sources[0].locators.find(l => l.id === note.evidenceRef.locatorId);
  temporaryLocator.excerpt = temporaryLocator.excerpt.replace('at the next oil change', 'at some later date');
  assert.throws(() => assessOilEvidence(wrongExcerpt), /manual’s explicit unavailability permission and mandatory return/);
  const branch = structuredClone(record);
  branch.allowedSaeViscosities.push(temporarySae);
  branch.sources[0].locators.find(l => l.id === 'selection').excerpt += ' SAE ' + temporarySae + '.';
  assert.throws(() => assessOilEvidence(branch), /separate from a single confirmed primary SAE/);
}
assert.doesNotMatch(ui.renderOilCard(publicData.records.find(r => r.id === 'toyota-corolla-sedan-2020-ca-m20a-fks')), /data-temporary-viscosity/);
console.log('PASS three Corolla temporary viscosities keep primary quality separate and require scoped permission, unavailability and next-change return');

const corollaVolume = publicData.records.find(({ id }) => id === temporaryCases[0][0]);
const volvoVolume = publicData.records.find(({ id }) => id === 'volvo-v90-2021-b420t');
const hondaVolume = publicData.records.find(({ id }) => id === 'honda-civic-hatchback-2017-l15ba');
const renderedQuantity = (record, lang) =>
  ui.renderOilCard(record, lang).match(/<section class="oil-quantity">([\s\S]*?)<\/section>/)[1];
for (const lang of ui.languages) {
  const decimal = lang === 'en' ? '.' : ',';
  assert.ok(renderedQuantity(corollaVolume, lang).includes(`4${decimal}2 L — `));
  assert.ok(renderedQuantity(volvoVolume, lang).includes(`6${decimal}1 L`));
  assert.match(renderedQuantity(hondaVolume, lang), /data-evidence-state="unknown"/);
  assert.doesNotMatch(renderedQuantity(hondaVolume, lang), /class="spec-value"/);
  for (const [value, expected] of [[4.123456, `4${decimal}123456`], [4, '4']]) {
    const confirmed = { ...corollaVolume, serviceFillCapacity: value, capacityNote: { [lang]: 'Test note 0.125' } };
    const reference = { ...volvoVolume, filterInclusiveVolumeReference: { ...volvoVolume.filterInclusiveVolumeReference, litres: value } };
    assert.ok(renderedQuantity(confirmed, lang).includes(`>${expected} L — Test note 0.125<`));
    assert.ok(renderedQuantity(reference, lang).includes(` ${expected} L`));
  }
}
console.log('PASS Both oil volume fields localize the decimal without rounding, padding, or changing the note');

// Exercise the controller's placement and live media-query changes.
const layoutElements = Object.fromEntries(ids.map((id) => [id, new Element(id)]));
const layoutContent = layoutElements.resultContent;
const temporaryNode = {};
const placements = [];
layoutContent.querySelector = (selector) => selector === '[data-temporary-viscosity]'
  ? (layoutContent.innerHTML?.includes('data-temporary-viscosity') ? temporaryNode : null)
  : { after(node) { assert.equal(node, temporaryNode); placements.push(selector); } };
const media = { matches: true, addEventListener(event, handler) { assert.equal(event, 'change'); this.change = handler; } };
const layoutWindow = {
  ...win,
  location: { href: `https://d3orient.com/oil-guide.html?engine=${temporaryCases[0][0]}` },
  history: { pushState() {} },
  matchMedia(query) { assert.equal(query, '(max-width: 520px)'); return media; },
  addEventListener() {}
};
ui.initBrowser(layoutWindow, { ...doc, getElementById: (id) => layoutElements[id], querySelectorAll: () => [] });
assert.deepEqual(placements, ['.oil-quantity']);
media.matches = false;
media.change();
assert.equal(placements.at(-1), '.oil-selection > .path-coverage');
media.matches = true;
media.change();
assert.deepEqual(placements, ['.oil-quantity', '.oil-selection > .path-coverage', '.oil-quantity']);
for (const id of ['volvo-v90-2021-b420t', 'honda-civic-hatchback-2017-l15ba']) {
  layoutElements.oilQuickSearch.value = id;
  layoutElements.findButton.click();
  assert.doesNotMatch(layoutContent.innerHTML, /data-temporary-viscosity/);
  assert.equal(placements.length, 3);
}
console.log('PASS Mobile placement moves only the temporary note and restores its desktop position');

const linksToCivic = engineLinks.filter(link => link.engineId === 'batch11-honda-k20c2-civic-x-usa-2019');
assert.equal(linksToCivic.length, 6);
const linkLabels = {
  en: 'Engine card', es: 'Ficha del motor', fr: 'Fiche moteur', de: 'Motordaten'
};
for (const [lang, label] of Object.entries(linkLabels)) {
  buttons.find(button => button.dataset.lang === lang).click();
  for (const { oilId, engineId } of linksToCivic) {
    showById(oilId);
    assert.ok(elements.resultContent.innerHTML.includes(
      '<a data-engine-card-link href="engines.html?engine=' + engineId + '&amp;lang=' + lang + '">' + label + '</a>'
    ));
  }
  showById('toyota-corolla-sedan-2024-ca-m20a-fks');
  assert.doesNotMatch(elements.resultContent.innerHTML, /data-engine-card-link/);
}

const civicOil = publicData.records.find(record => record.id === linksToCivic[0].oilId);
const ambiguousLinks = [...engineLinks, { ...linksToCivic[0], engineId: 'another-engine-id' }];
assert.doesNotMatch(ui.renderOilCard(civicOil, 'en', null, ambiguousLinks), /data-engine-card-link/);
console.log('PASS reciprocal Oil Guide links preserve exact record, language, and disappear for unlinked or ambiguous results');
