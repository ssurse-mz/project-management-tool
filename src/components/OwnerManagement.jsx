import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const emptyForm = { owner_name: '', owner_type: 'INTERNAL', email_address: '', slack_username: '' }

function OwnerManagement() {
  const [projects, setProjects] = useState([])
  const [projectId, setProjectId] = useState('')
  const [owners, setOwners] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => { loadProjects() }, [])
  useEffect(() => {
    if (projectId) loadOwners(projectId)
    else setOwners([])
  }, [projectId])

  async function loadProjects() {
    setLoading(true)
    const { data, error } = await supabase
      .from('projects')
      .select('id, project_name, project_code')
      .eq('is_active', true)
      .order('project_name')
    if (error) setError(error.message)
    else {
      setProjects(data || [])
      if (data?.length) setProjectId(data[0].id)
    }
    setLoading(false)
  }

  async function loadOwners(id) {
    setError('')
    const { data, error } = await supabase
      .from('project_owners')
      .select('*')
      .eq('project_id', id)
      .order('owner_type')
      .order('owner_name')
    if (error) setError(error.message)
    else setOwners(data || [])
  }

  function resetForm() {
    setForm(emptyForm)
    setEditingId(null)
  }

  async function saveOwner(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!projectId || !form.owner_name.trim()) {
      setError('Select a project and enter an owner name.')
      return
    }
    setSaving(true)
    const payload = {
      project_id: projectId,
      owner_name: form.owner_name.trim(),
      owner_type: form.owner_type,
      email_address: form.email_address.trim() || null,
      slack_username: form.slack_username.trim() || null,
      is_active: true,
      updated_at: new Date().toISOString(),
    }
    const result = editingId
      ? await supabase.from('project_owners').update(payload).eq('id', editingId)
      : await supabase.from('project_owners').insert(payload)
    if (result.error) setError(result.error.message)
    else {
      setMessage(editingId ? 'Owner updated.' : 'Owner added.')
      resetForm()
      await loadOwners(projectId)
    }
    setSaving(false)
  }

  function editOwner(owner) {
    setEditingId(owner.id)
    setForm({ owner_name: owner.owner_name, owner_type: owner.owner_type, email_address: owner.email_address || '', slack_username: owner.slack_username || '' })
    setMessage('')
    setError('')
  }

  async function toggleActive(owner) {
    setError('')
    setMessage('')
    const { error } = await supabase
      .from('project_owners')
      .update({ is_active: !owner.is_active, updated_at: new Date().toISOString() })
      .eq('id', owner.id)
    if (error) setError(error.message)
    else {
      setMessage(owner.is_active ? 'Owner deactivated.' : 'Owner activated.')
      await loadOwners(projectId)
    }
  }

  const inputStyle = {
    width: '100%', padding: '10px 12px', border: '1px solid #cbd5e1',
    borderRadius: 6, background: '#fff', boxSizing: 'border-box'
  }
  const buttonStyle = {
    border: 0, borderRadius: 6, padding: '10px 16px',
    background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer'
  }

  return (
    <main style={{ padding: 28, maxWidth: 1100, margin: '0 auto', color: '#1e293b' }}>
      <h1 style={{ marginBottom: 8 }}>Owner Master List</h1>
      <p style={{ color: '#64748b', marginTop: 0, marginBottom: 24 }}>
        Manage client and internal owners available across all trackers within a project.
      </p>

      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 20, marginBottom: 20 }}>
        <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Project</label>
        <select value={projectId} onChange={e => { setProjectId(e.target.value); resetForm() }} style={{ ...inputStyle, maxWidth: 480 }} disabled={loading}>
          <option value="">Select project</option>
          {projects.map(project => <option key={project.id} value={project.id}>{project.project_name} ({project.project_code})</option>)}
        </select>
      </section>

      {projectId && <>
        <form onSubmit={saveOwner} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 20, marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>{editingId ? 'Edit Owner' : 'Add Owner'}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Owner Name *</label>
              <input value={form.owner_name} onChange={e => setForm({ ...form, owner_name: e.target.value })} placeholder="Enter owner name" style={inputStyle} required />
            </div>
            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Owner Type *</label>
              <select value={form.owner_type} onChange={e => setForm({ ...form, owner_type: e.target.value })} style={inputStyle}>
                <option value="INTERNAL">Internal</option>
                <option value="CLIENT">Client</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Email Address</label>
              <input type="email" value={form.email_address} onChange={e => setForm({ ...form, email_address: e.target.value })} placeholder="owner@example.com" style={inputStyle} />
            </div>
            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Slack Username</label>
              <input value={form.slack_username} onChange={e => setForm({ ...form, slack_username: e.target.value })} placeholder="@username" style={inputStyle} />
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
              <button type="submit" disabled={saving} style={buttonStyle}>{saving ? 'Saving...' : editingId ? 'Update Owner' : 'Add Owner'}</button>
              {editingId && <button type="button" onClick={resetForm} style={{ ...buttonStyle, background: '#64748b' }}>Cancel</button>}
            </div>
          </div>
        </form>

        {error && <p style={{ color: '#b91c1c', background: '#fef2f2', padding: 12, borderRadius: 6 }}>{error}</p>}
        {message && <p style={{ color: '#15803d', background: '#f0fdf4', padding: 12, borderRadius: 6 }}>{message}</p>}

        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ padding: 18, borderBottom: '1px solid #e2e8f0' }}>
            <h3 style={{ margin: 0 }}>Project Owners ({owners.length})</h3>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
              <thead style={{ background: '#f1f5f9' }}>
                <tr>{['Owner Name', 'Type', 'Email Address', 'Slack Username', 'Status', 'Actions'].map(label => <th key={label} style={{ textAlign: 'left', padding: 13, fontSize: 13 }}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {owners.map(owner => <tr key={owner.id}>
                  <td style={tdStyle}>{owner.owner_name}</td>
                  <td style={tdStyle}>{owner.owner_type === 'CLIENT' ? 'Client' : 'Internal'}</td>
                  <td style={tdStyle}>{owner.email_address || '-'}</td>
                  <td style={tdStyle}>{owner.slack_username || '-'}</td>
                  <td style={tdStyle}>{owner.is_active ? 'Active' : 'Inactive'}</td>
                  <td style={tdStyle}>
                    <button onClick={() => editOwner(owner)} style={linkButton}>Edit</button>
                    <button onClick={() => toggleActive(owner)} style={linkButton}>{owner.is_active ? 'Deactivate' : 'Activate'}</button>
                  </td>
                </tr>)}
                {!owners.length && <tr><td colSpan="6" style={{ ...tdStyle, textAlign: 'center', color: '#64748b' }}>No owners added for this project yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </>}
      {!projectId && !loading && <p style={{ color: '#64748b' }}>No active projects found. Create a project first.</p>}
    </main>
  )
}

const tdStyle = { padding: 13, borderBottom: '1px solid #e2e8f0', fontSize: 14 }
const linkButton = { border: 0, background: 'transparent', color: '#2563eb', cursor: 'pointer', fontWeight: 600, marginRight: 12 }

export default OwnerManagement
