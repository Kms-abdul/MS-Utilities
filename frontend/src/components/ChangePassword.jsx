import { useState } from 'react'
import {
  LockKeyhole,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  LoaderCircle
} from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`

export default function ChangePassword() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setMessage('')

    if (!currentPassword || !newPassword || !confirmPassword) {
      setMessage('Please complete all three password fields.')
      setMessageType('error')
      return
    }

    if (newPassword.length < 8) {
      setMessage('Your new password must contain at least 8 characters.')
      setMessageType('error')
      return
    }

    if (newPassword === currentPassword) {
      setMessage('Your new password must be different from your current password.')
      setMessageType('error')
      return
    }

    if (newPassword !== confirmPassword) {
      setMessage('Your new password and confirmation do not match.')
      setMessageType('error')
      return
    }

    const token = sessionStorage.getItem('ms_utilities_token')

    if (!token) {
      setMessage('Your login session was not found. Please sign in again.')
      setMessageType('error')
      return
    }

    setLoading(true)

    try {
      const response = await fetch(
        `${API_BASE}/api/auth/change-password`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword
          })
        }
      )

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          data?.detail ||
          data?.message ||
          `Unable to change password (${response.status}).`
        )
      }

      setMessage(data?.message || 'Your password has been changed successfully.')
      setMessageType('success')

      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setShowCurrent(false)
      setShowNew(false)
      setShowConfirm(false)
    } catch (error) {
      setMessage(error.message || 'Something went wrong. Please try again.')
      setMessageType('error')
    } finally {
      setLoading(false)
    }
  }

  const fieldStyle = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '13px 43px 13px 13px',
    border: '1px solid #dfe6ef',
    borderRadius: '8px',
    outline: 'none',
    fontSize: '13px',
    color: '#263b58',
    background: '#fff'
  }

  const labelStyle = {
    display: 'block',
    fontSize: '12px',
    fontWeight: 700,
    color: '#53647c',
    marginBottom: '8px'
  }

  const renderPasswordField = (
    label,
    value,
    setValue,
    visible,
    setVisible,
    placeholder
  ) => (
    <div>
      <label style={labelStyle}>{label}</label>

      <div style={{ position: 'relative' }}>
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={event => setValue(event.target.value)}
          placeholder={placeholder}
          autoComplete="new-password"
          maxLength={128}
          required
          style={fieldStyle}
        />

        <button
          type="button"
          onClick={() => setVisible(previous => !previous)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          style={{
            position: 'absolute',
            right: '12px',
            top: '50%',
            transform: 'translateY(-50%)',
            border: 0,
            background: 'transparent',
            color: '#8290a3',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center'
          }}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  )

  return (
    <section style={{
      background: '#fff',
      border: '1px solid #e9edf3',
      borderRadius: '12px',
      padding: '24px',
      boxShadow: '0 2px 8px #1a315205',
      marginTop: '22px',
      maxWidth: '760px'
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '13px',
        marginBottom: '10px'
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
          <LockKeyhole size={22} />
        </div>

        <div>
          <h3 style={{
            margin: 0,
            fontSize: '16px',
            color: '#263b58'
          }}>
            Change Password
          </h3>
          <p style={{
            margin: '5px 0 0',
            fontSize: '11px',
            color: '#8290a3'
          }}>
            Update your account password securely.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr',
          gap: '19px',
          marginTop: '25px'
        }}>
          {renderPasswordField(
            'Current Password',
            currentPassword,
            setCurrentPassword,
            showCurrent,
            setShowCurrent,
            'Enter your current password'
          )}

          {renderPasswordField(
            'New Password',
            newPassword,
            setNewPassword,
            showNew,
            setShowNew,
            'Enter your new password'
          )}

          {renderPasswordField(
            'Confirm New Password',
            confirmPassword,
            setConfirmPassword,
            showConfirm,
            setShowConfirm,
            'Re-enter your new password'
          )}
        </div>

        <p style={{
          fontSize: '11px',
          color: '#8290a3',
          marginTop: '13px',
          lineHeight: 1.6
        }}>
          Your new password must contain at least 8 characters and must
          be different from your current password.
        </p>

        {message && (
          <div style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '9px',
            padding: '12px 14px',
            borderRadius: '8px',
            marginTop: '17px',
            background: messageType === 'error' ? '#fff0f0' : '#eaf8f0',
            color: messageType === 'error' ? '#bd4141' : '#188653',
            fontSize: '12px',
            lineHeight: 1.6
          }}>
            {messageType === 'error'
              ? <AlertCircle size={17} />
              : <CheckCircle2 size={17} />}
            <span>{message}</span>
          </div>
        )}

        <div style={{
          borderTop: '1px solid #edf0f5',
          paddingTop: '19px',
          marginTop: '22px'
        }}>
          <button
            type="submit"
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '9px',
              padding: '12px 20px',
              border: 0,
              borderRadius: '8px',
              background: loading ? '#8ba8e9' : '#2764e8',
              color: '#fff',
              fontSize: '12px',
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer'
            }}
          >
            {loading
              ? <LoaderCircle size={16} />
              : <LockKeyhole size={16} />}
            {loading ? 'Updating Password...' : 'Update Password'}
          </button>
        </div>
      </form>
    </section>
  )
}
