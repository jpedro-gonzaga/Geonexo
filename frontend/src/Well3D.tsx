import { useEffect, useRef, useState } from 'react'
import {
  AmbientLight, CanvasTexture, CylinderGeometry, DirectionalLight, DoubleSide, Group,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, RingGeometry,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { paint, regionBounds } from './acoustics'
import type { Inspection, Matrix, Region } from './api'

type Props = { data: Inspection; values: Matrix; range: [number, number]; region?: Region; uncertainty: boolean; reset: number; zoom: number; turn: number }

export default function Well3D({ data, values, range, region, uncertainty, reset, zoom, turn }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [unavailable, setUnavailable] = useState(false)
  const cameraControls = useRef<{ frame: () => void; zoom: (scale: number) => void; rotate: () => void } | null>(null)
  const lastTurn = useRef(turn)

  useEffect(() => {
    const container = host.current
    if (!container) return
    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setUnavailable(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(renderer.domElement)
    const contextLost = (event: Event) => { event.preventDefault(); setUnavailable(true) }
    renderer.domElement.addEventListener('webglcontextlost', contextLost)

    const scene = new Scene()
    const camera = new PerspectiveCamera(36, 1, 0.1, 50)
    camera.position.set(4, 2.65, 7)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.minDistance = 4
    controls.maxDistance = 15
    controls.enablePan = false

    const width = 1
    const height = 3.75
    const textureCanvas = document.createElement('canvas')
    paint(textureCanvas, values, range, uncertainty ? data : undefined)
    const texture = new CanvasTexture(textureCanvas)
    texture.colorSpace = SRGBColorSpace
    const wall = new CylinderGeometry(width, width, height, 120, 1, true)
    const material = new MeshStandardMaterial({ map: texture, side: DoubleSide, roughness: 0.9 })
    const group = new Group()
    group.add(new Mesh(wall, material))
    const rim = new RingGeometry(0.92, width, 120)
    const rimMaterial = new MeshStandardMaterial({ color: '#9b7242', side: DoubleSide })
    const ring = new Mesh(rim, rimMaterial)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = height / 2
    group.add(ring)
    const selection = region ? regionBounds(data, region) : null
    const selectionMesh = selection && new Mesh(
      new CylinderGeometry(1.006, 1.006, (selection.bottom - selection.top) * height, 60, 1, true,
        selection.left * 2 * Math.PI, (selection.right - selection.left) * 2 * Math.PI),
      new MeshBasicMaterial({ color: '#83d6a7', transparent: true, opacity: 0.56, depthWrite: false }),
    )
    if (selectionMesh && selection) {
      selectionMesh.position.y = height / 2 - (selection.top + selection.bottom) / 2 * height
      group.add(selectionMesh)
      const angle = (selection.left + selection.right) * Math.PI
      camera.position.set(8 * Math.sin(angle), 2.65, 8 * Math.cos(angle))
    }
    scene.add(group, new AmbientLight(0xffefd6, 2))
    const light = new DirectionalLight(0xfff5de, 2.2)
    light.position.set(-2, 6, 5)
    scene.add(light)
    controls.update()
    controls.saveState()
    const render = () => renderer.render(scene, camera)
    const resize = () => {
      const { clientWidth, clientHeight } = container
      if (!clientWidth || !clientHeight) return
      renderer.setSize(clientWidth, clientHeight)
      camera.aspect = clientWidth / clientHeight
      camera.updateProjectionMatrix()
      render()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    controls.addEventListener('change', render)
    cameraControls.current = {
      frame: () => controls.reset(),
      rotate: () => {
        camera.position.applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 4)
        controls.update()
      },
      zoom: (scale) => {
        const direction = new Vector3().subVectors(camera.position, controls.target)
        direction.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, 8.43 / scale)))
        camera.position.copy(controls.target).add(direction)
        controls.update()
      },
    }
    resize()
    return () => {
      cameraControls.current = null
      observer.disconnect()
      controls.removeEventListener('change', render)
      controls.dispose()
      renderer.domElement.removeEventListener('webglcontextlost', contextLost)
      selectionMesh?.geometry.dispose()
      selectionMesh?.material.dispose()
      wall.dispose()
      material.dispose()
      texture.dispose()
      rim.dispose()
      rimMaterial.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [data, values, range, region, uncertainty])

  useEffect(() => { cameraControls.current?.frame() }, [reset])
  useEffect(() => { cameraControls.current?.zoom(zoom) }, [zoom, data, values, range, region, uncertainty])
  useEffect(() => {
    if (turn !== lastTurn.current) cameraControls.current?.rotate()
    lastTurn.current = turn
  }, [turn])

  return <div className="model-host" ref={host} role="img" aria-label="Parede cilíndrica 3D do intervalo">
    {unavailable && <p role="status" className="webgl-status">3D indisponível neste navegador. Selecione 2D para continuar.</p>}
  </div>
}
