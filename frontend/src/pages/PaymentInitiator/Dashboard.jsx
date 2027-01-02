import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  LayoutDashboard,
  CreditCard,
  Clock3,
  CheckCircle2,
  Search,
  Bell,
  LogOut,
  Menu,
  X,
  Eye,
  Building2,
  Zap,
  Droplets,
  FileText,
  CalendarDays,
  IndianRupee,
  ArrowLeft,
  Wallet,
  CircleCheck,
  History,
  AlertCircle,
  ReceiptText,
  RefreshCw,
  Download,
  ShieldCheck,
  Upload,
  Settings
} from 'lucide-react'

import './PaymentInitiatorDashboard.css'
import ChangePassword from '../../components/ChangePassword.jsx'

const API_BASE = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`

const INDIA_TIME_ZONE = 'Asia/Kolkata'

// ==========================================
// DATE AND TIME HANDLING â€” IST
// ==========================================

// Backend timestamps are stored in UTC.
// If a timestamp has no timezone suffix, treat it as UTC.
// Explicit timezone offsets and Z suffixes are preserved.

const parseBackendTimestamp = (date) => {
  if (!date) return null

  if (date instanceof Date) {
    return Number.isNaN(date.getTime()) ? null : date
  }

  let value = String(date).trim()

  if (!value) return null

  // Date-only values should not be interpreted as UTC timestamps.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    value = `${value}T00:00:00Z`
  } else if (!/(Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    // Database timestamps without timezone information are UTC.
    value = `${value}Z`
  }

  const parsed = new Date(value)

  return Number.isNaN(parsed.getTime()) ? null : parsed
}

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(Number(amount) || 0)

const formatNumber = (number) =>
  new Intl.NumberFormat('en-IN').format(Number(number) || 0)

// Date-only display in IST.
const formatDate = (date) => {
  if (!date) return ''

  const parsed = parseBackendTimestamp(date)

  if (!parsed) return String(date)

  return parsed.toLocaleDateString('en-IN', {
    timeZone: INDIA_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

// Full date and time display in IST.
const formatDateTime = (date) => {
  if (!date) return 'â€”'

  const parsed = parseBackendTimestamp(date)

  if (!parsed) return 'â€”'

  return parsed.toLocaleString('en-IN', {
    timeZone: INDIA_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }) + ' IST'
}

// ==========================================
// API REQUEST
// ==========================================

async function apiRequest(endpoint, options = {}) {
  const token = sessionStorage.getItem('ms_utilities_token')

  if (!token) {
    throw new Error('Your login session was not found. Please sign in again.')
  }

  const isFormData = options.body instanceof FormData

  const headers = {
    Authorization: `Bearer ${token}`,
    ...options.headers
  }

  if (options.body && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers
  })

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Your session has expired. Please sign in again.')
    }

    if (response.status === 403) {
      throw new Error('You do not have permission to perform this action.')
    }

    throw new Error(
      data?.detail || data?.message || `Request failed (${response.status}).`
    )
  }

  return data
}

// ==========================================
// NORMALIZE PAYMENT DATA
// ==========================================

function normalizePayment(submission) {
  const payment = submission.payment || {}

  const documents = Array.isArray(submission.documents)
    ? submission.documents
    : []

  const billDocument = documents.find(
    doc => doc.document_type === 'Bill'
  )

  const receiptDocument = documents.find(
    doc => doc.document_type === 'Payment Receipt'
  )

  return {
    ...submission,
    id: submission.id,
    code: submission.submission_code || `SUB-${submission.id}`,
    branch: submission.branch_name || 'Unknown Branch',
    utilityType: submission.utility_type || 'â€”',
    month: submission.month || 'â€”',
    year: submission.year || '',
    uscNumber: submission.usc_number || 'â€”',
    totalUnits: submission.total_units ?? null,

    totalDueAmount: Number(
      submission.amount ?? submission.total_due_amount ?? 0
    ),

    billFile: billDocument?.original_filename || 'No document uploaded',

    documents,
    billDocument,
    receiptDocument,

    approvedDate: formatDate(
      payment.approved_at ||
      submission.approved_at ||
      submission.updated_at ||
      submission.submitted_at
    ),

    // IMPORTANT: Full date and time, converted to IST.
    initiatedDate: formatDateTime(
      payment.initiated_at || submission.initiated_at
    ),

    // IMPORTANT: Full date and time, converted to IST.
    paidDate: formatDateTime(
      payment.paid_at || submission.paid_at
    ),

    transactionReference:
      payment.transaction_reference ||
      submission.transaction_reference ||
      '',

    payment
  }
}

function getErrorMessage(error) {
  return typeof error?.message === 'string'
    ? error.message
    : 'Something went wrong. Please try again.'
}

// ==========================================
// PAYMENT INITIATOR DASHBOARD
// ==========================================

export default function PaymentInitiatorDashboard() {
  const [activePage, setActivePage] = useState('Overview')
  const [payments, setPayments] = useState([])
  const [selectedPayment, setSelectedPayment] = useState(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const [notification, setNotification] = useState('')
  const [notificationType, setNotificationType] = useState('success')

  const [showPaidForm, setShowPaidForm] = useState(false)
  const [transactionReference, setTransactionReference] = useState('')

  const [receiptFile, setReceiptFile] = useState(null)
  const [uploadingReceipt, setUploadingReceipt] = useState(false)

  const receiptInputRef = useRef(null)

  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)
  const [documentLoading, setDocumentLoading] = useState(false)

  const [adminUser] = useState(() => {
    try {
      return JSON.parse(
        sessionStorage.getItem('ms_utilities_user') || '{}'
      )
    } catch {
      return {}
    }
  })

  // ==========================================
  // NOTIFICATIONS
  // ==========================================

  const showMessage = (message, type = 'success') => {
    setNotification(message)
    setNotificationType(type)

    window.setTimeout(() => {
      setNotification('')
    }, 4000)
  }

  // ==========================================
  // LOAD PAYMENT QUEUE
  // ==========================================

  const fetchPayments = useCallback(async () => {
    try {
      setLoading(true)

      const [queueData, initiatedData, allData] = await Promise.all([
        apiRequest('/api/dashboard/payment-queue'),
        apiRequest('/api/dashboard/payment-initiated'),
        apiRequest('/api/submissions?skip=0&limit=500')
      ])

      const queue = queueData.payment_queue || []
      const initiated = initiatedData.submissions || []
      const allSubmissions = allData.submissions || []

      const combined = new Map()

      ;[...allSubmissions, ...queue, ...initiated].forEach(submission => {
        combined.set(
          submission.id,
          normalizePayment(submission)
        )
      })

      setPayments(Array.from(combined.values()))
    } catch (error) {
      showMessage(getErrorMessage(error), 'error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchPayments()
  }, [fetchPayments])

  // ==========================================
  // REFRESH SELECTED PAYMENT DETAILS
  // ==========================================

  const refreshSelectedPayment = async (id) => {
    const data = await apiRequest(`/api/submissions/${id}`)
    const normalized = normalizePayment(data)

    setSelectedPayment(normalized)

    setPayments(current =>
      current.map(item =>
        item.id === id ? normalized : item
      )
    )

    return normalized
  }

  // ==========================================
  // PAYMENT FILTERS AND COUNTS
  // ==========================================

  const approvedPayments = useMemo(
    () => payments.filter(item => item.status === 'Approved for Payment'),
    [payments]
  )

  const initiatedPayments = useMemo(
    () => payments.filter(item => item.status === 'Payment Initiated'),
    [payments]
  )

  const paidPayments = useMemo(
    () => payments.filter(item => item.status === 'Paid'),
    [payments]
  )

  const totalPaidAmount = paidPayments.reduce(
    (total, item) => total + item.totalDueAmount,
    0
  )

  const filteredPayments = useMemo(() => {
    return payments.filter(item => {
      const query = searchTerm.toLowerCase().trim()

      const matchesSearch =
        item.branch.toLowerCase().includes(query) ||
        item.code.toLowerCase().includes(query) ||
        item.utilityType.toLowerCase().includes(query) ||
        item.transactionReference.toLowerCase().includes(query)

      const matchesStatus =
        statusFilter === 'All' || item.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [payments, searchTerm, statusFilter])

  const displayedPayments =
    activePage === 'Payment Queue'
      ? filteredPayments.filter(item =>
          ['Approved for Payment', 'Payment Initiated'].includes(item.status)
        )
      : activePage === 'Payment History'
        ? filteredPayments.filter(item => item.status === 'Paid')
        : filteredPayments.filter(item =>
            ['Approved for Payment', 'Payment Initiated', 'Paid'].includes(
              item.status
            )
          )

  // ==========================================
  // OPEN PAYMENT
  // ==========================================

  const openPayment = (payment) => {
    setSelectedPayment(payment)
    setShowPaidForm(false)
    setTransactionReference('')
    setReceiptFile(null)

    if (receiptInputRef.current) {
      receiptInputRef.current.value = ''
    }
  }

  // ==========================================
  // INITIATE PAYMENT
  // ==========================================

  const initiatePayment = async (id) => {
    if (processing) return

    const confirmed = window.confirm(
      'Are you sure you want to initiate payment for this submission?'
    )

    if (!confirmed) return

    try {
      setProcessing(true)

      await apiRequest(
        `/api/submissions/${id}/initiate-payment`,
        {
          method: 'POST',
          body: JSON.stringify({})
        }
      )

      showMessage('Payment successfully initiated.')

      await fetchPayments()
      await refreshSelectedPayment(id)
    } catch (error) {
      showMessage(getErrorMessage(error), 'error')
    } finally {
      setProcessing(false)
    }
  }

  // ==========================================
  // OPEN RECEIPT FILE PICKER
  // ==========================================

  const openReceiptPicker = () => {
    if (uploadingReceipt) return

    const input = receiptInputRef.current

    if (!input) {
      showMessage('Receipt file selector is unavailable. Please refresh the page.', 'error')
      return
    }

    input.click()
  }

  // ==========================================
  // PAYMENT RECEIPT FILE SELECTION
  // ==========================================

  const handleReceiptFileChange = (event) => {
    const file = event.target.files?.[0]

    if (!file) return

    const allowedTypes = [
      'application/pdf',
      'image/png',
      'image/jpeg'
    ]

    if (!allowedTypes.includes(file.type)) {
      showMessage(
        'Only PDF, PNG, JPG and JPEG receipt files are allowed.',
        'error'
      )

      event.target.value = ''
      setReceiptFile(null)
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      showMessage(
        'The receipt file must not exceed 10 MB.',
        'error'
      )

      event.target.value = ''
      setReceiptFile(null)
      return
    }

    setReceiptFile(file)
    setNotification('')

    event.target.value = ''
  }

  // ==========================================
  // UPLOAD PAYMENT RECEIPT
  // ==========================================

  const uploadPaymentReceipt = async (id) => {
    if (!receiptFile) {
      showMessage('Please select a payment receipt first.', 'error')
      return
    }

    if (uploadingReceipt) return

    try {
      setUploadingReceipt(true)

      const formData = new FormData()

      formData.append('receipt_file', receiptFile)

      await apiRequest(
        `/api/submissions/${id}/payment-receipt`,
        {
          method: 'POST',
          body: formData
        }
      )

      setReceiptFile(null)

      showMessage('Payment receipt uploaded successfully.')

      await refreshSelectedPayment(id)
      await fetchPayments()
    } catch (error) {
      showMessage(getErrorMessage(error), 'error')
    } finally {
      setUploadingReceipt(false)
    }
  }

  // ==========================================
  // AUTHENTICATED DOCUMENT DOWNLOAD
  // ==========================================

  const downloadDocument = async (doc) => {
    if (!doc?.id) {
      showMessage('Document information is unavailable.', 'error')
      return
    }

    try {
      setDocumentLoading(true)

      const token = sessionStorage.getItem('ms_utilities_token')

      const response = await fetch(
        `${API_BASE}/api/documents/${doc.id}/download`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      )

      if (!response.ok) {
        throw new Error(
          response.status === 403
            ? 'You do not have permission to access this document.'
            : 'Unable to download the document.'
        )
      }

      const blob = await response.blob()
      const fileUrl = window.URL.createObjectURL(blob)

      const link = window.document.createElement('a')
      link.href = fileUrl
      link.download = doc.original_filename || 'payment-document'

      window.document.body.appendChild(link)
      link.click()
      link.remove()

      window.setTimeout(() => {
        window.URL.revokeObjectURL(fileUrl)
      }, 60000)
    } catch (error) {
      showMessage(getErrorMessage(error), 'error')
    } finally {
      setDocumentLoading(false)
    }
  }

  // ==========================================
  // OPEN BILL FOR PREVIEW
  // ==========================================

  const openDocument = async (doc) => {
    if (!doc?.id) {
      showMessage('Document information is unavailable.', 'error')
      return
    }

    try {
      setDocumentLoading(true)

      const token = sessionStorage.getItem('ms_utilities_token')

      const response = await fetch(
        `${API_BASE}/api/documents/${doc.id}/download`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      )

      if (!response.ok) {
        throw new Error('Unable to open the uploaded document.')
      }

      const blob = await response.blob()
      const fileUrl = URL.createObjectURL(blob)

      const newWindow = window.open(fileUrl, '_blank')

      if (!newWindow) {
        const link = window.document.createElement('a')
        link.href = fileUrl
        link.download = doc.original_filename || 'utility-bill'
        link.click()
      }

      window.setTimeout(() => {
        URL.revokeObjectURL(fileUrl)
      }, 60000)
    } catch (error) {
      showMessage(getErrorMessage(error), 'error')
    } finally {
      setDocumentLoading(false)
    }
  }

  // ==========================================
  // MARK PAYMENT AS PAID
  // ==========================================

  const markAsPaid = async (id) => {
    const reference = transactionReference.trim()

    if (reference.length < 2 || reference.length > 150) {
      showMessage(
        'Transaction reference must contain between 2 and 150 characters.',
        'error'
      )
      return
    }

    const hasReceipt = selectedPayment?.documents?.some(
      doc => doc.document_type === 'Payment Receipt'
    )

    if (!hasReceipt) {
      showMessage(
        'Upload the payment receipt before marking this submission as Paid.',
        'error'
      )
      return
    }

    try {
      setProcessing(true)

      await apiRequest(
        `/api/submissions/${id}/mark-paid`,
        {
          method: 'POST',
          body: JSON.stringify({
            transaction_reference: reference
          })
        }
      )

      showMessage('Payment successfully marked as Paid.')

      setShowPaidForm(false)
      setTransactionReference('')

      await fetchPayments()
      await refreshSelectedPayment(id)
    } catch (error) {
      showMessage(getErrorMessage(error), 'error')
    } finally {
      setProcessing(false)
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
  // NAVIGATION
  // ==========================================

  const navigation = [
    { label: 'Overview', icon: LayoutDashboard },
    { label: 'Payment Queue', icon: CreditCard },
    { label: 'Payment History', icon: History },
    { label: 'Settings', icon: Settings }
  ]

  const getStatusClass = (status) => {
    if (status === 'Approved for Payment') return 'approved'
    if (status === 'Payment Initiated') return 'initiated'
    if (status === 'Paid') return 'paid'
    return 'approved'
  }

  const getUtilityIcon = (type) =>
    type === 'Electricity' ? Zap : Droplets

  const paymentReceipt = selectedPayment?.documents?.find(
    doc => doc.document_type === 'Payment Receipt'
  )

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="payment-dashboard">
      <aside className={`payment-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="payment-brand">

                    <img
            src="/image.webp"
            alt="MS Education Academy"
            className="academy-sidebar-logo"
          />
<button
            className="payment-mobile-close"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="payment-profile">
          <div className="payment-avatar">
            {(adminUser.full_name || 'P').charAt(0).toUpperCase()}
          </div>

          <div>
            <strong>{adminUser.full_name || 'Payment Initiator'}</strong>
            <span>Accounts & Payments</span>
          </div>
        </div>

        <p className="payment-nav-label">WORKSPACE</p>

        <nav className="payment-navigation">
          {navigation.map(item => {
            const Icon = item.icon

            return (
              <button
                key={item.label}
                className={`payment-nav-item ${
                  activePage === item.label ? 'active' : ''
                }`}
                onClick={() => {
                  setActivePage(item.label)
                  setSelectedPayment(null)
                  setSidebarOpen(false)
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>

                {item.label === 'Payment Queue' &&
                  approvedPayments.length + initiatedPayments.length > 0 && (
                    <span className="payment-nav-count">
                      {approvedPayments.length + initiatedPayments.length}
                    </span>
                  )}
              </button>
            )
          })}
        </nav>

        <div className="payment-sidebar-bottom">
          <div className="payment-sidebar-note">
            <ShieldCheck size={20} />
            <div>
              <strong>Payment Access</strong>
              <span>Manage approved payments</span>
            </div>
          </div>

          <button className="payment-logout" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="payment-sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <main className="payment-main">
        <header className="payment-header">
          <div className="payment-header-left">
            <button
              className="payment-menu-button"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </button>

            <div>
              <span className="payment-breadcrumb">
                MS UTILITIES TRACK / PAYMENT INITIATOR
              </span>

              <h1>
                {selectedPayment ? 'Payment Details' : activePage}
              </h1>
            </div>
          </div>

          <div className="payment-header-right">
            <div className="payment-date">
              <CalendarDays size={16} />
              <span>Payment Workspace Â· IST</span>
            </div>

            <button
              className="payment-bell"
              aria-label="Notifications"
              onClick={fetchPayments}
            >
              <Bell size={19} />
              {approvedPayments.length > 0 && <span />}
            </button>

            <div className="payment-header-avatar">
              {(adminUser.full_name || 'P').charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="payment-content">
          {notification && (
            <div
              className="payment-toast"
              style={{
                borderLeft: `4px solid ${
                  notificationType === 'error' ? '#dc5656' : '#20a36c'
                }`
              }}
            >
              {notificationType === 'error'
                ? <AlertCircle size={18} />
                : <CheckCircle2 size={18} />}
              {notification}
            </div>
          )}

          {selectedPayment ? (
            <section className="payment-detail-page">
              <button
                className="payment-back-button"
                onClick={() => setSelectedPayment(null)}
              >
                <ArrowLeft size={17} />
                Back to payments
              </button>

              <div className="payment-detail-heading">
                <div>
                  <span className="payment-eyebrow">
                    PAYMENT INFORMATION
                  </span>

                  <h2>{selectedPayment.branch}</h2>

                  <p>Submission ID: {selectedPayment.code}</p>
                </div>

                <span
                  className={`payment-status ${getStatusClass(
                    selectedPayment.status
                  )}`}
                >
                  {selectedPayment.status}
                </span>
              </div>

              <div className="payment-detail-grid">
                <section className="payment-detail-card">
                  <div className="payment-card-heading">
                    <div>
                      <span className="payment-eyebrow">
                        APPROVED SUBMISSION
                      </span>
                      <h3>Bill information</h3>
                    </div>

                    <ReceiptText size={21} />
                  </div>

                  <div className="payment-information-grid">
                    <Detail
                      label="Branch"
                      value={selectedPayment.branch}
                    />

                    <Detail
                      label="Utility category"
                      value={selectedPayment.utilityType}
                    />

                    <Detail
                      label="Billing period"
                      value={`${selectedPayment.month} ${selectedPayment.year}`}
                    />

                    <Detail
                      label="USC Number"
                      value={selectedPayment.uscNumber}
                    />

                    <Detail
                      label="Total units"
                      value={
                        selectedPayment.totalUnits == null
                          ? 'Not provided'
                          : `${formatNumber(selectedPayment.totalUnits)} units`
                      }
                    />

                    <Detail
                      label="Approved date"
                      value={selectedPayment.approvedDate || 'â€”'}
                    />
                  </div>

                  <div className="payment-amount-box">
                    <span>Total amount payable</span>
                    <strong>
                      {formatCurrency(selectedPayment.totalDueAmount)}
                    </strong>
                  </div>
                </section>

                <section className="payment-detail-card">
                  <div className="payment-card-heading">
                    <div>
                      <span className="payment-eyebrow">
                        PAYMENT DOCUMENT
                      </span>
                      <h3>Uploaded utility bill</h3>
                    </div>

                    <FileText size={21} />
                  </div>

                  <div className="payment-document">
                    <div className="payment-document-icon">
                      <FileText size={33} />
                    </div>

                    {selectedPayment.documents?.filter(
                      doc => doc.document_type === 'Bill'
                    ).length ? (
                      selectedPayment.documents
                        .filter(doc => doc.document_type === 'Bill')
                        .map(doc => (
                          <div
                            key={doc.id}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '10px',
                              flexWrap: 'wrap'
                            }}
                          >
                            <strong>{doc.original_filename}</strong>

                            <button
                              className="payment-review-button"
                              disabled={documentLoading}
                              onClick={() => openDocument(doc)}
                            >
                              <Eye size={15} />
                              {documentLoading ? 'Opening...' : 'Open Bill'}
                            </button>
                          </div>
                        ))
                    ) : (
                      <>
                        <strong>No uploaded bill found</strong>
                        <span>The submission has no attached bill.</span>
                      </>
                    )}

                    <span>
                      Uploaded documents are retrieved securely from the backend.
                    </span>
                  </div>

                  <div className="payment-tracking">
                    <h4>Payment tracking</h4>

                    <TrackingRow
                      label="Approved by Verifier"
                      date={selectedPayment.approvedDate}
                      done
                    />

                    <TrackingRow
                      label="Payment initiated"
                      date={selectedPayment.initiatedDate}
                      done={Boolean(selectedPayment.payment?.initiated_at)}
                    />

                    <TrackingRow
                      label="Payment completed"
                      date={selectedPayment.paidDate}
                      done={Boolean(selectedPayment.payment?.paid_at)}
                    />
                  </div>
                </section>
              </div>

              {/* INITIATE PAYMENT */}

              {selectedPayment.status === 'Approved for Payment' && (
                <div className="payment-action-panel">
                  <div>
                    <h3>Ready to initiate payment?</h3>
                    <p>
                      Confirm that the approved submission is ready
                      for payment processing.
                    </p>
                  </div>

                  <button
                    className="payment-initiate-button"
                    disabled={processing}
                    onClick={() => initiatePayment(selectedPayment.id)}
                  >
                    <CreditCard size={18} />
                    {processing ? 'Processing...' : 'Initiate Payment'}
                  </button>
                </div>
              )}

              {/* PAYMENT RECEIPT UPLOAD */}

              {selectedPayment.status === 'Payment Initiated' && (
                <div className="payment-action-panel">
                  <div style={{ width: '100%' }}>
                    <h3>Payment receipt</h3>

                    <p>
                      Upload the official payment receipt before
                      marking this submission as Paid.
                    </p>

                    {paymentReceipt ? (
                      <div
                        style={{
                          marginTop: 18,
                          padding: 16,
                          borderRadius: 12,
                          background: '#dcfce7',
                          color: '#166534',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          flexWrap: 'wrap'
                        }}
                      >
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10
                        }}>
                          <CheckCircle2 size={22} />

                          <div>
                            <strong>Payment receipt uploaded</strong>
                            <p style={{ margin: '4px 0 0' }}>
                              {paymentReceipt.original_filename}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="payment-review-button"
                          disabled={documentLoading}
                          onClick={() => downloadDocument(paymentReceipt)}
                        >
                          <Download size={16} />
                          {documentLoading ? 'Downloading...' : 'Download Receipt'}
                        </button>
                      </div>
                    ) : (
                      <div
                        style={{
                          marginTop: 18,
                          padding: 18,
                          border: '1px dashed #94a3b8',
                          borderRadius: 12,
                          background: '#f8fafc'
                        }}
                      >
                        <label
                          htmlFor="payment-receipt-file"
                          style={{
                            display: 'block',
                            fontWeight: 600,
                            marginBottom: 10
                          }}
                        >
                          Select payment receipt
                        </label>

                        <input
                          ref={receiptInputRef}
                          id="payment-receipt-file"
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                          onChange={handleReceiptFileChange}
                          disabled={uploadingReceipt}
                          tabIndex={-1}
                          aria-hidden="true"
                          style={{
                            position: 'fixed',
                            width: '1px',
                            height: '1px',
                            padding: 0,
                            margin: 0,
                            overflow: 'hidden',
                            clip: 'rect(0, 0, 0, 0)',
                            whiteSpace: 'nowrap',
                            border: 0,
                            opacity: 0
                          }}
                        />

                        <button
                          type="button"
                          className="payment-review-button"
                          disabled={uploadingReceipt}
                          onClick={openReceiptPicker}
                        >
                          <Upload size={16} />
                          Choose Receipt
                        </button>

                        <p style={{
                          marginTop: 9,
                          fontSize: 13,
                          color: '#64748b'
                        }}>
                          Accepted formats: PDF, JPG, JPEG and PNG.
                          Maximum file size: 10 MB.
                        </p>

                        {receiptFile && (
                          <div style={{
                            marginTop: 12,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            color: '#334155'
                          }}>
                            <FileText size={17} />
                            <span>{receiptFile.name}</span>
                          </div>
                        )}

                        <button
                          type="button"
                          className="payment-initiate-button"
                          style={{ marginTop: 16 }}
                          disabled={!receiptFile || uploadingReceipt}
                          onClick={() =>
                            uploadPaymentReceipt(selectedPayment.id)
                          }
                        >
                          <Upload size={17} />
                          {uploadingReceipt
                            ? 'Uploading Receipt...'
                            : 'Upload Payment Receipt'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* MARK AS PAID */}

              {selectedPayment.status === 'Payment Initiated' && (
                <div className="payment-action-panel">
                  <div>
                    <h3>Complete payment record</h3>

                    <p>
                      {paymentReceipt
                        ? 'Receipt uploaded. Enter the transaction reference to complete the payment record.'
                        : 'Upload the payment receipt first. Mark as Paid will become available after successful upload.'}
                    </p>
                  </div>

                  {!showPaidForm ? (
                    <button
                      className="payment-paid-button"
                      disabled={!paymentReceipt}
                      onClick={() => setShowPaidForm(true)}
                    >
                      <CheckCircle2 size={18} />
                      Mark as Paid
                    </button>
                  ) : (
                    <div className="payment-paid-form">
                      <label htmlFor="transaction-reference">
                        Transaction reference / UTR
                      </label>

                      <input
                        id="transaction-reference"
                        value={transactionReference}
                        onChange={event =>
                          setTransactionReference(event.target.value)
                        }
                        placeholder="Enter transaction / UTR reference"
                        minLength={2}
                        maxLength={150}
                      />

                      <div className="payment-form-actions">
                        <button
                          className="payment-cancel-button"
                          onClick={() => {
                            setShowPaidForm(false)
                            setTransactionReference('')
                          }}
                        >
                          Cancel
                        </button>

                        <button
                          className="payment-paid-button"
                          disabled={
                            processing ||
                            !paymentReceipt ||
                            transactionReference.trim().length < 2
                          }
                          onClick={() => markAsPaid(selectedPayment.id)}
                        >
                          {processing ? 'Saving...' : 'Confirm Paid'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* COMPLETED PAYMENT */}

              {selectedPayment.status === 'Paid' && (
                <div className="payment-completed-panel">
                  <CheckCircle2 size={22} />

                  <div>
                    <strong>Payment completed</strong>

                    <p>
                      Paid on {selectedPayment.paidDate || 'â€”'}.
                      Transaction reference: {
                        selectedPayment.transactionReference || 'â€”'
                      }
                    </p>

                    {paymentReceipt && (
                      <button
                        type="button"
                        className="payment-review-button"
                        disabled={documentLoading}
                        onClick={() => downloadDocument(paymentReceipt)}
                        style={{ marginTop: 10 }}
                      >
                        <Download size={16} />
                        Download Payment Receipt
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          ) : activePage === 'Settings' ? (
            <section className="payment-detail-page">
              <div className="payment-detail-heading">
                <div>
                  <span className="payment-eyebrow">
                    ACCOUNT SECURITY
                  </span>
                  <h2>Account Settings</h2>
                  <p>
                    Manage your account security and update your password.
                  </p>
                </div>

                <ShieldCheck size={24} />
              </div>

              <ChangePassword />
            </section>
          ) : (
            <>
              <div className="payment-welcome">
                <div>
                  <span className="payment-eyebrow">
                    PAYMENT MANAGEMENT CENTRE
                  </span>

                  <h2>
                    Process payments. <span>Close the loop.</span>
                  </h2>

                  <p>
                    Manage verifier-approved utility bills and
                    track payment completion across branches.
                  </p>
                </div>

                <div className="payment-welcome-icon">
                  <Wallet size={34} />
                </div>
              </div>

              <div className="payment-stats">
                <StatCard
                  icon={CreditCard}
                  label="Approved for Payment"
                  value={approvedPayments.length}
                  color="blue"
                />

                <StatCard
                  icon={Clock3}
                  label="Payment Initiated"
                  value={initiatedPayments.length}
                  color="orange"
                />

                <StatCard
                  icon={CheckCircle2}
                  label="Payments Completed"
                  value={paidPayments.length}
                  color="green"
                />

                <StatCard
                  icon={IndianRupee}
                  label="Total Paid Amount"
                  value={formatCurrency(totalPaidAmount)}
                  color="purple"
                />
              </div>

              <section className="payment-list-section">
                <div className="payment-list-heading">
                  <div>
                    <span className="payment-eyebrow">
                      PAYMENT MANAGEMENT
                    </span>

                    <h3>
                      {activePage === 'Payment Queue'
                        ? 'Payment Processing Queue'
                        : activePage === 'Payment History'
                          ? 'Completed Payment History'
                          : 'Recent Payment Submissions'}
                    </h3>

                    <p>
                      Review approved bills and update their payment status.
                    </p>
                  </div>

                  <button
                    className="payment-review-button"
                    onClick={fetchPayments}
                    disabled={loading}
                  >
                    <RefreshCw size={15} />
                    Refresh
                  </button>
                </div>

                <div className="payment-toolbar">
                  <div className="payment-search">
                    <Search size={18} />

                    <input
                      type="text"
                      placeholder="Search branch, submission ID..."
                      value={searchTerm}
                      onChange={event => setSearchTerm(event.target.value)}
                    />
                  </div>

                  <select
                    value={statusFilter}
                    onChange={event => setStatusFilter(event.target.value)}
                  >
                    <option value="All">All statuses</option>
                    <option value="Approved for Payment">
                      Approved for Payment
                    </option>
                    <option value="Payment Initiated">
                      Payment Initiated
                    </option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>

                <div className="payment-table-wrap">
                  {loading ? (
                    <div className="payment-empty-state">
                      <RefreshCw size={27} />
                      <h3>Loading payment records...</h3>
                    </div>
                  ) : (
                    <>
                      <table className="payment-table">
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
                          {displayedPayments.map(item => {
                            const UtilityIcon = getUtilityIcon(item.utilityType)

                            return (
                              <tr key={item.id}>
                                <td>
                                  <strong className="payment-code">
                                    {item.code}
                                  </strong>

                                  <span className="payment-subtext">
                                    Approved: {item.approvedDate || 'â€”'}
                                  </span>
                                </td>

                                <td>
                                  <div className="payment-branch-cell">
                                    <Building2 size={17} />
                                    <strong>{item.branch}</strong>
                                  </div>
                                </td>

                                <td>
                                  <span className="payment-utility">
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
                                    className={`payment-status ${getStatusClass(
                                      item.status
                                    )}`}
                                  >
                                    {item.status}
                                  </span>
                                </td>

                                <td>
                                  <button
                                    className="payment-review-button"
                                    onClick={() => openPayment(item)}
                                  >
                                    <Eye size={16} />
                                    View
                                  </button>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>

                      {displayedPayments.length === 0 && (
                        <div className="payment-empty-state">
                          <div>
                            <CreditCard size={27} />
                          </div>

                          <h3>No payment records found</h3>

                          <p>
                            There are no records matching your current
                            search or filter.
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </section>

              <div className="payment-demo-notice">
                <AlertCircle size={17} />

                <p>
                  Payment records and status updates are connected to
                  the MS UTILITIES Track backend. Initiating a payment
                  records the workflow status; it does not transfer
                  money through a bank automatically.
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
    <div className="payment-detail-item">
      <span>{label}</span>
      <strong>{value || 'â€”'}</strong>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="payment-stat-card">
      <div className={`payment-stat-icon ${color}`}>
        <Icon size={21} />
      </div>

      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  )
}

function TrackingRow({ label, date, done }) {
  return (
    <div className={`payment-tracking-row ${done ? 'done' : ''}`}>
      <div className="payment-tracking-icon">
        {done ? <CircleCheck size={17} /> : <Clock3 size={17} />}
      </div>

      <div>
        <strong>{label}</strong>
        <span>{date || 'Awaiting update'}</span>
      </div>
    </div>
  )
}

