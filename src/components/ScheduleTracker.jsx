
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

function ScheduleTracker() {
  const [trackers, setTrackers] = useState([])
  const [selectedTracker, setSelectedTracker] = useState('')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchTrackers()
  }, [])

  useEffect(() => {
    if (selectedTracker) {
      fetchItems(selectedTracker)
    } else {
      setItems([])
    }
  }, [selectedTracker])

  async function fetchTrackers() {
    setLoading(true)
    setError('')

    const { data, error } = await supabase
      .from('schedule_trackers')
      .select('id, tracker_name, project_id')
      .eq('is_active', true)
      .order('created_at', { ascending: false })

    if (error) {
      setError(error.message)
    } else {
      setTrackers(data || [])
      if (data?.length) {
        setSelectedTracker(data[0].id)
      }
    }

    setLoading(false)
  }

  async function fetchItems(trackerId) {
    setLoading(true)
    setError('')

    const { data, error } = await supabase
      .from('schedule_items')
      .select('*')
      .eq('tracker_id', trackerId)
      .order('sort_order', { ascending: true })

    if (error) {
      setError(error.message)
      setItems([])
    } else {
      setItems(data || [])
    }

    setLoading(false)
  }

  const selectedTrackerName =
    trackers.find((tracker) => tracker.id === selectedTracker)?.tracker_name || ''

  return (
    <div style={{ padding: '28px', width: '100%', boxSizing: 'border-box' }}>
      <h1 style={{ marginBottom: '8px' }}>Schedule Tracker</h1>
      <p style={{ color: '#64748b', marginBottom: '24px' }}>
        View and manage your project schedule items.
      </p>

      <div style={{
        background: '#fff',
        padding: '20px',
        border: '1px solid #e2e8f0',
        borderRadius: '10px',
        marginBottom: '24px'
      }}>
        <label style={{ display: 'block', fontWeight: 600, marginBottom: '8px' }}>
          Select Schedule Tracker
        </label>

        <select
          value={selectedTracker}
          onChange={(e) => setSelectedTracker(e.target.value)}
          style={{
            width: '100%',
            maxWidth: '500px',
            padding: '11px',
            border: '1px solid #cbd5e1',
            borderRadius: '6px'
          }}
        >
          <option value="">Select a tracker</option>
          {trackers.map((tracker) => (
            <option key={tracker.id} value={tracker.id}>
              {tracker.tracker_name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p style={{ color: '#dc2626' }}>{error}</p>
      )}

      {loading ? (
        <p>Loading schedule...</p>
      ) : selectedTracker ? (
        <>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '16px',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            <div>
              <h2 style={{ margin: 0 }}>{selectedTrackerName}</h2>
              <p style={{ color: '#64748b', margin: '6px 0 0' }}>
                {items.length} schedule items
              </p>
            </div>
          </div>

          <div style={{
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            overflow: 'auto',
            maxHeight: '650px'
          }}>
            <table style={{
              width: '100%',
              minWidth: '1400px',
              borderCollapse: 'collapse',
              textAlign: 'left'
            }}>
              <thead style={{
                position: 'sticky',
                top: 0,
                background: '#f1f5f9',
                zIndex: 1
              }}>
                <tr>
                  {[
                    'Item ID',
                    'Week',
                    'Phase / Sprint',
                    'Task / Deliverable',
                    'Start Date',
                    'End Date',
                    'Status',
                    'Client Owner',
                    'Internal Owner'
                  ].map((heading) => (
                    <th key={heading} style={{
                      padding: '13px',
                      borderBottom: '1px solid #e2e8f0',
                      whiteSpace: 'nowrap',
                      fontSize: '13px'
                    }}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td style={cellStyle}>{item.item_id}</td>
                    <td style={cellStyle}>{item.week || '-'}</td>
                    <td style={cellStyle}>{item.phase_sprint || '-'}</td>
                    <td style={{ ...cellStyle, minWidth: '280px', whiteSpace: 'normal' }}>
                      {item.task_deliverable}
                    </td>
                    <td style={cellStyle}>{formatDate(item.start_date)}</td>
                    <td style={cellStyle}>{formatDate(item.end_date)}</td>
                    <td style={cellStyle}>{item.status || 'Not Started'}</td>
                    <td style={cellStyle}>{item.client_owner || '-'}</td>
                    <td style={cellStyle}>{item.internal_owner || '-'}</td>
                  </tr>
                ))}

                {items.length === 0 && (
                  <tr>
                    <td colSpan="9" style={{ padding: '24px', textAlign: 'center' }}>
                      No schedule items found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p>No active schedule trackers found. Import a schedule to get started.</p>
      )}
    </div>
  )
}

function formatDate(value) {
  if (!value) return '-'
  return new Date(`${value}T00:00:00`).toLocaleDateString()
}

const cellStyle = {
  padding: '12px',
  borderBottom: '1px solid #e2e8f0',
  fontSize: '13px',
  whiteSpace: 'nowrap'
}

export default ScheduleTracker
