/**
 * Dummy SDLC projects. Names match the ROI sample ledger (services/roi/sampleData.ts) so the ROI
 * dashboard and the project pages tell the same story. Each project sits in a different phase, so
 * together they show the whole lifecycle: Define → Build → Test → Deploy → Operate.
 */
import type { Build, Deploy, DesignScreen, DesignScreenStatus, EnvName, Environment, Operate, PipelineStage, Project, Test } from '@/types/sdlc'

const screen = (id: string, title: string, route: string, scenarioId: string, status: DesignScreenStatus, prompt: string): DesignScreen => ({ id, title, route, scenarioId, status, prompt })

const env = (name: EnvName, host: string, version: string | null, status: Environment['status'], deployedAgo: string | null): Environment => ({
  name,
  version,
  status: version ? status : 'not-deployed',
  url: `https://${name === 'Production' ? '' : `${name.toLowerCase()}.`}${host}`,
  deployedAgo,
})

const pipeline = (states: PipelineStage['status'][]): PipelineStage[] =>
  ['Install', 'Lint & type-check', 'Unit tests', 'Build', 'E2E (Playwright)', 'Accessibility (axe)', 'Deploy to staging', 'Smoke tests'].map((name, i) => ({
    name,
    status: states[i] ?? 'pending',
    durationS: states[i] === 'passed' || states[i] === 'failed' ? [38, 52, 74, 96, 212, 61, 88, 34][i] : null,
  }))

const notStartedTest = (screens: DesignScreen[]): Test => ({
  coverage: 0,
  suites: [
    { name: 'Component unit tests', kind: 'unit', passed: 0, failed: 0, skipped: 0, durationS: 0 },
    { name: 'User flows (Playwright)', kind: 'e2e', passed: 0, failed: 0, skipped: 0, durationS: 0 },
    { name: 'Accessibility (axe-core)', kind: 'a11y', passed: 0, failed: 0, skipped: 0, durationS: 0 },
    { name: 'AAVA Design Lint', kind: 'lint', passed: 0, failed: 0, skipped: 0, durationS: 0 },
  ],
  defects: [],
  quality: Object.fromEntries(screens.filter((s) => s.status === 'built' || s.status === 'signed-off').map((s, i) => [s.id, [0.88, 0.91, 0.86, 0.9][i % 4]])),
})

const notStartedOperate: Operate = { uptime: 0, p95Ms: 0, errorRate: 0, activeUsers: 0, nps: 0, vitals: { lcp: 0, inp: 0, cls: 0 }, usage: [], incidents: [], feedback: [] }

const plannedDeploy = (host: string, provider: string, firstVersion: string): Deploy => ({
  provider,
  environments: [env('Dev', host, null, 'healthy', null), env('QA', host, null, 'healthy', null), env('Staging', host, null, 'healthy', null), env('Production', host, null, 'healthy', null)],
  pipeline: pipeline([]),
  releases: [{ version: firstVersion, date: 'Planned', status: 'planned', notes: ['First release of the MVP scope'] }],
})

// 1 · Customer Portal — live, in Operate ------------------------------------------------
const cpScreens = [
  screen('cp-login', 'Sign in', '/login', 'login', 'signed-off', 'policyholders sign in with email or bank SSO, remember-me and a link to reset the password'),
  screen('cp-signup', 'Register', '/register', 'signup', 'signed-off', 'new policyholders register with policy number, email and a strong password'),
  screen('cp-reset', 'Reset password', '/reset', 'forgot-password', 'signed-off', 'policyholders recover access by email with a one-time link'),
  screen('cp-dashboard', 'Policy overview', '/home', 'dashboard', 'signed-off', 'policy overview with premium paid, open claims, renewal date KPIs, a monthly premium chart and recent claims'),
  screen('cp-notifications', 'Messages', '/messages', 'notifications', 'signed-off', 'claim updates, renewal reminders and document requests in one inbox'),
  screen('cp-settings', 'Profile & preferences', '/profile', 'settings', 'signed-off', 'contact details, paperless documents and notification preferences'),
]

const customerPortal: Project = {
  id: 'customer-portal',
  name: 'Customer Portal',
  code: 'CP',
  description: 'Self-service portal where insurance policyholders view policies, track claims and manage their profile without calling support.',
  domain: 'Insurance · B2C',
  owner: 'Priya Raman',
  team: [
    { name: 'Priya Raman', role: 'Product owner' },
    { name: 'Daniel Okafor', role: 'UX designer' },
    { name: 'Mei Lin', role: 'Frontend lead' },
    { name: 'Arjun Mehta', role: 'QA engineer' },
    { name: 'Sara Lindqvist', role: 'DevOps' },
  ],
  health: 'on-track',
  phaseIndex: 6,
  startDate: 'Aug 4',
  targetDate: 'Nov 28',
  approvals: {
    discover: { by: 'Priya Raman', on: 'Aug 15' },
    define: { by: 'Priya Raman', on: 'Aug 29' },
    design: { by: 'Daniel Okafor', on: 'Sep 12' },
    build: { by: 'Mei Lin', on: 'Oct 3' },
    test: { by: 'Arjun Mehta', on: 'Oct 24' },
    deploy: { by: 'Sara Lindqvist', on: 'Nov 7' },
  },
  discover: {
    problem: '38% of support calls are policyholders asking for claim status or policy documents they could find themselves.',
    marketSize: '$4.2B digital insurance self-service (2026)',
    growth: '+14% CAGR',
    trends: ['Digital-first customers expect claim tracking like parcel tracking', 'Regulators push for paperless policy documents', 'Mobile web overtook app traffic for occasional tasks'],
    competitors: [
      { name: 'SecureLife Online', positioning: 'Full-featured but dated portal', strengths: ['Claim photos upload', 'Live chat'], gaps: ['Not mobile friendly', '6-step sign-in'], threat: 3 },
      { name: 'Allbright MyPolicy', positioning: 'Mobile app first', strengths: ['Push notifications', 'Fast sign-in'], gaps: ['No web portal', 'No document vault'], threat: 4 },
      { name: 'Northstar Direct', positioning: 'Price leader', strengths: ['Instant quotes'], gaps: ['No claim tracking'], threat: 2 },
    ],
    personas: [
      { name: 'Hannah, 34', role: 'Busy parent with home + car cover', goals: ['Check claim status in under a minute', 'Find documents for the bank'], pains: ['Hold queues of 20+ minutes', 'Letters lost in the post'], quote: '“I just want to know where my claim is without calling anyone.”' },
      { name: 'Raj, 58', role: 'Small-business owner, 4 policies', goals: ['One view of every policy', 'Renew without paperwork'], pains: ['Different logins per policy', 'Renewal surprises'], quote: '“Show me everything I pay for in one place.”' },
    ],
  },
  define: {
    vision: 'Policyholders resolve 70% of routine questions themselves, any time, on any device.',
    goals: [
      { objective: 'Shift routine contacts to self-service', kpis: [{ name: 'Support calls about claim status', baseline: '9,400 / mo', target: '< 4,000 / mo' }, { name: 'Self-service resolution rate', baseline: '22%', target: '70%' }] },
      { objective: 'Delight digital customers', kpis: [{ name: 'Portal NPS', baseline: 'n/a', target: '≥ 45' }, { name: 'Monthly active users', baseline: '0', target: '25,000' }] },
    ],
    scopeIn: ['Sign in, registration and password reset', 'Policy overview with KPIs', 'Claim status and messages', 'Profile and paperless preferences'],
    scopeOut: ['New claims submission (phase 2)', 'Payments and premium changes', 'Native mobile apps'],
    epics: [
      {
        id: 'CP-E1', title: 'Secure access', priority: 'must', stories: [
          { id: 'CP-101', title: 'Sign in with email or bank SSO', points: 5, status: 'done', acceptance: ['Given valid credentials, when I sign in, then I land on my policy overview', 'Given 5 failed attempts, then the account is locked for 15 minutes'], screenId: 'cp-login' },
          { id: 'CP-102', title: 'Register with my policy number', points: 5, status: 'done', acceptance: ['Policy number is validated before the account is created'], screenId: 'cp-signup' },
          { id: 'CP-103', title: 'Reset a forgotten password', points: 3, status: 'done', acceptance: ['Reset link expires after 30 minutes'], screenId: 'cp-reset' },
        ],
      },
      {
        id: 'CP-E2', title: 'Policy & claims at a glance', priority: 'must', stories: [
          { id: 'CP-201', title: 'See all my policies and renewal dates', points: 8, status: 'done', acceptance: ['Every active policy shows premium, cover and renewal date'], screenId: 'cp-dashboard' },
          { id: 'CP-202', title: 'Get notified when a claim changes status', points: 5, status: 'done', acceptance: ['A message appears within 5 minutes of a status change'], screenId: 'cp-notifications' },
        ],
      },
      {
        id: 'CP-E3', title: 'Manage my profile', priority: 'should', stories: [
          { id: 'CP-301', title: 'Switch to paperless documents', points: 3, status: 'done', acceptance: ['Preference is saved and confirmed by email'], screenId: 'cp-settings' },
        ],
      },
    ],
    risks: [
      { title: 'Bank SSO provider rate limits at peak', severity: 'medium', mitigation: 'Cache tokens; fall back to email sign-in' },
      { title: 'Legacy policy system latency (2–4 s)', severity: 'high', mitigation: 'Read-through cache refreshed nightly' },
    ],
  },
  design: {
    journey: [
      { stage: 'Notice', action: 'Gets an SMS that the claim moved', emotion: 3 },
      { stage: 'Sign in', action: 'Signs in with bank SSO', emotion: 4 },
      { stage: 'Check', action: 'Opens the claim from Messages', emotion: 5 },
      { stage: 'Act', action: 'Downloads the settlement letter', emotion: 4, pain: 'PDF was slow on 3G — now cached' },
      { stage: 'Leave', action: 'Switches to paperless', emotion: 5 },
    ],
    screens: cpScreens,
    feasibility: { effortWeeks: 9, confidence: 'high', notes: ['All screens map to existing AAVA Play patterns', 'Policy API already exposes the needed read endpoints'] },
    decisions: ['AAVA Play components only — no custom widgets', 'Angular 19 standalone components', 'WCAG 2.2 AA as a hard gate'],
  },
  build: {
    stack: 'angular',
    repo: 'acme-insurance/customer-portal',
    branch: 'main',
    loc: 6840,
    aiShare: 0.82,
    commits: [
      { sha: '9f2c1ab', message: 'feat(messages): group claim updates by policy', author: 'Mei Lin', ago: '3 d' },
      { sha: '41d0e7c', message: 'fix(a11y): label the renewal chart for screen readers', author: 'AAVA Fixer', ago: '5 d' },
      { sha: 'c7a93f2', message: 'chore: export v1.3 screens from Prompt-to-Product', author: 'AAVA Codegen', ago: '1 w' },
    ],
  },
  test: {
    coverage: 0.87,
    suites: [
      { name: 'Component unit tests', kind: 'unit', passed: 412, failed: 0, skipped: 3, durationS: 74 },
      { name: 'User flows (Playwright)', kind: 'e2e', passed: 48, failed: 0, skipped: 1, durationS: 212 },
      { name: 'Accessibility (axe-core)', kind: 'a11y', passed: 6, failed: 0, skipped: 0, durationS: 61 },
      { name: 'Visual regression', kind: 'visual', passed: 36, failed: 0, skipped: 0, durationS: 95 },
      { name: 'AAVA Design Lint', kind: 'lint', passed: 6, failed: 0, skipped: 0, durationS: 12 },
      { name: 'Lighthouse budget', kind: 'performance', passed: 6, failed: 0, skipped: 0, durationS: 140 },
    ],
    defects: [
      { id: 'CP-412', title: 'Renewal chart tooltip clipped on 320px screens', severity: 'low', status: 'resolved', screen: 'Policy overview' },
      { id: 'CP-398', title: 'SSO error message not announced to screen readers', severity: 'high', status: 'resolved', screen: 'Sign in' },
    ],
    quality: { 'cp-login': 0.94, 'cp-signup': 0.92, 'cp-reset': 0.95, 'cp-dashboard': 0.9, 'cp-notifications': 0.91, 'cp-settings': 0.93 },
  },
  deploy: {
    provider: 'Azure Static Web Apps',
    environments: [env('Dev', 'portal.acme-insure.com', '1.4.0-dev.12', 'healthy', '2 h'), env('QA', 'portal.acme-insure.com', '1.4.0-rc.1', 'healthy', '1 d'), env('Staging', 'portal.acme-insure.com', '1.3.2', 'healthy', '6 d'), env('Production', 'portal.acme-insure.com', '1.3.2', 'healthy', '5 d')],
    pipeline: pipeline(['passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'passed']),
    releases: [
      { version: '1.4.0', date: 'Dec 15', status: 'candidate', notes: ['Claim timeline on the overview', 'Messages grouped by policy'] },
      { version: '1.3.2', date: 'Dec 5', status: 'released', notes: ['Fix: SSO errors announced to screen readers', 'Faster PDF downloads'] },
      { version: '1.3.0', date: 'Nov 21', status: 'released', notes: ['Paperless preferences', 'Profile page'] },
      { version: '1.0.0', date: 'Nov 7', status: 'released', notes: ['MVP: sign in, overview, messages'] },
    ],
  },
  operate: {
    uptime: 99.97,
    p95Ms: 640,
    errorRate: 0.21,
    activeUsers: 18_420,
    nps: 47,
    vitals: { lcp: 1.9, inp: 140, cls: 0.03 },
    usage: [11200, 11900, 12400, 12100, 13300, 14100, 14900, 14200, 15600, 16300, 16900, 17400, 17900, 18420],
    incidents: [
      { id: 'INC-221', title: 'Bank SSO timeouts for 12 minutes', severity: 'medium', status: 'resolved', opened: 'Dec 2' },
      { id: 'INC-230', title: 'Elevated 5xx on documents API', severity: 'low', status: 'monitoring', opened: 'Dec 8' },
    ],
    feedback: [
      { quote: 'Finally I can see my claim without waiting on hold.', source: 'In-app survey', sentiment: 'positive' },
      { quote: 'Would love to submit a new claim here too.', source: 'Support ticket', sentiment: 'neutral' },
      { quote: 'Sign-in with my bank failed twice last week.', source: 'App review', sentiment: 'negative' },
    ],
  },
  activity: [
    { ago: '2 h', who: 'Sara Lindqvist', text: 'deployed 1.4.0-dev.12 to Dev', phase: 'deploy' },
    { ago: '1 d', who: 'Monitoring', text: 'opened INC-230 — elevated 5xx on documents API', phase: 'operate' },
    { ago: '3 d', who: 'Priya Raman', text: 'shared the November adoption report with the sponsor', phase: 'operate' },
    { ago: '5 d', who: 'AAVA Fixer', text: 'auto-fixed 1 accessibility gap on Policy overview', phase: 'build' },
  ],
}

// 2 · Ops Console — releasing, in Deploy ------------------------------------------------
const ocScreens = [
  screen('oc-login', 'Sign in', '/login', 'login', 'signed-off', 'dispatchers sign in with company SSO only'),
  screen('oc-dashboard', 'Network dashboard', '/dashboard', 'dashboard', 'signed-off', 'shipments in transit, on-time rate, exceptions and depot throughput KPIs with an hourly volume chart'),
  screen('oc-orders', 'Shipments', '/shipments', 'orders', 'signed-off', 'shipment list with status, carrier, ETA and exception filters'),
  screen('oc-team', 'Dispatch team', '/team', 'team', 'signed-off', 'dispatchers with roles, shifts and invite by email'),
  screen('oc-notifications', 'Exception alerts', '/alerts', 'notifications', 'signed-off', 'delay, damage and customs alerts with acknowledge actions'),
]

const opsConsole: Project = {
  id: 'ops-console',
  name: 'Ops Console',
  code: 'OC',
  description: 'Single console for logistics dispatchers to track shipments, act on exceptions and manage shift teams across 14 depots.',
  domain: 'Logistics · Internal tool',
  owner: 'Marcus Hale',
  team: [
    { name: 'Marcus Hale', role: 'Product owner' },
    { name: 'Lena Fischer', role: 'UX designer' },
    { name: 'Tomás Reyes', role: 'Frontend lead' },
    { name: 'Aisha Bello', role: 'QA engineer' },
    { name: 'Ken Watanabe', role: 'Release manager' },
  ],
  health: 'at-risk',
  phaseIndex: 5,
  startDate: 'Sep 1',
  targetDate: 'Dec 19',
  approvals: {
    discover: { by: 'Marcus Hale', on: 'Sep 10' },
    define: { by: 'Marcus Hale', on: 'Sep 24' },
    design: { by: 'Lena Fischer', on: 'Oct 8' },
    build: { by: 'Tomás Reyes', on: 'Nov 5' },
    test: { by: 'Aisha Bello', on: 'Nov 28' },
  },
  discover: {
    problem: 'Dispatchers juggle 5 legacy tools; exceptions are found on average 3.5 hours late, causing missed delivery windows.',
    marketSize: '$1.1B logistics control-tower software',
    growth: '+11% CAGR',
    trends: ['Control towers replace spreadsheet tracking', 'Real-time carrier APIs are now standard', 'Shift-based teams need role-aware tools'],
    competitors: [
      { name: 'FreightPilot', positioning: 'Enterprise control tower', strengths: ['Carrier integrations'], gaps: ['Six-month rollout', 'Expensive per seat'], threat: 4 },
      { name: 'Spreadsheets + email', positioning: 'Status quo', strengths: ['Everyone knows it'], gaps: ['No alerts', 'No audit trail'], threat: 3 },
    ],
    personas: [
      { name: 'Grace, 41', role: 'Senior dispatcher, night shift', goals: ['See every exception the moment it happens'], pains: ['Switching between 5 tools', 'No hand-over notes'], quote: '“By the time I spot a delay, the truck has already left.”' },
      { name: 'Omar, 36', role: 'Depot manager', goals: ['Balance workload across shifts'], pains: ['No view of team capacity'], quote: '“I need to know who is on and what they are handling.”' },
    ],
  },
  define: {
    vision: 'Every exception is seen and owned within 15 minutes, from one console.',
    goals: [
      { objective: 'Catch exceptions early', kpis: [{ name: 'Time to detect an exception', baseline: '3.5 h', target: '< 15 min' }, { name: 'On-time delivery', baseline: '91%', target: '96%' }] },
      { objective: 'Simplify the dispatcher toolset', kpis: [{ name: 'Tools used per shift', baseline: '5', target: '1' }] },
    ],
    scopeIn: ['SSO sign in', 'Network dashboard', 'Shipment list and filters', 'Exception alerts', 'Team and shift management'],
    scopeOut: ['Route optimisation', 'Customer-facing tracking page', 'Billing'],
    epics: [
      {
        id: 'OC-E1', title: 'Network visibility', priority: 'must', stories: [
          { id: 'OC-101', title: 'See network KPIs in real time', points: 8, status: 'done', acceptance: ['KPIs refresh every 60 seconds'], screenId: 'oc-dashboard' },
          { id: 'OC-102', title: 'Filter shipments by exception type', points: 5, status: 'done', acceptance: ['Filters combine and persist per user'], screenId: 'oc-orders' },
        ],
      },
      {
        id: 'OC-E2', title: 'Exception handling', priority: 'must', stories: [
          { id: 'OC-201', title: 'Acknowledge and assign an alert', points: 5, status: 'done', acceptance: ['Acknowledged alerts show the owner and time'], screenId: 'oc-notifications' },
        ],
      },
      {
        id: 'OC-E3', title: 'Teams & access', priority: 'should', stories: [
          { id: 'OC-301', title: 'Sign in with company SSO', points: 3, status: 'done', acceptance: ['Only users in the Dispatch group can sign in'], screenId: 'oc-login' },
          { id: 'OC-302', title: 'Invite a dispatcher to a shift', points: 3, status: 'done', acceptance: ['Invites expire after 7 days'], screenId: 'oc-team' },
        ],
      },
    ],
    risks: [
      { title: 'Carrier API outages hide exceptions', severity: 'high', mitigation: 'Show data freshness per carrier and alert when stale' },
      { title: 'Night-shift adoption', severity: 'medium', mitigation: 'Train shift leads first; keep the old tool read-only for 2 weeks' },
    ],
  },
  design: {
    journey: [
      { stage: 'Start shift', action: 'Signs in and reads hand-over', emotion: 3 },
      { stage: 'Monitor', action: 'Watches the network dashboard', emotion: 4 },
      { stage: 'React', action: 'Gets a delay alert and acknowledges it', emotion: 4 },
      { stage: 'Resolve', action: 'Finds the shipment and re-books the carrier', emotion: 3, pain: 'Carrier re-booking still happens in the carrier portal' },
      { stage: 'Hand over', action: 'Assigns open alerts to the next shift', emotion: 4 },
    ],
    screens: ocScreens,
    feasibility: { effortWeeks: 10, confidence: 'medium', notes: ['Carrier event stream needs a new webhook gateway', 'Everything else maps to AAVA Play patterns'] },
    decisions: ['Dark mode default for control-room screens', 'Angular 19 + signals for live data', 'Alerts are acknowledged, never deleted (audit)'],
  },
  build: {
    stack: 'angular',
    repo: 'northwind-logistics/ops-console',
    branch: 'release/1.0',
    loc: 5920,
    aiShare: 0.79,
    commits: [
      { sha: 'e41b9d0', message: 'fix(alerts): keep acknowledged alerts in the audit view', author: 'Tomás Reyes', ago: '1 d' },
      { sha: '7c2f5aa', message: 'chore(release): 1.0.0-rc.3', author: 'Ken Watanabe', ago: '2 d' },
    ],
  },
  test: {
    coverage: 0.81,
    suites: [
      { name: 'Component unit tests', kind: 'unit', passed: 338, failed: 0, skipped: 6, durationS: 66 },
      { name: 'User flows (Playwright)', kind: 'e2e', passed: 41, failed: 0, skipped: 2, durationS: 198 },
      { name: 'Accessibility (axe-core)', kind: 'a11y', passed: 5, failed: 0, skipped: 0, durationS: 54 },
      { name: 'AAVA Design Lint', kind: 'lint', passed: 5, failed: 0, skipped: 0, durationS: 10 },
      { name: 'Load test (500 dispatchers)', kind: 'performance', passed: 4, failed: 0, skipped: 0, durationS: 600 },
    ],
    defects: [
      { id: 'OC-233', title: 'Dashboard KPIs stale after laptop sleep', severity: 'medium', status: 'fixing', screen: 'Network dashboard' },
      { id: 'OC-219', title: 'Invite email lands in spam for one tenant', severity: 'low', status: 'open', screen: 'Dispatch team' },
    ],
    quality: { 'oc-login': 0.93, 'oc-dashboard': 0.88, 'oc-orders': 0.9, 'oc-team': 0.89, 'oc-notifications': 0.87 },
  },
  deploy: {
    provider: 'AWS Amplify',
    environments: [env('Dev', 'ops.northwind.io', '1.0.0-rc.4', 'healthy', '3 h'), env('QA', 'ops.northwind.io', '1.0.0-rc.3', 'healthy', '1 d'), env('Staging', 'ops.northwind.io', '1.0.0-rc.3', 'degraded', '1 d'), env('Production', 'ops.northwind.io', null, 'healthy', null)],
    pipeline: pipeline(['passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'running']),
    releases: [
      { version: '1.0.0', date: 'Dec 19', status: 'candidate', notes: ['Network dashboard, shipments, alerts, teams', 'Company SSO'] },
      { version: '1.1.0', date: 'Jan 23', status: 'planned', notes: ['Hand-over notes', 'Carrier re-booking'] },
    ],
  },
  operate: notStartedOperate,
  activity: [
    { ago: '40 min', who: 'Pipeline', text: 'smoke tests running on Staging (1.0.0-rc.3)', phase: 'deploy' },
    { ago: '1 d', who: 'Aisha Bello', text: 'flagged Staging as degraded — KPI refresh lag after sleep', phase: 'deploy' },
    { ago: '2 d', who: 'Ken Watanabe', text: 'cut release candidate 1.0.0-rc.3', phase: 'deploy' },
    { ago: '12 d', who: 'Aisha Bello', text: 'approved the Test gate — all suites green', phase: 'test' },
  ],
}

// 3 · Commerce Admin — in Test ----------------------------------------------------------
const caScreens = [
  screen('ca-dashboard', 'Sales dashboard', '/dashboard', 'dashboard', 'signed-off', 'revenue, orders, average basket and refund rate KPIs with a weekly revenue chart and top products'),
  screen('ca-orders', 'Orders', '/orders', 'orders', 'signed-off', 'order list with status, payment, fulfilment and refund actions'),
  screen('ca-products', 'Product catalog', '/products', 'products', 'signed-off', 'catalog with category filter, stock levels and add-product'),
  screen('ca-team', 'Staff & roles', '/staff', 'team', 'built', 'store staff with roles (owner, manager, packer) and invites'),
  screen('ca-settings', 'Store settings', '/settings', 'settings', 'built', 'store profile, tax settings and email notification preferences'),
]

const commerceAdmin: Project = {
  id: 'commerce-admin',
  name: 'Commerce Admin',
  code: 'CA',
  description: 'Back-office for a direct-to-consumer brand: sales, orders, catalog and staff in one admin, replacing three SaaS tools.',
  domain: 'Retail · D2C e-commerce',
  owner: 'Elena Petrova',
  team: [
    { name: 'Elena Petrova', role: 'Product owner' },
    { name: 'Jamal Wright', role: 'UX designer' },
    { name: 'Chen Wei', role: 'Frontend lead' },
    { name: 'Fatima Zahra', role: 'QA engineer' },
  ],
  health: 'at-risk',
  phaseIndex: 4,
  startDate: 'Sep 22',
  targetDate: 'Jan 16',
  approvals: {
    discover: { by: 'Elena Petrova', on: 'Oct 1' },
    define: { by: 'Elena Petrova', on: 'Oct 15' },
    design: { by: 'Jamal Wright', on: 'Oct 29' },
    build: { by: 'Chen Wei', on: 'Nov 26' },
  },
  discover: {
    problem: 'The ops team spends 11 hours a week copying orders and stock between three SaaS admins that do not talk to each other.',
    marketSize: '$7.9B e-commerce back-office software',
    growth: '+9% CAGR',
    trends: ['Headless commerce needs a custom admin', 'Brands consolidate SaaS spend', 'Staff roles matter as stores add warehouses'],
    competitors: [
      { name: 'ShopDash', positioning: 'All-in-one SaaS admin', strengths: ['App marketplace'], gaps: ['Rigid roles', 'Transaction fees'], threat: 4 },
      { name: 'StockSync', positioning: 'Inventory specialist', strengths: ['Multi-warehouse stock'], gaps: ['No orders or sales view'], threat: 2 },
    ],
    personas: [
      { name: 'Nadia, 29', role: 'E-commerce manager', goals: ['See sales and stock at a glance', 'Refund without three logins'], pains: ['Copying order data', 'Stock out of sync'], quote: '“My Monday is spreadsheets, not selling.”' },
      { name: 'Leo, 45', role: 'Founder', goals: ['Control who can refund'], pains: ['Everyone is an admin'], quote: '“I want staff to do their job — and only their job.”' },
    ],
  },
  define: {
    vision: 'One admin where the team runs the store in minutes, not hours.',
    goals: [
      { objective: 'Remove manual back-office work', kpis: [{ name: 'Manual ops hours / week', baseline: '11 h', target: '< 2 h' }, { name: 'Stock mismatches / month', baseline: '46', target: '< 5' }] },
      { objective: 'Cut SaaS cost', kpis: [{ name: 'Back-office SaaS spend', baseline: '$2,900 / mo', target: '$600 / mo' }] },
    ],
    scopeIn: ['Sales dashboard', 'Orders with refunds', 'Catalog and stock', 'Staff roles', 'Store settings'],
    scopeOut: ['Storefront', 'Marketing automation', 'Multi-currency'],
    epics: [
      {
        id: 'CA-E1', title: 'Run the store', priority: 'must', stories: [
          { id: 'CA-101', title: 'See today’s sales and refunds', points: 8, status: 'done', acceptance: ['KPIs match the payment provider within 0.5%'], screenId: 'ca-dashboard' },
          { id: 'CA-102', title: 'Refund an order in one step', points: 5, status: 'done', acceptance: ['Refunds over $500 need a manager role'], screenId: 'ca-orders' },
          { id: 'CA-103', title: 'Add a product with variants', points: 8, status: 'in-progress', acceptance: ['Up to 3 option types, 100 variants'], screenId: 'ca-products' },
        ],
      },
      {
        id: 'CA-E2', title: 'Team & control', priority: 'should', stories: [
          { id: 'CA-201', title: 'Give staff a role', points: 5, status: 'in-progress', acceptance: ['Packers cannot see revenue'], screenId: 'ca-team' },
          { id: 'CA-202', title: 'Set tax and notification preferences', points: 3, status: 'todo', acceptance: ['Tax changes are audited'], screenId: 'ca-settings' },
        ],
      },
    ],
    risks: [
      { title: 'Payment provider webhooks arrive out of order', severity: 'high', mitigation: 'Idempotent order state machine' },
      { title: 'Role model too coarse for warehouses', severity: 'medium', mitigation: 'Ship 3 roles, collect requests for custom roles' },
    ],
  },
  design: {
    journey: [
      { stage: 'Morning check', action: 'Opens the sales dashboard', emotion: 4 },
      { stage: 'Fulfil', action: 'Filters unfulfilled orders', emotion: 4 },
      { stage: 'Handle refund', action: 'Refunds a damaged order', emotion: 3, pain: 'Needs manager approval over $500' },
      { stage: 'Restock', action: 'Updates stock for a best seller', emotion: 4 },
    ],
    screens: caScreens,
    feasibility: { effortWeeks: 8, confidence: 'medium', notes: ['Variants editor is the riskiest UI', 'Payment provider API supports partial refunds'] },
    decisions: ['React 19 + TanStack Query', 'Roles enforced server-side; UI hides what a role cannot do'],
  },
  build: {
    stack: 'react',
    repo: 'lumen-goods/commerce-admin',
    branch: 'develop',
    loc: 5110,
    aiShare: 0.76,
    commits: [
      { sha: 'b02e6f1', message: 'fix(orders): refund button disabled while processing', author: 'Chen Wei', ago: '6 h' },
      { sha: '58aa0c3', message: 'test(e2e): refund over limit requires manager', author: 'Fatima Zahra', ago: '1 d' },
    ],
  },
  test: {
    coverage: 0.74,
    suites: [
      { name: 'Component unit tests', kind: 'unit', passed: 287, failed: 4, skipped: 9, durationS: 58 },
      { name: 'User flows (Playwright)', kind: 'e2e', passed: 31, failed: 3, skipped: 2, durationS: 176 },
      { name: 'Accessibility (axe-core)', kind: 'a11y', passed: 4, failed: 1, skipped: 0, durationS: 49 },
      { name: 'Visual regression', kind: 'visual', passed: 28, failed: 2, skipped: 0, durationS: 81 },
      { name: 'AAVA Design Lint', kind: 'lint', passed: 5, failed: 0, skipped: 0, durationS: 9 },
    ],
    defects: [
      { id: 'CA-311', title: 'Refund total ignores shipping on partial refunds', severity: 'critical', status: 'fixing', screen: 'Orders' },
      { id: 'CA-307', title: 'Variant table loses focus after delete (keyboard)', severity: 'high', status: 'open', screen: 'Product catalog' },
      { id: 'CA-302', title: 'Packer role can open the revenue chart via URL', severity: 'high', status: 'open', screen: 'Sales dashboard' },
      { id: 'CA-298', title: 'Staff invite badge misaligned in Safari', severity: 'low', status: 'resolved', screen: 'Staff & roles' },
    ],
    quality: { 'ca-dashboard': 0.89, 'ca-orders': 0.84, 'ca-products': 0.82, 'ca-team': 0.88, 'ca-settings': 0.91 },
  },
  deploy: {
    provider: 'Vercel',
    environments: [env('Dev', 'admin.lumengoods.com', '0.9.0-dev.31', 'healthy', '6 h'), env('QA', 'admin.lumengoods.com', '0.9.0-rc.1', 'degraded', '1 d'), env('Staging', 'admin.lumengoods.com', null, 'healthy', null), env('Production', 'admin.lumengoods.com', null, 'healthy', null)],
    pipeline: pipeline(['passed', 'passed', 'failed']),
    releases: [{ version: '1.0.0', date: 'Jan 16', status: 'planned', notes: ['Dashboard, orders, catalog, staff, settings'] }],
  },
  operate: notStartedOperate,
  activity: [
    { ago: '6 h', who: 'Chen Wei', text: 'pushed a fix for the refund button state', phase: 'test' },
    { ago: '1 d', who: 'Fatima Zahra', text: 'logged critical defect CA-311 on partial refunds', phase: 'test' },
    { ago: '1 d', who: 'Pipeline', text: 'unit tests failed on develop (4 failures)', phase: 'test' },
    { ago: '2 w', who: 'Chen Wei', text: 'approved the Build gate — 5 screens exported', phase: 'build' },
  ],
}

// 4 · Mobile Checkout — in Build --------------------------------------------------------
const mcScreens = [
  screen('mc-products', 'Browse groceries', '/shop', 'products', 'signed-off', 'grocery catalog with aisle filter, stock badges and add-to-basket for a mobile grocery app'),
  screen('mc-checkout', 'Checkout', '/checkout', 'checkout', 'built', 'one-page mobile checkout with delivery slot, Apple Pay / card payment and an order summary'),
  screen('mc-orders', 'My orders', '/orders', 'orders', 'designed', 'past grocery orders with status, delivery slot and reorder'),
  screen('mc-signup', 'Create account', '/join', 'signup', 'designed', 'guest-to-account sign up after the first order, with email and password'),
  screen('mc-notifications', 'Delivery updates', '/updates', 'notifications', 'planned', 'driver on the way, substitutions and delivery confirmations'),
]

const mobileCheckout: Project = {
  id: 'mobile-checkout',
  name: 'Mobile Checkout',
  code: 'MC',
  description: 'Faster mobile web checkout for an online grocer: browse, pay and track delivery in under 90 seconds.',
  domain: 'Grocery · Mobile web',
  owner: 'Sofia Alvarez',
  team: [
    { name: 'Sofia Alvarez', role: 'Product owner' },
    { name: 'Ben Carter', role: 'UX designer' },
    { name: 'Ravi Kumar', role: 'Frontend lead' },
    { name: 'Yuki Sato', role: 'QA engineer' },
  ],
  health: 'on-track',
  phaseIndex: 3,
  startDate: 'Oct 20',
  targetDate: 'Feb 6',
  approvals: {
    discover: { by: 'Sofia Alvarez', on: 'Oct 29' },
    define: { by: 'Sofia Alvarez', on: 'Nov 12' },
    design: { by: 'Ben Carter', on: 'Nov 26' },
  },
  discover: {
    problem: '64% of mobile baskets are abandoned at checkout; the current flow takes 4 screens and 3.5 minutes.',
    marketSize: '$310B online grocery (2026)',
    growth: '+18% CAGR',
    trends: ['Wallet payments are now 55% of mobile orders', 'Customers expect delivery slots before paying', 'Guest checkout first, account later'],
    competitors: [
      { name: 'FreshCart', positioning: 'Fastest checkout in market', strengths: ['One-tap reorder', 'Apple Pay'], gaps: ['No slot choice until payment'], threat: 5 },
      { name: 'GreenBasket', positioning: 'Organic premium', strengths: ['Substitution preferences'], gaps: ['Slow, 5-step checkout'], threat: 3 },
    ],
    personas: [
      { name: 'Amara, 31', role: 'Commuter ordering on the train', goals: ['Order in one hand, in under 2 minutes'], pains: ['Typing card details on mobile', 'Slot sold out after paying'], quote: '“If it takes more than a couple of minutes I give up.”' },
      { name: 'George, 67', role: 'Weekly family shop', goals: ['Reorder last week’s basket'], pains: ['Small tap targets'], quote: '“Just give me last week’s shop again.”' },
    ],
  },
  define: {
    vision: 'From basket to booked delivery in under 90 seconds on any phone.',
    goals: [
      { objective: 'Convert more mobile baskets', kpis: [{ name: 'Checkout abandonment', baseline: '64%', target: '< 40%' }, { name: 'Median checkout time', baseline: '3.5 min', target: '< 90 s' }] },
      { objective: 'Grow repeat orders', kpis: [{ name: 'Reorder rate (30 days)', baseline: '21%', target: '35%' }] },
    ],
    scopeIn: ['Browse and basket', 'One-page checkout with slots and wallets', 'Order history and reorder', 'Account after first order', 'Delivery updates'],
    scopeOut: ['Loyalty programme', 'Native app rewrite', 'Marketplace sellers'],
    epics: [
      {
        id: 'MC-E1', title: 'Fast checkout', priority: 'must', stories: [
          { id: 'MC-101', title: 'Pick a delivery slot before paying', points: 5, status: 'done', acceptance: ['Slot is held for 10 minutes'], screenId: 'mc-checkout' },
          { id: 'MC-102', title: 'Pay with Apple Pay or a saved card', points: 8, status: 'in-progress', acceptance: ['Wallet sheet opens in < 1 s'], screenId: 'mc-checkout' },
          { id: 'MC-103', title: 'Add items from any aisle', points: 5, status: 'done', acceptance: ['Out-of-stock items cannot be added'], screenId: 'mc-products' },
        ],
      },
      {
        id: 'MC-E2', title: 'Come back again', priority: 'should', stories: [
          { id: 'MC-201', title: 'Reorder a past basket', points: 5, status: 'todo', acceptance: ['Unavailable items are listed before adding'], screenId: 'mc-orders' },
          { id: 'MC-202', title: 'Create an account after my first order', points: 3, status: 'todo', acceptance: ['Order is attached to the new account'], screenId: 'mc-signup' },
          { id: 'MC-203', title: 'Know when my driver is near', points: 3, status: 'todo', acceptance: ['Update arrives 15 minutes before arrival'], screenId: 'mc-notifications' },
        ],
      },
    ],
    risks: [
      { title: 'Slot service cannot hold slots under peak load', severity: 'high', mitigation: 'Load test at 3× Black Friday volume before Test gate' },
      { title: 'Wallet payments differ per browser', severity: 'medium', mitigation: 'Card form fallback, feature-detected' },
    ],
  },
  design: {
    journey: [
      { stage: 'Browse', action: 'Adds 12 items from two aisles', emotion: 4 },
      { stage: 'Slot', action: 'Picks tomorrow 7–8 am', emotion: 4 },
      { stage: 'Pay', action: 'Pays with Apple Pay', emotion: 5 },
      { stage: 'Wait', action: 'Gets a substitution message', emotion: 2, pain: 'Cannot reject a substitution from the message' },
      { stage: 'Receive', action: 'Driver arrives on time', emotion: 5 },
    ],
    screens: mcScreens,
    feasibility: { effortWeeks: 7, confidence: 'high', notes: ['Slot service needs a hold endpoint (2 days)', 'Checkout maps to the AAVA Play checkout pattern'] },
    decisions: ['Mobile-first; 48px minimum tap targets', 'Vue 3 to match the existing storefront', 'Guest checkout by default'],
  },
  build: {
    stack: 'vue',
    repo: 'harvest-grocer/mobile-checkout',
    branch: 'feature/one-page-checkout',
    loc: 2380,
    aiShare: 0.84,
    commits: [
      { sha: 'a61f3e2', message: 'feat(checkout): hold delivery slot for 10 minutes', author: 'Ravi Kumar', ago: '4 h' },
      { sha: '0d9e4b7', message: 'chore: export Browse groceries v3 from Prompt-to-Product', author: 'AAVA Codegen', ago: '2 d' },
    ],
  },
  test: notStartedTest(mcScreens),
  deploy: plannedDeploy('shop.harvestgrocer.com', 'Netlify', '2.0.0'),
  operate: notStartedOperate,
  activity: [
    { ago: '4 h', who: 'Ravi Kumar', text: 'merged the slot-hold change into the checkout branch', phase: 'build' },
    { ago: '1 d', who: 'AAVA Critic', text: 'scored Checkout 0.86 — 1 gap auto-fixed (focus order)', phase: 'build' },
    { ago: '2 d', who: 'Sofia Alvarez', text: 'signed off Browse groceries at HITL ②', phase: 'build' },
    { ago: '2 w', who: 'Ben Carter', text: 'approved the Design gate — 5 screens planned', phase: 'design' },
  ],
}

// 5 · Partner Onboarding — in Define ----------------------------------------------------
const poScreens = [
  screen('po-signup', 'Partner application', '/apply', 'signup', 'planned', 'B2B partner application with company details, tax ID and contact person'),
  screen('po-login', 'Partner sign in', '/login', 'login', 'planned', 'partners sign in with email and an authenticator code'),
  screen('po-dashboard', 'Onboarding progress', '/progress', 'dashboard', 'planned', 'onboarding checklist progress, documents pending and days to go-live KPIs'),
  screen('po-team', 'Partner users', '/users', 'team', 'planned', 'partner admin invites colleagues and sets their roles'),
  screen('po-settings', 'Company profile', '/company', 'settings', 'planned', 'company profile, payout details and notification preferences'),
]

const partnerOnboarding: Project = {
  id: 'partner-onboarding',
  name: 'Partner Onboarding',
  code: 'PO',
  description: 'Self-serve onboarding for B2B reseller partners: apply, upload documents and go live without email ping-pong.',
  domain: 'SaaS · B2B partners',
  owner: 'Hiroshi Tanaka',
  team: [
    { name: 'Hiroshi Tanaka', role: 'Product owner' },
    { name: 'Clara Novak', role: 'Business analyst' },
    { name: 'Ibrahim Diallo', role: 'UX designer' },
  ],
  health: 'at-risk',
  phaseIndex: 1,
  startDate: 'Nov 24',
  targetDate: 'Mar 27',
  approvals: { discover: { by: 'Hiroshi Tanaka', on: 'Dec 5' } },
  discover: {
    problem: 'Partner onboarding takes 41 days on average, run over email and spreadsheets; 1 in 4 applicants drops out.',
    marketSize: '$2.3B partner relationship management',
    growth: '+12% CAGR',
    trends: ['Partners expect self-serve portals', 'KYB checks can now be automated via APIs', 'Channel revenue share growing for SaaS'],
    competitors: [
      { name: 'PartnerHub', positioning: 'PRM suite', strengths: ['Deal registration', 'Co-marketing'], gaps: ['Onboarding is a form, not a journey'], threat: 3 },
      { name: 'Manual email process', positioning: 'Status quo', strengths: ['Personal touch'], gaps: ['41-day cycle', 'No visibility'], threat: 4 },
    ],
    personas: [
      { name: 'Paulo, 39', role: 'Reseller company owner', goals: ['Start selling within two weeks'], pains: ['Not knowing what is missing', 'Re-sending documents'], quote: '“Tell me exactly what you still need from me.”' },
      { name: 'Clara, 33', role: 'Partner manager (internal)', goals: ['Onboard 3× more partners with the same team'], pains: ['Chasing documents by email'], quote: '“Half my week is reminding people to send PDFs.”' },
    ],
  },
  define: {
    vision: 'A partner can apply on Monday and sell on Friday.',
    goals: [
      { objective: 'Onboard partners faster', kpis: [{ name: 'Days to go-live', baseline: '41', target: '< 10' }, { name: 'Applicant drop-out', baseline: '25%', target: '< 8%' }] },
      { objective: 'Scale the partner team', kpis: [{ name: 'Partners onboarded / manager / month', baseline: '4', target: '12' }] },
    ],
    scopeIn: ['Application form', 'Partner sign in with 2FA', 'Onboarding checklist', 'Partner user management', 'Company profile & payouts'],
    scopeOut: ['Deal registration', 'Commission statements', 'Co-marketing assets'],
    epics: [
      {
        id: 'PO-E1', title: 'Apply & verify', priority: 'must', stories: [
          { id: 'PO-101', title: 'Apply as a partner company', points: 5, status: 'todo', acceptance: ['Tax ID is validated against the registry'], screenId: 'po-signup' },
          { id: 'PO-102', title: 'Track what is still missing', points: 8, status: 'todo', acceptance: ['Each checklist item shows owner and due date'], screenId: 'po-dashboard' },
        ],
      },
      {
        id: 'PO-E2', title: 'Run my partner account', priority: 'should', stories: [
          { id: 'PO-201', title: 'Invite my colleagues', points: 3, status: 'todo', acceptance: ['Partner admin can revoke access'], screenId: 'po-team' },
          { id: 'PO-202', title: 'Add payout details', points: 5, status: 'todo', acceptance: ['Bank details verified before first payout'], screenId: 'po-settings' },
        ],
      },
    ],
    risks: [
      { title: 'KYB vendor contract not signed yet', severity: 'critical', mitigation: 'Legal review booked; manual checks as fallback' },
      { title: 'Payout regulations differ per country', severity: 'high', mitigation: 'Launch in 3 countries first' },
    ],
  },
  design: { journey: [], screens: poScreens, feasibility: { effortWeeks: 9, confidence: 'low', notes: ['Depends on the KYB vendor API', 'Estimate refined after Define gate'] }, decisions: [] },
  build: { stack: 'angular', repo: 'cloudnine/partner-onboarding', branch: 'main', loc: 0, aiShare: 0, commits: [] },
  test: notStartedTest(poScreens),
  deploy: plannedDeploy('partners.cloudnine.app', 'Azure Static Web Apps', '1.0.0'),
  operate: notStartedOperate,
  activity: [
    { ago: '3 h', who: 'Clara Novak', text: 'drafted 4 user stories with acceptance criteria', phase: 'define' },
    { ago: '1 d', who: 'Hiroshi Tanaka', text: 'raised KYB vendor contract as a critical risk', phase: 'define' },
    { ago: '5 d', who: 'Hiroshi Tanaka', text: 'approved the Discover gate — problem validated with 7 partners', phase: 'discover' },
  ],
}

export const SEED_PROJECTS: Project[] = [mobileCheckout, commerceAdmin, opsConsole, customerPortal, partnerOnboarding]

/** A new, empty project that starts at Discover — the user fills it in phase by phase. */
export function blankProject(input: { name: string; description: string; domain: string; owner: string; stack: Build['stack']; targetDate: string }): Project {
  const id = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'}-${Date.now().toString(36)}`
  const code = input.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'NP'
  const host = `${id.split('-')[0]}.example.com`
  return {
    id,
    name: input.name,
    code,
    description: input.description,
    domain: input.domain,
    owner: input.owner,
    team: [{ name: input.owner, role: 'Product owner' }],
    health: 'on-track',
    phaseIndex: 0,
    startDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    targetDate: input.targetDate,
    approvals: {},
    discover: { problem: input.description, marketSize: 'To be sized', growth: '—', trends: [], competitors: [], personas: [] },
    define: { vision: '', goals: [], scopeIn: [], scopeOut: [], epics: [], risks: [] },
    design: { journey: [], screens: [], feasibility: { effortWeeks: 0, confidence: 'low', notes: [] }, decisions: [] },
    build: { stack: input.stack, repo: `your-org/${id.split('-').slice(0, -1).join('-') || 'project'}`, branch: 'main', loc: 0, aiShare: 0, commits: [] },
    test: notStartedTest([]),
    deploy: plannedDeploy(host, 'To be chosen', '1.0.0'),
    operate: notStartedOperate,
    activity: [{ ago: 'just now', who: input.owner, text: 'created the project', phase: 'discover' }],
    custom: true,
  }
}
