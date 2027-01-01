
import { useState } from 'react'

import AdminDashboard from './pages/Admin/Dashboard.jsx'
import BranchDashboard from './pages/Branch/Dashboard.jsx'
import VerifierDashboard from './pages/Verifier/Dashboard.jsx'
import PaymentInitiatorDashboard from './pages/PaymentInitiator/Dashboard.jsx'

import {
  Building2,
  ShieldCheck,
  LockKeyhole,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  FileCheck2,
  Landmark
} from 'lucide-react'

import './App.css'

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`

function App() {
  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authenticatedRole, setAuthenticatedRole] = useState(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // ==========================================
  // LOGIN - ROLE IDENTIFIED BY BACKEND
  // ==========================================

  const handleLogin = async (e) => {
    e.preventDefault()

    setError('')
    setLoading(true)

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Login failed. Please check your credentials.'
        )
      }

      const actualRole = data.user?.role

      if (!data.access_token || !actualRole) {
        throw new Error('Invalid login response from server.')
      }

      // Store authenticated session.
      sessionStorage.setItem(
        'ms_utilities_token',
        data.access_token
      )

      sessionStorage.setItem(
        'ms_utilities_user',
        JSON.stringify(data.user)
      )

      // Backend determines the user's role.
      setAuthenticatedRole(actualRole)

    } catch (err) {
      console.error('Login error:', err)

      if (err instanceof TypeError) {
        setError(
          'Cannot connect to the server. Please make sure FastAPI is running.'
        )
      } else {
        setError(
          err.message || 'Something went wrong. Please try again.'
        )
      }
    } finally {
      setLoading(false)
    }
  }

  // ==========================================
  // DASHBOARD NAVIGATION
  // Based on authenticated database role
  // ==========================================

  if (authenticatedRole) {
    switch (authenticatedRole) {
      case 'admin':
        return <AdminDashboard />

      case 'branch':
        return <BranchDashboard />

      case 'verifier':
        return <VerifierDashboard />

      case 'payment':
        return <PaymentInitiatorDashboard />

      default:
        sessionStorage.removeItem('ms_utilities_token')
        sessionStorage.removeItem('ms_utilities_user')
        return (
          <main className="login-page">
            <div className="login-container">
              <h2>Access unavailable</h2>
              <p>
                Your account role does not have an assigned dashboard.
                Please contact the system administrator.
              </p>
            </div>
          </main>
        )
    }
  }

  // ==========================================
  // LOGIN PAGE
  // ==========================================

  return (
    <main className="login-page">

      {/* LEFT BRAND SECTION */}
      <section className="brand-section">
        <div className="brand-content">

          <div className="brand-logo">
            <div className="logo-icon">
              <Landmark size={27} />
            </div>

            <div>
              <h2>MS UTILITIES</h2>
              <span>TRACK MANAGEMENT SYSTEM</span>
            </div>
          </div>

          <div className="brand-heading">
            <span className="eyebrow">
              <span className="live-dot"></span>
              CENTRALIZED MANAGEMENT PORTAL
            </span>

            <h1>
              Managing<br />
              Utilities.<br />
              <span>Connecting</span><br />
              Branches.
            </h1>

            <p>
              A unified platform for managing utility bills,
              financial documents and monthly submissions
              across all MS School branches.
            </p>
          </div>

          <div className="brand-stats">

            <div className="stat-item">
              <Building2 size={21} />

              <div>
                <strong>60</strong>
                <span>School Branches</span>
              </div>
            </div>

            <div className="stat-divider"></div>

            <div className="stat-item">
              <FileCheck2 size={21} />

              <div>
                <strong>One Platform</strong>
                <span>Centralized Records</span>
              </div>
            </div>

          </div>

          <div className="decorative-circle circle-one"></div>
          <div className="decorative-circle circle-two"></div>

        </div>

        <div className="brand-footer">
          <span>MS SCHOOLS</span>
          <span>UTILITY MANAGEMENT SYSTEM</span>
        </div>
      </section>

      {/* RIGHT LOGIN SECTION */}
      <section className="form-section">
        <div className="login-container">

          <div className="mobile-logo">
            <Landmark size={26} />
            <span>MS UTILITIES Track</span>
          </div>

          <div className="welcome-text">
            <span className="welcome-label">
              SECURE ACCOUNT ACCESS
            </span>

            <h2>Sign in to your account</h2>

            <p>
              Enter your credentials to access your assigned
              management dashboard.
            </p>
          </div>

          <form onSubmit={handleLogin}>

            {/* EMAIL */}
            <div className="input-group">
              <label htmlFor="email">Email Address</label>

              <div className="input-wrapper">
                <Mail size={19} />

                <input
                  id="email"
                  type="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            {/* PASSWORD */}
            <div className="input-group">
              <label htmlFor="password">Password</label>

              <div className="input-wrapper">
                <LockKeyhole size={19} />

                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Toggle password visibility"
                >
                  {showPassword
                    ? <EyeOff size={19} />
                    : <Eye size={19} />}
                </button>
              </div>
            </div>

            {/* ERROR MESSAGE */}
            {error && (
              <div
                className="login-error"
                role="alert"
                style={{
                  color: '#dc2626',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  marginBottom: '16px'
                }}
              >
                {error}
              </div>
            )}

            {/* SECURITY INFORMATION */}
            <div className="form-options">
              <span className="secure-label">
                <ShieldCheck size={16} />
                Secure access
              </span>
            </div>

            {/* SIGN IN */}
            <button
              type="submit"
              className="login-button"
              disabled={loading}
            >
              {loading ? 'Authenticating...' : 'Sign In'}

              {!loading && <ArrowRight size={19} />}
            </button>

          </form>

          {/* ACCESS INFORMATION */}
          <div className="access-info">
            <div className="access-icon">
              <ShieldCheck size={21} />
            </div>

            <div>
              <strong>Authorized Access Only</strong>

              <p>
                Your account permissions are managed
                by the system administrator.
              </p>
            </div>
          </div>

          <div className="login-footer">
            <span>© 2026 MS UTILITIES Track</span>
            <span>All rights reserved.</span>
          </div>

        </div>
      </section>

    </main>
  )
}

export default App
