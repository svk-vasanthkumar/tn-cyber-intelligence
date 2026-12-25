import {
  BrowserRouter,
  Routes as Router,
  Route,
  Navigate,
} from 'react-router-dom'
import { Showcase } from '../pages/Showcase'
export function Routes() {
  return (
    <BrowserRouter>
      <Router>
        <Route path="/" element={<Navigate to="/design-system" replace />} />
        <Route path="/design-system" element={<Showcase />} />
      </Router>
    </BrowserRouter>
  )
}
