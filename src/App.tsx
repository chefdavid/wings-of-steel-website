import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { CartProvider } from './contexts/CartContext'
import { DonationModalProvider, useDonationModal } from './contexts/DonationModalContext'
import LoadingSpinner from './components/LoadingSpinner'
import { ErrorBoundary } from './components/ErrorBoundary'
import ModalEscapeHandler from './components/ModalEscapeHandler'
import { GlobalAriaLive } from './components/AriaLiveRegion'
import ProtectedEventRoute from './components/ProtectedEventRoute'
import Layout from './components/layout/Layout'
import AnalyticsTracker from './components/AnalyticsTracker'

// Lazy load heavy components
const TeamSite = lazy(() => import('./components/TeamSite'))
const Admin = lazy(() => import('./components/Admin'))
const OpponentTeams = lazy(() => import('./components/OpponentTeams'))
const StorePage = lazy(() => import('./components/StorePage'))
const LocalGallery = lazy(() => import('./pages/LocalGallery'))
const GolfOuting = lazy(() => import('./pages/GolfOuting'))
const HockeyForACause = lazy(() => import('./pages/HockeyForACause'))
const TopGolf = lazy(() => import('./pages/TopGolf'))
const AlumniGame = lazy(() => import('./pages/AlumniGame'))
const HaveMyBack = lazy(() => import('./pages/HaveMyBack'))
const CarDecals = lazy(() => import('./pages/CarDecals'))
const JoinTeam = lazy(() => import('./pages/JoinTeam'))
const PracticeSchedule = lazy(() => import('./pages/PracticeSchedule'))
const Events = lazy(() => import('./pages/Events'))
const AccessibilityStatement = lazy(() => import('./pages/AccessibilityStatement'))
const GamePage = lazy(() => import('./pages/GamePage'))
const GameHighlightsGallery = lazy(() => import('./pages/GameHighlightsGallery'))
const Donate = lazy(() => import('./pages/Donate'))
const Sponsors = lazy(() => import('./pages/Sponsors'))
const DonationModal = lazy(() => import('./components/DonationModal'))
const WhatIsSledHockey = lazy(() => import('./pages/WhatIsSledHockey'))
const SledHockeyNJ = lazy(() => import('./pages/SledHockeyNJ'))
const SledHockeyTeams = lazy(() => import('./pages/SledHockeyTeams'))
const FreeYouthHockey = lazy(() => import('./pages/FreeYouthHockey'))
const SledHockeyEquipment = lazy(() => import('./pages/SledHockeyEquipment'))
const WingsPressPage = lazy(() => import('./pages/WingsPressPage'))
const Stats = lazy(() => import('./pages/Stats'))
const PressStoryPage = lazy(() => import('./pages/PressStoryPage'))
const PlayerPage = lazy(() => import('./pages/PlayerPage'))
const NotFound = lazy(() => import('./pages/NotFound'))
// Temporarily disable FeedbackAdmin until properly configured
// const FeedbackAdmin = lazy(() => import('./components/FeedbackAdmin'))

function GlobalDonationModal() {
  const { isOpen, initialAmount, eventTag, honoree, closeModal } = useDonationModal()
  if (!isOpen) return null
  return (
    <Suspense fallback={null}>
      <DonationModal
        isOpen={isOpen}
        onClose={closeModal}
        initialAmount={initialAmount}
        eventTag={eventTag}
        honoree={honoree}
      />
    </Suspense>
  )
}

function App() {
  return (
    <ErrorBoundary>
      <CartProvider>
        <DonationModalProvider>
          <GlobalAriaLive />
          <ModalEscapeHandler />
          <AnalyticsTracker />
          <Suspense fallback={<LoadingSpinner />}>
            <Routes>
              {/* Admin renders its own chrome — deliberately outside Layout. */}
              <Route path="/admin" element={<Admin />} />
              <Route path="/team/:team/admin" element={<Admin />} />

              {/* Everything public shares one shell: nav + <main> + footer. */}
              <Route element={<Layout />}>
                <Route path="/" element={<TeamSite />} />
                <Route path="/opponents" element={<OpponentTeams />} />
                <Route path="/store" element={<StorePage />} />
                <Route path="/golf-outing" element={
                  <ProtectedEventRoute eventKey="golf-outing">
                    <GolfOuting />
                  </ProtectedEventRoute>
                } />
                <Route path="/hockey-for-a-cause" element={
                  <ProtectedEventRoute eventKey="hockey-for-a-cause">
                    <HockeyForACause />
                  </ProtectedEventRoute>
                } />
                <Route path="/topgolf" element={
                  <ProtectedEventRoute eventKey="topgolf">
                    <TopGolf />
                  </ProtectedEventRoute>
                } />
                <Route path="/alumni-game" element={
                  <ProtectedEventRoute eventKey="alumni-game">
                    <AlumniGame />
                  </ProtectedEventRoute>
                } />
                <Route path="/have-my-back" element={
                  <ProtectedEventRoute eventKey="have-my-back">
                    <HaveMyBack />
                  </ProtectedEventRoute>
                } />
                <Route path="/car-decals" element={
                  <ProtectedEventRoute eventKey="car-decals">
                    <CarDecals />
                  </ProtectedEventRoute>
                } />
                <Route path="/decals" element={<Navigate to="/car-decals" replace />} />
                <Route path="/join-team" element={<JoinTeam />} />
                <Route path="/practice-schedule" element={<PracticeSchedule />} />
                <Route path="/events" element={<Events />} />
                <Route path="/accessibility" element={<AccessibilityStatement />} />
                <Route path="/game/:gameId" element={<GamePage />} />
                <Route path="/game-highlights" element={<GameHighlightsGallery />} />
                <Route path="/stats" element={<Stats />} />
                <Route path="/donate" element={<Donate />} />
                <Route path="/sponsors" element={<Sponsors />} />
                <Route path="/what-is-sled-hockey" element={<WhatIsSledHockey />} />
                <Route path="/sled-hockey-nj" element={<SledHockeyNJ />} />
                <Route path="/sled-hockey-teams" element={<SledHockeyTeams />} />
                <Route path="/free-youth-hockey" element={<FreeYouthHockey />} />
                <Route path="/sled-hockey-equipment-guide" element={<SledHockeyEquipment />} />
                <Route path="/stories" element={<WingsPressPage />} />
                <Route path="/stories/:slug" element={<PressStoryPage />} />
                <Route path="/player/:slug" element={<PlayerPage />} />

                {/* Team-specific routes (for backwards compatibility) */}
                <Route path="/team/:team" element={<TeamSite />} />
                <Route path="/team/:team/opponents" element={<OpponentTeams />} />
                <Route path="/team/:team/store" element={<StorePage />} />

                {/* Redirect old adult team URLs to root */}
                <Route path="/team/adult/*" element={<Navigate to="/" replace />} />

                {/* Catch all - 404 page */}
                <Route path="*" element={<NotFound />} />
              </Route>

              {/* Gallery renders no footer by design. */}
              <Route element={<Layout withFooter={false} />}>
                <Route path="/gallery" element={<LocalGallery />} />
              </Route>
            </Routes>
          </Suspense>
          <GlobalDonationModal />
        </DonationModalProvider>
      </CartProvider>
    </ErrorBoundary>
  )
}

export default App
