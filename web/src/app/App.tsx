import { useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { DemoBadge } from '../components/DemoBadge'
import { AanganScreen } from '../screens/Aangan'
import { AskScreen } from '../screens/Ask'
import { CallScreen } from '../screens/Call'
import { PhotoScreen } from '../screens/Photo'
import { SampleScreen } from '../screens/Sample'
import { StoryScreen } from '../screens/Story'
import { Welcome } from '../screens/Welcome'
import { useSession } from '../store/session'

export default function App() {
  const hydrate = useSession((s) => s.hydrate)
  useEffect(() => {
    hydrate()
  }, [hydrate])

  return (
    <>
      <DemoBadge />
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/photo/:id" element={<PhotoScreen />} />
        <Route path="/ask/:token" element={<AskScreen />} />
        <Route path="/ask/:token/call" element={<CallScreen elder />} />
        <Route path="/story/:id" element={<StoryScreen />} />
        <Route path="/story/:id/call" element={<CallScreen />} />
        <Route path="/aangan" element={<AanganScreen />} />
        <Route path="/sample" element={<SampleScreen />} />
      </Routes>
    </>
  )
}
