
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import Login from './components/Login'
import ImportSchedule from './components/ImportSchedule'
import ScheduleTracker from './components/ScheduleTracker'
import OwnerManagement from './components/OwnerManagement'
import ProjectMasterList from './components/ProjectMasterList'

function App() {
  const [session, setSession] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [activePage, setActivePage] = useState('schedule')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setCheckingSession(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  const handleLogout = async () => {
    await supabase.auth.signOut()
  }

  if (checkingSession) {
    return <div style={{ padding: 40 }}>Loading...</div>
  }

  if (!session) {
    return <Login onLogin={(user) => setSession({ user })} />
  }

  return (
    <>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '14px 30px',
        background: '#ffffff',
        borderBottom: '1px solid #e2e8f0',
      }}>
        <strong>Project Management Tool</strong>
        <button onClick={handleLogout}>
          Sign Out
        </button>
      </div>

      <nav style={{ display: 'flex', gap: 8, padding: '12px 30px', background: '#fff', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
        <button onClick={() => setActivePage('projects')} style={navButton(activePage === 'projects')}>Project Master List</button>
        <button onClick={() => setActivePage('schedule')} style={navButton(activePage === 'schedule')}>Schedule Tracker</button>
        <button onClick={() => setActivePage('owners')} style={navButton(activePage === 'owners')}>Owner Master List</button>
        <button onClick={() => setActivePage('import')} style={navButton(activePage === 'import')}>Import Schedule</button>
      </nav>
      {activePage === 'projects' && <ProjectMasterList />}
      {activePage === 'schedule' && <ScheduleTracker />}
      {activePage === 'owners' && <OwnerManagement />}
      {activePage === 'import' && <ImportSchedule />}
    </>
  )
}

const navButton = (active) => ({
  padding: '9px 14px',
  border: '1px solid #cbd5e1',
  borderRadius: 6,
  background: active ? '#eff6ff' : '#fff',
  color: active ? '#1d4ed8' : '#334155',
  fontWeight: 600,
  cursor: 'pointer',
})

export default App
