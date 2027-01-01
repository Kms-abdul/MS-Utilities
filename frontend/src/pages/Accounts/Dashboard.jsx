
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  LayoutDashboard,
  FileCheck2,
  Building2,
  ChartNoAxesCombined,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  Download,
  Eye,
  Menu,
  X,
  Wallet,
  TrendingUp,
  IndianRupee,
  RefreshCw
} from 'lucide-react'

import './AccountsDashboard.css'

const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`
const INDIA_TIME_ZONE = 'Asia/Kolkata'

function getArray(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.submissions)) return data.submissions
  if (Array.isArray(data?.items)) return data.items
  if (Array.isArray(data?.results)) return data.results
  if (Array.isArray(data?.data)) return data.data
  return []
}

// Backend timestamps are stored in UTC.
// Timestamps without an explicit timezone are therefore interpreted as UTC.
function parseBackendTimestamp(value) {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  const timestamp = String(value).trim()

  if (!timestamp) return null

  // Preserve date-only values as calendar dates.
  if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) {
    const parsed = new Date(`${timestamp}T00:00:00Z`)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }

  // Preserve timestamps that already contain Z or a UTC offset.
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp)

  const normalizedTimestamp = hasTimezone
    ? timestamp
    : `${timestamp}Z`

  const parsed = new Date(normalizedTimestamp)

  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function formatAmount(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`
}

function formatPeriod(month, year) {
  const monthNames = [
    'January', 'February', 'March', 'April',
    'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'
  ]

  const monthName =
    typeof month === 'number'
      ? monthNames[month - 1]
      : monthNames[Number(month) - 1] || month

  return `${monthName || 'Unknown'} ${year || ''}`.trim()
}

function formatDate(value) {
  if (!value) return '—'

  const date = parseBackendTimestamp(value)

  if (!date) return value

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

function normalizeSubmission(item) {
  const branchName =
    item.branch_name ||
    item.branch?.branch_name ||
    item.branch?.name ||
    (item.branch_id ? `Branch ${item.branch_id}` : 'Unknown Branch')

  const documents = Array.isArray(item.documents)
    ? item.documents.map((document) => {
        const downloadPath =
          document.download_url ||
          document.downloadUrl ||
          (document.id
            ? `/api/documents/${document.id}/download`
            : null)

        return {
          ...document,
          downloadUrl: downloadPath
            ? new URL(downloadPath, API_BASE_URL).toString()
            : null
        }
      })
    : []

  return {
    id: item.submission_code || item.id,
    databaseId: item.id,
    branch: branchName,
    branchId: item.branch_id,
    utility: item.utility_type,
    month: formatPeriod(item.month, item.year),
    amount: Number(item.amount || 0),
    date: formatDate(item.submitted_at || item.created_at),
    status: item.status || 'Pending',
    documents,
    raw: item
  }
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, options)

  let data = {}

  try {
    data = await response.json()
  } catch {
    data = {}
  }

  if (!response.ok) {
    throw new Error(
      data.detail ||
      data.message ||
      `Request failed (${response.status})`
    )
  }

  return data
}

function AccountsDashboard() {
  const [activeTab, setActiveTab] = useState('overview')
  const [records, setRecords] = useState([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [selectedRecord, setSelectedRecord] = useState(null)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [rejectionNote, setRejectionNote] = useState('')
  const [showRejectionBox, setShowRejectionBox] = useState(false)

  const loadRecords = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    setError('')

    try {
      const data = await apiRequest(
        `${API_BASE_URL}/api/submissions?skip=0&limit=500`
      )

      setRecords(getArray(data).map(normalizeSubmission))
    } catch (err) {
      setError(err.message || 'Unable to load submissions.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadRecords()
  }, [loadRecords])

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      const matchesSearch =
        record.branch.toLowerCase().includes(search.toLowerCase()) ||
        String(record.utility || '').toLowerCase().includes(search.toLowerCase()) ||
        String(record.id).toLowerCase().includes(search.toLowerCase())

      const matchesStatus =
        statusFilter === 'All' || record.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [records, search, statusFilter])

  const totalAmount = records
    .filter((record) => record.status === 'Approved')
    .reduce((total, record) => total + record.amount, 0)

  const pendingCount = records.filter(
    (record) => record.status === 'Pending'
  ).length

  const approvedCount = records.filter(
    (record) => record.status === 'Approved'
  ).length

  const rejectedCount = records.filter(
    (record) => record.status === 'Rejected'
  ).length

  const uniqueBranches = new Set(
    records.map((record) => record.branch)
  ).size

  const electricityAmount = records
    .filter(
      (record) =>
        record.utility === 'Electricity' &&
        record.status === 'Approved'
    )
    .reduce((sum, record) => sum + record.amount, 0)

  const waterAmount = records
    .filter(
      (record) =>
        record.utility === 'Water' &&
        record.status === 'Approved'
    )
    .reduce((sum, record) => sum + record.amount, 0)

  const navigation = [
    { id: 'overview', label: 'Finance Overview', icon: LayoutDashboard },
    { id: 'verification', label: 'Bill Verification', icon: FileCheck2 },
    { id: 'branches', label: 'Branch Records', icon: Building2 },
    { id: 'analytics', label: 'Financial Analytics', icon: ChartNoAxesCombined },
    { id: 'reports', label: 'Reports', icon: FileText }
  ]

  const handleReview = async (action) => {
    if (!selectedRecord?.databaseId) {
      setError('The selected submission does not have a valid database ID.')
      return
    }

    if (action === 'Rejected' && !rejectionNote.trim()) {
      setError('Please enter a rejection reason before proceeding.')
      return
    }

    setProcessing(true)
    setError('')
    setSuccess('')

    try {
      await apiRequest(
        `${API_BASE_URL}/api/submissions/${selectedRecord.databaseId}/review`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            action,
            reviewer_name: 'Accounts & Finance Department',
            note:
              action === 'Rejected'
                ? rejectionNote.trim()
                : 'Verified and approved by Accounts & Finance Department.'
          })
        }
      )

      setSuccess(
        action === 'Approved'
          ? 'Submission approved successfully.'
          : 'Submission rejected successfully.'
      )

      setSelectedRecord(null)
      setRejectionNote('')
      setShowRejectionBox(false)

      await loadRecords(true)
    } catch (err) {
      setError(err.message || 'Unable to process this submission.')
    } finally {
      setProcessing(false)
    }
  }

  const openRecord = (record) => {
    setSelectedRecord(record)
    setRejectionNote('')
    setShowRejectionBox(false)
    setError('')
  }

  const branchTotals = useMemo(() => {
    const grouped = {}

    records.forEach((record) => {
      if (!grouped[record.branch]) {
        grouped[record.branch] = {
          branch: record.branch,
          total: 0,
          approved: 0,
          pending: 0,
          rejected: 0,
          amount: 0
        }
      }

      const branch = grouped[record.branch]
      branch.total += 1

      if (record.status === 'Approved') {
        branch.approved += 1
        branch.amount += record.amount
      } else if (record.status === 'Pending') {
        branch.pending += 1
      } else if (record.status === 'Rejected') {
        branch.rejected += 1
      }
    })

    return Object.values(grouped)
  }, [records])

  return (
    <div className="accounts-dashboard">

      <aside className={`accounts-sidebar ${sidebarOpen ? 'open' : ''}`}>

        <div className="accounts-brand">
          <div className="accounts-brand-icon">
            <IndianRupee size={23} />
          </div>

          <div>
            <h2>MS UTILITIES</h2>
            <span>FINANCE PORTAL</span>
          </div>
        </div>

        <div className="accounts-user">
          <div className="accounts-avatar">AF</div>
          <div>
            <h3>Accounts & Finance</h3>
            <p>Finance Department</p>
          </div>
        </div>

        <p className="accounts-nav-heading">WORKSPACE</p>

        <nav className="accounts-navigation">
          {navigation.map((item) => {
            const Icon = item.icon

            return (
              <button
                key={item.id}
                className={activeTab === item.id ? 'active' : ''}
                onClick={() => {
                  setActiveTab(item.id)
                  setSidebarOpen(false)
                  setError('')
                  setSuccess('')
                }}
              >
                <Icon size={19} />
                {item.label}
              </button>
            )
          })}
        </nav>

        <div className="accounts-sidebar-footer">
          <div className="accounts-secure">
            <CheckCircle2 size={16} />
            <span>Finance workspace</span>
          </div>
        </div>

      </aside>

      <main className="accounts-main">

        <header className="accounts-header">

          <button
            className="accounts-menu-button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            {sidebarOpen ? <X /> : <Menu />}
          </button>

          <div>
            <p>MS SCHOOL MANAGEMENT</p>
            <h2>Accounts & Finance</h2>
          </div>

          <button
            className="accounts-notification"
            onClick={() => loadRecords(true)}
            title="Refresh submissions"
            disabled={refreshing}
          >
            <RefreshCw size={19} />
          </button>

        </header>

        <section className="accounts-content">

          {error && (
            <div style={{
              padding: '13px 16px',
              marginBottom: '18px',
              borderRadius: '10px',
              background: '#fff0f0',
              color: '#b42318',
              border: '1px solid #f3caca'
            }}>
              {error}
            </div>
          )}

          {success && (
            <div style={{
              padding: '13px 16px',
              marginBottom: '18px',
              borderRadius: '10px',
              background: '#ecfdf3',
              color: '#067647',
              border: '1px solid #b7ebc9'
            }}>
              {success}
            </div>
          )}

          {loading ? (
            <div className="accounts-empty">
              <RefreshCw size={30} />
              <h3>Loading financial records...</h3>
              <p>Connecting to the MS UTILITIES Track database.</p>
            </div>
          ) : (
            <>

              {activeTab === 'overview' && (
                <>
                  <div className="accounts-welcome">
                    <div>
                      <span>FINANCIAL CONTROL CENTRE</span>
                      <h1>Finance Overview</h1>
                      <p>
                        Monitor utility expenditure, review submissions
                        and manage financial records across MS School branches.
                      </p>
                    </div>

                    <div className="accounts-welcome-icon">
                      <Wallet size={46} />
                    </div>
                  </div>

                  <div className="accounts-stat-grid">

                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon blue">
                        <IndianRupee />
                      </div>
                      <p>Approved Expenditure</p>
                      <h2>{formatAmount(totalAmount)}</h2>
                      <span>Actual approved submissions</span>
                    </div>

                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon orange">
                        <Clock />
                      </div>
                      <p>Pending Verification</p>
                      <h2>{pendingCount}</h2>
                      <span>Awaiting finance review</span>
                    </div>

                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon green">
                        <CheckCircle2 />
                      </div>
                      <p>Approved Bills</p>
                      <h2>{approvedCount}</h2>
                      <span>Successfully approved</span>
                    </div>

                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon purple">
                        <Building2 />
                      </div>
                      <p>Branches With Records</p>
                      <h2>{uniqueBranches}</h2>
                      <span>Branches with submissions</span>
                    </div>

                  </div>

                  <div className="accounts-panel">
                    <div className="accounts-panel-heading">
                      <div>
                        <h2>Recent Submissions</h2>
                        <p>Latest utility bill records</p>
                      </div>

                      <button onClick={() => setActiveTab('verification')}>
                        View All
                      </button>
                    </div>

                    <RecordTable
                      records={records.slice(0, 5)}
                      onView={openRecord}
                    />
                  </div>
                </>
              )}

              {activeTab === 'verification' && (
                <div className="accounts-panel">
                  <div className="accounts-page-heading">
                    <div>
                      <span>DOCUMENT MANAGEMENT</span>
                      <h1>Bill Verification</h1>
                      <p>Review and process submitted utility bills.</p>
                    </div>
                  </div>

                  <RecordFilters
                    search={search}
                    setSearch={setSearch}
                    statusFilter={statusFilter}
                    setStatusFilter={setStatusFilter}
                  />

                  <RecordTable
                    records={filteredRecords}
                    onView={openRecord}
                  />
                </div>
              )}

              {activeTab === 'branches' && (
                <div className="accounts-panel">
                  <div className="accounts-page-heading">
                    <div>
                      <span>BRANCH FINANCIAL DATA</span>
                      <h1>Branch Records</h1>
                      <p>Review submitted expenditure across branches.</p>
                    </div>
                  </div>

                  <RecordFilters
                    search={search}
                    setSearch={setSearch}
                    statusFilter={statusFilter}
                    setStatusFilter={setStatusFilter}
                  />

                  <div className="accounts-table-wrap">
                    <table className="accounts-table">
                      <thead>
                        <tr>
                          <th>BRANCH</th>
                          <th>TOTAL BILLS</th>
                          <th>APPROVED</th>
                          <th>PENDING</th>
                          <th>REJECTED</th>
                          <th>APPROVED AMOUNT</th>
                        </tr>
                      </thead>

                      <tbody>
                        {branchTotals
                          .filter((branch) => {
                            const matchesSearch =
                              branch.branch.toLowerCase().includes(search.toLowerCase())

                            const matchesStatus =
                              statusFilter === 'All' ||
                              (statusFilter === 'Approved' && branch.approved > 0) ||
                              (statusFilter === 'Pending' && branch.pending > 0) ||
                              (statusFilter === 'Rejected' && branch.rejected > 0)

                            return matchesSearch && matchesStatus
                          })
                          .map((branch) => (
                            <tr key={branch.branch}>
                              <td>{branch.branch}</td>
                              <td>{branch.total}</td>
                              <td>{branch.approved}</td>
                              <td>{branch.pending}</td>
                              <td>{branch.rejected}</td>
                              <td className="record-amount">
                                {formatAmount(branch.amount)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  {branchTotals.length === 0 && (
                    <div className="accounts-empty">
                      <Building2 size={34} />
                      <h3>No branch records available</h3>
                      <p>Branch financial records will appear here.</p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'analytics' && (
                <div className="accounts-panel">
                  <div className="accounts-page-heading">
                    <div>
                      <span>EXPENDITURE INSIGHTS</span>
                      <h1>Financial Analytics</h1>
                      <p>Understand spending across utility categories.</p>
                    </div>
                  </div>

                  <div className="accounts-analytics-grid">
                    {[
                      { utility: 'Electricity', amount: electricityAmount },
                      { utility: 'Water', amount: waterAmount }
                    ].map((item) => (
                      <div className="accounts-analytics-card" key={item.utility}>
                        <span>{item.utility}</span>
                        <h2>{formatAmount(item.amount)}</h2>

                        <div className="accounts-progress">
                          <div
                            style={{
                              width: `${
                                totalAmount
                                  ? (item.amount / totalAmount) * 100
                                  : 0
                              }%`
                            }}
                          />
                        </div>

                        <small>Approved expenditure</small>
                      </div>
                    ))}
                  </div>

                  <div className="accounts-insight">
                    <TrendingUp size={22} />
                    <div>
                      <h3>Financial insights</h3>
                      <p>
                        These figures are calculated from actual utility
                        submissions stored in the database. Only approved
                        Electricity and Water bills contribute to expenditure.
                      </p>
                    </div>
                  </div>

                  <div className="accounts-stat-grid">
                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon blue">
                        <FileText />
                      </div>
                      <p>Total Submissions</p>
                      <h2>{records.length}</h2>
                      <span>All recorded utility bills</span>
                    </div>

                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon orange">
                        <Clock />
                      </div>
                      <p>Pending Bills</p>
                      <h2>{pendingCount}</h2>
                      <span>Awaiting verification</span>
                    </div>

                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon green">
                        <CheckCircle2 />
                      </div>
                      <p>Approved Bills</p>
                      <h2>{approvedCount}</h2>
                      <span>Verified submissions</span>
                    </div>

                    <div className="accounts-stat-card">
                      <div className="accounts-stat-icon purple">
                        <XCircle />
                      </div>
                      <p>Rejected Bills</p>
                      <h2>{rejectedCount}</h2>
                      <span>Rejected submissions</span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'reports' && (
                <div className="accounts-panel">
                  <div className="accounts-page-heading">
                    <div>
                      <span>FINANCIAL DOCUMENTATION</span>
                      <h1>Reports Centre</h1>
                      <p>Review financial records before generating reports.</p>
                    </div>
                  </div>

                  <div className="accounts-report-card">
                    <div className="accounts-report-icon">
                      <FileText size={28} />
                    </div>

                    <div>
                      <h3>Utility Expenditure Summary</h3>
                      <p>
                        Approved expenditure from actual database records:
                        <strong> {formatAmount(totalAmount)}</strong>
                      </p>
                    </div>

                    <button
                      onClick={() => window.print()}
                      className="accounts-report-button"
                    >
                      <Download size={17} />
                      Print / Save PDF
                    </button>
                  </div>

                  <div className="accounts-panel-heading report-record-heading">
                    <div>
                      <h2>Approved Records</h2>
                      <p>Approved bills included in expenditure</p>
                    </div>
                  </div>

                  <RecordTable
                    records={records.filter(
                      (record) => record.status === 'Approved'
                    )}
                    onView={openRecord}
                  />
                </div>
              )}

            </>
          )}

        </section>
      </main>

      {selectedRecord && (
        <div
          className="accounts-modal-backdrop"
          onClick={() => {
            if (!processing) {
              setSelectedRecord(null)
              setShowRejectionBox(false)
            }
          }}
        >
          <div
            className="accounts-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="accounts-modal-header">
              <div>
                <span>SUBMISSION DETAILS</span>
                <h2>{selectedRecord.id}</h2>
              </div>

              <button
                onClick={() => {
                  if (!processing) {
                    setSelectedRecord(null)
                    setShowRejectionBox(false)
                  }
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="accounts-modal-details">
              <p>
                <span>Branch</span>
                <strong>{selectedRecord.branch}</strong>
              </p>

              <p>
                <span>Utility</span>
                <strong>{selectedRecord.utility}</strong>
              </p>

              <p>
                <span>Billing Period</span>
                <strong>{selectedRecord.month}</strong>
              </p>

              <p>
                <span>Submitted On</span>
                <strong>{selectedRecord.date}</strong>
              </p>

              <p>
                <span>Amount</span>
                <strong>{formatAmount(selectedRecord.amount)}</strong>
              </p>

              <p>
                <span>Status</span>
                <strong>{selectedRecord.status}</strong>
              </p>
            </div>

            <div style={{ marginTop: '20px' }}>
              <h3 style={{ marginBottom: '12px' }}>
                Uploaded Documents
              </h3>

              {selectedRecord.documents.length > 0 ? (
                selectedRecord.documents.map((document, index) => (
                  <div
                    key={document.id || index}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '12px',
                      marginBottom: '8px',
                      border: '1px solid #e5e7eb',
                      borderRadius: '9px'
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block' }}>
                        {document.document_type || 'Uploaded Document'}
                      </strong>
                      <small>
                        {document.original_filename || 'Document'}
                      </small>
                    </div>

                    {document.downloadUrl && (
                      <a
                        href={document.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        title="Download document"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          color: '#2457c5',
                          textDecoration: 'none'
                        }}
                      >
                        <Download size={17} />
                        Download
                      </a>
                    )}
                  </div>
                ))
              ) : (
                <p style={{ color: '#777', fontSize: '14px' }}>
                  No document information is available for this submission.
                </p>
              )}
            </div>

            {selectedRecord.status === 'Pending' && (
              <div className="accounts-modal-actions">
                <button
                  className="reject-button"
                  disabled={processing}
                  onClick={() => {
                    setShowRejectionBox(true)
                    setError('')
                  }}
                >
                  <XCircle size={17} />
                  Reject
                </button>

                <button
                  className="approve-button"
                  disabled={processing}
                  onClick={() => handleReview('Approved')}
                >
                  <CheckCircle2 size={17} />
                  {processing ? 'Processing...' : 'Approve'}
                </button>
              </div>
            )}

            {showRejectionBox && selectedRecord.status === 'Pending' && (
              <div style={{ marginTop: '18px' }}>
                <label
                  htmlFor="rejection-reason"
                  style={{
                    display: 'block',
                    marginBottom: '8px',
                    fontWeight: 600
                  }}
                >
                  Reason for rejection *
                </label>

                <textarea
                  id="rejection-reason"
                  value={rejectionNote}
                  onChange={(event) => setRejectionNote(event.target.value)}
                  placeholder="Explain why this utility bill is being rejected..."
                  rows={4}
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '9px',
                    border: '1px solid #d1d5db',
                    resize: 'vertical',
                    font: 'inherit',
                    boxSizing: 'border-box'
                  }}
                />

                <button
                  className="reject-button"
                  disabled={processing || !rejectionNote.trim()}
                  onClick={() => handleReview('Rejected')}
                  style={{ marginTop: '12px' }}
                >
                  {processing ? 'Processing...' : 'Confirm Rejection'}
                </button>
              </div>
            )}

          </div>
        </div>
      )}

    </div>
  )
}

function RecordFilters({
  search,
  setSearch,
  statusFilter,
  setStatusFilter
}) {
  return (
    <div className="accounts-filters">

      <div className="accounts-search">
        <Search size={18} />

        <input
          placeholder="Search branch, utility or record ID..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <select
        value={statusFilter}
        onChange={(event) => setStatusFilter(event.target.value)}
      >
        <option value="All">All Statuses</option>
        <option value="Pending">Pending</option>
        <option value="Approved">Approved</option>
        <option value="Rejected">Rejected</option>
      </select>

    </div>
  )
}

function RecordTable({ records, onView }) {
  if (records.length === 0) {
    return (
      <div className="accounts-empty">
        <FileText size={34} />
        <h3>No matching records</h3>
        <p>There are no records matching your current filters.</p>
      </div>
    )
  }

  return (
    <div className="accounts-table-wrap">
      <table className="accounts-table">

        <thead>
          <tr>
            <th>RECORD ID</th>
            <th>BRANCH</th>
            <th>UTILITY</th>
            <th>PERIOD</th>
            <th>AMOUNT</th>
            <th>STATUS</th>
            <th>ACTION</th>
          </tr>
        </thead>

        <tbody>
          {records.map((record) => (
            <tr key={record.databaseId || record.id}>
              <td className="record-id">{record.id}</td>
              <td>{record.branch}</td>
              <td>{record.utility}</td>
              <td>{record.month}</td>
              <td className="record-amount">
                {formatAmount(record.amount)}
              </td>

              <td>
                <span className={`record-status ${String(record.status).toLowerCase()}`}>
                  {record.status}
                </span>
              </td>

              <td>
                <button
                  className="record-view-button"
                  onClick={() => onView(record)}
                  title="View record"
                >
                  <Eye size={17} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>

      </table>
    </div>
  )
}

export default AccountsDashboard
