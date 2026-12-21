import type { QuestionState } from '../agent/store'

/**
 * The agent's question in the chat (5.4, mockup B `.ask`): an amber card, the question in weight 600
 * and the options as numbered buttons; a multi-choice question toggles them. Questions come one after
 * another; an answered card stays dimmed with its picks marked.
 */
export function QuestionCard({
  question,
  waiting,
  onPick
}: {
  question: QuestionState
  /** The agent waits for the answer; a stopped or ended run leaves the card closed. */
  waiting: boolean
  onPick: (option: number) => void
}) {
  const shown = question.questions.slice(0, question.index + 1)
  const open = waiting && !question.answered
  return (
    <div
      data-question
      className={`flex flex-col gap-sm rounded-card border border-amber/55 bg-amber/7 p-3.5 ${
        open ? '' : 'opacity-60'
      }`}
    >
      {shown.map((asked, at) => {
        const active = open && at === question.index
        const picked = active ? question.picks : (question.chosen[at] ?? [])
        return (
          <fieldset key={asked.question} disabled={!active} className="flex flex-col gap-sm">
            <legend className="mb-0.5 font-semibold">{asked.question}</legend>
            {asked.options.map((option, index) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={asked.multiSelect || !active ? picked.includes(index) : undefined}
                onClick={() => onPick(index)}
                className={`flex min-h-9 w-full items-center gap-2.5 rounded-control border bg-surface px-3 py-1.5 text-left transition-[border-color,translate] duration-150 ease-out enabled:cursor-pointer enabled:hover:border-amber enabled:active:translate-y-px motion-reduce:transition-none ${
                  picked.includes(index) ? 'border-amber' : 'border-hairline'
                }`}
              >
                <kbd className="w-3 flex-none font-sans text-label font-normal text-text-muted">
                  {index + 1}
                </kbd>
                <span className="flex flex-col">
                  {option.label}
                  {option.description && (
                    <span className="text-label font-normal text-text-muted">
                      {option.description}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </fieldset>
        )
      })}
    </div>
  )
}
