(function (root) {
  const links = [
    { engineId: 'batch11-honda-l15ba-civic-x-hatchback-standard-usa-2017', oilId: 'honda-civic-hatchback-2017-l15ba', model: 'Civic', body: 'hatchback', modelYear: 2017, market: 'US' },
    { engineId: 'batch11-honda-l15be-cr-v-v-usa-2017', oilId: 'honda-cr-v-2017-l15be', model: 'CR-V', modelYear: 2017, market: 'US' },
    { engineId: 'batch11-honda-k20c4-accord-x-usa-2018', oilId: 'honda-accord-sedan-2018-k20c4', model: 'Accord', body: 'sedan', modelYear: 2018, market: 'US' },
    { engineId: 'batch11-honda-l15be-accord-x-usa-2018', oilId: 'honda-accord-sedan-2018-l15be', model: 'Accord', body: 'sedan', modelYear: 2018, market: 'US' },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-sedan-2019-k20c2', model: 'Civic', body: 'sedan', modelYear: 2019, market: 'US' },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-coupe-2019-k20c2', model: 'Civic', body: 'coupe', modelYear: 2019, market: 'US' }
  ];

  if (typeof module === 'object' && module.exports) module.exports = links;
  else root.D3_ENGINE_OIL_LINKS = links;
})(globalThis);
