import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import './CyberGlobe3D.css'

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    )
  } catch {
    return false
  }
}

export function CyberGlobe3D() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [fallback, setFallback] = useState<boolean>(() => !hasWebGL())

  useEffect(() => {
    const container = containerRef.current
    if (!container || fallback) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      setFallback(true)
      return
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setClearColor(0x000000, 0)
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 0.15, 5.4)

    const root = new THREE.Group()
    scene.add(root)

    // Lighting
    const ambient = new THREE.AmbientLight(0xdce5cf, 0.55)
    scene.add(ambient)
    const keyLight = new THREE.DirectionalLight(0xc5e86c, 1.35)
    keyLight.position.set(4, 3, 5)
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x6e8560, 0.75)
    rimLight.position.set(-4, -2, -3)
    scene.add(rimLight)

    const isLight = () => document.documentElement.dataset.theme === 'light'
    const getPalette = () =>
      isLight()
        ? { accent: 0x4c643e, accentBright: 0x5c7a49, wire: 0x5a6354, core: 0xd9d8ce, edge: 0x6b7562 }
        : { accent: 0xb3c792, accentBright: 0xd0f07e, wire: 0x3b4436, core: 0x151914, edge: 0x3f4c38 }

    let palette = getPalette()

    // Inner dark metallic core
    const coreGeo = new THREE.IcosahedronGeometry(1.12, 2)
    const coreMat = new THREE.MeshStandardMaterial({
      color: palette.core,
      metalness: 0.72,
      roughness: 0.36,
      flatShading: true,
      transparent: true,
      opacity: 0.92,
    })
    const coreMesh = new THREE.Mesh(coreGeo, coreMat)
    root.add(coreMesh)

    // Outer geodesic wireframe sphere
    const wireGeo = new THREE.IcosahedronGeometry(1.38, 2)
    const wireEdges = new THREE.EdgesGeometry(wireGeo)
    const wireMat = new THREE.LineBasicMaterial({
      color: palette.wire,
      transparent: true,
      opacity: 0.42,
    })
    const wireMesh = new THREE.LineSegments(wireEdges, wireMat)
    root.add(wireMesh)

    // Network nodes (Fibonacci sphere distribution)
    const nodeCount = 54
    const nodeRadius = 1.44
    const nodePositions: THREE.Vector3[] = []
    const goldenAngle = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < nodeCount; i += 1) {
      const y = 1 - (i / (nodeCount - 1)) * 2
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const theta = goldenAngle * i
      nodePositions.push(
        new THREE.Vector3(Math.cos(theta) * r * nodeRadius, y * nodeRadius, Math.sin(theta) * r * nodeRadius),
      )
    }

    const nodeArr = new Float32Array(nodeCount * 3)
    nodePositions.forEach((p, idx) => {
      nodeArr[idx * 3] = p.x
      nodeArr[idx * 3 + 1] = p.y
      nodeArr[idx * 3 + 2] = p.z
    })
    const nodesGeo = new THREE.BufferGeometry()
    nodesGeo.setAttribute('position', new THREE.BufferAttribute(nodeArr, 3))
    const nodesMat = new THREE.PointsMaterial({
      color: palette.accentBright,
      size: 0.085,
      transparent: true,
      opacity: 0.95,
    })
    const nodesPoints = new THREE.Points(nodesGeo, nodesMat)
    root.add(nodesPoints)

    // Interconnecting edges between nearby nodes
    const edgeCoords: number[] = []
    const links: Array<[THREE.Vector3, THREE.Vector3]> = []
    for (let i = 0; i < nodeCount; i += 1) {
      for (let j = i + 1; j < nodeCount; j += 1) {
        const d = nodePositions[i].distanceTo(nodePositions[j])
        if (d < 0.88 && links.length < 110) {
          links.push([nodePositions[i], nodePositions[j]])
          edgeCoords.push(
            nodePositions[i].x, nodePositions[i].y, nodePositions[i].z,
            nodePositions[j].x, nodePositions[j].y, nodePositions[j].z,
          )
        }
      }
    }
    const edgesGeo = new THREE.BufferGeometry()
    edgesGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgeCoords, 3))
    const edgesMat = new THREE.LineBasicMaterial({
      color: palette.edge,
      transparent: true,
      opacity: 0.55,
    })
    const edgesMesh = new THREE.LineSegments(edgesGeo, edgesMat)
    root.add(edgesMesh)

    // Traveling data packets along links
    const packetCount = Math.min(26, links.length)
    const packetData = Array.from({ length: packetCount }, (_, idx) => ({
      link: links[idx * Math.max(1, Math.floor(links.length / packetCount))],
      t: Math.random(),
      speed: 0.18 + Math.random() * 0.28,
    }))
    const packetPos = new Float32Array(packetCount * 3)
    const packetGeo = new THREE.BufferGeometry()
    packetGeo.setAttribute('position', new THREE.BufferAttribute(packetPos, 3))
    const packetMat = new THREE.PointsMaterial({
      color: palette.accentBright,
      size: 0.115,
      transparent: true,
      opacity: 0.95,
    })
    const packetPoints = new THREE.Points(packetGeo, packetMat)
    root.add(packetPoints)

    // Two subtle orbital scanning rings
    const ringGeo1 = new THREE.TorusGeometry(1.92, 0.008, 8, 96)
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.42,
    })
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1)
    ring1.rotation.x = Math.PI * 0.36
    ring1.rotation.y = Math.PI * 0.14
    root.add(ring1)

    const ringGeo2 = new THREE.TorusGeometry(2.18, 0.006, 8, 96)
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: palette.wire,
      transparent: true,
      opacity: 0.38,
    })
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2)
    ring2.rotation.x = -Math.PI * 0.42
    ring2.rotation.z = Math.PI * 0.22
    root.add(ring2)

    // Floating cybersecurity geometric shards (octahedra)
    const shardGeo = new THREE.OctahedronGeometry(0.11, 0)
    const shardMat = new THREE.MeshStandardMaterial({
      color: palette.accent,
      metalness: 0.6,
      roughness: 0.3,
      wireframe: false,
    })
    const shards = [
      { pos: new THREE.Vector3(-2.15, 0.85, 0.2), speed: 0.7 },
      { pos: new THREE.Vector3(2.05, -0.75, 0.35), speed: 0.55 },
      { pos: new THREE.Vector3(0.4, 1.98, -0.45), speed: 0.65 },
    ].map((cfg) => {
      const m = new THREE.Mesh(shardGeo, shardMat)
      m.position.copy(cfg.pos)
      root.add(m)
      return { mesh: m, baseY: cfg.pos.y, speed: cfg.speed }
    })

    const updateThemeColors = () => {
      palette = getPalette()
      coreMat.color.setHex(palette.core)
      wireMat.color.setHex(palette.wire)
      nodesMat.color.setHex(palette.accentBright)
      edgesMat.color.setHex(palette.edge)
      packetMat.color.setHex(palette.accentBright)
      ringMat1.color.setHex(palette.accent)
      ringMat2.color.setHex(palette.wire)
      shardMat.color.setHex(palette.accent)
      keyLight.color.setHex(palette.accentBright)
    }

    const themeObserver = new MutationObserver(updateThemeColors)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    const resize = () => {
      const w = container.clientWidth || 1
      const h = container.clientHeight || 1
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)

    let targetRotX = 0
    let targetRotY = 0
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const rect = container.getBoundingClientRect()
      const nx = (e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5
      const ny = (e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5
      targetRotY = nx * 0.45
      targetRotX = ny * 0.28
    }
    container.addEventListener('pointermove', onPointerMove)

    const clock = new THREE.Clock()
    let animId = 0
    let inView = true
    const tempVec = new THREE.Vector3()

    const renderFrame = (elapsed: number, dt: number) => {
      root.rotation.y += (0.14 * dt) + (targetRotY - root.rotation.y * 0.1) * 0.015
      root.rotation.x += (targetRotX - root.rotation.x) * 0.05
      ring1.rotation.z = elapsed * 0.14
      ring2.rotation.y = -elapsed * 0.11

      nodesMat.size = 0.08 + Math.sin(elapsed * 2.1) * 0.012

      for (let i = 0; i < packetData.length; i += 1) {
        const pd = packetData[i]
        pd.t = (pd.t + pd.speed * dt) % 1
        tempVec.lerpVectors(pd.link[0], pd.link[1], pd.t)
        packetPos[i * 3] = tempVec.x
        packetPos[i * 3 + 1] = tempVec.y
        packetPos[i * 3 + 2] = tempVec.z
      }
      packetGeo.attributes.position.needsUpdate = true

      shards.forEach((s, idx) => {
        s.mesh.position.y = s.baseY + Math.sin(elapsed * s.speed + idx * 2) * 0.14
        s.mesh.rotation.x = elapsed * 0.45 + idx
        s.mesh.rotation.y = elapsed * 0.35 + idx
      })

      renderer.render(scene, camera)
    }

    renderFrame(0, 0.016)

    const tick = () => {
      if (!inView || reduceMotion) {
        animId = 0
        return
      }
      const dt = Math.min(clock.getDelta(), 0.05)
      renderFrame(clock.elapsedTime, dt)
      animId = window.requestAnimationFrame(tick)
    }

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting)
        if (inView && !reduceMotion && !animId) {
          clock.getDelta()
          animId = window.requestAnimationFrame(tick)
        }
      },
      { threshold: 0.05 },
    )
    io.observe(container)

    if (!reduceMotion) {
      animId = window.requestAnimationFrame(tick)
    }

    return () => {
      if (animId) window.cancelAnimationFrame(animId)
      io.disconnect()
      resizeObserver.disconnect()
      themeObserver.disconnect()
      container.removeEventListener('pointermove', onPointerMove)
      coreGeo.dispose()
      coreMat.dispose()
      wireGeo.dispose()
      wireEdges.dispose()
      wireMat.dispose()
      nodesGeo.dispose()
      nodesMat.dispose()
      edgesGeo.dispose()
      edgesMat.dispose()
      packetGeo.dispose()
      packetMat.dispose()
      ringGeo1.dispose()
      ringMat1.dispose()
      ringGeo2.dispose()
      ringMat2.dispose()
      shardGeo.dispose()
      shardMat.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [fallback])

  return (
    <div className="cyber-globe-3d" ref={containerRef} aria-hidden="true">
      {fallback && (
        <div className="cyber-globe-3d__fallback">
          <svg viewBox="0 0 320 320" fill="none">
            <circle cx="160" cy="160" r="105" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
            <ellipse cx="160" cy="160" rx="135" ry="52" transform="rotate(-18 160 160)" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1" />
            <ellipse cx="160" cy="160" rx="120" ry="44" transform="rotate(26 160 160)" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1" />
            <circle cx="160" cy="160" r="5" fill="currentColor" />
            <circle cx="94" cy="126" r="3.5" fill="currentColor" />
            <circle cx="228" cy="134" r="3.5" fill="currentColor" />
            <circle cx="132" cy="212" r="3.5" fill="currentColor" />
            <circle cx="204" cy="204" r="3.5" fill="currentColor" />
            <path d="M94 126L160 160L228 134M160 160L132 212M160 160L204 204" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" />
          </svg>
        </div>
      )}
      <div className="cyber-globe-3d__caption">
        <span>CYBERचिनो / THREAT NETWORK</span>
        <span>LIVE 3D</span>
      </div>
    </div>
  )
}
