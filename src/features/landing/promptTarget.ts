/** Where a Home prompt goes: the project's current phase agents, or the Studio screen pipeline. */
export type PromptTarget = 'phase' | 'studio'

/** Prompts that ask for UI go to the Studio even inside a project that is outside Build. */
const SCREEN_ASK = /\b(screens?|page|form|dashboard|layout|ui|wireframe|mock-?up|figma|component|login|sign[- ]?in|modal|table view|landing)\b/i
const PHASE_ASK = /\b(stor(y|ies)|epics?|mvp|personas?|competitors?|market|problem|kpis?|okrs?|journey|risks?|tests?|defects?|deploy|release|incidents?|adoption|health|scope|requirements?)\b/i
export const guessTarget = (text: string): PromptTarget => (SCREEN_ASK.test(text) && !PHASE_ASK.test(text) ? 'studio' : 'phase')
