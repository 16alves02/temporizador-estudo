/**
 * Estatísticas diárias puras: sessões de foco concluídas e minutos de
 * foco por dia. Sem DOM nem localStorage - a (de)serialização vive em
 * `persistence.ts`; aqui só há transformações de dados.
 */

export interface DayRecord {
  /** Data local no formato `AAAA-MM-DD`. */
  date: string
  sessions: number
  focusMinutes: number
}

export interface Stats {
  days: Record<string, DayRecord>
}

export const EMPTY_STATS: Stats = { days: {} }

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function isDateKey(value: unknown): value is string {
  return typeof value === 'string' && DATE_KEY_PATTERN.test(value)
}

/**
 * Chave do dia no fuso horário local do utilizador (não UTC): uma sessão
 * terminada às 00:30 em Lisboa conta para esse dia civil, mesmo que em
 * UTC ainda seja o dia anterior.
 */
export function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function sanitizeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.round(value)
}

/** Limpa um objeto qualquer para um `Stats` válido, descartando lixo. */
export function sanitizeStats(input: unknown): Stats {
  if (typeof input !== 'object' || input === null) return { days: {} }
  const rawDays = (input as { days?: unknown }).days
  if (typeof rawDays !== 'object' || rawDays === null) return { days: {} }

  const days: Record<string, DayRecord> = {}
  for (const [key, value] of Object.entries(rawDays as Record<string, unknown>)) {
    if (!isDateKey(key) || typeof value !== 'object' || value === null) continue
    const record = value as { sessions?: unknown; focusMinutes?: unknown }
    days[key] = {
      date: key,
      sessions: sanitizeCount(record.sessions),
      focusMinutes: sanitizeCount(record.focusMinutes),
    }
  }
  return { days }
}

/**
 * Regista uma sessão de foco concluída no dia de `when`.
 * Devolve um novo objeto; não muta o original.
 */
export function recordFocusSession(stats: Stats, when: Date, focusMinutes: number): Stats {
  const key = dateKey(when)
  const existing = stats.days[key] ?? { date: key, sessions: 0, focusMinutes: 0 }
  return {
    days: {
      ...stats.days,
      [key]: {
        date: key,
        sessions: existing.sessions + 1,
        focusMinutes: existing.focusMinutes + Math.max(0, Math.round(focusMinutes)),
      },
    },
  }
}

export function recordForDay(stats: Stats, key: string): DayRecord {
  return stats.days[key] ?? { date: key, sessions: 0, focusMinutes: 0 }
}

export function todayRecord(stats: Stats, now: Date): DayRecord {
  return recordForDay(stats, dateKey(now))
}

export interface StatsTotals {
  sessions: number
  focusMinutes: number
}

export function totals(stats: Stats): StatsTotals {
  let sessions = 0
  let focusMinutes = 0
  for (const record of Object.values(stats.days)) {
    sessions += record.sessions
    focusMinutes += record.focusMinutes
  }
  return { sessions, focusMinutes }
}

/**
 * Últimos `count` dias (incluindo hoje), do mais antigo para o mais
 * recente, com zeros nos dias sem registo - pronto para desenhar o
 * histórico sem buracos.
 */
export function lastDays(stats: Stats, now: Date, count = 7): DayRecord[] {
  const result: DayRecord[] = []
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
    result.push(recordForDay(stats, dateKey(day)))
  }
  return result
}

/** `2026-12-19` → `19/12`, para rótulos curtos do histórico. */
export function shortDateLabel(key: string): string {
  if (!isDateKey(key)) return key
  const [, month, day] = key.split('-')
  return `${day}/${month}`
}

/** Minutos → texto legível: `45 min`, `1 h 05 min`, `2 h`. */
export function formatFocusMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return `${total} min`
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')} min`
}
