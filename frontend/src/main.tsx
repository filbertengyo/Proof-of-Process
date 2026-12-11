import ReactDOM from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'
import { loadEnv } from './env'
import { getRouter } from './router'

const rootElement = document.getElementById('app')!

loadEnv().then(
  () => {
    const router = getRouter()

    if (!rootElement.innerHTML) {
      const root = ReactDOM.createRoot(rootElement)
      root.render(<RouterProvider router={router} />)
    }
  },
  (err: unknown) => {
    console.error(err)
    rootElement.textContent = `Could not load the app's configuration: ${err}`
  },
)
