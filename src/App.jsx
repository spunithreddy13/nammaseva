import { useEffect } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { ToastProvider } from './components/Toast'
import { LanguageProvider } from './context/LanguageContext'
import { syncWithSupabase } from './utils/userStore'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import ProfileSetupPage from './pages/ProfileSetupPage'
import DashboardPage from './pages/DashboardPage'
import SchemeDetailPage from './pages/SchemeDetailPage'
import NotificationsPage from './pages/NotificationsPage'
import ApplicationsPage from './pages/ApplicationsPage'
import SavedSchemesPage from './pages/SavedSchemesPage'
import FeedbackPage from './pages/FeedbackPage'
import SchemesPage from './pages/SchemesPage'
import Chatbot from './components/Chatbot'
import './App.css'

function App() {
  useEffect(() => {
    syncWithSupabase()
  }, [])

  return (
    <LanguageProvider>
      <BrowserRouter>
        <ToastProvider>
          <div className="app">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/profile-setup" element={<ProfileSetupPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/schemes" element={<SchemesPage />} />
              <Route path="/scheme/:id" element={<SchemeDetailPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/applications" element={<ApplicationsPage />} />
              <Route path="/saved" element={<SavedSchemesPage />} />
              <Route path="/feedback" element={<FeedbackPage />} />
            </Routes>
            <Chatbot />
          </div>
        </ToastProvider>
      </BrowserRouter>
    </LanguageProvider>
  )
}

export default App
