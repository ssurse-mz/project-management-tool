import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '11px 12px', border: '1px solid #cbd5e1', borderRadius: 7, background: '#fff', fontSize: 14 }
const buttonStyle = { border: '1px solid #cbd5e1', borderRadius: 7, padding: '9px 13px', background: '#fff', color: '#334155', fontWeight: 600, cursor: 'pointer' }

function ProjectMasterList() {
  const [projects, setProjects] = useState([])
  const [trackerCounts, setTrackerCounts] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState({ project_name: '', project_code: '' })

  useEffect(() => { loadProjects() }, [])

  async function loadProjects() {
    setLoading(true)
    setError('')
    const [{ data, error: projectError }, { data: trackers, error: trackerError }] = await Promise.all([
      supabase.from('projects').select('id, project_name, project_code, is_active').order('project_name'),
      supabase.from('schedule_trackers').select('id, project_id').eq('is_active', true),
    ])
    if (projectError) setError('Unable to load projects: ' + projectError.message)
    else {
      setProjects(data || [])
      const counts = {}
      ;(trackers || []).forEach(row => { counts[row.project_id] = (counts[row.project_id] || 0) + 1 })
      setTrackerCounts(counts)
    }
    if (trackerError) setError('Projects loaded, but tracker counts could not be retrieved: ' + trackerError.message)
    setLoading(false)
  }

  function openAdd() {
    setEditingId(null)
    setForm({ project_name: '', project_code: '' })
    setError('')
    setSuccess('')
    setShowForm(true)
  }

  function openEdit(project) {
    setEditingId(project.id)
    setForm({ project_name: project.project_name || '', project_code: project.project_code || '' })
    setError('')
    setSuccess('')
    setShowForm(true)
  }

  async function saveProject(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    const name = form.project_name.trim()
    const code = form.project_code.trim().toUpperCase()
    if (!name || !code) { setError('Project Name and Project Code are required.'); return }
    if (!/^[A-Z0-9_-]+$/.test(code)) { setError('Project Code can contain only letters, numbers, hyphens and underscores.'); return }
    setSaving(true)
    const duplicate = projects.find(p => p.project_code?.toUpperCase() === code && p.id !== editingId)
    if (duplicate) { setError('This Project Code is already in use.'); setSaving(false); return }
    const result = editingId
      ? await supabase.from('projects').update({ project_name: name, project_code: code }).eq('id', editingId)
      : await supabase.from('projects').insert({ project_name: name, project_code: code, is_active: true })
    if (result.error) setError('Could not save project: ' + result.error.message)
    else {
      setSuccess(editingId ? 'Project details updated.' : 'Project created successfully.')
      setShowForm(false)
      await loadProjects()
    }
    setSaving(false)
  }

  async function toggleStatus(project) {
    const next = !project.is_active
    const confirmed = window.confirm(next
      ? 'Activate this project?'
      : 'Deactivate this project? It will no longer be available for new schedule activity where active projects are required.')
    if (!confirmed) return
    setError('')
    const { error } = await supabase.from('projects').update({ is_active: next }).eq('id', project.id)
    if (error) setError('Could not update project status: ' + error.message)
    else {
      setProjects(current => current.map(p => p.id === project.id ? { ...p, is_active: next } : p))
      setSuccess(next ? 'Project activated.' : 'Project deactivated.')
    }
  }

  const filtered = projects.filter(project => {
    const matchesSearch = (project.project_name || '').toLowerCase().includes(search.toLowerCase()) || (project.project_code || '').toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'ALL' || (statusFilter === 'ACTIVE' ? project.is_active : !project.is_active)
    return matchesSearch && matchesStatus
  })
  const activeCount = projects.filter(p => p.is_active).length
  const totalTrackers = Object.values(trackerCounts).reduce((sum, count) => sum + count, 0)

  return <main style={{ maxWidth: 1440, margin: '0 auto', padding: '30px 28px', color: '#1e293b' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 24 }}>
      <div>
        <h1 style={{ margin: '0 0 7px', fontSize: 28 }}>Project Master List</h1>
        <p style={{ margin: 0, color: '#64748b' }}>Create and manage projects that can have one or more schedule trackers.</p>
      </div>
      <button onClick={openAdd} style={{ ...buttonStyle, background: '#2563eb', borderColor: '#2563eb', color: '#fff', padding: '11px 16px' }}>+ Add Project</button>
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14, marginBottom: 22 }}>
      {[
        ['Total Projects', projects.length, '#1d4ed8'],
        ['Active Projects', activeCount, '#15803d'],
        ['Inactive Projects', projects.length - activeCount, '#64748b'],
        ['Active Trackers', totalTrackers, '#7c3aed'],
      ].map(([label, value, color]) => <div key={label} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 18 }}>
        <div style={{ fontSize: 13, color: '#64748b', marginBottom: 8 }}>{label}</div>
        <div style={{ fontSize: 27, fontWeight: 750, color }}>{value}</div>
      </div>)}
    </div>

    {error && <div style={{ background: '#fef2f2', color: '#b91c1c', padding: 12, borderRadius: 7, marginBottom: 14 }}>{error}</div>}
    {success && <div style={{ background: '#f0fdf4', color: '#15803d', padding: 12, borderRadius: 7, marginBottom: 14 }}>{success}</div>}

    {showForm && <form onSubmit={saveProject} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 10, padding: 20, marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0 }}>{editingId ? 'Edit Project' : 'Add New Project'}</h3>
        <button type="button" onClick={() => setShowForm(false)} style={buttonStyle}>Close</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 14 }}>
        <label style={{ fontSize: 13, fontWeight: 600 }}>Project Name *
          <input required value={form.project_name} onChange={e => setForm(v => ({ ...v, project_name: e.target.value }))} placeholder="e.g. Anakeesta Implementation" style={{ ...inputStyle, marginTop: 7 }} />
        </label>
        <label style={{ fontSize: 13, fontWeight: 600 }}>Project Code *
          <input required value={form.project_code} onChange={e => setForm(v => ({ ...v, project_code: e.target.value.toUpperCase() }))} placeholder="e.g. ANK" style={{ ...inputStyle, marginTop: 7 }} />
          <span style={{ display: 'block', color: '#64748b', fontWeight: 400, marginTop: 5 }}>Used as the prefix for automatically generated Item IDs.</span>
        </label>
      </div>
      <div style={{ display: 'flex', gap: 9, marginTop: 18 }}>
        <button type="submit" disabled={saving} style={{ ...buttonStyle, background: '#2563eb', borderColor: '#2563eb', color: '#fff' }}>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Project'}</button>
        <button type="button" onClick={() => setShowForm(false)} style={buttonStyle}>Cancel</button>
      </div>
    </form>}

    <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 18, borderBottom: '1px solid #e2e8f0' }}>
        <div><h2 style={{ margin: 0, fontSize: 18 }}>Projects</h2><span style={{ color: '#64748b', fontSize: 13 }}>{filtered.length} project(s)</span></div>
        <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search project name or code" style={{ ...inputStyle, width: 240 }} />
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...inputStyle, width: 150 }}>
            <option value="ALL">All projects</option><option value="ACTIVE">Active only</option><option value="INACTIVE">Inactive only</option>
          </select>
          <button onClick={loadProjects} style={buttonStyle}>Refresh</button>
        </div>
      </div>
      {loading ? <p style={{ padding: 22, color: '#64748b' }}>Loading projects...</p> : filtered.length === 0 ? <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>No projects found. Add a project to get started.</div> :
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720, fontSize: 13 }}>
            <thead><tr style={{ background: '#f8fafc', color: '#475569', textAlign: 'left' }}>
              {['Project Name', 'Project Code', 'Schedule Trackers', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: '13px 16px', borderBottom: '1px solid #e2e8f0' }}>{h}</th>)}
            </tr></thead>
            <tbody>{filtered.map(project => <tr key={project.id}>
              <td style={{ padding: '14px 16px', borderBottom: '1px solid #f1f5f9', fontWeight: 650 }}>{project.project_name}</td>
              <td style={{ padding: '14px 16px', borderBottom: '1px solid #f1f5f9' }}><span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '4px 8px', borderRadius: 5, fontWeight: 700 }}>{project.project_code}</span></td>
              <td style={{ padding: '14px 16px', borderBottom: '1px solid #f1f5f9' }}>{trackerCounts[project.id] || 0}</td>
              <td style={{ padding: '14px 16px', borderBottom: '1px solid #f1f5f9' }}><span style={{ color: project.is_active ? '#15803d' : '#64748b', background: project.is_active ? '#f0fdf4' : '#f1f5f9', padding: '4px 9px', borderRadius: 20, fontWeight: 650 }}>{project.is_active ? 'Active' : 'Inactive'}</span></td>
              <td style={{ padding: '14px 16px', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>
                <button onClick={() => openEdit(project)} style={{ ...buttonStyle, padding: '6px 10px', marginRight: 7 }}>Edit</button>
                <button onClick={() => toggleStatus(project)} style={{ ...buttonStyle, padding: '6px 10px', color: project.is_active ? '#b91c1c' : '#15803d' }}>{project.is_active ? 'Deactivate' : 'Activate'}</button>
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>
  </main>
}

export default ProjectMasterList
