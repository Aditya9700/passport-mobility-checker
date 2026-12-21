// Supplemental routes for Indian passports. Keep each visa's terms independent.
const visaLabels = { us: 'US B1/B2', schengen: 'Schengen', uk: 'UK Visitor' };
const routeTypes = {
  held: 'Visa held',
  free: 'Visa-free',
  arrival: 'Visa on arrival',
  evisa: 'e-Visa',
  eta: 'Travel authorization',
  transit: 'Transit only',
  conditional: 'Conditional access',
  required: 'Visa required',
};
const territories = {
  AW: 'Aruba',
  AI: 'Anguilla',
  BON: 'Bonaire',
  CW: 'Curaçao',
  MF: 'Saint Martin',
  BM: 'Bermuda',
  TC: 'Turks and Caicos Islands',
  KY: 'Cayman Islands',
  GI: 'Gibraltar',
  SAB: 'Saba',
  SX: 'Sint Maarten',
  EUX: 'Sint Eustatius',
  VG: 'British Virgin Islands',
};
const routeSources = {
  us: ['13 Jan 2026', 'https://www.cntraveller.in/story/40-countries-can-visit-us-visa/'],
  schengen: [
    '4 Jun 2025',
    'https://www.cntraveller.in/story/non-schengen-countries-you-can-visit-with-a-schengen-visa/',
  ],
  uk: ['22 Jan 2026', 'https://www.cntraveller.in/story/countries-you-can-visit-with-a-uk-visa/'],
};
const defaultRoutes = new Map();
function addVisaRule(codes, visas, status, conditions, source, stay) {
  for (const visa of visas)
    for (const dest of codes.split(' ')) {
      defaultRoutes.set(visa + '/' + dest, { visa, dest, status, conditions, source, stay });
    }
}
addVisaRule(
  'US',
  ['us'],
  'held',
  'Travel for an allowed visitor purpose. A border officer decides admission and the permitted stay.',
  'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/visa-expiration-date.html',
  'Set on admission',
);
addVisaRule(
  'GB',
  ['uk'],
  'held',
  'Check the dates and visit limits on your Standard Visitor visa. Regular visits must not amount to living in the UK.',
  'https://www.gov.uk/standard-visitor/apply-standard-visitor-visa',
  'Usually up to 6 months',
);
addVisaRule(
  'AT BE BG CH CZ DE DK EE ES FI FR GR HR HU IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK',
  ['schengen'],
  'held',
  'Use a uniform multiple-entry short-stay visa valid for this territory. Check the days left on your visa across the entire Schengen area. Overseas territories may have separate rules.',
  'https://home-affairs.ec.europa.eu/policies/schengen/schengen-visas/applying-schengen-visa_en',
  'Up to 90 days in 180 combined',
);

function article(visa, codes, status, stay, conditions) {
  addVisaRule(
    codes,
    [visa],
    status,
    conditions || 'Present a valid ' + visaLabels[visa] + ' visa.',
    routeSources[visa][1],
    stay || 'Stay not specified',
  );
}
const multiple = 'A valid multiple-entry visa is required.';
const used = 'The multiple-entry visa must have been used before.';
const six = 'At least six months of visa validity required.';
const panama =
  'At least six months of validity and a previous visit to the issuing country using this visa are required.';
const transit = 'Only for travel through Singapore to or from a third country.';
const annual = 'Multiple entries required on the supporting visa. Maximum 180 days per year.';
const regional =
  'The limit is shared across Guatemala, Honduras, El Salvador and Nicaragua. The article describes onward travel after entry via Guatemala, not direct entry.';
for (const visa of Object.keys(visaLabels)) {
  article(
    visa,
    'BH',
    'arrival',
    null,
    'Single-entry visa valid for two weeks or multiple-entry visa valid for three months. Present the supporting visa on arrival.',
  );
  article(
    visa,
    'TR',
    'evisa',
    null,
    'Apply online for a single-entry visa valid for one month. Additional eligibility checks apply.',
  );
  article(visa, 'BS', 'free', '90 days');
  article(visa, 'DO', 'free', '30 days');
  article(visa, 'AW', 'free', '30 days', visa === 'schengen' ? annual : multiple);
}
for (const visa of ['us', 'uk']) {
  article(visa, 'AM', 'arrival', '120 days', 'Show the supporting visa at the Armenian border.');
  article(
    visa,
    'OM',
    'required',
    null,
    'Apply for a visa with 30 days of validity. The application method is not specified.',
  );
  article(visa, 'ME', 'free', '30 days', 'Visits and transit are covered.');
  article(visa, 'AI TC', 'free', '90 days');
  article(visa, 'KY', 'free', '30 days');
  article(visa, 'PE', 'free', '180 days', six);
  article(visa, 'PA', 'free', '30 days', panama);
}
article(
  'us',
  'MY',
  'transit',
  '5 days',
  'US-bound transit only. Arrive and depart through KLIA or LCCT in Kuala Lumpur.',
);
article('us', 'PH', 'free', '14 days');
article(
  'us',
  'SG',
  'transit',
  '96 hours',
  transit +
    ' Show an onward flight, ferry or cruise ticket within the limit. Immigration decides admission.',
);
article(
  'us',
  'TW',
  'eta',
  '14 days',
  'Obtain a Taiwan Travel Authorization Certificate before travel.',
);
article(
  'us',
  'KG',
  'free',
  '7 days',
  'Fly into Manas airport with a long-term multiple-entry US visa in a current passport.',
);
article('us', 'QA', 'free', '30 days', 'Request a visa waiver on arrival.');
article(
  'us',
  'AE',
  'arrival',
  '14 days',
  'Dubai only in this article. Present a valid US visa on arrival.',
);
article(
  'us',
  'SA',
  'arrival',
  '90 days',
  'Present the US visa on arrival. The Saudi visa has 365 days of validity.',
);
article('us', 'AL', 'free', null);
article('us', 'BA', 'free', '30 days', 'Visits and transit are covered.');
article('us', 'GE', 'free', '90 days', multiple);
article('us', 'RS', 'free', '90 days');
article('us', 'MX CO', 'free', '180 days');
article('us', 'BZ', 'free', '30 days');
article('us', 'CR', 'free', '30 days', multiple);
article(
  'us',
  'GT',
  'free',
  '90 days total',
  'The CA-4 limit includes time in Honduras, El Salvador and Nicaragua.',
);
article('us', 'HN SV NI', 'conditional', '90 days total', regional);
article('us', 'AG', 'arrival', '30 days', 'Single entry only.');
article('us', 'BON CW MF', 'free', '90 days in 180');
article(
  'us',
  'AR',
  'free',
  null,
  'A current US tourist visa replaces both the Argentine visa and travel authorization in this guide.',
);
article('us', 'CL', 'free', '90 days', six);
article('us', 'EG', 'arrival', null, 'Single or multiple entries available on arrival.');
article('us', 'ST', 'free', '15 days');
article(
  'us',
  'BM',
  'free',
  null,
  'The US visa must remain valid for 45 days after leaving Bermuda.',
);
article(
  'schengen',
  'PH',
  'free',
  '30 days',
  'No extensions. The guide also describes 14 days without a supporting visa.',
);
article(
  'schengen',
  'SG',
  'transit',
  '96 hours',
  transit + ' The visa must allow entry into Germany or Switzerland.',
);
article(
  'schengen',
  'OM',
  'required',
  null,
  'Apply for a visa with 10 or 30 days of validity. Application method not specified.',
);
article(
  'schengen',
  'QA',
  'conditional',
  '30 days',
  'A further 30 days may be available. Entry method not specified.',
);
article(
  'schengen',
  'SA',
  'arrival',
  '90 days',
  'Prior use of the Schengen visa required. An e-Visa is also available. Saudi visa validity is one year.',
);
article('schengen', 'AL', 'free', '90 days in 180', used);
article(
  'schengen',
  'AM',
  'evisa',
  '21 or 120 days',
  'Online application. The guide lists USD 6 for 21 days or USD 30 for 120 days.',
);
article('schengen', 'AD', 'free', '30 days', multiple);
article(
  'schengen',
  'BY',
  'free',
  '30 days',
  'Enter through Minsk International Airport and present a stamp proving a prior Schengen visit.',
);
article(
  'schengen',
  'BA',
  'free',
  '30 days per visit',
  'Multiple entries required. Maximum 90 days across any 180 days.',
);
article('schengen', 'CY', 'free', '90 days in 180', multiple);
article('schengen', 'GE RS', 'free', '90 days in 180');
article('schengen', 'XK', 'free', '15 days', multiple);
article('schengen', 'MC', 'free', '90 days in 180', 'The visa must cover France.');
article(
  'schengen',
  'ME',
  'free',
  'Up to 30 days',
  'Multiple entries required. Leave before the visa expires if earlier.',
);
article('schengen', 'MD', 'free', null, 'Only Type C or Type D visas are listed.');
article(
  'schengen',
  'SM',
  'free',
  '90 days',
  'Travel via Italy with a double-entry or multiple-entry visa.',
);
article(
  'schengen',
  'MK',
  'free',
  '15 days',
  'Keep five days of validity after departure. Observe the Schengen limit of 90 days in 180.',
);
article('schengen', 'EG', 'arrival', '30 days');
article('schengen', 'ST', 'free', '15 days in 180');
article(
  'schengen',
  'GI',
  'free',
  '21 days',
  'Multiple entries and seven days of validity beyond departure required.',
);
article('schengen', 'MX', 'free', '180 days', used);
article('schengen', 'BZ SX', 'free', '30 days', multiple);
article(
  'schengen',
  'GT',
  'arrival',
  '90 days total',
  'The CA-4 limit includes time in Honduras, El Salvador and Nicaragua.',
);
article('schengen', 'HN SV NI', 'conditional', '90 days total', regional);
article('schengen', 'AG', 'arrival', '30 days per visit', 'Maximum 180 days per year.');
article('schengen', 'BON SAB EUX', 'free', '90 days per visit', annual);
article('schengen', 'CW', 'free', '30 days per visit', annual);
article(
  'schengen',
  'PE CO',
  'free',
  null,
  'A multiple-entry visa must have at least 180 days remaining on arrival. This is not the stay limit.',
);
article('uk', 'BM', 'free', '21 days');
article('uk', 'RS', 'free', '90 days in 6 months');
article('uk', 'GE', 'free', '90 days in 180');
article(
  'uk',
  'MK',
  'free',
  '15 days',
  'Multiple entries and at least five days of validity beyond departure required.',
);
article(
  'uk',
  'IE',
  'free',
  'Under 90 days',
  'Only a qualifying short-stay UK visa is described. Confirm waiver eligibility before travel.',
);
article('uk', 'AL', 'free', '90 days in 180', multiple);
article(
  'uk',
  'PH',
  'free',
  '14 days',
  'Prior use is optional. Ask Philippine immigration about a seven-day extension.',
);
article('uk', 'SG', 'transit', '4 days', transit);
article(
  'uk',
  'QA',
  'conditional',
  null,
  'Show a return ticket and at least two hotel nights reserved through Discover Qatar. The guide mentions an extendable visa valid for 30 days without specifying the issue method.',
);
article(
  'uk',
  'VG',
  'free',
  '6 months',
  'Either six months of validity remain or the visa was previously used to enter the UK.',
);
article('uk', 'AG', 'arrival', '30 days');
article(
  'uk',
  'GI',
  'free',
  '21 days',
  'Multiple-entry visa valid for at least six months required.',
);
function resolveRoutes(changes) {
  const result = new Map(defaultRoutes);
  for (const { visa, dest, rule } of changes) {
    const key = visa + '/' + dest;
    if (rule) result.set(key, { ...rule, visa, dest, manual: true });
    else result.delete(key);
  }
  return result;
}
