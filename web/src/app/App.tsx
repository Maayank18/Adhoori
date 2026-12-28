import { useEffect } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { wakeServer } from '../api/client'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { GuidedTour } from '../components/cinema/GuidedTour'
import { ServerWakeBanner } from '../components/cinema/ServerWakeBanner'
import { UniverseWarpOverlay } from '../components/cinema/UniverseWarpOverlay'
import { AccountScreen } from '../screens/Account'
import { AanganScreen } from '../screens/Aangan'
import { AskScreen } from '../screens/Ask'
import { CallScreen } from '../screens/Call'
import { CompanionScreen } from '../screens/Companion'
import { HeirloomsScreen } from '../screens/Heirlooms'
import { HomeScreen } from '../screens/Home'
import { InviteScreen } from '../screens/Invite'
import { MemoryScreen } from '../screens/Memory'
import { NotificationsScreen } from '../screens/Notifications'
import { PersonRoomScreen } from '../screens/PersonRoom'
import { PhotoScreen } from '../screens/Photo'
import { SampleScreen } from '../screens/Sample'
import { ShareMemoryScreen } from '../screens/ShareMemory'
import { ShareViewScreen } from '../screens/ShareView'
import { StoryScreen } from '../screens/Story'
import { UniverseScreen } from '../screens/Universe'
import { Welcome } from '../screens/Welcome'
import { useSession } from '../store/session'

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
    </>
  )
}
