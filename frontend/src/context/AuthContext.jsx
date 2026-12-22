import { createContext, useContext, useState, useEffect } from "react"
import axios from "axios"
import { API_BASE, TOKEN_KEY } from "../lib/api"

const AuthContext = createContext(null)

const USER_KEY = "careernode_user"

function extractError(err, fallback) {
  const detail = err?.response?.data?.detail
  if (typeof detail === "string") return detail
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg
  if (err?.code === "ERR_NETWORK") return "Cannot reach the server. Is the backend running?"
  return fallback
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [loading, setLoading] = useState(true)

  // Restore session from localStorage on first load
  useEffect(() => {
    const storedToken = localStorage.getItem(TOKEN_KEY)
    const storedUser = localStorage.getItem(USER_KEY)
    if (storedToken && storedUser) {
      setToken(storedToken)
      setUser(JSON.parse(storedUser))
      axios.defaults.headers.common["Authorization"] = `Bearer ${storedToken}`
    }
    setLoading(false)
  }, [])

  const persist = (tok, userData) => {
    localStorage.setItem(TOKEN_KEY, tok)
    localStorage.setItem(USER_KEY, JSON.stringify(userData))
    axios.defaults.headers.common["Authorization"] = `Bearer ${tok}`
    setToken(tok)
    setUser(userData)
  }

  const signup = async (email, password, name) => {
    try {
      const { data } = await axios.post(`${API_BASE}/auth/signup`, { email, password, name })
      persist(data.token, data.user)
      return { success: true }
    } catch (err) {
      return { error: extractError(err, "Could not create your account. Please try again.") }
    }
  }

  const login = async (email, password) => {
    try {
      const { data } = await axios.post(`${API_BASE}/auth/login`, { email, password })
      persist(data.token, data.user)
      return { success: true }
    } catch (err) {
      return { error: extractError(err, "Could not sign in. Please try again.") }
    }
  }

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    delete axios.defaults.headers.common["Authorization"]
    setToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, token, login, signup, logout, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
