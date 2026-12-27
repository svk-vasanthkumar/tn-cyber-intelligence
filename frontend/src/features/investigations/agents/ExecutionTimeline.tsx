import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AgentName,
  ExecutionTimelineEvent,
} from '../../../types/domain/models'
import { WORKFLOW_AGENTS } from '../../../services/mock/workflowDefinition'
import { Select } from '../../../components/ui/Controls'
import { Card, EmptyState } from '../../../components/ui/Display'
import {
  formatIstDateTime,
  statusLabel,
  statusTone,
} from '../../dashboard/utils/format'

const categories: ExecutionTimelineEvent['category'][] = [
  'lifecycle',
  'agent',
  'fallback',
  'skip',
  'error',
  'cancel',
]

export function ExecutionTimeline({
  events,
}: {
  events: ExecutionTimelineEvent[]
}) {
  const { t, i18n } = useTranslation()
  const [category, setCategory] = useState('')
  const [agent, setAgent] = useState<AgentName | ''>('')

  const filtered = useMemo(
    () =>
      events.filter(
        (ev) =>
          (!category || ev.category === category) &&
          (!agent || ev.agent === agent),
      ),
    [events, category, agent],
  )

  return (
    <Card className="agt-panel">
      <div className="agt-panel-head">
        <h2>{t('agents.timeline.title')}</h2>
        <small>{filtered.length}</small>
      </div>

      <div className="agt-filters-row">
        <Select
          label={t('agents.timeline.filterCategory')}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{t('agents.timeline.allCategories')}</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {t('agents.timeline.categories.' + cat)}
            </option>
          ))}
        </Select>
        <Select
          label={t('agents.timeline.filterAgent')}
          value={agent}
          onChange={(e) => setAgent(e.target.value as AgentName | '')}
        >
          <option value="">{t('agents.timeline.allAgents')}</option>
          {WORKFLOW_AGENTS.map((def) => (
            <option key={def.id} value={def.id}>
              {t('agents.names.' + def.id)}
            </option>
          ))}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={t('agents.timeline.empty')} />
      ) : (
        <ul className="agt-timeline">
          {filtered.map((ev) => (
            <li key={ev.id} className="agt-timeline-item">
              <div className="agt-timeline-main">
                <strong>{ev.message}</strong>
                <small>
                  {t('agents.timeline.categories.' + ev.category)}
                  {ev.agent ? ` · ${t('agents.names.' + ev.agent)}` : ''}
                </small>
              </div>
              <div className="agt-timeline-meta">
                <span
                  className="agt-badge"
                  style={{ ['--tone' as string]: statusTone(ev.status) }}
                >
                  {statusLabel(ev.status, t)}
                </span>
                <small>{formatIstDateTime(ev.timestamp, i18n.language)}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
