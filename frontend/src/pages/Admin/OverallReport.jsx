
import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, RefreshCw, Download, AlertCircle } from 'lucide-react'
import './OverallReport.css'

const API_BASE = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`

const MONTHS = [
  'January', 'February', 'March', 'April',
  'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'
]

function monthNumber(value) {
  if (value === null || value === undefined || value === '') return 0

  const number = Number(value)
  if (Number.isInteger(number) && number >= 1 && number <= 12) return number

  return MONTHS.findIndex(
    month => month.toLowerCase() === String(value).trim().toLowerCase()
  ) + 1
}

function monthName(value) {
  const number = monthNumber(value)
  return number ? MONTHS[number - 1] : String(value || '')
}

function formatAmount(value) {
  return Number(value || 0).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  })
}

export default function OverallReport() {
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [branchId, setBranchId] = useState('')
  const [year, setYear] = useState('')
  const [month, setMonth] = useState('')
  const [showReport, setShowReport] = useState(false)

  const fetchReport = useCallback(async () => {
    try {
      setLoading(true)
      setError('')

      const token = sessionStorage.getItem('ms_utilities_token')

      if (!token) {
        throw new Error('Login session not found. Please sign in again.')
      }

      const response = await fetch(`${API_BASE}/api/reports/overall`, {
        headers: { Authorization: `Bearer ${token}` }
      })

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(data?.detail || 'Unable to load report data.')
      }

      setReport(data)
    } catch (err) {
      setError(err.message || 'Unable to load report data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchReport()
  }, [fetchReport])

  const branches = report?.branches || []
  const allRecords = report?.submissions || []

  const branchRecords = useMemo(() => {
    return allRecords.filter(item =>
      String(item.submission?.branch_id) === String(branchId)
    )
  }, [allRecords, branchId])

  const availableYears = useMemo(() => {
    return [...new Set(
      branchRecords
        .map(item => Number(item.submission?.year))
        .filter(value => Number.isInteger(value) && value > 0)
    )].sort((a, b) => b - a)
  }, [branchRecords])

  const availableMonths = useMemo(() => {
    return [...new Set(
      branchRecords
        .filter(item => Number(item.submission?.year) === Number(year))
        .map(item => monthNumber(item.submission?.month))
        .filter(value => value >= 1 && value <= 12)
    )].sort((a, b) => a - b)
  }, [branchRecords, year])

  const selectedBranch = branches.find(
    branch => String(branch.branch_id) === String(branchId)
  )

  const filteredRecords = useMemo(() => {
    if (!showReport) return []

    return branchRecords
      .filter(item => {
        const submission = item.submission || {}

        return (
          Number(submission.year) === Number(year) &&
          monthNumber(submission.month) === Number(month)
        )
      })
      .sort((a, b) => {
        const first = new Date(a.submission?.submitted_at || 0).getTime()
        const second = new Date(b.submission?.submitted_at || 0).getTime()
        return first - second
      })
  }, [branchRecords, year, month, showReport])

  const handleBranchChange = value => {
    setBranchId(value)
    setYear('')
    setMonth('')
    setShowReport(false)
  }

  const handleYearChange = value => {
    setYear(value)
    setMonth('')
    setShowReport(false)
  }

  const handleMonthChange = value => {
    setMonth(value)
    setShowReport(false)
  }

  const handleGenerate = () => {
    if (!branchId || !year || !month) return
    setShowReport(true)
  }

  if (loading) {
    return (
      <div className="overall-report-page">
        <div className="simple-report-message">
          <RefreshCw size={23} className="simple-report-spin" />
          <p>Loading report information...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="overall-report-page">
        <div className="simple-report-message simple-report-error">
          <AlertCircle size={25} />
          <p>{error}</p>
          <button onClick={fetchReport}>Try Again</button>
        </div>
      </div>
    )
  }

  return (
    <section className="overall-report-page simple-report-page">

      <div className="simple-report-heading">
        <div>
          <span>ADMINISTRATION / REPORTS</span>
          <h2>Get Report</h2>
          <p>Select a branch and reporting period to view its utility readings.</p>
        </div>
      </div>

      <div className="simple-report-filters">
        <label>
          <span>Branch</span>
          <select
            value={branchId}
            onChange={event => handleBranchChange(event.target.value)}
          >
            <option value="">Select Branch</option>
            {branches.map(branch => (
              <option key={branch.branch_id} value={branch.branch_id}>
                {branch.branch_name}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Month</span>
          <select
            value={month}
            onChange={event => handleMonthChange(event.target.value)}
            disabled={!branchId || !year}
          >
            <option value="">Select Month</option>
            {availableMonths.map(value => (
              <option key={value} value={value}>
                {MONTHS[value - 1]}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Year</span>
          <select
            value={year}
            onChange={event => handleYearChange(event.target.value)}
            disabled={!branchId}
          >
            <option value="">Select Year</option>
            {availableYears.map(value => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="simple-report-get-button"
          onClick={handleGenerate}
          disabled={!branchId || !year || !month}
        >
          <FileText size={17} />
          Get Report
        </button>
      </div>

      {showReport && (
        <div className="simple-report-results">

          <div className="simple-report-result-heading">
            <div>
              <span>GENERATED REPORT</span>
              <h3>{selectedBranch?.branch_name}</h3>
              <p>{monthName(month)} {year}</p>
            </div>

            <button
              type="button"
              className="simple-report-print-button no-print"
              onClick={() => window.print()}
            >
              <Download size={16} />
              Export PDF
            </button>
          </div>

          <div className="simple-report-table-wrapper">
            <table className="simple-report-table">
              <thead>
                <tr>
                  <th>S. No.</th>
                  <th>Meter Number</th>
                  <th>Previous Reading</th>
                  <th>Present Reading</th>
                  <th>Amount</th>
                </tr>
              </thead>

              <tbody>
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="simple-report-empty">
                      No records found for the selected branch and period.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((item, index) => {
                    const submission = item.submission || {}

                    return (
                      <tr key={submission.id || index}>
                        <td>{index + 1}</td>
                        <td>{submission.meter_number || '?'}</td>
                        <td>{submission.previous_reading ?? '?'}</td>
                        <td>{submission.current_reading ?? '?'}</td>
                        <td className="simple-report-amount">
                          {formatAmount(submission.amount)}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="simple-report-record-count">
            Total records: {filteredRecords.length}
          </div>

        </div>
      )}
    </section>
  )
}
