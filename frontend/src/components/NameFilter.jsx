import {useEffect, useRef, useState} from 'react'
import {api} from '../api'
import '../styles/Sidebar.css'

export default function NameFilter({resource, label, selectedId, onSelect, refreshKey = 0, displayName, onDetails,
  searchOnly = false, resourceLabel = resource, disabled = false}) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [nextPage, setNextPage] = useState(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const requestId = useRef(0)
  const morePending = useRef(false)

  useEffect(() => {
    const nextQuery = searchText.trim()
    if (!nextQuery || nextQuery === query) return
    const timeout = setTimeout(() => setQuery(nextQuery), 500)
    return () => clearTimeout(timeout)
  }, [searchText, query])

  useEffect(() => {
    let active = true
    requestId.current += 1
    morePending.current = false
    async function load() {
      try {
        setLoadingMore(false)
        setNextPage(null)
        setItems([])
        setLoading(true)
        setError(null)
        if (searchOnly && !query) return
        const data = await api[resource].listPage({
          query, page: 0, size: 10, ...(searchOnly ? {status: null} : {}),
        })
        if (!active) return
        setItems(data.content)
        setNextPage(data.page.totalPages > 1 ? 1 : null)
      } catch (err) {
        if (active) setError(`Failed to load ${resourceLabel}: ${err.message}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; requestId.current += 1 }
  }, [resource, resourceLabel, refreshKey, query, attempt, searchOnly])

  async function loadMore() {
    if (nextPage == null || morePending.current || loading) return
    const request = requestId.current
    morePending.current = true
    setLoadingMore(true)
    setError(null)
    try {
      const data = await api[resource].listPage({
        query, page: nextPage, size: 10, ...(searchOnly ? {status: null} : {}),
      })
      if (request !== requestId.current) return
      setItems((current) => [...current, ...data.content.filter((item) => !current.some((existing) => existing.id === item.id))])
      setNextPage(nextPage + 1 < data.page.totalPages ? nextPage + 1 : null)
    } catch (err) {
      if (request === requestId.current) setError(`Failed to load more ${resourceLabel}: ${err.message}`)
    } finally {
      if (request === requestId.current) {
        morePending.current = false
        setLoadingMore(false)
      }
    }
  }

  return (
    <section className="sidebar-section authors-section" aria-labelledby={`${resource}-title`}>
      <h3 id={`${resource}-title`}>{label}s</h3>
      <form className="author-search" role="search" aria-label={`${label} search`} onSubmit={(event) => {
        event.preventDefault()
        setQuery(searchText.trim())
        setAttempt((value) => value + 1)
      }}>
        <input type="search" aria-label={`Search ${resourceLabel} by full name`} placeholder={`Search ${resourceLabel}...`} disabled={disabled}
          value={searchText} onChange={(event) => {
            setSearchText(event.target.value)
            if (!event.target.value.trim()) setQuery('')
          }} />
        <button type="submit" aria-label={`Search ${resourceLabel}`} disabled={disabled}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="10" cy="10" r="6" /><path d="m15 15 6 6" />
          </svg>
        </button>
      </form>
      {loading && <p className="sidebar-message">Loading {resourceLabel}...</p>}
      {error && (
        <div className="sidebar-error" role="alert">
          <p>{error}</p>
          <button className="sidebar-retry" onClick={() => {
            if (nextPage != null) loadMore()
            else setAttempt((value) => value + 1)
          }} disabled={disabled}>Retry loading {resourceLabel}</button>
        </div>
      )}
      {!loading && !error && items.length === 0 && (!searchOnly || query) && <p className="sidebar-message">No {resourceLabel} found</p>}
      <ul className={`authors-list${resource === 'characters' ? ' characters-list' : ''}`}>
        {!loading && items.map((item) => (
          <li key={item.id} className={onDetails ? 'name-filter-row' : undefined}>
            <button className={`author-btn ${selectedId === item.id ? 'active' : ''}`}
              onClick={() => onSelect(selectedId === item.id ? null : item.id, item)} aria-pressed={selectedId === item.id} disabled={disabled}>
              <span className="author-name">{displayName ? displayName(item) : item.knownAs || item.fullName}</span>
            </button>
            {onDetails && <button type="button" className="sidebar-retry" aria-haspopup="dialog"
              aria-label={`About ${displayName ? displayName(item) : item.knownAs || item.fullName}`}
              onClick={(event) => onDetails(item.id, event)}>Info</button>}
          </li>
        ))}
        {nextPage != null && <li><button type="button" className="sidebar-retry" onClick={loadMore} disabled={loadingMore || disabled}>
          {loadingMore ? `Loading more ${resourceLabel}...` : `More ${resourceLabel}`}
        </button></li>}
      </ul>
    </section>
  )
}
