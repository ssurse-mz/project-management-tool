
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import Login from './components/Login'
import ImportSchedule from './components/ImportSchedule'
import ScheduleTracker from './components/ScheduleTracker'
import OwnerManagement from './components/OwnerManagement'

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

     <ScheduleTracker /> 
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
