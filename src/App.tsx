import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CONFIG_LIMITS,
  PHASE_LABELS,
  createInitialState,
  durationMsForPhase,
  formatRemaining,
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

const PHASE_HINTS: Record<Phase, string> = {
  foco: 'Uma tarefa de cada vez. Sem telemóvel, sem separadores a mais.',
  'pausa-curta': 'Levanta-te, bebe água, olha para longe do ecrã.',
  'pausa-longa': 'Pausa a sério: sai da secretária e mexe o corpo.',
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
  { key: 'cyclesUntilLongBreak', label: 'Ciclos até à pausa longa', unit: 'focos' },
]

export default function App() {
  const [config, setConfig] = useState<PomodoroConfig>(() => loadConfig())
  const [timer, setTimer] = useState<TimerState>(() => createInitialState(loadConfig()))
  const [stats, setStats] = useState<Stats>(() => loadStats())
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundEnabled())
  const [announcement, setAnnouncement] = useState('Pronto para começar.')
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
  const historyMax = Math.max(1, ...history.map((day) => day.focusMinutes))

  useEffect(() => saveConfig(config), [config])
  useEffect(() => saveStats(stats), [stats])
  useEffect(() => saveSoundEnabled(soundEnabled), [soundEnabled])

  const handleFinished = useCallback((finishedPhase: Phase, focusCompleted: boolean) => {
    if (soundRef.current) playPhaseEndChime()
    if (focusCompleted) {
      const focusMinutes = configRef.current.focusMinutes
      setStats((previous) => recordFocusSession(previous, new Date(), focusMinutes))
      setAnnouncement(
        `Sessão de foco concluída. ${focusMinutes} minutos registados. Agora, pausa.`,
      )
    } else if (finishedPhase === 'pausa-longa') {
      setAnnouncement('Pausa longa terminada. Novo ciclo, quando estiveres pronto.')
    } else {
      setAnnouncement('Pausa terminada. De volta ao foco, quando estiveres pronto.')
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
        ? `${PHASE_LABELS[timer.phase]} retomado.`
        : `${PHASE_LABELS[timer.phase]} iniciado: ${formatRemaining(timer.remainingMs)}.`,
    )
  }

  const handlePause = () => {
    setTimer((previous) => pause(previous, Date.now()))
    setAnnouncement(`Em pausa. Faltam ${formatRemaining(remainingMs)}.`)
  }

  const handleSkip = () => {
    const result = skipPhase(timer, config)
    setTimer(result.state)
    setAnnouncement(
      `Fase saltada. Segue-se: ${PHASE_LABELS[result.state.phase]}, ${formatRemaining(result.state.remainingMs)}.`,
    )
  }

  const handleReset = () => {
    setTimer(reset(config))
    setAnnouncement('Temporizador reiniciado. Ciclo a zero, pronto para o foco.')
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

  const RING_RADIUS = 104
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS
  const ringOffset = RING_CIRCUMFERENCE * (1 - progress)
  const progressPercent = Math.round(progress * 100)

  return (
    <div className="page">
      <header className="masthead">
        <p className="masthead-kicker">Método Pomodoro · foco com pausas a sério</p>
        <h1 className="masthead-title">
          Temporizador
          <span className="masthead-title-accent"> de estudo</span>
        </h1>
        <p className="masthead-lede">
          Blocos de foco com pausas curtas e uma pausa longa a cada ciclo.
          As tuas sessões ficam guardadas neste navegador - sem conta, sem servidor.
        </p>
      </header>

      <main className="layout">
        <section className="timer-panel" aria-labelledby="timer-heading">
          <div className="panel-head">
            <span className="panel-index" aria-hidden="true">01</span>
            <h2 id="timer-heading" className="panel-title">
              {PHASE_LABELS[timer.phase]}
            </h2>
            <span
              className="cycle-dots"
              role="img"
              aria-label={`Ciclo: ${timer.completedFocusInCycle} de ${config.cyclesUntilLongBreak} focos concluídos`}
            >
              {Array.from({ length: config.cyclesUntilLongBreak }, (_, index) => (
                <span
                  key={index}
                  className={index < timer.completedFocusInCycle ? 'cycle-dot is-done' : 'cycle-dot'}
                  aria-hidden="true"
                />
              ))}
            </span>
          </div>

          <div className="ring-wrap">
            <svg
              className="ring"
              viewBox="0 0 240 240"
              role="progressbar"
              aria-label={`Progresso da fase de ${PHASE_LABELS[timer.phase].toLowerCase()}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercent}
              aria-valuetext={`${progressPercent}% decorrido, faltam ${formatRemaining(remainingMs)}`}
            >
              <circle className="ring-track" cx="120" cy="120" r={RING_RADIUS} />
              <circle
                className="ring-progress"
                cx="120"
                cy="120"
                r={RING_RADIUS}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="ring-center">
              <p className="clock" aria-label={`Tempo restante: ${formatRemaining(remainingMs)}`}>
                {formatRemaining(remainingMs)}
              </p>
              <p className="clock-phase">{PHASE_LABELS[timer.phase]}</p>
              <p className="clock-status">
                {isRunning ? 'A correr' : isPaused ? 'Em pausa' : 'Parado'}
              </p>
            </div>
          </div>

          <p className="phase-hint">{PHASE_HINTS[timer.phase]}</p>

          <div className="controls">
            {isRunning ? (
              <button type="button" className="btn btn-primary" onClick={handlePause}>
                Pausar
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleStartOrResume}>
                {isPaused ? 'Continuar' : 'Iniciar'}
              </button>
            )}
            <button type="button" className="btn" onClick={handleSkip}>
              Saltar fase
            </button>
            <button type="button" className="btn" onClick={handleReset}>
              Reiniciar
            </button>
          </div>

          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
          <p className="announcement" aria-hidden="true">
            {announcement}
          </p>
        </section>

        <div className="side">
          <section className="panel" aria-labelledby="settings-heading">
            <div className="panel-head">
              <span className="panel-index" aria-hidden="true">02</span>
              <h2 id="settings-heading" className="panel-title">
                Durações
              </h2>
            </div>
            <div className="settings-grid">
              {CONFIG_FIELDS.map((field) => (
                <div className="field" key={field.key}>
                  <label htmlFor={`config-${field.key}`}>{field.label}</label>
                  <div className="field-input">
                    <input
                      id={`config-${field.key}`}
                      type="number"
                      inputMode="numeric"
                      min={CONFIG_LIMITS[field.key].min}
                      max={CONFIG_LIMITS[field.key].max}
                      step={1}
                      value={config[field.key]}
                      disabled={timer.status !== 'parado'}
                      onChange={(event) => handleConfigChange(field.key, event.target.value)}
                    />
                    <span className="field-unit" aria-hidden="true">
                      {field.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <p className="panel-note">
              {timer.status === 'parado'
                ? 'As alterações aplicam-se já e ficam guardadas neste navegador.'
                : 'Para alterar as durações, reinicia ou salta até ficares parado.'}
            </p>

            <div className="sound-row">
              <label className="switch" htmlFor="sound-toggle">
                <input
                  id="sound-toggle"
                  type="checkbox"
                  role="switch"
                  checked={soundEnabled}
                  onChange={(event) => setSoundEnabled(event.target.checked)}
                />
                <span className="switch-track" aria-hidden="true">
                  <span className="switch-thumb" />
                </span>
                <span>Som no fim da fase</span>
              </label>
              <p className="panel-note">
                Sinal gerado no browser (WebAudio). Não são notificações do
                sistema: com o separador fechado, não há aviso.
              </p>
            </div>
          </section>

          <section className="panel" aria-labelledby="stats-heading">
            <div className="panel-head">
              <span className="panel-index" aria-hidden="true">03</span>
              <h2 id="stats-heading" className="panel-title">
                O teu registo
              </h2>
            </div>
            <dl className="stats-grid">
              <div className="stat">
                <dt>Sessões hoje</dt>
                <dd>{today.sessions}</dd>
              </div>
              <div className="stat">
                <dt>Foco hoje</dt>
                <dd>{formatFocusMinutes(today.focusMinutes)}</dd>
              </div>
              <div className="stat">
                <dt>Foco total</dt>
                <dd>{formatFocusMinutes(allTotals.focusMinutes)}</dd>
              </div>
              <div className="stat">
                <dt>Sessões no total</dt>
                <dd>{allTotals.sessions}</dd>
              </div>
            </dl>

            <h3 className="history-title">Últimos 7 dias</h3>
            <ul className="history">
              {history.map((day) => (
                <li className="history-row" key={day.date}>
                  <span className="history-date">{shortDateLabel(day.date)}</span>
                  <span
                    className="history-bar"
                    role="img"
                    aria-label={`${shortDateLabel(day.date)}: ${day.sessions} ${day.sessions === 1 ? 'sessão' : 'sessões'}, ${formatFocusMinutes(day.focusMinutes)} de foco`}
                  >
                    <span
                      className="history-fill"
                      style={{ width: `${(day.focusMinutes / historyMax) * 100}%` }}
                    />
                  </span>
                  <span className="history-value">
                    {day.sessions}× · {formatFocusMinutes(day.focusMinutes)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="panel-note">
              Só contam fases de foco que chegam ao fim - saltar não regista sessão.
            </p>
          </section>
        </div>
      </main>

      <footer className="footer">
        <p>
          Temporizador de Estudo - React + TypeScript. Dados apenas em{' '}
          <code>localStorage</code>, neste navegador. Limpar os dados do site
          apaga o histórico.
        </p>
      </footer>
    </div>
  )
}
