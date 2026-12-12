import { useMemo, useState } from 'react'
import { useProjects } from '@/app/providers/ProjectsProvider'
import { IconButton } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useOpenNav } from '@/features/nav/routing'
import { projectHash } from '@/features/nav/routing'
import { MAX_SCREENS } from '@/config/app'
import { PHASES } from '@/config/sdlc'
import type { FigmaRef } from '@/types/run'
import { LandingPrompt } from './LandingPrompt'
import type { PhaseId } from '@/types/sdlc'
import { getTemplates } from './templates'
import { guessTarget, type PromptTarget } from './promptTarget'
import styles from './LandingPage.module.scss'

interface Props {
  onSubmit: (prompt: string, figma: FigmaRef | undefined, target: PromptTarget) => void
  onOpenData: () => void
}

/** What to suggest when the prompt goes to a phase's agents instead of the screen pipeline. */
const PHASE_PROMPTS: Record<Exclude<PhaseId, 'build'>, { examples: string[]; placeholder: string }> = {
  discover: {
    examples: ['Clinic patients can’t book or move appointments online and miss their reminders', 'Field technicians get work orders on paper and re-type reports at night', 'Small businesses chase unpaid invoices by email every month'],
    placeholder: 'Describe the problem: who struggles, with what, and what it costs them…',
  },
  define: {
    examples: ['Define the MVP for a 3-month launch', 'Must-haves: SSO, offline mode and an audit log', 'Draft epics, stories and KPIs from Discover'],
    placeholder: 'Steer the scope: MVP cut, timeline, must-haves…',
  },
  design: {
    examples: ['Map the journey and screens from the stories', 'Design mobile first for the main persona'],
    placeholder: 'Guide the design: journeys, devices, constraints…',
  },
  test: {
    examples: ['Run the tests on the built screens', 'Re-run after fixing the defects'],
    placeholder: 'Ask for a test run, or a re-run after fixes…',
  },
  deploy: {
    examples: ['Deploy to Vercel with a staging gate', 'Plan the release on AWS Amplify'],
    placeholder: 'Where should it run, and how should it be released?…',
  },
  operate: {
    examples: ['Report health and adoption since launch', 'What should the next iteration focus on?'],
    placeholder: 'Ask how it is doing in production…',
  },
}

const AGENT_COUNT = PHASES.reduce((n, p) => n + p.agents.length, 0)

export function LandingPage({ onSubmit, onOpenData }: Props) {
  // The conversation started here belongs to the current project (null = standalone chat).
  const { active: project, projects, setActive: onProjectChange, phaseIndexOf } = useProjects()
  const openNav = useOpenNav()
  const [prompt, setPrompt] = useState('')
  const templates = useMemo(() => getTemplates(), [])
  // Where the prompt goes: a project phase's agents, or the Studio (standalone chat / Build phase).
  const phase = project ? PHASES[Math.min(phaseIndexOf(project), PHASES.length - 1)]! : null
  const inPhase = phase && phase.id !== 'build' ? { phase, ...PHASE_PROMPTS[phase.id] } : null
  // The target follows the prompt until the user picks one.
  const [picked, setPicked] = useState<PromptTarget | null>(null)
  const target: PromptTarget = inPhase ? (picked ?? guessTarget(prompt)) : 'studio'
  const phaseMode = target === 'phase' ? inPhase : null
  const quickStarts = phaseMode
    ? phaseMode.examples.map((e) => ({ id: e, title: e.length > 46 ? `${e.slice(0, 44)}…` : e, prompt: e }))
    : templates.slice(0, 5).map((t) => ({ id: t.id, title: t.title, prompt: t.prompt }))

  return (
    <div className={styles.page}>
      <div className={styles.bg} aria-hidden>
        <span className={styles.blobA} />
        <span className={styles.blobB} />
        <span className={styles.gridBg} />
      </div>

      {/* The left nav carries brand + global actions; phones get a floating menu button to open it. */}
      <IconButton icon="menu" label="Open navigation" variant="secondary" className={styles.menuFab} onClick={openNav} />

      <main id="top">
        <section className={styles.hero}>
          <span className={styles.pill}>
            <span className={styles.pillTag}>New</span> Projects run the full SDLC · Discover → Operate
          </span>
          <h1 className={styles.h1}>
            Problem in. <span className={styles.grad}>Product out.</span>
            <br />
            Verified at every gate.
          </h1>
          <p className={styles.lead}>
            AAVA agents take a project from problem statement to production: market and persona analysis, stories with acceptance criteria, journeys and screens, verified on-brand UI from AAVA Play, tests, releases and live KPIs. You approve every gate.
          </p>

          <div className={styles.projectPick}>
            <Icon name="folder" size={14} />
            <label htmlFor="landing-project">Work in</label>
            <select id="landing-project" value={project?.id ?? ''} onChange={(e) => (onProjectChange(e.target.value || null), setPicked(null))}>
              <option value="">No project: just build screens</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {project && (
              <a href={projectHash(project.id)} className={styles.projectLink}>
                {inPhase ? `${inPhase.phase.label} phase` : 'Build phase'}
              </a>
            )}
          </div>

          {inPhase && (
            <div className={styles.targetPick} role="radiogroup" aria-label="Send the prompt to">
              {(
                [
                  ['phase', `${inPhase.phase.label} agents`, 'Analysis that fills the phase page'],
                  ['studio', 'Studio · build screens', 'Sense → Deliver screen pipeline'],
                ] as const
              ).map(([id, label, hint]) => (
                <button key={id} type="button" role="radio" aria-checked={target === id} title={hint} className={target === id ? styles.targetOn : undefined} onClick={() => setPicked(id)}>
                  <Icon name={id === 'phase' ? inPhase.phase.icon : 'wand'} size={13} /> {label}
                </button>
              ))}
            </div>
          )}

          <LandingPrompt
            value={prompt}
            onChange={setPrompt}
            onSubmit={(text, figma) => onSubmit(text, figma, figma ? 'studio' : target)}
            onOpenData={onOpenData}
            examples={phaseMode?.examples}
            placeholder={phaseMode?.placeholder}
            submitLabel={phaseMode ? `Send to ${phaseMode.phase.label}` : 'Generate'}
            allowFigma={!phaseMode}
          />

          <div className={styles.chips} aria-label={phaseMode ? `${phaseMode.phase.label} prompts` : 'Quick starts'}>
            {quickStarts.map((t) => (
              <button key={t.id} type="button" className={styles.chip} onClick={() => setPrompt(t.prompt)} title={t.prompt}>
                <Icon name="sparkles" size={12} /> {t.title}
              </button>
            ))}
          </div>

          <ul className={styles.stats}>
            <li>
              <strong>{PHASES.length}</strong> SDLC phases
            </li>
            <li>
              <strong>{AGENT_COUNT}</strong> specialist agents
            </li>
            <li>
              <strong>{MAX_SCREENS}</strong> screens per flow
            </li>
            <li>
              <strong>4</strong> code stacks
            </li>
          </ul>
        </section>
      </main>
    </div>
  )
}
