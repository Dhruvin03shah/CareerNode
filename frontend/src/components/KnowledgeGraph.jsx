import { useMemo, useState, useRef, useEffect, Suspense } from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import { OrbitControls, Html, QuadraticBezierLine, Billboard, Float } from "@react-three/drei"
import * as THREE from "three"
import { Box, LayoutGrid } from "lucide-react"
import { DOMAINS, DOMAIN_KEYWORDS } from "./Analytics"

// ── Data model ──────────────────────────────────────────────────────
// Bipartite "domain ↔ skill" graph from interview history.
// domain nodes = the 6 interview topic areas, skill nodes = resume
// skills, edges = "this skill was demonstrated in a session that
// touched this domain". Node color = proficiency, size = frequency.
function buildKnowledgeGraph(history) {
  const domainStats = {}
  DOMAINS.forEach(d => { domainStats[d] = { total: 0, count: 0 } })
  const skillStats = {}

  history.forEach(h => {
    const questions = h.data?.questions || []
    const scores = h.data?.scores || []
    const skills = h.data?.skills || []

    const sessionDomains = new Set()
    questions.forEach((q, i) => {
      const ql = q.toLowerCase()
      DOMAINS.forEach(d => {
        if (DOMAIN_KEYWORDS[d].some(kw => ql.includes(kw))) {
          domainStats[d].total += scores[i] || 0
          domainStats[d].count += 1
          sessionDomains.add(d)
        }
      })
    })
    if (sessionDomains.size === 0 || skills.length === 0) return

    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0
    skills.forEach(s => {
      if (!skillStats[s]) skillStats[s] = { count: 0, total: 0, domains: new Set() }
      skillStats[s].count += 1
      skillStats[s].total += avg
      sessionDomains.forEach(d => skillStats[s].domains.add(d))
    })
  })

  const domainNodes = DOMAINS
    .filter(d => domainStats[d].count > 0)
    .map(d => ({
      id: `domain:${d}`, label: d, type: "domain",
      score: domainStats[d].total / domainStats[d].count,
      weight: domainStats[d].count,
    }))

  const skillNodes = Object.entries(skillStats).map(([skill, v]) => ({
    id: `skill:${skill}`, label: skill, type: "skill",
    score: v.total / v.count, weight: v.count, domains: [...v.domains],
  }))

  const links = []
  skillNodes.forEach(sk => sk.domains.forEach(d => {
    if (domainStats[d].count > 0) links.push({ source: `domain:${d}`, target: sk.id })
  }))

  return { domainNodes, skillNodes, links }
}

// Field Manual editorial palette — used by the 2D SVG view to match the
// paper/ink/vermillion theme instead of the old dark-indigo colors.
const FM = { paper: "#F3EFE6", panel: "#ECE6D8", ink: "#16140E", inkSoft: "#5E5849", inkFaint: "#8A8371", line: "#CFC7B4", signal: "#D8482E", signal2: "#22405E" }
const fmScoreColor = (s) => (s >= 7.5 ? FM.signal2 : s >= 5 ? FM.inkSoft : FM.signal)

const makeIsActive = (hovered, links) => (id) => {
  if (!hovered) return true
  if (hovered === id) return true
  return links.some(l => (l.source === hovered && l.target === id) || (l.target === hovered && l.source === id))
}

// ════════════════════════════════════════════════════════════════════
//  2D — radial cluster, dynamic viewBox so nothing ever clips
// ════════════════════════════════════════════════════════════════════
function layout2D(domainNodes, skillNodes) {
  const positions = {}
  const n = Math.max(domainNodes.length, 1)
  const R1 = 195

  domainNodes.forEach((d, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2
    positions[d.id] = { x: R1 * Math.cos(a), y: R1 * Math.sin(a), angle: a }
  })

  const byDomain = {}
  skillNodes.forEach(sk => {
    const d = sk.domains[0]
    ;(byDomain[d] = byDomain[d] || []).push(sk)
  })

  Object.entries(byDomain).forEach(([d, skills]) => {
    const base = positions[`domain:${d}`]
    if (!base) return
    const spread = Math.PI / 2.3
    skills.forEach((sk, i) => {
      const t = skills.length > 1 ? i / (skills.length - 1) - 0.5 : 0
      const a = base.angle + t * spread
      const R2 = 128 + (i % 2) * 40   // stagger radius to avoid label overlap
      positions[sk.id] = { x: base.x + R2 * Math.cos(a), y: base.y + R2 * Math.sin(a), angle: a }
    })
  })

  return positions
}

export function KnowledgeGraph2D({ history }) {
  const { domainNodes, skillNodes, links } = useMemo(() => buildKnowledgeGraph(history), [history])
  const positions = useMemo(() => layout2D(domainNodes, skillNodes), [domainNodes, skillNodes])
  const [hovered, setHovered] = useState(null)
  const isActive = makeIsActive(hovered, links)

  const containerRef = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragRef = useRef(false)
  const [isDragging, setIsDragging] = useState(false)

  const base = useMemo(() => {
    const all = [...domainNodes, ...skillNodes].map(n => positions[n.id]).filter(Boolean)
    if (!all.length) return { x: -300, y: -230, w: 600, h: 460 }
    const pad = 78
    const xs = all.map(p => p.x), ys = all.map(p => p.y)
    const minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad
    const maxX = Math.max(...xs) + pad, maxY = Math.max(...ys) + pad
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }, [domainNodes, skillNodes, positions])

  // Reset the view whenever the underlying data changes shape
  useEffect(() => { setZoom(1); setPan({ x: 0, y: 0 }) }, [base])

  // Wheel = zoom the graph only. Attached as a native (non-passive) listener
  // so preventDefault actually stops the page from scrolling underneath it.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      const factor = e.deltaY > 0 ? 0.9 : 1.1
      setZoom(z => Math.min(4, Math.max(0.5, z * factor)))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])

  const effW = base.w / zoom, effH = base.h / zoom
  const cx = base.x + base.w / 2 + pan.x, cy = base.y + base.h / 2 + pan.y
  const viewBox = `${cx - effW / 2} ${cy - effH / 2} ${effW} ${effH}`

  const toViewUnits = (px, dimPx, dimUnits) => (px / dimPx) * dimUnits

  const handlePointerDown = () => { dragRef.current = true; setIsDragging(true) }
  const handlePointerUp = () => { dragRef.current = false; setIsDragging(false) }
  const handlePointerMove = (e) => {
    if (!dragRef.current || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    setPan(p => ({
      x: p.x - toViewUnits(e.movementX, rect.width, effW),
      y: p.y - toViewUnits(e.movementY, rect.height, effH),
    }))
  }

  if (domainNodes.length === 0) {
    return <p style={{ fontSize: 14, color: "var(--ink-soft)", textAlign: "center", padding: "48px 0" }}>Complete interviews to build your knowledge graph.</p>
  }

  return (
    <div ref={containerRef} className="w-full h-[440px] select-none"
      style={{ position: "relative", border: "1px solid var(--line)", background: FM.paper, cursor: isDragging ? "grabbing" : "grab", overflow: "hidden" }}
      onMouseDown={handlePointerDown} onMouseUp={handlePointerUp} onMouseLeave={handlePointerUp} onMouseMove={handlePointerMove}>
      <div style={{
        position: "absolute", bottom: 10, right: 10, zIndex: 1,
        fontFamily: "'JetBrains Mono', monospace", fontSize: 9.5, letterSpacing: ".07em",
        color: FM.inkFaint, background: FM.paper, border: `1px solid ${FM.line}`, padding: "4px 8px",
      }}>
        {Math.round(zoom * 100)}% · SCROLL TO ZOOM · DRAG TO PAN
      </div>
      <svg viewBox={viewBox} width="100%" height="100%">
        <defs>
          <radialGradient id="kg-bg" cx="50%" cy="50%" r="65%">
            <stop offset="0%" stopColor={FM.panel} stopOpacity="1" />
            <stop offset="100%" stopColor={FM.paper} stopOpacity="1" />
          </radialGradient>
          <filter id="kg-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        <rect x={base.x - base.w} y={base.y - base.h} width={base.w * 3} height={base.h * 3} fill="url(#kg-bg)" />

        {/* edges */}
        {links.map((l, i) => {
          const s = positions[l.source], t = positions[l.target]
          if (!s || !t) return null
          const active = isActive(l.source) && isActive(l.target)
          const mx = (s.x + t.x) / 2, my = (s.y + t.y) / 2
          const nx = -(t.y - s.y), ny = t.x - s.x
          const len = Math.hypot(nx, ny) || 1
          const ccx = mx + (nx / len) * 16, ccy = my + (ny / len) * 16
          return (
            <path key={i} d={`M ${s.x} ${s.y} Q ${ccx} ${ccy} ${t.x} ${t.y}`} fill="none"
              stroke={active ? FM.signal : FM.line}
              strokeWidth={active ? 1.6 : 1} style={{ transition: "stroke 0.2s" }} />
          )
        })}

        {/* skill nodes */}
        {skillNodes.map(sk => {
          const p = positions[sk.id]
          if (!p) return null
          const active = isActive(sk.id)
          const col = fmScoreColor(sk.score)
          const r = 6 + Math.min(sk.weight, 6)
          return (
            <g key={sk.id} onMouseEnter={() => setHovered(sk.id)} onMouseLeave={() => setHovered(null)}
              style={{ cursor: "pointer", opacity: active ? 1 : 0.25, transition: "opacity 0.2s" }}>
              <circle cx={p.x} cy={p.y} r={r} fill={FM.paper} stroke={col} strokeWidth={2}
                filter={hovered === sk.id ? "url(#kg-glow)" : undefined} />
              <text x={p.x + (p.x >= 0 ? r + 6 : -(r + 6))} y={p.y + 3.5}
                textAnchor={p.x >= 0 ? "start" : "end"} fontSize={11} fontWeight={600} fill={FM.ink}>
                {sk.label.length > 16 ? sk.label.slice(0, 16) + "…" : sk.label}
              </text>
            </g>
          )
        })}

        {/* domain hubs */}
        {domainNodes.map(d => {
          const p = positions[d.id]
          if (!p) return null
          const active = isActive(d.id)
          const col = fmScoreColor(d.score)
          const r = 20 + Math.min(d.weight, 8) * 1.6
          return (
            <g key={d.id} onMouseEnter={() => setHovered(d.id)} onMouseLeave={() => setHovered(null)}
              style={{ cursor: "pointer", opacity: active ? 1 : 0.32, transition: "opacity 0.2s" }}>
              <circle cx={p.x} cy={p.y} r={r + 9} fill="none" stroke={col} strokeOpacity={0.4} strokeWidth={1}>
                <animate attributeName="r" values={`${r + 6};${r + 13};${r + 6}`} dur="3.2s" repeatCount="indefinite" />
                <animate attributeName="stroke-opacity" values="0.4;0.1;0.4" dur="3.2s" repeatCount="indefinite" />
              </circle>
              <circle cx={p.x} cy={p.y} r={r} fill={FM.panel} stroke={col} strokeWidth={2} filter="url(#kg-glow)" />
              <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize={13} fontWeight={800} fill={col}>{d.score.toFixed(1)}</text>
              <text x={p.x} y={p.y + r + 17} textAnchor="middle" fontSize={12.5} fontWeight={700} fill={FM.ink}>{d.label}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════
//  3D — glowing domain hubs on a sphere, skills orbiting each hub
// ════════════════════════════════════════════════════════════════════
function fibonacciPoint(i, n, radius) {
  const offset = 2 / n
  const inc = Math.PI * (3 - Math.sqrt(5))
  const y = i * offset - 1 + offset / 2
  const r = Math.sqrt(Math.max(0, 1 - y * y))
  const phi = i * inc
  return [Math.cos(phi) * r * radius, y * radius, Math.sin(phi) * r * radius]
}

function layout3D(domainNodes, skillNodes) {
  const positions = {}
  const nD = Math.max(domainNodes.length, 1)
  domainNodes.forEach((d, i) => {
    const [x, y, z] = fibonacciPoint(i, nD, 4.2)
    positions[d.id] = { x, y, z }
  })
  const byDomain = {}
  skillNodes.forEach(sk => { const d = sk.domains[0]; (byDomain[d] = byDomain[d] || []).push(sk) })
  Object.entries(byDomain).forEach(([d, skills]) => {
    const base = positions[`domain:${d}`]
    if (!base) return
    const nS = Math.max(skills.length, 1)
    skills.forEach((sk, i) => {
      const [ox, oy, oz] = fibonacciPoint(i, nS, 1.9)
      positions[sk.id] = { x: base.x + ox, y: base.y + oy, z: base.z + oz }
    })
  })
  return positions
}

function GlowNode({ position, radius, color, active, isHub, onHover, children }) {
  const ringRef = useRef()
  const [hover, setHover] = useState(false)
  useFrame((_, dt) => { if (ringRef.current) ringRef.current.rotation.z += dt * 0.4 })
  const emissive = hover ? 1.6 : isHub ? 0.9 : 0.55

  return (
    <group position={position}>
      {/* core */}
      <mesh
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); onHover(true); document.body.style.cursor = "pointer" }}
        onPointerOut={(e) => { e.stopPropagation(); setHover(false); onHover(false); document.body.style.cursor = "auto" }}
      >
        <sphereGeometry args={[radius, 32, 32]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive}
          roughness={0.25} metalness={0.4} transparent opacity={active ? 1 : 0.18} />
      </mesh>
      {/* glow halo (fake bloom) */}
      <mesh scale={active ? 1 : 0.6}>
        <sphereGeometry args={[radius * 1.7, 16, 16]} />
        <meshBasicMaterial color={color} transparent opacity={active ? (hover ? 0.28 : 0.14) : 0.03}
          blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* orbital ring for hubs */}
      {isHub && (
        <mesh ref={ringRef} rotation={[Math.PI / 2.4, 0, 0]}>
          <torusGeometry args={[radius * 1.9, 0.02, 12, 64]} />
          <meshBasicMaterial color={color} transparent opacity={active ? 0.5 : 0.08}
            blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      )}
      {children}
    </group>
  )
}

function NodeLabel({ text, active, always, radius }) {
  const [show] = [always]
  if (!show) return null
  return (
    <Billboard>
      <Html center distanceFactor={10} position={[0, radius + 0.5, 0]}
        style={{ pointerEvents: "none", opacity: active ? 1 : 0.3, transition: "opacity 0.2s" }}>
        <div style={{
          fontSize: 11, fontWeight: 600, whiteSpace: "nowrap", padding: "3px 8px",
          background: FM.paper, color: FM.ink, border: `1px solid ${FM.line}`,
        }}>
          {text}
        </div>
      </Html>
    </Billboard>
  )
}

function SceneContent({ domainNodes, skillNodes, links, positions }) {
  const [hovered, setHovered] = useState(null)
  const isActive = makeIsActive(hovered, links)
  const groupRef = useRef()
  useFrame((_, dt) => { if (groupRef.current && !hovered) groupRef.current.rotation.y += dt * 0.06 })

  return (
    <group ref={groupRef}>
      {/* edges — gradient curved beams */}
      {links.map((l, i) => {
        const s = positions[l.source], t = positions[l.target]
        if (!s || !t) return null
        const active = isActive(l.source) && isActive(l.target)
        const mid = new THREE.Vector3((s.x + t.x) / 2, (s.y + t.y) / 2, (s.z + t.z) / 2)
        mid.add(mid.clone().normalize().multiplyScalar(0.5))
        const dn = domainNodes.find(d => d.id === l.source)
        const sk = skillNodes.find(n => n.id === l.target)
        return (
          <QuadraticBezierLine key={i}
            start={[s.x, s.y, s.z]} end={[t.x, t.y, t.z]} mid={[mid.x, mid.y, mid.z]}
            startColor={dn ? fmScoreColor(dn.score) : FM.inkFaint}
            endColor={sk ? fmScoreColor(sk.score) : FM.inkFaint}
            lineWidth={active ? 1.6 : 0.8} transparent opacity={active ? 0.7 : 0.12} />
        )
      })}

      {/* skill nodes */}
      {skillNodes.map(sk => {
        const p = positions[sk.id]
        if (!p) return null
        const r = 0.16 + Math.min(sk.weight, 6) * 0.03
        const active = isActive(sk.id)
        return (
          <Float key={sk.id} speed={1.4} rotationIntensity={0} floatIntensity={0.25}>
            <GlowNode position={[p.x, p.y, p.z]} radius={r} color={fmScoreColor(sk.score)}
              active={active} isHub={false} onHover={(h) => setHovered(h ? sk.id : null)}>
              <NodeLabel text={sk.label} active={active} always={hovered === sk.id} radius={r} />
            </GlowNode>
          </Float>
        )
      })}

      {/* domain hubs */}
      {domainNodes.map(d => {
        const p = positions[d.id]
        if (!p) return null
        const r = 0.5 + Math.min(d.weight, 8) * 0.04
        const active = isActive(d.id)
        return (
          <GlowNode key={d.id} position={[p.x, p.y, p.z]} radius={r} color={fmScoreColor(d.score)}
            active={active} isHub onHover={(h) => setHovered(h ? d.id : null)}>
            <NodeLabel text={`${d.label} · ${d.score.toFixed(1)}`} active={active} always radius={r} />
          </GlowNode>
        )
      })}
    </group>
  )
}

export function KnowledgeGraph3D({ history }) {
  const { domainNodes, skillNodes, links } = useMemo(() => buildKnowledgeGraph(history), [history])
  const positions = useMemo(() => layout3D(domainNodes, skillNodes), [domainNodes, skillNodes])

  if (domainNodes.length === 0) {
    return <p style={{ fontSize: 14, color: "var(--ink-soft)", textAlign: "center", padding: "48px 0" }}>Complete interviews to build your knowledge graph.</p>
  }

  return (
    <div className="w-full h-[440px] pointer-events-auto"
      style={{ border: `1px solid ${FM.line}`, overflow: "hidden", background: `radial-gradient(circle at 50% 40%, ${FM.panel} 0%, ${FM.paper} 75%)` }}>
      <Canvas camera={{ position: [0, 1, 11], fov: 48 }} dpr={[1, 1.6]}>
        <Suspense fallback={null}>
          <fog attach="fog" args={[FM.paper, 11, 21]} />
          <ambientLight intensity={0.85} />
          <pointLight position={[6, 6, 6]} intensity={1.1} color="#fff8ec" />
          <pointLight position={[-6, -4, -6]} intensity={0.6} color={FM.signal} />
          <SceneContent domainNodes={domainNodes} skillNodes={skillNodes} links={links} positions={positions} />
          <OrbitControls enablePan={false} minDistance={5} maxDistance={18}
            autoRotate autoRotateSpeed={0.35} enableDamping dampingFactor={0.08} />
        </Suspense>
      </Canvas>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════
export function KnowledgeGraphPanel({ history }) {
  const [mode, setMode] = useState("3d")

  return (
    <div className="panel">
      <div className="panel__head" style={{ gap: 20 }}>
        <span className="panel__k">Knowledge Graph</span>
        <div style={{ display: "flex", gap: 8 }}>
          {[["3d", Box, "3D"], ["2d", LayoutGrid, "2D"]].map(([m, Icon, label]) => (
            <button key={m} onClick={() => setMode(m)}
              className={mode === m ? "tag tag--ink" : "tag"}
              style={{ cursor: "pointer", padding: "7px 14px", gap: 7 }}>
              <Icon style={{ width: 13, height: 13 }} /> {label}
            </button>
          ))}
        </div>
      </div>
      <div className="panel__body" style={{ paddingBottom: 22 }}>
        <p style={{ fontSize: 12.5, lineHeight: 1.6, color: "var(--ink-soft)", margin: "0 0 20px", maxWidth: 640 }}>
          Interview domains link to the skills you demonstrated in them. Color = proficiency, size = frequency.{" "}
          {mode === "3d" ? "Drag to rotate · scroll to zoom · hover a node to trace it." : "Hover a node to trace its connections."}
        </p>
        {mode === "3d" ? <KnowledgeGraph3D history={history} /> : <KnowledgeGraph2D history={history} />}
      </div>
    </div>
  )
}
