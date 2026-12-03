import { isAssigned, assigneeIds } from './assignees'
import { todayStr } from './ui'

// Things Donna points out on her own, worked out from the tasks without calling the AI.
export function suggestions(tasks, userId, today = todayStr()) {
  const live = tasks.filter((t) => !t.archived_at && t.status !== 'done')
  const mine = live.filter((t) => isAssigned(t, userId))
  const out = []
  const add = (list, text, mode, prompt) => { if (list.length) out.push({ text: text(list.length, list.length === 1 ? '' : 's'), mode, prompt }) }
  add(mine.filter((t) => t.due_date && t.due_date < today), (n, s) => `${n} of your tasks ${n === 1 ? 'is' : 'are'} overdue. Shall I plan a catch-up?`, 'plan', 'Plan how I should catch up on my overdue tasks, in order, with what to do today.')
  add(mine.filter((t) => t.due_date === today), (n, s) => `${n} task${s} due today. Want a plan for the day?`, 'plan', 'Plan my day around what is due today.')
  add(live.filter((t) => t.status === 'blocked'), (n, s) => `${n} task${s} blocked in the team. Should I analyse why?`, 'analyze', 'Analyse the blocked tasks and suggest how to unblock each one.')
  add(live.filter((t) => !assigneeIds(t).length), (n, s) => `${n} open task${s} with nobody on ${n === 1 ? 'it' : 'them'}. Want suggestions?`, 'analyze', 'Which open tasks have nobody assigned, and who should take each one?')
  add(mine.filter((t) => !t.due_date), (n, s) => `${n} of your tasks ${n === 1 ? 'has' : 'have'} no due date. Shall I suggest dates?`, 'plan', 'Suggest due dates for my tasks that have none.')
  return out.slice(0, 3)
}
