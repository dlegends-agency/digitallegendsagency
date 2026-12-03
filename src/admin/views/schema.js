// The visual building blocks Donna may use in an answer (OpenUI). Shared by the server, which tells Donna
// what exists, and the page, which draws them. Nothing here takes a web address, an image or an action,
// so a view can only ever show text and numbers.
import { z } from 'zod'

const tone = z.enum(['neutral', 'good', 'warn', 'bad', 'info']).optional()

export function donnaLibrary({ defineComponent, createLibrary }, draw = {}) {
  const make = (name, description, shape) => defineComponent({ name, description, props: z.object(shape), component: draw[name] || null })

  const Text = make('Text', 'A short paragraph', { text: z.string() })
  const Stat = make('Stat', 'One headline number', { label: z.string(), value: z.string(), tone, note: z.string().optional() })
  const Stats = make('Stats', 'A row of headline numbers', { items: z.array(Stat.ref) })
  const Progress = make('Progress', 'A progress bar from 0 to 100', { label: z.string(), percent: z.number(), note: z.string().optional() })
  const Bar = make('Bar', 'One bar of a bar chart', { label: z.string(), value: z.number(), tone })
  const BarChart = make('BarChart', 'Compares amounts between a few things', { title: z.string(), bars: z.array(Bar.ref) })
  const Table = make('Table', 'Rows and columns of short text', { columns: z.array(z.string()), rows: z.array(z.array(z.string())), title: z.string().optional() })
  const Task = make('Task', 'One task', { title: z.string(), status: z.enum(['open', 'in_progress', 'blocked', 'done', 'overdue']), who: z.string().optional(), due: z.string().optional(), project: z.string().optional() })
  const TaskList = make('TaskList', 'A list of tasks; each can be clicked to ask about it', { title: z.string(), tasks: z.array(Task.ref) })
  const Event = make('Event', 'One moment in a timeline', { date: z.string(), title: z.string(), detail: z.string().optional(), tone })
  const Timeline = make('Timeline', 'What happened or will happen, in date order', { title: z.string(), events: z.array(Event.ref) })
  const Notice = make('Notice', 'Something that needs attention', { title: z.string(), text: z.string(), tone })
  const Suggestions = make('Suggestions', 'Up to four follow-up questions the person can tap', { questions: z.array(z.string()) })

  const blocks = [Text.ref, Stats.ref, Progress.ref, BarChart.ref, Table.ref, TaskList.ref, Timeline.ref, Notice.ref, Suggestions.ref]
  const Columns = make('Columns', 'Places blocks side by side on wide screens', { children: z.array(z.union(blocks)) })
  const Report = make('Report', 'The whole view, top to bottom', { title: z.string(), children: z.array(z.union([...blocks, Columns.ref])) })

  return createLibrary({ root: 'Report', components: [Report, Columns, Text, Stats, Stat, Progress, BarChart, Bar, Table, TaskList, Task, Timeline, Event, Notice, Suggestions] })
}
