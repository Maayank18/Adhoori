import { lazy, Suspense, useEffect } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { wakeServer } from '../api/client'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { GuidedTour } from '../components/cinema/GuidedTour'
import { ServerWakeBanner } from '../components/cinema/ServerWakeBanner'
import { UniverseWarpOverlay } from '../components/cinema/UniverseWarpOverlay'
import { HomeScreen } from '../screens/Home'
import { Welcome } from '../screens/Welcome'
import { useSession } from '../store/session'

// Lazy-load secondary screens so initial landing & home loads stay ultra-fast on mobile networks.
const AccountScreen = lazy(() => import('../screens/Account').then((m) => ({ default: m.AccountScreen })))
const AanganScreen = lazy(() => import('../screens/Aangan').then((m) => ({ default: m.AanganScreen })))
const AskScreen = lazy(() => import('../screens/Ask').then((m) => ({ default: m.AskScreen })))
const CallScreen = lazy(() => import('../screens/Call').then((m) => ({ default: m.CallScreen })))
const CompanionScreen = lazy(() => import('../screens/Companion').then((m) => ({ default: m.CompanionScreen })))
const HeirloomsScreen = lazy(() => import('../screens/Heirlooms').then((m) => ({ default: m.HeirloomsScreen })))
const InviteScreen = lazy(() => import('../screens/Invite').then((m) => ({ default: m.InviteScreen })))
const MemoryScreen = lazy(() => import('../screens/Memory').then((m) => ({ default: m.MemoryScreen })))
const NotificationsScreen = lazy(() => import('../screens/Notifications').then((m) => ({ default: m.NotificationsScreen })))
const PersonRoomScreen = lazy(() => import('../screens/PersonRoom').then((m) => ({ default: m.PersonRoomScreen })))
const PhotoScreen = lazy(() => import('../screens/Photo').then((m) => ({ default: m.PhotoScreen })))
const SampleScreen = lazy(() => import('../screens/Sample').then((m) => ({ default: m.SampleScreen })))
const ShareMemoryScreen = lazy(() => import('../screens/ShareMemory').then((m) => ({ default: m.ShareMemoryScreen })))
const ShareViewScreen = lazy(() => import('../screens/ShareView').then((m) => ({ default: m.ShareViewScreen })))
const StoryScreen = lazy(() => import('../screens/Story').then((m) => ({ default: m.StoryScreen })))
const UniverseScreen = lazy(() => import('../screens/Universe').then((m) => ({ default: m.UniverseScreen })))

function ReelLoader() {
  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-gradient-to-b from-[#1B1C3A] to-[#0E0F22] text-[#F6EFE2]">
      <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#F2A33A]/25 border-t-[#F9BE62]" />
      <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.26em] text-[#F6B95E]/80">Threading reel…</p>
    </div>
  )
}

export default function App() {
  const hydrate = useSession((s) => s.hydrate)
  useEffect(() => {
    hydrate()
    wakeServer()
  }, [hydrate])

  return (
    <>
      <ServerWakeBanner />
      <UniverseWarpOverlay />
      <GuidedTour />
      <Suspense fallback={<ReelLoader />}>
        <Routes>
          <Route path="/" element={<Welcome />} />
          <Route path="/home" element={<HomeScreen />} />
          <Route path="/share-memory" element={<ShareMemoryScreen />} />
          <Route path="/memory/:id" element={<MemoryScreen />} />
          <Route path="/notifications" element={<NotificationsScreen />} />
          <Route path="/invite/:token" element={<InviteScreen />} />
          <Route path="/account" element={<AccountScreen />} />
          <Route path="/photo/:id" element={<PhotoScreen />} />
          <Route path="/ask/:token" element={<AskScreen />} />
          <Route path="/ask/:token/call" element={<CallScreen elder />} />
          <Route path="/story/:id" element={<StoryScreen />} />
          <Route path="/story/:id/call" element={<CallScreen />} />
          <Route path="/aangan" element={<AanganScreen />} />
          <Route path="/aangan/:memberId" element={<PersonRoomScreen />} />
          <Route path="/companion" element={<CompanionScreen />} />
          <Route path="/universe" element={<UniverseScreen />} />
          <Route path="/heirlooms" element={<HeirloomsScreen />} />
          <Route path="/share/:token" element={<ShareViewScreen />} />
          <Route path="/sample" element={<SampleScreen />} />
          <Route
            path="*"
            element={
              <FilmFrame>
                <main className="screen flex flex-col items-center justify-center text-center">
                  <h1 className="display text-4xl">Scene not found</h1>
                  <p className="muted mt-2 text-sm">This link does not match any screen in Adhoori.</p>
                  <Link to="/" className="btn mt-6">
                    Go home
                  </Link>
                </main>
              </FilmFrame>
            }
          />
        </Routes>
      </Suspense>
    </>
  )
}
