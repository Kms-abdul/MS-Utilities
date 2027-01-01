
import { useEffect, useMemo, useState } from 'react'
import {
  LayoutDashboard,
  FileCheck2,
  Clock3,
  CheckCircle2,
  RotateCcw,
  Search,
  Bell,
  LogOut,
  Menu,
  X,
  Eye,
  Check,
  AlertCircle,
  Building2,
  Zap,
  Droplets,
  FileText,
  CalendarDays,
  ArrowLeft,
  Download,
  RefreshCw,
  Settings,
} from 'lucide-react'
import './VerifierDashboard.css'
import ChangePassword from '../../components/ChangePassword.jsx'

// ==========================================
// API CONFIGURATION
// ==========================================

const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`

const getToken = () => sessionStorage.getItem('ms_utilities_token')

const getCurrentUser = () => {
  try {
    return JSON.parse(
      sessionStorage.getItem('ms_utilities_user') || '{}'
    )
  } catch {
    return {}
  }
}

const apiRequest = async (endpoint, options = {}) => {
  const token = getToken()

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(
      data.detail || data.message || `Request failed (${response.status})`
    )
  }

  return data
}

// ==========================================
// FORMATTERS
// ==========================================

const INDIA_TIME_ZONE = 'Asia/Kolkata'

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0)

const formatNumber = (number) =>
  new Intl.NumberFormat('en-IN').format(Number(number) || 0)

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const formatMonth = (month) => {
  const monthNumber = Number(month)

  if (monthNumber >= 1 && monthNumber <= 12) {
    return monthNames[monthNumber - 1]
  }

  return String(month || '')
}

// ==========================================
// UTC TO IST TIMESTAMP HANDLING
// ==========================================

const parseBackendTimestamp = (value) => {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  const raw = String(value).trim()

  if (!raw) return null

  // Date-only values remain date-only.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsedDate = new Date(`${raw}T00:00:00Z`)

    return Number.isNaN(parsedDate.getTime())
      ? null
      : parsedDate
  }

  // Backend stores naive timestamps as UTC.
  // Explicit Z or timezone offsets are respected.
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)

  const parsed = new Date(
    hasTimezone
      ? raw
      : `${raw.replace(' ', 'T')}Z`
  )

  return Number.isNaN(parsed.getTime()) ? null : parsed
}

const formatDate = (value) => {
  const date = parseBackendTimestamp(value)

  if (!date) return '—'

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: INDIA_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

const formatDateTime = (value) => {
  const date = parseBackendTimestamp(value)

  if (!date) return '—'

  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: INDIA_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date)} IST`
}

// ==========================================
// BACKEND SUBMISSION TO UI FORMAT
// ==========================================

const normalizeSubmission = (item) => ({
  ...item,
  code: item.submission_code || `MSU-${item.id}`,
  branch: item.branch_name || 'Unknown Branch',
  utilityType: item.utility_type || 'Electricity',
  month: formatMonth(item.month),
  year: item.year,
  uscNumber: item.usc_number || '—',
  previousReading: item.previous_reading,
  currentReading: item.current_reading,
  totalUnits: item.total_units,
  numberOfDays: item.number_of_days,
  totalDueAmount: item.amount,
  submittedDate: formatDateTime(item.submitted_at),
  documents: item.documents || [],
})

// ==========================================
// MAIN COMPONENT
// ==========================================

export default function VerifierDashboard() {
  const [activePage, setActivePage] = useState('Overview')
  const [submissions, setSubmissions] = useState([])
  const [selectedSubmission, setSelectedSubmission] = useState(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  const [returnNote, setReturnNote] = useState('')
  const [showReturnBox, setShowReturnBox] = useState(false)

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notification, setNotification] = useState('')

  const [loading, setLoading] = useState(true)
  const [submittingReview, setSubmittingReview] = useState(false)
  const [error, setError] = useState('')

  const [documentPreviewUrl, setDocumentPreviewUrl] = useState('')
  const [documentPreviewType, setDocumentPreviewType] = useState('')
  const [documentLoading, setDocumentLoading] = useState(false)
  const [documentError, setDocumentError] = useState('')

  const currentUser = getCurrentUser()

  const reviewerName =
    currentUser.full_name ||
    currentUser.email ||
    'Verifier User'

  // ==========================================
  // LOAD SUBMISSIONS
  // ==========================================

  const loadSubmissions = async () => {
    try {
      setLoading(true)
      setError('')

      const data = await apiRequest(
        '/api/submissions?skip=0&limit=500'
      )

      const records = (data.submissions || []).map(
        normalizeSubmission
      )

      setSubmissions(records)

      // Refresh selected submission if it is currently open.
      setSelectedSubmission((current) => {
        if (!current) return null

        return (
          records.find((item) => item.id === current.id) || null
        )
      })
    } catch (err) {
      setError(err.message || 'Unable to load submissions.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSubmissions()
  }, [])

  // ==========================================
  // NOTIFICATIONS
  // ==========================================

  const showMessage = (message) => {
    setNotification(message)

    window.setTimeout(() => {
      setNotification('')
    }, 3500)
  }

  // ==========================================
  // SUBMISSION COUNTS
  // ==========================================

  const pending = submissions.filter(
    (item) => item.status === 'Pending Verification'
  )

  const approved = submissions.filter(
    (item) => item.status === 'Approved for Payment'
  )

  const returned = submissions.filter(
    (item) => item.status === 'Returned for Correction'
  )

  // ==========================================
  // SEARCH AND FILTER
  // ==========================================

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((item) => {
      const search = searchTerm.toLowerCase()

      const matchesSearch =
        (item.branch || '').toLowerCase().includes(search) ||
        (item.code || '').toLowerCase().includes(search) ||
        (item.utilityType || '').toLowerCase().includes(search) ||
        (item.uscNumber || '').toLowerCase().includes(search)

      const matchesStatus =
        statusFilter === 'All' || item.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [submissions, searchTerm, statusFilter])

  const displayedSubmissions =
    activePage === 'Verification Queue'
      ? filteredSubmissions.filter(
          (item) => item.status === 'Pending Verification'
        )
      : activePage === 'Review History'
        ? filteredSubmissions.filter(
            (item) => item.status !== 'Pending Verification'
          )
        : filteredSubmissions

  // ==========================================
  // NAVIGATION
  // ==========================================

  const navigation = [
    { label: 'Overview', icon: LayoutDashboard },
    { label: 'Verification Queue', icon: FileCheck2 },
    { label: 'Review History', icon: Clock3 },
    { label: 'Settings', icon: Settings },
  ]

  const getStatusClass = (status) => {
    if (status === 'Pending Verification') return 'pending'
    if (status === 'Approved for Payment') return 'approved'
    if (status === 'Returned for Correction') return 'returned'
    if (status === 'Payment Initiated') return 'initiated'
    if (status === 'Paid') return 'paid'
    if (status === 'Rejected') return 'returned'

    return 'pending'
  }

  const getUtilityIcon = (type) =>
    type === 'Electricity' ? Zap : Droplets

  const openSubmission = (submission) => {
    setSelectedSubmission(submission)
    setShowReturnBox(false)
    setReturnNote('')
    setDocumentPreviewUrl('')
    setDocumentPreviewType('')
    setDocumentError('')
  }

  // ==========================================
  // DOCUMENT PREVIEW
  // ==========================================

  const billDocument = selectedSubmission?.documents?.find(
    (document) => document.document_type === 'Bill'
  ) || selectedSubmission?.documents?.[0]

  const openBillDocument = async () => {
    if (!billDocument?.download_url) {
      setDocumentError('No uploaded bill document is available.')
      return
    }

    try {
      setDocumentLoading(true)
      setDocumentError('')

      const token = getToken()

      const response = await fetch(
        `${API_BASE_URL}${billDocument.download_url}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      if (!response.ok) {
        throw new Error('Unable to retrieve the uploaded bill.')
      }

      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)

      setDocumentPreviewUrl((previousUrl) => {
        if (previousUrl) URL.revokeObjectURL(previousUrl)
        return objectUrl
      })

      setDocumentPreviewType(
        billDocument.content_type || blob.type || ''
      )
    } catch (err) {
      setDocumentError(err.message)
    } finally {
      setDocumentLoading(false)
    }
  }

  const closeReview = () => {
    setSelectedSubmission(null)
    setShowReturnBox(false)
    setReturnNote('')
    setDocumentError('')

    if (documentPreviewUrl) {
      URL.revokeObjectURL(documentPreviewUrl)
      setDocumentPreviewUrl('')
    }
  }

  useEffect(() => {
    return () => {
      if (documentPreviewUrl) {
        URL.revokeObjectURL(documentPreviewUrl)
      }
    }
  }, [documentPreviewUrl])

  // ==========================================
  // APPROVE / RETURN SUBMISSION
  // ==========================================

  const submitReview = async (action, note = '') => {
    if (!selectedSubmission) return

    if (action === 'Returned for Correction' && !note.trim()) {
      showMessage('Please enter a correction reason.')
      return
    }

    try {
      setSubmittingReview(true)

      const requestBody = {
        action,
        reviewer_name: reviewerName,
        ...(action === 'Returned for Correction'
          ? { note: note.trim() }
          : {}),
      }

      const response = await apiRequest(
        `/api/submissions/${selectedSubmission.id}/review`,
        {
          method: 'POST',
          body: JSON.stringify(requestBody),
        }
      )

      const updatedSubmission = normalizeSubmission(
        response.submission
      )

      setSubmissions((current) =>
        current.map((item) =>
          item.id === updatedSubmission.id
            ? updatedSubmission
            : item
        )
      )

      closeReview()
      setReturnNote('')
      setShowReturnBox(false)

      showMessage(
        action === 'Approved'
          ? 'Submission approved and forwarded for payment.'
          : 'Submission returned to the Branch Accountant.'
      )

      await loadSubmissions()
    } catch (err) {
      showMessage(err.message || 'Unable to process the review.')
    } finally {
      setSubmittingReview(false)
    }
  }

  // ==========================================
  // LOGOUT
  // ==========================================

  const handleLogout = () => {
    sessionStorage.removeItem('ms_utilities_token')
    sessionStorage.removeItem('ms_utilities_user')
    window.location.reload()
  }

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="verifier-dashboard">
      <aside className={`verifier-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="verifier-brand">
          <div className="verifier-brand-mark">MS</div>
          <div>
            <h2>MS UTILITIES</h2>
            <span>TRACK MANAGEMENT</span>
          </div>

          <button
            className="verifier-mobile-close"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="verifier-profile">
          <div className="verifier-avatar">
            {(currentUser.full_name || 'V').charAt(0).toUpperCase()}
          </div>
          <div>
            <strong>{currentUser.full_name || 'Verifier'}</strong>
            <span>Verification Department</span>
          </div>
        </div>

        <p className="verifier-nav-label">WORKSPACE</p>

        <nav className="verifier-navigation">
          {navigation.map((item) => {
            const Icon = item.icon

            return (
              <button
                key={item.label}
                className={`verifier-nav-item ${
                  activePage === item.label ? 'active' : ''
                }`}
                onClick={() => {
                  setActivePage(item.label)
                  setSelectedSubmission(null)
                  setSidebarOpen(false)
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>

                {item.label === 'Verification Queue' &&
                  pending.length > 0 && (
                    <span className="verifier-nav-count">
                      {pending.length}
                    </span>
                  )}
              </button>
            )
          })}
        </nav>

        <div className="verifier-sidebar-bottom">
          <div className="verifier-sidebar-note">
            <ShieldCheckIcon />
            <div>
              <strong>Verification Access</strong>
              <span>Review and validate bills</span>
            </div>
          </div>

          <button
            className="verifier-logout"
            onClick={handleLogout}
          >
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="verifier-sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <main className="verifier-main">
        <header className="verifier-header">
          <div className="verifier-header-left">
            <button
              className="verifier-menu-button"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </button>

            <div>
              <span className="verifier-breadcrumb">
                MS UTILITIES TRACK / VERIFIER
              </span>
              <h1>
                {selectedSubmission
                  ? 'Submission Review'
                  : activePage}
              </h1>
            </div>
          </div>

          <div className="verifier-header-right">
            <div className="verifier-date">
              <CalendarDays size={16} />
              <span>Verification Workspace</span>
            </div>

            <button
              className="verifier-bell"
              aria-label="Notifications"
            >
              <Bell size={19} />
              {pending.length > 0 && <span />}
            </button>

            <div className="verifier-header-avatar">
              {(currentUser.full_name || 'V').charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="verifier-content">
          {notification && (
            <div className="verifier-toast">
              <CheckCircle2 size={18} />
              {notification}
            </div>
          )}

          {/* ==================================
              SUBMISSION REVIEW PAGE
          ================================== */}

          {selectedSubmission ? (
            <section className="verifier-review-page">
              <button
                className="verifier-back-button"
                onClick={closeReview}
              >
                <ArrowLeft size={17} />
                Back to submissions
              </button>

              <div className="verifier-review-heading">
                <div>
                  <span className="verifier-eyebrow">
                    BILL VERIFICATION
                  </span>
                  <h2>{selectedSubmission.branch}</h2>
                  <p>
                    Submission ID: {selectedSubmission.code}
                  </p>
                </div>

                <span
                  className={`verifier-status ${getStatusClass(
                    selectedSubmission.status
                  )}`}
                >
                  {selectedSubmission.status}
                </span>
              </div>

              <div className="verifier-review-grid">
                {/* SUBMISSION DETAILS */}

                <section className="verifier-review-card">
                  <div className="verifier-card-heading">
                    <div>
                      <span className="verifier-eyebrow">
                        SUBMISSION DETAILS
                      </span>
                      <h3>Entered bill information</h3>
                    </div>
                    <FileText size={21} />
                  </div>

                  <div className="verifier-detail-grid">
                    <Detail
                      label="Branch"
                      value={selectedSubmission.branch}
                    />

                    <Detail
                      label="Utility category"
                      value={selectedSubmission.utilityType}
                    />

                    <Detail
                      label="Billing period"
                      value={`${selectedSubmission.month} ${selectedSubmission.year}`}
                    />

                    <Detail
                      label="USC Number"
                      value={selectedSubmission.uscNumber}
                    />

                    <Detail
                      label="Previous reading"
                      value={`${formatNumber(selectedSubmission.previousReading)} units`}
                    />

                    <Detail
                      label="Current reading"
                      value={`${formatNumber(selectedSubmission.currentReading)} units`}
                    />

                    <Detail
                      label="Total units"
                      value={`${formatNumber(selectedSubmission.totalUnits)} units`}
                    />

                    <Detail
                      label="Number of days"
                      value={`${selectedSubmission.numberOfDays ?? '—'} days`}
                    />
                  </div>

                  <div className="verifier-amount-box">
                    <span>Total due amount</span>
                    <strong>
                      {formatCurrency(selectedSubmission.totalDueAmount)}
                    </strong>
                  </div>

                  <div className="verifier-previous-note">
                    <strong>Submitted on</strong>
                    <p>{selectedSubmission.submittedDate}</p>
                  </div>
                </section>

                {/* DOCUMENT INSPECTION */}

                <section className="verifier-review-card">
                  <div className="verifier-card-heading">
                    <div>
                      <span className="verifier-eyebrow">
                        DOCUMENT INSPECTION
                      </span>
                      <h3>Uploaded utility bill</h3>
                    </div>
                    <Eye size={21} />
                  </div>

                  <div className="verifier-document-preview">
                    <div className="verifier-document-icon">
                      <FileText size={34} />
                    </div>

                    {billDocument ? (
                      <>
                        <strong>
                          {billDocument.original_filename}
                        </strong>

                        <span>
                          {billDocument.content_type || 'Uploaded document'}
                        </span>

                        <button
                          className="verifier-review-button"
                          onClick={openBillDocument}
                          disabled={documentLoading}
                        >
                          {documentLoading ? (
                            <RefreshCw size={16} />
                          ) : (
                            <Eye size={16} />
                          )}
                          {documentLoading
                            ? 'Loading bill...'
                            : 'Open uploaded bill'}
                        </button>
                      </>
                    ) : (
                      <>
                        <strong>No bill uploaded</strong>
                        <span>
                          This submission has no available bill document.
                        </span>
                      </>
                    )}

                    {documentError && (
                      <p className="verifier-document-error">
                        {documentError}
                      </p>
                    )}

                    {documentPreviewUrl && (
                      <div className="verifier-document-placeholder">
                        {documentPreviewType.includes('pdf') ? (
                          <iframe
                            title="Uploaded utility bill"
                            src={documentPreviewUrl}
                            width="100%"
                            height="480"
                            style={{
                              border: 0,
                              borderRadius: '8px',
                            }}
                          />
                        ) : documentPreviewType.startsWith('image/') ? (
                          <img
                            src={documentPreviewUrl}
                            alt="Uploaded utility bill"
                            style={{
                              width: '100%',
                              height: 'auto',
                              borderRadius: '8px',
                            }}
                          />
                        ) : (
                          <p>
                            This file type cannot be previewed here.
                            Use the download link below.
                          </p>
                        )}

                        <a
                          href={documentPreviewUrl}
                          download={billDocument?.original_filename || 'bill'}
                          className="verifier-review-button"
                        >
                          <Download size={16} />
                          Download bill
                        </a>
                      </div>
                    )}
                  </div>

                  <div className="verifier-checklist">
                    <h4>Verification checklist</h4>
                    <p>
                      Compare these details against the original uploaded bill:
                    </p>
                    <ul>
                      <li>USC number and branch details</li>
                      <li>Previous and current meter readings</li>
                      <li>Total units consumed</li>
                      <li>Billing period and number of days</li>
                      <li>Total amount due</li>
                    </ul>
                  </div>
                </section>
              </div>

              {/* REVIEW DECISION */}

              {selectedSubmission.status === 'Pending Verification' && (
                <div className="verifier-decision-panel">
                  {!showReturnBox ? (
                    <>
                      <div>
                        <h3>Verification decision</h3>
                        <p>
                          Approve the submission if all details match the
                          uploaded bill, or return it with a correction reason.
                        </p>
                      </div>

                      <div className="verifier-decision-actions">
                        <button
                          className="verifier-return-button"
                          onClick={() => setShowReturnBox(true)}
                          disabled={submittingReview}
                        >
                          <RotateCcw size={17} />
                          Return for Correction
                        </button>

                        <button
                          className="verifier-approve-button"
                          onClick={() => submitReview('Approved')}
                          disabled={submittingReview}
                        >
                          <Check size={18} />
                          {submittingReview
                            ? 'Processing...'
                            : 'Approve Submission'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="verifier-return-form">
                      <div>
                        <h3>Reason for correction</h3>
                        <p>
                          Explain what the Branch Accountant needs to correct.
                        </p>
                      </div>

                      <textarea
                        value={returnNote}
                        onChange={(event) =>
                          setReturnNote(event.target.value)
                        }
                        placeholder="Enter the correction reason..."
                        rows={4}
                        maxLength={1000}
                      />

                      <div className="verifier-decision-actions">
                        <button
                          className="verifier-cancel-button"
                          onClick={() => {
                            setShowReturnBox(false)
                            setReturnNote('')
                          }}
                          disabled={submittingReview}
                        >
                          Cancel
                        </button>

                        <button
                          className="verifier-return-button"
                          disabled={
                            !returnNote.trim() || submittingReview
                          }
                          onClick={() =>
                            submitReview(
                              'Returned for Correction',
                              returnNote
                            )
                          }
                        >
                          <RotateCcw size={17} />
                          {submittingReview
                            ? 'Processing...'
                            : 'Confirm Return'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedSubmission.status !== 'Pending Verification' && (
                <div className="verifier-decision-panel">
                  <div>
                    <h3>Review completed</h3>
                    <p>
                      This submission is currently marked as{' '}
                      <strong>{selectedSubmission.status}</strong>.
                      No further verification decision is available.
                    </p>
                  </div>
                </div>
              )}
            </section>
          ) : activePage === 'Settings' ? (
            <section className="verifier-review-page">
              <div className="verifier-review-heading">
                <div>
                  <span className="verifier-eyebrow">
                    ACCOUNT SECURITY
                  </span>
                  <h2>Account Settings</h2>
                  <p>
                    Manage your account security and update your password.
                  </p>
                </div>
                <CheckCircle2 size={24} />
              </div>

              <ChangePassword />
            </section>
          ) : (
            <>
              {/* ==================================
                  OVERVIEW
              ================================== */}

              <div className="verifier-welcome">
                <div>
                  <span className="verifier-eyebrow">
                    VERIFICATION CONTROL CENTRE
                  </span>
                  <h2>
                    Review. Verify. <span>Approve.</span>
                  </h2>
                  <p>
                    Validate utility bill submissions before they move to
                    the payment process.
                  </p>
                </div>

                <div className="verifier-welcome-icon">
                  <FileCheck2 size={34} />
                </div>
              </div>

              {/* STATS */}

              <div className="verifier-stats">
                <StatCard
                  icon={FileCheck2}
                  label="Total Submissions"
                  value={submissions.length}
                  color="blue"
                />

                <StatCard
                  icon={Clock3}
                  label="Pending Verification"
                  value={pending.length}
                  color="orange"
                />

                <StatCard
                  icon={CheckCircle2}
                  label="Approved"
                  value={approved.length}
                  color="green"
                />

                <StatCard
                  icon={RotateCcw}
                  label="Returned"
                  value={returned.length}
                  color="red"
                />
              </div>

              {/* SUBMISSION TABLE */}

              <section className="verifier-list-section">
                <div className="verifier-list-heading">
                  <div>
                    <span className="verifier-eyebrow">
                      SUBMISSION MANAGEMENT
                    </span>

                    <h3>
                      {activePage === 'Verification Queue'
                        ? 'Pending Verification Queue'
                        : activePage === 'Review History'
                          ? 'Reviewed Submissions'
                          : 'Recent Submissions'}
                    </h3>

                    <p>
                      Inspect submitted utility bills and review their details.
                    </p>
                  </div>

                  <div className="verifier-list-count">
                    {displayedSubmissions.length} records
                  </div>
                </div>

                <div className="verifier-table-toolbar">
                  <div className="verifier-search">
                    <Search size={18} />
                    <input
                      type="text"
                      placeholder="Search branch, submission ID..."
                      value={searchTerm}
                      onChange={(event) =>
                        setSearchTerm(event.target.value)
                      }
                    />
                  </div>

                  <select
                    value={statusFilter}
                    onChange={(event) =>
                      setStatusFilter(event.target.value)
                    }
                  >
                    <option value="All">All statuses</option>
                    <option value="Pending Verification">
                      Pending Verification
                    </option>
                    <option value="Returned for Correction">
                      Returned for Correction
                    </option>
                    <option value="Approved for Payment">
                      Approved for Payment
                    </option>
                    <option value="Payment Initiated">
                      Payment Initiated
                    </option>
                    <option value="Paid">Paid</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </div>

                {error && (
                  <div className="verifier-error-message">
                    <AlertCircle size={18} />
                    <span>{error}</span>
                    <button onClick={loadSubmissions}>
                      <RefreshCw size={15} />
                      Retry
                    </button>
                  </div>
                )}

                <div className="verifier-table-wrap">
                  <table className="verifier-table">
                    <thead>
                      <tr>
                        <th>SUBMISSION</th>
                        <th>BRANCH</th>
                        <th>UTILITY</th>
                        <th>BILLING PERIOD</th>
                        <th>AMOUNT</th>
                        <th>STATUS</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>

                    <tbody>
                      {!loading &&
                        displayedSubmissions.map((item) => {
                          const UtilityIcon = getUtilityIcon(
                            item.utilityType
                          )

                          return (
                            <tr key={item.id}>
                              <td>
                                <strong className="verifier-code">
                                  {item.code}
                                </strong>
                                <span className="verifier-subtext">
                                  {item.submittedDate}
                                </span>
                              </td>

                              <td>
                                <div className="verifier-branch-cell">
                                  <Building2 size={17} />
                                  <strong>{item.branch}</strong>
                                </div>
                              </td>

                              <td>
                                <span className="verifier-utility">
                                  <UtilityIcon size={16} />
                                  {item.utilityType}
                                </span>
                              </td>

                              <td>
                                {item.month} {item.year}
                              </td>

                              <td>
                                <strong>
                                  {formatCurrency(item.totalDueAmount)}
                                </strong>
                              </td>

                              <td>
                                <span
                                  className={`verifier-status ${getStatusClass(
                                    item.status
                                  )}`}
                                >
                                  {item.status}
                                </span>
                              </td>

                              <td>
                                <button
                                  className="verifier-review-button"
                                  onClick={() => openSubmission(item)}
                                >
                                  <Eye size={16} />
                                  Review
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                    </tbody>
                  </table>

                  {loading && (
                    <div className="verifier-empty-state">
                      <RefreshCw size={27} />
                      <h3>Loading submissions...</h3>
                      <p>Fetching the latest records from the server.</p>
                    </div>
                  )}

                  {!loading &&
                    !error &&
                    displayedSubmissions.length === 0 && (
                      <div className="verifier-empty-state">
                        <div>
                          <FileCheck2 size={27} />
                        </div>
                        <h3>No submissions found</h3>
                        <p>
                          There are no records matching your current search
                          or filter.
                        </p>
                      </div>
                    )}
                </div>
              </section>

              <div className="verifier-demo-notice">
                <CheckCircle2 size={17} />
                <p>
                  Live data connected. Submission records and verification
                  decisions are retrieved from the MS UTILITIES Track backend.
                </p>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

// ==========================================
// REUSABLE COMPONENTS
// ==========================================

function Detail({ label, value }) {
  return (
    <div className="verifier-detail-item">
      <span>{label}</span>
      <strong>{value ?? '—'}</strong>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="verifier-stat-card">
      <div className={`verifier-stat-icon ${color}`}>
        <Icon size={21} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  )
}

function ShieldCheckIcon() {
  return <CheckCircle2 size={20} />
}
