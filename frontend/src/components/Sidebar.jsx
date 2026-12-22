import { Link, useLocation, useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import Logo from "./Logo"

const NAV = [
  { section: "MAIN" },
  { num: "01", label: "Home",         to: "/" },
  { num: "02", label: "Dashboard",    to: "/dashboard" },
  { num: "03", label: "Interview",    to: "/interview" },
  { num: "04", label: "Analytics",    to: "/analytics" },
  { section: "GROWTH" },
  { num: "05", label: "Learning Hub", to: "/learning" },
  { num: "06", label: "History",      to: "/history" },
  { section: "SYSTEM" },
  { num: "07", label: "Settings",     to: "/settings" },
]

export default function Sidebar() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  const email   = user?.email || ""
  const name    = user?.name || (email ? email.split("@")[0] : "Guest")
  const initial = (name[0] || "U").toUpperCase()

  const isActive = (to) => (to === "/" ? pathname === "/" : pathname.startsWith(to))

  const handleLogout = () => {
    logout()
    navigate("/login")
  }

  return (
    <aside className="sidebar">
      <Link className="brand" to="/">
        <Logo size={34} />
        <div>
          <div className="brand__name">CareerNode</div>
          <div className="brand__tag">INTERVIEW / OS</div>
        </div>
      </Link>

      <nav className="nav">
        {NAV.map((item, i) =>
          item.section ? (
            <div key={`s-${i}`} className="nav__section">{item.section}</div>
          ) : (
            <Link key={item.to} to={item.to} className={`nav__item${isActive(item.to) ? " is-active" : ""}`}>
              <span className="nav__tick" />
              <span className="nav__num">{item.num}</span>
              <span className="nav__label">{item.label}</span>
            </Link>
          )
        )}
      </nav>

      <div className="user">
        <div className="user__row">
          <div className="user__avatar">{initial}</div>
          <div style={{ minWidth: 0 }}>
            <div className="user__name">{name}</div>
            <div className="user__email">{email}</div>
          </div>
        </div>
        <button type="button" className="logout uline" onClick={handleLogout}>
          <span style={{ fontSize: 14 }}>&rarr;</span> LOG OUT
        </button>
      </div>
    </aside>
  )
}
