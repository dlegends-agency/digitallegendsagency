import { Avatar } from './ui'

// Everyone on a task. Older rows (and quick tasks) only have assignee_id.
export const assigneeIds = (t) => (t.assignee_ids?.length ? t.assignee_ids : t.assignee_id ? [t.assignee_id] : [])
export const isAssigned = (t, userId) => assigneeIds(t).includes(userId)

export const peopleOf = (t, team) => assigneeIds(t).map((id) => team.find((m) => m.user_id === id)
  || { user_id: id, email: id === t.assignee_id && t.assignee_email ? t.assignee_email : 'Former member' })

// Columns to write for a selection. assignee_ids is left out until the database has it.
export function assigneeColumns(ids, team, hasColumn = true) {
  const first = team.find((m) => m.user_id === ids[0])
  return {
    assignee_id: ids[0] || null,
    assignee_email: first?.email || null,
    ...(hasColumn ? { assignee_ids: ids } : {}),
  }
}

const nameOf = (p) => p.full_name || p.email

export function AssigneeStack({ people, size = 'h-7 w-7' }) {
  if (!people.length) return <Avatar person={null} size={size} />
  return (
    <span className="flex shrink-0 -space-x-2">
      {people.slice(0, 4).map((p) => <Avatar key={p.user_id} person={p} size={size} />)}
      {people.length > 4 && <span className={`${size} grid shrink-0 place-items-center rounded-full bg-white/15 text-[10px] font-bold`}>+{people.length - 4}</span>}
    </span>
  )
}

export const assigneeNames = (people) => people.map(nameOf).join(', ')

export function AssigneePicker({ value, team, me, onChange, people = [] }) {
  // Keep people who left the team visible so they can be removed.
  const options = [...team, ...people.filter((p) => value.includes(p.user_id) && !team.some((m) => m.user_id === p.user_id))]
  // A task has one owner: picking someone replaces the current person, and picking them again clears it.
  const toggle = (id) => onChange(value.length === 1 && value[0] === id ? [] : [id])
  return (
    <div className="mt-2 flex flex-wrap gap-2 normal-case tracking-normal" role="group" aria-label="Assigned to">
      {options.map((m) => {
        const on = value.includes(m.user_id)
        return (
          <button key={m.user_id} type="button" onClick={() => toggle(m.user_id)} aria-pressed={on}
            className={`flex max-w-full items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm font-semibold ${on ? 'border-pink/70 bg-pink/15 text-snow' : 'border-white/12 bg-white/[0.04] text-snow/55 hover:text-snow'}`}>
            <Avatar person={m} size="h-6 w-6" text="text-[10px]" />
            <span className="truncate">{nameOf(m)}{m.user_id === me.id ? ' (you)' : ''}</span>
          </button>
        )
      })}
    </div>
  )
}
