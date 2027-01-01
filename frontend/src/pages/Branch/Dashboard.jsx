
import { useState, useEffect, useCallback } from 'react'

import {
  LayoutDashboard,
  FileText,
  Upload,
  Clock,
  CheckCircle2,
  Wallet,
  Building2,
  LogOut,
  Plus,
  Menu,
  X,
  Download,
  RefreshCw,
  AlertCircle,
  RotateCcw,
  CreditCard,
  Settings
} from 'lucide-react'

import './BranchDashboard.css'
import ChangePassword from '../../components/ChangePassword.jsx'

const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`
const INDIA_TIME_ZONE = 'Asia/Kolkata'

const MONTHS = [
  'January', 'February', 'March', 'April',
  'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'
]

const currentYear = new Date().getFullYear()

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(Number(amount || 0))

// Backend timestamps are stored in UTC.
// Treat timestamps without a timezone suffix as UTC.
const parseBackendTimestamp = (value) => {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  const dateString = String(value).trim()

  if (!dateString) return null

  let normalizedDate = dateString

  // Date-only values are interpreted as UTC midnight.
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
    normalizedDate = `${normalizedDate}T00:00:00Z`
  } else {
    // Add UTC designation when the backend provides no timezone.
    const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalizedDate)

    if (!hasTimezone) {
      normalizedDate = `${normalizedDate.replace(' ', 'T')}Z`
    }
  }

  const parsedDate = new Date(normalizedDate)

  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate
}

const formatDate = (value) => {
  const date = parseBackendTimestamp(value)

  if (!date) return '-'

  return `${date.toLocaleString('en-IN', {
    timeZone: INDIA_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })} IST`
}

const formatDateTime = (value) => {
  const date = parseBackendTimestamp(value)

  if (!date) return '-'

  return `${date.toLocaleString('en-IN', {
    timeZone: INDIA_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })} IST`
}

const createEmptyForm = () => ({
  utilityType: 'Electricity',
  year: String(currentYear),
  month: MONTHS[new Date().getMonth()],
  previousReading: '',
  currentReading: '',
  numberOfDays: '',
  dueDate: '',
  totalDueAmount: '',
  billFile: null
})

const getToken = () => sessionStorage.getItem('ms_utilities_token')

const apiRequest = async (endpoint, options = {}) => {
  const token = getToken()

  if (!token) {
    throw new Error('Your session has expired. Please log in again.')
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`
    }
  })

  if (!response.ok) {
    let message = 'Something went wrong. Please try again.'

    try {
      const data = await response.json()
      message = data.detail || data.message || message
    } catch {
      // Keep the default error message.
    }

    if (response.status === 401) {
      sessionStorage.removeItem('ms_utilities_token')
      sessionStorage.removeItem('ms_utilities_user')
      window.location.reload()
      throw new Error('Session expired. Please log in again.')
    }

    throw new Error(message)
  }

  return response.json()
}

function BranchDashboard() {
  const [activeTab, setActiveTab] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const [branch, setBranch] = useState(null)
  const [summary, setSummary] = useState(null)
  const [submissions, setSubmissions] = useState([])

  const [formData, setFormData] = useState(createEmptyForm)

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [downloadingDocumentId, setDownloadingDocumentId] = useState(null)

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [editingSubmission, setEditingSubmission] = useState(null)

  const accountNumberLabel =
    formData.utilityType === 'Electricity' ? 'USC Number' : 'CAN Number'

  const accountNumber =
    formData.utilityType === 'Electricity'
      ? branch?.usc_number
      : branch?.can_number

  const totalUnits =
    formData.currentReading !== '' &&
    formData.previousReading !== ''
      ? Number(formData.currentReading) - Number(formData.previousReading)
      : ''

  // ==========================================
  // LOAD BRANCH AND DATABASE RECORDS
  // ==========================================

  const loadDashboardData = useCallback(async () => {
    try {
      setError('')

      const storedUser = sessionStorage.getItem('ms_utilities_user')
      const loggedInUser = storedUser ? JSON.parse(storedUser) : null

      const branchList = await apiRequest('/api/branches')

      if (!Array.isArray(branchList) || branchList.length === 0) {
        throw new Error('No branch is assigned to this account.')
      }

      const selectedBranch =
        branchList.find(
          (item) =>
            item.branch_name === loggedInUser?.branch_name
        ) || branchList[0]

      const branchId = selectedBranch.id

      if (!branchId) {
        throw new Error('Unable to identify your branch.')
      }

      const [branchData, summaryData, submissionsData] =
        await Promise.all([
          apiRequest(`/api/branches/${branchId}`),
          apiRequest(`/api/branches/${branchId}/summary`),
          apiRequest(
            `/api/submissions?branch_id=${branchId}&skip=0&limit=500`
          )
        ])

      setBranch(branchData)
      setSummary(summaryData)
      setSubmissions(submissionsData.submissions || [])
    } catch (err) {
      console.error('Dashboard loading error:', err)
      setError(err.message || 'Unable to connect to the backend.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  // ==========================================
  // FORM HANDLING
  // ==========================================

  const handleChange = (event) => {
    const { name, value, files } = event.target

    setFormData((previous) => ({
      ...previous,
      [name]: files ? files[0] : value
    }))
  }

  const resetForm = () => {
    setFormData(createEmptyForm())
    setEditingSubmission(null)
  }

  // ==========================================
  // CREATE / RESUBMIT UTILITY BILL
  // ==========================================

  const handleSubmit = async (event) => {
    event.preventDefault()

    setError('')
    setSuccess('')

    if (!branch?.id) {
      setError('Branch information is unavailable.')
      return
    }

    if (!accountNumber) {
      setError(
        `Your branch ${accountNumberLabel} has not been configured. Please contact the Admin.`
      )
      return
    }

    const previousReading = Number(formData.previousReading)
    const currentReading = Number(formData.currentReading)
    const days = Number(formData.numberOfDays)
    const amount = Number(formData.totalDueAmount)
    const units = currentReading - previousReading

    if (
      formData.previousReading === '' ||
      formData.currentReading === ''
    ) {
      setError('Please enter both meter readings.')
      return
    }

    if (
      !Number.isInteger(previousReading) ||
      !Number.isInteger(currentReading) ||
      previousReading < 0 ||
      currentReading < 0
    ) {
      setError('Meter readings must be valid non-negative whole numbers.')
      return
    }

    if (currentReading < previousReading) {
      setError('Current reading cannot be less than previous reading.')
      return
    }

    if (!Number.isInteger(days) || days < 1 || days > 366) {
      setError('Please enter a valid number of days (1-366).')
      return
    }

    if (!formData.dueDate) {
      setError('Please select the utility bill due date.')
      return
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Please enter a valid total due amount.')
      return
    }

    if (!editingSubmission && !formData.billFile) {
      setError('Please upload the utility bill.')
      return
    }

    setSubmitting(true)

    try {
      const payload = new FormData()

      payload.append('utility_type', formData.utilityType)
      payload.append('month', String(MONTHS.indexOf(formData.month) + 1))
      payload.append('year', String(Number(formData.year)))
      payload.append('amount', String(amount))
      payload.append('previous_reading', String(previousReading))
      payload.append('current_reading', String(currentReading))
      payload.append('total_units', String(units))
      payload.append('number_of_days', String(days))
      payload.append('due_date', formData.dueDate)

      if (formData.billFile) {
        payload.append('bill_file', formData.billFile)
      }

      if (editingSubmission) {
        await apiRequest(
          `/api/submissions/${editingSubmission}/resubmit`,
          {
            method: 'POST',
            body: payload
          }
        )

        setSuccess(
          'Your corrected bill has been successfully resubmitted for verification.'
        )
      } else {
        payload.append('branch_id', String(branch.id))

        await apiRequest('/api/submissions', {
          method: 'POST',
          body: payload
        })

        setSuccess(
          'Utility bill submitted successfully! It is now pending verification.'
        )
      }

      resetForm()
      await loadDashboardData()
      setActiveTab('history')
    } catch (err) {
      console.error('Submission error:', err)
      setError(err.message || 'Unable to submit the utility bill.')
    } finally {
      setSubmitting(false)
    }
  }

  // ==========================================
  // CORRECTION WORKFLOW
  // ==========================================

  const startCorrection = (item) => {
    if (item.status !== 'Returned for Correction') {
      setError('Only bills returned for correction can be resubmitted.')
      return
    }

    setEditingSubmission(item.id)

    setFormData({
      utilityType: item.utility_type || 'Electricity',
      year: String(item.year || currentYear),
      month: MONTHS[(item.month || 1) - 1],
      previousReading: String(item.previous_reading ?? ''),
      currentReading: String(item.current_reading ?? ''),
      numberOfDays: String(item.number_of_days ?? ''),
      dueDate: item.due_date || '',
      totalDueAmount: String(item.amount ?? ''),
      billFile: null
    })

    setError('')
    setSuccess('')
    setActiveTab('submit')
  }

  // ==========================================
  // AUTHENTICATED DOCUMENT DOWNLOAD
  // ==========================================

  const downloadDocument = async (doc) => {
    try {
      setError('')
      setDownloadingDocumentId(doc.id)

      const token = getToken()

      if (!token) {
        throw new Error('Your session has expired. Please log in again.')
      }

      const response = await fetch(
        `${API_BASE_URL}${doc.download_url}`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      )

      if (!response.ok) {
        throw new Error('Unable to download this document.')
      }

      const blob = await response.blob()
      const downloadUrl = window.URL.createObjectURL(blob)

      const link = window.document.createElement('a')
      link.href = downloadUrl
      link.download = doc.original_filename || 'utility-document'

      window.document.body.appendChild(link)
      link.click()
      link.remove()

      window.URL.revokeObjectURL(downloadUrl)
    } catch (err) {
      console.error('Document download error:', err)
      setError(err.message || 'Document download failed.')
    } finally {
      setDownloadingDocumentId(null)
    }
  }

  // ==========================================
  // PAYMENT AND RECEIPT HELPERS
  // ==========================================

  const getPaymentReceipt = (item) =>
    item.documents?.find(
      (doc) => doc.document_type === 'Payment Receipt'
    )

  const getBillDocument = (item) =>
    item.documents?.find(
      (doc) => doc.document_type === 'Bill'
    )

  const paidCount = submissions.filter(
    (item) => item.status === 'Paid'
  ).length

  const paymentInitiatedCount = submissions.filter(
    (item) => item.status === 'Payment Initiated'
  ).length

  // ==========================================
  // DASHBOARD CALCULATIONS
  // ==========================================

  const allSubmissions = submissions

  const totalExpense = allSubmissions.reduce(
    (total, item) => total + Number(item.amount || 0),
    0
  )

  const pendingCount = allSubmissions.filter(
    (item) => item.status === 'Pending Verification'
  ).length

  const approvedCount = allSubmissions.filter(
    (item) => item.status === 'Approved for Payment'
  ).length

  const getStatusStyle = (status) => {
    if (status === 'Paid') {
      return { background: '#dcfce7', color: '#166534' }
    }

    if (status === 'Approved for Payment') {
      return { background: '#dbeafe', color: '#1d4ed8' }
    }

    if (status === 'Pending Verification') {
      return { background: '#fef3c7', color: '#92400e' }
    }

    if (status === 'Returned for Correction' || status === 'Rejected') {
      return { background: '#fee2e2', color: '#991b1b' }
    }

    if (status === 'Payment Initiated') {
      return { background: '#ede9fe', color: '#6d28d9' }
    }

    return { background: '#e5e7eb', color: '#374151' }
  }

  const openTab = (tab) => {
    setActiveTab(tab)
    setSidebarOpen(false)
    setError('')
    setSuccess('')
  }

  const logout = () => {
    sessionStorage.removeItem('ms_utilities_token')
    sessionStorage.removeItem('ms_utilities_user')
    window.location.reload()
  }

  // ==========================================
  // LOADING SCREEN
  // ==========================================

  if (loading) {
    return (
      <div className="branch-dashboard">
        <main className="branch-main">
          <div className="branch-section-card">
            <p>Loading your branch information...</p>
          </div>
        </main>
      </div>
    )
  }

  // ==========================================
  // MAIN DASHBOARD
  // ==========================================

  return (
    <div className="branch-dashboard">
      <aside className={`branch-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="branch-brand">
          <div className="branch-brand-icon">
            <Building2 size={23} />
          </div>

          <div>
            <h2>MS UTILITIES</h2>
            <span>BRANCH ACCOUNTANT</span>
          </div>
        </div>

        <div className="branch-profile">
          <div className="branch-avatar">MS</div>

          <div>
            <h3>{branch?.branch_name || 'Branch Account'}</h3>
            <p>{branch?.branch_code || 'Branch Portal'}</p>
          </div>
        </div>

        <p className="branch-nav-label">MENU</p>

        <nav className="branch-navigation">
          <button
            className={activeTab === 'dashboard' ? 'active' : ''}
            onClick={() => openTab('dashboard')}
          >
            <LayoutDashboard size={19} />
            Dashboard
          </button>

          <button
            className={activeTab === 'submit' ? 'active' : ''}
            onClick={() => {
              resetForm()
              openTab('submit')
            }}
          >
            <Upload size={19} />
            Submit Utility Bill
          </button>

          <button
            className={activeTab === 'history' ? 'active' : ''}
            onClick={() => openTab('history')}
          >
            <Clock size={19} />
            Submission History
          </button>

          <button
            className={activeTab === 'settings' ? 'active' : ''}
            onClick={() => openTab('settings')}
          >
            <Settings size={19} />
            Settings
          </button>
        </nav>

        <div className="branch-sidebar-bottom">
          <button onClick={logout}>
            <LogOut size={19} />
            Logout
          </button>
        </div>
      </aside>

      <main className="branch-main">
        <header className="branch-header">
          <button
            className="branch-menu-button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            {sidebarOpen ? <X /> : <Menu />}
          </button>

          <div>
            <p>MS SCHOOL MANAGEMENT</p>
            <h2>Branch Accountant Workspace</h2>
          </div>

          <button
            className="branch-notification"
            onClick={loadDashboardData}
            title="Refresh dashboard"
          >
            <RefreshCw size={19} />
          </button>
        </header>

        <section className="branch-content">
          {error && (
            <div
              className="branch-section-card"
              style={{
                background: '#fee2e2',
                color: '#991b1b',
                marginBottom: 20
              }}
            >
              <AlertCircle size={18} /> {error}
            </div>
          )}

          {success && (
            <div
              className="branch-section-card"
              style={{
                background: '#dcfce7',
                color: '#166534',
                marginBottom: 20
              }}
            >
              <CheckCircle2 size={18} /> {success}
            </div>
          )}

          {/* DASHBOARD */}

          {activeTab === 'dashboard' && (
            <>
              <div className="branch-welcome">
                <div>
                  <span>BRANCH ACCOUNTANT PORTAL</span>
                  <h1>Welcome Back!</h1>
                  <p>
                    Record monthly electricity and water bills,
                    upload supporting documents and track verification.
                  </p>

                  {branch && (
                    <>
                      <p>
                        <strong>{branch.branch_name}</strong>
                        {' Â· '}
                        {branch.location || 'Location not configured'}
                      </p>

                      <p>
                        <strong>Electricity USC Number:</strong>{' '}
                        {branch.usc_number || 'Not configured'}
                      </p>

                      <p>
                        <strong>Water CAN Number:</strong>{' '}
                        {branch.can_number || 'Not configured'}
                      </p>
                    </>
                  )}
                </div>

                <button onClick={() => openTab('submit')}>
                  <Plus size={18} />
                  New Submission
                </button>
              </div>

              <div className="branch-stats">
                <div className="branch-stat-card">
                  <div className="branch-stat-icon blue">
                    <FileText />
                  </div>
                  <p>Total Submissions</p>
                  <h2>{allSubmissions.length}</h2>
                  <span>Recorded bills</span>
                </div>

                <div className="branch-stat-card">
                  <div className="branch-stat-icon green">
                    <CheckCircle2 />
                  </div>
                  <p>Approved Bills</p>
                  <h2>{approvedCount}</h2>
                  <span>Approved for payment</span>
                </div>

                <div className="branch-stat-card">
                  <div className="branch-stat-icon orange">
                    <Clock />
                  </div>
                  <p>Pending Verification</p>
                  <h2>{pendingCount}</h2>
                  <span>Awaiting verifier review</span>
                </div>

                <div className="branch-stat-card">
                  <div className="branch-stat-icon purple">
                    <Wallet />
                  </div>
                  <p>Total Utility Expense</p>
                  <h2>{formatCurrency(totalExpense)}</h2>
                  <span>Recorded expenditure</span>
                </div>
              </div>

              {/* PAYMENT SUMMARY */}

              <div className="branch-stats">
                <div className="branch-stat-card">
                  <div className="branch-stat-icon green">
                    <CheckCircle2 />
                  </div>
                  <p>Paid Bills</p>
                  <h2>{paidCount}</h2>
                  <span>Payments completed</span>
                </div>

                <div className="branch-stat-card">
                  <div className="branch-stat-icon purple">
                    <CreditCard />
                  </div>
                  <p>Payment Initiated</p>
                  <h2>{paymentInitiatedCount}</h2>
                  <span>Awaiting completion</span>
                </div>
              </div>

              <div className="branch-section-card">
                <h2>Quick Actions</h2>
                <p>Manage your branch utility bills.</p>

                <button
                  className="branch-action"
                  onClick={() => openTab('submit')}
                >
                  <Upload size={20} />
                  <span>
                    <strong>Submit Utility Bill</strong>
                    <small>Enter meter readings and upload the bill.</small>
                  </span>
                </button>

                <button
                  className="branch-action"
                  onClick={() => openTab('history')}
                >
                  <Clock size={20} />
                  <span>
                    <strong>View Submission History</strong>
                    <small>Track verification, payments and receipts.</small>
                  </span>
                </button>
              </div>

              <div className="branch-section-card" style={{ marginTop: 22 }}>
                <h2>Recent Submissions</h2>
                <p>Your latest utility bill records.</p>

                {allSubmissions.length === 0 ? (
                  <div className="branch-empty-state">
                    <FileText size={36} />
                    <h3>No submissions yet</h3>
                    <p>Your utility bill records will appear here.</p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        marginTop: 18,
                        textAlign: 'left'
                      }}
                    >
                      <thead>
                        <tr>
                          <th style={{ padding: 12 }}>Submission</th>
                          <th style={{ padding: 12 }}>Utility</th>
                          <th style={{ padding: 12 }}>Amount</th>
                          <th style={{ padding: 12 }}>Status</th>
                        </tr>
                      </thead>

                      <tbody>
                        {allSubmissions.slice(0, 5).map((item) => (
                          <tr key={item.id}>
                            <td style={{ padding: 12 }}>
                              {item.submission_code || `#${item.id}`}
                            </td>
                            <td style={{ padding: 12 }}>
                              {item.utility_type}
                            </td>
                            <td style={{ padding: 12 }}>
                              {formatCurrency(item.amount)}
                            </td>
                            <td style={{ padding: 12 }}>
                              <span
                                style={{
                                  ...getStatusStyle(item.status),
                                  padding: '5px 10px',
                                  borderRadius: 20,
                                  fontSize: 12,
                                  fontWeight: 600
                                }}
                              >
                                {item.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* SUBMIT UTILITY BILL */}

          {activeTab === 'submit' && (
            <div className="branch-section-card">
              <div className="branch-section-heading">
                <div>
                  <span>MONTHLY UTILITY RECORDS</span>
                  <h1>
                    {editingSubmission
                      ? 'Correct Utility Bill'
                      : 'Submit Utility Bill'}
                  </h1>
                  <p>
                    Enter the meter readings and bill details exactly
                    as shown on the original utility bill.
                  </p>
                </div>
              </div>

              {!accountNumber && (
                <div
                  style={{
                    padding: 14,
                    background: '#fee2e2',
                    color: '#991b1b',
                    borderRadius: 10,
                    marginBottom: 18
                  }}
                >
                  Your branch {accountNumberLabel} has not been configured.
                  Please contact the Admin before submitting bills.
                </div>
              )}

              <form
                className="branch-submission-form"
                onSubmit={handleSubmit}
              >
                <div className="branch-form-row">
                  <label>
                    Utility Type
                    <select
                      name="utilityType"
                      value={formData.utilityType}
                      onChange={handleChange}
                      required
                    >
                      <option value="Electricity">Electricity</option>
                      <option value="Water">Water</option>
                    </select>
                  </label>

                  <label>
                    {accountNumberLabel} (Admin Registered)
                    <input
                      type="text"
                      value={accountNumber || ''}
                      readOnly
                      placeholder={`No ${accountNumberLabel} configured by Admin`}
                    />
                  </label>
                </div>

                <div className="branch-form-row">
                  <label>
                    Billing Year
                    <select
                      name="year"
                      value={formData.year}
                      onChange={handleChange}
                      required
                    >
                      {[currentYear - 1, currentYear, currentYear + 1].map(
                        (year) => (
                          <option key={year} value={year}>{year}</option>
                        )
                      )}
                    </select>
                  </label>

                  <label>
                    Billing Month
                    <select
                      name="month"
                      value={formData.month}
                      onChange={handleChange}
                      required
                    >
                      {MONTHS.map((month) => (
                        <option key={month} value={month}>{month}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="branch-form-row">
                  <label>
                    Previous Reading
                    <input
                      type="number"
                      name="previousReading"
                      min="0"
                      step="1"
                      value={formData.previousReading}
                      onChange={handleChange}
                      placeholder="Enter previous reading"
                      required
                    />
                  </label>

                  <label>
                    Current Reading
                    <input
                      type="number"
                      name="currentReading"
                      min="0"
                      step="1"
                      value={formData.currentReading}
                      onChange={handleChange}
                      placeholder="Enter current reading"
                      required
                    />
                  </label>
                </div>

                <div className="branch-form-row">
                  <label>
                    Total Units Consumed
                    <input
                      type="number"
                      value={totalUnits}
                      readOnly
                      placeholder="Automatically calculated"
                    />
                    <small>
                      Current reading minus previous reading.
                    </small>
                  </label>

                  <label>
                    Number of Days
                    <input
                      type="number"
                      name="numberOfDays"
                      min="1"
                      max="366"
                      step="1"
                      value={formData.numberOfDays}
                      onChange={handleChange}
                      placeholder="Enter number of days"
                      required
                    />
                  </label>
                </div>

                <label>
                  Bill Due Date
                  <input
                    type="date"
                    name="dueDate"
                    value={formData.dueDate}
                    onChange={handleChange}
                    required
                  />
                </label>

                <label>
                  Total Due Amount (₹)
                  <input
                    type="number"
                    name="totalDueAmount"
                    min="0.01"
                    step="0.01"
                    value={formData.totalDueAmount}
                    onChange={handleChange}
                    placeholder="Enter total amount due"
                    required
                  />
                </label>

                <label>
                  Upload Utility Bill
                  <input
                    type="file"
                    name="billFile"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={handleChange}
                    required={!editingSubmission}
                  />
                  <small>
                    Accepted formats: PDF, JPG, JPEG and PNG.
                    {editingSubmission
                      ? ' You may leave this empty to retain the previously uploaded bill.'
                      : ''}
                  </small>
                </label>

                <div
                  style={{
                    padding: 15,
                    borderRadius: 10,
                    background: '#f1f5f9',
                    color: '#475569',
                    marginTop: 8
                  }}
                >
                  <strong>Before submitting:</strong>
                  <p>
                    Verify that the {accountNumberLabel}, meter readings, units,
                    billing days and total due amount match the uploaded bill.
                    The Verifier will compare these details with your document.
                  </p>
                </div>

                <button
                  type="submit"
                  className="branch-submit-button"
                  disabled={submitting || !accountNumber}
                >
                  {submitting ? (
                    <>
                      <RefreshCw size={18} />
                      {editingSubmission ? 'Resubmitting...' : 'Submitting...'}
                    </>
                  ) : (
                    <>
                      <Upload size={18} />
                      {editingSubmission
                        ? 'Resubmit Corrected Bill'
                        : 'Submit Utility Details'}
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* SUBMISSION HISTORY */}

          {activeTab === 'history' && (
            <div className="branch-section-card">
              <span>RECORDS</span>
              <h1>Submission History</h1>
              <p>
                Track your submitted bills, verification progress,
                payment information and uploaded payment receipts.
              </p>

              {allSubmissions.length === 0 ? (
                <div className="branch-empty-state">
                  <FileText size={36} />
                  <h3>No submissions yet</h3>
                  <p>Your submitted utility bills will appear here.</p>
                  <button onClick={() => openTab('submit')}>
                    Create First Submission
                  </button>
                </div>
              ) : (
                <div style={{ overflowX: 'auto', marginTop: 24 }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      textAlign: 'left',
                      minWidth: 1250
                    }}
                  >
                    <thead>
                      <tr>
                        <th style={{ padding: 12 }}>Submission ID</th>
                        <th style={{ padding: 12 }}>Utility</th>
                        <th style={{ padding: 12 }}>Account Number</th>
                        <th style={{ padding: 12 }}>Units</th>
                        <th style={{ padding: 12 }}>Amount</th>
                        <th style={{ padding: 12 }}>Status</th>
                        <th style={{ padding: 12 }}>Submitted (IST)</th>
                        <th style={{ padding: 12 }}>Payment Details (IST)</th>
                        <th style={{ padding: 12 }}>Bill</th>
                        <th style={{ padding: 12 }}>Payment Receipt</th>
                        <th style={{ padding: 12 }}>Correction</th>
                      </tr>
                    </thead>

                    <tbody>
                      {allSubmissions.map((item) => {
                        const canCorrect =
                          item.status === 'Returned for Correction'

                        const receipt = getPaymentReceipt(item)
                        const billDocument = getBillDocument(item)
                        const payment = item.payment

                        const itemAccountLabel =
                          item.utility_type === 'Electricity'
                            ? 'USC Number'
                            : 'CAN Number'

                        const itemAccountNumber =
                          item.utility_type === 'Electricity'
                            ? branch?.usc_number
                            : branch?.can_number

                        return (
                          <tr key={item.id}>
                            <td style={{ padding: 12 }}>
                              <strong>
                                {item.submission_code || `#${item.id}`}
                              </strong>
                            </td>

                            <td style={{ padding: 12 }}>
                              {item.utility_type}
                            </td>

                            <td style={{ padding: 12 }}>
                              <div style={{ fontSize: 12 }}>
                                <strong>{itemAccountLabel}</strong>
                                <br />
                                {itemAccountNumber || '-'}
                              </div>
                            </td>

                            <td style={{ padding: 12 }}>
                              {item.total_units ?? '-'}
                            </td>

                            <td style={{ padding: 12 }}>
                              {formatCurrency(item.amount)}
                            </td>

                            <td style={{ padding: 12 }}>
                              <span
                                style={{
                                  ...getStatusStyle(item.status),
                                  padding: '5px 10px',
                                  borderRadius: 20,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {item.status}
                              </span>
                            </td>

                            <td style={{ padding: 12, whiteSpace: 'nowrap' }}>
                              {formatDate(item.submitted_at)}
                            </td>

                            {/* PAYMENT INFORMATION */}

                            <td style={{ padding: 12, minWidth: 190 }}>
                              {payment ? (
                                <div style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6,
                                  fontSize: 12
                                }}>
                                  <strong>
                                    {payment.initiated_by || 'Payment Initiator'}
                                  </strong>

                                  <span>
                                    Reference:{' '}
                                    {payment.transaction_reference || 'Not recorded'}
                                  </span>

                                  <span>
                                    Initiated:{' '}
                                    {formatDateTime(payment.initiated_at)}
                                  </span>

                                  {payment.paid_at && (
                                    <span style={{ color: '#15803d' }}>
                                      Paid: {formatDateTime(payment.paid_at)}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>
                                  No payment record yet
                                </span>
                              )}
                            </td>

                            {/* ORIGINAL BILL */}

                            <td style={{ padding: 12 }}>
                              {billDocument ? (
                                <button
                                  type="button"
                                  onClick={() => downloadDocument(billDocument)}
                                  disabled={downloadingDocumentId === billDocument.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    border: 'none',
                                    background: 'transparent',
                                    cursor: 'pointer',
                                    color: '#2563eb',
                                    whiteSpace: 'nowrap'
                                  }}
                                >
                                  <Download size={15} />
                                  {downloadingDocumentId === billDocument.id
                                    ? 'Downloading...'
                                    : 'Download Bill'}
                                </button>
                              ) : (
                                '-'
                              )}
                            </td>

                            {/* PAYMENT RECEIPT */}

                            <td style={{ padding: 12 }}>
                              {receipt ? (
                                <button
                                  type="button"
                                  onClick={() => downloadDocument(receipt)}
                                  disabled={downloadingDocumentId === receipt.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    border: 'none',
                                    background: '#dcfce7',
                                    color: '#166534',
                                    padding: '8px 11px',
                                    borderRadius: 8,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    fontWeight: 600
                                  }}
                                >
                                  <Download size={15} />
                                  {downloadingDocumentId === receipt.id
                                    ? 'Downloading...'
                                    : 'Download Receipt'}
                                </button>
                              ) : (
                                <span style={{
                                  color: '#94a3b8',
                                  fontSize: 12
                                }}>
                                  {item.status === 'Paid'
                                    ? 'Receipt unavailable'
                                    : 'Not uploaded yet'}
                                </span>
                              )}
                            </td>

                            {/* CORRECTION ACTION */}

                            <td style={{ padding: 12 }}>
                              {canCorrect ? (
                                <button
                                  onClick={() => startCorrection(item)}
                                  title="Correct and resubmit"
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    whiteSpace: 'nowrap'
                                  }}
                                >
                                  <RotateCcw size={16} />
                                  Correct
                                </button>
                              ) : (
                                '-'
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          {/* ACCOUNT SETTINGS */}

          {activeTab === 'settings' && (
            <div>
              <div className="branch-section-card">
                <span>ACCOUNT SECURITY</span>
                <h1>Account Settings</h1>
                <p>
                  Manage your account security and update your password.
                </p>
              </div>

              <ChangePassword />
            </div>
          )}

        </section>
      </main>
    </div>
  )
}

export default BranchDashboard

