import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import LiveDemo from './LiveDemo'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {import.meta.env.MODE === 'actors' ? <LiveDemo /> : <App />}
  </StrictMode>,
)
