/**
 * Domain knowledge for the mock SDLC phase agents. A real backend replaces this with retrieval +
 * an LLM; the mock picks the closest domain pack and adapts it to the user's own words
 * (who the users are, what they manage, what hurts).
 */
import type { Competitor, Goal, JourneyStage, Persona, Priority, Risk } from '@/types/sdlc'

/** Built-in screen patterns a story can be delivered with (see data/scenarios). */
export type Pattern = 'login' | 'signup' | 'forgot-password' | 'dashboard' | 'orders' | 'products' | 'checkout' | 'team' | 'notifications' | 'settings'

export interface StorySeed {
  title: string
  points: number
  acceptance: string[]
  /** Screen that delivers the story. Stories sharing a pattern share a screen. */
  pattern: Pattern
  screen: string
  route: string
  /** What the Studio should build for that screen. */
  brief: string
}

export interface CapabilitySeed {
  epic: string
  priority: Priority
  stories: StorySeed[]
}

export interface Ctx {
  /** Who has the problem, plural ("field technicians"). */
  audience: string
  /** What the product manages ("work orders"). */
  object: string
  product: string
}

export interface DomainPack {
  id: string
  label: string
  match: string[]
  audience: string
  object: string
  pain: (c: Ctx) => string
  impact: string
  outcome: (c: Ctx) => string
  marketSize: string
  growth: string
  trends: string[]
  competitors: Competitor[]
  personas: (c: Ctx) => Persona[]
  goals: (c: Ctx) => Goal[]
  scopeOut: string[]
  capabilities: (c: Ctx) => CapabilitySeed[]
  risks: Risk[]
  journey: (c: Ctx) => JourneyStage[]
  provider: string
}

const auth = (c: Ctx, sso = 'company SSO'): CapabilitySeed => ({
  epic: 'Secure access',
  priority: 'must',
  stories: [
    {
      title: `Sign in with email or ${sso}`,
      points: 3,
      acceptance: ['Wrong password shows an inline error and keeps the email', `${sso} redirects back to the last page`, 'Locked after 5 failed attempts with a reset link'],
      pattern: 'login',
      screen: 'Sign in',
      route: '/login',
      brief: `${c.audience} sign in with email or ${sso}, remember me and a reset-password link`,
    },
    {
      title: 'Reset a forgotten password',
      points: 2,
      acceptance: ['Reset link expires after 30 minutes', 'Same message whether or not the email exists'],
      pattern: 'forgot-password',
      screen: 'Reset password',
      route: '/reset',
      brief: `${c.audience} recover access with a one-time email link`,
    },
  ],
})

const notify = (c: Ctx, what: string): StorySeed => ({
  title: `Get notified about ${what}`,
  points: 3,
  acceptance: ['Unread items are highlighted and counted', 'Mark all as read', 'Each alert links to the item it is about'],
  pattern: 'notifications',
  screen: 'Notifications',
  route: '/notifications',
  brief: `${what} for ${c.audience} in one inbox with unread state and mark-all-read`,
})

const profile = (c: Ctx): StorySeed => ({
  title: 'Manage profile and notification preferences',
  points: 2,
  acceptance: ['Changes save with a confirmation', 'Email / SMS / push toggles per alert type'],
  pattern: 'settings',
  screen: 'Profile & preferences',
  route: '/settings',
  brief: `profile, contact details and notification preferences for ${c.audience}`,
})

// --------------------------------------------------------------------------------
const healthcare: DomainPack = {
  id: 'healthcare',
  label: 'Healthcare · patient access',
  match: ['patient', 'clinic', 'doctor', 'hospital', 'appointment', 'health', 'care', 'pharmacy', 'nurse', 'medical', 'therapy'],
  audience: 'patients',
  object: 'appointments',
  pain: (c) => `${c.audience} wait on the phone to book or move ${c.object} and get no reminders, so slots are missed`,
  impact: 'No-shows run at 18–23% and front-desk staff spend about 40% of their time on the phone',
  outcome: (c) => `book, move and prepare for ${c.object} in under two minutes`,
  marketSize: '$4.6B patient-engagement software (2026)',
  growth: '+16% CAGR',
  trends: ['Patients expect self-scheduling like any consumer app', 'Payers reward lower no-show and readmission rates', 'Interoperability mandates (FHIR APIs) make EHR data reachable', 'Text reminders cut no-shows by about a third'],
  competitors: [
    { name: 'Zocdoc', positioning: 'Marketplace for finding and booking doctors', strengths: ['Large patient traffic', 'Insurance filtering'], gaps: ['Per-booking fees', 'Weak post-booking experience'], threat: 4 },
    { name: 'Epic MyChart', positioning: 'Patient portal bundled with the EHR', strengths: ['Deep EHR integration', 'Records & results'], gaps: ['Complex UX', 'Only for Epic customers'], threat: 3 },
    { name: 'Phone & front desk (status quo)', positioning: 'Call to book, paper forms on arrival', strengths: ['Familiar', 'Human touch'], gaps: ['Business hours only', 'No reminders, high no-shows'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Amara, 36', role: `Working parent (${c.audience})`, goals: ['Book outside office hours', 'Get reminders for the whole family'], pains: ['On hold for 15 minutes', 'Forgets which documents to bring'], quote: 'I only have time to book at 10 pm.' },
    { name: 'Dr. Lucas Meyer', role: 'Clinic lead physician', goals: ['Fewer gaps in the schedule', 'Patients arrive prepared'], pains: ['Empty slots from no-shows', 'Missing intake forms'], quote: 'Every no-show is an hour someone else needed.' },
    { name: 'Rosa Jimenez', role: 'Front-desk coordinator', goals: ['Fewer phone calls', 'One view of today’s schedule'], pains: ['Phone never stops', 'Re-typing details into the EHR'], quote: 'Half my day is “can I move my appointment?”.' },
  ],
  goals: (c) => [
    { objective: `Make booking ${c.object} effortless`, kpis: [{ name: 'Online booking share', baseline: '12%', target: '60%' }, { name: 'Time to book', baseline: '9 min', target: '< 2 min' }] },
    { objective: 'Cut no-shows', kpis: [{ name: 'No-show rate', baseline: '21%', target: '< 10%' }, { name: 'Front-desk calls / day', baseline: '140', target: '70' }] },
  ],
  scopeOut: ['Video consultations', 'Billing and claims', 'Clinical records editing'],
  capabilities: (c) => [
    auth(c, 'NHS / patient ID'),
    {
      epic: `Book and manage ${c.object}`,
      priority: 'must',
      stories: [
        { title: 'Find a clinician by specialty, location and availability', points: 5, acceptance: ['Filter by specialty and distance', 'Shows next available slot', 'Accessible at 200% zoom'], pattern: 'products', screen: 'Find a clinician', route: '/clinicians', brief: 'clinician directory with specialty, location and next-available filters, shown as cards' },
        { title: 'Book a slot and confirm details', points: 5, acceptance: ['Slot is held for 5 minutes', 'Confirmation by email and SMS', 'Insurance details are optional'], pattern: 'checkout', screen: 'Book appointment', route: '/book', brief: 'booking confirmation: slot summary, patient details, insurance and confirm button' },
        { title: `See, move or cancel my ${c.object}`, points: 3, acceptance: ['Upcoming and past tabs', 'Reschedule in two taps', 'Cancellation frees the slot instantly'], pattern: 'orders', screen: 'My appointments', route: '/appointments', brief: `${c.object} list with status, clinician, date and reschedule / cancel actions` },
      ],
    },
    { epic: 'Reminders and preparation', priority: 'should', stories: [notify(c, 'appointment reminders and intake-form requests'), profile(c)] },
    {
      epic: 'Clinic schedule overview',
      priority: 'could',
      stories: [{ title: 'See today’s utilisation and no-shows', points: 5, acceptance: ['KPIs for booked, free and no-show slots', 'Trend chart for 30 days'], pattern: 'dashboard', screen: 'Clinic dashboard', route: '/clinic', brief: 'clinic dashboard with booked, free and no-show KPIs and a 30-day utilisation chart' }],
    },
  ],
  risks: [
    { title: 'EHR integration takes longer than planned', severity: 'high', mitigation: 'Start with a read-only FHIR slot feed; write-back in phase 2' },
    { title: 'Health-data privacy (HIPAA / GDPR)', severity: 'critical', mitigation: 'No clinical data in notifications; DPIA before launch' },
    { title: 'Older patients avoid self-service', severity: 'medium', mitigation: 'Keep phone booking; large-type, WCAG AA design' },
  ],
  journey: (c) => [
    { stage: 'Need care', action: 'Realises they need an appointment', emotion: 2, pain: 'Dreads calling' },
    { stage: 'Find', action: 'Searches by specialty and availability', emotion: 3 },
    { stage: 'Book', action: 'Picks a slot and confirms', emotion: 4 },
    { stage: 'Prepare', action: 'Gets a reminder and completes the intake form', emotion: 4 },
    { stage: 'Visit', action: `Arrives on time; reschedules future ${c.object} online`, emotion: 5 },
  ],
  provider: 'Azure Static Web Apps',
}

const fintech: DomainPack = {
  id: 'fintech',
  label: 'Financial services',
  match: ['bank', 'payment', 'loan', 'invest', 'wallet', 'finance', 'invoice', 'expense', 'accounting', 'credit', 'budget', 'card'],
  audience: 'small-business owners',
  object: 'invoices',
  pain: (c) => `${c.audience} chase ${c.object} by email and spreadsheet, and only find out about cash shortfalls when it is too late`,
  impact: 'Average invoice paid 23 days late; 4–6 hours a week lost to reconciliation',
  outcome: (c) => `send, track and get paid for ${c.object} without leaving one place`,
  marketSize: '$12.1B SMB finance software (2026)',
  growth: '+11% CAGR',
  trends: ['Embedded payments inside business tools', 'Open-banking APIs for real-time balances', 'E-invoicing mandates rolling out across the EU', 'AI categorisation replaces manual bookkeeping'],
  competitors: [
    { name: 'QuickBooks', positioning: 'Accounting suite for small businesses', strengths: ['Accountant ecosystem', 'Full ledger'], gaps: ['Heavy for non-accountants', 'Weak collections workflow'], threat: 4 },
    { name: 'Stripe Invoicing', positioning: 'Developer-first invoicing and payments', strengths: ['Great payments', 'APIs'], gaps: ['Needs technical setup', 'Thin reporting for owners'], threat: 3 },
    { name: 'Spreadsheets + email (status quo)', positioning: 'Manual tracking', strengths: ['Free', 'Flexible'], gaps: ['No reminders', 'Error-prone'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Nadia Haddad', role: `Owner, design studio (${c.audience})`, goals: ['Get paid on time', 'Know cash position at a glance'], pains: ['Awkward payment chasers', 'Month-end surprises'], quote: 'I’m a designer, not a debt collector.' },
    { name: 'Tom Becker', role: 'Part-time bookkeeper', goals: ['Reconcile in minutes', 'Clean export for the accountant'], pains: ['Matching payments by hand', 'Missing receipts'], quote: 'Friday afternoons disappear into bank statements.' },
  ],
  goals: (c) => [
    { objective: 'Get paid faster', kpis: [{ name: 'Days sales outstanding', baseline: '41', target: '25' }, { name: `${c.object} paid on time`, baseline: '58%', target: '85%' }] },
    { objective: 'Remove admin work', kpis: [{ name: 'Reconciliation time / week', baseline: '5 h', target: '1 h' }] },
  ],
  scopeOut: ['Payroll', 'Tax filing', 'Lending products'],
  capabilities: (c) => [
    auth(c, 'bank SSO'),
    {
      epic: `Create and send ${c.object}`,
      priority: 'must',
      stories: [
        { title: `Track every ${c.object.replace(/s$/, '')} and its status`, points: 5, acceptance: ['Status: draft, sent, overdue, paid', 'Filter by client and date', 'Export CSV'], pattern: 'orders', screen: c.object[0]!.toUpperCase() + c.object.slice(1), route: `/${c.object.replace(/\s+/g, '-')}`, brief: `${c.object} table with client, amount, due date, status and overdue filter` },
        { title: 'Clients pay online by card or bank transfer', points: 5, acceptance: ['Card and instant bank payment', 'Receipt emailed automatically', 'Partial payments supported'], pattern: 'checkout', screen: 'Pay invoice', route: '/pay', brief: 'invoice payment page with amount, card or bank transfer and pay button' },
      ],
    },
    {
      epic: 'Cash visibility',
      priority: 'should',
      stories: [{ title: 'See cash in, cash out and overdue at a glance', points: 5, acceptance: ['KPIs for balance, receivables and overdue', '90-day cash-flow chart'], pattern: 'dashboard', screen: 'Cash dashboard', route: '/dashboard', brief: 'cash dashboard with balance, receivables and overdue KPIs and a 90-day revenue chart' }],
    },
    { epic: 'Reminders', priority: 'should', stories: [notify(c, 'overdue invoices and received payments'), profile(c)] },
  ],
  risks: [
    { title: 'PCI-DSS scope for card data', severity: 'critical', mitigation: 'Use hosted payment fields; card data never touches our servers' },
    { title: 'Bank-feed reliability', severity: 'medium', mitigation: 'Two aggregator providers with failover' },
    { title: 'Low trust from first-time users', severity: 'medium', mitigation: 'Bank-grade security messaging; SOC 2 roadmap' },
  ],
  journey: (c) => [
    { stage: 'Work done', action: `Needs to bill a client`, emotion: 3 },
    { stage: 'Invoice', action: `Creates and sends ${c.object} in a minute`, emotion: 4 },
    { stage: 'Wait', action: 'Wonders whether the client has paid', emotion: 2, pain: 'Chasing feels awkward' },
    { stage: 'Get paid', action: 'Client pays online; reminder sent automatically', emotion: 5 },
    { stage: 'Reconcile', action: 'Payment matched to the invoice', emotion: 4 },
  ],
  provider: 'AWS Amplify',
}

const retail: DomainPack = {
  id: 'retail',
  label: 'Retail & e-commerce',
  match: ['shop', 'store', 'retail', 'cart', 'ecommerce', 'e-commerce', 'grocery', 'merchant', 'catalog', 'buyer', 'customers buy', 'marketplace'],
  audience: 'shoppers',
  object: 'orders',
  pain: (c) => `${c.audience} abandon the purchase because finding products and checking out takes too many steps on mobile`,
  impact: 'Mobile cart abandonment around 70%; checkout takes 3–4 minutes',
  outcome: (c) => `find what they need and complete ${c.object} in under 90 seconds`,
  marketSize: '$6.3T global e-commerce (2026)',
  growth: '+9% CAGR',
  trends: ['Over 70% of traffic is mobile', 'Wallet payments (Apple Pay, Google Pay) beat card forms', 'Same-day delivery is the new baseline', 'Personalised search replaces category browsing'],
  competitors: [
    { name: 'Shopify storefronts', positioning: 'Turnkey store with app ecosystem', strengths: ['Fast setup', 'Shop Pay'], gaps: ['Generic UX', 'App sprawl'], threat: 4 },
    { name: 'Amazon', positioning: 'Everything store, one-click buy', strengths: ['Trust', 'Prime delivery'], gaps: ['No brand relationship', 'Margin pressure'], threat: 5 },
    { name: 'Legacy web store (status quo)', positioning: 'Desktop-first site', strengths: ['Owned channel'], gaps: ['Slow on mobile', 'Long checkout'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Jess Park', role: `Busy professional (${c.audience})`, goals: ['Re-order favourites fast', 'Know when delivery arrives'], pains: ['Typing card details on a phone', 'Vague delivery windows'], quote: 'If checkout needs a laptop, I’ll buy it elsewhere.' },
    { name: 'Omar Siddiqui', role: 'Store manager', goals: ['Fewer abandoned carts', 'Accurate stock'], pains: ['Customers call about order status'], quote: 'Half our calls are “where is my order?”.' },
  ],
  goals: (c) => [
    { objective: 'Convert more mobile visitors', kpis: [{ name: 'Mobile conversion', baseline: '1.4%', target: '2.5%' }, { name: 'Checkout time', baseline: '3m 40s', target: '< 90 s' }] },
    { objective: `Make ${c.object} self-service`, kpis: [{ name: '“Where is my order” calls', baseline: '900 / wk', target: '300 / wk' }] },
  ],
  scopeOut: ['Marketplace for third-party sellers', 'Loyalty programme', 'Native apps'],
  capabilities: (c) => [
    auth(c, 'Google / Apple'),
    {
      epic: 'Browse and buy',
      priority: 'must',
      stories: [
        { title: 'Browse the catalog with filters and stock badges', points: 5, acceptance: ['Filter by category and price', 'Out-of-stock clearly marked', 'Add to basket from the list'], pattern: 'products', screen: 'Catalog', route: '/shop', brief: 'product catalog with category filter, stock badges and add-to-basket' },
        { title: 'One-page checkout with wallet payments', points: 8, acceptance: ['Apple Pay / Google Pay and card', 'Delivery slot picker', 'Errors inline, basket kept'], pattern: 'checkout', screen: 'Checkout', route: '/checkout', brief: 'one-page checkout with delivery slot, wallet or card payment and order summary' },
      ],
    },
    {
      epic: 'After purchase',
      priority: 'should',
      stories: [
        { title: `Track ${c.object} and re-order`, points: 3, acceptance: ['Live status per order', 'Re-order in one tap'], pattern: 'orders', screen: 'My orders', route: '/orders', brief: `${c.object} history with status, delivery date and re-order` },
        notify(c, 'delivery updates'),
      ],
    },
    { epic: 'Account', priority: 'could', stories: [{ title: 'Create an account after the first order', points: 3, acceptance: ['Guest checkout converts to an account', 'Password rules shown upfront'], pattern: 'signup', screen: 'Create account', route: '/register', brief: 'guest-to-account sign up with email and password' }, profile(c)] },
  ],
  risks: [
    { title: 'Payment provider certification delays launch', severity: 'high', mitigation: 'Start certification in Define; card fallback ready' },
    { title: 'Stock data out of sync', severity: 'medium', mitigation: 'Inventory webhook + 5-minute reconciliation job' },
    { title: 'Peak-season traffic', severity: 'medium', mitigation: 'Load test at 5× normal traffic before release' },
  ],
  journey: (c) => [
    { stage: 'Discover', action: 'Arrives from a promo link on mobile', emotion: 3 },
    { stage: 'Browse', action: 'Filters the catalog and adds items', emotion: 4 },
    { stage: 'Checkout', action: 'Pays with a wallet in one page', emotion: 4, pain: 'Today: 4 pages and a card form' },
    { stage: 'Wait', action: 'Gets delivery updates', emotion: 4 },
    { stage: 'Re-order', action: `Re-orders from past ${c.object}`, emotion: 5 },
  ],
  provider: 'Vercel',
}

const logistics: DomainPack = {
  id: 'logistics',
  label: 'Logistics & operations',
  match: ['shipment', 'delivery', 'fleet', 'warehouse', 'logistics', 'driver', 'dispatch', 'freight', 'route', 'parcel', 'supply chain'],
  audience: 'dispatchers',
  object: 'shipments',
  pain: (c) => `${c.audience} track ${c.object} across phone calls, emails and three different systems, so exceptions are found late`,
  impact: 'On-time rate stuck at 89%; exceptions take 3+ hours to detect',
  outcome: (c) => `see every ${c.object.replace(/s$/, '')} and act on exceptions from one console`,
  marketSize: '$18.4B logistics software (2026)',
  growth: '+12% CAGR',
  trends: ['Real-time visibility expected by shippers', 'Telematics data is now cheap', 'Exception-first operations replace list-watching', 'Driver shortages push automation'],
  competitors: [
    { name: 'project44', positioning: 'Real-time visibility platform', strengths: ['Carrier network', 'ETA predictions'], gaps: ['Expensive', 'Not built for depot teams'], threat: 4 },
    { name: 'Oracle TMS', positioning: 'Enterprise transport management', strengths: ['Planning depth'], gaps: ['Complex, slow to change'], threat: 3 },
    { name: 'Spreadsheets + phone (status quo)', positioning: 'Manual coordination', strengths: ['Flexible'], gaps: ['Late exceptions', 'No history'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Marta Kowalski', role: `Shift lead (${c.audience})`, goals: ['Spot delays early', 'Hand over cleanly'], pains: ['Three systems open', 'Learns about delays from customers'], quote: 'By the time I hear about a delay, it’s already a complaint.' },
    { name: 'Kwame Asante', role: 'Depot manager', goals: ['Higher on-time rate', 'Balanced workload'], pains: ['No live view of depots'], quote: 'I need one screen, not five.' },
  ],
  goals: (c) => [
    { objective: 'Catch exceptions early', kpis: [{ name: 'Exception detection time', baseline: '3 h', target: '< 15 min' }, { name: 'On-time rate', baseline: '89%', target: '95%' }] },
    { objective: 'Reduce coordination effort', kpis: [{ name: `Calls per 100 ${c.object}`, baseline: '22', target: '8' }] },
  ],
  scopeOut: ['Route optimisation', 'Driver mobile app', 'Billing'],
  capabilities: (c) => [
    auth(c),
    {
      epic: 'Live operations',
      priority: 'must',
      stories: [
        { title: 'Network dashboard with on-time and exception KPIs', points: 5, acceptance: ['KPIs refresh every minute', 'Hourly volume chart', 'Drill into a depot'], pattern: 'dashboard', screen: 'Network dashboard', route: '/dashboard', brief: 'operations dashboard with in-transit, on-time rate and exception KPIs and an hourly volume chart' },
        { title: `Search and filter ${c.object}`, points: 5, acceptance: ['Filter by status, carrier and ETA', 'Exception rows highlighted'], pattern: 'orders', screen: c.object[0]!.toUpperCase() + c.object.slice(1), route: '/shipments', brief: `${c.object} list with status, carrier, ETA and exception filters` },
      ],
    },
    { epic: 'Exceptions', priority: 'must', stories: [notify(c, 'delay, damage and customs exceptions')] },
    { epic: 'Team', priority: 'should', stories: [{ title: 'Manage dispatch team and shifts', points: 3, acceptance: ['Invite by email', 'Roles: dispatcher, lead, viewer'], pattern: 'team', screen: 'Team', route: '/team', brief: 'dispatch team with roles, shifts and invite by email' }] },
  ],
  risks: [
    { title: 'Carrier data quality varies', severity: 'high', mitigation: 'Data-quality score per carrier; manual override' },
    { title: 'Change resistance on the floor', severity: 'medium', mitigation: 'Pilot with one depot; shift-lead champions' },
  ],
  journey: () => [
    { stage: 'Start shift', action: 'Reads hand-over notes', emotion: 3 },
    { stage: 'Monitor', action: 'Watches the network dashboard', emotion: 4 },
    { stage: 'Exception', action: 'Gets an alert for a delayed load', emotion: 2, pain: 'Today found via a customer call' },
    { stage: 'Act', action: 'Re-assigns and informs the customer', emotion: 4 },
    { stage: 'Hand over', action: 'Leaves notes for the next shift', emotion: 4 },
  ],
  provider: 'AWS Amplify',
}

const education: DomainPack = {
  id: 'education',
  label: 'Education & learning',
  match: ['student', 'course', 'school', 'learning', 'teacher', 'university', 'training', 'class', 'lesson', 'tutor', 'exam'],
  audience: 'students',
  object: 'courses',
  pain: (c) => `${c.audience} lose track of ${c.object}, deadlines and feedback spread across email, LMS and chat groups`,
  impact: '1 in 4 assignments submitted late; teachers answer the same questions repeatedly',
  outcome: (c) => `see every deadline, ${c.object.replace(/s$/, '')} and piece of feedback in one place`,
  marketSize: '$28B learning-management systems (2026)',
  growth: '+14% CAGR',
  trends: ['Mobile-first learning', 'AI tutors and feedback', 'Skills-based micro-credentials', 'Analytics to spot at-risk learners'],
  competitors: [
    { name: 'Canvas', positioning: 'Institution-wide LMS', strengths: ['Feature depth', 'Integrations'], gaps: ['Cluttered for students', 'Weak mobile'], threat: 4 },
    { name: 'Google Classroom', positioning: 'Free, simple classroom tool', strengths: ['Free', 'Familiar'], gaps: ['Limited analytics', 'K-12 focus'], threat: 3 },
    { name: 'Email + chat groups (status quo)', positioning: 'Informal coordination', strengths: ['Instant'], gaps: ['Nothing is findable later'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Leah Okonkwo', role: `Second-year undergraduate (${c.audience})`, goals: ['Never miss a deadline', 'Quick feedback'], pains: ['Five places to check', 'Late announcements'], quote: 'I found out about the deadline from a group chat.' },
    { name: 'Prof. Daniel Ruiz', role: 'Course lead', goals: ['Spot struggling students', 'Fewer repeated questions'], pains: ['Same email 40 times'], quote: 'I want to help the ones who are quietly falling behind.' },
  ],
  goals: () => [
    { objective: 'Keep learners on track', kpis: [{ name: 'Late submissions', baseline: '24%', target: '10%' }, { name: 'Weekly active students', baseline: '41%', target: '75%' }] },
    { objective: 'Save teaching time', kpis: [{ name: 'Repeated questions / week', baseline: '60', target: '15' }] },
  ],
  scopeOut: ['Video hosting', 'Proctoring', 'Grade-book integration with SIS'],
  capabilities: (c) => [
    auth(c, 'university SSO'),
    {
      epic: `My ${c.object}`,
      priority: 'must',
      stories: [
        { title: 'See progress, deadlines and grades at a glance', points: 5, acceptance: ['Upcoming deadlines first', 'Progress per course', 'Chart of weekly activity'], pattern: 'dashboard', screen: 'My learning', route: '/home', brief: 'learner dashboard with progress, upcoming deadlines and grade KPIs and a weekly activity chart' },
        { title: `Browse and enrol in ${c.object}`, points: 3, acceptance: ['Filter by subject and level', 'Seats left shown'], pattern: 'products', screen: 'Course catalog', route: '/courses', brief: `${c.object} catalog with subject and level filters, shown as cards` },
        { title: 'Track assignments and submissions', points: 5, acceptance: ['Status: due, submitted, graded', 'Late items highlighted'], pattern: 'orders', screen: 'Assignments', route: '/assignments', brief: 'assignments table with course, due date, status and grade' },
      ],
    },
    { epic: 'Stay informed', priority: 'should', stories: [notify(c, 'announcements, deadlines and feedback'), profile(c)] },
  ],
  risks: [
    { title: 'Student data protection (FERPA / GDPR)', severity: 'high', mitigation: 'Data minimisation; role-based access for staff' },
    { title: 'Low adoption by staff', severity: 'medium', mitigation: 'Import from existing LMS; champions per faculty' },
  ],
  journey: (c) => [
    { stage: 'Term starts', action: `Enrols in ${c.object}`, emotion: 4 },
    { stage: 'Weekly', action: 'Checks what is due', emotion: 3, pain: 'Today: five places to look' },
    { stage: 'Submit', action: 'Uploads an assignment', emotion: 3 },
    { stage: 'Feedback', action: 'Gets a grade and comments', emotion: 4 },
    { stage: 'Exams', action: 'Reviews progress before exams', emotion: 4 },
  ],
  provider: 'Netlify',
}

const hr: DomainPack = {
  id: 'hr',
  label: 'HR & people operations',
  match: ['employee', 'hiring', 'recruit', 'onboarding', 'payroll', ' hr', 'leave', 'talent', 'staff', 'candidate', 'workforce', 'timesheet'],
  audience: 'new employees',
  object: 'onboarding tasks',
  pain: (c) => `${c.audience} spend their first week chasing accounts, forms and equipment, while HR tracks ${c.object} in spreadsheets`,
  impact: 'Time-to-productivity is 6–8 weeks; 20% of new hires leave within 90 days',
  outcome: (c) => `complete ${c.object} before day one and be productive in week one`,
  marketSize: '$9.8B HR-tech for employee experience (2026)',
  growth: '+10% CAGR',
  trends: ['Hybrid onboarding is the default', 'Employee-experience platforms replace HR portals', 'Automated provisioning via identity platforms', 'Retention focus after high turnover'],
  competitors: [
    { name: 'Workday', positioning: 'Enterprise HCM suite', strengths: ['System of record', 'Global payroll'], gaps: ['Clunky employee UX', 'Slow to configure'], threat: 4 },
    { name: 'BambooHR', positioning: 'SMB HR platform', strengths: ['Easy to use', 'Onboarding checklists'], gaps: ['Limited workflows', 'Few integrations'], threat: 3 },
    { name: 'Email + spreadsheets (status quo)', positioning: 'Manual HR coordination', strengths: ['Flexible'], gaps: ['Things fall through cracks'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Sam Rivera', role: `Software engineer (${c.audience})`, goals: ['Be set up on day one', 'Know who to ask'], pains: ['No laptop on day one', 'Forms sent three times'], quote: 'My first week was mostly waiting for access.' },
    { name: 'Hannah Schulz', role: 'People partner', goals: ['See onboarding status per hire', 'Less chasing'], pains: ['Spreadsheet trackers', 'Managers forget tasks'], quote: 'I spend Mondays chasing checklists.' },
  ],
  goals: () => [
    { objective: 'Faster time to productivity', kpis: [{ name: 'Time to first contribution', baseline: '6 wks', target: '2 wks' }, { name: 'Day-one readiness', baseline: '55%', target: '95%' }] },
    { objective: 'Retain new hires', kpis: [{ name: '90-day attrition', baseline: '20%', target: '10%' }] },
  ],
  scopeOut: ['Payroll', 'Performance reviews', 'Recruiting ATS'],
  capabilities: (c) => [
    auth(c),
    {
      epic: 'Pre-boarding',
      priority: 'must',
      stories: [
        { title: 'Set up account before day one', points: 3, acceptance: ['Invite link valid 14 days', 'Personal details captured once'], pattern: 'signup', screen: 'Welcome & set up', route: '/welcome', brief: 'new hire account setup with personal details and password' },
        { title: `See my ${c.object} and progress`, points: 5, acceptance: ['Tasks grouped by week', 'Progress KPI', 'Overdue highlighted'], pattern: 'dashboard', screen: 'My onboarding', route: '/home', brief: `onboarding dashboard with progress, ${c.object} due and completed KPIs and a weekly chart` },
      ],
    },
    {
      epic: 'HR tracking',
      priority: 'must',
      stories: [
        { title: 'Track every new hire’s status', points: 5, acceptance: ['Filter by start date and team', 'Blocked items flagged'], pattern: 'orders', screen: 'New hires', route: '/hires', brief: 'new-hire tracker table with start date, team, manager, progress and status' },
        { title: 'Manage buddies and managers', points: 3, acceptance: ['Assign buddy and manager', 'Roles and permissions'], pattern: 'team', screen: 'People', route: '/people', brief: 'people list with roles, buddy assignment and invite' },
      ],
    },
    { epic: 'Nudges', priority: 'should', stories: [notify(c, 'tasks due, welcome messages and approvals')] },
  ],
  risks: [
    { title: 'Identity-provider integration effort', severity: 'high', mitigation: 'SCIM provisioning via existing IdP; manual fallback' },
    { title: 'Managers don’t complete their tasks', severity: 'medium', mitigation: 'Nudges + manager view; HR escalation after 48 h' },
  ],
  journey: () => [
    { stage: 'Offer signed', action: 'Receives the welcome invite', emotion: 4 },
    { stage: 'Pre-boarding', action: 'Completes forms before day one', emotion: 4 },
    { stage: 'Day one', action: 'Laptop and access are ready', emotion: 5, pain: 'Today: waiting for access' },
    { stage: 'Week one', action: 'Works through the checklist with a buddy', emotion: 4 },
    { stage: '90 days', action: 'Check-in with manager', emotion: 4 },
  ],
  provider: 'Azure Static Web Apps',
}

const fieldService: DomainPack = {
  id: 'field-service',
  label: 'Field service',
  match: ['technician', 'field', 'maintenance', 'repair', 'work order', 'site visit', 'installer', 'engineer on site', 'service visit', 'inspection'],
  audience: 'field technicians',
  object: 'work orders',
  pain: (c) => `${c.audience} get ${c.object} by phone and paper, arrive without the right parts or history, and re-type reports at night`,
  impact: 'First-time fix rate 71%; 45 minutes a day of admin per technician',
  outcome: (c) => `receive, complete and report ${c.object} on site from one mobile app`,
  marketSize: '$5.1B field-service management (2026)',
  growth: '+13% CAGR',
  trends: ['Mobile-first field tools', 'Predictive maintenance from IoT data', 'Customers expect live technician ETAs', 'Technician shortages push productivity tools'],
  competitors: [
    { name: 'Salesforce Field Service', positioning: 'CRM-native field service', strengths: ['Scheduling engine', 'CRM data'], gaps: ['Costly', 'Heavy for small teams'], threat: 4 },
    { name: 'ServiceTitan', positioning: 'All-in-one for trades businesses', strengths: ['Trades focus', 'Payments'], gaps: ['US residential focus', 'Rigid workflows'], threat: 3 },
    { name: 'Phone + paper (status quo)', positioning: 'Manual dispatch', strengths: ['No training'], gaps: ['Lost history', 'Double entry'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Diego Morales', role: `Senior technician (${c.audience})`, goals: ['Right parts first time', 'Finish reports on site'], pains: ['No asset history', 'Paperwork at night'], quote: 'Give me the history before I drive two hours.' },
    { name: 'Aisha Rahman', role: 'Service coordinator', goals: ['Balanced schedules', 'Live job status'], pains: ['Calling techs for updates'], quote: 'I spend the day asking “are you done yet?”.' },
  ],
  goals: (c) => [
    { objective: 'Fix it the first time', kpis: [{ name: 'First-time fix rate', baseline: '71%', target: '85%' }, { name: `${c.object} per tech / day`, baseline: '4.2', target: '5.5' }] },
    { objective: 'Remove admin', kpis: [{ name: 'Admin time / tech / day', baseline: '45 min', target: '10 min' }] },
  ],
  scopeOut: ['Inventory purchasing', 'Customer billing', 'Route optimisation'],
  capabilities: (c) => [
    auth(c),
    {
      epic: `Today’s ${c.object}`,
      priority: 'must',
      stories: [
        { title: `See my ${c.object} for today`, points: 5, acceptance: ['Ordered by appointment time', 'Status: scheduled, en route, on site, done', 'Works offline'], pattern: 'orders', screen: 'My jobs', route: '/jobs', brief: `${c.object} list with customer, address, time window, priority and status` },
        { title: 'Check parts and asset history before arriving', points: 5, acceptance: ['Parts list with van stock', 'Last 5 visits for the asset'], pattern: 'products', screen: 'Parts & assets', route: '/parts', brief: 'parts and asset catalog with stock-in-van badges and filters' },
      ],
    },
    {
      epic: 'Coordination',
      priority: 'should',
      stories: [
        { title: 'Coordinator dashboard with live job status', points: 5, acceptance: ['KPIs for done, in progress, late', 'Chart of jobs per hour'], pattern: 'dashboard', screen: 'Service dashboard', route: '/dashboard', brief: 'service dashboard with jobs done, in progress and late KPIs and an hourly chart' },
        notify(c, 'new, changed and urgent jobs'),
      ],
    },
  ],
  risks: [
    { title: 'Poor connectivity on sites', severity: 'high', mitigation: 'Offline-first data with background sync' },
    { title: 'Technicians resist new tools', severity: 'medium', mitigation: 'Co-design with 5 senior techs; big-touch UI' },
  ],
  journey: (c) => [
    { stage: 'Morning', action: `Checks today’s ${c.object}`, emotion: 3 },
    { stage: 'Prepare', action: 'Reviews parts and asset history', emotion: 4, pain: 'Today: no history before arriving' },
    { stage: 'On site', action: 'Updates status and fixes the issue', emotion: 4 },
    { stage: 'Report', action: 'Completes the report on the phone', emotion: 5 },
    { stage: 'Next job', action: 'Gets the next job pushed', emotion: 4 },
  ],
  provider: 'Azure Static Web Apps',
}

const generic: DomainPack = {
  id: 'generic',
  label: 'Business application',
  match: [],
  audience: 'operations teams',
  object: 'requests',
  pain: (c) => `${c.audience} manage ${c.object} across email, spreadsheets and chat, so nothing has a clear owner or status`,
  impact: 'Requests take days instead of hours, and nobody can report on volume or bottlenecks',
  outcome: (c) => `submit, track and resolve ${c.object} in one place with clear ownership`,
  marketSize: '$22B workflow & work-management software (2026)',
  growth: '+12% CAGR',
  trends: ['Teams replace spreadsheets with purpose-built apps', 'Low-code and AI-generated UI shorten delivery', 'Self-service is expected for internal tools', 'Analytics on process bottlenecks'],
  competitors: [
    { name: 'ServiceNow', positioning: 'Enterprise workflow platform', strengths: ['Breadth', 'Governance'], gaps: ['Expensive', 'Slow to tailor'], threat: 4 },
    { name: 'Monday.com / Airtable', positioning: 'Flexible work-management tools', strengths: ['Quick to start'], gaps: ['Generic, not domain-specific', 'Hard to govern at scale'], threat: 3 },
    { name: 'Email + spreadsheets (status quo)', positioning: 'Manual coordination', strengths: ['Free', 'Familiar'], gaps: ['No status', 'No reporting'], threat: 2 },
  ],
  personas: (c) => [
    { name: 'Chris Morgan', role: `Team member (${c.audience})`, goals: [`Raise ${c.object} quickly`, 'Know the status without asking'], pains: ['No visibility', 'Re-explaining context'], quote: 'I just want to know where it is.' },
    { name: 'Priyanka Nair', role: 'Team lead', goals: ['See workload and bottlenecks', 'Report to leadership'], pains: ['Manual status reports'], quote: 'I build the same report every Friday.' },
  ],
  goals: (c) => [
    { objective: `Resolve ${c.object} faster`, kpis: [{ name: 'Median resolution time', baseline: '3.5 days', target: '1 day' }, { name: `${c.object} with an owner`, baseline: '60%', target: '100%' }] },
    { objective: 'Remove manual reporting', kpis: [{ name: 'Reporting time / week', baseline: '3 h', target: '0' }] },
  ],
  scopeOut: ['Native mobile apps', 'Third-party marketplace', 'Billing'],
  capabilities: (c) => [
    auth(c),
    {
      epic: `Manage ${c.object}`,
      priority: 'must',
      stories: [
        { title: `Track all ${c.object} with owner and status`, points: 5, acceptance: ['Filter by status, owner and date', 'Overdue highlighted', 'Export CSV'], pattern: 'orders', screen: c.object[0]!.toUpperCase() + c.object.slice(1), route: `/${c.object.replace(/\s+/g, '-')}`, brief: `${c.object} table with owner, status, priority, due date and filters` },
        { title: 'See workload and bottlenecks', points: 5, acceptance: ['KPIs for open, overdue and resolved', 'Weekly trend chart'], pattern: 'dashboard', screen: 'Overview', route: '/dashboard', brief: `${c.object} overview dashboard with open, overdue and resolved KPIs and a weekly trend chart` },
      ],
    },
    { epic: 'Collaboration', priority: 'should', stories: [notify(c, `assignments and status changes on ${c.object}`), { title: 'Manage team members and roles', points: 3, acceptance: ['Invite by email', 'Roles: member, lead, admin'], pattern: 'team', screen: 'Team', route: '/team', brief: 'team members with roles, status and invite' }] },
    { epic: 'Account', priority: 'could', stories: [profile(c)] },
  ],
  risks: [
    { title: 'Unclear ownership of the process', severity: 'high', mitigation: 'Name a process owner and RACI in Define' },
    { title: 'Data migration from spreadsheets', severity: 'medium', mitigation: 'CSV import with validation report' },
    { title: 'Adoption by occasional users', severity: 'medium', mitigation: 'Email-to-request and simple forms' },
  ],
  journey: (c) => [
    { stage: 'Need', action: `Has something that needs doing`, emotion: 3 },
    { stage: 'Submit', action: `Raises one of the ${c.object} in a minute`, emotion: 4 },
    { stage: 'Wait', action: 'Gets status updates automatically', emotion: 3, pain: 'Today: chasing by email' },
    { stage: 'Resolve', action: 'Owner resolves and closes it', emotion: 4 },
    { stage: 'Report', action: 'Lead sees volume and bottlenecks', emotion: 5 },
  ],
  provider: 'Vercel',
}

export const PACKS: DomainPack[] = [healthcare, fintech, retail, logistics, education, hr, fieldService]
export const GENERIC = generic

export function pickPack(text: string): DomainPack {
  const t = ` ${text.toLowerCase()} `
  const ranked = PACKS.map((p) => ({ p, n: p.match.reduce((n, k) => n + (t.includes(k) ? 1 : 0), 0) })).sort((a, b) => b.n - a.n)
  return ranked[0] && ranked[0].n > 0 ? ranked[0].p : generic
}
