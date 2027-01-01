
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  LayoutDashboard,
  Building2,
  Gauge,
  Search,
  Bell,
  Settings,
  LogOut,
  ChevronDown,
  Menu,
  X,
  Plus,
  Pencil,
  Save,
  MapPin,
  Hash,
  CheckCircle2,
  ArrowUpRight,
  Landmark,
  RefreshCw,
  Power,
  Users,
  UserPlus,
  ShieldCheck,
  CreditCard,
  Download,
  Receipt,
  Clock3,
  FileText,
  IndianRupee
} from 'lucide-react'

import ChangePassword from '../../components/ChangePassword.jsx'
import OverallReport from './OverallReport.jsx'

import './AdminDashboard.css'

const API_BASE = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`
const INDIA_TIME_ZONE = 'Asia/Kolkata'

const emptyForm = {
  branchCode: '',
  branchName: '',
  location: '',
  meterNumber: '',
  utilityType: 'Electricity',
  utilityNumber: '',
  address: '',
  phone: ''
}

const emptyUserForm = {
  full_name: '',
  email: '',
  password: '',
  branch_name: '',
  role: 'branch'
}

const roleLabels = {
  branch: 'Branch Accountant',
  verifier: 'Verifier',
  payment: 'Payment Initiator'
}

// ==========================================
// API HELPER
// ==========================================

async function apiRequest(endpoint, options = {}) {
  const token = sessionStorage.getItem('ms_utilities_token')

  if (!token) {
    throw new Error('Your login session was not found. Please sign in again.')
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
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
// DATE AND TIME HELPERS - IST
// Backend timestamps are stored in UTC.
// ==========================================

function parseBackendTimestamp(value) {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  let timestamp = String(value).trim()

  if (!timestamp) return null

  // Date-only values are interpreted as midnight UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) {
    timestamp = `${timestamp}T00:00:00Z`
  } else {
    // Convert SQL-style datetime separator to ISO format.
    timestamp = timestamp.replace(' ', 'T')

    // Backend timestamps without a timezone are UTC.
    // Explicit Z or UTC offsets are preserved.
    const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp)

    if (!hasTimezone) {
      timestamp += 'Z'
    }
  }

  const parsed = new Date(timestamp)

  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function formatDate(value) {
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

// ==========================================
// GENERAL HELPERS
// ==========================================

function formatBranch(branch) {
  const canNumber = branch.can_number ?? ''
  const uscNumber = branch.usc_number ?? ''
  const utilityType = canNumber ? 'Water' : 'Electricity'

  return {
    id: branch.id,
    branchCode: branch.branch_code ?? '',
    branchName: branch.branch_name ?? '',
    location: branch.location ?? '',
    meterNumber: branch.meter_number ?? '',
    utilityType,
    utilityNumber: utilityType === 'Water' ? canNumber : uscNumber,
    uscNumber,
    canNumber,
    address: branch.address ?? '',
    phone: branch.phone_number ?? '',
    isActive: branch.is_active,
    createdAt: branch.created_at
  }
}

function getErrorMessage(error) {
  return typeof error.message === 'string'
    ? error.message
    : 'Something went wrong. Please try again.'
}

function formatCurrency(value) {
  return Number(value || 0).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  })
}

function AdminDashboard({ isSuperAdmin = false }) {
  const [activeTab, setActiveTab] = useState('Overview')
  const [menuOpen, setMenuOpen] = useState(false)
  const [search, setSearch] = useState('')

  const [branches, setBranches] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)

  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [updatingStatusId, setUpdatingStatusId] = useState(null)

  // USER MANAGEMENT
  const [users, setUsers] = useState([])
  const [userForm, setUserForm] = useState(emptyUserForm)
  const [usersLoading, setUsersLoading] = useState(false)
  const [userSaving, setUserSaving] = useState(false)
  const [updatingUserStatusId, setUpdatingUserStatusId] = useState(null)
  // ADMIN PASSWORD RESET
  const [selectedResetUser, setSelectedResetUser] = useState(null)
  const [resetPasswordForm, setResetPasswordForm] = useState({
    newPassword: '',
    confirmPassword: ''
  })
  const [resetPasswordSaving, setResetPasswordSaving] = useState(false)
  const [resetPasswordMessage, setResetPasswordMessage] = useState('')
  const [resetPasswordMessageType, setResetPasswordMessageType] = useState('success')

  // PAYMENT TRACKING
  const [payments, setPayments] = useState([])
  const [paymentsLoading, setPaymentsLoading] = useState(false)
  const [paymentSearch, setPaymentSearch] = useState('')
  const [downloadingReceiptId, setDownloadingReceiptId] = useState(null)

  const [adminUser] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('ms_utilities_user') || '{}')
    } catch {
      return {}
    }
  })

  const navigation = [
    { name: 'Overview', icon: LayoutDashboard },
    { name: 'Branch & Meter Setup', icon: Gauge },
    { name: 'Branch Directory', icon: Building2 },
    { name: 'User Management', icon: Users },
    { name: 'Payment Tracking', icon: CreditCard },
    { name: 'Overall Report', icon: FileText },
    { name: 'Settings', icon: Settings }
  ]

  // ==========================================
  // LOAD BRANCHES
  // ==========================================

  const fetchBranches = useCallback(async () => {
    try {
      setLoading(true)
      const data = await apiRequest('/api/branches?skip=0&limit=500')
      setBranches(data.map(formatBranch))
      setMessage('')
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchBranches()
  }, [fetchBranches])

  // ==========================================
  // USER MANAGEMENT API
  // ==========================================

  const fetchUsers = useCallback(async () => {
    try {
      setUsersLoading(true)

      const data = await apiRequest('/api/users')

      const managedUsers = (data.users || []).filter(user =>
        ['branch', 'verifier', 'payment'].includes(user.role)
      )

      setUsers(managedUsers)
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
    } finally {
      setUsersLoading(false)
    }
  }, [])

  useEffect(() => {
    if (activeTab === 'User Management') fetchUsers()
  }, [activeTab, fetchUsers])

  // ==========================================
  // PAYMENT TRACKING API
  // ==========================================

  const fetchPayments = useCallback(async () => {
    try {
      setPaymentsLoading(true)
      const data = await apiRequest('/api/payments')
      setPayments(data.payments || [])
      setMessage('')
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
    } finally {
      setPaymentsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (activeTab === 'Payment Tracking') fetchPayments()
  }, [activeTab, fetchPayments])

  const filteredPayments = useMemo(() => {
    const query = paymentSearch.toLowerCase().trim()
    if (!query) return payments

    return payments.filter(payment =>
      [
        payment.submission_code,
        payment.branch_name,
        payment.utility_type,
        payment.status,
        payment.initiated_by,
        payment.transaction_reference,
        payment.receipt?.original_filename
      ].some(value => String(value ?? '').toLowerCase().includes(query))
    )
  }, [payments, paymentSearch])

  const paymentSummary = useMemo(() => {
    const paidPayments = payments.filter(p => p.status === 'Paid')
    const initiatedPayments = payments.filter(
      p => p.status === 'Payment Initiated'
    )

    return {
      total: payments.length,
      paid: paidPayments.length,
      initiated: initiatedPayments.length,
      totalPaidAmount: paidPayments.reduce(
        (total, payment) => total + Number(payment.amount || 0),
        0
      )
    }
  }, [payments])

  const handleDownloadReceipt = async (payment) => {
    if (!payment.receipt?.download_url) {
      setMessage('No payment receipt is available for this record.')
      setMessageType('error')
      return
    }

    const token = sessionStorage.getItem('ms_utilities_token')

    if (!token) {
      setMessage('Your login session was not found. Please sign in again.')
      setMessageType('error')
      return
    }

    try {
      setDownloadingReceiptId(payment.id)
      setMessage('')

      const response = await fetch(
        `${API_BASE}${payment.receipt.download_url}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Your session has expired. Please sign in again.')
        }
        if (response.status === 403) {
          throw new Error('You do not have permission to download this receipt.')
        }
        throw new Error('Unable to download the payment receipt.')
      }

      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = objectUrl
      link.download = payment.receipt.original_filename || 'payment-receipt'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
    } finally {
      setDownloadingReceiptId(null)
    }
  }

  // ==========================================
  // USER MANAGEMENT DERIVED DATA
  // Multiple Verifier and Payment accounts allowed
  // ==========================================

  const activeBranches = useMemo(
    () => branches.filter(branch => branch.isActive),
    [branches]
  )

  const verifierUsers = users.filter(user => user.role === 'verifier')
  const paymentUsers = users.filter(user => user.role === 'payment')

  const activeUserCount = users.filter(user => user.is_active).length
  const inactiveUserCount = users.filter(user => !user.is_active).length
  const branchAccountantCount = users.filter(user => user.role === 'branch').length

  const handleUserFieldChange = (event) => {
    const { name, value } = event.target
    setUserForm(previous => ({ ...previous, [name]: value }))
  }

  const resetUserForm = () => setUserForm(emptyUserForm)

  // ==========================================
  // ==========================================
  // ADMIN RESET USER PASSWORD
  // ==========================================

  const handleAdminResetPassword = async (event) => {
    event.preventDefault()

    setResetPasswordMessage('')

    if (!selectedResetUser) {
      return
    }

    const newPassword = resetPasswordForm.newPassword
    const confirmPassword = resetPasswordForm.confirmPassword

    if (newPassword.length < 8 || newPassword.length > 128) {
      setResetPasswordMessage('Password must contain between 8 and 128 characters.')
      setResetPasswordMessageType('error')
      return
    }

    if (newPassword !== confirmPassword) {
      setResetPasswordMessage('The passwords do not match.')
      setResetPasswordMessageType('error')
      return
    }

    setResetPasswordSaving(true)

    try {
      const result = await apiRequest(
        `/api/users/${selectedResetUser.id}/password`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            new_password: newPassword
          })
        }
      )

      setResetPasswordMessage(
        result.message || 'Password reset successfully.'
      )
      setResetPasswordMessageType('success')

      setResetPasswordForm({
        newPassword: '',
        confirmPassword: ''
      })

    } catch (error) {
      setResetPasswordMessage(getErrorMessage(error))
      setResetPasswordMessageType('error')
    } finally {
      setResetPasswordSaving(false)
    }
  }

  const closePasswordReset = () => {
    if (resetPasswordSaving) return

    setSelectedResetUser(null)

    setResetPasswordForm({
      newPassword: '',
      confirmPassword: ''
    })

    setResetPasswordMessage('')
  }
  // CREATE USER ACCOUNT
  // ==========================================

  const handleCreateUser = async (event) => {
    event.preventDefault()
    setMessage('')

    const selectedRole = userForm.role

    if (!['branch', 'verifier', 'payment'].includes(selectedRole)) {
      setMessage('Please select a valid account role.')
      setMessageType('error')
      return
    }

    if (selectedRole === 'branch' && !userForm.branch_name) {
      setMessage('Please select a branch for this account.')
      setMessageType('error')
      return
    }

    if (userForm.password.length < 8) {
      setMessage('Password must contain at least 8 characters.')
      setMessageType('error')
      return
    }

    setUserSaving(true)

    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: userForm.full_name.trim(),
          email: userForm.email.trim(),
          password: userForm.password,
          role: selectedRole,
          branch_name: selectedRole === 'branch'
            ? userForm.branch_name
            : null
        })
      })

      setMessage(`${roleLabels[selectedRole]} account created successfully!`)
      setMessageType('success')
      resetUserForm()
      await fetchUsers()
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
      await fetchUsers()
    } finally {
      setUserSaving(false)
    }
  }

  // ==========================================
  // USER ACCOUNT STATUS
  // ==========================================

  const handleToggleUserStatus = async (user) => {
    const nextStatus = !user.is_active

    const confirmed = window.confirm(
      nextStatus
        ? `Activate the account of ${user.full_name}?`
        : `Deactivate the account of ${user.full_name}?`
    )

    if (!confirmed) return

    setUpdatingUserStatusId(user.id)
    setMessage('')

    try {
      await apiRequest(`/api/users/${user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextStatus })
      })

      setMessage(
        nextStatus
          ? 'User account activated successfully.'
          : 'User account deactivated successfully.'
      )

      setMessageType('success')
      await fetchUsers()
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
    } finally {
      setUpdatingUserStatusId(null)
    }
  }

  // ==========================================
  // BRANCH SEARCH
  // ==========================================

  const filteredBranches = useMemo(() => {
    const query = search.toLowerCase().trim()
    if (!query) return branches

    return branches.filter(branch =>
      [
        branch.branchCode,
        branch.branchName,
        branch.location,
        branch.meterNumber,
        branch.utilityType,
        branch.utilityNumber,
        branch.address,
        branch.phone
      ].some(value => String(value ?? '').toLowerCase().includes(query))
    )
  }, [branches, search])

  // ==========================================
  // BRANCH FORM
  // ==========================================

  const updateField = (event) => {
    const { name, value } = event.target
    setForm(previous => ({ ...previous, [name]: value }))
  }

  const resetForm = () => {
    setForm(emptyForm)
    setEditingId(null)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    setSaving(true)

    const payload = {
      branch_code: form.branchCode.trim().toUpperCase(),
      branch_name: form.branchName.trim(),
      location: form.location.trim() || null,
      meter_number: form.meterNumber.trim() || null,
      usc_number: form.utilityType === 'Electricity'
        ? form.utilityNumber.trim() || null
        : null,
      can_number: form.utilityType === 'Water'
        ? form.utilityNumber.trim() || null
        : null,
      phone_number: form.phone.trim() || null,
      address: form.address.trim() || null
    }

    try {
      if (editingId !== null) {
        await apiRequest(`/api/branches/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        })
        setMessage('Branch information updated successfully.')
      } else {
        await apiRequest('/api/branches', {
          method: 'POST',
          body: JSON.stringify(payload)
        })
        setMessage('Branch registered successfully.')
      }

      setMessageType('success')
      resetForm()
      await fetchBranches()
      setActiveTab('Branch Directory')
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = (branch) => {
    setForm({
      branchCode: branch.branchCode,
      branchName: branch.branchName,
      location: branch.location,
      meterNumber: branch.meterNumber,
      utilityType: branch.utilityType,
      utilityNumber: branch.utilityNumber,
      address: branch.address,
      phone: branch.phone
    })

    setEditingId(branch.id)
    setMessage('')
    setActiveTab('Branch & Meter Setup')
  }

  const handleToggleStatus = async (branch) => {
    const nextStatus = !branch.isActive

    const confirmed = window.confirm(
      nextStatus
        ? `Activate ${branch.branchName}?`
        : `Deactivate ${branch.branchName}?`
    )

    if (!confirmed) return

    setUpdatingStatusId(branch.id)
    setMessage('')

    try {
      await apiRequest(`/api/branches/${branch.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextStatus })
      })

      setMessage(
        nextStatus
          ? 'Branch activated successfully.'
          : 'Branch deactivated successfully.'
      )

      setMessageType('success')
      await fetchBranches()
    } catch (error) {
      setMessage(getErrorMessage(error))
      setMessageType('error')
    } finally {
      setUpdatingStatusId(null)
    }
  }

  const handleSignOut = () => {
    sessionStorage.removeItem('ms_utilities_token')
    sessionStorage.removeItem('ms_utilities_user')
    window.location.reload()
  }

  // ==========================================
  // SHARED STYLES
  // ==========================================

  const inputStyle = {
    width: '100%',
    padding: '12px 13px',
    border: '1px solid #dfe6ef',
    borderRadius: '8px',
    outline: 'none',
    fontFamily: 'inherit',
    fontSize: '12px',
    color: '#263b58',
    background: '#fff',
    boxSizing: 'border-box'
  }

  const labelStyle = {
    display: 'block',
    fontSize: '11px',
    fontWeight: 700,
    color: '#53647c',
    marginBottom: '8px'
  }

  const cardStyle = {
    background: '#fff',
    border: '1px solid #e9edf3',
    borderRadius: '11px',
    padding: '21px',
    boxShadow: '0 2px 8px #1a315205'
  }

  const messageStyle = {
    marginTop: '15px',
    color: messageType === 'error' ? '#c74747' : '#219766',
    fontSize: '12px',
    fontWeight: 600
  }

  const actionButtonStyle = {
    border: 0,
    borderRadius: '7px',
    padding: '9px 12px',
    fontSize: '11px',
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px'
  }

  // ==========================================
  // OVERVIEW
  // ==========================================

  const renderOverview = () => (
    <>
      <div className="dashboard-welcome">
        <div>
          <h2>Welcome, Administrator.</h2>
          <p>
            Manage branch information and utility meter registrations
            from one central workspace.
          </p>
        </div>

        <button
          className="period-button"
          onClick={() => {
            resetForm()
            setMessage('')
            setActiveTab('Branch & Meter Setup')
          }}
        >
          <Plus size={17} />
          Register Branch
        </button>
      </div>

      <section className="stats-grid">
        {[
          {
            title: 'Registered Branches',
            value: branches.length,
            description: 'Total branch records in database',
            icon: Building2,
            color: 'blue'
          },
          {
            title: 'Registered Meters',
            value: branches.filter(b => b.meterNumber.trim()).length,
            description: 'Branches with meter numbers',
            icon: Gauge,
            color: 'green'
          },
          {
            title: 'Registered Utility Numbers',
            value: branches.filter(b => b.utilityNumber.trim()).length,
            description: 'USC and CAN numbers registered',
            icon: Hash,
            color: 'purple'
          },
          {
            title: 'Active Branches',
            value: branches.filter(b => b.isActive).length,
            description: 'Currently active branch records',
            icon: CheckCircle2,
            color: 'orange'
          }
        ].map(item => {
          const Icon = item.icon
          return (
            <div className="stat-card" key={item.title}>
              <div className="stat-card-top">
                <span>{item.title}</span>
                <div className={`stat-icon ${item.color}`}>
                  <Icon size={21} />
                </div>
              </div>
              <h2>{item.value}</h2>
              <span className="stat-description">{item.description}</span>
            </div>
          )
        })}
      </section>

      <section className="overview-grid">
        <div className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <h3>Branch & Meter Management</h3>
              <p>Maintain centralized branch and meter information.</p>
            </div>
            <Building2 size={21} color="#3972e8" />
          </div>

          <p style={{
            color: '#718096',
            fontSize: '12px',
            lineHeight: 1.8,
            marginTop: '22px'
          }}>
            Register each school branch with its corresponding utility
            type, meter number, USC or CAN number, address and contact
            information. These details support the Branch Accountant's
            utility bill entry process.
          </p>

          <button
            className="view-pending-button"
            onClick={() => {
              resetForm()
              setActiveTab('Branch & Meter Setup')
            }}
          >
            Open Registration <ArrowUpRight size={17} />
          </button>
        </div>

        <div className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <h3>Quick Directory</h3>
              <p>Access registered branch information.</p>
            </div>
            <MapPin size={21} color="#20a36c" />
          </div>

          <h2 style={{
            fontSize: '35px',
            color: '#203957',
            margin: '22px 0 5px'
          }}>
            {branches.length}
          </h2>

          <p style={{
            fontSize: '11px',
            color: '#8794a7',
            marginBottom: '18px'
          }}>
            Branch records currently available
          </p>

          <button
            className="view-pending-button"
            onClick={() => setActiveTab('Branch Directory')}
          >
            View Branch Directory <ArrowUpRight size={17} />
          </button>
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h3>Recently Registered Branches</h3>
            <p>Latest branch records from the database.</p>
          </div>

          <button
            onClick={fetchBranches}
            title="Refresh branches"
            style={{
              border: '1px solid #dfe6ef',
              background: '#fff',
              borderRadius: '7px',
              padding: '8px',
              cursor: 'pointer',
              color: '#3972e8'
            }}
          >
            <RefreshCw size={16} />
          </button>
        </div>

        {loading ? (
          <div className="empty-state">Loading branches...</div>
        ) : branches.length === 0 ? (
          <div className="empty-state">
            No branch records have been registered yet.
            <br />
            Start by registering a branch.
          </div>
        ) : (
          <div className="table-container">
            <table className="branch-table">
              <thead>
                <tr>
                  <th>BRANCH CODE</th>
                  <th>BRANCH NAME</th>
                  <th>METER NUMBER</th>
                  <th>UTILITY TYPE</th>
                  <th>UTILITY NUMBER</th>
                </tr>
              </thead>
              <tbody>
                {[...branches]
                  .sort((a, b) =>
                    new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
                  )
                  .slice(0, 5)
                  .map(branch => (
                    <tr key={branch.id}>
                      <td>{branch.branchCode}</td>
                      <td><strong>{branch.branchName}</strong></td>
                      <td>{branch.meterNumber || '-'}</td>
                      <td>{branch.utilityType}</td>
                      <td>{branch.utilityNumber || '-'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )

  // ==========================================
  // BRANCH REGISTRATION
  // ==========================================

  const renderRegistration = () => (
    <>
      <div className="dashboard-welcome">
        <div>
          <h2>
            {editingId !== null
              ? 'Update Branch Information'
              : 'Register a Branch'}
          </h2>
          <p>Enter the branch details and its associated utility meter information.</p>
        </div>
      </div>

      <section style={cardStyle}>
        <div className="panel-heading">
          <div>
            <h3>Branch & Meter Details</h3>
            <p>
              Branch code and branch name are required.
              Other details can be added or updated later.
            </p>
          </div>
          <Gauge size={22} color="#3972e8" />
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
            gap: '20px',
            marginTop: '25px'
          }}>
            <div>
              <label style={labelStyle}>Branch Code *</label>
              <input
                style={inputStyle}
                name="branchCode"
                value={form.branchCode}
                onChange={updateField}
                placeholder="Enter branch code"
                minLength={2}
                maxLength={30}
                required
              />
            </div>

            <div>
              <label style={labelStyle}>Branch Name *</label>
              <input
                style={inputStyle}
                name="branchName"
                value={form.branchName}
                onChange={updateField}
                placeholder="Enter branch name"
                minLength={2}
                maxLength={150}
                required
              />
            </div>

            <div>
              <label style={labelStyle}>Location</label>
              <input
                style={inputStyle}
                name="location"
                value={form.location}
                onChange={updateField}
                placeholder="Enter city or area"
                maxLength={200}
              />
            </div>

            <div>
              <label style={labelStyle}>Meter Number</label>
              <input
                style={inputStyle}
                name="meterNumber"
                value={form.meterNumber}
                onChange={updateField}
                placeholder="Enter meter number"
                maxLength={100}
              />
            </div>

            <div>
              <label style={labelStyle}>Utility Type *</label>
              <select
                style={inputStyle}
                name="utilityType"
                value={form.utilityType}
                onChange={event => setForm(previous => ({
                  ...previous,
                  utilityType: event.target.value,
                  utilityNumber: ''
                }))}
                required
              >
                <option value="Electricity">Electricity</option>
                <option value="Water">Water</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>
                {form.utilityType === 'Electricity' ? 'USC Number' : 'CAN Number'}
              </label>
              <input
                style={inputStyle}
                name="utilityNumber"
                value={form.utilityNumber}
                onChange={updateField}
                placeholder={
                  form.utilityType === 'Electricity'
                    ? 'Enter electricity USC number'
                    : 'Enter water CAN number'
                }
                maxLength={100}
              />
            </div>

            <div>
              <label style={labelStyle}>Phone Number</label>
              <input
                style={inputStyle}
                name="phone"
                type="tel"
                value={form.phone}
                onChange={updateField}
                placeholder="Enter contact number"
                maxLength={30}
              />
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label style={labelStyle}>Branch Address</label>
              <input
                style={inputStyle}
                name="address"
                value={form.address}
                onChange={updateField}
                placeholder="Enter complete branch address"
                maxLength={500}
              />
            </div>
          </div>

          {message && <p style={messageStyle}>{message}</p>}

          <div style={{
            display: 'flex',
            gap: '10px',
            flexWrap: 'wrap',
            marginTop: '28px',
            borderTop: '1px solid #edf0f5',
            paddingTop: '20px'
          }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '12px 20px',
                border: 0,
                borderRadius: '8px',
                background: saving ? '#8ba8e9' : '#2764e8',
                color: '#fff',
                fontWeight: 700,
                fontSize: '12px',
                cursor: saving ? 'not-allowed' : 'pointer'
              }}
            >
              <Save size={16} />
              {saving
                ? 'Saving...'
                : editingId !== null
                  ? 'Update Branch'
                  : 'Register Branch'}
            </button>

            <button
              type="button"
              onClick={() => {
                resetForm()
                setMessage('')
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '12px 18px',
                border: '1px solid #dfe6ef',
                borderRadius: '8px',
                background: '#fff',
                color: '#64748b',
                fontWeight: 600,
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              <RefreshCw size={15} />
              Clear Form
            </button>
          </div>
        </form>
      </section>

      <div style={{
        marginTop: '18px',
        padding: '15px 18px',
        background: '#edf8f2',
        border: '1px solid #d4eddf',
        borderRadius: '9px',
        color: '#28734e',
        fontSize: '11px',
        lineHeight: 1.7
      }}>
        <strong>Database connected:</strong> Branch information is saved
        through the backend API and stored in the MS UTILITIES Track database.
      </div>
    </>
  )

  // ==========================================
  // BRANCH DIRECTORY
  // ==========================================

  const renderDirectory = () => (
    <>
      <div className="dashboard-welcome">
        <div>
          <h2>Branch Directory</h2>
          <p>Search and manage registered branches and their meter details.</p>
        </div>

        <button
          className="period-button"
          onClick={() => {
            resetForm()
            setMessage('')
            setActiveTab('Branch & Meter Setup')
          }}
        >
          <Plus size={17} /> Add Branch
        </button>
      </div>

      <section className="dashboard-panel">
        <div className="branch-panel-header">
          <div>
            <h3>Registered Branches</h3>
            <p>{branches.length} branch records in database</p>
          </div>

          <div className="branch-actions">
            <div className="search-box">
              <Search size={17} />
              <input
                type="text"
                placeholder="Search branches..."
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </div>

            <button
              onClick={fetchBranches}
              title="Refresh directory"
              style={{
                border: '1px solid #dfe6ef',
                background: '#fff',
                borderRadius: '7px',
                padding: '9px',
                cursor: 'pointer',
                color: '#3972e8'
              }}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {message && <p style={messageStyle}>{message}</p>}

        {loading ? (
          <p className="empty-state">Loading branches...</p>
        ) : (
          <div className="table-container">
            <table className="branch-table">
              <thead>
                <tr>
                  <th>BRANCH CODE</th>
                  <th>BRANCH NAME</th>
                  <th>METER NUMBER</th>
                  <th>UTILITY TYPE</th>
                  <th>UTILITY NUMBER</th>
                  <th>PHONE</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>

              <tbody>
                {filteredBranches.map(branch => (
                  <tr key={branch.id}>
                    <td>{branch.branchCode}</td>
                    <td><strong>{branch.branchName}</strong></td>
                    <td>{branch.meterNumber || '-'}</td>
                    <td>{branch.utilityType}</td>
                    <td>{branch.utilityNumber || '-'}</td>
                    <td>{branch.phone || '-'}</td>
                    <td>
                      <span style={{
                        display: 'inline-block',
                        padding: '5px 9px',
                        borderRadius: '20px',
                        fontSize: '10px',
                        fontWeight: 700,
                        color: branch.isActive ? '#188653' : '#b45353',
                        background: branch.isActive ? '#e8f7ef' : '#fff0f0'
                      }}>
                        {branch.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '7px' }}>
                        <button
                          title="Edit branch"
                          onClick={() => handleEdit(branch)}
                          style={{
                            border: 0,
                            borderRadius: '6px',
                            padding: '7px',
                            background: '#eaf1ff',
                            color: '#3972e8',
                            cursor: 'pointer'
                          }}
                        >
                          <Pencil size={15} />
                        </button>

                        <button
                          title={branch.isActive ? 'Deactivate branch' : 'Activate branch'}
                          disabled={updatingStatusId === branch.id}
                          onClick={() => handleToggleStatus(branch)}
                          style={{
                            border: 0,
                            borderRadius: '6px',
                            padding: '7px',
                            background: branch.isActive ? '#fff0f0' : '#e8f7ef',
                            color: branch.isActive ? '#dc5656' : '#188653',
                            cursor: updatingStatusId === branch.id
                              ? 'not-allowed'
                              : 'pointer',
                            opacity: updatingStatusId === branch.id ? 0.5 : 1
                          }}
                        >
                          <Power size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredBranches.length === 0 && (
              <p className="empty-state">
                {search
                  ? 'No matching branches found.'
                  : 'No branch records available yet.'}
              </p>
            )}
          </div>
        )}
      </section>
    </>
  )

  // ==========================================
  // USER MANAGEMENT
  // Multiple Verifier and Payment Initiator accounts
  // ==========================================

  const renderUserManagement = () => {
    const requiresBranch = userForm.role === 'branch'

    return (
      <>
        <div className="dashboard-welcome">
          <div>
            <h2>User Management</h2>
            <p>
              Create and manage Branch Accountant, Verifier and Payment Initiator accounts.
            </p>
          </div>

          <button
            className="period-button"
            onClick={fetchUsers}
            disabled={usersLoading}
          >
            <RefreshCw size={16} />
            Refresh Accounts
          </button>
        </div>

        <section className="stats-grid">
          {[
            {
              title: 'Total Accounts',
              value: users.length,
              description: 'All managed user accounts',
              icon: Users,
              color: 'blue'
            },
            {
              title: 'Active Accounts',
              value: activeUserCount,
              description: 'Accounts currently enabled',
              icon: CheckCircle2,
              color: 'green'
            },
            {
              title: 'Inactive Accounts',
              value: inactiveUserCount,
              description: 'Accounts currently disabled',
              icon: Power,
              color: 'orange'
            },
            {
              title: 'Branch Accountants',
              value: branchAccountantCount,
              description: 'Multiple accounts permitted',
              icon: Building2,
              color: 'purple'
            }
          ].map(item => {
            const Icon = item.icon
            return (
              <div className="stat-card" key={item.title}>
                <div className="stat-card-top">
                  <span>{item.title}</span>
                  <div className={`stat-icon ${item.color}`}>
                    <Icon size={21} />
                  </div>
                </div>
                <h2>{item.value}</h2>
                <span className="stat-description">{item.description}</span>
              </div>
            )
          })}
        </section>

        {/* ROLE ACCOUNT COUNTS */}

        <section style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '16px',
          marginBottom: '22px'
        }}>
          <div style={{
            ...cardStyle,
            display: 'flex',
            alignItems: 'center',
            gap: '14px'
          }}>
            <div style={{
              width: '43px',
              height: '43px',
              borderRadius: '10px',
              background: '#edf3ff',
              color: '#3972e8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <ShieldCheck size={23} />
            </div>

            <div style={{ flex: 1 }}>
              <strong style={{
                display: 'block',
                fontSize: '13px',
                color: '#263b58'
              }}>
                Verifier Accounts
              </strong>
              <span style={{ fontSize: '11px', color: '#718096' }}>
                {verifierUsers.length} account(s) created
              </span>
            </div>

            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              padding: '6px 9px',
              borderRadius: '20px',
              background: '#e8f7ef',
              color: '#188653'
            }}>
              Multiple Allowed
            </span>
          </div>

          <div style={{
            ...cardStyle,
            display: 'flex',
            alignItems: 'center',
            gap: '14px'
          }}>
            <div style={{
              width: '43px',
              height: '43px',
              borderRadius: '10px',
              background: '#f1edff',
              color: '#7954c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <CreditCard size={23} />
            </div>

            <div style={{ flex: 1 }}>
              <strong style={{
                display: 'block',
                fontSize: '13px',
                color: '#263b58'
              }}>
                Payment Initiator Accounts
              </strong>
              <span style={{ fontSize: '11px', color: '#718096' }}>
                {paymentUsers.length} account(s) created
              </span>
            </div>

            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              padding: '6px 9px',
              borderRadius: '20px',
              background: '#e8f7ef',
              color: '#188653'
            }}>
              Multiple Allowed
            </span>
          </div>
        </section>

        {/* CREATE USER FORM */}

        <section style={cardStyle}>
          <div className="panel-heading">
            <div>
              <h3>Create User Account</h3>
              <p>Select an account role and enter the required login details.</p>
            </div>
            <UserPlus size={23} color="#3972e8" />
          </div>

          <form onSubmit={handleCreateUser}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
              gap: '20px',
              marginTop: '25px'
            }}>
              <div>
                <label style={labelStyle}>Account Role *</label>
                <select
                  style={inputStyle}
                  name="role"
                  value={userForm.role}
                  onChange={handleUserFieldChange}
                  required
                >
                  <option value="branch">Branch Accountant - Multiple Allowed</option>
                  <option value="verifier">Verifier - Multiple Allowed</option>
                  <option value="payment">Payment Initiator - Multiple Allowed</option>
                </select>
              </div>

              <div>
                <label style={labelStyle}>Full Name *</label>
                <input
                  style={inputStyle}
                  name="full_name"
                  value={userForm.full_name}
                  onChange={handleUserFieldChange}
                  placeholder="Enter full name"
                  minLength={2}
                  maxLength={150}
                  required
                />
              </div>

              <div>
                <label style={labelStyle}>Email Address *</label>
                <input
                  style={inputStyle}
                  type="email"
                  name="email"
                  value={userForm.email}
                  onChange={handleUserFieldChange}
                  placeholder="Enter login email"
                  minLength={5}
                  maxLength={255}
                  required
                />
              </div>

              <div>
                <label style={labelStyle}>Password *</label>
                <input
                  style={inputStyle}
                  type="password"
                  name="password"
                  value={userForm.password}
                  onChange={handleUserFieldChange}
                  placeholder="Minimum 8 characters"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </div>

              {requiresBranch && (
                <div>
                  <label style={labelStyle}>Assign Branch *</label>
                  <select
                    style={inputStyle}
                    name="branch_name"
                    value={userForm.branch_name}
                    onChange={handleUserFieldChange}
                    required
                  >
                    <option value="">Select a registered branch</option>
                    {activeBranches.map(branch => (
                      <option key={branch.id} value={branch.branchName}>
                        {branch.branchName} ({branch.branchCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {requiresBranch && activeBranches.length === 0 && !loading && (
              <p style={{ ...messageStyle, color: '#c74747' }}>
                No active branches available. Register or activate a branch before creating a Branch Accountant account.
              </p>
            )}

            {message && <p style={messageStyle}>{message}</p>}

            <div style={{
              display: 'flex',
              gap: '10px',
              flexWrap: 'wrap',
              marginTop: '25px',
              paddingTop: '20px',
              borderTop: '1px solid #edf0f5'
            }}>
              <button
                type="submit"
                disabled={
                  userSaving ||
                  (requiresBranch && activeBranches.length === 0)
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '12px 20px',
                  border: 0,
                  borderRadius: '8px',
                  background: userSaving ||
                    (requiresBranch && activeBranches.length === 0)
                    ? '#8ba8e9'
                    : '#2764e8',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                <UserPlus size={16} />
                {userSaving ? 'Creating Account...' : 'Create Account'}
              </button>

              <button
                type="button"
                onClick={() => {
                  resetUserForm()
                  setMessage('')
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '12px 18px',
                  border: '1px solid #dfe6ef',
                  borderRadius: '8px',
                  background: '#fff',
                  color: '#64748b',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={15} />
                Clear Form
              </button>
            </div>
          </form>
        </section>

        {/* REGISTERED USER ACCOUNTS */}

        <section className="dashboard-panel" style={{ marginTop: '22px' }}>
          <div className="branch-panel-header">
            <div>
              <h3>Registered User Accounts</h3>
              <p>{users.length} managed accounts registered</p>
            </div>
            <Users size={22} color="#3972e8" />
          </div>

          {usersLoading ? (
            <p className="empty-state">Loading user accounts...</p>
          ) : (
            <div className="table-container">
              <table className="branch-table">
                <thead>
                  <tr>
                    <th>ACCOUNT HOLDER</th>
                    <th>EMAIL ADDRESS</th>
                    <th>ASSIGNED BRANCH</th>
                    <th>ROLE</th>
                    <th>STATUS</th>
                    <th>ACTION</th>
                  </tr>
                </thead>

                <tbody>
                  {users.map(user => (
                    <tr key={user.id}>
                      <td>
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '9px'
                        }}>
                          <div style={{
                            width: '32px',
                            height: '32px',
                            minWidth: '32px',
                            borderRadius: '50%',
                            background: '#eaf1ff',
                            color: '#3972e8',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800
                          }}>
                            {(user.full_name || 'U').charAt(0).toUpperCase()}
                          </div>
                          <strong>{user.full_name}</strong>
                        </div>
                      </td>

                      <td>{user.email}</td>
                      <td>{user.branch_name || '-'}</td>
                      <td>{roleLabels[user.role] || user.role}</td>

                      <td>
                        <span style={{
                          display: 'inline-block',
                          padding: '5px 9px',
                          borderRadius: '20px',
                          fontSize: '10px',
                          fontWeight: 700,
                          color: user.is_active ? '#188653' : '#b45353',
                          background: user.is_active ? '#e8f7ef' : '#fff0f0'
                        }}>
                          {user.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td>

                        <button

                          type="button"

                          onClick={() => {

                            setSelectedResetUser(user)

                            setResetPasswordForm({

                              newPassword: '',

                              confirmPassword: ''

                            })

                            setResetPasswordMessage('')

                          }}

                          style={{

                            ...actionButtonStyle,

                            background: '#eaf1ff',

                            color: '#2764e8',

                            marginRight: '8px'

                          }}

                        >

                          <ShieldCheck size={14} />

                          Reset Password

                        </button>

                        <button

                          disabled={updatingUserStatusId === user.id}
                          onClick={() => handleToggleUserStatus(user)}
                          style={{
                            ...actionButtonStyle,
                            background: user.is_active ? '#fff0f0' : '#e8f7ef',
                            color: user.is_active ? '#dc5656' : '#188653',
                            opacity: updatingUserStatusId === user.id ? 0.5 : 1
                          }}
                        >
                          <Power size={14} />
                          {updatingUserStatusId === user.id
                            ? 'Updating...'
                            : user.is_active
                              ? 'Deactivate'
                              : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {users.length === 0 && (
                <p className="empty-state">
                  No managed user accounts have been created yet.
                  <br />
                  Use the form above to create the first account.
                </p>
              )}
            </div>
          )}
        </section>
      </>
    )
  }

  // ==========================================
  // RESET USER PASSWORD FORM
  const renderPasswordReset = () => (
    selectedResetUser && (
      <section
        className="dashboard-panel"
        style={{
          marginTop: '22px',
          padding: '25px',
          maxWidth: '620px'
        }}
      >
        <h3>Reset Account Password</h3>
        <p>Account: {selectedResetUser.full_name}</p>
        <p>Email: {selectedResetUser.email}</p>

        <form onSubmit={handleAdminResetPassword}>
          <div style={{ marginTop: '20px' }}>
            <label style={labelStyle}>New Password *</label>
            <input
              type="password"
              style={inputStyle}
              value={resetPasswordForm.newPassword}
              onChange={event => setResetPasswordForm(previous => ({
                ...previous,
                newPassword: event.target.value
              }))}
              minLength={8}
              maxLength={128}
              required
            />
          </div>

          <div style={{ marginTop: '16px' }}>
            <label style={labelStyle}>Confirm New Password *</label>
            <input
              type="password"
              style={inputStyle}
              value={resetPasswordForm.confirmPassword}
              onChange={event => setResetPasswordForm(previous => ({
                ...previous,
                confirmPassword: event.target.value
              }))}
              minLength={8}
              maxLength={128}
              required
            />
          </div>

          {resetPasswordMessage && (
            <p style={{
              marginTop: '15px',
              color: resetPasswordMessageType === 'success'
                ? '#188653'
                : '#dc5656'
            }}>
              {resetPasswordMessage}
            </p>
          )}

          <div style={{
            display: 'flex',
            gap: '10px',
            marginTop: '20px'
          }}>
            <button
              type="submit"
              disabled={resetPasswordSaving}
              style={actionButtonStyle}
            >
              {resetPasswordSaving ? 'Updating...' : 'Update Password'}
            </button>

            <button
              type="button"
              onClick={closePasswordReset}
              disabled={resetPasswordSaving}
              style={actionButtonStyle}
            >
              Cancel
            </button>
          </div>
        </form>
      </section>
    )
  )
  // ADMIN PAYMENT TRACKING
  // ==========================================

  const renderPaymentTracking = () => (
    <>
      <div className="dashboard-welcome">
        <div>
          <h2>Payment Tracking</h2>
          <p>
            Monitor completed utility payments, payment initiation and uploaded receipts across branches.
          </p>
        </div>

        <button
          className="period-button"
          onClick={fetchPayments}
          disabled={paymentsLoading}
        >
          <RefreshCw size={16} />
          {paymentsLoading ? 'Refreshing...' : 'Refresh Payments'}
        </button>
      </div>

      <section className="stats-grid">
        {[
          {
            title: 'Total Payment Records',
            value: paymentSummary.total,
            description: 'All payment records retrieved',
            icon: CreditCard,
            color: 'blue'
          },
          {
            title: 'Completed Payments',
            value: paymentSummary.paid,
            description: 'Records marked as Paid',
            icon: CheckCircle2,
            color: 'green'
          },
          {
            title: 'Payment Initiated',
            value: paymentSummary.initiated,
            description: 'Awaiting payment completion',
            icon: Clock3,
            color: 'orange'
          },
          {
            title: 'Total Paid Amount',
            value: formatCurrency(paymentSummary.totalPaidAmount),
            description: 'Sum of records marked Paid',
            icon: IndianRupee,
            color: 'purple'
          }
        ].map(item => {
          const Icon = item.icon
          return (
            <div className="stat-card" key={item.title}>
              <div className="stat-card-top">
                <span>{item.title}</span>
                <div className={`stat-icon ${item.color}`}>
                  <Icon size={21} />
                </div>
              </div>
              <h2 style={item.title === 'Total Paid Amount' ? { fontSize: '25px' } : {}}>
                {item.value}
              </h2>
              <span className="stat-description">{item.description}</span>
            </div>
          )
        })}
      </section>

      <section className="dashboard-panel">
        <div className="branch-panel-header">
          <div>
            <h3>Payment History</h3>
            <p>View payment details and access uploaded payment receipts.</p>
          </div>

          <div className="branch-actions">
            <div className="search-box">
              <Search size={17} />
              <input
                type="text"
                placeholder="Search payments..."
                value={paymentSearch}
                onChange={event => setPaymentSearch(event.target.value)}
              />
            </div>

            <button
              onClick={fetchPayments}
              title="Refresh payments"
              disabled={paymentsLoading}
              style={{
                border: '1px solid #dfe6ef',
                background: '#fff',
                borderRadius: '7px',
                padding: '9px',
                cursor: 'pointer',
                color: '#3972e8'
              }}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {message && <p style={messageStyle}>{message}</p>}

        {paymentsLoading ? (
          <div className="empty-state">Loading payment records...</div>
        ) : (
          <div className="table-container">
            <table className="branch-table">
              <thead>
                <tr>
                  <th>SUBMISSION</th>
                  <th>BRANCH</th>
                  <th>UTILITY</th>
                  <th>AMOUNT</th>
                  <th>STATUS</th>
                  <th>PAYMENT INITIATOR</th>
                  <th>TRANSACTION REFERENCE</th>
                  <th>INITIATED DATE</th>
                  <th>PAID DATE</th>
                  <th>PAYMENT RECEIPT</th>
                </tr>
              </thead>

              <tbody>
                {filteredPayments.map(payment => {
                  const isPaid = payment.status === 'Paid'
                  const isInitiated = payment.status === 'Payment Initiated'

                  return (
                    <tr key={payment.id}>
                      <td>
                        <strong>{payment.submission_code || `#${payment.submission_id}`}</strong>
                      </td>
                      <td>{payment.branch_name || '-'}</td>
                      <td>
                        <span style={{
                          display: 'inline-block',
                          padding: '5px 8px',
                          borderRadius: '6px',
                          background: payment.utility_type === 'Electricity'
                            ? '#fff5e8'
                            : '#eaf4ff',
                          color: payment.utility_type === 'Electricity'
                            ? '#b7791f'
                            : '#3972e8',
                          fontSize: '10px',
                          fontWeight: 700
                        }}>
                          {payment.utility_type || '-'}
                        </span>
                      </td>
                      <td><strong>{formatCurrency(payment.amount)}</strong></td>
                      <td>
                        <span style={{
                          display: 'inline-block',
                          padding: '6px 9px',
                          borderRadius: '20px',
                          fontSize: '10px',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          color: isPaid ? '#188653' : isInitiated ? '#b7791f' : '#64748b',
                          background: isPaid ? '#e8f7ef' : isInitiated ? '#fff4e5' : '#f1f5f9'
                        }}>
                          {payment.status || 'Unknown'}
                        </span>
                      </td>
                      <td>{payment.initiated_by || '-'}</td>
                      <td>
                        <span style={{
                          fontSize: '11px',
                          color: '#53647c',
                          wordBreak: 'break-word'
                        }}>
                          {payment.transaction_reference || 'Not entered'}
                        </span>
                      </td>
                      <td>{formatDate(payment.initiated_at)}</td>
                      <td>{formatDate(payment.paid_at)}</td>
                      <td>
                        {payment.receipt?.download_url ? (
                          <button
                            type="button"
                            disabled={downloadingReceiptId === payment.id}
                            onClick={() => handleDownloadReceipt(payment)}
                            style={{
                              ...actionButtonStyle,
                              background: '#eaf1ff',
                              color: '#2764e8',
                              opacity: downloadingReceiptId === payment.id ? 0.6 : 1,
                              cursor: downloadingReceiptId === payment.id ? 'not-allowed' : 'pointer',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            <Download size={14} />
                            {downloadingReceiptId === payment.id ? 'Downloading...' : 'Download'}
                          </button>
                        ) : (
                          <span style={{ fontSize: '10px', color: '#9aa5b5' }}>
                            Not uploaded
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            {filteredPayments.length === 0 && (
              <div className="empty-state">
                {paymentSearch
                  ? 'No matching payment records found.'
                  : 'No payment records are available yet.'}
              </div>
            )}
          </div>
        )}

        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '15px 2px 0',
          color: '#8794a7',
          fontSize: '11px'
        }}>
          <span>
            Showing {filteredPayments.length} of {payments.length} payment records
          </span>
          <span>Payment information is retrieved from the backend database.</span>
        </div>
      </section>

      <section style={{ ...cardStyle, marginTop: '20px' }}>
        <div className="panel-heading">
          <div>
            <h3>Payment Process Tracking</h3>
            <p>How payment records progress through the system.</p>
          </div>
          <Receipt size={22} color="#3972e8" />
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '15px',
          marginTop: '22px'
        }}>
          {[
            {
              title: 'Approved for Payment',
              description: 'Verifier approves the submitted utility bill.',
              icon: CheckCircle2,
              color: '#3972e8'
            },
            {
              title: 'Payment Initiated',
              description: 'Payment Initiator records the payment initiation.',
              icon: Clock3,
              color: '#b7791f'
            },
            {
              title: 'Receipt Uploaded',
              description: 'Payment receipt is uploaded and made accessible.',
              icon: FileText,
              color: '#7954c7'
            },
            {
              title: 'Paid',
              description: 'Payment is marked completed with its reference.',
              icon: CreditCard,
              color: '#188653'
            }
          ].map((step, index) => {
            const Icon = step.icon
            return (
              <div
                key={step.title}
                style={{
                  padding: '17px',
                  border: '1px solid #e9edf3',
                  borderRadius: '9px',
                  background: '#fbfcfe'
                }}
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  marginBottom: '10px'
                }}>
                  <Icon size={19} color={step.color} />
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    color: '#263b58'
                  }}>
                    {index + 1}. {step.title}
                  </span>
                </div>
                <p style={{
                  margin: 0,
                  fontSize: '11px',
                  lineHeight: 1.7,
                  color: '#718096'
                }}>
                  {step.description}
                </p>
              </div>
            )
          })}
        </div>

        <p style={{
          marginTop: '18px',
          fontSize: '11px',
          lineHeight: 1.7,
          color: '#718096'
        }}>
          <strong>Receipt access:</strong> Uploaded receipts are available
          to authorized Admin and assigned Branch Accountant accounts
          through the application. This screen does not send email notifications.
        </p>
      </section>
    </>
  )

  // ==========================================
  // SETTINGS
  // ==========================================

  const renderSettings = () => (
    <>
      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h3>Administrator Settings</h3>
            <p>Manage your administrator account and security.</p>
          </div>
          <Settings size={21} color="#3972e8" />
        </div>

        <div style={{
          marginTop: '25px',
          color: '#718096',
          fontSize: '12px',
          lineHeight: 1.8
        }}>
          <p><strong>System:</strong> MS UTILITIES Track</p>
          <p><strong>Access level:</strong> Administrator</p>
          <p><strong>Workspace:</strong> Branch and Meter Management</p>
          <p><strong>Administrator:</strong> {adminUser.full_name || 'System Admin'}</p>
          <p><strong>Email:</strong> {adminUser.email || 'Not available'}</p>
          <p><strong>Database:</strong> Connected through FastAPI</p>
        </div>
      </section>

      <ChangePassword />
    </>
  )

  // ==========================================
  // MAIN DASHBOARD
  // ==========================================

  return (
    <div className="admin-dashboard">
      <aside className={`admin-sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <Landmark size={25} />
          </div>

          <div>
            <h2>MS UTILITIES</h2>
            <span>TRACK MANAGEMENT</span>
          </div>

          <button
            className="close-sidebar"
            onClick={() => setMenuOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-section-label">ADMIN WORKSPACE</div>

        <nav className="sidebar-navigation">
          {navigation.map(item => {
            const Icon = item.icon

            return (
              <button
                key={item.name}
                className={`nav-item ${activeTab === item.name ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.name)
                  setMessage('')
                  setMenuOpen(false)
                }}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="admin-profile">
            <div className="profile-avatar">
              {(adminUser.full_name || 'A').charAt(0).toUpperCase()}
            </div>

            <div>
              <strong>{adminUser.full_name || 'System Admin'}</strong>
              <span>Administrator</span>
            </div>

            <ChevronDown size={17} />
          </div>

          <button
            className="nav-item"
            onClick={() => setActiveTab('Settings')}
          >
            <Settings size={19} />
            Settings
          </button>

          <button className="nav-item logout-item" onClick={handleSignOut}>
            <LogOut size={19} />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-header">
          <div className="header-left">
            <button
              className="mobile-menu"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Menu size={22} />
            </button>

            <div>
              <span className="header-eyebrow">
                ADMINISTRATION / {activeTab.toUpperCase()}
              </span>
              <h1>{activeTab}</h1>
            </div>
          </div>

          <div className="header-right">
            <div className="header-date">
              <MapPin size={17} />
              <span>MS UTILITIES Track</span>
            </div>

            <button className="notification-button">
              <Bell size={20} />
            </button>

            <div className="header-avatar">
              {(adminUser.full_name || 'A').charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="dashboard-content">
          {message &&
            activeTab !== 'Branch & Meter Setup' &&
            activeTab !== 'Branch Directory' &&
            activeTab !== 'User Management' &&
            activeTab !== 'Payment Tracking' && (
              <p style={messageStyle}>{message}</p>
            )}

          {loading && activeTab === 'Overview' && (
            <p style={{
              color: '#718096',
              fontSize: '12px',
              marginBottom: '15px'
            }}>
              Loading branch information...
            </p>
          )}

          {activeTab === 'Overview' && renderOverview()}
          {activeTab === 'Branch & Meter Setup' && renderRegistration()}
          {activeTab === 'Branch Directory' && renderDirectory()}
          {activeTab === 'User Management' && renderUserManagement()}
            {activeTab === 'User Management' && renderPasswordReset()}
          {activeTab === 'Payment Tracking' && renderPaymentTracking()}
          {activeTab === 'Overall Report' && <OverallReport />}
{activeTab === 'Settings' && renderSettings()}

          <footer className="dashboard-footer">
            <span>(c) 2026 MS UTILITIES Track</span>
            <span>Centralized Utility Management System</span>
          </footer>
        </div>
      </main>
    </div>
  )
}

export default AdminDashboard

