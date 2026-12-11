import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { LcuProvider } from './lcu.tsx'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('#root missing from index.html')
createRoot(root).render(
  <StrictMode>
    <LcuProvider>
      <App />
    </LcuProvider>
  </StrictMode>,
)
