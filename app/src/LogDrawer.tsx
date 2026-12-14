import { TxHash } from './TxHash'
import { useState, type CSSProperties } from 'react'
import { LOG_DRAWER_WIDTH } from './layout'
import { canSee, type DomainState, type Viewer } from './domain'
import {
  buildLog,
  collectIds,
  type EntryBase,
  type LogOptions,
  type LogSectionData,
  type NestedEntry,
  type TopEntry,
} from './onchainLog'

function Chevron({ open }: { open: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 18,
        height: 18,
        flex: 'none',
        color: '#5c605d',
        transition: 'transform .15s ease',
        transform: `rotate(${open ? 90 : 0}deg)`,
      }}
    >
      <svg width="12" height="12" viewBox="0 0 12 12">
        <path
          d="M4 2l4 4-4 4"
          style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }}
        />
      </svg>
    </span>
  )
}

function SectionList({ section, nested }: { section: LogSectionData; nested: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: nested ? 3 : 4 }}>
      <span
        style={{
          fontSize: nested ? 10 : 11,
          fontWeight: 600,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: '#5c605d',
        }}
      >
        {section.title}
      </span>
      <ul style={{ margin: 0, paddingLeft: nested ? 14 : 16, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {section.items.map((item, i) => (
          <li
            key={i}
            style={{
              fontSize: nested ? 11 : 12,
              lineHeight: 1.45,
              fontFamily: "'IBM Plex Mono', monospace",
              wordBreak: 'break-word',
            }}
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

interface RowProps<E extends EntryBase> {
  entry: E
  viewers: readonly Viewer[]
  expanded: Set<string>
  toggle: (id: string) => void
}

function TopRow({ entry, viewers, expanded, toggle }: RowProps<TopEntry>) {
  const visible = canSee(viewers, entry.visibilityItem)
  const isOpen = expanded.has(entry.id)
  return (
    <li style={{ border: `1px solid ${isOpen ? '#1b1d1c' : '#e3e3dd'}`, borderRadius: 8, background: '#fff' }}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => toggle(entry.id)}
        style={{
          width: '100%',
          border: 0,
          background: 'transparent',
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          textAlign: 'left',
          color: '#1b1d1c',
          cursor: 'pointer',
          font: 'inherit',
        }}
      >
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', width: '100%' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Chevron open={isOpen} />
            {visible && (
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: '#5c605d' }}>
                {entry.tag} · {entry.txLabel}
                {entry.children.length > 0 ? ` · ${entry.children.length} nested calls` : ''}
              </span>
            )}
          </span>
          {visible && entry.block && (
            <span
              style={{
                display: 'inline-flex',
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                color: '#134a44',
                background: '#e4f0ee',
              }}
            >
              Committed · block {entry.block}
            </span>
          )}
        </span>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 600, wordBreak: 'break-word' }}>
          {visible ? entry.callName : 'encrypted transaction'}
        </span>
        <span style={{ fontSize: 12, color: visible ? '#3d403e' : '#5c605d' }}>
          {visible
            ? entry.summary
            : `Not visible to the selected viewer: only the transaction hash is public. ${entry.txHash}`.trimEnd()}
        </span>
      </button>
      {isOpen && visible && (
        <div
          style={{
            padding: '0 14px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            borderTop: '1px solid #efefea',
            paddingTop: 10,
          }}
        >
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '70px minmax(0, 1fr)', gap: '4px 10px', fontSize: 12 }}>
            <dt style={{ color: '#5c605d' }}>Caller</dt>
            <dd style={{ margin: 0 }}>{entry.caller}</dd>
            {entry.txHash && (
              <>
                <dt style={{ color: '#5c605d' }}>Tx hash</dt>
                <dd style={{ margin: 0, fontFamily: "'IBM Plex Mono', monospace", wordBreak: 'break-all' }}><TxHash hash={entry.txHash} /></dd>
              </>
            )}
          </dl>
          {entry.sections.map((s) => (
            <SectionList key={s.title} section={s} nested={false} />
          ))}
          {entry.note && (
            <p
              style={{
                margin: 0,
                fontSize: 12,
                lineHeight: 1.45,
                color: '#3d403e',
                background: '#f3f3ef',
                borderRadius: 6,
                padding: '8px 10px',
              }}
            >
              {entry.note}
            </p>
          )}
        </div>
      )}
      {entry.children.length > 0 && (
        <div
          style={{
            margin: '0 12px 12px 22px',
            paddingLeft: 14,
            borderLeft: '2px solid #c27a24',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#7a4712' }}>
            Nested calls · one atomic transaction
          </span>
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {entry.children.map((child) => (
              <NestedRow key={child.id} entry={child} viewers={viewers} expanded={expanded} toggle={toggle} />
            ))}
          </ol>
        </div>
      )}
    </li>
  )
}

function NestedRow({ entry, viewers, expanded, toggle }: RowProps<NestedEntry>) {
  const visible = canSee(viewers, entry.visibilityItem)
  const isOpen = expanded.has(entry.id)
  return (
    <li
      style={{
        border: `1px solid ${isOpen ? '#1b1d1c' : '#e3e3dd'}`,
        borderRadius: 8,
        background: isOpen ? '#ffffff' : '#fcfcfa',
      }}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => toggle(entry.id)}
        style={{
          width: '100%',
          border: 0,
          background: 'transparent',
          padding: '8px 10px',
          display: 'flex',
          gap: 10,
          alignItems: 'flex-start',
          textAlign: 'left',
          color: '#1b1d1c',
          cursor: 'pointer',
          font: 'inherit',
        }}
      >
        <span
          style={{
            flex: 'none',
            width: 20,
            height: 20,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 700,
            color: '#7a4712',
            background: '#fbefdc',
          }}
        >
          {entry.letter}
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 600, wordBreak: 'break-word' }}>
            {visible ? entry.callName : 'encrypted transaction'}
          </span>
          <span style={{ fontSize: 12, color: '#3d403e' }}>
            {visible
              ? entry.summary
              : `Not visible to the selected viewer: only the transaction hash is public. ${entry.txHash}`.trimEnd()}
          </span>
          {visible && <span style={{ fontSize: 11, color: '#5c605d' }}>{entry.caller}</span>}
        </span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex' }}>
          <Chevron open={isOpen} />
        </span>
      </button>
      {isOpen && visible && (
        <div style={{ padding: '8px 10px 10px 40px', display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid #efefea' }}>
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '60px minmax(0, 1fr)', gap: '3px 8px', fontSize: 11 }}>
            <dt style={{ color: '#5c605d' }}>Caller</dt>
            <dd style={{ margin: 0 }}>{entry.caller}</dd>
            {entry.txHash && (
              <>
                <dt style={{ color: '#5c605d' }}>Tx hash</dt>
                <dd style={{ margin: 0, fontFamily: "'IBM Plex Mono', monospace", wordBreak: 'break-all' }}><TxHash hash={entry.txHash} /></dd>
              </>
            )}
          </dl>
          {entry.sections.map((s) => (
            <SectionList key={s.title} section={s} nested />
          ))}
          {entry.note && (
            <p
              style={{
                margin: 0,
                fontSize: 11,
                lineHeight: 1.45,
                color: '#3d403e',
                background: '#f3f3ef',
                borderRadius: 6,
                padding: '6px 8px',
              }}
            >
              {entry.note}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

const drawerStyle: CSSProperties = {
  position: 'fixed',
  top: 0,
  right: 0,
  bottom: 0,
  width: LOG_DRAWER_WIDTH,
  maxWidth: '100%',
  zIndex: 60,
  background: '#fbfbf9',
  borderLeft: '1px solid #c9c9c2',
  boxShadow: '-12px 0 32px rgba(0,0,0,0.12)',
  display: 'flex',
  flexDirection: 'column',
}

export interface LogDrawerProps {
  open: boolean
  onClose: () => void
  state: DomainState
  viewers: readonly Viewer[]
  options?: LogOptions
  top?: number
}

function useExpandedIdsOfEntriesStillInTheLog(state: DomainState, options: LogOptions | undefined) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [prevState, setPrevState] = useState(state)

  if (state !== prevState) {
    setPrevState(state)
    const activeIds = collectIds(buildLog(state, options))
    setExpanded((prev) => {
      let changed = false
      const next = new Set<string>()
      prev.forEach((id) => {
        if (activeIds.has(id)) next.add(id)
        else changed = true
      })
      return changed ? next : prev
    })
  }

  return [expanded, setExpanded] as const
}

export default function LogDrawer({ open, onClose, state, viewers, options, top = 0 }: LogDrawerProps) {
  const [expanded, setExpanded] = useExpandedIdsOfEntriesStillInTheLog(state, options)

  if (!open) {
    return null
  }

  const topEntries = buildLog(state, options)

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <aside aria-labelledby="log-drawer-heading" style={{ ...drawerStyle, top }}>
      <div
        style={{
          padding: '16px 18px',
          borderBottom: '1px solid #e3e3dd',
          background: '#fff',
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          alignItems: 'flex-start',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <h2 id="log-drawer-heading" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            On-chain execution log
          </h2>
          <span style={{ fontSize: 12, color: '#5c605d' }}>
            Private calls, notes, nullifiers and encrypted logs · newest first
          </span>
        </div>
        <button
          type="button"
          aria-label="Close log"
          onClick={onClose}
          style={{
            width: 40,
            height: 40,
            flex: 'none',
            borderRadius: 8,
            border: '1px solid #e3e3dd',
            background: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" style={{ stroke: '#1b1d1c', strokeWidth: 1.6, strokeLinecap: 'round', fill: 'none' }} />
          </svg>
        </button>
      </div>
      <ol
        aria-live="polite"
        style={{
          margin: 0,
          padding: 14,
          listStyle: 'none',
          overflow: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {topEntries.length === 0 ? (
          <li style={{ fontSize: 13, color: '#5c605d', padding: '8px 4px' }}>
            No on-chain activity yet. Take the first step to start the log.
          </li>
        ) : (
          topEntries.map((entry) => (
            <TopRow key={entry.id} entry={entry} viewers={viewers} expanded={expanded} toggle={toggle} />
          ))
        )}
      </ol>
    </aside>
  )
}
