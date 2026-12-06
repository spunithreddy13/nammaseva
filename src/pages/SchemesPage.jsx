import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { SCHEMES, countByType } from '../data/schemes'
import { getProfile, calculateMatch, isSchemesSaved, saveScheme, removeSavedScheme } from '../utils/userStore'
import useTranslation from '../hooks/useTranslation'
import useVoiceReader from '../hooks/useVoiceReader'
import './SchemesPage.css'

const CATEGORIES = [
  'All',
  'Education',
  'Agriculture',
  'Healthcare',
  'Women Empowerment',
  'Business',
  'Housing',
  'Food Security',
]

const GOV_TYPES = [
  { id: 'All', label: 'All Sources' },
  { id: 'Central', label: '🇮🇳 Central Govt.' },
  { id: 'State', label: '🏛️ State Govt.' },
  { id: 'Private & NGO', label: '🏢 Private & NGO' },
]

const SchemesPage = () => {
  const navigate = useNavigate()
  const { t, lang } = useTranslation()
  const { speak, isSpeaking, activeSpeechId } = useVoiceReader()

  const profile = getProfile()
  const counts = countByType()

  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('All')
  const [activeGov, setActiveGov] = useState('All')
  const [, setRefresh] = useState(0)

  const filteredSchemes = useMemo(() => {
    return SCHEMES.map(s => ({
      ...s,
      matchScore: profile ? calculateMatch(s.id, profile) : null,
    }))
      .filter(s => {
        if (activeCategory !== 'All' && s.category !== activeCategory) return false
        if (activeGov === 'Central' && s.gov !== 'Central') return false
        if (activeGov === 'State' && s.gov !== 'State') return false
        if (activeGov === 'Private & NGO' && s.type !== 'private' && s.type !== 'ngo') return false
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase()
          return (
            s.name.toLowerCase().includes(q) ||
            s.description.toLowerCase().includes(q) ||
            s.category.toLowerCase().includes(q) ||
            s.tags.some(tag => tag.toLowerCase().includes(q))
          )
        }
        return true
      })
      .sort((a, b) => {
        if (profile && a.matchScore !== null && b.matchScore !== null) {
          return b.matchScore - a.matchScore
        }
        return a.id - b.id
      })
  }, [activeCategory, activeGov, searchQuery, profile])

  const handleToggleSave = (e, scheme) => {
    e.stopPropagation()
    if (isSchemesSaved(scheme.id)) {
      removeSavedScheme(scheme.id)
    } else {
      saveScheme({
        id: scheme.id,
        name: scheme.name,
        category: scheme.category,
        categoryColor: scheme.categoryColor,
        type: scheme.type === 'private' ? 'Private' : scheme.type === 'ngo' ? 'NGO' : 'Government',
        matchScore: scheme.matchScore || 0,
        deadline: scheme.deadlineDays ? `${scheme.deadlineDays} Days left` : 'Ongoing',
        description: scheme.description,
        state: scheme.gov || 'Central',
      })
    }
    setRefresh(r => r + 1)
  }

  const handleSpeak = (e, scheme) => {
    e.stopPropagation()
    let text = `${scheme.name}. ${scheme.category}. Benefit: ${scheme.benefit}. ${scheme.description}`
    if (lang === 'kn') {
      text = `${scheme.name}. ವರ್ಗ: ${scheme.category}. ಪ್ರಯೋಜನ: ${scheme.benefit}. ವಿವರಣೆ: ${scheme.description}`
    } else if (lang === 'te') {
      text = `${scheme.name}. వర్గం: ${scheme.category}. ప్రయోజనం: ${scheme.benefit}. వివరణ: ${scheme.description}`
    } else if (lang === 'ta') {
      text = `${scheme.name}. பிரிவு: ${scheme.category}. நன்மை: ${scheme.benefit}. விளக்கம்: ${scheme.description}`
    }
    speak(text, lang, scheme.id)
  }

  return (
    <div className="sp-page">
      <Navbar />

      <main className="sp-main">
        {/* Top Hero Banner */}
        <section className="sp-banner">
          <div className="sp-banner__content">
            <span className="sp-banner__badge">🇮🇳 {SCHEMES.length} Verified Schemes • Zero Sign-Up Required</span>
            <h1 className="sp-banner__title">Explore All Welfare & Scholarship Schemes</h1>
            <p className="sp-banner__subtitle">
              Browse Central Government, Karnataka State, Private CSR & NGO schemes with direct official application links, audio support, and Gram One document checklists.
            </p>
            <div className="sp-banner__stats">
              <span>🏛️ <strong>{counts.govt}</strong> Government</span>
              <span>🏦 <strong>{counts.private}</strong> Private</span>
              <span>🌱 <strong>{counts.ngo}</strong> NGO / CSR</span>
            </div>
          </div>

          {!profile && (
            <div className="sp-banner__cta-box">
              <h3>Want Personalized Match Scores?</h3>
              <p>Enter your age, income, and occupation in 60 seconds to filter schemes you legally qualify for.</p>
              <button className="sp-banner__cta-btn" onClick={() => navigate('/profile-setup')}>
                Check My Eligibility →
              </button>
            </div>
          )}
        </section>

        {/* Search & Filters */}
        <section className="sp-controls">
          <div className="sp-search-row">
            <div className="sp-search-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder={t('searchPlaceholder') || 'Search schemes, scholarships, farmer, housing...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button className="sp-search-clear" onClick={() => setSearchQuery('')}>✕</button>
              )}
            </div>

            <div className="sp-gov-pills">
              {GOV_TYPES.map(g => (
                <button
                  key={g.id}
                  className={`sp-gov-pill ${activeGov === g.id ? 'sp-gov-pill--active' : ''}`}
                  onClick={() => setActiveGov(g.id)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sp-cat-pills">
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                className={`sp-cat-pill ${activeCategory === cat ? 'sp-cat-pill--active' : ''}`}
                onClick={() => setActiveCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="sp-results-meta">
            <span>Showing <strong>{filteredSchemes.length}</strong> of {SCHEMES.length} verified schemes</span>
            {(activeCategory !== 'All' || activeGov !== 'All' || searchQuery) && (
              <button
                className="sp-reset-btn"
                onClick={() => {
                  setActiveCategory('All')
                  setActiveGov('All')
                  setSearchQuery('')
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        </section>

        {/* Schemes Grid */}
        {filteredSchemes.length > 0 ? (
          <div className="sp-grid">
            {filteredSchemes.map(scheme => {
              const saved = isSchemesSaved(scheme.id)
              const speakingThis = isSpeaking && activeSpeechId === scheme.id
              const matchColor =
                scheme.matchScore >= 75 ? '#16a34a' : scheme.matchScore >= 50 ? '#ea580c' : '#64748b'

              return (
                <div key={scheme.id} className="sp-card" onClick={() => navigate(`/scheme/${scheme.id}`)}>
                  <div className="sp-card__top">
                    <span className="sp-card__gov">
                      {scheme.govLogo} {scheme.gov === 'Private' || scheme.gov === 'NGO' ? scheme.orgName : `${scheme.gov} Govt.`}
                    </span>
                    {profile && scheme.matchScore !== null && (
                      <span className="sp-card__match" style={{ color: matchColor, background: `${matchColor}15` }}>
                        {scheme.matchScore}% Match
                      </span>
                    )}
                  </div>

                  <span
                    className="sp-card__cat"
                    style={{ color: scheme.categoryColor, background: `${scheme.categoryColor}15` }}
                  >
                    {scheme.categoryIcon} {scheme.category}
                  </span>

                  <h3 className="sp-card__name">{scheme.name}</h3>
                  <p className="sp-card__desc">{scheme.description}</p>

                  <div className="sp-card__benefit">
                    <strong>{scheme.benefit}</strong>
                    <span>{scheme.benefitType}</span>
                  </div>

                  <div className="sp-card__actions">
                    <button
                      type="button"
                      className="sp-card__btn-primary"
                      onClick={(e) => {
                        e.stopPropagation()
                        navigate(`/scheme/${scheme.id}?tab=apply`)
                      }}
                    >
                      View & Apply →
                    </button>
                    <button
                      type="button"
                      className={`sp-card__icon-btn ${speakingThis ? 'sp-card__icon-btn--speaking' : ''}`}
                      onClick={(e) => handleSpeak(e, scheme)}
                      title={speakingThis ? t('stopListening') : t('listenScheme')}
                    >
                      {speakingThis ? '⏹️' : '🔊'}
                    </button>
                    <button
                      type="button"
                      className={`sp-card__icon-btn ${saved ? 'sp-card__icon-btn--saved' : ''}`}
                      onClick={(e) => handleToggleSave(e, scheme)}
                      title={saved ? 'Remove bookmark' : 'Save scheme'}
                    >
                      {saved ? '🔖' : '🏷️'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="sp-empty">
            <div className="sp-empty__icon">🔍</div>
            <h3>No schemes matched your filters</h3>
            <p>Try clearing your search query or selecting "All" categories.</p>
            <button
              className="sp-empty__btn"
              onClick={() => {
                setActiveCategory('All')
                setActiveGov('All')
                setSearchQuery('')
              }}
            >
              Show All {SCHEMES.length} Schemes
            </button>
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}

export default SchemesPage
