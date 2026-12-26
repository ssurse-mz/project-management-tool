
import { useState } from 'react'
import { supabase } from '../lib/supabase'

function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    setLoading(false)

    if (error) {
      setError(error.message)
      return
    }

    onLogin(data.user)
  }

  return (
    <div style={styles.page}>
      <form onSubmit={handleLogin} style={styles.card}>
        <div style={styles.logo}>PM</div>

        <h1 style={styles.title}>Project Management Tool</h1>
        <p style={styles.subtitle}>
          Sign in to manage your projects and schedules.
        </p>

        <label style={styles.label}>Email Address</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter your email"
          required
          style={styles.input}
        />

        <label style={styles.label}>Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          required
          style={styles.input}
        />

        {error && <p style={styles.error}>{error}</p>}

        <button type="submit" disabled={loading} style={styles.button}>
          {loading ? 'Signing in...' : 'Sign In'}
        </button>

        <p style={styles.footer}>
          Secure project workspace
        </p>
      </form>
    </div>
  )
}

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#f1f5f9',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    background: '#ffffff',
    padding: 36,
    borderRadius: 14,
    boxShadow: '0 8px 30px rgba(0,0,0,0.07)',
  },
  logo: {
    width: 52,
    height: 52,
    borderRadius: 12,
    background: '#2563eb',
    color: '#ffffff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
    fontSize: 19,
    marginBottom: 24,
  },
  title: {
    fontSize: 25,
    margin: '0 0 8px',
  },
  subtitle: {
    color: '#64748b',
    marginBottom: 28,
    lineHeight: 1.5,
  },
  label: {
    display: 'block',
    fontWeight: 600,
    marginBottom: 8,
    marginTop: 18,
  },
  input: {
    width: '100%',
    padding: 12,
    border: '1px solid #cbd5e1',
    borderRadius: 7,
    outline: 'none',
  },
  button: {
    width: '100%',
    padding: 13,
    marginTop: 24,
    border: 'none',
    borderRadius: 7,
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 600,
    cursor: 'pointer',
  },
  error: {
    color: '#dc2626',
    fontSize: 13,
    marginTop: 12,
  },
  footer: {
    textAlign: 'center',
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 24,
  },
}

export default Login
