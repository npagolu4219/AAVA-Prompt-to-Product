import { useHistory } from '@/app/providers/HistoryProvider'
import { useProjects } from '@/app/providers/ProjectsProvider'
import { useRun } from '@/app/providers/RunProvider'

export interface ProjectChat {
  id: string
  title: string
  /** 0 = the open Studio chat, not saved to History yet. */
  updatedAt: number
  screens: number
  current: boolean
  status?: string
}

/** Conversations linked to a project: saved ones from History plus the open Studio chat. */
export function useProjectChats(projectId: string): ProjectChat[] {
  const { threadsOf } = useProjects()
  const { threads } = useHistory()
  const { state } = useRun()
  const linked = threadsOf(projectId)
  const saved = threads
    .filter((t) => linked.includes(t.id))
    .map((t) => ({ id: t.id, title: t.title, updatedAt: t.updatedAt, screens: t.screens.length, current: t.id === state.threadId }))
  // The open Studio chat is saved to History only once its run settles — list it meanwhile.
  const live = linked.includes(state.threadId) && !saved.some((t) => t.current)
  const title = state.messages.find((m) => m.role === 'user')?.content.split('\n')[0] ?? 'New chat'
  return [
    ...(live ? [{ id: state.threadId, title, updatedAt: 0, screens: state.screens.filter((s) => s.surface).length, current: true, status: state.status }] : []),
    ...saved,
  ]
}
