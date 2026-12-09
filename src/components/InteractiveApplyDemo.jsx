import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { saveApplication } from '../utils/userStore'
import './InteractiveApplyDemo.css'

const InteractiveApplyDemo = ({ scheme, profile, user, onSuccess, onClose }) => {
  const navigate = useNavigate()
  const portalUrl = scheme.directApplyUrl || scheme.officialUrl

  const [form, setForm] = useState({
    fullName: profile?.fullName || user?.name || '',
    mobile: user?.phone || '',
    state: profile?.state || 'Karnataka',
    district: profile?.district || '',
    caste: profile?.caste || 'General',
    income: profile?.income || 'Below ₹1 Lakh per year',
  })

  const [confirmedDocs, setConfirmedDocs] = useState(() => {
    const map = {}
    ;(scheme.documents || []).forEach(d => {
      if (d.required) map[d.id] = true
    })
    return map
  })

  const [consent, setConsent] = useState(true)
  const [submittedRef, setSubmittedRef] = useState(null)

  const requiredDocs = (scheme.documents || []).filter(d => d.required)
  const allReqChecked = requiredDocs.every(d => confirmedDocs[d.id])
  const canSubmit = form.fullName.trim().length >= 2 && allReqChecked && consent

  const handleToggleDoc = (id) => {
    setConfirmedDocs(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const handleSubmitDemo = (e) => {
    e.preventDefault()
    if (!canSubmit) return
    const refNo = `NS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
    saveApplication({
      schemeId: scheme.id,
      schemeName: scheme.name,
      category: scheme.category,
      categoryColor: scheme.categoryColor,
      referenceNo: refNo,
      status: 'pending',
      notes: `Pre-filled via NammaSeva Guided Demo (${form.district ? form.district + ', ' : ''}${form.state})`,
    })
    setSubmittedRef(refNo)
    if (onSuccess) onSuccess(refNo)
  }

  return (
    <div className="iad-overlay" onClick={onClose}>
      <div className="iad-modal" onClick={(e) => e.stopPropagation()}>
        <div className="iad-header">
          <div>
            <h3>Guided Application Form — {scheme.shortName}</h3>
            <p>Pre-filled Citizen Application Simulator & Reference Generator</p>
          </div>
          <button type="button" className="iad-close" onClick={onClose}>✕</button>
        </div>

        <div className="iad-body">
          {!submittedRef ? (
            <form onSubmit={handleSubmitDemo} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="iad-notice">
                ℹ️ Official government portals legally require live UIDAI Aadhaar OTP / biometric verification at final submission. Use this guided form to preview pre-filled submission and log a tracked application receipt.
              </div>

              <div className="iad-grid">
                <div className="iad-field">
                  <label>Applicant Full Name *</label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Enter full name"
                  />
                </div>
                <div className="iad-field">
                  <label>Mobile Number (Aadhaar-linked)</label>
                  <input
                    type="text"
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    placeholder="10-digit mobile number"
                  />
                </div>
                <div className="iad-field">
                  <label>State</label>
                  <input
                    type="text"
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                  />
                </div>
                <div className="iad-field">
                  <label>District</label>
                  <input
                    type="text"
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    placeholder="e.g. Bengaluru Urban"
                  />
                </div>
                <div className="iad-field">
                  <label>Category / Caste</label>
                  <input
                    type="text"
                    value={form.caste}
                    onChange={(e) => setForm({ ...form, caste: e.target.value })}
                  />
                </div>
                <div className="iad-field">
                  <label>Annual Income Tier</label>
                  <input
                    type="text"
                    value={form.income}
                    onChange={(e) => setForm({ ...form, income: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <div className="iad-docs-title">Required Document Readiness Confirmation</div>
                <div className="iad-docs">
                  {(scheme.documents || []).map(doc => (
                    <label
                      key={doc.id}
                      className={`iad-doc-row ${confirmedDocs[doc.id] ? 'iad-doc-row--checked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(confirmedDocs[doc.id])}
                        onChange={() => handleToggleDoc(doc.id)}
                      />
                      <span style={{ flex: 1 }}>{doc.label}</span>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: doc.required ? '#b91c1c' : '#64748b' }}>
                        {doc.required ? 'REQUIRED' : 'OPTIONAL'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <label className="iad-consent">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                <span>
                  I confirm that the above citizen details match my original documents and understand final disbursement occurs only via the verified official portal.
                </span>
              </label>

              <div className="iad-actions">
                <button type="button" className="iad-btn-cancel" onClick={onClose}>Cancel</button>
                <button type="submit" className="iad-btn-submit" disabled={!canSubmit}>
                  Submit Guided Application →
                </button>
              </div>
            </form>
          ) : (
            <div className="iad-receipt">
              <div className="iad-receipt__icon">✅</div>
              <h3 style={{ margin: '0 0 6px', color: '#15803d' }}>Guided Application Logged!</h3>
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155' }}>
                Your pre-filled application for <strong>{scheme.name}</strong> has been saved to your tracker.
              </p>
              <div className="iad-receipt__ref">{submittedRef}</div>
              <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>
                To complete official Aadhaar OTP verification, launch the live government portal below:
              </p>
              <div className="iad-receipt__actions">
                <button
                  type="button"
                  className="iad-receipt__btn-primary"
                  onClick={() => { onClose(); navigate('/applications') }}
                >
                  Open My Applications Tracker →
                </button>
                <a
                  href={portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="iad-receipt__btn-govt"
                >
                  Open Live Govt. Portal ↗
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default InteractiveApplyDemo
