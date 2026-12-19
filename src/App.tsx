import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CONFIG_LIMITS,
  PHASE_LABELS,
  createInitialState,
  durationMsForPhase,
  formatRemaining,
  nextPhaseAfter,
  normalizeConfig,
  pause,
  progressAt,
  remainingMsAt,
  reset,
  skipPhase,
  start,
  tick,
  type Phase,
  type PomodoroConfig,
  type TimerState,
} from './lib/pomodoro'
import {
  formatFocusMinutes,
  lastDays,
  recordFocusSession,
  shortDateLabel,
  todayRecord,
  totals,
  type Stats,
} from './lib/stats'
import {
  loadConfig,
  loadSoundEnabled,
  loadStats,
  saveConfig,
  saveSoundEnabled,
  saveStats,
} from './lib/persistence'
import { playPhaseEndChime, primeAudio } from './lib/sound'

const DEFAULT_TITLE = 'Temporizador de Estudo - Pomodoro'
const TICK_MS = 200

/*
 * Microcopy ligada à duração real da fase, não frases de cartaz:
 * diz o que fazer com aqueles minutos concretos.
 */
function phaseHint(phase: Phase, minutes: number): string {
  switch (phase) {
    case 'foco':
      return `${minutes} min numa só tarefa. Telemóvel virado para baixo; o que surgir pelo meio anota-se no caderno e trata-se na pausa.`
    case 'pausa-curta':
      return `${minutes} min chegam para água e janela. Não abras o e-mail nem as mensagens - a pausa acaba antes de perceberes.`
    case 'pausa-longa':
      return `${minutes} min fora da cadeira. O bloco seguinte não arranca sozinho: só quando carregares no botão.`
  }
}

interface ConfigField {
  key: keyof PomodoroConfig
  label: string
  unit: string
}

const CONFIG_FIELDS: ConfigField[] = [
  { key: 'focusMinutes', label: 'Foco', unit: 'min' },
  { key: 'shortBreakMinutes', label: 'Pausa curta', unit: 'min' },
  { key: 'longBreakMinutes', label: 'Pausa longa', unit: 'min' },
  { key: 'cyclesUntilLongBreak', label: 'Focos até à pausa longa', unit: 'focos' },
]

/**
 * Traços de contagem à mão, como num caderno: quatro verticais e o
 * quinto a atravessar. Acima do limite mostra o resto em número, para
 * a linha do registo nunca rebentar.
 */
function TallyMarks({ count, max = 15 }: { count: number; max?: number }) {
  if (count <= 0) return <span className="tally-empty">-</span>
  const shown = Math.min(count, max)
  return (
    <span className="tally" aria-hidden="true">
      {Array.from({ length: shown }, (_, index) => (
        <span
          key={index}
          className={(index + 1) % 5 === 0 ? 'tally-mark is-fifth' : 'tally-mark'}
        />
      ))}
      {count > max ? <span className="tally-rest">+{count - max}</span> : null}
    </span>
  )
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

function weekdayLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  if (!year || !month || !day) return ''
  return WEEKDAYS[new Date(year, month - 1, day).getDay()] ?? ''
}

export default function App() {
  const [config, setConfig] = useState<PomodoroConfig>(() => loadConfig())
  const [timer, setTimer] = useState<TimerState>(() => createInitialState(loadConfig()))
  const [stats, setStats] = useState<Stats>(() => loadStats())
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundEnabled())
  const [announcement, setAnnouncement] = useState('Relógio parado, pronto a arrancar.')
  const [nowTick, setNowTick] = useState(() => Date.now())

  // Refs espelho para o intervalo ler sempre os valores mais recentes
  // sem precisar de ser recriado a cada render.
  const configRef = useRef(config)
  const soundRef = useRef(soundEnabled)
  const timerRef = useRef(timer)
  useEffect(() => {
    configRef.current = config
    soundRef.current = soundEnabled
    timerRef.current = timer
  }, [config, soundEnabled, timer])

  const now = nowTick
  const remainingMs = remainingMsAt(timer, now)
  const progress = progressAt(timer, config, now)
  const isRunning = timer.status === 'a-correr'
  const isPaused = timer.status === 'em-pausa'

  const today = useMemo(() => todayRecord(stats, new Date(nowTick)), [stats, nowTick])
  const allTotals = useMemo(() => totals(stats), [stats])
  const history = useMemo(() => lastDays(stats, new Date(nowTick), 7), [stats, nowTick])
  const weekTotals = useMemo(
    () => ({
      sessions: history.reduce((sum, day) => sum + day.sessions, 0),
      focusMinutes: history.reduce((sum, day) => sum + day.focusMinutes, 0),
    }),
    [history],
  )

  useEffect(() => saveConfig(config), [config])
  useEffect(() => saveStats(stats), [stats])
  useEffect(() => saveSoundEnabled(soundEnabled), [soundEnabled])

  const handleFinished = useCallback((finishedPhase: Phase, focusCompleted: boolean) => {
    if (soundRef.current) playPhaseEndChime()
    if (focusCompleted) {
      const focusMinutes = configRef.current.focusMinutes
      setStats((previous) => recordFocusSession(previous, new Date(), focusMinutes))
      setAnnouncement(
        `Foco terminado: ${focusMinutes} min anotados no caderno. A pausa espera pelo teu toque.`,
      )
    } else if (finishedPhase === 'pausa-longa') {
      setAnnouncement('Pausa longa terminada. Ciclo novo, quando carregares em iniciar.')
    } else {
      setAnnouncement('Pausa terminada. De volta ao foco, quando carregares em iniciar.')
    }
  }, [])

  // O intervalo só redesenha e deteta o fim da fase. O tempo restante vem
  // sempre de `endsAt - Date.now()`: o estrangulamento de timers em
  // separadores de fundo não causa deriva.
  useEffect(() => {
    if (!isRunning) return
    const check = () => {
      setNowTick(Date.now())
      // Fora de um updater do React (que deve ser puro e pode ser
      // invocado duas vezes em StrictMode): ler o estado atual da ref,
      // calcular a transição e só depois aplicar efeitos.
      const result = tick(timerRef.current, configRef.current, Date.now())
      if (result.finished) {
        // Atualizar já a ref: impede uma segunda deteção do mesmo fim
        // de fase antes do próximo render (ex.: visibilitychange).
        timerRef.current = result.state
        setTimer(result.state)
        handleFinished(result.finished.finishedPhase, result.finished.focusCompleted)
      }
    }
    const interval = window.setInterval(check, TICK_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [isRunning, handleFinished])

  useEffect(() => {
    document.title =
      timer.status === 'parado'
        ? DEFAULT_TITLE
        : `${formatRemaining(remainingMs)} · ${PHASE_LABELS[timer.phase]} - Temporizador de Estudo`
  }, [remainingMs, timer.phase, timer.status])

  useEffect(() => {
    return () => {
      document.title = DEFAULT_TITLE
    }
  }, [])

  const handleStartOrResume = () => {
    if (soundEnabled) primeAudio()
    setTimer((previous) => start(previous, Date.now()))
    setAnnouncement(
      isPaused
        ? `${PHASE_LABELS[timer.phase]} retomado, faltam ${formatRemaining(remainingMs)}.`
        : `${PHASE_LABELS[timer.phase]} a correr: ${formatRemaining(timer.remainingMs)} no mostrador.`,
    )
  }

  const handlePause = () => {
    setTimer((previous) => pause(previous, Date.now()))
    setAnnouncement(`Parado em ${formatRemaining(remainingMs)}. O ponteiro fica onde está.`)
  }

  const handleSkip = () => {
    const result = skipPhase(timer, config)
    setTimer(result.state)
    setAnnouncement(
      `Fase saltada, sem registo no caderno. Segue-se ${PHASE_LABELS[result.state.phase].toLowerCase()}, ${formatRemaining(result.state.remainingMs)}.`,
    )
  }

  const handleReset = () => {
    setTimer(reset(config))
    setAnnouncement('Mecanismo a zero: ciclo limpo, pronto para o foco.')
  }

  const handleConfigChange = (key: keyof PomodoroConfig, rawValue: string) => {
    const parsed = Number(rawValue)
    const nextConfig = normalizeConfig({
      ...config,
      [key]: rawValue === '' || Number.isNaN(parsed) ? config[key] : parsed,
    })
    setConfig(nextConfig)
    setTimer((previous) =>
      previous.status === 'parado'
        ? { ...previous, remainingMs: durationMsForPhase(previous.phase, nextConfig) }
        : previous,
    )
  }

  const handleStep = (key: keyof PomodoroConfig, delta: number) => {
    handleConfigChange(key, String(config[key] + delta))
  }

  /*
   * O mostrador é impresso para a duração da fase atual, como o aro de
   * um temporizador de cozinha: cada traço é um minuto real (passos
   * maiores só quando a fase passa de 36 min, para o aro continuar
   * legível) e os números contam os minutos que faltam, a descer no
   * sentido do ponteiro. Mudar a duração reimprime o aro.
   */
  const CENTER = 200
  const durationMinutes = Math.max(
    1,
    Math.round(durationMsForPhase(timer.phase, config) / 60_000),
  )
  const tickStep = durationMinutes <= 36 ? 1 : Math.ceil(durationMinutes / 36)
  const numeralStep =
    durationMinutes <= 10 ? 1 : durationMinutes <= 30 ? 5 : durationMinutes <= 60 ? 10 : 30
  const minuteTicks: number[] = []
  for (let minute = 0; minute < durationMinutes; minute += tickStep) {
    minuteTicks.push(minute)
  }
  const dialNumerals: number[] = []
  for (let minute = 0; minute < durationMinutes; minute += numeralStep) {
    dialNumerals.push(minute)
  }
  const pointAt = (minute: number, radius: number) => {
    const angle = (-90 + (minute / durationMinutes) * 360) * (Math.PI / 180)
    return {
      x: CENTER + radius * Math.cos(angle),
      y: CENTER + radius * Math.sin(angle),
    }
  }

  // Setor colorido = tempo que falta, do ponteiro até ao topo.
  const BAND_RADIUS = 140
  const BAND_CIRCUMFERENCE = 2 * Math.PI * BAND_RADIUS
  const remainingFraction = 1 - progress
  const needleAngle = (-90 + progress * 360) * (Math.PI / 180)
  const needleTip = {
    x: CENTER + 124 * Math.cos(needleAngle),
    y: CENTER + 124 * Math.sin(needleAngle),
  }
  const needleTail = {
    x: CENTER - 30 * Math.cos(needleAngle),
    y: CENTER - 30 * Math.sin(needleAngle),
  }
  const progressPercent = Math.round(progress * 100)

  const next = nextPhaseAfter(timer, config)
  const nextMinutes = Math.round(durationMsForPhase(next.phase, config) / 60_000)
  const todayLabel = new Intl.DateTimeFormat('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(nowTick))
  const remainingLabel = formatRemaining(remainingMs)

  return (
    <div className="page" data-phase={timer.phase}>
      <header className="topbar">
        <p className="wordmark">
          Temporizador de estudo
          <span className="wordmark-sub">cronómetro de secretária</span>
        </p>
        <p className="topbar-data">
          <span className="topbar-date">{todayLabel}</span>
          <span className="topbar-config">
            {config.focusMinutes}/{config.shortBreakMinutes}/{config.longBreakMinutes} min
            {' · '}pausa longa a cada {config.cyclesUntilLongBreak}
          </span>
        </p>
      </header>

      <main className="stage">
        <section className="clock-section" aria-labelledby="timer-heading">
          <h1 id="timer-heading" className="sr-only">
            Temporizador de estudo - {PHASE_LABELS[timer.phase]}
          </h1>

          <div className="device">
            <svg
              className="dial"
              viewBox="0 0 400 400"
              role="progressbar"
              aria-label={`Progresso da fase de ${PHASE_LABELS[timer.phase].toLowerCase()}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercent}
              aria-valuetext={`${progressPercent}% decorrido, faltam ${remainingLabel}`}
            >
              {/* Caixa e aro recartilhado */}
              <circle className="case" cx={CENTER} cy={CENTER} r="197" />
              {Array.from({ length: 72 }, (_, index) => {
                const angle = (index / 72) * 2 * Math.PI
                return (
                  <line
                    key={index}
                    className="knurl"
                    x1={CENTER + 190 * Math.cos(angle)}
                    y1={CENTER + 190 * Math.sin(angle)}
                    x2={CENTER + 197 * Math.cos(angle)}
                    y2={CENTER + 197 * Math.sin(angle)}
                  />
                )
              })}
              <circle className="bezel" cx={CENTER} cy={CENTER} r="182" />
              {/* Parafusos da caixa, cada um com a fenda para seu lado */}
              {[45, 135, 225, 315].map((degrees, index) => {
                const angle = (degrees * Math.PI) / 180
                const cx = CENTER + 174 * Math.cos(angle)
                const cy = CENTER + 174 * Math.sin(angle)
                const slot = ((degrees + [18, 74, -32, 56][index]!) * Math.PI) / 180
                return (
                  <g key={degrees} className="screw">
                    <circle cx={cx} cy={cy} r="8" />
                    <line
                      x1={cx - 5.5 * Math.cos(slot)}
                      y1={cy - 5.5 * Math.sin(slot)}
                      x2={cx + 5.5 * Math.cos(slot)}
                      y2={cy + 5.5 * Math.sin(slot)}
                    />
                  </g>
                )
              })}
              {/* Mostrador esmaltado */}
              <circle className="face" cx={CENTER} cy={CENTER} r="164" />
              <circle className="band-track" cx={CENTER} cy={CENTER} r={BAND_RADIUS} />
              <circle
                className="band-remaining"
                cx={CENTER}
                cy={CENTER}
                r={BAND_RADIUS}
                strokeDasharray={`${remainingFraction * BAND_CIRCUMFERENCE} ${BAND_CIRCUMFERENCE}`}
                transform={`rotate(${-90 + progress * 360} ${CENTER} ${CENTER})`}
              />
              {minuteTicks.map((minute) => {
                const major = durationMinutes <= 10 || minute % 5 === 0
                const inner = pointAt(minute, major ? 110 : 116)
                const outer = pointAt(minute, 124)
                return (
                  <line
                    key={minute}
                    className={major ? 'minute-tick is-major' : 'minute-tick'}
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                  />
                )
              })}
              {dialNumerals.map((minute) => {
                const pos = pointAt(minute, 94)
                return (
                  <text
                    key={minute}
                    className={
                      durationMinutes > 99 ? 'dial-numeral is-small' : 'dial-numeral'
                    }
                    x={pos.x}
                    y={pos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {durationMinutes - minute}
                  </text>
                )
              })}
              {/* Ponteiro com contrapeso */}
              <line
                className="needle"
                x1={needleTail.x}
                y1={needleTail.y}
                x2={needleTip.x}
                y2={needleTip.y}
              />
              <circle className="hub" cx={CENTER} cy={CENTER} r="13" />
              <circle className="hub-dot" cx={CENTER} cy={CENTER} r="4.5" />
            </svg>

            {/* Carimbo da fase, fora do centro, como tinta no mostrador */}
            <p className="phase-stamp">
              {PHASE_LABELS[timer.phase]}
              <span className="phase-stamp-state">
                <span
                  className={isRunning ? 'lamp is-on' : 'lamp'}
                  aria-hidden="true"
                />
                {isRunning ? 'a correr' : isPaused ? 'em pausa' : 'parado'}
              </span>
            </p>

            <p
              className={remainingLabel.length > 5 ? 'clock is-long' : 'clock'}
              aria-label={`Tempo restante: ${remainingLabel}`}
            >
              {remainingLabel}
            </p>

            <p
              className="cycle"
              role="img"
              aria-label={`Ciclo: ${timer.completedFocusInCycle} de ${config.cyclesUntilLongBreak} focos concluídos`}
            >
              <span className="cycle-label">
                ciclo {timer.completedFocusInCycle}/{config.cyclesUntilLongBreak}
              </span>
              <span className="cycle-tally" aria-hidden="true">
                {Array.from({ length: config.cyclesUntilLongBreak }, (_, index) => (
                  <span
                    key={index}
                    className={
                      index < timer.completedFocusInCycle
                        ? 'cycle-mark is-done'
                        : 'cycle-mark'
                    }
                  />
                ))}
              </span>
            </p>

          </div>

          <p className="phase-hint">{phaseHint(timer.phase, durationMinutes)}</p>

          <div className="controls">
            {isRunning ? (
              <button type="button" className="btn btn-primary" onClick={handlePause}>
                Pausar
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleStartOrResume}
              >
                {isPaused ? 'Continuar' : 'Iniciar'}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={handleSkip}>
              Saltar fase
            </button>
            <button type="button" className="btn btn-reset" onClick={handleReset}>
              Reiniciar
            </button>
          </div>

          <p className="next-phase">
            A seguir: {PHASE_LABELS[next.phase].toLowerCase()}, {nextMinutes} min
            {timer.phase === 'foco' && next.phase === 'pausa-longa'
              ? ' - fecha o ciclo'
              : ''}
            .
          </p>

          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
          <p className="announcement" aria-hidden="true">
            {announcement}
          </p>
        </section>

        <section className="notebook" aria-labelledby="stats-heading">
          <span className="notebook-hole hole-top" aria-hidden="true" />
          <span className="notebook-hole hole-bottom" aria-hidden="true" />
          <div className="notebook-head">
            <h2 id="stats-heading">Caderno de sessões</h2>
            <p className="notebook-today">
              Hoje: <strong>{today.sessions}</strong>{' '}
              {today.sessions === 1 ? 'sessão' : 'sessões'} ·{' '}
              {formatFocusMinutes(today.focusMinutes)} de foco
            </p>
            <p
              className="notebook-tally"
              role="img"
              aria-label={`${today.sessions} sessões concluídas hoje`}
            >
              <TallyMarks count={today.sessions} />
            </p>
          </div>

          <table className="ledger">
            <caption className="sr-only">
              Sessões de foco concluídas nos últimos 7 dias
            </caption>
            <thead>
              <tr>
                <th scope="col">Dia</th>
                <th scope="col">Sessões</th>
                <th scope="col" className="ledger-num">
                  Foco
                </th>
              </tr>
            </thead>
            <tbody>
              {history.map((day, index) => {
                const isToday = index === history.length - 1
                return (
                  <tr key={day.date} className={isToday ? 'is-today' : undefined}>
                    <th scope="row">
                      {weekdayLabel(day.date)} {shortDateLabel(day.date)}
                      {isToday ? <span className="ledger-today"> hoje</span> : null}
                    </th>
                    <td
                      aria-label={`${day.sessions} ${day.sessions === 1 ? 'sessão' : 'sessões'}`}
                    >
                      <TallyMarks count={day.sessions} max={10} />
                    </td>
                    <td className="ledger-num">
                      {day.focusMinutes > 0 ? formatFocusMinutes(day.focusMinutes) : '-'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">7 dias</th>
                <td>
                  {weekTotals.sessions}{' '}
                  {weekTotals.sessions === 1 ? 'sessão' : 'sessões'}
                </td>
                <td className="ledger-num">
                  {formatFocusMinutes(weekTotals.focusMinutes)}
                </td>
              </tr>
              <tr className="ledger-total">
                <th scope="row">Total</th>
                <td>
                  {allTotals.sessions}{' '}
                  {allTotals.sessions === 1 ? 'sessão' : 'sessões'}
                </td>
                <td className="ledger-num">
                  {formatFocusMinutes(allTotals.focusMinutes)}
                </td>
              </tr>
            </tfoot>
          </table>

          <p className="notebook-note">
            Só entra no caderno o foco que chega ao fim. Saltar a fase avança o
            ciclo, mas não risca traço nenhum.
          </p>
        </section>

        <section className="settings" aria-labelledby="settings-heading">
          <div className="settings-head">
            <h2 id="settings-heading">Ajuste do mecanismo</h2>
            <p>
              {timer.status === 'parado'
                ? 'Mexer num valor reimprime o aro do mostrador e fica guardado neste navegador.'
                : 'Com o ponteiro a andar não se roda o aro: pausa e reinicia, ou salta até ficares parado.'}
            </p>
          </div>
          <div className="settings-fields">
            {CONFIG_FIELDS.map((field) => {
              const limits = CONFIG_LIMITS[field.key]
              const disabled = timer.status !== 'parado'
              return (
                <div className="field" key={field.key}>
                  <label htmlFor={`config-${field.key}`}>{field.label}</label>
                  <div className="stepper">
                    <button
                      type="button"
                      className="step-btn"
                      aria-label={`Diminuir: ${field.label.toLowerCase()}`}
                      disabled={disabled || config[field.key] <= limits.min}
                      onClick={() => handleStep(field.key, -1)}
                    >
                      -
                    </button>
                    <input
                      id={`config-${field.key}`}
                      type="number"
                      inputMode="numeric"
                      min={limits.min}
                      max={limits.max}
                      step={1}
                      value={config[field.key]}
                      disabled={disabled}
                      onChange={(event) =>
                        handleConfigChange(field.key, event.target.value)
                      }
                    />
                    <button
                      type="button"
                      className="step-btn"
                      aria-label={`Aumentar: ${field.label.toLowerCase()}`}
                      disabled={disabled || config[field.key] >= limits.max}
                      onClick={() => handleStep(field.key, 1)}
                    >
                      +
                    </button>
                    <span className="field-unit" aria-hidden="true">
                      {field.unit}
                    </span>
                  </div>
                </div>
              )
            })}
            <div className="field field-sound">
              <span className="field-label" id="sound-label">
                Som no fim da fase
              </span>
              <label className="rocker" htmlFor="sound-toggle">
                <input
                  id="sound-toggle"
                  type="checkbox"
                  role="switch"
                  aria-labelledby="sound-label"
                  checked={soundEnabled}
                  onChange={(event) => setSoundEnabled(event.target.checked)}
                />
                <span className="rocker-body" aria-hidden="true">
                  <span className="rocker-side rocker-on">I</span>
                  <span className="rocker-side rocker-off">O</span>
                </span>
              </label>
              <p className="sound-note">
                Dois tons gerados no browser. Separador fechado, silêncio.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <p>
          Blocos de foco com pausas curtas e uma longa a fechar o ciclo. O
          registo vive em <code>localStorage</code>, neste navegador: sem conta,
          sem servidor, e limpar os dados do site apaga o caderno.
        </p>
      </footer>
    </div>
  )
}
