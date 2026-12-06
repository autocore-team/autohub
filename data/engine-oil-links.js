(function (root) {
  const links = [
    { engineId: 'batch11-honda-l15ba-civic-x-hatchback-standard-usa-2017', oilId: 'honda-civic-hatchback-2017-l15ba', model: 'Civic', body: 'hatchback', modelYear: 2017, market: 'US' },
    { engineId: 'batch11-honda-l15be-cr-v-v-usa-2017', oilId: 'honda-cr-v-2017-l15be', model: 'CR-V', modelYear: 2017, market: 'US' },
    { engineId: 'batch11-honda-k20c4-accord-x-usa-2018', oilId: 'honda-accord-sedan-2018-k20c4', model: 'Accord', body: 'sedan', modelYear: 2018, market: 'US' },
    { engineId: 'batch11-honda-l15be-accord-x-usa-2018', oilId: 'honda-accord-sedan-2018-l15be', model: 'Accord', body: 'sedan', modelYear: 2018, market: 'US' },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-sedan-2019-k20c2', model: 'Civic', body: 'sedan', modelYear: 2019, market: 'US' },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-coupe-2019-k20c2', model: 'Civic', body: 'coupe', modelYear: 2019, market: 'US' },
    {
      engineId: 'toyota-2zr-fe', oilId: 'toyota-corolla-2013-2zr-fe', model: 'Corolla', modelYear: 2013, market: 'US',
      evidence: {
        url: 'https://static.nhtsa.gov/odi/tsbs/2013/SB-10062066-2280.pdf#page=3',
        locator: 'Toyota USA Tech Tip T-TT-0262-13, page 3, Corolla / 2ZR-FE / MY2011–2014 row'
      }
    },
    {
      engineId: 'toyota-1nz-fe', oilId: 'toyota-yaris-2013-1nz-fe', model: 'Yaris', modelYear: 2013, market: 'US',
      evidence: {
        url: 'https://static.nhtsa.gov/odi/tsbs/2013/SB-10062066-2280.pdf#page=3',
        locator: 'Toyota USA Tech Tip T-TT-0262-13, page 3, Yaris / 1NZ-FE / MY2010–2014 row'
      }
    },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-sedan-2017-k20c2', model: 'Civic', body: 'sedan', modelYear: 2017, market: 'US' },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-coupe-2017-k20c2', model: 'Civic', body: 'coupe', modelYear: 2017, market: 'US' },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-sedan-2018-k20c2', model: 'Civic', body: 'sedan', modelYear: 2018, market: 'US' },
    { engineId: 'batch11-honda-k20c2-civic-x-usa-2019', oilId: 'honda-civic-coupe-2018-k20c2', model: 'Civic', body: 'coupe', modelYear: 2018, market: 'US' },
    { engineId: 'batch11-honda-j35y6-pilot-iii-usa-2020', oilId: 'honda-pilot-2017-j35y6', model: 'Pilot', body: 'suv', modelYear: 2017, market: 'US' },
    { engineId: 'batch11-honda-j35y6-pilot-iii-usa-2020', oilId: 'honda-pilot-2018-j35y6', model: 'Pilot', body: 'suv', modelYear: 2018, market: 'US' },
    { engineId: 'batch11-honda-j35y6-pilot-iii-usa-2020', oilId: 'honda-pilot-2019-j35y6', model: 'Pilot', body: 'suv', modelYear: 2019, market: 'US' },
    { engineId: 'toyota-2gr-fe', oilId: 'toyota-camry-2013-2gr-fe', model: 'Camry', modelYear: 2013, market: 'US', registryEvidence: true },
    { engineId: 'toyota-2gr-fe', oilId: 'toyota-venza-2013-2gr-fe', model: 'Venza', modelYear: 2013, market: 'US', registryEvidence: true },
    { engineId: 'toyota-2gr-fe', oilId: 'toyota-avalon-2013-2gr-fe', model: 'Avalon', modelYear: 2013, market: 'US', registryEvidence: true },
    { engineId: 'toyota-1gr-fe', oilId: 'toyota-4runner-2013-1gr-fe', model: '4Runner', modelYear: 2013, market: 'US', registryEvidence: true }
  ];

  if (typeof module === 'object' && module.exports) module.exports = links;
  else root.D3_ENGINE_OIL_LINKS = links;
})(globalThis);
