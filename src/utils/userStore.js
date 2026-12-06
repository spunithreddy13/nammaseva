/* ─────────────────────────────────────────────
   NammaSeva – Dual-Layer Storage Architecture
   1. Cloud Layer: Supabase (PostgreSQL Cloud DB)
   2. Offline/Fast Cache Layer: localStorage
───────────────────────────────────────────── */
import { supabase, isSupabaseConfigured } from './supabaseClient'
import { SCHEMES } from '../data/schemes'

const KEYS = {
  USER:    'ns_user',
  PROFILE: 'ns_profile',
  NOTIFS:  'ns_notifications',
  SAVED:   'ns_saved_schemes',
  APPLICATIONS: 'ns_applications',
}

const normalizeKey = (val) =>
  String(val || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '_')

const normalizeEmail = (val) => String(val || '').toLowerCase().trim()

const normalizePhone = (val) => {
  const digits = String(val || '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : digits
}

/* ── Helper: Normalized Persistent User Key (with email + 10-digit phone alias resolution) ── */
export const getUserKey = (user) => {
  const u = user || getUser()
  if (!u) return 'default_user'
  if (u.email) return normalizeKey(normalizeEmail(u.email))
  if (u.phone) {
    const p10 = normalizePhone(u.phone)
    const aliased = localStorage.getItem(`ns_alias_${p10}`) || localStorage.getItem(`ns_alias_${normalizeKey(u.phone)}`)
    if (aliased) return aliased
    return `phone_${p10 || normalizeKey(u.phone)}`
  }
  const raw = u.id || u.name || 'default_user'
  return normalizeKey(raw)
}

/* ── Push Unified Snapshot to Local Account Store + Supabase Cloud ── */
const syncUnifiedAccountToStore = (userOverride) => {
  const user = userOverride || getUser()
  if (!user) return
  const key = getUserKey(user)
  if (!key || key === 'default_user') return

  const profile = (() => {
    try { return JSON.parse(localStorage.getItem(KEYS.PROFILE)) || null } catch { return null }
  })()
  const savedSchemes = getSavedSchemes()
  const applications = getApplications()

  // Link 10-digit phone alias -> canonical email key
  if (user.email && user.phone) {
    const p10 = normalizePhone(user.phone)
    if (p10) localStorage.setItem(`ns_alias_${p10}`, key)
    localStorage.setItem(`ns_alias_${normalizeKey(user.phone)}`, key)
  }

  const snapshot = {
    accountKey: key,
    user,
    profile,
    savedSchemes,
    applications,
    updatedAt: new Date().toISOString(),
  }
  localStorage.setItem(`ns_account_${key}`, JSON.stringify(snapshot))
  if (profile) localStorage.setItem(`ns_profile_${key}`, JSON.stringify(profile))
  localStorage.setItem(`ns_saved_${key}`, JSON.stringify(savedSchemes))
  localStorage.setItem(`ns_apps_${key}`, JSON.stringify(applications))

  // Non-blocking cloud upsert to Supabase citizen_accounts
  if (isSupabaseConfigured() && supabase) {
    supabase.from('citizen_accounts').upsert({
      account_key: key,
      full_name: profile?.fullName || user.name || '',
      email: user.email ? normalizeEmail(user.email) : null,
      phone: user.phone ? normalizePhone(user.phone) : null,
      profile,
      saved_schemes: savedSchemes,
      applications,
      updated_at: snapshot.updatedAt,
    }).then(({ error }) => {
      if (error) console.warn('Supabase citizen_accounts sync error:', error.message)
    })
  }
}

/* ── Apply Restored Snapshot into Active Session ── */
const applySnapshotToSession = (key, snapshot, fallbackUser) => {
  const mergedUser = {
    ...(snapshot?.user || {}),
    ...(fallbackUser || {}),
    name: fallbackUser?.name && fallbackUser.name !== fallbackUser.email?.split('@')[0]
      ? fallbackUser.name
      : (snapshot?.user?.name || snapshot?.profile?.fullName || fallbackUser?.name || 'Citizen'),
    email: fallbackUser?.email || snapshot?.user?.email || '',
    phone: fallbackUser?.phone || snapshot?.user?.phone || '',
  }
  localStorage.setItem(KEYS.USER, JSON.stringify(mergedUser))

  if (mergedUser.email && mergedUser.phone) {
    const p10 = normalizePhone(mergedUser.phone)
    if (p10) localStorage.setItem(`ns_alias_${p10}`, key)
  }

  if (snapshot?.profile && Object.keys(snapshot.profile).length > 0) {
    localStorage.setItem(KEYS.PROFILE, JSON.stringify(snapshot.profile))
    localStorage.setItem(`ns_profile_${key}`, JSON.stringify(snapshot.profile))
  } else {
    const legacyProfile = localStorage.getItem(`ns_profile_${key}`)
    if (legacyProfile) localStorage.setItem(KEYS.PROFILE, legacyProfile)
    else localStorage.removeItem(KEYS.PROFILE)
  }

  if (Array.isArray(snapshot?.savedSchemes)) {
    localStorage.setItem(KEYS.SAVED, JSON.stringify(snapshot.savedSchemes))
    localStorage.setItem(`ns_saved_${key}`, JSON.stringify(snapshot.savedSchemes))
  } else {
    const legacySaved = localStorage.getItem(`ns_saved_${key}`)
    if (legacySaved) localStorage.setItem(KEYS.SAVED, legacySaved)
    else localStorage.removeItem(KEYS.SAVED)
  }

  if (Array.isArray(snapshot?.applications)) {
    localStorage.setItem(KEYS.APPLICATIONS, JSON.stringify(snapshot.applications))
    localStorage.setItem(`ns_apps_${key}`, JSON.stringify(snapshot.applications))
  } else {
    const legacyApps = localStorage.getItem(`ns_apps_${key}`)
    if (legacyApps) localStorage.setItem(KEYS.APPLICATIONS, legacyApps)
    else localStorage.removeItem(KEYS.APPLICATIONS)
  }

  window.dispatchEvent(new Event('ns_saved_updated'))
  window.dispatchEvent(new Event('ns_apps_updated'))
  window.dispatchEvent(new Event('ns_notifs_updated'))

  return {
    user: mergedUser,
    profile: getProfile(),
    hasProfile: Boolean(snapshot?.profile && Object.keys(snapshot.profile).length > 0),
  }
}

/* ── Auth (name + email + phone) ── */
export const getUser = () => {
  try { return JSON.parse(localStorage.getItem(KEYS.USER)) || null }
  catch { return null }
}

export const setUser = (data) => {
  const cleanData = {
    ...data,
    email: data?.email ? normalizeEmail(data.email) : '',
    phone: data?.phone ? normalizePhone(data.phone) : '',
  }
  const key = getUserKey(cleanData)
  let existingSnapshot = null
  try {
    existingSnapshot = JSON.parse(localStorage.getItem(`ns_account_${key}`))
  } catch { existingSnapshot = null }

  if (!existingSnapshot) {
    // Check legacy keys
    try {
      const p = JSON.parse(localStorage.getItem(`ns_profile_${key}`))
      const s = JSON.parse(localStorage.getItem(`ns_saved_${key}`))
      const a = JSON.parse(localStorage.getItem(`ns_apps_${key}`))
      if (p || s || a) existingSnapshot = { user: cleanData, profile: p, savedSchemes: s || [], applications: a || [] }
    } catch { /* ignore */ }
  }

  const res = applySnapshotToSession(key, existingSnapshot, cleanData)
  syncUnifiedAccountToStore(res.user)
  return res
}

/* ── Login / Re-Register & Cloud Restore (by Email or Phone) ── */
export const loginAndRestoreAccount = async (userData) => {
  const cleanEmail = userData?.email ? normalizeEmail(userData.email) : ''
  const cleanPhone = userData?.phone ? normalizePhone(userData.phone) : ''
  const cleanUser = { ...userData, email: cleanEmail, phone: cleanPhone }

  // First apply whatever is already saved locally
  const localRes = setUser(cleanUser)
  const key = getUserKey(localRes.user)

  // Try fetching latest record from Supabase citizen_accounts (2.5s timeout so login stays fast offline)
  if (isSupabaseConfigured() && supabase) {
    try {
      const queryPromise = (async () => {
        let query = supabase.from('citizen_accounts').select('*')
        if (cleanEmail && cleanPhone) {
          query = query.or(`account_key.eq.${key},email.eq.${cleanEmail},phone.eq.${cleanPhone}`)
        } else if (cleanEmail) {
          query = query.or(`account_key.eq.${key},email.eq.${cleanEmail}`)
        } else if (cleanPhone) {
          query = query.or(`account_key.eq.${key},phone.eq.${cleanPhone}`)
        } else {
          query = query.eq('account_key', key)
        }
        return await query.limit(1).maybeSingle()
      })()

      const timeoutPromise = new Promise(resolve => setTimeout(() => resolve({ data: null }), 2500))
      const { data: cloudRow } = await Promise.race([queryPromise, timeoutPromise])

      if (cloudRow) {
        const cloudKey = cloudRow.account_key || key
        const cloudSnapshot = {
          user: {
            name: cloudRow.full_name || localRes.user.name,
            email: cloudRow.email || cleanEmail,
            phone: cloudRow.phone || cleanPhone,
            state: cloudRow.profile?.state || cleanUser.state || '',
            loginMethod: cleanUser.loginMethod || 'email',
          },
          profile: cloudRow.profile || localRes.profile,
          savedSchemes: Array.isArray(cloudRow.saved_schemes) && cloudRow.saved_schemes.length > 0
            ? cloudRow.saved_schemes
            : getSavedSchemes(),
          applications: Array.isArray(cloudRow.applications) && cloudRow.applications.length > 0
            ? cloudRow.applications
            : getApplications(),
        }
        const restored = applySnapshotToSession(cloudKey, cloudSnapshot, cleanUser)
        localStorage.setItem(`ns_account_${cloudKey}`, JSON.stringify({ accountKey: cloudKey, ...cloudSnapshot }))
        if (cloudSnapshot.user.phone) {
          localStorage.setItem(`ns_alias_${normalizePhone(cloudSnapshot.user.phone)}`, cloudKey)
        }
        return restored
      }
    } catch (err) {
      console.warn('Cloud account restore skipped:', err)
    }
  }

  return localRes
}

/* ── Profile (filled in profile setup wizard) ── */
export const getProfile = () => {
  try {
    const direct = JSON.parse(localStorage.getItem(KEYS.PROFILE))
    if (direct && Object.keys(direct).length > 0) return direct

    const user = getUser()
    if (!user) return null
    const key = getUserKey(user)
    if (key) {
      const acctStr = localStorage.getItem(`ns_account_${key}`)
      if (acctStr) {
        const parsed = JSON.parse(acctStr)
        if (parsed?.profile) {
          localStorage.setItem(KEYS.PROFILE, JSON.stringify(parsed.profile))
          return parsed.profile
        }
      }
      const userProfileStr = localStorage.getItem(`ns_profile_${key}`)
      if (userProfileStr) {
        localStorage.setItem(KEYS.PROFILE, userProfileStr)
        return JSON.parse(userProfileStr)
      }
    }
    return null
  } catch {
    return null
  }
}

export const setProfile = (data) => {
  localStorage.setItem(KEYS.PROFILE, JSON.stringify(data))

  // Persist permanently locally + in unified cloud account
  const user = getUser()
  const key = getUserKey(user)
  if (key) {
    localStorage.setItem(`ns_profile_${key}`, JSON.stringify(data))
  }
  // Keep user's display name synced with their profile fullName
  if (user && data?.fullName && user.name !== data.fullName) {
    localStorage.setItem(KEYS.USER, JSON.stringify({ ...user, name: data.fullName }))
  }
  syncUnifiedAccountToStore()

  // Also sync legacy profiles table if user has Supabase auth UUID
  if (isSupabaseConfigured() && supabase && user?.id) {
    supabase.from('profiles').upsert({
      id: user.id,
      full_name: data.fullName,
      dob: data.dob,
      gender: data.gender,
      marital_status: data.maritalStatus,
      state: data.state,
      district: data.district,
      language: data.language,
      caste: data.caste,
      income: data.income,
      occupation: data.occupation,
      interests: data.interests || []
    }).then(({ error }) => {
      if (error) console.warn('Supabase profile sync error:', error)
    })
  }
}

/* ── Profile completion % ── */
export const getProfileCompletion = () => {
  const p = getProfile()
  if (!p) return 0
  const fields = [
    p.fullName, p.dob, p.gender, p.maritalStatus,
    p.state, p.district, p.language,
    p.caste, p.income, p.occupation,
    p.interests?.length > 0 ? 'yes' : '',
  ]
  const filled = fields.filter(Boolean).length
  return Math.round((filled / fields.length) * 100)
}

/* ── Sign out ── */
export const clearUser = () => {
  // Preserve complete snapshot before clearing active session keys
  syncUnifiedAccountToStore()

  // Clear active session keys only so different accounts stay isolated while stored records remain safe
  localStorage.removeItem(KEYS.USER)
  localStorage.removeItem(KEYS.PROFILE)
  localStorage.removeItem(KEYS.SAVED)
  localStorage.removeItem(KEYS.APPLICATIONS)
  localStorage.removeItem(KEYS.NOTIFS)
}

/* ─────────────────────────────────────────────
   DYNAMIC REAL NOTIFICATIONS
   Derived from real profile, deadlines, and tracked applications
───────────────────────────────────────────── */

const getNotifPrefs = () => {
  try {
    const key = getUserKey()
    return JSON.parse(localStorage.getItem(`ns_notif_prefs_${key}`)) || { readIds: [], dismissedIds: [] }
  } catch {
    return { readIds: [], dismissedIds: [] }
  }
}

const saveNotifPrefs = (prefs) => {
  const key = getUserKey()
  localStorage.setItem(`ns_notif_prefs_${key}`, JSON.stringify(prefs))
}

export const getNotifications = () => {
  const prefs = getNotifPrefs()
  const profile = getProfile()
  const apps = getApplications()
  const completion = getProfileCompletion()
  const items = []

  // 1. Real Profile Reminder
  if (!profile || completion < 100) {
    items.push({
      id: 'notif_profile',
      type: 'profile_incomplete',
      title: !profile ? 'Complete Your Citizen Profile' : `Profile ${completion}% Complete`,
      description: !profile
        ? 'Fill out your income, occupation, and category so our engine can match your exact schemes.'
        : 'Add remaining profile details to unlock higher precision matches.',
      timeAgo: 'Action needed',
      link: '/profile-setup',
    })
  }

  // 2. Top Real Matched Scheme (if profile exists)
  if (profile) {
    const matched = SCHEMES
      .map(s => ({ scheme: s, score: calculateMatch(s.id, profile) }))
      .filter(x => x.score >= 70)
      .sort((a, b) => b.score - a.score)

    if (matched.length > 0) {
      const top = matched[0]
      items.push({
        id: `notif_match_${top.scheme.id}`,
        type: 'scheme_match',
        title: `${top.score}% Eligibility Match Found!`,
        description: `${top.scheme.name} (${top.scheme.benefit}) strongly matches your citizen profile.`,
        timeAgo: 'Today',
        link: `/scheme/${top.scheme.id}`,
      })
    }
  }

  // 3. Real Application Status Alerts
  apps.slice(0, 3).forEach(app => {
    const statusMap = {
      pending: 'Submitted & Pending Verification',
      under_review: 'Currently Under Official Review',
      approved: 'Approved & Sanctioned 🎉',
      rejected: 'Action Required / Rejected',
    }
    items.push({
      id: `notif_app_${app.id}`,
      type: 'application_update',
      title: `Application: ${app.schemeName}`,
      description: `Ref ${app.referenceNo} — ${statusMap[app.status] || app.status}`,
      timeAgo: app.lastUpdated || 'Recent',
      link: '/applications',
    })
  })

  // 4. Nearest Real Deadline from Database
  const urgentDeadlines = SCHEMES
    .filter(s => s.deadlineDays && s.deadlineDays <= 45)
    .sort((a, b) => a.deadlineDays - b.deadlineDays)
  if (urgentDeadlines.length > 0) {
    const d = urgentDeadlines[0]
    items.push({
      id: `notif_deadline_${d.id}`,
      type: 'deadline',
      title: `Deadline Alert (${d.deadlineDays} days left)`,
      description: `${d.name} applications close in ${d.deadlineDays} days. Check required documents early.`,
      timeAgo: 'Upcoming',
      link: `/scheme/${d.id}`,
    })
  }

  return items
    .filter(n => !prefs.dismissedIds.includes(n.id))
    .map(n => ({ ...n, read: prefs.readIds.includes(n.id) }))
}

export const markAsRead = (id) => {
  const prefs = getNotifPrefs()
  if (!prefs.readIds.includes(id)) {
    prefs.readIds.push(id)
    saveNotifPrefs(prefs)
  }
  window.dispatchEvent(new Event('ns_notifs_updated'))
}

export const markAllAsRead = () => {
  const prefs = getNotifPrefs()
  const allIds = getNotifications().map(n => n.id)
  prefs.readIds = Array.from(new Set([...prefs.readIds, ...allIds]))
  saveNotifPrefs(prefs)
  window.dispatchEvent(new Event('ns_notifs_updated'))
}

export const removeNotification = (id) => {
  const prefs = getNotifPrefs()
  if (!prefs.dismissedIds.includes(id)) {
    prefs.dismissedIds.push(id)
    saveNotifPrefs(prefs)
  }
  window.dispatchEvent(new Event('ns_notifs_updated'))
}

/* ─────────────────────────────────────────────
   SCHEME ELIGIBILITY MATCHER
   Returns 0-100 match % based on real profile
───────────────────────────────────────────── */

const SCHEME_CRITERIA = {
  1: { // PM-KISAN
    occupations: ['farmer'],
    states: null,
    castes: null, // all categories
    incomeMax: '₹5 – 8 Lakhs per year',
    interests: ['agriculture'],
  },
  2: { // Karnataka Raita Siri
    occupations: ['farmer'],
    states: ['Karnataka'],
    castes: null,
    interests: ['agriculture'],
  },
  3: { // NSP OBC/SC/ST Scholarship
    occupations: ['student'],
    states: null,
    castes: ['OBC (Other Backward Class)', 'SC (Scheduled Caste)', 'ST (Scheduled Tribe)'],
    interests: ['education'],
  },
  4: { // Ayushman Bharat PMJAY
    occupations: null,
    states: null,
    castes: null,
    incomeMax: '₹5 – 8 Lakhs per year',
    interests: ['healthcare'],
  },
  5: { // Gruha Lakshmi
    occupations: null,
    states: ['Karnataka'],
    genders: ['female'],
    interests: ['women'],
  },
  6: { // MUDRA Loan
    occupations: ['business', 'daily', 'other', 'unemployed'],
    states: null,
    castes: null,
    interests: ['business'],
  },
  7: { // PMAY Rural
    occupations: ['farmer', 'daily', 'unemployed'],
    states: null,
    castes: ['SC (Scheduled Caste)', 'ST (Scheduled Tribe)'],
    incomeMax: '₹2.5 – 5 Lakhs per year',
    interests: ['housing'],
  },
  8: { // Anna Bhagya
    occupations: null,
    states: ['Karnataka'],
    incomeMax: '₹2.5 – 5 Lakhs per year',
    interests: ['food'],
  },
  9: { // PM-USP Central Sector Scholarship (Open to General, EWS, OBC, SC, ST)
    occupations: ['student'],
    states: null,
    castes: ['General', 'EWS (Economically Weaker Section)', 'OBC (Other Backward Class)', 'SC (Scheduled Caste)', 'ST (Scheduled Tribe)'],
    interests: ['education'],
  },
  10: { // Dr. Ambedkar Post-Matric Scholarship for EWS / General
    occupations: ['student'],
    states: null,
    castes: ['General', 'EWS (Economically Weaker Section)'],
    incomeMax: '₹2.5 – 5 Lakhs per year',
    interests: ['education'],
  },
  11: { // PM YASASVI OBC Scholarship
    occupations: ['student'],
    states: null,
    castes: ['OBC (Other Backward Class)'],
    incomeMax: '₹2.5 – 5 Lakhs per year',
    interests: ['education'],
  },
  12: { // National Overseas Scholarship for SC / ST
    occupations: ['student'],
    states: null,
    castes: ['SC (Scheduled Caste)', 'ST (Scheduled Tribe)'],
    interests: ['education'],
  },
  13: { // Karnataka SSP Post-Matric & Vidyasiri Scholarship
    occupations: ['student'],
    states: ['Karnataka'],
    castes: null,
    incomeMax: '₹2.5 – 5 Lakhs per year',
    interests: ['education'],
  },
  14: { // PM Vidyalaxmi Education Loan Scheme
    occupations: ['student'],
    states: null,
    castes: null,
    incomeMax: '₹5 – 8 Lakhs per year',
    interests: ['education'],
  },
  15: { // Karnataka Yuva Nidhi
    occupations: ['student', 'unemployed'],
    states: ['Karnataka'],
    castes: null,
    interests: ['education', 'skill'],
  },
  // ── Private Schemes ──
  101: { occupations: ['farmer'], states: null, castes: null, interests: ['agriculture'] }, // SBI KCC
  102: { occupations: ['business', 'other', 'daily'], states: null, castes: null, interests: ['business'] }, // HDFC MSME
  103: { occupations: null, states: null, castes: null, interests: ['healthcare'] }, // Star Health
  104: { occupations: ['business', 'other'], states: null, castes: null, interests: ['business'] }, // Startup Seed Fund
  // ── NGO Schemes ──
  105: { occupations: ['student'], states: null, castes: null, interests: ['education'] }, // Tata Trusts (Open to All including General)
  106: { occupations: ['student'], states: ['Karnataka', 'Tamil Nadu', 'Andhra Pradesh', 'Telangana', 'Kerala'], castes: null, interests: ['education'] }, // Infosys Foundation
  107: { occupations: ['farmer', 'business', 'daily', 'other', 'unemployed'], states: null, genders: ['female'], interests: ['business'] }, // Rang De
  108: { occupations: ['student'], states: null, incomeMax: '₹2.5 – 5 Lakhs per year', interests: ['education'] }, // Pratham
  109: { occupations: null, states: ['Karnataka', 'Tamil Nadu', 'Andhra Pradesh', 'Telangana', 'Kerala'], genders: ['female'], interests: ['women'] }, // Grameen MF
  110: { occupations: ['student'], states: ['Karnataka', 'Tamil Nadu', 'Telangana'], castes: null, interests: ['education'] }, // Wipro Cares
}

const INCOME_ORDER = [
  'Below ₹1 Lakh per year',
  '₹1 – 2.5 Lakhs per year',
  '₹2.5 – 5 Lakhs per year',
  '₹5 – 8 Lakhs per year',
  '₹8 – 12 Lakhs per year',
  'Above ₹12 Lakhs per year',
]

export const calculateMatch = (schemeId, profile) => {
  if (!profile) return null // no profile = no match shown
  const criteria = SCHEME_CRITERIA[schemeId]
  if (!criteria) return null

  let score = 40 // base eligibility

  // 1. Strict Occupation Check
  if (criteria.occupations && criteria.occupations.length > 0) {
    if (!criteria.occupations.includes(profile.occupation)) {
      return 0 // Disqualified: Wrong occupation
    }
    score += 15
  }

  // 2. Strict Gender Check
  if (criteria.genders && criteria.genders.length > 0) {
    if (!criteria.genders.includes(profile.gender)) {
      return 0 // Disqualified: Wrong gender (e.g. Male for Women-only scheme)
    }
    score += 15
  }

  // 3. Strict Caste / Category Check
  if (criteria.castes && criteria.castes.length > 0) {
    if (!criteria.castes.includes(profile.caste)) {
      return 0 // Disqualified: Scheme is reserved for other caste categories
    }
    score += 20
  } else {
    score += 5 // Open to all castes (including General)
  }

  // 4. Strict State Check
  if (criteria.states && criteria.states.length > 0) {
    if (!criteria.states.includes(profile.state)) {
      return 0 // Disqualified: Scheme is restricted to specific state(s)
    }
    score += 20
  } else {
    score += 10 // Central scheme
  }

  // 5. Income Ceiling Check
  if (criteria.incomeMax && profile.income) {
    const profileIdx = INCOME_ORDER.indexOf(profile.income)
    const maxIdx = INCOME_ORDER.indexOf(criteria.incomeMax)
    if (profileIdx <= maxIdx) {
      score += 15
    } else {
      return 0 // Disqualified: Income exceeds maximum ceiling for this scheme
    }
  }

  // 6. Interest Match Bonus
  if (criteria.interests?.length > 0 && profile.interests?.length > 0) {
    const interestMatch = criteria.interests.some(i => profile.interests.includes(i))
    if (interestMatch) score += 10
  }

  return Math.max(0, Math.min(98, Math.round(score)))
}

/* Overall match score = avg of all scheme matches */
export const getOverallMatchScore = (profile) => {
  if (!profile) return null
  const ids = Object.keys(SCHEME_CRITERIA).map(Number)
  const scores = ids.map(id => calculateMatch(id, profile)).filter(s => s !== null && s > 20)
  if (scores.length === 0) return null
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
}

/* ─────────────────────────────────────────────
   SAVED SCHEMES
───────────────────────────────────────────── */

const MOCK_SAVED_SCHEMES = [
  {
    id: 4,
    name: 'Ayushman Bharat PMJAY',
    category: 'Health',
    categoryColor: '#10b981',
    type: 'Government',
    matchScore: 92,
    deadline: '31 March 2025',
    savedDate: '2024-01-10',
    description: 'Health coverage up to ₹5 lakh per family per year for secondary and tertiary care.',
    state: 'Central',
  },
  {
    id: 1,
    name: 'PM-KISAN Samman Nidhi',
    category: 'Agriculture',
    categoryColor: '#f59e0b',
    type: 'Government',
    matchScore: 87,
    deadline: 'Ongoing',
    savedDate: '2024-01-15',
    description: '₹6000 per year direct income support to farmer families in three installments.',
    state: 'Central',
  },
  {
    id: 105,
    name: 'Tata Trusts Education Grant',
    category: 'Education',
    categoryColor: '#3b82f6',
    type: 'NGO',
    matchScore: 78,
    deadline: '15 April 2025',
    savedDate: '2024-02-01',
    description: 'Merit-based education grants for underprivileged students across India.',
    state: 'All India',
  },
  {
    id: 6,
    name: 'MUDRA Loan Scheme',
    category: 'Business',
    categoryColor: '#8b5cf6',
    type: 'Government',
    matchScore: 71,
    deadline: 'Ongoing',
    savedDate: '2024-02-10',
    description: 'Loans up to ₹10 lakh for non-corporate small business enterprises.',
    state: 'Central',
  },
]

export const getSavedSchemes = () => {
  try {
    const stored = localStorage.getItem(KEYS.SAVED)
    if (stored !== null) {
      const parsed = JSON.parse(stored)
      if (Array.isArray(parsed)) return parsed
    }
    return []
  } catch {
    return []
  }
}

export const saveScheme = (scheme) => {
  const saved = getSavedSchemes()
  const exists = saved.find(s => s.id === scheme.id)
  if (exists) return
  const item = { ...scheme, savedDate: new Date().toISOString().split('T')[0] }
  const updated = [...saved, item]
  localStorage.setItem(KEYS.SAVED, JSON.stringify(updated))
  const key = getUserKey()
  if (key) localStorage.setItem(`ns_saved_${key}`, JSON.stringify(updated))
  syncUnifiedAccountToStore()
  window.dispatchEvent(new Event('ns_saved_updated'))

  // Cloud sync if Supabase is connected
  if (isSupabaseConfigured() && supabase) {
    const user = getUser()
    supabase.from('saved_schemes').upsert({
      id: `saved_${user?.id || 'anon'}_${scheme.id}`,
      user_id: user?.id || null,
      scheme_id: scheme.id,
      scheme_name: scheme.name,
      category: scheme.category,
      category_color: scheme.categoryColor,
      type: scheme.type,
      match_score: scheme.matchScore || 0,
      deadline: scheme.deadline,
      description: scheme.description,
      state: scheme.state
    }).then(({ error }) => {
      if (error) console.warn('Supabase saveScheme error:', error)
    })
  }
}

export const removeSavedScheme = (id) => {
  const saved = getSavedSchemes()
  const updated = saved.filter(s => s.id !== id)
  localStorage.setItem(KEYS.SAVED, JSON.stringify(updated))
  const key = getUserKey()
  if (key) localStorage.setItem(`ns_saved_${key}`, JSON.stringify(updated))
  syncUnifiedAccountToStore()
  window.dispatchEvent(new Event('ns_saved_updated'))

  // Cloud sync if Supabase is connected
  if (isSupabaseConfigured() && supabase) {
    supabase.from('saved_schemes').delete().eq('scheme_id', id).then(({ error }) => {
      if (error) console.warn('Supabase removeSavedScheme error:', error)
    })
  }
}

export const isSchemesSaved = (id) => {
  const saved = getSavedSchemes()
  return saved.some(s => s.id === id)
}

/* ─────────────────────────────────────────────
   REAL APPLICATION TRACKER STORE
───────────────────────────────────────────── */

export const getApplications = () => {
  try {
    const stored = localStorage.getItem(KEYS.APPLICATIONS)
    if (stored !== null) {
      const parsed = JSON.parse(stored)
      if (Array.isArray(parsed)) return parsed
    }
    return []
  } catch {
    return []
  }
}

export const saveApplication = (application) => {
  const apps = getApplications()
  const existingIdx = apps.findIndex(a => a.id === application.id || (application.schemeId && a.schemeId === application.schemeId))
  
  let updated
  let appToSync
  if (existingIdx >= 0) {
    updated = [...apps]
    appToSync = {
      ...updated[existingIdx],
      ...application,
      lastUpdated: new Date().toISOString().split('T')[0]
    }
    updated[existingIdx] = appToSync
  } else {
    const today = new Date()
    const formattedDate = today.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    appToSync = {
      id: application.id || `app_${Date.now()}`,
      schemeId: application.schemeId,
      schemeName: application.schemeName,
      category: application.category || 'General',
      categoryColor: application.categoryColor || '#4F46E5',
      appliedDate: application.appliedDate || today.toISOString().split('T')[0],
      lastUpdated: today.toISOString().split('T')[0],
      status: application.status || 'pending',
      referenceNo: application.referenceNo || `NS-${today.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      timeline: application.timeline || [
        { step: 'Applied', done: true, date: formattedDate },
        { step: 'Under Review', done: false, date: '' },
        { step: 'Decision', done: false, date: '' }
      ],
      notes: application.notes || ''
    }
    updated = [appToSync, ...apps]
  }

  localStorage.setItem(KEYS.APPLICATIONS, JSON.stringify(updated))
  const key = getUserKey()
  if (key) localStorage.setItem(`ns_apps_${key}`, JSON.stringify(updated))
  syncUnifiedAccountToStore()
  window.dispatchEvent(new Event('ns_apps_updated'))

  // Cloud sync if Supabase is connected
  if (isSupabaseConfigured() && supabase) {
    const user = getUser()
    supabase.from('applications').upsert({
      id: appToSync.id,
      user_id: user?.id || null,
      scheme_id: appToSync.schemeId,
      scheme_name: appToSync.schemeName,
      category: appToSync.category,
      category_color: appToSync.categoryColor,
      reference_no: appToSync.referenceNo,
      status: appToSync.status,
      applied_date: appToSync.appliedDate,
      last_updated: appToSync.lastUpdated,
      timeline: appToSync.timeline,
      notes: appToSync.notes
    }).then(({ error }) => {
      if (error) console.warn('Supabase saveApplication error:', error)
    })
  }

  return updated
}

export const updateApplicationStatus = (id, newStatus) => {
  const apps = getApplications()
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const updated = apps.map(app => {
    if (app.id !== id) return app
    
    let timeline = [...(app.timeline || [])]
    if (newStatus === 'under_review') {
      timeline = [
        { step: 'Applied', done: true, date: timeline[0]?.date || today },
        { step: 'Under Review', done: true, date: today },
        { step: 'Decision', done: false, date: '' }
      ]
    } else if (newStatus === 'approved') {
      timeline = [
        { step: 'Applied', done: true, date: timeline[0]?.date || today },
        { step: 'Under Review', done: true, date: timeline[1]?.date || today },
        { step: 'Approved', done: true, date: today }
      ]
    } else if (newStatus === 'rejected') {
      timeline = [
        { step: 'Applied', done: true, date: timeline[0]?.date || today },
        { step: 'Under Review', done: true, date: timeline[1]?.date || today },
        { step: 'Rejected', done: true, date: today }
      ]
    } else {
      timeline = [
        { step: 'Applied', done: true, date: timeline[0]?.date || today },
        { step: 'Under Review', done: false, date: '' },
        { step: 'Decision', done: false, date: '' }
      ]
    }

    return {
      ...app,
      status: newStatus,
      timeline,
      lastUpdated: new Date().toISOString().split('T')[0]
    }
  })

  localStorage.setItem(KEYS.APPLICATIONS, JSON.stringify(updated))
  const key = getUserKey()
  if (key) localStorage.setItem(`ns_apps_${key}`, JSON.stringify(updated))
  syncUnifiedAccountToStore()
  window.dispatchEvent(new Event('ns_apps_updated'))

  // Cloud sync if Supabase is connected
  if (isSupabaseConfigured() && supabase) {
    const updatedApp = updated.find(a => a.id === id)
    if (updatedApp) {
      supabase.from('applications').update({
        status: newStatus,
        timeline: updatedApp.timeline,
        last_updated: updatedApp.lastUpdated
      }).eq('id', id).then(({ error }) => {
        if (error) console.warn('Supabase updateApplicationStatus error:', error)
      })
    }
  }

  return updated
}

export const deleteApplication = (id) => {
  const apps = getApplications()
  const updated = apps.filter(a => a.id !== id)
  localStorage.setItem(KEYS.APPLICATIONS, JSON.stringify(updated))
  const key = getUserKey()
  if (key) localStorage.setItem(`ns_apps_${key}`, JSON.stringify(updated))
  syncUnifiedAccountToStore()
  window.dispatchEvent(new Event('ns_apps_updated'))

  // Cloud sync if Supabase is connected
  if (isSupabaseConfigured() && supabase) {
    supabase.from('applications').delete().eq('id', id).then(({ error }) => {
      if (error) console.warn('Supabase deleteApplication error:', error)
    })
  }

  return updated
}

/* ─────────────────────────────────────────────
   INITIAL SUPABASE CLOUD SYNC
   Restores current logged-in citizen's cloud snapshot
───────────────────────────────────────────── */
export const syncWithSupabase = async () => {
  if (!isSupabaseConfigured() || !supabase) return false
  const user = getUser()
  if (!user) return false
  try {
    await loginAndRestoreAccount(user)
    return true
  } catch (err) {
    console.warn('Sync with Supabase failed:', err)
    return false
  }
}
