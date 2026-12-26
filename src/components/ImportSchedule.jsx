
import { useEffect, useState } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '../lib/supabase'

const REQUIRED_COLUMNS = [
  'Week',
  'Start Date',
  'End Date',
  'Phase / Sprint',
  'Task / Deliverable',
  'Status',
  'What is Pending?',
  'Dependency Owner',
  'Revised Start',
  'Revised End',
  'Client Owner',
  'Internal Owner',
]

const styles = {
  container: {
    padding: 32,
    maxWidth: 1400,
    margin: '0 auto',
    color: '#1e293b',
  },
  card: {
    background: '#fff',
    border: '1px solid #e2e8f0',
    borderRadius: 10,
    padding: 24,
    marginBottom: 24,
  },
  label: {
    display: 'block',
    marginTop: 18,
    marginBottom: 8,
    fontWeight: 600,
  },
  input: {
    width: '100%',
    padding: 12,
    border: '1px solid #cbd5e1',
    borderRadius: 6,
    background: '#fff',
  },
  upload: {
    border: '2px dashed #94a3b8',
    borderRadius: 10,
    padding: 30,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 10,
    cursor: 'pointer',
    marginTop: 12,
  },
  tableWrapper: {
    width: '100%',
    maxHeight: 480,
    overflow: 'auto',
    border: '1px solid #e2e8f0',
    borderRadius: 8,
  },
  table: {
    width: '100%',
    minWidth: 1200,
    borderCollapse: 'separate',
    borderSpacing: 0,
    fontSize: 13,
    whiteSpace: 'nowrap',
  },
  th: {
    position: 'sticky',
    top: 0,
    background: '#f1f5f9',
    padding: 12,
    textAlign: 'left',
    borderBottom: '1px solid #e2e8f0',
    zIndex: 2,
  },
  td: {
    padding: 12,
    borderBottom: '1px solid #e2e8f0',
  },
  button: {
    background: '#2563eb',
    color: '#fff',
    border: 0,
    borderRadius: 6,
    padding: '12px 22px',
    cursor: 'pointer',
    fontWeight: 600,
  },
  disabledButton: {
    background: '#94a3b8',
    color: '#fff',
    border: 0,
    borderRadius: 6,
    padding: '12px 22px',
    cursor: 'not-allowed',
    fontWeight: 600,
  },
  error: {
    color: '#dc2626',
    background: '#fef2f2',
    padding: 12,
    borderRadius: 6,
  },
  success: {
    color: '#15803d',
    background: '#f0fdf4',
    padding: 12,
    borderRadius: 6,
  },
}

function normalizeDate(value) {
  if (value === null || value === undefined || value === '') return ''

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10)
  }

  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (parsed) {
      return [
        parsed.y,
        String(parsed.m).padStart(2, '0'),
        String(parsed.d).padStart(2, '0'),
      ].join('-')
    }
  }

  const text = String(value).trim()

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text

  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10)
  }

  throw new Error(`Invalid date: ${text}. Use YYYY-MM-DD.`)
}

function ImportSchedule() {
  const [projects, setProjects] = useState([])
  const [projectId, setProjectId] = useState('')
  const [trackerName, setTrackerName] = useState('')
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    fetchProjects()
  }, [])

  async function fetchProjects() {
    setLoadingProjects(true)

    const { data, error } = await supabase
      .from('projects')
      .select('id, project_name, project_code')
      .eq('is_active', true)
      .order('project_name')

    if (error) {
      setError(`Unable to load projects: ${error.message}`)
    } else {
      setProjects(data || [])
    }

    setLoadingProjects(false)
  }

  async function handleFileUpload(event) {
    const file = event.target.files?.[0]
    if (!file) return

    setError('')
    setSuccess('')
    setRows([])
    setFileName('')

    try {
      const extension = file.name.split('.').pop().toLowerCase()

      if (!['xlsx', 'xls', 'csv'].includes(extension)) {
        throw new Error('Please upload an Excel or CSV file.')
      }

      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, {
        type: 'array',
        cellDates: true,
      })

      const firstSheet = workbook.Sheets[workbook.SheetNames[0]]

      const data = XLSX.utils.sheet_to_json(firstSheet, {
        defval: '',
        raw: true,
      })

      if (!data.length) throw new Error('The file contains no data.')

      const headers = Object.keys(data[0])
      const missing = REQUIRED_COLUMNS.filter(
        (column) => !headers.includes(column)
      )

      if (missing.length) {
        throw new Error(`Missing columns: ${missing.join(', ')}`)
      }

      // Preserve shared Week and Phase / Sprint groupings.
      let previousWeek = ''
      let previousPhase = ''

      const cleanedRows = data
        .filter((row) =>
          Object.values(row).some(
            (value) => String(value ?? '').trim() !== ''
          )
        )
        .map((row, index) => {
          const week = String(row['Week'] || '').trim() || previousWeek
          const phase = String(row['Phase / Sprint'] || '').trim() || previousPhase

          previousWeek = week
          previousPhase = phase

          return {
            _rowNumber: index + 2,
            week,
            phase_sprint: phase,
            start_date: normalizeDate(row['Start Date']),
            end_date: normalizeDate(row['End Date']),
            task_deliverable: String(row['Task / Deliverable'] || '').trim(),
            status: String(row['Status'] || '').trim() || 'Not Started',
            what_is_pending: String(row['What is Pending?'] || '').trim(),
            dependency_owner: String(row['Dependency Owner'] || '').trim(),
            revised_start: normalizeDate(row['Revised Start']),
            revised_end: normalizeDate(row['Revised End']),
            client_owner: String(row['Client Owner'] || '').trim(),
            internal_owner: String(row['Internal Owner'] || '').trim(),
          }
        })
        .filter((row) => row.task_deliverable)

      if (!cleanedRows.length) {
        throw new Error('No valid schedule tasks were found.')
      }

      const invalidDates = cleanedRows.filter((row) => {
        return (
          (row.start_date && !/^\d{4}-\d{2}-\d{2}$/.test(row.start_date)) ||
          (row.end_date && !/^\d{4}-\d{2}-\d{2}$/.test(row.end_date)) ||
          (row.revised_start && !/^\d{4}-\d{2}-\d{2}$/.test(row.revised_start)) ||
          (row.revised_end && !/^\d{4}-\d{2}-\d{2}$/.test(row.revised_end))
        )
      })

      if (invalidDates.length) {
        throw new Error('One or more schedule items contain invalid dates.')
      }

      setRows(cleanedRows)
      setFileName(file.name)
      setSuccess(`${cleanedRows.length} schedule items are ready for review.`)
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleImport() {
    setError('')
    setSuccess('')

    if (!projectId) {
      setError('Please select a project.')
      return
    }

    if (!trackerName.trim()) {
      setError('Please enter a tracker name.')
      return
    }

    if (!rows.length) {
      setError('Please upload a valid schedule file.')
      return
    }

    const confirmed = window.confirm(
      `Import ${rows.length} schedule items into "${trackerName}"?`
    )

    if (!confirmed) return

    setImporting(true)

    try {
      const { data, error } = await supabase.rpc(
        'import_schedule_tracker',
        {
          p_project_id: projectId,
          p_tracker_name: trackerName.trim(),
          p_source_file_name: fileName,
          p_items: rows.map(({ _rowNumber, ...item }) => item),
        }
      )

      if (error) throw error
      if (!data?.success) throw new Error('Import was not completed.')

      setSuccess(
        `Successfully imported ${data.imported_count} items! Tracker created.`
      )

      setRows([])
      setFileName('')
      setTrackerName('')
    } catch (err) {
      setError(`Import failed: ${err.message}`)
    } finally {
      setImporting(false)
    }
  }

  return (
    <div style={styles.container}>
      <div style={{ marginBottom: 24 }}>
        <h1>Import Schedule</h1>
        <p style={{ color: '#64748b' }}>
          Import project schedules using the standard Excel or CSV template.
        </p>
      </div>

      <div style={styles.card}>
        <h3>Schedule Information</h3>

        <label style={styles.label}>Select Project *</label>
        <select
          style={styles.input}
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          disabled={loadingProjects}
        >
          <option value="">
            {loadingProjects ? 'Loading projects...' : 'Select a project'}
          </option>

          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.project_name} ({project.project_code})
            </option>
          ))}
        </select>

        <label style={styles.label}>Tracker Name *</label>
        <input
          style={styles.input}
          value={trackerName}
          onChange={(e) => setTrackerName(e.target.value)}
          placeholder="Example: Guest Services Implementation Schedule"
        />

        <h3 style={{ marginTop: 28 }}>Upload Schedule File</h3>

        <label style={styles.upload}>
          <span style={{ fontSize: 32 }}>📁</span>
          <strong>Choose Excel or CSV file</strong>
          <span style={{ color: '#64748b' }}>
            Supported formats: .xlsx, .xls, .csv
          </span>

          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
          />
        </label>

        {fileName && <p>Selected file: <strong>{fileName}</strong></p>}

        {error && <p style={styles.error}>{error}</p>}
        {success && <p style={styles.success}>{success}</p>}
      </div>

      {rows.length > 0 && (
        <div style={styles.card}>
          <h3>Import Preview</h3>
          <p style={{ color: '#64748b' }}>
            {rows.length} schedule items detected.
          </p>

          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  {[
                    'Row',
                    'Week',
                    'Phase / Sprint',
                    'Task / Deliverable',
                    'Start Date',
                    'End Date',
                    'Status',
                    'Client Owner',
                    'Internal Owner',
                  ].map((heading) => (
                    <th key={heading} style={styles.th}>{heading}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {rows.map((row, index) => (
                  <tr key={index}>
                    <td style={styles.td}>{row._rowNumber}</td>
                    <td style={styles.td}>{row.week}</td>
                    <td style={styles.td}>{row.phase_sprint}</td>
                    <td style={styles.td}>{row.task_deliverable}</td>
                    <td style={styles.td}>{row.start_date}</td>
                    <td style={styles.td}>{row.end_date}</td>
                    <td style={styles.td}>{row.status}</td>
                    <td style={styles.td}>{row.client_owner}</td>
                    <td style={styles.td}>{row.internal_owner}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p style={{ color: '#64748b', fontSize: 13, marginTop: 14 }}>
            Item IDs will be generated automatically during import.
          </p>

          <button
            style={importing ? styles.disabledButton : styles.button}
            onClick={handleImport}
            disabled={importing}
          >
            {importing ? 'Importing...' : 'Confirm Import'}
          </button>
        </div>
      )}
    </div>
  )
}

export default ImportSchedule
