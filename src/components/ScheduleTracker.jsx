import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

const FIELDS = [
  ['week', 'Week', 'text'], ['phase_sprint', 'Phase / Sprint', 'text'],
  ['task_deliverable', 'Task / Deliverable', 'textarea'],
  ['start_date', 'Start Date', 'date'], ['end_date', 'End Date', 'date'],
  ['status', 'Status', 'status'], ['what_is_pending', 'What is Pending?', 'textarea'],
  ['dependency_owner', 'Dependency Owner', 'text'],
  ['client_owner', 'Client Owner', 'client'], ['internal_owner', 'Internal Owner', 'internal'],
  ['revised_start', 'Revised Start', 'date'], ['revised_end', 'Revised End', 'date'],
]
const DATE_FIELDS = ['start_date', 'end_date', 'revised_start', 'revised_end']
const STATUSES = ['Not Started', 'In Progress', 'On Hold', 'Completed', 'Cancelled']
const inputStyle = { width: '100%', minWidth: 115, boxSizing: 'border-box', padding: 8, border: '1px solid #cbd5e1', borderRadius: 4, background: 'transparent', font: 'inherit', fontSize: 13 }

const STATUS_COLORS = {
  'Not Started': '#f1f5f9',
  'In Progress': '#eaf3ff',
  'On Hold': '#fff5df',
  'Completed': '#eaf7ee',
  'Cancelled': '#fceeee',
}

function parseLocalDate(value) {
  if (!value) return null
  const parts = String(value).slice(0, 10).split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null
  const date = new Date(parts[0], parts[1] - 1, parts[2])
  return Number.isNaN(date.getTime()) ? null : date
}

function isInCurrentWeek(item) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const monday = new Date(today)
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const start = parseLocalDate(item.revised_start || item.start_date)
  const end = parseLocalDate(item.revised_end || item.end_date)
  const first = start || end
  const last = end || start
  return Boolean(first && last && first <= sunday && last >= monday)
}

function ScheduleTracker() {
  const [trackers, setTrackers] = useState([])
  const [selectedTracker, setSelectedTracker] = useState('')
  const [items, setItems] = useState([])
  const [owners, setOwners] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [saveStates, setSaveStates] = useState({})
  const [filters, setFilters] = useState({ status: '', client_owner: '', internal_owner: '', start_date: '', end_date: '' })
  const [showAddForm, setShowAddForm] = useState(false)
  const [newItem, setNewItem] = useState({ task_deliverable: '', week: '', phase_sprint: '', start_date: '', end_date: '', status: 'Not Started', what_is_pending: '', dependency_owner: '', client_owner: '', internal_owner: '', revised_start: '', revised_end: '' })
  const [addingItem, setAddingItem] = useState(false)
  const timers = useRef({})
  const pending = useRef({})
  const latestItems = useRef([])
  latestItems.current = items

  useEffect(() => { loadTrackers() }, [])
  useEffect(() => {
    if (!selectedTracker) { setItems([]); setOwners([]); return }
    loadItems(selectedTracker)
    loadOwners(selectedTracker)
    return () => {
      Object.values(timers.current).forEach(clearTimeout)
      timers.current = {}
      pending.current = {}
    }
  }, [selectedTracker])

  async function loadTrackers() {
    setLoading(true)
    const { data, error } = await supabase.from('schedule_trackers')
      .select('id, tracker_name, project_id').eq('is_active', true).order('created_at', { ascending: false })
    if (error) setError(error.message)
    else { setTrackers(data || []); if (data?.length) setSelectedTracker(data[0].id) }
    setLoading(false)
  }

  async function loadItems(id) {
    setLoading(true); setError('')
    const { data, error } = await supabase.from('schedule_items').select('*')
      .eq('tracker_id', id).order('sort_order', { ascending: true })
    if (error) { setError(error.message); setItems([]) } else setItems(data || [])
    setLoading(false)
  }

  async function loadOwners(id) {
    const tracker = trackers.find(t => t.id === id)
    if (!tracker?.project_id) return
    const { data, error } = await supabase.from('project_owners')
      .select('owner_name, owner_type').eq('project_id', tracker.project_id)
      .eq('is_active', true).order('owner_name')
    if (error) setError(error.message)
    else setOwners(data || [])
  }

  function changeCell(item, field, value) {
    setItems(current => current.map(row => row.id === item.id ? { ...row, [field]: value } : row))
    pending.current[item.id] = { ...(pending.current[item.id] || {}), [field]: value }
    setSaveStates(current => ({ ...current, [item.id]: 'Unsaved changes' }))
    clearTimeout(timers.current[item.id])
    timers.current[item.id] = setTimeout(() => saveRow(item.id), 800)
  }

  async function saveRow(id) {
    const changes = pending.current[id]
    if (!changes || !Object.keys(changes).length) return
    const snapshot = { ...changes }
    pending.current[id] = {}
    setSaveStates(current => ({ ...current, [id]: 'Saving...' }))
    const { error: updateError } = await supabase.from('schedule_items')
      .update({ ...snapshot, updated_at: new Date().toISOString() }).eq('id', id)
    if (updateError) {
      pending.current[id] = { ...snapshot, ...(pending.current[id] || {}) }
      setSaveStates(current => ({ ...current, [id]: 'Save failed' }))
      setError('Could not save ' + id + ': ' + updateError.message)
      return
    }
    const original = latestItems.current.find(row => row.id === id) || {}
    const history = DATE_FIELDS.filter(field => Object.hasOwn(snapshot, field) && (original[field] || null) !== (snapshot[field] || null))
      .map(field => ({ schedule_item_id: id, date_field: field, previous_date: original[field] || null, new_date: snapshot[field] || null, change_reason: 'Updated in schedule tracker' }))
    if (history.length) {
      const { data: auth } = await supabase.auth.getUser()
      const rows = history.map(row => ({ ...row, changed_by: auth?.user?.id || null }))
      const { error: historyError } = await supabase.from('date_revision_history').insert(rows)
      if (historyError) setError('Schedule saved, but date history could not be recorded: ' + historyError.message)
    }
    if (Object.keys(pending.current[id] || {}).length) {
      setSaveStates(current => ({ ...current, [id]: 'Unsaved changes' }))
      timers.current[id] = setTimeout(() => saveRow(id), 250)
    } else {
      delete pending.current[id]
      setSaveStates(current => ({ ...current, [id]: 'Saved' }))
    }
  }

  async function addActionItem(event) {
    event.preventDefault()
    if (!selectedTracker || !newItem.task_deliverable.trim()) {
      setError('Task / Deliverable is required.')
      return
    }
    setAddingItem(true)
    setError('')
    const tracker = trackers.find(t => t.id === selectedTracker)
    const { data: project, error: projectError } = await supabase
      .from('projects').select('project_code').eq('id', tracker.project_id).single()
    if (projectError || !project) {
      setError('Could not identify the project: ' + (projectError?.message || 'Project not found'))
      setAddingItem(false)
      return
    }
    const prefix = project.project_code + '-'
    const { data: existingIds, error: idsError } = await supabase
      .from('schedule_items').select('item_id').like('item_id', prefix + '%')
    if (idsError) {
      setError('Could not generate an Item ID: ' + idsError.message)
      setAddingItem(false)
      return
    }
    const highestNumber = (existingIds || []).reduce((max, row) => {
      const parts = String(row.item_id || '').split('-')
      const suffix = Number(parts[parts.length - 1])
      return Number.isFinite(suffix) ? Math.max(max, suffix) : max
    }, 0)
    const itemId = prefix + String(highestNumber + 1).padStart(3, '0')
    const maxSortOrder = items.reduce((max, row) => Math.max(max, Number(row.sort_order) || 0), 0)
    const payload = {
      ...newItem,
      task_deliverable: newItem.task_deliverable.trim(),
      tracker_id: selectedTracker,
      item_id: itemId,
      sort_order: maxSortOrder + 1,
    }
    const { data, error: insertError } = await supabase.from('schedule_items').insert(payload).select().single()
    if (insertError) setError('Could not add action item: ' + insertError.message)
    else {
      setItems(current => [...current, data])
      setSaveStates(current => ({ ...current, [data.id]: 'Saved' }))
      setNewItem({ task_deliverable: '', week: '', phase_sprint: '', start_date: '', end_date: '', status: 'Not Started', what_is_pending: '', dependency_owner: '', client_owner: '', internal_owner: '', revised_start: '', revised_end: '' })
      setShowAddForm(false)
    }
    setAddingItem(false)
  }

  function editor(item, field, type) {') + '(\\d+)
    const value = item[field] ?? ''
    if (type === 'status' || type === 'client' || type === 'internal') {
      const options = type === 'status' ? STATUSES : owners.filter(o => o.owner_type === (type === 'client' ? 'CLIENT' : 'INTERNAL')).map(o => o.owner_name)
      return <select value={value} onChange={e => changeCell(item, field, e.target.value)} style={inputStyle}>
        <option value="">Select {type === 'client' ? 'client owner' : type === 'internal' ? 'internal owner' : 'status'}</option>
        {value && !options.includes(value) && <option value={value}>{value} (inactive/not listed)</option>}
        {options.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    }
    if (type === 'textarea') return <textarea rows={2} value={value} onChange={e => changeCell(item, field, e.target.value)} style={{ ...inputStyle, minWidth: 220, resize: 'vertical' }} />
    return <input type={type} value={value} onChange={e => changeCell(item, field, e.target.value)} style={inputStyle} />
  }

  const trackerName = trackers.find(t => t.id === selectedTracker)?.tracker_name || ''
  const filteredItems = items.filter(item =>
    (!filters.status || item.status === filters.status) &&
    (!filters.client_owner || item.client_owner === filters.client_owner) &&
    (!filters.internal_owner || item.internal_owner === filters.internal_owner) &&
    (!filters.start_date || item.start_date === filters.start_date) &&
    (!filters.end_date || item.end_date === filters.end_date)
  )
  const filterInputStyle = { ...inputStyle, minWidth: 150, background: '#fff' }
  const clientOwners = owners.filter(o => o.owner_type === 'CLIENT').map(o => o.owner_name)
  const internalOwners = owners.filter(o => o.owner_type === 'INTERNAL').map(o => o.owner_name)
  return <main style={{ padding: 28, width: '100%', boxSizing: 'border-box' }}>
    <h1 style={{ marginBottom: 8 }}>Schedule Tracker</h1>
    <p style={{ color: '#64748b', marginBottom: 24 }}>Edit schedule items directly in the grid. Changes save automatically.</p>
    <section style={{ background: '#fff', padding: 20, border: '1px solid #e2e8f0', borderRadius: 10, marginBottom: 20 }}>
      <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Select Schedule Tracker</label>
      <select value={selectedTracker} onChange={e => setSelectedTracker(e.target.value)} style={{ ...inputStyle, maxWidth: 500, padding: 11 }}>
        <option value="">Select a tracker</option>
        {trackers.map(t => <option key={t.id} value={t.id}>{t.tracker_name}</option>)}
      </select>
    </section>
    {error && <p style={{ color: '#b91c1c', background: '#fef2f2', padding: 12, borderRadius: 6 }}>{error}</p>}
    {loading ? <p>Loading schedule...</p> : selectedTracker ? <>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <div><h2 style={{ margin: 0 }}>{trackerName}</h2><p style={{ color: '#64748b', margin: '6px 0 0' }}>{filteredItems.length} of {items.length} schedule items</p></div>
        <span style={{ color: '#64748b', fontSize: 13 }}>Auto-save: 0.8 seconds after you stop editing a row.</span>
      </div>
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <strong>Filter Schedule Items</strong>
          <button type="button" onClick={() => setFilters({ status: '', client_owner: '', internal_owner: '', start_date: '', end_date: '' })} style={{ border: '1px solid #cbd5e1', borderRadius: 5, background: '#fff', padding: '7px 12px', cursor: 'pointer' }}>Clear Filters</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
          <label style={filterLabelStyle}>Status
            <select value={filters.status} onChange={e => setFilters(v => ({ ...v, status: e.target.value }))} style={filterInputStyle}>
              <option value="">All statuses</option>
              {STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label style={filterLabelStyle}>Client Owner
            <select value={filters.client_owner} onChange={e => setFilters(v => ({ ...v, client_owner: e.target.value }))} style={filterInputStyle}>
              <option value="">All client owners</option>
              {clientOwners.map(owner => <option key={owner} value={owner}>{owner}</option>)}
            </select>
          </label>
          <label style={filterLabelStyle}>Internal Owner
            <select value={filters.internal_owner} onChange={e => setFilters(v => ({ ...v, internal_owner: e.target.value }))} style={filterInputStyle}>
              <option value="">All internal owners</option>
              {internalOwners.map(owner => <option key={owner} value={owner}>{owner}</option>)}
            </select>
          </label>
          <label style={filterLabelStyle}>Start Date
            <input type="date" value={filters.start_date} onChange={e => setFilters(v => ({ ...v, start_date: e.target.value }))} style={filterInputStyle} />
          </label>
          <label style={filterLabelStyle}>End Date
            <input type="date" value={filters.end_date} onChange={e => setFilters(v => ({ ...v, end_date: e.target.value }))} style={filterInputStyle} />
          </label>
        </div>
      </section>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <button type="button" onClick={() => setShowAddForm(value => !value)} style={{ background: '#1d4ed8', color: '#fff', border: 0, borderRadius: 6, padding: '10px 16px', fontWeight: 600, cursor: 'pointer' }}>
          {showAddForm ? 'Cancel' : '+ Add Action Item'}
        </button>
      </div>
      {showAddForm && <form onSubmit={addActionItem} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 10, padding: 16, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>New Action Item</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          {FIELDS.map(([field, label, type]) => <label key={field} style={filterLabelStyle}>{label}
            {type === 'status' || type === 'client' || type === 'internal'
              ? <select value={newItem[field]} onChange={e => setNewItem(v => ({ ...v, [field]: e.target.value }))} style={filterInputStyle}>
                  <option value="">Select {label}</option>
                  {(type === 'status' ? STATUSES : owners.filter(o => o.owner_type === (type === 'client' ? 'CLIENT' : 'INTERNAL')).map(o => o.owner_name)).map(option => <option key={option} value={option}>{option}</option>)}
                </select>
              : type === 'textarea'
                ? <textarea required={field === 'task_deliverable'} rows={2} value={newItem[field]} onChange={e => setNewItem(v => ({ ...v, [field]: e.target.value }))} style={{ ...filterInputStyle, minWidth: 190 }} />
                : <input type={type} value={newItem[field]} onChange={e => setNewItem(v => ({ ...v, [field]: e.target.value }))} style={filterInputStyle} />}
          </label>)}
        </div>
        <p style={{ color: '#64748b', fontSize: 12 }}>Item ID will be generated automatically when the item is saved.</p>
        <button type="submit" disabled={addingItem} style={{ background: '#15803d', color: '#fff', border: 0, borderRadius: 6, padding: '9px 16px', fontWeight: 600, cursor: addingItem ? 'wait' : 'pointer' }}>{addingItem ? 'Adding...' : 'Add Action Item'}</button>
      </form>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 10, fontSize: 12, color: '#475569' }}>
        {Object.entries(STATUS_COLORS).map(([status, color]) => <span key={status} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: color, border: '1px solid #cbd5e1' }} />{status}</span>)}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 4, height: 14, background: '#2563eb', borderRadius: 2 }} />Current week</span>
      </div>
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto', maxHeight: '72vh', width: '100%' }}>
        <table style={{ width: '100%', minWidth: 2300, borderCollapse: 'separate', borderSpacing: 0, textAlign: 'left' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
            <tr>{['Item ID', ...FIELDS.map(f => f[1]), 'Save Status', 'Action'].map(label => <th key={label} style={{ padding: 10, borderBottom: '1px solid #cbd5e1', whiteSpace: 'nowrap', fontSize: 12, background: '#f1f5f9' }}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {filteredItems.map(item => {
              const rowColor = STATUS_COLORS[item.status] || '#ffffff'
              const currentWeek = isInCurrentWeek(item)
              const rowCellStyle = { ...cellStyle, background: rowColor, borderTop: currentWeek ? '2px solid #2563eb' : undefined, borderBottom: currentWeek ? '2px solid #2563eb' : cellStyle.borderBottom }
              return <tr key={item.id} style={{ background: rowColor }}>
              <td style={{ ...rowCellStyle, fontWeight: 700, borderLeft: currentWeek ? '4px solid #2563eb' : '4px solid transparent', whiteSpace: 'nowrap' }}>{item.item_id}{currentWeek && <div style={{ color: '#1d4ed8', fontSize: 10, fontWeight: 700, marginTop: 3 }}>THIS WEEK</div>}</td>
              {FIELDS.map(([field, label, type]) => <td key={field} style={rowCellStyle}>{editor(item, field, type)}</td>)}
              <td style={{ ...rowCellStyle, minWidth: 110, color: saveStates[item.id] === 'Save failed' ? '#b91c1c' : '#64748b' }}>{saveStates[item.id] || 'Saved'}</td>
              <td style={rowCellStyle}><button type="button" onClick={() => deleteActionItem(item)} style={{ color: '#b91c1c', background: '#fff', border: '1px solid #fecaca', borderRadius: 5, padding: '6px 9px', cursor: 'pointer' }}>Delete</button></td>
            </tr>
            })}
            {!filteredItems.length && <tr><td colSpan={FIELDS.length + 3} style={{ padding: 24, textAlign: 'center' }}>{items.length ? 'No schedule items match the selected filters.' : 'No schedule items found.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </> : <p>No active schedule trackers found. Import a schedule to get started.</p>}
  </main>
}

const filterLabelStyle = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600, color: '#334155' }
const cellStyle = { padding: 7, borderBottom: '1px solid #e2e8f0', verticalAlign: 'middle' }
export default ScheduleTracker
))
      return match ? Math.max(max, Number(match[1])) : max
    }, 0)
    const itemId = prefix + String(highestNumber + 1).padStart(3, '0')
    const maxSortOrder = items.reduce((max, row) => Math.max(max, Number(row.sort_order) || 0), 0)
    const payload = {
      ...newItem,
      task_deliverable: newItem.task_deliverable.trim(),
      tracker_id: selectedTracker,
      item_id: itemId,
      sort_order: maxSortOrder + 1,
    }
    const { data, error: insertError } = await supabase.from('schedule_items').insert(payload).select().single()
    if (insertError) setError('Could not add action item: ' + insertError.message)
    else {
      setItems(current => [...current, data])
      setSaveStates(current => ({ ...current, [data.id]: 'Saved' }))
      setNewItem({ task_deliverable: '', week: '', phase_sprint: '', start_date: '', end_date: '', status: 'Not Started', what_is_pending: '', dependency_owner: '', client_owner: '', internal_owner: '', revised_start: '', revised_end: '' })
      setShowAddForm(false)
    }
    setAddingItem(false)
  }

  async function deleteActionItem(item) {
    const confirmed = window.confirm('Delete ' + item.item_id + ' - ' + item.task_deliverable + '? This action cannot be undone.')
    if (!confirmed) return
    clearTimeout(timers.current[item.id])
    delete timers.current[item.id]
    delete pending.current[item.id]
    const { error: deleteError } = await supabase.from('schedule_items').delete().eq('id', item.id)
    if (deleteError) {
      setError('Could not delete ' + item.item_id + ': ' + deleteError.message)
      return
    }
    setItems(current => current.filter(row => row.id !== item.id))
    setSaveStates(current => {
      const next = { ...current }
      delete next[item.id]
      return next
    })
  }

  function editor(item, field, type) {
    const value = item[field] ?? ''
    if (type === 'status' || type === 'client' || type === 'internal') {
      const options = type === 'status' ? STATUSES : owners.filter(o => o.owner_type === (type === 'client' ? 'CLIENT' : 'INTERNAL')).map(o => o.owner_name)
      return <select value={value} onChange={e => changeCell(item, field, e.target.value)} style={inputStyle}>
        <option value="">Select {type === 'client' ? 'client owner' : type === 'internal' ? 'internal owner' : 'status'}</option>
        {value && !options.includes(value) && <option value={value}>{value} (inactive/not listed)</option>}
        {options.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    }
    if (type === 'textarea') return <textarea rows={2} value={value} onChange={e => changeCell(item, field, e.target.value)} style={{ ...inputStyle, minWidth: 220, resize: 'vertical' }} />
    return <input type={type} value={value} onChange={e => changeCell(item, field, e.target.value)} style={inputStyle} />
  }

  const trackerName = trackers.find(t => t.id === selectedTracker)?.tracker_name || ''
  const filteredItems = items.filter(item =>
    (!filters.status || item.status === filters.status) &&
    (!filters.client_owner || item.client_owner === filters.client_owner) &&
    (!filters.internal_owner || item.internal_owner === filters.internal_owner) &&
    (!filters.start_date || item.start_date === filters.start_date) &&
    (!filters.end_date || item.end_date === filters.end_date)
  )
  const filterInputStyle = { ...inputStyle, minWidth: 150, background: '#fff' }
  const clientOwners = owners.filter(o => o.owner_type === 'CLIENT').map(o => o.owner_name)
  const internalOwners = owners.filter(o => o.owner_type === 'INTERNAL').map(o => o.owner_name)
  return <main style={{ padding: 28, width: '100%', boxSizing: 'border-box' }}>
    <h1 style={{ marginBottom: 8 }}>Schedule Tracker</h1>
    <p style={{ color: '#64748b', marginBottom: 24 }}>Edit schedule items directly in the grid. Changes save automatically.</p>
    <section style={{ background: '#fff', padding: 20, border: '1px solid #e2e8f0', borderRadius: 10, marginBottom: 20 }}>
      <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Select Schedule Tracker</label>
      <select value={selectedTracker} onChange={e => setSelectedTracker(e.target.value)} style={{ ...inputStyle, maxWidth: 500, padding: 11 }}>
        <option value="">Select a tracker</option>
        {trackers.map(t => <option key={t.id} value={t.id}>{t.tracker_name}</option>)}
      </select>
    </section>
    {error && <p style={{ color: '#b91c1c', background: '#fef2f2', padding: 12, borderRadius: 6 }}>{error}</p>}
    {loading ? <p>Loading schedule...</p> : selectedTracker ? <>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <div><h2 style={{ margin: 0 }}>{trackerName}</h2><p style={{ color: '#64748b', margin: '6px 0 0' }}>{filteredItems.length} of {items.length} schedule items</p></div>
        <span style={{ color: '#64748b', fontSize: 13 }}>Auto-save: 0.8 seconds after you stop editing a row.</span>
      </div>
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <strong>Filter Schedule Items</strong>
          <button type="button" onClick={() => setFilters({ status: '', client_owner: '', internal_owner: '', start_date: '', end_date: '' })} style={{ border: '1px solid #cbd5e1', borderRadius: 5, background: '#fff', padding: '7px 12px', cursor: 'pointer' }}>Clear Filters</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
          <label style={filterLabelStyle}>Status
            <select value={filters.status} onChange={e => setFilters(v => ({ ...v, status: e.target.value }))} style={filterInputStyle}>
              <option value="">All statuses</option>
              {STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label style={filterLabelStyle}>Client Owner
            <select value={filters.client_owner} onChange={e => setFilters(v => ({ ...v, client_owner: e.target.value }))} style={filterInputStyle}>
              <option value="">All client owners</option>
              {clientOwners.map(owner => <option key={owner} value={owner}>{owner}</option>)}
            </select>
          </label>
          <label style={filterLabelStyle}>Internal Owner
            <select value={filters.internal_owner} onChange={e => setFilters(v => ({ ...v, internal_owner: e.target.value }))} style={filterInputStyle}>
              <option value="">All internal owners</option>
              {internalOwners.map(owner => <option key={owner} value={owner}>{owner}</option>)}
            </select>
          </label>
          <label style={filterLabelStyle}>Start Date
            <input type="date" value={filters.start_date} onChange={e => setFilters(v => ({ ...v, start_date: e.target.value }))} style={filterInputStyle} />
          </label>
          <label style={filterLabelStyle}>End Date
            <input type="date" value={filters.end_date} onChange={e => setFilters(v => ({ ...v, end_date: e.target.value }))} style={filterInputStyle} />
          </label>
        </div>
      </section>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 10, fontSize: 12, color: '#475569' }}>
        {Object.entries(STATUS_COLORS).map(([status, color]) => <span key={status} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: color, border: '1px solid #cbd5e1' }} />{status}</span>)}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 4, height: 14, background: '#2563eb', borderRadius: 2 }} />Current week</span>
      </div>
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto', maxHeight: '72vh', width: '100%' }}>
        <table style={{ width: '100%', minWidth: 2300, borderCollapse: 'separate', borderSpacing: 0, textAlign: 'left' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
            <tr>{['Item ID', ...FIELDS.map(f => f[1]), 'Save Status'].map(label => <th key={label} style={{ padding: 10, borderBottom: '1px solid #cbd5e1', whiteSpace: 'nowrap', fontSize: 12, background: '#f1f5f9' }}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {filteredItems.map(item => {
              const rowColor = STATUS_COLORS[item.status] || '#ffffff'
              const currentWeek = isInCurrentWeek(item)
              const rowCellStyle = { ...cellStyle, background: rowColor, borderTop: currentWeek ? '2px solid #2563eb' : undefined, borderBottom: currentWeek ? '2px solid #2563eb' : cellStyle.borderBottom }
              return <tr key={item.id} style={{ background: rowColor }}>
              <td style={{ ...rowCellStyle, fontWeight: 700, borderLeft: currentWeek ? '4px solid #2563eb' : '4px solid transparent', whiteSpace: 'nowrap' }}>{item.item_id}{currentWeek && <div style={{ color: '#1d4ed8', fontSize: 10, fontWeight: 700, marginTop: 3 }}>THIS WEEK</div>}</td>
              {FIELDS.map(([field, label, type]) => <td key={field} style={rowCellStyle}>{editor(item, field, type)}</td>)}
              <td style={{ ...rowCellStyle, minWidth: 110, color: saveStates[item.id] === 'Save failed' ? '#b91c1c' : '#64748b' }}>{saveStates[item.id] || 'Saved'}</td>
            </tr>
            })}
            {!filteredItems.length && <tr><td colSpan={FIELDS.length + 2} style={{ padding: 24, textAlign: 'center' }}>{items.length ? 'No schedule items match the selected filters.' : 'No schedule items found.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </> : <p>No active schedule trackers found. Import a schedule to get started.</p>}
  </main>
}

const filterLabelStyle = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600, color: '#334155' }
const cellStyle = { padding: 7, borderBottom: '1px solid #e2e8f0', verticalAlign: 'middle' }
export default ScheduleTracker
