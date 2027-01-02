import { useState } from 'react'

import AdminDashboard from './pages/Admin/Dashboard.jsx'
import BranchDashboard from './pages/Branch/Dashboard.jsx'
import VerifierDashboard from './pages/Verifier/Dashboard.jsx'
import PaymentInitiatorDashboard from './pages/PaymentInitiator/Dashboard.jsx'

import {
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  Zap,
  Droplets,
  UploadCloud,
  FileText,
  CheckCircle2,
  UserRound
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

      sessionStorage.setItem('ms_utilities_token', data.access_token)
      sessionStorage.setItem('ms_utilities_user', JSON.stringify(data.user))

      setAuthenticatedRole(actualRole)

    } catch (err) {
      console.error('Login error:', err)

      if (err instanceof TypeError) {
        setError(
          'Cannot connect to the server. Please make sure FastAPI is running.'
        )
      } else {
        setError(err.message || 'Something went wrong. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  if (authenticatedRole) {
    switch (authenticatedRole) {
      case 'superadmin':
        return <AdminDashboard isSuperAdmin={true} />

      case 'admin':
        return <AdminDashboard isSuperAdmin={false} />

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
              <p>Your account role does not have an assigned dashboard.</p>
            </div>
          </main>
        )
    }
  }

  return (
    <main className="login-page">

      {/* LEFT INFORMATION PANEL */}
      <section className="brand-section">
<div className="brand-heading">

          <div className="green-accent"></div>

          <h1>
            Utilities Bills <span>Management</span>
          </h1>

          <p>
            Upload bills from branches, get verified and approved at CO.
          </p>

          <div className="blue-accent"></div>

        </div>

        {/* ONLY ELECTRICITY AND WATER */}
        <div className="utility-types">

          <div className="utility-card electricity-card">
            <div className="utility-icon electricity-icon">
              <Zap size={34} fill="currentColor" />
            </div>
            <strong>Electricity</strong>
          </div>

          <div className="utility-card water-card">
            <div className="utility-icon water-icon">
              <Droplets size={34} fill="currentColor" />
            </div>
            <strong>Water</strong>
          </div>

        </div>

        {/* CUSTOM BILL MANAGEMENT ILLUSTRATION */}
        <div className="utility-illustration">

          <div className="illustration-glow"></div>

          <div className="illustration-laptop">

            <div className="laptop-top">
              <div className="laptop-dots">
                <span></span>
                <span></span>
                <span></span>
              </div>

              <div className="laptop-screen">

                <div className="screen-sidebar">
                  <span></span>
                  <span></span>
                  <span></span>
                  <span></span>
                </div>

                <div className="screen-content">
                  <div className="upload-circle">
                    <UploadCloud size={55} strokeWidth={1.8} />
                  </div>

                  <strong>Upload Bill</strong>

                  <div className="upload-progress">
                    <span></span>
                  </div>
                </div>

              </div>
            </div>

            <div className="laptop-base"></div>

          </div>

          <div className="illustration-bill">
            <div className="bill-heading">
              <FileText size={24} />
              <strong>BILL</strong>
            </div>

            <span></span>
            <span></span>
            <span></span>

            <div className="bill-approved">
              <CheckCircle2 size={30} fill="#16b65b" color="#ffffff" />
            </div>
          </div>

        </div>

        <div className="brand-footer">
          <span>MS SCHOOLS</span>
          <span className="footer-divider">|</span>
          <span>UTILITY MANAGEMENT SYSTEM</span>
        </div>

      </section>

      {/* RIGHT LOGIN PANEL */}
      <section className="form-section">

        <div className="login-container">

          <div className="academy-logo">
            <img
              src="/image.webp"
              alt="MS Education Academy"
            />
          </div>

          <div className="welcome-text">
            <h2>Sign In</h2>

            <p>
              Access the Utilities Management System
            </p>
          </div>

          <form onSubmit={handleLogin}>

            {/* EMAIL */}
            <div className="input-group">

              <label htmlFor="email">
                <UserRound size={17} />
                Email Address
              </label>

              <div className="input-wrapper">
                <Mail size={20} />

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

              <label htmlFor="password">
                <LockKeyhole size={17} />
                Password
              </label>

              <div className="input-wrapper">
                <LockKeyhole size={20} />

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
                    ? <EyeOff size={20} />
                    : <Eye size={20} />}
                </button>
              </div>

            </div>

            {/* ERROR */}
            {error && (
              <div className="login-error" role="alert">
                {error}
              </div>
            )}

            <div className="form-options">
              <span className="secure-label">
                <ShieldCheck size={17} />
                Secure access
              </span>
            </div>

            {/* LOGIN */}
            <button
              type="submit"
              className="login-button"
              disabled={loading}
            >
              {loading ? 'Authenticating...' : 'Login'}

              {!loading && <ArrowRight size={22} />}
            </button>

          </form>

          {/* AUTHORIZED ACCESS */}
          <div className="access-info">

            <div className="access-icon">
              <ShieldCheck size={29} />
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
            <span>© 2026 MS UTILITIES Track. All rights reserved.</span>
          </div>

        </div>

      </section>

    </main>
  )
}

export default App
