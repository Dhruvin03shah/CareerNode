import { Outlet } from "react-router-dom"
import Sidebar from "../components/Sidebar"
import "../styles/theme.css"

export default function AppLayout() {
  return (
    <div className="fm">
      <Sidebar />
      <main className="main">
        <div className="topbar">
          <span className="topbar__live"><span className="blink" /> CAREERNODE AI 2.0 — NOW LIVE</span>
          <span>REV 2.0 / EST. 2026</span>
        </div>
        <div className="content">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
