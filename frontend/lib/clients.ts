// Workspace presets: one per target sales account. All counterparties are sample data.

export type IntegrationCategory = "payroll" | "accounting";
export type IntegrationDef = { id: string; name: string; category: IntegrationCategory; live?: boolean };

export const INTEGRATIONS: IntegrationDef[] = [
  { id: "rippling", name: "Rippling", category: "payroll" },
  { id: "gusto", name: "Gusto", category: "payroll" },
  { id: "deel", name: "Deel", category: "payroll" },
  { id: "quickbooks", name: "QuickBooks Online", category: "accounting", live: true },
  { id: "xero", name: "Xero", category: "accounting" },
  { id: "netsuite", name: "NetSuite", category: "accounting" },
];

export type Employee = {
  id: string;
  name: string;
  role: string;
  country: string;
  gross: number; // USD major units per pay period
  payout: "USDC" | "USD";
  wallet: string;
};

export type Employer = { id: string; name: string; employees: Employee[] };

export type ClientPreset = {
  id: string;
  name: string;
  segment: string;
  playbookId?: string;
  customers: { name: string; type: "individual" | "business"; country: string }[];
  employers: string[];
  payroll: string;
  accounting: string;
};

export const CLIENTS: ClientPreset[] = [
  {
    id: "toku", name: "Toku", segment: "Stablecoin payroll", playbookId: "toku", payroll: "rippling", accounting: "quickbooks",
    customers: [
      { name: "Priya Nair", type: "individual", country: "IN" },
      { name: "Mateo Fernández", type: "individual", country: "AR" },
      { name: "Linear", type: "business", country: "US" },
    ],
    employers: ["Linear", "Vercel", "Ramp"],
  },
  {
    id: "custodia", name: "Custodia Bank", segment: "Stablecoin bank", playbookId: "custodia", payroll: "gusto", accounting: "netsuite",
    customers: [
      { name: "Anchorage Digital", type: "business", country: "US" },
      { name: "Kraken", type: "business", country: "US" },
      { name: "Hannah Brooks", type: "individual", country: "US" },
    ],
    employers: ["Custodia Bank"],
  },
  {
    id: "moonpay", name: "MoonPay Enterprise", segment: "Enterprise stablecoin payments", playbookId: "moonpay", payroll: "deel", accounting: "netsuite",
    customers: [
      { name: "Shopify", type: "business", country: "CA" },
      { name: "Ledger", type: "business", country: "FR" },
      { name: "Sofia Rossi", type: "individual", country: "IT" },
    ],
    employers: ["Shopify", "Ledger"],
  },
  {
    id: "rail", name: "Rail", segment: "Fiat + stablecoin infrastructure", playbookId: "rail", payroll: "deel", accounting: "xero",
    customers: [
      { name: "Flexport", type: "business", country: "US" },
      { name: "Grupo Bimbo", type: "business", country: "MX" },
      { name: "Diego Herrera", type: "individual", country: "MX" },
    ],
    employers: ["Flexport"],
  },
  {
    id: "m0", name: "M0", segment: "Stablecoin infrastructure", playbookId: "m0", payroll: "rippling", accounting: "quickbooks",
    customers: [
      { name: "PayPal", type: "business", country: "US" },
      { name: "Paxos", type: "business", country: "US" },
      { name: "Lena Fischer", type: "individual", country: "DE" },
    ],
    employers: ["M0"],
  },
  {
    id: "koho", name: "KOHO", segment: "Neobank", playbookId: "koho", payroll: "rippling", accounting: "netsuite",
    customers: [
      { name: "Maya Thompson", type: "individual", country: "CA" },
      { name: "Liam Tremblay", type: "individual", country: "CA" },
      { name: "Aisha Khan", type: "individual", country: "CA" },
    ],
    employers: ["Shopify", "Wealthsimple"],
  },
  {
    id: "reap", name: "Reap", segment: "Stablecoin card issuing", playbookId: "reap", payroll: "deel", accounting: "xero",
    customers: [
      { name: "Canva", type: "business", country: "AU" },
      { name: "Animoca Brands", type: "business", country: "HK" },
      { name: "Kenji Watanabe", type: "individual", country: "JP" },
    ],
    employers: ["Animoca Brands"],
  },
  {
    id: "crypto-finance", name: "Crypto Finance", segment: "Institutional crypto", playbookId: "crypto-finance", payroll: "deel", accounting: "netsuite",
    customers: [
      { name: "Sygnum Bank", type: "business", country: "CH" },
      { name: "21Shares", type: "business", country: "CH" },
      { name: "Lukas Meier", type: "individual", country: "CH" },
    ],
    employers: ["Crypto Finance"],
  },
];

const FIRST = ["Ava", "Noah", "Isabela", "Kwame", "Mei", "Omar", "Sara", "Tomás", "Yuki", "Elena", "Ravi", "Chloe", "Jonas", "Amara", "Felix", "Lucía", "Arjun", "Nadia"];
const LAST = ["Okafor", "Silva", "Kim", "Haddad", "Novak", "Mensah", "Costa", "Ivanova", "Patel", "Laurent", "Zhang", "Moreau", "Schmidt", "Adeyemi", "García", "Tanaka"];
const ROLES = ["Software Engineer", "Product Designer", "Data Scientist", "Account Executive", "Engineering Manager", "Support Lead", "Product Manager", "DevOps Engineer"];
const COUNTRIES = ["AR", "BR", "NG", "PH", "MX", "IN", "PT", "CO", "KE", "PL"];

function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296);
}

/** Deterministic mock employee directory for an employer, as a payroll provider would return it. */
export function mockDirectory(employer: string, n = 6): Employee[] {
  const r = seeded(employer);
  return Array.from({ length: n }, (_, i) => {
    const name = `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`;
    const wallet = "0x" + Array.from({ length: 40 }, () => Math.floor(r() * 16).toString(16)).join("");
    return {
      id: `emp_${String(i + 1).padStart(3, "0")}`,
      name,
      role: ROLES[Math.floor(r() * ROLES.length)],
      country: COUNTRIES[Math.floor(r() * COUNTRIES.length)],
      gross: Math.round((4_000 + r() * 9_000) / 50) * 50,
      payout: r() < 0.7 ? "USDC" : "USD",
      wallet,
    };
  });
}
