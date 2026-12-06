import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from './Toast'
import './Footer.css'

const Footer = () => {
  const toast = useToast()
  const [alertEmail, setAlertEmail] = useState('')
  const [infoModal, setInfoModal] = useState(null)

  const handleSubscribe = (e) => {
    e.preventDefault()
    if (!alertEmail.trim() || !/\S+@\S+\.\S+/.test(alertEmail)) {
      toast.show({ type: 'error', title: 'Invalid Email', message: 'Please enter a valid email address for scheme deadline alerts.' })
      return
    }
    const existing = JSON.parse(localStorage.getItem('ns_alert_subscribers') || '[]')
    if (!existing.includes(alertEmail.trim())) {
      existing.push(alertEmail.trim())
      localStorage.setItem('ns_alert_subscribers', JSON.stringify(existing))
    }
    setAlertEmail('')
    toast.show({ type: 'success', title: 'Subscribed! 🔔', message: 'You will receive deadline reminders for verified government schemes.' })
  }

  const links = {
    Platform: [
      { label: 'How It Works', path: '/#how-it-works' },
      { label: 'Browse Schemes', path: '/schemes' },
      { label: 'Get Recommendations', path: '/profile-setup' },
      { label: 'Track Application', path: '/applications' },
      { label: 'Feedback', path: '/feedback' },
    ],
    Categories: [
      { label: 'Education', path: '/schemes' },
      { label: 'Healthcare', path: '/schemes' },
      { label: 'Agriculture', path: '/schemes' },
      { label: 'Housing', path: '/schemes' },
      { label: 'Women Empowerment', path: '/schemes' },
    ],
    States: [
      { label: 'Karnataka', path: '/schemes' },
      { label: 'Tamil Nadu', path: '/schemes' },
      { label: 'Andhra Pradesh', path: '/schemes' },
      { label: 'Telangana', path: '/schemes' },
      { label: 'Kerala', path: '/schemes' },
    ],
    Company: [
      { label: 'About Us', path: '/#about' },
      { label: 'Feedback', path: '/feedback' },
      { label: 'Saved Schemes', path: '/saved' },
      { label: 'Notifications', path: '/notifications' },
      { label: 'Contact Us', path: '/feedback' },
    ],
  }

  return (
    <footer className="footer" id="about">
      {/* Top Wave */}
      <div className="footer__wave">
        <svg viewBox="0 0 1440 80" preserveAspectRatio="none">
          <path d="M0,40 C360,80 720,0 1080,40 C1260,60 1380,50 1440,40 L1440,80 L0,80 Z" fill="#071d47"/>
        </svg>
      </div>

      <div className="footer__main">
        <div className="container">
          <div className="footer__grid">
            {/* Brand Column */}
            <div className="footer__brand">
              <div className="footer__logo">
                <div className="footer__logo-icon">
                  <svg viewBox="0 0 40 40" fill="none">
                    <circle cx="20" cy="20" r="20" fill="url(#fLogoGrad)" />
                    <path d="M20 8L12 14v6l8 6 8-6v-6L20 8z" fill="white" opacity="0.9"/>
                    <path d="M12 20v8l8 4 8-4v-8l-8 6-8-6z" fill="white" opacity="0.6"/>
                    <defs>
                      <linearGradient id="fLogoGrad" x1="0" y1="0" x2="40" y2="40">
                        <stop offset="0%" stopColor="#FF6B00"/>
                        <stop offset="100%" stopColor="#FF8C38"/>
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
                <div className="footer__logo-text">
                  <span>Namma</span><span className="footer__logo-accent">Seva</span>
                </div>
              </div>
              <p className="footer__tagline">
                Bridging citizens with government schemes through intelligent personalization. 
                Your welfare is our mission.
              </p>

              {/* Newsletter */}
              <div className="footer__newsletter">
                <div className="footer__newsletter-label">Get scheme alerts</div>
                <form className="footer__newsletter-form" onSubmit={handleSubscribe}>
                  <input
                    type="email"
                    placeholder="Your email address"
                    className="footer__newsletter-input"
                    id="footer-email-input"
                    value={alertEmail}
                    onChange={(e) => setAlertEmail(e.target.value)}
                  />
                  <button type="submit" className="footer__newsletter-btn" id="footer-subscribe-btn">
                    Subscribe
                  </button>
                </form>
              </div>

              {/* Social */}
              <div className="footer__socials">
                {[
                  { icon: '𝕏', label: 'Twitter' },
                  { icon: 'in', label: 'LinkedIn' },
                  { icon: 'f', label: 'Facebook' },
                  { icon: '▶', label: 'YouTube' },
                ].map((social, i) => (
                  <a key={i} href="#" className="footer__social-btn" aria-label={social.label}>
                    {social.icon}
                  </a>
                ))}
              </div>
            </div>

            {/* Link Columns */}
            {Object.entries(links).map(([category, items]) => (
              <div key={category} className="footer__links-col">
                <h4 className="footer__col-title">{category}</h4>
                <ul className="footer__links">
                  {items.map((item) => (
                    <li key={item.label}>
                      <Link to={item.path} className="footer__link">{item.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* Divider */}
          <div className="footer__divider" />

          {/* Bottom Bar */}
          <div className="footer__bottom">
            <div className="footer__bottom-left">
              <span>© {new Date().getFullYear()} NammaSeva. Made with ❤️ in Karnataka, India</span>
            </div>
            <div className="footer__bottom-badges">
              <div className="footer__badge-item">🇮🇳 Government Data Source</div>
              <div className="footer__badge-item">🔒 Secure & Private</div>
              <div className="footer__badge-item">♿ Accessible</div>
            </div>
            <div className="footer__bottom-links">
              <a href="#privacy" onClick={(e) => { e.preventDefault(); setInfoModal({ title: 'Privacy Policy', body: 'NammaSeva collects only basic socio-economic profile criteria (state, income tier, occupation, caste) strictly for calculating scheme eligibility. We never collect Aadhaar biometrics, bank passwords, or sell citizen data.' }) }}>Privacy Policy</a>
              <a href="#terms" onClick={(e) => { e.preventDefault(); setInfoModal({ title: 'Terms of Service', body: 'NammaSeva is an advisory decision-support platform. All official applications and financial disbursements occur solely on verified Government of India and State Government portals.' }) }}>Terms of Service</a>
              <a href="#accessibility" onClick={(e) => { e.preventDefault(); setInfoModal({ title: 'Accessibility Statement', body: 'NammaSeva supports English, Kannada (ಕನ್ನಡ), Telugu (తెలుగు), and Tamil (தமிழ்) along with integrated Web Speech Audio Synthesis and printable Gram One / CSC Kiosk Verification Slips.' }) }}>Accessibility</a>
            </div>
          </div>
        </div>
      </div>

      {infoModal && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => setInfoModal(null)}
        >
          <div
            style={{ background: 'white', color: '#0f172a', borderRadius: 16, padding: 24, maxWidth: 460, width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.25)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 10px', fontSize: 18, color: '#0B2D6B' }}>{infoModal.title}</h3>
            <p style={{ margin: '0 0 18px', fontSize: 14, lineHeight: 1.6, color: '#475569' }}>{infoModal.body}</p>
            <button
              type="button"
              onClick={() => setInfoModal(null)}
              style={{ background: '#0B2D6B', color: 'white', border: 'none', padding: '9px 18px', borderRadius: 8, fontWeight: 600, cursor: 'pointer' }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </footer>
  )
}

export default Footer
