// CKB Pulse in 3D: repositories as blocks of light, people as avatars above them, each update a comet from the person
// to the project. Three ways to look: live, the last 24 hours, the last 7 days. The camera stays where the viewer puts it.
// Data: /api/state (7 days of compact history, highlights, groups), /api/stream (live), /api/repo (one project).
// three.js comes only when the scene is first shown (loadScene): the bars, what a phone shows, never need its 370 kB
import { WORDS, FAMILY, KIND_FAMILY, TAGS, groupName } from './words.js'
import { menuHtml, viewsHtml, shareTargets, accountHtml, accountOn } from './menu.js'
import { softwareRenderer } from './quality.js'
import { cardUrl, pullAction, handleTap } from './nav.js'

const DAY = 864e5
const IDLE_MS = 15000
const QUIET_MS = 10 * 60e3 // no update by people for this long: the day replays instead of a still scene
const REFRESH_MS = 10 * 60e3 // new projects, new organisations and the highlights come with a fresh state
const MOBILE = matchMedia('(max-width: 860px)').matches || matchMedia('(pointer: coarse)').matches
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
// the screen for calls (?screen=1, see index.html): large, no panels, nothing to click
const SCREEN = document.documentElement.classList.contains('screen')
const EMBED = document.documentElement.classList.contains('embed') // the scene alone, in the landing's frame; it keeps nothing in the browser
const $ = (id) => document.getElementById(id)
// a colour of the page's look (theme.css): the scene, the faces and the timeline are drawn in them
// the stage follows the page's look: the person's choice (data-theme) or else the device's
const lightQuery = matchMedia('(prefers-color-scheme: light)')
const isLight = () => { const a = document.documentElement.dataset.theme; return a ? a === 'light' : lightQuery.matches }
let LIGHT = false
const tok = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const store = { get: (k) => { try { return localStorage.getItem('ckbpulse.' + k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem('ckbpulse.' + k, v) } catch {} } }
// a phone shows the projects as bars unless the viewer picked the scene: its blocks are a few pixels there (2026-10-26)
const PHONE = matchMedia('(max-width: 860px)').matches
// the tidier layout on trial (?ui=next, see index.html): bars on every screen, a period button shows the whole period
// and only the play button replays it, the ticker only while it says something the panel does not
const NEXT = document.documentElement.classList.contains('next')
// bars or the scene is decided in index.html's head, which starts loading three.js there when the scene comes first
let VIEW = document.documentElement.dataset.firstView === '3d' ? '3d' : 'bars'
const wideBar = () => !document.documentElement.classList.contains('fpop')
const MEDAL = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 1h3.2l1.3 4.2-3.1 1.2zM14.5 1h-3.2L10 5.2l3.1 1.2z" fill="#e0533d"/><circle cx="10" cy="12.6" r="6.2" fill="#f3c23a" stroke="#a8740c" stroke-width="1.2"/><path d="M10 9.2l1.05 2.1 2.3.33-1.67 1.62.4 2.3L10 14.47l-2.08 1.08.4-2.3-1.67-1.62 2.3-.33z" fill="#fff4cc"/></svg>'

// ================= words =================
const browserLang = (navigator.language || '').toLowerCase()
// a shared link names its language (?lang=pt, ?lang=pt-PT, any case) and that wins over the one kept in this browser
const linkLang = ((new URLSearchParams(location.search).get('lang') || '').toLowerCase().slice(0, 2))
let LANG = WORDS[linkLang] ? linkLang : WORDS[store.get('lang')] ? store.get('lang') : browserLang.startsWith('zh') ? 'zh' : browserLang.startsWith('pt') ? 'pt' : 'en'
const t = (k, v) => String(WORDS[LANG][k] ?? WORDS.en[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v?.[x] ?? '')
const fam = (k) => KIND_FAMILY[k] || 'code'
const FAMS = Object.keys(FAMILY)
// the colour of a kind of work, from the page's tokens (--f-code ... --f-interest), read once per look
let famCache = null
const famColors = () => famCache || (famCache = Object.fromEntries(FAMS.map((f) => [f, tok(`--f-${f}`, FAMILY[f])])))
const kcol = (k) => famColors()[fam(k)]
const kvar = (k) => `var(--f-${fam(k)})` // in a page of HTML the colour is the token itself, so it follows the look without a redraw
// a kind of work is also a shape and a pattern, not the colour alone: data-f names the family for the stylesheet
const dataF = (k) => `data-f="${fam(k)}"`
const short = (name) => String(name || '').split('/').pop()
const gname = (g) => groupName(g, { ...WORDS.en, ...WORDS[LANG] })
const fmtClock = (x) => new Date(x).toLocaleTimeString(t('locale'), { hour: '2-digit', minute: '2-digit' })
const fmtDay = (x) => new Date(x).toLocaleDateString(t('locale'), { weekday: 'short' }) + ' ' + fmtClock(x)
function ago(x) {
  const s = (Date.now() - x) / 1000
  if (s < 60) return t('ago.now')
  if (s < 3600) return t('ago.min', { n: Math.floor(s / 60) })
  if (s < 86400) return t('ago.h', { n: Math.floor(s / 3600) })
  const d = Math.floor(s / 86400); return d === 1 ? t('ago.day') : t('ago.days', { n: d })
}
const cnt = (base, n) => t(base + (n === 1 ? '.1' : '.n'), { n })
// the words for the window on screen: the period, and the moment it ends when that is not now
const shown = (base) => { const wk = T.period === 'week' ? 'week' : 'day'; return T.mode === 'live' || T.mode === 'done' ? t(base + wk) : t(base + wk + 'At', { time: fmtDay(T.t) }) }
const when = () => shown('when.')

// ================= data =================
let S = null
let repos = [] // from the server, plus repos first seen live
let rows = [] // {t, k, r, a, b, title, c}
let actors = [] // [login, avatar]
const actorIdx = new Map()
const filt = { tag: null, fam: null, bots: true, mine: false }
// three ways to look: live, the last 24 hours, the last 7 days. A period plays from its start to now (mode replay),
// holds the full picture (done), then plays again; dragging the timeline pauses anywhere in the week
const PERIOD = { live: { span: DAY }, day: { span: DAY, ms: 90000 }, week: { span: 7 * DAY, ms: 120000 } }
const T = { mode: 'live', period: 'live', t: Date.now(), rate: 1, auto: false, chosen: false, doneAt: 0, autoAt: 0, lastLive: 0, lastUser: 0, ptr: 0, holdTicker: 0 }
const span = () => PERIOD[T.period].span
let introOpen = false
let hlPeriod = null // the highlights period picked by hand; until then it follows the period on screen

function actorOf(login, avatar) {
  if (!actorIdx.has(login)) { actorIdx.set(login, actors.length); actors.push([login, avatar || '', '']) }
  const i = actorIdx.get(login)
  if (avatar && !actors[i][1]) actors[i][1] = avatar
  return i
}
// avatars.githubusercontent.com answers by login with CORS open, so the image can become a WebGL texture
const ghAvatar = (login, avatar, s) => avatar ? avatar + (avatar.includes('?') ? '&' : '?') + 's=' + s : `https://avatars.githubusercontent.com/${encodeURIComponent(login || '')}?s=${s}`
const avatarUrl = (i) => ghAvatar(actors[i]?.[0], actors[i]?.[1], 96)
const stateRepo = (name) => S?.repos?.find((r) => r.name === name)

// ================= scene =================
// three.js, its add-ons and everything made with them arrive together on the first call; until then (and on a phone
// that keeps to the bars, always) has3d is false and every step of the scene is skipped
let THREE, CSS2DObject, RoundedBoxGeometry
let renderer, labelRenderer, scene, camera, controls, composer, bloom, glowTex, peopleGroup, ringGeo, ray, ptr, home
let tmpM, tmpQ, tmpS, tmpP, tmpC, tmpL, DORMANT, BOTCELL, PAPER, ground, grid, hemi, sun
let has3d = false, sceneLoading = null, useBloom = true
// How hard the scene works. It used to redraw every frame, always, and with nothing moving that was the whole cost of
// leaving the page open (2026-11-18). Now it draws flat out while something moves (a comet, the camera, a block
// settling, the pointer, a change of what is shown) and at a slow beat otherwise. A weak device (no GPU, or frames
// over budget) also loses the bloom, draws at pixel ratio 1 and holds still between events: the same picture, calmer.
// ?quality=low or ?quality=high decides by hand.
let weak = false, lastDraw = 0, activeUntil = 0, settling = true, wasBusy = false
const wake = (ms = 700) => { activeUntil = Math.max(activeUntil, performance.now() + ms) }
const calm = () => REDUCED || weak
const BEAT = 1000 / 12, BEAT_CALM = 500, BEAT_COVERED = 1000 / 6 // ms between draws when nothing moves
function probeWeak() {
  const forced = new URLSearchParams(location.search).get('quality')
  if (forced === 'low') return true
  if (forced === 'high') return false
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return softwareRenderer(name)
  } catch { return false }
}
function loadScene() {
  sceneLoading ||= Promise.all([
    import('three'), import('three/addons/controls/OrbitControls.js'), import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'), import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'), import('three/addons/geometries/RoundedBoxGeometry.js'),
    import('three/addons/renderers/CSS2DRenderer.js'),
  ]).then(([three, oc, ec, rp, ub, op, rb, css]) => {
    THREE = three; RoundedBoxGeometry = rb.RoundedBoxGeometry; CSS2DObject = css.CSS2DObject
    makeScene({ OrbitControls: oc.OrbitControls, EffectComposer: ec.EffectComposer, RenderPass: rp.RenderPass, UnrealBloomPass: ub.UnrealBloomPass, OutputPass: op.OutputPass, CSS2DRenderer: css.CSS2DRenderer })
    has3d = true
  }).catch((err) => { sceneLoading = null; throw err }) // offline for a moment: the next call tries again
  return sceneLoading
}
function makeScene({ OrbitControls, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, CSS2DRenderer }) {
  weak = probeWeak()
  if (weak) useBloom = false
  renderer = new THREE.WebGLRenderer({ antialias: !MOBILE && !weak, powerPreference: weak ? 'default' : 'high-performance' })
  renderer.setPixelRatio(weak ? 1 : Math.min(devicePixelRatio, MOBILE ? 1.5 : 2))
  renderer.setSize(innerWidth, innerHeight)
  renderer.toneMapping = isLight() ? THREE.NoToneMapping : THREE.NeutralToneMapping // keeps hues saturated; ACES washed the cells into pastel. On paper the colours are the ink's own
  $('stage').appendChild(renderer.domElement)
  labelRenderer = new CSS2DRenderer()
  labelRenderer.setSize(innerWidth, innerHeight)
  Object.assign(labelRenderer.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' })
  $('stage').appendChild(labelRenderer.domElement)

  scene = new THREE.Scene()
  LIGHT = isLight()
  scene.background = new THREE.Color(tok('--bg', '#0a0907'))
  scene.fog = new THREE.FogExp2(tok('--bg', '#07090a'), 0.011)
  camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 600)
  // the view only moves when the viewer moves it (or opens something to look at)
  controls = new OrbitControls(camera, renderer.domElement)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, autoRotate: false, maxPolarAngle: 1.33, minDistance: 5, enablePan: true, screenSpacePanning: false })
  controls.addEventListener('start', () => { T.lastUser = Date.now(); flight = null; wake(1600) })
  controls.addEventListener('end', () => wake(1600)) // the damping carries on after the hand lets go
  controls.addEventListener('change', () => wake(300))

  hemi = new THREE.HemisphereLight(tok('--sky', '#cfdcb6'), tok('--bg', '#0a0c08'), 0.45)
  scene.add(hemi)
  sun = new THREE.DirectionalLight('#ffffff', 0.85)
  sun.position.set(30, 60, 20)
  scene.add(sun)
  rig()
  ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshBasicMaterial({ color: tok('--bg', '#080b06') })) // flat: lit, it was the same colour to within one level, and the costliest thing on a software renderer
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02
  scene.add(ground)
  makeGrid()

  if (!weak) { // a weak device never draws the bloom, so it does not pay for its buffers either
    composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), MOBILE ? 0.85 : 1.05, 0.6, 0.42)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())
  }

  // glow sprite texture for comets and sparks
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  glowTex = new THREE.CanvasTexture(c)

  tmpM = new THREE.Matrix4(); tmpQ = new THREE.Quaternion(); tmpS = new THREE.Vector3(); tmpP = new THREE.Vector3(); tmpC = new THREE.Color(); tmpL = new THREE.Color()
  DORMANT = new THREE.Color(tok('--dormant', '#1c2412')); BOTCELL = new THREE.Color(tok('--botcell', '#3b4330')); PAPER = new THREE.Color(tok('--bg', '#0a0907'))
  peopleGroup = new THREE.Group()
  scene.add(peopleGroup)
  ringGeo = new THREE.RingGeometry(0.8, 1, 64)
  home = { p: new THREE.Vector3(), t: new THREE.Vector3() }

  // a click on a block or a face opens it; a drag only moves the view
  ray = new THREE.Raycaster(); ptr = new THREE.Vector2()
  renderer.domElement.addEventListener('pointermove', (e) => { ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ptrPx.x = e.clientX; ptrPx.y = e.clientY; ptrPx.in = true; wake(400) })
  renderer.domElement.addEventListener('pointerleave', () => { ptrPx.in = false; $('tip').hidden = true })
  renderer.domElement.addEventListener('pointerdown', (e) => { wake(800); down = { x: e.clientX, y: e.clientY, t: performance.now() }; ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); openFilters(false); closeSearch() })
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (SCREEN || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 450) return
    ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
    const pick = pickAt()
    if (pick.person) openPerson(actorIdx.get(pick.person))
    else if (pick.cell >= 0) openRepo(pick.cell)
  })
}
// the light on a dark stage is bright; on paper the blocks keep their own colours, lit just enough to show their sides
const rig = () => { scene.fog.density = LIGHT ? 0.0035 : 0.011; hemi.intensity = LIGHT ? 0.9 : 0.45; sun.intensity = LIGHT ? 0.55 : 0.85; renderer.toneMapping = LIGHT ? THREE.NoToneMapping : THREE.NeutralToneMapping }
const blend = () => (LIGHT ? THREE.NormalBlending : THREE.AdditiveBlending) // light on dark adds up; ink on paper covers
function makeGrid() {
  grid = new THREE.GridHelper(400, 308, tok('--edge', '#1f2b12'), tok('--edge-soft', '#11180a'))
  grid.material.transparent = true; grid.material.opacity = 0.55
  scene.add(grid)
}
// the look changed (the person chose one, or the device switched): the stage takes the new tokens, and what was drawn from
// the old ones is drawn again
function restage() {
  famCache = null
  if (!has3d || isLight() === LIGHT) return
  LIGHT = isLight()
  const bg = tok('--bg', '#0a0907')
  scene.background.set(bg); scene.fog.color.set(bg); ground.material.color.set(bg); PAPER.set(bg)
  hemi.color.set(tok('--sky', '#cfdcb6')); hemi.groundColor.set(bg); rig()
  scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); makeGrid()
  DORMANT.set(tok('--dormant', '#1c2412')); BOTCELL.set(tok('--botcell', '#3b4330'))
  for (const tex of texCache.values()) tex.dispose()
  texCache.clear()
  for (const [login, sp] of sprites) { const a = actorIdx.get(login); if (a !== undefined) { sp.material.map = avatarTexture(login, actors[a][1]); sp.material.needsUpdate = true } }
  if (repos.length) { computeWindow(); feed(); drawBars(); drawHead(); renderHighlights(); placeBadges(); if (listShown && !$('drawer').hidden) renderList() }
  wake(1500)
}
new MutationObserver(restage).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
lightQuery.addEventListener?.('change', restage)
// the scene's first picture, once both the state and three.js are in: the blocks, the camera coming down, faces, medals
let sceneShown = false
function sceneStart() {
  if (!has3d || !repos.length || sceneShown || VIEW !== '3d') return
  sceneShown = true
  buildCells(); computeWindow(); updateLayout(); setHome()
  camera.position.copy(home.p).multiplyScalar(1.4); controls.target.set(0, 0, 0)
  flight = { from: { p: camera.position.clone(), t: new THREE.Vector3() }, to: { p: home.p.clone(), t: home.t.clone() }, t: 0 }
  placeBadges()
  if (EMBED && parent !== window) setTimeout(() => parent.postMessage({ pulse: 'ready' }, location.origin), 1800) // the camera has come down by then
}

// ================= cells =================
const PITCH = 1.3
let mesh = null
const cell = [] // per repo: {x, z, h, hT, glow, flash: Color, base: Color, dim, dimT, hover, born}
const groupLabels = []
const groupCenter = new Map()
let layoutR = 20

function spiral(n) {
  // grid slots ordered from the centre outwards, so the busiest repos sit in the middle of their cluster
  const cols = Math.ceil(Math.sqrt(n)), rowsN = Math.ceil(n / cols)
  const slots = []
  for (let r = 0; r < rowsN; r++) for (let c = 0; c < cols; c++) slots.push([c - (cols - 1) / 2, r - (rowsN - 1) / 2])
  slots.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]))
  return { slots: slots.slice(0, n), w: cols * PITCH, d: rowsN * PITCH }
}
// the independent builders by language: each language its own small grid, the largest first, packed into rows, so the
// big cluster reads as neighbourhoods (TypeScript, Rust, ...) instead of one mass. Languages with few repositories share
// one "other" grid. Slots come back in the order of the list returned
function neighbourhoods(list) {
  const by = new Map()
  for (const i of list) { const l = repos[i].lang || ''; if (!by.has(l)) by.set(l, []); by.get(l).push(i) }
  const big = [...by.entries()].filter(([l, v]) => l && v.length >= 4).sort((a, b) => b[1].length - a[1].length)
  if (big.length < 2) return { ...spiral(list.length), list, subs: [] }
  const inBig = new Set(big.flatMap(([, v]) => v)), rest = list.filter((i) => !inBig.has(i))
  const parts = [...big.map(([l, v]) => ({ name: l, list: v })), ...(rest.length ? [{ name: '', list: rest }] : [])]
  for (const p of parts) Object.assign(p, spiral(p.list.length))
  const GAP = 1.7, target = Math.sqrt(list.length) * PITCH * 1.45
  const rowsOut = [[]]
  let x = 0
  for (const p of parts) { const r = rowsOut.at(-1); if (r.length && x + p.w > target) { rowsOut.push([p]); x = p.w + GAP } else { r.push(p); x += p.w + GAP } }
  const rowW = (r) => r.reduce((t, p) => t + p.w, 0) + GAP * (r.length - 1), rowD = (r) => Math.max(...r.map((p) => p.d))
  const w = Math.max(...rowsOut.map(rowW)), d = rowsOut.reduce((t, r) => t + rowD(r), 0) + GAP * (rowsOut.length - 1)
  const slots = [], out = [], subs = []
  let z = -d / 2
  for (const r of rowsOut) {
    const rd = rowD(r)
    let cx = -rowW(r) / 2
    for (const p of r) {
      const px = cx + p.w / 2, pz = z + rd / 2
      p.list.forEach((ri, k) => { const [sx, sz] = p.slots[k]; out.push(ri); slots.push([px / PITCH + sx, pz / PITCH + sz]) })
      subs.push({ name: p.name, n: p.list.length, x: px, z: pz + p.d / 2 })
      cx += p.w + GAP
    }
    z += rd + GAP
  }
  return { slots, w, d, list: out, subs }
}
const subLabels = []
const subText = (div) => { div.textContent = `${div.dataset.name || t('g.other')} · ${cnt('prj', +div.dataset.n)}` }
const isNewGroup = (g) => !!S?.groups?.find((x) => x.name === g)?.isNew
// at rest a group shows its name; the count comes with the zoom (.zoomed on the label layer, see cull)
function labelText(div) { div.innerHTML = `${esc(gname(div.dataset.g))}<span class="c"> · ${cnt('prj', +div.dataset.n)}</span>${isNewGroup(div.dataset.g) ? `<em>${esc(t('new.org'))}</em>` : ''}` }
const QUIET_MIN = 3 // groups with fewer projects, and the languages, are named only when the viewer has zoomed in
function buildCells() {
  if (!sceneShown) return
  wake(2000)
  if (mesh) { scene.remove(mesh); mesh.geometry.dispose() }
  for (const l of [...groupLabels, ...subLabels]) l.parent?.remove(l)
  groupLabels.length = 0; subLabels.length = 0; groupCenter.clear(); cell.length = 0
  if (!repos.length) return
  const groups = new Map()
  repos.forEach((r, i) => { if (!groups.has(r.group)) groups.set(r.group, []); groups.get(r.group).push(i) })
  const weekly = new Array(repos.length).fill(0)
  for (const w of rows) if (w.r >= 0 && !w.b) weekly[w.r]++
  const clusters = [...groups.entries()].map(([g, list]) => { list.sort((a, b) => weekly[b] - weekly[a] || (repos[b].pushedAt || '').localeCompare(repos[a].pushedAt || '')); const lay = g === 'builders' ? neighbourhoods(list) : { ...spiral(list.length), list, subs: [] }; return { g, ...lay } })
  const center = clusters.find((c) => c.g === 'builders') || clusters.sort((a, b) => b.list.length - a.list.length)[0]
  const ring = clusters.filter((c) => c !== center).sort((a, b) => b.list.length - a.list.length)
  const place = (c, cx, cz) => { c.cx = cx; c.cz = cz; c.list.forEach((ri, k) => { const [sx, sz] = c.slots[k]; cell[ri] = { x: cx + sx * PITCH, z: cz + sz * PITCH } }) }
  place(center, 0, 0)
  const half = (c) => Math.hypot(c.w, c.d) / 2
  const R = half(center) + Math.max(...ring.map(half), 2) + 3.5
  const total = ring.reduce((s, c) => s + Math.max(c.w, c.d) + 3, 0)
  let ang = -Math.PI / 2
  const step = (2 * Math.PI) / Math.max(total, 2 * Math.PI * R / 1.6)
  for (const c of ring) {
    const sp = (Math.max(c.w, c.d) + 3) * step
    ang += sp / 2
    place(c, Math.cos(ang) * R, Math.sin(ang) * R)
    ang += sp / 2
  }
  layoutR = R + Math.max(...ring.map(half), 2)
  for (const c of clusters) {
    groupCenter.set(c.g, { x: c.cx, z: c.cz, r: half(c) })
    const div = document.createElement('div')
    div.className = 'lbl culled' // born hidden: the next cull shows it only where it covers nothing
    div.dataset.g = c.g; div.dataset.n = c.list.length
    labelText(div)
    const o = new CSS2DObject(div)
    o.position.set(c.cx, 0.2, c.cz + c.d / 2 + 1.1)
    // above the on-chain tags, which crowd the core organisations and hid "Nervos core" (2026-10-29); under the stars
    o.userData.prio = 650 + c.list.length / 1000
    o.userData.zoom = c.list.length < QUIET_MIN && !isNewGroup(c.g)
    scene.add(o); groupLabels.push(o)
    // the neighbourhoods' names, under the group's own in priority: a small screen keeps only the group
    if (!MOBILE) for (const sb of c.subs) {
      const sd = document.createElement('div')
      sd.className = 'lbl sub culled'; sd.dataset.name = sb.name; sd.dataset.n = sb.n
      subText(sd)
      const so = new CSS2DObject(sd)
      so.position.set(c.cx + sb.x, 0.2, c.cz + sb.z + 0.7)
      so.userData.prio = 60 + sb.n
      so.userData.zoom = true
      scene.add(so); subLabels.push(so)
    }
  }
  const geo = new RoundedBoxGeometry(1, 1, 1, 2, 0.14)
  geo.translate(0, 0.5, 0)
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.1 })
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vColor.rgb * 0.95;') }
  mesh = new THREE.InstancedMesh(geo, mat, repos.length + 64)
  mesh.count = repos.length
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((repos.length + 64) * 3), 3)
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  scene.add(mesh)
  repos.forEach((r, i) => { Object.assign(cell[i], { h: 0.01, hT: 0.25, glow: 0, flash: new THREE.Color('#ffffff'), base: DORMANT.clone(), dim: 1, dimT: 1, hover: 0, born: performance.now() + Math.hypot(cell[i].x, cell[i].z) * 18 }) })
}
function addRepo(r) {
  // a repository first seen live: a new cell on the outer ring
  const i = repos.length
  repos.push(r)
  const a = Math.random() * Math.PI * 2, R = layoutR + 3
  if (sceneShown) cell[i] = { x: Math.cos(a) * R, z: Math.sin(a) * R, h: 0.01, hT: 0.4, glow: 0, flash: new THREE.Color('#fff'), base: DORMANT.clone(), dim: 1, dimT: 1, hover: 0, born: performance.now() }
  if (mesh && i < mesh.instanceMatrix.count) mesh.count = repos.length
  return i
}

// ================= the window on screen =================
// per project: updates by people (n), automatic ones (b), the last kind, which families (bits), how many of each (fc) and
// who did them (who)
const W = { n: [], b: [], last: [], bits: [], fc: [], who: [], people: new Map(), day: 0, bots: 0, fams: {} }
function computeWindow() {
  const t1 = T.t, t0 = t1 - span(), scale = T.period === 'week' ? 0.3 : 1
  W.n = new Array(repos.length).fill(0); W.b = new Array(repos.length).fill(0); W.last = new Array(repos.length).fill(null); W.bits = new Array(repos.length).fill(0)
  W.fc = []; W.who = []
  W.people = new Map(); W.day = 0; W.bots = 0; W.fams = {}; W.mine = new Array(repos.length).fill(0)
  for (const w of rows) {
    if (w.t > t1) break
    if (w.t < t0 || w.r < 0) continue
    if (w.b) { W.b[w.r]++; W.bots++; continue }
    const f = fam(w.k), fi = FAMS.indexOf(f)
    W.n[w.r]++; W.last[w.r] = w.k; W.day++; W.bits[w.r] |= 1 << fi
    const fc = (W.fc[w.r] ||= new Array(FAMS.length).fill(0)); fc[fi]++
    const who = (W.who[w.r] ||= new Map()); who.set(w.a, (who.get(w.a) || 0) + 1)
    W.people.set(w.a, (W.people.get(w.a) || 0) + 1)
    if (followsPerson(actors[w.a]?.[0])) W.mine[w.r] = 1
    W.fams[f] = (W.fams[f] || 0) + 1
  }
  let changed = false // the window slides every second or so: it wakes the scene only when a block's target moved
  repos.forEach((r, i) => {
    const c = cell[i]
    if (!c) return
    const was = c.hT, wasHex = c.base.getHex()
    if (W.n[i]) { const n = W.n[i] * scale; (LIGHT ? c.base.copy(DORMANT).lerp(tmpL.set(kcol(W.last[i])), 0.62 + Math.min(0.38, 0.08 * n)) : c.base.set(kcol(W.last[i])).multiplyScalar(0.55 + Math.min(0.9, 0.12 * n))); c.hT = 0.45 + 0.85 * Math.log2(1 + n) }
    else if (W.b[i]) { c.base.copy(BOTCELL); c.hT = 0.32 }
    else { c.base.copy(DORMANT); c.hT = 0.22 }
    if (Math.abs(c.hT - was) > 1e-4 || c.base.getHex() !== wasHex) changed = true
  })
  if (changed) wake(1200)
  applyFilter()
  filterCounts(); if (VIEW === '3d') people()
  if (listShown && T.period !== listPeriod && !$('drawer').hidden) renderList()
}
function matches(ri, k, a) {
  if (ri < 0) return false
  if (filt.tag && !(repos[ri].tags || []).includes(filt.tag)) return false
  if (filt.mine && !followsRepo(repos[ri].name) && !(a != null ? followsPerson(actors[a]?.[0]) : W.mine[ri])) return false
  if (filt.fam && k) return fam(k) === filt.fam
  if (filt.fam) return !!(W.bits[ri] & (1 << FAMS.indexOf(filt.fam)))
  return true
}
const filtering = () => !!(filt.tag || filt.fam || filt.mine)
function applyFilter() { repos.forEach((r, i) => { const c = cell[i]; if (!c) return; const d = !filtering() ? 1 : matches(i) ? 1 : 0.12; if (d !== c.dimT) { c.dimT = d; wake(900) } }); renderBars(); kpis() }

// ================= numbers =================
const tween = new Map()
function setNum(id, v) {
  const el = $(id), from = +el.dataset.v || 0
  el.dataset.v = v
  tween.set(id, { from, to: v, t0: performance.now() })
}
function stepTweens(now) {
  for (const [id, tw] of tween) {
    const k = Math.min(1, (now - tw.t0) / 700)
    $(id).textContent = Math.round(tw.from + (tw.to - tw.from) * (1 - Math.pow(1 - k, 3)))
    if (k >= 1) tween.delete(id)
  }
}
function kpis() {
  if (!filtering()) {
    setNum('k-day', W.day); setNum('k-people', W.people.size); setNum('k-active', W.n.filter(Boolean).length)
    $('k-cap').textContent = shown('k.')
    return
  }
  // with a filter on, the counts are what it keeps, and the line under them says of how many (until 2026-11-02 they
  // stayed at the whole while the filter was on)
  const t1 = T.t, t0 = t1 - span(), people = new Set(), projects = new Set()
  let day = 0
  for (const w of rows) { if (w.t > t1) break; if (w.t < t0 || w.r < 0 || w.b || !matches(w.r, w.k, w.a)) continue; day++; people.add(w.a); projects.add(w.r) }
  setNum('k-day', day); setNum('k-people', people.size); setNum('k-active', projects.size)
  $('k-cap').textContent = `${t('k.of', { n: W.day.toLocaleString(t('locale')) })} · ${shown('k.')}`
}

// ================= filters =================
// built once per language, so an open topic list is never rebuilt under the finger; the counts update in place
function buildFilters() {
  $('fams').innerHTML = `<button type="button" data-fam="">${esc(t('f.all'))}</button>` +
    FAMS.map((f) => `<button type="button" data-fam="${f}"><i data-f="${f}" style="background-color:var(--f-${f})"></i>${esc(t('fam.' + f))}<b></b></button>`).join('')
  $('topic').innerHTML = `<option value="">${esc(t('topic.all'))}</option>` + TAGS.map((g) => `<option value="${esc(g)}">${esc(t('tag.' + g))}</option>`).join('')
  $('topic').value = filt.tag || ''
  syncFilters(); filterCounts()
}
function syncFilters() {
  for (const b of $('fams').querySelectorAll('button')) b.setAttribute('aria-pressed', String((b.dataset.fam || null) === filt.fam))
  $('topic').classList.toggle('on', !!filt.tag)
  $('bots').setAttribute('aria-pressed', String(filt.bots))
  $('mine').setAttribute('aria-pressed', String(filt.mine))
  const mineWas = $('mine-row').hidden
  $('mine-row').hidden = !follows.repos.size && !follows.people.size && !filt.mine
  if (mineWas !== $('mine-row').hidden) updateLayout()
  const n = (filt.fam ? 1 : 0) + (filt.tag ? 1 : 0) + (filt.bots ? 0 : 1) + (filt.mine ? 1 : 0)
  $('filt-n').hidden = !n; $('filt-n').textContent = n
}
function filterCounts() {
  for (const b of $('fams').querySelectorAll('button[data-fam]')) { const x = b.querySelector('b'); if (x) x.textContent = W.fams[b.dataset.fam] || 0 }
  $('bots-n').textContent = W.bots
}
$('fams').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return
  const f = b.dataset.fam || null
  filt.fam = filt.fam === f ? null : f
  syncFilters(); applyFilter(); feed()
})
$('topic').addEventListener('change', () => { filt.tag = $('topic').value || null; syncFilters(); applyFilter(); feed() })
$('bots').addEventListener('click', () => { filt.bots = !filt.bots; syncFilters() })
$('mine').addEventListener('click', () => { filt.mine = !filt.mine; syncFilters(); applyFilter(); feed() })
function openFilters(on) {
  $('filters').classList.toggle('open', on)
  $('btn-filters').setAttribute('aria-expanded', String(on))
  if (on) closeSearch()
}
$('btn-filters').addEventListener('click', () => openFilters(!$('filters').classList.contains('open')))
$('filters-done').addEventListener('click', () => openFilters(false))

// ================= side panel: latest and highlights =================
// during a replay the list is drawn again every 0.4 s (auto): only when it changed, and not under a pointer or a focus,
// or a click lands on an element that is gone (about half of the clicks failed at 100 ms, 2026-11-18)
let feedSig = ''
function feed(auto = false) {
  if (auto && ($('feed').matches(':hover') || $('feed').contains(document.activeElement))) return
  const list = []
  for (let i = rows.length - 1; i >= 0 && list.length < 60; i--) {
    const w = rows[i]
    if (w.t > T.t || w.b || w.r < 0) continue
    if (filtering() && !matches(w.r, w.k, w.a)) continue
    list.push(w)
  }
  const sig = list.map((w) => rows.indexOf(w)).join(',') + '|' + LANG
  if (auto && sig === feedSig && $('feed').children.length) return
  feedSig = sig
  $('feed').innerHTML = list.map((w) => feedItem(w, false)).join('')
}
// one plain sentence per update: who, what, which project; the GitHub title underneath
function feedItem(w, isNew) {
  const r = repos[w.r]
  const title = w.title ? `<div class="title">${w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener">${esc(w.title)}</a>` : esc(w.title)}</div>` : ''
  const did = t('v.' + w.k, { repo: `<button type="button" class="repo" data-repo="${w.r}">${esc(short(r.name))}</button>` })
  return `<li class="${isNew ? 'new' : ''}"><button type="button" class="who" data-person="${w.a}" aria-label="${esc(actors[w.a][0])}"><img src="${esc(avatarUrl(w.a))}" alt="" loading="lazy"></button><div><div class="what"><button type="button" class="actor" data-person="${w.a}">${esc(actors[w.a][0])}</button> ${did}</div>${title}<div class="meta"><i class="k" ${dataF(w.k)} style="background-color:${kvar(w.k)}"></i>${T.mode === 'live' || T.mode === 'done' ? ago(w.t) : fmtDay(w.t)} · ${esc(gname(r.group))}</div></div></li>`
}
$('feed').addEventListener('click', (e) => { const r = e.target.closest('[data-repo]'); if (r) return openRepo(+r.dataset.repo); const p = e.target.closest('[data-person]'); if (p) openPerson(+p.dataset.person) })
function showTab(name) {
  for (const x of document.querySelectorAll('.tabs [data-tab]')) { x.setAttribute('aria-selected', String(x.dataset.tab === name)); x.tabIndex = x.dataset.tab === name ? 0 : -1 }
  for (const p of document.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== name
  $('side').classList.remove('closed')
}
for (const b of document.querySelectorAll('.tabs [data-tab]')) b.addEventListener('click', () => showTab(b.dataset.tab))
// the tabs move with the arrow keys, the way screen readers present them
document.querySelector('.tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
  const xs = [...document.querySelectorAll('.tabs [data-tab]')], k = xs.indexOf(e.target.closest('[data-tab]'))
  if (k < 0) return
  const to = xs[(k + (e.key === 'ArrowRight' ? 1 : xs.length - 1)) % xs.length]
  e.preventDefault(); showTab(to.dataset.tab); to.focus()
})
$('btn-side').addEventListener('click', () => $('side').classList.toggle('closed'))
if (MOBILE) $('side').classList.add('closed')
// on a phone the panel is a sheet at the bottom: drag its tab bar to any height between a peek and almost the whole
// screen, and it snaps to the peek, to a half or to the top. A tap on a tab still switches it. The ticker and the
// scene follow its height
let sheetUp = null
if (MOBILE) {
  const PEEK = 46, bar = $('side').querySelector('.tabs')
  const limit = () => innerHeight - box('.top').bottom - 150
  // past half the screen the sheet is for reading: the ticker steps aside
  const setSheet = (h) => { document.documentElement.style.setProperty('--sheet', `${Math.round(h)}px`); document.body.classList.toggle('sheet-tall', h > innerHeight * 0.45); updateView() }
  sheetUp = () => { $('side').classList.remove('closed'); setSheet(limit()) }
  let drag = null, dragEnd = 0
  bar.addEventListener('pointerdown', (e) => { drag = { y: e.clientY, h: $('side').getBoundingClientRect().height, moved: false } })
  addEventListener('pointermove', (e) => {
    if (!drag) return
    const dy = drag.y - e.clientY
    if (!drag.moved && Math.abs(dy) < 6) return
    drag.moved = true
    $('side').classList.remove('closed'); $('side').classList.add('dragging')
    setSheet(Math.max(PEEK, Math.min(limit(), drag.h + dy)))
  })
  const end = () => {
    if (!drag) return
    const d = drag; drag = null
    $('side').classList.remove('dragging')
    if (!d.moved) return
    dragEnd = performance.now()
    const h = $('side').getBoundingClientRect().height, half = Math.min(innerHeight * 0.4, limit())
    const [, to, peek] = [[PEEK, 0, true], [half, half], [limit(), limit()]].map(([v, t, pk]) => [Math.abs(v - h), t, pk]).sort((a, b) => a[0] - b[0])[0]
    // dragged shut, it opens again at its first height and not at the peek it was dragged down to
    if (peek) { $('side').classList.add('closed'); document.body.classList.remove('sheet-tall'); document.documentElement.style.removeProperty('--sheet') } else setSheet(to)
  }
  addEventListener('pointerup', end); addEventListener('pointercancel', end)
  // the click a drag ends with is not a tap. A drag that ends off the bar has no click, so only one that comes at once
  // is dropped; a flag kept until the next click ate the next real tap on a tab
  // (dragEnd starts at 0: without the first test, a tab clicked in the page's first 300 ms was dropped, as a shared
  // ?h= link does on a fast load, measured 136 ms on 2026-11-01)
  bar.addEventListener('click', (e) => { if (dragEnd && performance.now() - dragEnd < 300) { dragEnd = 0; e.stopPropagation(); e.preventDefault() } }, true)
  $('side').addEventListener('transitionend', updateView)
}

// the most active projects, people and organisations of the last day, week and month, from the server
// reviewers and merged are the work-type medals next to the volume ones (2026-11-18); ai is the list of accounts that declare themselves AI
const HL_CATS = [['repos', 'repo'], ['commits', 'repo'], ['pushes', 'repo'], ['people', 'person'], ['peopleCommits', 'person'], ['reviewers', 'person'], ['merged', 'person'], ['orgs', 'org'], ['operators', 'person'], ['ai', 'person']]
// the mark an account carries: IA for an AI account, Operator for the people behind Pulse
const tagOf = (flag) => (flag === 'ai' ? `<em class="tag tag-ai" title="${esc(t('ai.note'))}">${esc(t('tag.ai'))}</em>` : flag === 'op' ? `<em class="tag tag-op" title="${esc(t('op.note'))}">${esc(t('tag.op'))}</em>` : '')
const flagOfLogin = (login) => actors[actorIdx.get(login)]?.[2] || ''
const hlKey = () => hlPeriod || (T.period === 'week' ? 'week' : 'day')
let hlShown = null
function renderHighlights() {
  renderTrend()
  const L = S?.leaders; if (!L) return
  const k = hlShown = hlKey()
  for (const b of $('hl-period').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.h === k))
  $('hl-digest').href = `digest?p=${k}&lang=${LANG}`; $('hl-digest').textContent = t('h.digest')
  $('hl').innerHTML = HL_CATS.map(([cat, type]) => {
    const items = (L[k]?.[cat] || []).filter((x) => x[1] > 0).map(([name, n, av], i) => {
      const rk = `<span class="rk">${i === 0 ? MEDAL : i + 1}</span>`
      const said = (label) => `aria-label="${esc(`${i + 1}. ${label}: ${n}`)}"`
      if (type === 'repo') return `<li><button type="button" class="row" data-repo-name="${esc(name)}" ${said(`${short(name)}, ${gname(stateRepo(name)?.group || '')}`)}>${rk}<i class="sw" ${dataF(stateRepo(name)?.lastKind)} style="background-color:${kvar(stateRepo(name)?.lastKind)}"></i><span>${esc(short(name))}<small>${esc(gname(stateRepo(name)?.group || ''))}</small></span><b>${n}</b></button></li>`
      if (type === 'person') return `<li><button type="button" class="row" data-login="${esc(name)}" data-avatar="${esc(av || '')}" ${said(name)}>${rk}<img src="${esc(ghAvatar(name, av, 48))}" alt="" loading="lazy"><span>${esc(name)}${tagOf(cat === 'ai' ? 'ai' : cat === 'operators' ? 'op' : flagOfLogin(name))}</span><b>${n}</b></button></li>`
      return `<li><button type="button" class="row" data-group="${esc(name)}" ${said(gname(name))}>${rk}<i class="sw"></i><span>${esc(gname(name))}</span><b>${n}</b></button></li>`
    }).join('')
    if ((cat === 'ai' || cat === 'operators') && !items) return ''
    return `<h3>${esc(t('h.' + cat))}</h3>${cat === 'ai' ? `<p class="hint">${esc(t('ai.note'))}</p>` : cat === 'operators' ? `<p class="hint">${esc(t('op.list'))}</p>` : ''}<ol class="hl">${items || `<li class="none">${esc(t('h.empty'))}</li>`}</ol>`
  }).join('')
}
$('hl-period').addEventListener('click', (e) => { const b = e.target.closest('[data-h]'); if (b) { hlPeriod = b.dataset.h; renderHighlights() } })
$('hl').addEventListener('click', (e) => {
  const li = e.target.closest('.row'); if (!li) return
  if (li.dataset.repoName) { const i = repos.findIndex((r) => r.name === li.dataset.repoName); if (i >= 0) openRepo(i) }
  if (li.dataset.login) openPerson(actorOf(li.dataset.login, li.dataset.avatar))
  if (li.dataset.group) { const c = groupCenter.get(li.dataset.group); if (c) flyTo(c.x, c.z, Math.max(16, c.r * 3.2)) }
})
// active developers per month over two years, from commits (the server reads GitHub's contributor statistics)
const monthName = (m) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(t('locale'), { month: 'long', year: 'numeric', timeZone: 'UTC' })
function monthBars(list, key, hi) {
  const max = Math.max(1, ...list.map((x) => x[key])), bw = 300 / list.length
  return list.map((x, i) => { const h = (x[key] / max) * 56; return `<rect x="${(i * bw + 0.6).toFixed(1)}" y="${(60 - Math.max(1, h)).toFixed(1)}" width="${(bw - 1.2).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="1" style="fill:var(${i === hi ? '--fg' : '--mut'})"><title>${esc(monthName(x.month))}: ${x[key]}</title></rect>` }).join('')
}
function renderTrend() {
  const T2 = S?.trends
  if (!T2 || !T2.repos) { $('trend').innerHTML = ''; return }
  const ms = T2.months, last = ms.length - 2, m = ms[last], ago = ms[last - 12]
  $('trend').innerHTML = `<h3>${esc(t('t.title'))}</h3><svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">${monthBars(ms, 'devs', last)}</svg>
<div class="t-axis"><span>${esc(monthName(ms[0].month))}</span><span>${esc(monthName(ms[ms.length - 1].month))}</span></div>
<p class="t-line">${esc(t('t.line', { devs: m.devs, month: monthName(m.month), newDevs: m.newDevs, yearAgo: ago ? ago.devs : 0 }))}</p>${S.rhythm ? `<p class="t-line">${esc(t('rh.line', { commits: S.rhythm.commits, median: S.rhythm.median }))}</p>` : ''}
<p class="hint">${esc(T2.repos < T2.of ? t('t.counting', { repos: T2.repos, of: T2.of }) : t('t.source'))}</p>`
}

// what the project runs on mainnet: per contract, the CKB in cells that use it, transactions when known, the last use
const ckbAmount = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n)
function onchainBlock(list) {
  if (!list?.length) return ''
  return `<h3>${esc(t('oc.title'))}</h3><ol class="oc">${list.slice(0, 8).map((c) => `<li><a href="https://explorer.nervos.org/script/${esc(c.codeHash)}/${esc(c.hashType)}" target="_blank" rel="noopener"><b>${esc(c.name)}</b></a><small>${[
    c.capacity ? t('oc.capacity', { ckb: ckbAmount(c.capacity) }) : t('oc.idle'),
    c.txs != null ? cnt('oc.tx', c.txs).replace(String(c.txs), Number(c.txs).toLocaleString(t('locale'))) : '',
    c.lastUsedAt ? t('oc.last', { ago: ago(Date.parse(c.lastUsedAt)) }) : '',
  ].filter(Boolean).map(esc).join(' · ')}</small></li>`).join('')}</ol><p class="hint">${esc(t('oc.note'))}</p>`
}

// the medals one project or one person holds, longest period first
function badgesFor(name, cats, extra = '') {
  const L = S?.leaders
  const out = []
  if (L) for (const p of ['month', 'week', 'day']) for (const c of cats) { const w = L[p]?.[c]?.[0]; if (w && w[0] === name && w[1] > 0) out.push(`<span class="badge">${MEDAL}${esc(t(`b.${c}.${p}`))}</span>`) }
  if (extra) out.push(extra)
  return out.length ? `<div class="badges">${out.join('')}</div>` : ''
}

// ================= suggest an organisation or a person =================
// the server checks GitHub (CKB topics, names, or a CKB dependency, and work in the last 30 days) and adds them on its own
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms))
const GH_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
$('add-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const login = $('add-login').value.trim(), out = $('add-result'), btn = $('add-form').querySelector('button')
  if (!login) return
  // the server reads the name the same way; a name GitHub would never give is refused here, without a wait
  const name = login.replace(/^@/, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').split(/[/?#\s]/)[0]
  if (!GH_LOGIN.test(name)) { out.className = 'no'; out.textContent = t('a.invalid'); return }
  btn.disabled = true
  out.className = 'checking'; out.textContent = t('a.checking')
  let j = null
  try {
    const res = await fetch('api/propose', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login }) })
    j = await res.json()
    for (let i = 0; j.status === 'checking' && i < 120; i++) { await sleepMs(1500); j = await (await fetch(`api/propose?id=${encodeURIComponent(j.id)}`, { cache: 'no-store' })).json() }
  } catch { j = { status: 'error' } }
  const who = j.login || login
  const msg = { added: t('a.added', { login: who, projects: cnt('prj', j.repos?.length || 0) }), already: t('a.already', { login: who }), missing: t('a.missing', { login: who }), invalid: t('a.invalid'), none: t('a.none', { login: who }), limited: t('a.limited') }[j.status] || t('a.error')
  out.className = j.status === 'added' || j.status === 'already' ? 'ok' : 'no'
  out.innerHTML = esc(msg) + (j.status === 'added' && j.repos?.length ? `<ul>${j.repos.map((r) => `<li>${esc(short(r))}</li>`).join('')}</ul>` : '')
  btn.disabled = false
  if (j.status === 'added') { $('add-login').value = ''; refresh() }
})

// ================= share =================
// a link to what is on screen: its preview is a picture the server draws (/og/*.png) and the page opens on the same thing
const SHARE_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 13V3m0 0L6.5 6.5M10 3l3.5 3.5M4 10v5.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const withParams = (path, params) => { const u = new URL(path, location.href); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v); u.searchParams.set('lang', LANG); return u.toString() }
let shareMenu = null
function closeShare() { shareMenu?.remove(); shareMenu = null }
function openShare(anchor, { params, image, title }) {
  if (shareMenu && shareMenu.previousElementSibling === anchor) { closeShare(); return }
  closeShare()
  // the day in the link: X and Telegram keep a preview per address, so each day's share is fetched afresh
  const url = withParams(location.pathname, { ...params, d: new Date().toISOString().slice(0, 10) }), img = withParams(image, {})
  const m = document.createElement('div')
  m.className = 'share-menu'
  // the same targets as the plain pages; the picture downloads here and opens in a tab there
  m.innerHTML = shareTargets(t, { url, title, image: img, native: !!navigator.share }).map((x) => x.key === 'native' || x.key === 'copy'
    ? `<button type="button" data-act="${x.key}" data-count="${x.count}">${esc(x.label)}</button>`
    : `<a data-count="${x.count}" href="${esc(x.href)}" ${x.key === 'image' ? 'download="ckb-pulse.png"' : 'target="_blank" rel="noopener"'}>${esc(x.label)}</a>`).join('')
  anchor.after(m)
  // in a phone's half-open sheet the menu started below its edge: only "Copy link" and "X" showed (2026-11-01)
  requestAnimationFrame(() => m.scrollIntoView({ block: 'nearest' }))
  m.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]')
    if (!b) { setTimeout(closeShare, 100); return }
    if (b.dataset.act === 'native') { try { await navigator.share({ title, url }) } catch {} closeShare() }
    if (b.dataset.act === 'copy') { try { await navigator.clipboard.writeText(url); b.textContent = t('sh.copied') } catch { window.prompt(t('sh.copy'), url) } setTimeout(closeShare, 1000) }
  })
  shareMenu = m
}
addEventListener('pointerdown', (e) => { if (shareMenu && !e.target.closest('.share-menu, .share-btn')) closeShare() })
$('hl-share').addEventListener('click', () => { const h = hlKey(); openShare($('hl-share'), { params: { h }, image: `og/highlights.png?p=${h}`, title: `CKB Pulse · ${t('mode.' + h)}` }) })
$('drawer-body').addEventListener('click', (e) => {
  const b = e.target.closest('.share-btn'); if (!b) return
  if (b.dataset.badgeRepo || b.dataset.badgePerson) return copyBadge(b)
  if (b.dataset.shareRepo) shareRepo(b)
  if (b.dataset.sharePerson) openShare(b, { params: { person: b.dataset.sharePerson }, image: `og/person.png?login=${encodeURIComponent(b.dataset.sharePerson)}`, title: t('og.person', { login: b.dataset.sharePerson }) })
})
function shareRepo(b) { openShare(b, { params: { repo: b.dataset.shareRepo }, image: `og/repo.png?name=${encodeURIComponent(b.dataset.shareRepo)}`, title: t('og.repo', { name: short(b.dataset.shareRepo) }) }) }
// a link to a project or a person Pulse does not follow (or that was quiet for 30 days) used to open on nothing: say so
// and offer the form, with the owner filled in
function notFollowed(login, name) {
  goTo('suggest')
  $('add-login').value = login.slice(0, 80)
  $('add-result').textContent = t('a.notFollowed', { name })
}
// a shared link opens on what was shared
function openFromLink() {
  const q = new URLSearchParams(location.search)
  const repo = q.get('repo'), person = q.get('person'), h = q.get('h'), tab = q.get('tab')
  if (repo) { const i = repos.findIndex((r) => r.name.toLowerCase() === repo.toLowerCase()); if (i >= 0) { T.chosen = true; linkCard = true; try { openRepo(i) } finally { linkCard = false } } else notFollowed(repo.split('/')[0], repo) }
  else if (person) {
    // GitHub logins ignore case, and so does the link preview: ?person=raheemjnr is RaheemJnr
    const key = [...actorIdx.keys()].find((k) => k.toLowerCase() === person.toLowerCase())
    if (key) { T.chosen = true; linkCard = true; try { openPerson(actorIdx.get(key)) } finally { linkCard = false } } else notFollowed(person, person)
  }
  else if (['day', 'week', 'month'].includes(h)) {
    hlPeriod = h
    document.querySelector('.tabs [data-tab="top"]').click()
    // a shared week is its medals: on a phone the half sheet left them below its edge
    sheetUp?.()
    // the period at once, as the Day and Week buttons show it: a replay started from zero read 0 updates for the first
    // minutes while the lists already held the final numbers (2026-11-18)
    if (h !== 'month') { T.chosen = true; whole(h) } else renderHighlights()
  }
  // the New tab, from /use and the menu of the other pages
  else if (['new', 'notices', 'suggest'].includes(tab)) goTo(tab)
  if (q.has('about')) openIntro()
}

// the New tab, at the part asked for: notices and the suggestion form sat below a long list of new projects (2026-11-02,
// the form at y 1300 on an 800 px phone)
function goTo(part) {
  document.querySelector('.tabs [data-tab="add"]').click(); sheetUp?.()
  const el = { notices: '#add .notify', suggest: '#add .suggest' }[part]
  if (el) requestAnimationFrame(() => document.querySelector(el)?.scrollIntoView({ block: 'start' }))
}
for (const b of document.querySelectorAll('[data-goto]')) b.addEventListener('click', () => goTo(b.dataset.goto))

// ================= follow, on this device =================
// no account: what is followed lives in this browser; with notices allowed, the server is told so it can send them
const follows = (() => { try { const j = JSON.parse(store.get('follows') || '{}'); return { repos: new Set(j.repos || []), people: new Set(j.people || []), news: !!j.news } } catch { return { repos: new Set(), people: new Set(), news: false } } })()
const saveFollows = () => store.set('follows', JSON.stringify({ repos: [...follows.repos], people: [...follows.people], news: follows.news }))
function followsRepo(name) { return follows.repos.has(String(name || '').toLowerCase()) }
function followsPerson(login) { return follows.people.has(String(login || '').toLowerCase()) }
const followLabel = (on) => (on ? '★ ' : '☆ ') + t(on ? 'f.following' : 'f.follow')
// the live badge for a README, and its markdown to copy
const badgeRow = (kind, id) => {
  const q = kind === 'repo' ? `name=${encodeURIComponent(id)}` : `login=${encodeURIComponent(id)}`
  const row = `<div class="badge-row"><img src="badge/${kind}.svg?${q}&lang=${LANG}" alt="" height="20"><button type="button" class="share-btn small" data-badge-${kind}="${esc(id)}">${esc(t('sh.badge'))}</button></div>`
  // the trial keeps what only a developer wants out of the card's way
  return NEXT ? `<details class="dev"><summary>${esc(t('dev.title'))}</summary>${row}</details>` : row
}
async function copyBadge(b) {
  const kind = b.dataset.badgeRepo ? 'repo' : 'person', id = b.dataset.badgeRepo || b.dataset.badgePerson
  const site = location.origin + location.pathname.replace(/[^/]*$/, '')
  const md = kind === 'repo' ? `[![CKB Pulse](${site}badge/repo.svg?name=${encodeURIComponent(id)})](${site}?repo=${encodeURIComponent(id)})` : `[![CKB Pulse](${site}badge/person.svg?login=${encodeURIComponent(id)})](${site}?person=${encodeURIComponent(id)})`
  try { await navigator.clipboard.writeText(md) } catch { prompt('Markdown', md); return }
  const was = b.textContent; b.textContent = t('sh.badged'); b.classList.add('on'); setTimeout(() => { b.textContent = was; b.classList.remove('on') }, 2200)
}
function followBtn(kind, id) { const on = kind === 'repo' ? followsRepo(id) : followsPerson(id); return `<button type="button" class="follow${on ? ' on' : ''}" data-follow-${kind}="${esc(id)}" aria-pressed="${on}">${esc(followLabel(on))}</button>` }
function toggleFollow(kind, id) {
  const set = kind === 'repo' ? follows.repos : follows.people, k = String(id).toLowerCase()
  const on = !set.has(k)
  if (on) set.add(k); else set.delete(k)
  saveFollows()
  for (const b of document.querySelectorAll(`[data-follow-${kind}]`)) if (b.getAttribute(`data-follow-${kind}`).toLowerCase() === k) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.textContent = followLabel(on) }
  syncFilters(); placeBadges(); computeWindow(); feed()
  syncFollows(on) // following asks for notices once, on this very tap
}
addEventListener('click', (e) => {
  const b = e.target.closest('[data-follow-repo], [data-follow-person]'); if (!b) return
  if (b.dataset.followRepo) toggleFollow('repo', b.dataset.followRepo); else toggleFollow('person', b.dataset.followPerson)
})

// notices: a service worker shows what the server pushes; on iPhone only once the page is on the Home Screen
const pushOk = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const keyBytes = (b64) => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)) }
async function pushSub(ask) {
  if (!pushOk || Notification.permission === 'denied') return null
  if (Notification.permission === 'default') { if (!ask) return null; if ((await Notification.requestPermission()) !== 'granted') return null }
  const reg = await navigator.serviceWorker.register('sw.js')
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) { const { key } = await (await fetch('api/push/key')).json(); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }) }
  return sub
}
async function syncFollows(ask) {
  try {
    const sub = await pushSub(ask)
    if (sub) await fetch('api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub: sub.toJSON(), repos: [...follows.repos], people: [...follows.people], news: follows.news, lang: LANG }) })
  } catch (err) { console.warn('notices', err) }
  notifyState()
}
function notifyState() {
  $('notify-news').setAttribute('aria-pressed', String(follows.news))
  $('notify-state').textContent = !pushOk ? t(isIOS && !standalone ? 'p.ios' : 'p.none') : Notification.permission === 'denied' ? t('p.denied') : Notification.permission === 'granted' && (follows.news || follows.repos.size || follows.people.size) ? t('p.on') : ''
}
$('notify-news').addEventListener('click', () => { follows.news = !follows.news; saveFollows(); syncFollows(follows.news) })

// ================= new projects =================
// the server finds CKB projects created in the last 14 days; each is announced once to the open pages, here as a notice
const seenNews = (() => { try { return new Set(JSON.parse(store.get('seenNews') || '[]')) } catch { return new Set() } })()
const markSeen = (name) => { seenNews.add(name); store.set('seenNews', JSON.stringify([...seenNews].slice(-200))) }
function renderNews() {
  const list = S?.news || []
  $('news').innerHTML = list.slice(0, 20).map((n) => `<li><div class="n-head"><b>${esc(short(n.name))}</b><small>${esc(gname(n.group))} · ${esc(t('n.created', { ago: ago(Date.parse(n.createdAt)) }))}</small></div>${n.desc ? `<p>${esc(n.desc)}</p>` : ''}<div class="n-act"><button type="button" data-see="${esc(n.name)}">${esc(t('n.see'))}</button>${followBtn('repo', n.name)}<button type="button" class="share-btn" data-share-repo="${esc(n.name)}">${esc(t('sh.share'))}</button></div></li>`).join('') || `<li class="none">${esc(t('n.none'))}</li>`
  $('news-dot').hidden = !list.some((n) => !seenNews.has(n.name) && Date.now() - Date.parse(n.createdAt) < 3 * DAY)
}
function seeProject(name) {
  const i = repos.findIndex((r) => r.name === name)
  if (i >= 0) openRepo(i); else window.open(`https://github.com/${name}`, '_blank', 'noopener')
}
$('news').addEventListener('click', (e) => { const sb = e.target.closest('.share-btn[data-share-repo]'); if (sb) { shareRepo(sb); return } const b = e.target.closest('[data-see]'); if (b) { markSeen(b.dataset.see); seeProject(b.dataset.see); renderNews() } })
function showNewsToast(n) {
  const el = $('news-toast')
  el.innerHTML = `<span class="tag">${esc(t('new.repo'))}</span><span class="what">${esc(t('n.title'))}: <b>${esc(short(n.name))}</b></span><button type="button" class="go" data-see="${esc(n.name)}">${esc(t('n.see'))}</button>${followBtn('repo', n.name)}<button type="button" class="x" aria-label="${esc(t('close'))}">×</button>`
  el.hidden = false
  markSeen(n.name)
}
$('news-toast').addEventListener('click', (e) => {
  const see = e.target.closest('[data-see]')
  if (see) { seeProject(see.dataset.see); $('news-toast').hidden = true }
  if (e.target.closest('.x')) $('news-toast').hidden = true
  renderNews()
})
let newsWaiting = null
function newsToastOnLoad() {
  // a project announced in the last day that this device has not seen yet
  const n = (S?.news || []).find((x) => x.announcedAt && Date.now() - x.announcedAt < DAY && !seenNews.has(x.name))
  if (!n || EMBED) return
  // where a notice pushes the list down (the bars), it waits for the list to be seen first and then slides it, instead of moving it in the middle of loading
  if (introOpen) newsWaiting = n; else if (PHONE || NEXT) setTimeout(() => { if (!introOpen) showNewsToast(n); else newsWaiting = n }, 4500); else showNewsToast(n)
}
async function onNews(n) {
  if (!S) return
  if (!(S.news || []).some((x) => x.name === n.name)) S.news = [n, ...(S.news || [])]
  if (!repos.some((r) => r.name === n.name)) await refresh()
  renderNews()
  if (introOpen) newsWaiting = n; else showNewsToast(n)
}

// ================= a new version =================
// the page carries the id of its build; /version.json answers with the current one, every 90 s and whenever the tab
// comes back. A screen nobody has touched for 15 minutes reloads by itself, so a page left on a wall stays current.
const BUILD = document.querySelector('meta[name="build"]')?.content || '__BUILD__'
let lastInput = Date.now(), updateDismissed = false
for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => { lastInput = Date.now(); if (ev === 'keydown') T.lastUser = Date.now() }, { passive: true }) // a key counts as being here for the automatic replay too
async function checkVersion() {
  if (BUILD === '__BUILD__' || document.visibilityState !== 'visible') return
  try {
    const r = await fetch('version.json', { cache: 'no-store' }); if (!r.ok) return
    const { v } = await r.json()
    if (typeof v !== 'string' || v === BUILD) return
    if (Date.now() - lastInput > 15 * 60e3 && !introOpen) { location.reload(); return }
    if (!updateDismissed) $('update').hidden = false
  } catch { /* offline: the next round */ }
}
setInterval(checkVersion, 90e3)
document.addEventListener('visibilitychange', checkVersion)
$('update-go').addEventListener('click', () => location.reload())
$('update-x').addEventListener('click', () => { $('update').hidden = true; updateDismissed = true })

// ================= the strip above the timeline =================
// the live line for screen readers: at most one every 10 seconds, so a busy hour does not talk over everything else,
// and none for each update a replay flies past; what starts playing is said at once
let saidAt = 0
function say(text, now) { const at = performance.now(); if (!now && at - saidAt < 10000) return; saidAt = at; $('sr').textContent = text }
function setNow(clock, text, speak = T.mode !== 'replay') {
  $('mode').textContent = t(T.mode === 'paused' ? 'mode.paused' : 'mode.' + T.period)
  const was = $('now').className
  $('now').classList.toggle('replay', T.mode === 'replay' || T.mode === 'done')
  $('now').classList.toggle('paused', T.mode === 'paused')
  if (NEXT && $('now').className !== was) updateView() // the trial hides the strip while live: the bars end lower
  $('clock').textContent = clock
  if (text != null && performance.now() > T.holdTicker) { $('ticker').textContent = text; if (speak) say(text, speak === 'now') }
  for (const b of $('periods').querySelectorAll('[data-p]')) b.setAttribute('aria-pressed', String(b.dataset.p === T.period))
  if (hlKey() !== hlShown) renderHighlights()
}
const line = (w) => `${actors[w.a][0]} ${t('v.' + w.k, { repo: short(repos[w.r]?.name) })}${w.title ? `: ${w.title}` : ''}`
function liveText() {
  const last = [...rows].reverse().find((w) => !w.b && w.r >= 0)
  if (!last) return t('waiting')
  return Date.now() - last.t > QUIET_MS ? t('quiet', { ago: ago(last.t), line: line(last) }) : t('recent', { line: line(last), ago: ago(last.t) })
}

// ================= people above the scene =================
const sprites = new Map() // login -> sprite
const texCache = new Map() // login -> texture
let personWins = new Map() // login -> the longest period this person leads
const personBadges = new Set()
function avatarTexture(login, avatar) {
  if (texCache.has(login)) return texCache.get(login)
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const draw = (img) => {
    g.clearRect(0, 0, 128, 128)
    g.save(); g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.clip()
    if (img) g.drawImage(img, 8, 8, 112, 112); else { g.fillStyle = tok('--surface', '#1b2215'); g.fillRect(0, 0, 128, 128); g.fillStyle = tok('--fg', '#cbf34d'); g.font = 'bold 52px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((login[0] || '?').toUpperCase(), 64, 68) }
    g.restore(); g.lineWidth = 6; g.strokeStyle = tok('--fg', '#cbf34d'); g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.stroke()
    tex.needsUpdate = true
  }
  draw(null)
  const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => draw(img); img.src = ghAvatar(login, avatar, 96)
  texCache.set(login, tex)
  return tex
}
// each person keeps one place on the ring (the golden angle from a hash of the login), so nobody swaps seats as counts change
function seat(login) { let h = 0; for (const ch of login) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h }
let peopleSig = ''
function people() {
  if (!sceneShown) return
  const top =[...W.people.entries()].sort((x, y) => y[1] - x[1]).slice(0, MOBILE ? 16 : 32)
  const sig = `${layoutR}|${top.map(([a, n]) => `${actors[a][0]}:${n}`).join(',')}`
  if (sig !== peopleSig) { peopleSig = sig; wake(1500) } // called as often as the window slides: only a change of faces or sizes needs a draw
  const keep = new Set(top.map(([a]) => actors[a][0]))
  for (const [login, s] of sprites) if (!keep.has(login)) s.userData.leaving = true
  const R = layoutR + 4, max = top[0]?.[1] || 1
  for (const [a, n] of top) {
    const login = actors[a][0]
    let s = sprites.get(login)
    if (!s) {
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: avatarTexture(login, actors[a][1]), transparent: true, depthWrite: false, opacity: 0 }))
      const h = seat(login)
      s.userData = { login, ang: (h % 997) * 2.39996, R: R + (h % 3) * 1.8, y: 7 + ((h >> 3) % 3) * 1.6 }
      sprites.set(login, s); peopleGroup.add(s)
      tmpP.set(Math.cos(s.userData.ang) * s.userData.R, s.userData.y, Math.sin(s.userData.ang) * s.userData.R); s.position.copy(tmpP)
    }
    s.userData.leaving = false
    s.userData.size = (1.1 + 1.6 * Math.sqrt(n / max)) * (SCREEN ? 1.3 : 1)
    s.userData.n = n
    personBadge(s)
  }
}
function personBadge(s) {
  const p = personWins.get(s.userData.login)
  if (s.userData.badge && s.userData.badge.userData.p !== p) { s.remove(s.userData.badge); personBadges.delete(s.userData.badge); s.userData.badge = null }
  if (!p || s.userData.badge) return
  const div = document.createElement('div'); div.className = 'badge3d culled'; div.innerHTML = MEDAL + esc(t(`b.people.${p}`))
  const o = new CSS2DObject(div); o.position.set(0, 0.78, 0); o.userData = { p, prio: 900 + ['day', 'week', 'month'].indexOf(p) }
  s.add(o); s.userData.badge = o; personBadges.add(o)
}
function stepPeople(dt) {
  const now = performance.now()
  for (const [login, s] of sprites) {
    const u = s.userData
    s.material.opacity += ((u.leaving ? 0 : 1) - s.material.opacity) * Math.min(1, dt * 3)
    if (u.leaving && s.material.opacity < 0.02) {
      if (u.badge) { s.remove(u.badge); personBadges.delete(u.badge) }
      peopleGroup.remove(s); s.material.dispose(); sprites.delete(login); continue
    }
    s.position.y = u.y + (calm() ? 0 : Math.sin(now / 1400 + u.ang * 3) * 0.25)
    const sz = u.size * (1 + (u.flare || 0) * 0.5)
    s.scale.set(sz, sz, 1)
    u.flare = Math.max(0, (u.flare || 0) - dt * 2)
  }
}

// ================= medals and new projects in the scene =================
const sceneBadges = [] // CSS2D objects that follow a cell
const chainSet = new Set() // projects with a contract in use on mainnet
function placeBadges() {
  if (!sceneShown) return
  wake(600)
  for (const o of sceneBadges) o.parent?.remove(o)
  sceneBadges.length = 0
  const L = S?.leaders
  // one medal in the scene per kind, the shortest period that has a leader; the week and the month stay in the panel and on the card
  const best = (cat) => { const m = new Map(); if (L) for (const p of ['day', 'week', 'month']) { const w = L[p]?.[cat]?.[0]; if (w && w[1] > 0) { m.set(w[0], p); break } } return m }
  personWins = best('people')
  for (const s of sprites.values()) { if (s.userData.badge) { s.remove(s.userData.badge); personBadges.delete(s.userData.badge); s.userData.badge = null } personBadge(s) }
  const repoWins = best('repos')
  const pin = (name, html, cls, prio) => {
    const i = repos.findIndex((r) => r.name === name); if (i < 0 || !cell[i]) return
    const div = document.createElement('div'); div.className = cls + ' culled'; div.innerHTML = html
    const o = new CSS2DObject(div); o.userData = { cell: i, prio }
    scene.add(o); sceneBadges.push(o)
  }
  for (const [name, p] of repoWins) pin(name, MEDAL + esc(t(`b.repos.${p}`)), 'badge3d', 1000 + ['day', 'week', 'month'].indexOf(p))
  const fresh = (S?.repos || []).filter((r) => r.isNew && !repoWins.has(r.name)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 6)
  for (const r of fresh) pin(r.name, esc(t('new.repo')), 'new3d', 50)
  // contracts in use on mainnet: a small dot, with its word once zoomed in (the card and the hover say it too)
  chainSet.clear()
  for (const r of (S?.repos || []).filter((x) => x.onchain)) chainSet.add(r.name)
  for (const r of (S?.repos || []).filter((x) => x.onchain && !repoWins.has(x.name)).slice(0, 40)) pin(r.name, `<span>${esc(t('oc.tag'))}</span>`, 'chain3d', 600)
  // what this device follows wears a star
  for (const r of repos.filter((x) => followsRepo(x.name) && !repoWins.has(x.name)).slice(0, 40)) pin(r.name, '★', 'star3d', 700)
}
// names, medals and tags never sit on top of each other or under a panel: the more important one stays
const overlap = (a, b, m = 0) => a.left < b.right + m && a.right + m > b.left && a.top < b.bottom + m && a.bottom + m > b.top
let panels = [], panelsAt = 0
let zoomed = false
const ZOOM_ON = 0.6, ZOOM_OFF = 0.72 // of the home distance; two values so a label does not flicker at the edge
function cull(now) {
  // the panels move rarely: measure them a few times a second; the labels move with the blocks, so every frame
  if (now - panelsAt > 250) { panelsAt = now; panels = [...document.querySelectorAll('.hud, .intro')].filter((el) => { if (el.hidden) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' }).map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height) }
  // zoomed in (a flight to a project or a group, a pinch, the wheel): the small groups, the languages and the chain words show
  const d = camera.position.distanceTo(controls.target), h = home.p.distanceTo(home.t) || 1
  zoomed = zoomed ? d < h * ZOOM_OFF : d < h * ZOOM_ON
  labelRenderer.domElement.classList.toggle('zoomed', zoomed)
  const items = [...groupLabels, ...subLabels, ...sceneBadges, ...personBadges].filter((o) => o.element.isConnected && o.element.style.display !== 'none')
  items.sort((a, b) => b.userData.prio - a.userData.prio)
  const placed = []
  for (const o of items) {
    const r = o.element.getBoundingClientRect()
    const hide = (o.userData.zoom && !zoomed) || r.left < 2 || r.right > innerWidth - 2 || r.top < 2 || r.bottom > innerHeight - 2 || panels.some((p) => overlap(r, p)) || placed.some((p) => overlap(r, p, 4))
    o.element.classList.toggle('culled', hide)
    if (!hide) placed.push(r)
  }
}

// ================= comets, rings, waves =================
const comets = []
const rings = []
const waves = [] // delayed glow bumps
const TRAIL = 26
function comet(w) {
  const c = cell[w.r]
  if (!c) return
  wake(1500)
  const color = new THREE.Color(kcol(w.k))
  const s = sprites.get(actors[w.a]?.[0])
  const start = s ? s.position.clone() : new THREE.Vector3(Math.cos(Math.random() * 6.28) * (layoutR + 4), 9, Math.sin(Math.random() * 6.28) * (layoutR + 4))
  if (s) s.userData.flare = 1
  const end = new THREE.Vector3(c.x, Math.max(c.h, 0.4) + 0.2, c.z)
  const mid = start.clone().lerp(end, 0.5); mid.y += 4 + start.distanceTo(end) * 0.18
  if (REDUCED || comets.length > (MOBILE ? 14 : 30)) { hit(w, color); return }
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: blend(), depthWrite: false, transparent: true }))
  head.scale.set(1.8, 1.8, 1)
  const pos = new Float32Array(TRAIL * 3), col = new Float32Array(TRAIL * 3)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const trail = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.95, map: glowTex, vertexColors: true, blending: blend(), depthWrite: false, transparent: true }))
  for (let i = 0; i < TRAIL; i++) { pos.set([start.x, start.y, start.z], i * 3) }
  scene.add(head); scene.add(trail)
  comets.push({ w, head, trail, start, mid, end, color, t: 0, dur: 1.1 + Math.random() * 0.4 })
}
const curve = (a, m, b, k, out) => out.set((1 - k) ** 2 * a.x + 2 * (1 - k) * k * m.x + k * k * b.x, (1 - k) ** 2 * a.y + 2 * (1 - k) * k * m.y + k * k * b.y, (1 - k) ** 2 * a.z + 2 * (1 - k) * k * m.z + k * k * b.z)
function stepComets(dt) {
  for (let i = comets.length - 1; i >= 0; i--) {
    const c = comets[i]
    c.t += dt / c.dur
    const k = c.t < 1 ? 0.5 - Math.cos(Math.PI * Math.min(1, c.t)) / 2 : 1
    curve(c.start, c.mid, c.end, k, c.head.position)
    const pos = c.trail.geometry.attributes.position.array, col = c.trail.geometry.attributes.color.array
    for (let j = TRAIL - 1; j > 0; j--) { pos[j * 3] = pos[(j - 1) * 3]; pos[j * 3 + 1] = pos[(j - 1) * 3 + 1]; pos[j * 3 + 2] = pos[(j - 1) * 3 + 2] }
    pos[0] = c.head.position.x; pos[1] = c.head.position.y; pos[2] = c.head.position.z
    for (let j = 0; j < TRAIL; j++) {
      const f = (1 - j / TRAIL) ** 1.6 // light on dark fades to black, ink on paper fades to paper
      if (LIGHT) { col[j * 3] = PAPER.r + (c.color.r - PAPER.r) * f; col[j * 3 + 1] = PAPER.g + (c.color.g - PAPER.g) * f; col[j * 3 + 2] = PAPER.b + (c.color.b - PAPER.b) * f } else { col[j * 3] = c.color.r * f; col[j * 3 + 1] = c.color.g * f; col[j * 3 + 2] = c.color.b * f }
    }
    c.trail.geometry.attributes.position.needsUpdate = true; c.trail.geometry.attributes.color.needsUpdate = true
    if (c.t >= 1) {
      if (!c.hit) { c.hit = true; hit(c.w, c.color); c.head.visible = false }
      if (c.t > 1.5) { scene.remove(c.head); scene.remove(c.trail); c.trail.geometry.dispose(); c.trail.material.dispose(); c.head.material.dispose(); comets.splice(i, 1) }
    }
  }
}
function hit(w, color) {
  const c = cell[w.r]
  if (!c) return
  wake(1200)
  c.glow = 2.6; c.flash.copy(color); c.pop = 1
  if (REDUCED) return
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: blend(), depthWrite: false, side: THREE.DoubleSide }))
  m.rotation.x = -Math.PI / 2; m.position.set(c.x, 0.06, c.z)
  scene.add(m); rings.push({ m, t: 0 })
  // the wave through the neighbours
  for (let i = 0; i < cell.length; i++) {
    const o = cell[i]; if (!o || o === c) continue
    const d = Math.hypot(o.x - c.x, o.z - c.z)
    if (d < 9) waves.push({ i, at: performance.now() + d * 70, amt: (1 - d / 9) * 1.1, color })
  }
}
function spark(w) { const c = cell[w.r]; if (!c || !filt.bots) return; wake(900); c.glow = Math.max(c.glow, 0.9); c.flash.set(tok('--mut', '#b9c2aa')) }
function stepFx(dt, now) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.t += dt / 1.3
    const s = 1 + r.t * 9; r.m.scale.set(s, s, s); r.m.material.opacity = 0.9 * (1 - r.t)
    if (r.t >= 1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1) }
  }
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i]; if (now < w.at) continue
    const c = cell[w.i]; if (c && w.amt > c.glow) { c.glow = w.amt; c.flash.copy(w.color) }
    waves.splice(i, 1)
  }
}
function fire(w) {
  if (w.r < 0) return
  if (VIEW === 'bars') { if ((!w.b || filt.bots) && (!filtering() || matches(w.r, w.k, w.a))) bvHit(w); return }
  if (w.b) { spark(w); return }
  if (filtering() && !matches(w.r, w.k, w.a)) return
  comet(w)
}

// ================= interaction =================
// the pointer's listeners are set on the canvas in makeScene
const ptrPx = { x: 0, y: 0, in: false }
let hovered = -1, down = null
function pickAt() {
  ray.setFromCamera(ptr, camera)
  const ps = ray.intersectObjects(peopleGroup.children, false)
  if (ps.length) return { person: ps[0].object.userData.login, cell: -1 }
  const hits = mesh ? ray.intersectObject(mesh, false) : []
  return { person: null, cell: hits.length ? hits[0].instanceId : -1 }
}
function stepHover() {
  if (!ptrPx.in || MOBILE || SCREEN) return
  const p = pickAt()
  const tip = $('tip')
  if (hovered >= 0 && cell[hovered]) cell[hovered].hover = 0
  hovered = p.cell
  if (p.person) {
    const n = W.people.get(actorIdx.get(p.person)) || 0
    tip.innerHTML = `<b>${esc(p.person)}</b><span>${esc(t('tip.person', { updates: cnt('upd', n), when: when() }))}</span><em>${esc(t('tip.open'))}</em>`
  } else if (p.cell >= 0) {
    cell[p.cell].hover = 1
    const r = repos[p.cell], n = W.n[p.cell], b = W.b[p.cell]
    tip.innerHTML = `<b>${esc(short(r.name))}</b><span class="g">${esc(gname(r.group))}${chainSet.has(r.name) ? ` · ${esc(t('oc.tag'))}` : ''}</span>${r.desc ? `<span>${esc(r.desc)}</span>` : ''}<span>${esc(n ? t('tip.repo', { updates: cnt('upd', n), when: when() }) : t('tip.quiet', { when: when() }))}${b ? ` · ${esc(cnt('auto', b))}` : ''}</span><em>${esc(t('tip.open'))}</em>`
  } else { tip.hidden = true; renderer.domElement.style.cursor = ''; return }
  renderer.domElement.style.cursor = 'pointer'
  tip.hidden = false
  const w = tip.offsetWidth, h = tip.offsetHeight
  tip.style.left = `${Math.min(innerWidth - w - 8, ptrPx.x + 14)}px`
  tip.style.top = `${ptrPx.y + h + 24 > innerHeight ? ptrPx.y - h - 12 : ptrPx.y + 18}px`
}

// ================= framing =================
// the panels cover the top, the bottom and (on wide screens) the right: measure them and centre the scene in what is left
const box = (sel) => document.querySelector(sel).getBoundingClientRect()
const onScreen = (el) => el && !el.hidden && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0
function hud() {
  if (EMBED) return { top: 60, bottom: 60, right: 0 } // nothing sits on the scene: all of the frame is the picture, with a margin so that nothing is cut
  const top = Math.max(box('.top').bottom, wideBar() ? box('#filters').bottom : 0, PHONE || NEXT ? box('#viewbar').bottom : 0) + 6
  // on a phone the scene ends at whatever sits lowest on it: the ticker, the sheet at the height it was dragged to,
  // a project's card or the timeline
  if (MOBILE) {
    const tops = ['#now', '#side', '#drawer', '.timeline'].map((q) => document.querySelector(q)).filter(onScreen).map((el) => el.getBoundingClientRect().top)
    return { top, bottom: innerHeight - Math.min(innerHeight, ...tops) + 8, right: 0 }
  }
  const bottom = innerHeight - (onScreen($('now')) ? box('#now') : box('.timeline')).top + 8
  const right = SCREEN ? 0 : !$('side').classList.contains('closed') || !$('drawer').hidden ? $('side').offsetWidth + 32 : 0
  return { top, bottom, right }
}
function updateLayout() {
  wake(800)
  const root = document.documentElement.style
  root.setProperty('--top', `${Math.round(box('.top').bottom + 6)}px`)
  // notices sit under whatever is there: the filter bar on wide screens (one or two rows), the switch between bars and
  // the scene on a phone, the header elsewhere
  root.setProperty('--below', `${Math.round((wideBar() ? box('#filters').bottom : PHONE || NEXT ? box('#viewbar').bottom : box('.top').bottom) + 8)}px`)
  updateView()
}
function updateView() {
  const { top, bottom, right } = hud()
  // the bars end where the scene would: above the ticker, the sheet or a card; and start under a notice while one is up,
  // which would otherwise cover the busiest project
  if (PHONE || NEXT) {
    const root = document.documentElement.style, notice = $('toasts').querySelector('.toast:not([hidden])') && onScreen($('toasts'))
    root.setProperty('--bv-bottom', `${Math.round(bottom)}px`)
    root.setProperty('--bv-top', `${Math.round((notice ? box('#toasts').bottom : box('#viewbar').bottom) + 6)}px`)
    // a wide screen: the list keeps left of the panel, in a column no wider than 900 px, centred in what is left
    if (!PHONE) { const pad = Math.max(0, (innerWidth - 16 - right - 900) / 2); root.setProperty('--bv-l', `${Math.round(16 + pad)}px`); root.setProperty('--bv-r', `${Math.round(Math.max(right, 16) + pad)}px`) }
  }
  if (!has3d) return
  camera.setViewOffset(innerWidth, innerHeight, right / 2, (bottom - top) / 2, innerWidth, innerHeight)
  camera.updateProjectionMatrix()
}
function fitDistance() {
  const { top, bottom, right } = hud()
  const v = THREE.MathUtils.degToRad(camera.fov) / 2, h = Math.atan(Math.tan(v) * camera.aspect)
  const tw = Math.tan(h) * (innerWidth - right - 24) / innerWidth, tv = Math.tan(v) * Math.max(120, innerHeight - top - bottom) / innerHeight
  // on a phone the whole ring would be tiny: frame most of it and let a pinch or a drag show the rest
  const r = (layoutR + 3) * (MOBILE ? 0.72 : 1)
  return Math.max(r / tw, (r * 0.66) / tv)
}
const ELEV = 0.66 // about 38 degrees above the ground
function setHome() { if (!has3d) return; const d = fitDistance(); home.p.set(0, d * Math.sin(ELEV), d * Math.cos(ELEV)); home.t.set(0, 0, 0); controls.maxDistance = d * 2.5 }
function drawerShown() { document.body.classList.toggle('drawer-open', !$('drawer').hidden); updateView() }
new MutationObserver(updateView).observe($('side'), { attributes: true, attributeFilter: ['class'] })
new MutationObserver(drawerShown).observe($('drawer'), { attributes: true, attributeFilter: ['hidden'] })
if (PHONE) new MutationObserver(updateView).observe($('toasts'), { attributes: true, subtree: true, attributeFilter: ['hidden'] })
// the header grows when its caption first fills in: what sits under it follows then, not at the next resize, when it jumped
new ResizeObserver(() => updateLayout()).observe(document.querySelector('.top'))

// camera flights: to a project, to a group, back home
let flight = null
function flyTo(x, z, dist = 14) {
  if (!has3d) return
  const dir = camera.position.clone().sub(controls.target).normalize()
  const to = { t: new THREE.Vector3(x, 0.5, z) }
  to.p = to.t.clone().add(dir.multiplyScalar(dist)); to.p.y = Math.max(to.p.y, 6)
  flight = { from: { p: camera.position.clone(), t: controls.target.clone() }, to, t: 0 }
  T.lastUser = Date.now()
}
function flyHome() { if (!has3d) return; flight = { from: { p: camera.position.clone(), t: controls.target.clone() }, to: { p: home.p.clone(), t: home.t.clone() }, t: 0 } }
$('btn-home').addEventListener('click', () => { closeDrawer(); flyHome() })
matchMedia('(max-width: 860px)').addEventListener('change', window.seatTools) // index.html
function stepFlight(dt) {
  if (!flight) return
  flight.t = Math.min(1, flight.t + dt / 1.2)
  const k = flight.t < 0.5 ? 4 * flight.t ** 3 : 1 - Math.pow(-2 * flight.t + 2, 3) / 2
  camera.position.lerpVectors(flight.from.p, flight.to.p, k)
  controls.target.lerpVectors(flight.from.t, flight.to.t, k)
  if (flight.t >= 1) flight = null
}

// ================= drawer: a project, a person, or a list =================
let drawerFrom = null
// An open card is one step in the browser's history: Back (or the phone's back gesture) closes it and stays on the page.
// It used to leave the site, with the card open and the whole scene behind it
let cardStep = false
// A card opened by the address the page loaded with is the page itself, not a step on top of it: one Back leaves it
// (from the digest, two were needed). The address always names the card that is open, and only that one.
let linkCard = false
function setCardUrl(kind, value) { if (EMBED) return; try { history.replaceState(history.state, '', cardUrl(location.href, kind, value)) } catch {} }
function showDrawer() {
  if ($('drawer').hidden) { drawerFrom = document.activeElement; $('drawer').hidden = false; $('drawer').classList.remove('tall') }
  if (!cardStep && !linkCard) { try { history.pushState({ pulseCard: 1 }, '', location.href); cardStep = true } catch {} }
  setCardUrl()
}
function closeDrawer() {
  const inside = $('drawer').contains(document.activeElement)
  $('drawer').hidden = true; listShown = false
  if (inside) {
    if (drawerFrom?.isConnected && drawerFrom.getClientRects().length) drawerFrom.focus({ preventScroll: true })
    else { const home = document.querySelector('.brand h1'); if (home) { home.tabIndex = -1; home.focus({ preventScroll: true }) } } // what opened it is gone: the focus goes to the top, not to nowhere
  }
  // closed by hand: take the step back out of the history (the popstate it causes finds nothing left to close)
  if (cardStep) { cardStep = false; try { history.back() } catch {} } else setCardUrl()
}
// On a phone the card is a sheet from the bottom, half the screen high: a tap on its handle or a pull up opens it fully, a
// pull down takes a full one back to half and closes a half one. A pull down closes it where there is no sheet.
{
  let start = null
  const d = $('drawer'), sheetMode = () => matchMedia('(max-width: 860px) and (min-height: 561px)').matches
  const point = (e) => ({ startY: start.startY, y: e.changedTouches?.[0]?.clientY ?? e.touches[0].clientY, top: start.top, scrollTop: d.scrollTop, tall: d.classList.contains('tall'), sheet: sheetMode() })
  d.addEventListener('touchstart', (e) => { start = e.touches.length === 1 ? { startY: e.touches[0].clientY, top: d.getBoundingClientRect().top, target: e.target, moved: false } : null }, { passive: true })
  d.addEventListener('touchmove', (e) => {
    if (!start) return
    start.moved = start.moved || Math.abs(e.touches[0].clientY - start.startY) >= 10
    const act = pullAction(point(e))
    if (!act) return
    start = null
    if (act === 'close') closeDrawer(); else d.classList.toggle('tall', act === 'expand')
  }, { passive: true })
  d.addEventListener('touchend', (e) => { if (start && sheetMode() && !start.moved && handleTap({ ...point(e), target: start.target })) d.classList.toggle('tall'); start = null }, { passive: true })
}
addEventListener('popstate', () => { if (cardStep) { cardStep = false; if (!$('drawer').hidden) closeDrawer() } })
// the heading takes the focus, so a keyboard or a screen reader carries on inside; not while the welcome card is up,
// and, once the details have loaded, not if the focus went somewhere else in the meantime
function focusDrawer(loaded) {
  const a = document.activeElement
  if (introOpen || (loaded && a && a !== document.body && !$('drawer').contains(a))) return
  $('drawer-body').querySelector('h2')?.focus({ preventScroll: true })
}
const backBtn = (back) => back ? `<button type="button" class="back" data-back>\u2039 ${esc(t('l.back'))}</button>` : ''
// where a project stands, in one pill: work by people this week, none for N days, or only automatic updates
function statusPill(daily) {
  const n = daily.days, last = daily.people.map((v, k) => (v ? k : -1)).reduce((a, b) => Math.max(a, b), -1)
  const since = n - 1 - last
  if (last >= 0 && since < 7) return `<p class="stat st-active">${esc(t('d.st.active'))}</p>`
  if (last >= 0) return `<p class="stat st-quiet">${esc(t('d.st.quiet', { n: since }))}</p>`
  return `<p class="stat st-auto">${esc(t(daily.bots.some(Boolean) ? 'd.st.auto' : 'd.st.none'))}</p>`
}
async function openRepo(i) {
  const r = repos[i]; if (!r) return
  const back = backTo; backTo = null; listShown = false
  const c = cell[i]; if (c) flyTo(c.x, c.z, 26)
  showDrawer(); setCardUrl('repo', r.name)
  $('drawer-body').innerHTML = `${backBtn(back)}<h2 tabindex="-1">${esc(short(r.name))}</h2><p class="sub">${esc(t('d.loading'))}</p>`
  focusDrawer()
  const gh = (url) => `<div class="actions"><a class="gh" href="${esc(url)}" target="_blank" rel="noopener">${esc(t('d.github'))} ↗</a>${followBtn('repo', r.name)}<button type="button" class="share-btn" data-share-repo="${esc(r.name)}">${SHARE_ICON}${esc(t('sh.share'))}</button><a class="gh cmp-link" href="compare?a=${encodeURIComponent(r.name)}&lang=${LANG}">${esc(t('d.compare'))}</a></div>`
  const fresh = stateRepo(r.name)?.isNew ? `<span class="badge new">${esc(t('new.repo'))}</span>` : ''
  try {
    const res = await fetch(`api/repo?name=${encodeURIComponent(r.name)}`)
    if (!res.ok) throw new Error(res.status)
    const d = await res.json()
    const max = Math.max(1, ...d.daily.people.map((v, k) => v + d.daily.bots[k]))
    const bw = 300 / d.daily.days
    const bars = d.daily.people.map((v, k) => { const hb = (d.daily.bots[k] / max) * 56, hp = (v / max) * 56; return `<rect x="${k * bw + 1}" y="${60 - hp - hb}" width="${bw - 2}" height="${hb}" style="fill:var(--mut)" opacity=".6"/><rect x="${k * bw + 1}" y="${60 - hp}" width="${bw - 2}" height="${hp}" style="fill:var(--fg)"/>` }).join('')
    const sub = [gname(d.group), d.lang, cnt('star', d.stars), d.pushedAt ? t('d.lastCode', { ago: ago(Date.parse(d.pushedAt)) }) : ''].filter(Boolean).map(esc).join(' · ')
    $('drawer-body').innerHTML = `${backBtn(back)}<h2 tabindex="-1">${esc(short(d.name))}</h2><p class="owner">${esc(d.name)}</p>
${badgesFor(d.name, ['repos', 'commits', 'pushes'], fresh)}${statusPill(d.daily)}<p class="sub">${sub}</p>
<p class="desc">${esc(d.desc || t('d.noDesc'))}</p>${gh(d.url)}${badgeRow('repo', d.name)}
${Array.isArray(d.forum) && d.forum.length ? `<h3>${esc(t('d.forum'))} <span class="n">${d.forum.length}</span></h3><ul class="lessons">${d.forum.filter((x) => Number.isInteger(x.id)).map((x) => `<li><a href="https://talk.nervos.org/t/${x.id}" target="_blank" rel="noopener">${esc(x.title)}</a> <small>${esc(cnt('rep', x.replies))}</small></li>`).join('')}</ul>` : ''}
${d.daily.people.some(Boolean) || d.daily.bots.some(Boolean) ? `<h3>${esc(t('d.month'))}</h3><svg class="bars" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>
<p class="key"><i class="h"></i>${esc(t('people'))} <i class="b"></i>${esc(t('automatic'))}</p>` : `<p class="sub quiet">${esc(t('d.monthNone'))}</p>`}
${onchainBlock(d.onchain)}
${d.months?.some((x) => x.commits) ? `<h3>${esc(t('d.months'))}</h3><svg class="bars" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">${monthBars(d.months, 'commits', d.months.length - 1)}</svg><div class="t-axis"><span>${esc(monthName(d.months[0].month))}</span><span>${esc(monthName(d.months[d.months.length - 1].month))}</span></div>` : ''}
${d.contributors.length ? `<h3>${esc(t('d.who'))}</h3><div class="people">${d.contributors.map((p) => actorIdx.has(p.login) ? `<button type="button" data-person="${actorIdx.get(p.login)}"><img src="${esc(ghAvatar(p.login, p.avatar, 48))}" alt="">${esc(p.login)} <b>${p.n}</b></button>` : `<a href="https://github.com/${esc(p.login)}" target="_blank" rel="noopener"><img src="${esc(ghAvatar(p.login, p.avatar, 48))}" alt="">${esc(p.login)} <b>${p.n}</b></a>`).join('')}</div>` : ''}
${d.lessons?.count ? `<h3>${esc(t(d.lessons.area ? 'd.lessons.lib' : 'd.lessons'))}</h3><ul class="lessons">${d.lessons.top.map((l) => `<li><a href="learned/${esc(l.id)}?lang=${LANG}">${esc(l.title)}</a></li>`).join('')}</ul>${d.lessons.count > d.lessons.top.length ? `<p class="sub"><a href="learned?${d.lessons.area ? `area=${encodeURIComponent(d.lessons.area)}` : `repo=${encodeURIComponent(d.name)}`}&amp;lang=${LANG}">${esc(t('d.lessons.all', { n: d.lessons.count }))}</a></p>` : ''}` : ''}
<h3>${esc(t('d.latest'))}</h3><ol>${d.events.slice(0, 20).map((e) => `<li><i class="k" ${dataF(e.kind)} style="background-color:${kvar(e.kind)}"></i><b>${esc(e.actor)}</b> ${esc(t('v.' + e.kind, { repo: short(d.name) }))}${e.title ? `<a class="t" href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : ''}<small>${ago(Date.parse(e.at))}</small></li>`).join('') || `<li>${esc(t(d.daily.bots.some(Boolean) ? 'd.onlyBots' : 'd.empty'))}</li>`}</ol>
${d.topics.length ? `<div class="pills">${d.topics.slice(0, 10).map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}`
    focusDrawer(true)
  } catch { $('drawer-body').innerHTML = `${backBtn(back)}<h2 tabindex="-1">${esc(short(r.name))}</h2><p class="owner">${esc(r.name)}</p>${badgesFor(r.name, ['repos', 'commits', 'pushes'], fresh)}<p class="sub">${esc(t('d.error'))}</p>${gh(`https://github.com/${r.name}`)}`; focusDrawer(true) }
}
function openPerson(a) {
  const login = actors[a]?.[0]; if (!login) return
  const per = new Map(), kinds = new Map()
  let lastAt = 0
  const flag = actors[a]?.[2] || ''
  for (const w of rows) if (w.a === a && (!w.b || flag === 'ai') && w.r >= 0) { per.set(w.r, (per.get(w.r) || 0) + 1); kinds.set(w.k, (kinds.get(w.k) || 0) + 1); lastAt = Math.max(lastAt, w.t) }
  const list = [...per.entries()].sort((x, y) => y[1] - x[1])
  // what kind of work, and when it last happened: a count of updates alone reads the same for a review and a push
  const kindPills = [...kinds].sort((x, y) => y[1] - x[1]).map(([k, n]) => `<span>${esc(`${n} ${t('kn.' + k)}`)}</span>`).join('')
  const back = backTo; backTo = null; listShown = false
  showDrawer(); setCardUrl('person', login)
  $('drawer-body').innerHTML = `${backBtn(back)}<div class="person"><img src="${esc(avatarUrl(a))}" alt=""><div><h2 tabindex="-1">${esc(login)}${tagOf(flag)}</h2>
<p class="sub">${esc(t('p.sum', { updates: cnt('upd', list.reduce((s, x) => s + x[1], 0)), projects: cnt('prj', list.length) }))}${lastAt ? ` · ${esc(t('p.last', { ago: ago(lastAt) }))}` : ''}</p></div></div>
${kindPills ? `<div class="pills kinds">${kindPills}</div>` : ''}
${badgesFor(login, ['people', 'peopleCommits', 'reviewers', 'merged'])}<div class="actions"><a class="gh" href="https://github.com/${esc(login)}" target="_blank" rel="noopener">${esc(t('p.profile'))} ↗</a>${followBtn('person', login)}<button type="button" class="share-btn" data-share-person="${esc(login)}">${SHARE_ICON}${esc(t('sh.share'))}</button></div>${badgeRow('person', login)}
<h3>${esc(t('p.where'))}</h3><ol class="where">${list.map(([r, n]) => `<li><button type="button" class="row" data-repo="${r}"><span>${esc(short(repos[r].name))}<small>${esc(gname(repos[r].group))}</small></span><b>${n}</b></button></li>`).join('')}</ol>
<p class="sub fix">${esc(t('p.fix'))} <a href="https://github.com/LusoCryptoLabs/ckb-pulse/issues/new?title=${encodeURIComponent(`Person: ${login}`)}&amp;body=${encodeURIComponent(`${location.origin}/?person=${login}\n\nWhat is wrong, or ask to be left out:\n`)}" target="_blank" rel="noopener">${esc(t('p.fix.a'))}</a> · <a href="privacy?lang=${LANG}#leave">${esc(t('p.fix.privacy'))}</a></p>`
  focusDrawer()
  // dated facts about this person, from the server: the first commit seen here, months with commits, reviews, accepted
  // pull requests, the last release. Facts, not levels
  if (flag !== 'ai') fetch(`api/person?login=${encodeURIComponent(login)}`).then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (!(j?.marks?.length || j?.earned?.length) || $('drawer').hidden || $('drawer-body').querySelector('h2')?.firstChild?.textContent !== login) return
    const text = (m) => t('mk.' + m.id, { month: m.month ? monthName(m.month) : '', n: m.n, of: m.of, date: m.date ? new Date(m.date + 'T00:00:00Z').toLocaleDateString(t('locale'), { dateStyle: 'medium', timeZone: 'UTC' }) : '' })
    const el = document.createElement('div'); el.className = 'pills marks'; el.innerHTML = j.marks.map((m) => `<span>${esc(text(m))}</span>`).join('')
    const anchor = $('drawer-body').querySelector('.pills.kinds, .person')
    if (j.marks.length) anchor?.after(el)
    // what this person earned once and keeps: the emblem is the proof, a link to the work behind it when there is one
    if (j.earned?.length) {
      const box = document.createElement('div'); box.className = 'earned'
      const lang = new URLSearchParams(location.search).get('lang') || document.documentElement.lang.slice(0, 2)
      const src = (m, w) => `badge/earned/${encodeURIComponent(login)}/${m.id}.svg?lang=${esc(lang)}`
      const title = (m) => t('em.t.' + m.id, { month: m.date.slice(0, 7) })
      box.innerHTML = j.earned.map((m) => `<button type="button" class="emb" data-id="${m.id}" aria-label="${esc(title(m))}"><img src="${src(m)}" width="112" height="131" alt="" loading="lazy"></button>`).join('')
      // a tap on an emblem shows it large, with its date and the work behind it
      box.addEventListener('click', (ev) => {
        const m = j.earned.find((x) => x.id === ev.target.closest('.emb')?.dataset.id); if (!m) return
        let d = document.getElementById('emblem-dialog')
        if (!d) { d = document.createElement('dialog'); d.id = 'emblem-dialog'; d.addEventListener('click', (e) => { if (e.target === d) d.close() }); document.body.append(d) }
        d.innerHTML = `<button type="button" class="x" aria-label="${esc(t('em.close'))}">×</button><img src="${src(m)}" alt="${esc(title(m))}"><p class="note">${esc(t('em.note'))}</p>${m.proof ? `<a href="${esc(m.proof)}" target="_blank" rel="noopener">${esc(t('em.proof'))} ↗</a>` : ''}`
        d.querySelector('.x').addEventListener('click', () => d.close())
        d.showModal()
      })
      ;(el.isConnected ? el : anchor)?.after(box)
    }
  }).catch(() => {})
  const s = sprites.get(login); if (s) flyTo(s.position.x * 0.6, s.position.z * 0.6, 22)
}

// every project or person on screen as rows: the same picture as the scene, for a screen reader, a keyboard, or anyone
// who prefers a list to blocks. The counters in the header open them. A list holds the moment it was opened (a list
// that changed under the focus would be read out again and again) and follows a change of period.
let listKind = null, listShown = false, listPeriod = null, restOpen = false, backTo = null
function openList(kind) {
  if (kind === 'feed') { closeDrawer(); showTab('feed'); $('tab-feed').focus(); return }
  listKind = kind; restOpen = false
  showDrawer()
  renderList()
  focusDrawer()
}
const repoRow = (i) => {
  const r = repos[i], n = W.n[i], b = W.b[i]
  const label = `${short(r.name)}, ${gname(r.group)}: ${[n ? cnt('upd', n) : t('l.noUpd'), b ? cnt('auto', b) : ''].filter(Boolean).join(', ')}`
  return `<li><button type="button" class="row" data-repo="${i}" data-key="${esc(r.name)}" aria-label="${esc(label)}"><i class="sw" ${n ? dataF(W.last[i]) : b ? 'data-f="auto"' : ''} style="background-color:${n ? kvar(W.last[i]) : b ? 'var(--bot)' : 'var(--dormant)'}"></i><span>${esc(short(r.name))}<small>${esc(gname(r.group))}</small></span><b>${n || ''}${b ? `<i>${b}</i>` : ''}</b></button></li>`
}
const personRow = ([a, n]) => `<li><button type="button" class="row" data-person="${a}" data-key="${esc(actors[a][0])}" aria-label="${esc(`${actors[a][0]}: ${cnt('upd', n)}`)}"><img src="${esc(avatarUrl(a))}" alt="" loading="lazy"><span>${esc(actors[a][0])}</span><b>${n}</b></button></li>`
function renderList() {
  listShown = true; listPeriod = T.period
  const had = $('drawer').contains(document.activeElement) ? document.activeElement.dataset.key : null
  let body
  if (listKind === 'people') {
    const ps = [...W.people].sort((x, y) => y[1] - x[1] || actors[x[0]][0].localeCompare(actors[y[0]][0]))
    body = ps.length ? `<ol class="list people">${ps.map(personRow).join('')}</ol>` : `<p class="sub">${esc(t('l.none'))}</p>`
  } else {
    const all = repos.map((_, i) => i)
    const busy = all.filter((i) => W.n[i]).sort((x, y) => W.n[y] - W.n[x] || W.b[y] - W.b[x] || repos[x].name.localeCompare(repos[y].name))
    const rest = all.filter((i) => !W.n[i]).sort((x, y) => W.b[y] - W.b[x] || repos[x].name.localeCompare(repos[y].name))
    body = `<p class="key"><i class="h"></i>${esc(t('people'))} <i class="b"></i>${esc(t('automatic'))}</p>` +
      (busy.length ? `<ol class="list">${busy.map(repoRow).join('')}</ol>` : `<p class="sub">${esc(t('l.none'))}</p>`) +
      (rest.length ? `<button type="button" class="share-btn more" data-rest data-key="rest" aria-expanded="${restOpen}">${esc(cnt('l.rest', rest.length))}</button>${restOpen ? `<ol class="list">${rest.map(repoRow).join('')}</ol>` : ''}` : '')
  }
  $('drawer-body').innerHTML = `<h2 tabindex="-1">${esc(t(listKind === 'people' ? 'l.people' : 'l.repos'))}</h2><p class="sub">${esc(shown('k.'))}</p>${body}`
  if (had) $('drawer-body').querySelector(`[data-key="${CSS.escape(had)}"]`)?.focus({ preventScroll: true })
}
$('drawer-body').addEventListener('click', (e) => {
  if (e.target.closest('[data-back]')) { renderList(); focusDrawer(); return }
  if (e.target.closest('[data-rest]')) { restOpen = !restOpen; renderList(); return }
  const fromList = !!e.target.closest('.list')
  const r = e.target.closest('[data-repo]'); if (r) { backTo = fromList ? listKind : null; openRepo(+r.dataset.repo) }
  const p = e.target.closest('[data-person]'); if (p) { backTo = fromList ? listKind : null; openPerson(+p.dataset.person) }
})
$('drawer-close').addEventListener('click', closeDrawer)
for (const b of document.querySelectorAll('.kpi')) b.addEventListener('click', () => openList(b.dataset.list))
$('skip').addEventListener('click', (e) => { e.preventDefault(); openList('repos') })

// ================= bars: the projects as rows, on a phone =================
// the same window as the scene: one bar per project with work by people, as long as that work and in the colours of its
// kinds, with the faces of who did it at its end. The busiest come first; a row slides to its new place and lights up when
// work lands on it. Nothing moves while a finger is on the list: the new order waits until it lets go
const bv = { rows: new Map(), hold: 0, pending: false, timer: 0, lang: null, rest: false, restSig: '' }
function repoMedals() {
  const m = new Map(), L = S?.leaders
  if (L) for (const p of ['day', 'week', 'month']) { const w = L[p]?.repos?.[0]; if (w && w[1] > 0) m.set(w[0], p) }
  return m
}
const barScore = (i) => (filt.fam ? W.fc[i]?.[FAMS.indexOf(filt.fam)] || 0 : W.n[i])
function barRow(key) {
  const li = document.createElement('li')
  li.className = 'bvr'; li.dataset.key = key
  li.innerHTML = '<button type="button" class="bvr-main"><span class="bvr-head"><span class="bvr-name"></span><small></small><span class="bvr-tags"></span><b class="bvr-n"></b></span><span class="bvr-line"><span class="bvr-bar"></span></span></button><span class="bvr-faces"></span>'
  return li
}
function setRow(li, i, n, max, medal) {
  const r = repos[i], q = (s) => li.querySelector(s)
  li.dataset.i = i
  // the square root, like the scene's log for heights: a project with 4 next to one with 53 still shows a bar
  li.style.setProperty('--w', Math.max(0.04, Math.sqrt(n / max)).toFixed(3))
  const name = short(r.name), group = gname(r.group)
  if (q('.bvr-name').textContent !== name) { q('.bvr-name').textContent = name; q('small').textContent = group }
  q('.bvr-n').textContent = n
  q('.bvr-main').setAttribute('aria-label', `${name}, ${group}: ${cnt('upd', n)}${medal ? `, ${t(`b.repos.${medal}`)}` : ''}`)
  const segs = filt.fam ? [[filt.fam, n]] : FAMS.map((f, k) => [f, W.fc[i]?.[k] || 0]).filter((x) => x[1])
  const segSig = segs.join()
  if (li.dataset.segs !== segSig) { li.dataset.segs = segSig; q('.bvr-bar').innerHTML = segs.map(([f, c]) => `<i data-f="${f}" style="flex:${c};background-color:var(--f-${f})"></i>`).join('') }
  const sr = stateRepo(r.name)
  const tags = (medal ? `<span class="t-medal" title="${esc(t(`b.repos.${medal}`))}">${MEDAL}</span>` : '') + (sr?.isNew ? `<span class="t-new">${esc(t('new.repo'))}</span>` : '') + (sr?.onchain ? `<span class="t-chain">${esc(t('oc.tag'))}</span>` : '') + (followsRepo(r.name) ? '<span class="t-star">★</span>' : '')
  if (li.dataset.tags !== tags) { li.dataset.tags = tags; q('.bvr-tags').innerHTML = tags }
  const faces = [...(W.who[i] || [])].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([a]) => a)
  if (li.dataset.faces !== faces.join()) { li.dataset.faces = faces.join(); q('.bvr-faces').innerHTML = faces.map((a) => `<button type="button" data-person="${a}" aria-label="${esc(actors[a][0])}"><img src="${esc(ghAvatar(actors[a][0], actors[a][1], 52))}" alt="" loading="lazy"></button>`).join('') }
}
function renderBars(force) {
  if (VIEW !== 'bars' || !repos.length) return
  const list = $('bv')
  if (force || bv.lang !== LANG) { list.textContent = ''; bv.rows.clear(); bv.lang = LANG; bv.restSig = '' }
  $('vb-cap').textContent = filt.fam ? t('v.capFam', { fam: t('famLong.' + filt.fam) }) : t('v.cap')
  const act = [], rest = []
  repos.forEach((r, i) => { if (!filtering() || matches(i)) (barScore(i) ? act : rest).push(i) })
  act.sort((x, y) => barScore(y) - barScore(x) || W.b[y] - W.b[x] || repos[x].name.localeCompare(repos[y].name))
  const max = barScore(act[0]) || 1, medals = repoMedals()
  const order = act.map((i) => {
    const key = repos[i].name
    let li = bv.rows.get(key)
    if (!li) { li = barRow(key); bv.rows.set(key, li) }
    setRow(li, i, barScore(i), max, medals.get(key))
    return li
  })
  $('bv-none').hidden = act.length > 0; $('bv-none').textContent = t('l.none')
  // the projects with nothing by people in this window: one line that opens a plain list
  const restSig = `${rest.map((i) => repos[i].name).join('|')}#${bv.rest}`
  if (restSig !== bv.restSig) {
    bv.restSig = restSig
    $('bv-rest').innerHTML = rest.length ? `<button type="button" class="share-btn bv-more" data-bv-rest aria-expanded="${bv.rest}">${esc(cnt('l.rest', rest.length))}</button>${bv.rest ? `<ol class="bv-rest">${rest.map((i) => `<li><button type="button" data-repo="${i}"><span>${esc(short(repos[i].name))}</span><small>${esc(gname(repos[i].group))}</small></button></li>`).join('')}</ol>` : ''}` : ''
  }
  const now = [...list.children]
  if (now.length === order.length && now.every((li, k) => li === order[k])) return
  if (performance.now() < bv.hold) { bv.pending = true; return }
  // first where each row was, then the new order, then each row slides from its old place to the new one
  const was = new Map(now.map((li) => [li, li.offsetTop]))
  const keep = new Set(order)
  for (const li of now) if (!keep.has(li)) { li.remove(); bv.rows.delete(li.dataset.key) }
  order.forEach((li, k) => { if (list.children[k] !== li) list.insertBefore(li, list.children[k] || null) })
  if (REDUCED) return
  for (const li of order) {
    const y = was.get(li)
    if (y == null) { li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' }); continue }
    const d = y - li.offsetTop
    if (d) li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2,.7,.2,1)' })
  }
}
// work landing on a project: its row lights up in the colour of that work
function bvHit(w) {
  const li = bv.rows.get(repos[w.r]?.name); if (!li?.isConnected) return
  li.style.setProperty('--hit', w.b ? 'var(--bot)' : kvar(w.k))
  li.classList.remove('hit'); void li.offsetWidth; li.classList.add('hit')
}
// a finger on the list, or a scroll still running, keeps the rows where they are
function holdBars(ms) {
  bv.hold = performance.now() + ms
  clearTimeout(bv.timer)
  if (ms < 1e9) bv.timer = setTimeout(() => { if (bv.pending) { bv.pending = false; renderBars() } }, ms + 50)
}
$('barsview').addEventListener('pointerdown', () => holdBars(1e9))
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (bv.hold > performance.now() + 1e8) holdBars(1200) })
$('barsview').addEventListener('scroll', () => { if (bv.hold < performance.now() + 1e8) holdBars(1200) }, { passive: true })
$('barsview').addEventListener('click', (e) => {
  if (e.target.closest('[data-bv-rest]')) { bv.rest = !bv.rest; renderBars(); return }
  const p = e.target.closest('[data-person]'); if (p) { openPerson(+p.dataset.person); return }
  const r = e.target.closest('[data-repo]'); if (r) { openRepo(+r.dataset.repo); return }
  const row = e.target.closest('.bvr-main'); if (row) openRepo(+row.closest('.bvr').dataset.i)
})
// bars or the scene: the scene is not drawn while the bars are up, and the welcome card speaks of what is on screen
function setView(v, chosen) {
  VIEW = v
  if (chosen) store.set('view', v)
  document.body.classList.toggle('bars', v === 'bars')
  $('barsview').hidden = v !== 'bars'
  $('btn-home').hidden = v === 'bars'
  for (const b of $('viewbar').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === v))
  for (const el of document.querySelectorAll('.intro .how [data-t]')) { el.dataset.t = el.dataset.t.replace(/Bars$/, '') + (v === 'bars' ? 'Bars' : ''); el.textContent = t(el.dataset.t) }
  if (v === 'bars') renderBars(true)
  else if (!has3d) {
    // the first visit to the scene fetches three.js: the button says so until it is drawn. Without it, the bars stay
    const b = $('viewbar').querySelector('[data-view="3d"]'); b.setAttribute('aria-busy', 'true')
    loadScene().then(() => { if (VIEW === '3d') { sceneStart(); updateLayout() } })
      .catch((err) => { console.warn('scene', err); if (VIEW === '3d' && (PHONE || NEXT)) setView('bars') })
      .finally(() => b.removeAttribute('aria-busy'))
  } else if (!sceneShown) sceneStart()
  else if (repos.length) { flyHome(); people(); placeBadges() } // flights asked for while the bars were up are dropped
  updateLayout()
}
$('viewbar').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b && b.dataset.view !== VIEW) { T.lastUser = Date.now(); setView(b.dataset.view, true) } })
if (PHONE || NEXT) $('viewbar').hidden = false
setView(VIEW)

// ================= search =================
function closeSearch() { $('search').classList.remove('open'); $('results').hidden = true }
$('btn-search').addEventListener('click', () => {
  const on = !$('search').classList.contains('open')
  $('search').classList.toggle('open', on)
  if (on) { openFilters(false); $('q').focus() } else closeSearch()
})
$('q').addEventListener('input', () => {
  const q = $('q').value.trim().toLowerCase()
  if (q.length < 2) { $('results').hidden = true; return }
  const rs = repos.map((r, i) => [i, r]).filter(([, r]) => r.name.toLowerCase().includes(q)).slice(0, 8)
  const ps = actors.map((p, i) => [i, p]).filter(([, p]) => p[0].toLowerCase().includes(q)).slice(0, 6)
  $('results').innerHTML = rs.map(([i, r]) => `<li><button type="button" class="row" data-repo="${i}"><span class="sw" ${W.n[i] ? dataF(W.last[i]) : ''} style="background-color:${W.n[i] ? kvar(W.last[i]) : 'var(--dormant)'}"></span><span>${esc(short(r.name))}<small>${esc(gname(r.group))}</small></span><b>${W.n[i] || ''}</b></button></li>`).join('') +
    ps.map(([i, p]) => `<li><button type="button" class="row" data-person="${i}"><img src="${esc(avatarUrl(i))}" alt=""><span>${esc(p[0])}</span><b>${W.people.get(i) || ''}</b></button></li>`).join('') || `<li class="none">${esc(t('nothing'))}</li>`
  const typed = $('q').value.trim().slice(0, 80)
  $('results').insertAdjacentHTML('beforeend', `<li class="none"><a href="learned?q=${encodeURIComponent(typed)}&amp;lang=${LANG}">${esc(t('s.lessons', { q: typed }))}</a></li>`)
  $('results').hidden = false
})
// the arrow keys move from the search box into its results and between them; Enter opens the first one
$('q').addEventListener('keydown', (e) => {
  const b = $('results').querySelector('.row'); if (!b || $('results').hidden) return
  if (e.key === 'ArrowDown') { e.preventDefault(); b.focus() } else if (e.key === 'Enter') { e.preventDefault(); b.click() }
})
$('results').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const xs = [...$('results').querySelectorAll('.row')], k = xs.indexOf(e.target.closest('.row'))
  e.preventDefault(); (xs[k + (e.key === 'ArrowDown' ? 1 : -1)] || (e.key === 'ArrowUp' ? $('q') : xs[k]))?.focus()
})
$('results').addEventListener('click', (e) => {
  const li = e.target.closest('.row'); if (!li) return
  if (li.dataset.repo) openRepo(+li.dataset.repo)
  if (li.dataset.person) openPerson(+li.dataset.person)
  closeSearch(); $('q').blur()
})
const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.() }
$('btn-full').addEventListener('click', toggleFull)
if (!document.fullscreenEnabled) { $('btn-full').hidden = true; $('screen-full').hidden = true } // iPhones have no full screen for pages
if (SCREEN) {
  // for a call: F is full screen, and the pointer and the small bar go away after three seconds without it moving
  $('screen-full').addEventListener('click', toggleFull)
  addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === 'F') toggleFull() })
  let hideAt = 0
  const showBar = () => { document.documentElement.classList.remove('still'); clearTimeout(hideAt); hideAt = setTimeout(() => document.documentElement.classList.add('still'), 3000) }
  addEventListener('pointermove', showBar, { passive: true }); showBar()
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('drawer').hidden) closeDrawer(); closeSearch(); openFilters(false) } })
addEventListener('pointerdown', (e) => {
  // a tap outside the open filter panel closes it
  if ($('filters').classList.contains('open') && !e.target.closest('#filters, #btn-filters')) openFilters(false)
})

// ================= timeline =================
const track = $('track'), bars = $('bars')
function drawBars() {
  const now = Date.now(), N = 168, start = now - 7 * DAY
  const hp = new Array(N).fill(0), hb = new Array(N).fill(0)
  for (const w of rows) { const i = Math.floor((w.t - start) / 3600e3); if (i >= 0 && i < N) (w.b ? hb : hp)[i]++ }
  const dpr = devicePixelRatio || 1, cw = bars.clientWidth, ch = bars.clientHeight
  bars.width = cw * dpr; bars.height = ch * dpr
  const g = bars.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, cw, ch)
  const max = Math.max(1, ...hp.map((v, i) => v + hb[i])), bw = cw / N
  for (let i = 0; i < N; i++) {
    const b = (hb[i] / max) * (ch - 2), p = (hp[i] / max) * (ch - 2)
    g.globalAlpha = 0.55; g.fillStyle = tok('--mut', '#8e9aa6'); g.fillRect(i * bw + 0.5, ch - b, Math.max(1, bw - 1), b); g.globalAlpha = 1
    g.fillStyle = tok('--lime', '#cbf34d'); g.fillRect(i * bw + 0.5, ch - b - p, Math.max(1, bw - 1), p)
  }
  // seven names in a phone's width: three letters each
  const wd = (x) => { const s = new Date(x).toLocaleDateString(t('locale'), { weekday: 'short' }).replace('.', ''); return innerWidth < 640 ? s.slice(0, 3) : s }
  $('days').innerHTML = Array.from({ length: 7 }, (_, d) => `<span>${wd(start + d * DAY + DAY / 2)}</span>`).join('')
}
function drawHead() {
  const now = Date.now(), start = now - 7 * DAY
  const x = Math.max(0, Math.min(1, (T.t - start) / (7 * DAY)))
  const wx = Math.max(0, (T.t - span() - start) / (7 * DAY))
  $('head').style.left = `${(x * 100).toFixed(3)}%`
  $('window').style.left = `${(wx * 100).toFixed(3)}%`; $('window').style.width = `${((x - wx) * 100).toFixed(3)}%`
  $('head-label').textContent = T.mode === 'live' || T.mode === 'done' ? t('tl.now') : fmtDay(T.t)
  $('head-label').style.transform = `translateX(${x > 0.92 ? -100 : x < 0.08 ? 0 : -50}%)`
  track.classList.add('ready')
  track.setAttribute('aria-valuenow', String(Math.round(x * 100)))
  track.setAttribute('aria-valuetext', $('head-label').textContent)
}
function timeAtX(clientX) { const b = track.getBoundingClientRect(); const f = Math.max(0, Math.min(1, (clientX - b.left) / b.width)); return Date.now() - 7 * DAY + f * 7 * DAY }
let dragging = false
track.addEventListener('pointerdown', (e) => { dragging = true; track.setPointerCapture(e.pointerId); pauseAt(timeAtX(e.clientX)) })
track.addEventListener('pointermove', (e) => { if (dragging) pauseAt(timeAtX(e.clientX)) })
track.addEventListener('pointerup', () => { dragging = false })
track.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 6 * 3600e3 : 3600e3
  if (e.key === 'ArrowLeft') pauseAt(T.t - step)
  if (e.key === 'ArrowRight') pauseAt(Math.min(Date.now(), T.t + step))
  if (e.key === 'End') goLive(true)
})
function seekPtr() { let lo = 0, hi = rows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m].t <= T.t) lo = m + 1; else hi = m } T.ptr = lo }
let lastWindowAt = 0
function setPlay(on) { $('btn-play').textContent = on ? '❚❚' : '▶'; $('btn-play').setAttribute('aria-label', t(on ? 'tl.pause' : 'tl.play')); $('btn-play').title = t(on ? 'tl.pause' : 'tl.play') }
function pauseAt(at) {
  if (T.period === 'live') T.period = 'day'
  T.mode = 'paused'; T.auto = false; T.chosen = true; T.lastUser = Date.now(); T.holdTicker = 0
  T.t = Math.min(Date.now(), at)
  seekPtr(); computeWindow(); feed(); drawHead()
  let k = T.ptr - 1
  while (k >= 0 && (rows[k].b || rows[k].r < 0)) k--
  setNow(fmtDay(T.t), k >= 0 ? t('recent', { line: line(rows[k]), ago: fmtDay(rows[k].t) }) : '')
  setPlay(false)
}
function goLive(chosen) {
  T.mode = 'live'; T.period = 'live'; T.auto = false; T.t = Date.now(); T.lastLive = Date.now(); T.holdTicker = 0
  if (chosen) T.chosen = true
  $('periods').querySelector('.p-live').classList.remove('ping')
  seekPtr(); computeWindow(); feed(); drawHead()
  setNow(fmtClock(Date.now()), liveText())
  setPlay(false)
}
// play a period from its start (or from a paused moment) up to now
function play(period, { auto = false, from = null } = {}) {
  T.period = period; T.mode = 'replay'; T.auto = auto; T.holdTicker = 0
  T.rate = REDUCED ? 1e9 : PERIOD[period].span / PERIOD[period].ms
  T.t = from ?? Date.now() - PERIOD[period].span
  seekPtr(); computeWindow(); feed(); drawHead()
  setNow(fmtDay(T.t), from == null ? t(auto ? 'replay.auto' : 'replay.' + period) : null, 'now')
  if (from == null) T.holdTicker = performance.now() + 4500 // say what is playing before the first update takes the line
  setPlay(true)
}
// a period at once, held still; the play button replays it (the trial's way, for everyone since 2026-11-02: replayed
// from its start, 7 days read "4 updates" for the first seconds)
function whole(period) {
  T.period = period; T.mode = 'done'; T.auto = false; T.doneAt = Infinity; T.t = Date.now(); T.holdTicker = 0
  seekPtr(); computeWindow(); feed(); drawHead()
  setNow(fmtClock(T.t), t('whole.' + period), 'now')
  setPlay(false)
}
$('periods').addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]'); if (!b) return
  T.lastUser = Date.now(); T.chosen = true
  if (b.dataset.p === 'live') goLive(true); else whole(b.dataset.p)
})
$('btn-play').addEventListener('click', () => {
  T.lastUser = Date.now(); T.chosen = true
  if (T.mode === 'replay') { pauseAt(T.t); return }
  if (T.mode === 'paused' && T.t < Date.now() - 60e3) { play(T.period, { from: T.t }); return }
  play(T.period === 'live' ? 'day' : T.period)
})
function advance(to) {
  // fire every event between the old and the new time
  let n = 0
  while (T.ptr < rows.length && rows[T.ptr].t <= to) {
    const w = rows[T.ptr++]
    if (n++ < 12) fire(w)
    if (!w.b && w.r >= 0) setNow(fmtDay(w.t), line(w))
  }
  T.t = to
}
const quiet = () => { const last = [...rows].reverse().find((w) => !w.b && w.r >= 0); return !last || Date.now() - last.t > QUIET_MS }
function stepTime(now, dt) {
  const idle = !REDUCED && !introOpen && !document.hidden && Date.now() - T.lastUser > 8000
  if (T.mode === 'live') {
    T.t = Date.now()
    if (T.autoAt && now > T.autoAt && !introOpen) { T.autoAt = 0; if (quiet() && !T.chosen) play('day', { auto: true }) }
    // nobody picked live and nothing has happened for a while: show the day rather than a still scene
    else if (!T.chosen && idle && quiet() && Date.now() - T.lastLive > IDLE_MS && rows.length) play('day', { auto: true })
  } else if (T.mode === 'replay') {
    const to = Math.min(Date.now(), T.t + dt * 1000 * T.rate)
    advance(to)
    $('clock').textContent = fmtDay(T.t)
    if (to >= Date.now() - 1000) {
      T.mode = 'done'; T.doneAt = now; T.t = Date.now()
      computeWindow(); feed(); drawHead(); setNow(fmtClock(T.t), null); setPlay(false)
    }
  } else if (T.mode === 'done') {
    // hold the whole period on screen for a moment, then play it again
    if (idle && now - T.doneAt > 12000) play(T.period, { auto: T.auto })
  }
  if ((T.mode === 'live' || T.mode === 'replay') && now - lastWindowAt > 400) { lastWindowAt = now; computeWindow(); drawHead(); if (T.mode !== 'live') feed(true) }
}

// ================= live =================
function onLive(e) {
  let ri = repos.findIndex((r) => r.name === e.repo)
  if (ri < 0) ri = addRepo({ name: e.repo, group: e.group, desc: '', tags: e.tags || [], pushedAt: e.at })
  const w = { t: Date.parse(e.at), k: e.kind, r: ri, a: actorOf(e.actor, e.avatar), b: e.bot ? 1 : 0, title: e.title || '', url: e.url, c: e.commits || 0 }
  rows.push(w); rows.sort((x, y) => x.t - y.t)
  drawBars()
  // an automatic replay gives way to the real thing; a period someone chose stays, and Live lights up instead
  if ((T.mode === 'replay' || T.mode === 'done') && T.auto) goLive()
  if (T.mode !== 'live') { if (!w.b) { const b = $('periods').querySelector('.p-live'); b.classList.add('ping'); b.title = t('p.new') } return }
  if (!w.b) T.lastLive = Date.now()
  seekPtr(); computeWindow()
  fire(w)
  if (!w.b) {
    setNow(fmtClock(w.t), t('recent', { line: line(w), ago: ago(w.t) }))
    if (!filtering() || matches(w.r, w.k, w.a)) $('feed').insertAdjacentHTML('afterbegin', feedItem(w, true))
    while ($('feed').children.length > 80) $('feed').lastElementChild.remove()
  }
}
let online = false
function liveDot() { $('live').classList.toggle('on', online); $('live').title = t(online ? 'live.on' : 'live.off') }
function connect() {
  const es = new EventSource('api/stream')
  es.onopen = () => { online = true; liveDot() }
  es.onmessage = (m) => { try { onLive(JSON.parse(m.data)) } catch (err) { console.error(err) } }
  es.addEventListener('news', (m) => { try { onNews(JSON.parse(m.data)) } catch (err) { console.error(err) } })
  es.onerror = () => { online = false; liveDot() }
}

// ================= language and the welcome card =================
function applyLang() {
  document.documentElement.lang = t('locale')
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t)
  for (const el of document.querySelectorAll('a[data-href]')) el.href = `${el.dataset.href}${el.dataset.href.includes('?') ? '&' : '?'}lang=${LANG}`
  for (const el of document.querySelectorAll('[data-t-label]')) { el.setAttribute('aria-label', t(el.dataset.tLabel)); el.title = t(el.dataset.tLabel) }
  $('q').placeholder = innerWidth <= 860 ? t('search') : innerWidth < 1200 ? t('searchShort') : t('search')
  accountOn(!!document.querySelector('meta[name="pulse-account"]'))
  $('menu-slot').innerHTML = accountHtml(t, { lang: LANG }) + menuHtml(t, { lang: LANG, current: 'live', looks: true }); document.dispatchEvent(new Event('pm:drawn'))
  $('views-slot').innerHTML = viewsHtml(t, { lang: LANG, current: 'live' })
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === LANG))
  $('legend').innerHTML = FAMS.map((f) => `<span><i data-f="${f}" style="background-color:var(--f-${f})"></i>${esc(t('famLong.' + f))}</span>`).join('') + `<span><i data-f="auto" style="background-color:var(--mut)"></i>${esc(t('automaticLong'))}</span>`
  for (const b of document.querySelectorAll('.kpi')) b.title = t('l.see.' + b.dataset.list)
  for (const o of groupLabels) labelText(o.element)
  for (const o of subLabels) subText(o.element)
  buildFilters(); liveDot(); setPlay(T.mode === 'replay'); renderNews(); notifyState()
  if (!repos.length) { $('ticker').textContent = t('connecting'); updateLayout(); return }
  computeWindow(); feed(); drawBars(); drawHead(); renderHighlights(); placeBadges()
  if (listShown && !$('drawer').hidden) renderList()
  if (T.mode === 'live') setNow(fmtClock(Date.now()), liveText()); else setNow(T.mode === 'done' ? fmtClock(T.t) : fmtDay(T.t), null)
  updateLayout()
}
for (const b of document.querySelectorAll('#intro [data-lang]')) b.addEventListener('click', () => { LANG = b.dataset.lang; store.set('lang', LANG); applyLang() })
// the menu: what belongs to this page happens in place, the rest are links
$('menu-slot').addEventListener('click', (e) => {
  const lb = e.target.closest('[data-lang]')
  if (lb) { LANG = lb.dataset.lang; store.set('lang', LANG); applyLang(); return }
  const a = e.target.closest('[data-act]'), act = a?.dataset.act
  if (!['live', 'notices', 'add', 'about'].includes(act)) return
  e.preventDefault(); a.closest('details').open = false
  if (act === 'notices') goTo('notices')
  else if (act === 'add') goTo('suggest')
  else if (act === 'about') openIntro()
})
let introFrom = null
// with the welcome card up, the page behind it is out of reach of the keyboard and of screen readers (aria-modal alone
// does not stop Tab)
function backdropInert(on) { for (const el of document.body.children) if (el.id !== 'intro' && el.tagName !== 'SCRIPT') el.inert = on }
function openIntro() {
  introFrom = document.activeElement
  introOpen = true; $('intro').hidden = false
  // room to read the rest on a big screen; on a phone the button comes first and the rest is one tap away
  $('intro-more').open = matchMedia('(min-width: 861px) and (min-height: 700px)').matches
  backdropInert(true)
  $('intro-go').focus({ preventScroll: true }) // the button is at the foot of a long card: focusing it must not scroll the title away
  $('intro').querySelector('.card').scrollTop = 0
}
// the first visit: after the intro, a short flight to the project and the person of the week, then back home. Any
// touch of the controls, a key or a click ends it: a hand on the scene keeps the view it takes, anything else goes
// home, or the camera stays where the tour left it, often over an empty corner (2026-10-29)
let tour = null
function stopTour(e) {
  if (!tour) return
  clearTimeout(tour); tour = null
  if (!e?.target?.closest?.('#stage')) flyHome()
}
function startTour() {
  if (REDUCED || MOBILE || VIEW === 'bars' || !sceneShown || !S?.leaders) return
  const w = S.leaders.week, stops = []
  const ri = repos.findIndex((r) => r.name === w.repos[0]?.[0])
  if (ri >= 0 && cell[ri]) stops.push({ x: cell[ri].x, z: cell[ri].z, d: 16, text: `${t('b.repos.week')}: ${short(repos[ri].name)}` })
  const sp = sprites.get(w.people[0]?.[0])
  if (sp) stops.push({ x: sp.position.x * 0.6, z: sp.position.z * 0.6, d: 22, text: `${t('b.people.week')}: ${sp.userData.login}` })
  if (!stops.length) return false
  let k = 0
  const step = () => {
    if (introOpen || !$('drawer').hidden) { tour = null; return }
    if (k < stops.length) { const st = stops[k++]; flyTo(st.x, st.z, st.d); $('ticker').textContent = st.text; T.holdTicker = performance.now() + 3800; tour = setTimeout(step, 3600) }
    else { flyHome(); tour = null }
  }
  tour = setTimeout(step, 500)
  return true
}
for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, stopTour, { capture: true, passive: true })
function closeIntro() {
  if (!introOpen) return
  const first = !store.get('seen')
  introOpen = false; $('intro').hidden = true; backdropInert(false); store.set('seen', '1')
  introFrom?.focus?.()
  const touring = first && startTour()
  if (newsWaiting) { showNewsToast(newsWaiting); newsWaiting = null }
  // a quiet hour would greet a newcomer with a still scene: start the day's replay almost at once, or after the tour
  if (T.mode === 'live' && quiet() && !T.chosen) T.autoAt = performance.now() + (touring ? 9500 : 1200)
}
$('intro-go').addEventListener('click', closeIntro)
$('intro').addEventListener('click', (e) => { if (e.target === $('intro')) closeIntro() })
addEventListener('keydown', (e) => { if (e.key === 'Escape' && introOpen) closeIntro() })
applyLang()
// a shared link opens on what it shares: the welcome card would sit on top of it (it covered the whole card at 390 px),
// so a first visit through a link gets one line in the panel and in the project card, with the card one tap away
const SHARED = ['repo', 'person', 'h', 'tab'].some((k) => new URLSearchParams(location.search).has(k))
const hideNewHere = () => { for (const el of document.querySelectorAll('.newhere')) el.hidden = true }
if (!store.get('seen') && !SCREEN) {
  if (SHARED) { for (const el of document.querySelectorAll('.newhere')) el.hidden = false; store.set('seen', '1') } else openIntro()
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-newhere]'); if (!b) return
  if (b.dataset.newhere === 'open') openIntro()
  hideNewHere()
})

// ================= frame =================
let last = performance.now(), slow = 0, frames = 0, acc = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000); last = now
  // with the bars up (or the scene still on its way) the clock and the numbers run, and the scene waits undrawn
  if (VIEW === 'bars' || !sceneShown) { stepTime(now, dt); stepTweens(now); return }
  stepTime(now, dt); stepTweens(now) // the clock and the numbers run at every frame, and cost almost nothing
  // the scene: flat out while something moves, at a beat while nothing does. A comet, a flight, a ring, a block still
  // settling, the camera or the pointer count as moving; the beat catches whatever no one announced
  const busy = !!flight || comets.length > 0 || rings.length > 0 || waves.length > 0 || settling || now < activeUntil
  const gap = busy ? (introOpen ? 1000 / (weak ? 8 : 15) : weak ? 1000 / 20 : 0) : calm() ? BEAT_CALM : introOpen ? BEAT_COVERED : BEAT
  const since = now - lastDraw
  if (since < gap - 2) return
  lastDraw = now
  const sdt = Math.min(0.1, since / 1000)
  stepFlight(sdt); stepPeople(sdt); stepComets(sdt); stepFx(sdt, now); stepHover()
  controls.update()
  settling = false
  if (mesh) {
    for (let i = 0; i < mesh.count; i++) {
      const c = cell[i]; if (!c) continue
      const grow = Math.min(1, Math.max(0, (now - c.born) / 900))
      c.h += (c.hT * grow - c.h) * Math.min(1, sdt * 5)
      c.glow *= Math.exp(-sdt * 2.2)
      c.pop = Math.max(0, (c.pop || 0) - sdt * 2.5)
      c.dim += (c.dimT - c.dim) * Math.min(1, sdt * 6)
      if (Math.abs(c.hT * grow - c.h) > 0.004 || c.glow > 0.02 || c.pop > 0.02 || Math.abs(c.dimT - c.dim) > 0.004) settling = true
      const breathe = W.n[i] && !calm() ? 1 + 0.18 * Math.sin(now / 700 + i * 1.7) : 1
      const sxz = 0.82 * (1 + c.hover * 0.12 + c.pop * 0.25)
      tmpS.set(sxz, Math.max(0.02, c.h * (1 + c.pop * 0.35)), sxz)
      tmpP.set(c.x, 0, c.z)
      tmpM.compose(tmpP, tmpQ, tmpS)
      mesh.setMatrixAt(i, tmpM)
      if (LIGHT) { // on paper a block fades toward the paper, darkens under the pointer and takes the colour of a comet as it lands
        tmpC.copy(c.base).lerp(PAPER, 1 - c.dim).multiplyScalar(1 - c.hover * 0.22)
        tmpC.lerp(c.flash, Math.min(0.85, c.glow * 0.3) * c.dim)
      } else {
        tmpC.copy(c.base).multiplyScalar(breathe * c.dim + c.hover * 0.6)
        tmpC.r += c.flash.r * c.glow * c.dim; tmpC.g += c.flash.g * c.glow * c.dim; tmpC.b += c.flash.b * c.glow * c.dim
      }
      mesh.setColorAt(i, tmpC)
    }
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true
  }
  for (const o of sceneBadges) { const c = cell[o.userData.cell]; if (c) o.position.set(c.x, c.h + 0.55, c.z) }
  if (useBloom && !LIGHT && composer) composer.render(); else renderer.render(scene, camera)
  labelRenderer.render(scene, camera)
  // every drawn frame: medals ride on blocks that grow during a replay, so a label can reach another one between two checks
  cull(now)
  // slow device: first drop the bloom, then hold still (calm). Only a stretch of busy frames is timed: a beat is slow on purpose
  if (busy && wasBusy && since < 200) { acc += since / 1000; frames++ } else { acc = 0; frames = 0 }
  wasBusy = busy
  if (acc > 2) {
    if (frames / acc < 28) slow++; else slow = 0
    if (slow >= 2) { slow = 0; if (useBloom) { useBloom = false; renderer.setPixelRatio(1) } else weak = true }
    acc = 0; frames = 0
  }
}
document.addEventListener('visibilitychange', () => wake(800))
addEventListener('resize', () => {
  if (has3d) {
    camera.aspect = innerWidth / innerHeight
    renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); labelRenderer.setSize(innerWidth, innerHeight)
    bloom?.resolution.set(innerWidth / 2, innerHeight / 2)
    wake(800)
  }
  updateLayout(); setHome()
  drawBars(); drawHead()
})

// ================= start =================
function ingest(N) {
  S = N
  repos = S.repos.map((r) => ({ name: r.name, group: r.group, desc: r.desc, tags: r.tags || [], pushedAt: r.pushedAt, lang: r.lang || '' }))
  actors = S.history.actors.map(([l, av, f]) => [l, av, f || '']); actorIdx.clear(); actors.forEach(([l], i) => actorIdx.set(l, i))
  rows = S.history.rows.map(([at, k, r, a, b, title, c]) => ({ t: at * 1000, k: S.history.kinds[k], r, a, b, title: title || '', c: c || 0 }))
  rows.sort((x, y) => x.t - y.t)
  // links for the feed come from the latest events with titles and urls
  const urls = new Map(S.events.map((e) => [`${e.repo}|${Date.parse(e.at)}`, e.url]))
  for (const w of rows) { const u = urls.get(`${repos[w.r]?.name}|${w.t}`); if (u) w.url = u }
}
async function load() {
  // index.html's head asked for the state before this file came; a request that failed there is made again here
  const early = window.pulseState; window.pulseState = null
  let res = early ? await early : null
  if (!res?.ok) res = await fetch('api/state')
  if (!res.ok) throw new Error(`state ${res.status}`)
  ingest(await res.json())
  // the scene first: a shared link flies the camera to what it names, so the camera has to be there
  if (VIEW === '3d') await loadScene().catch(() => {})
  sceneStart()
  updateLayout()
  goLive()
  drawBars(); drawHead(); renderHighlights(); placeBadges()
  document.documentElement.classList.remove('wait')
  if (quiet()) T.autoAt = performance.now() + 3500 // after the opening flight
  openFromLink()
  renderNews(); newsToastOnLoad()
  if (pushOk && Notification.permission === 'granted') syncFollows(false)
}
// every few minutes: projects that joined or left, new organisations, fresh highlights. The server answers 304 when
// nothing changed; a hidden tab asks for nothing and catches up when it is looked at again
let refreshedAt = 0
async function refresh() {
  refreshedAt = Date.now()
  try {
    const res = await fetch('api/state'); if (!res.ok) return
    const before = repos.map((r) => r.name).join('|')
    ingest(await res.json())
    if (repos.map((r) => r.name).join('|') !== before) buildCells()
    else for (const o of groupLabels) labelText(o.element)
    seekPtr(); computeWindow(); feed(); drawBars(); drawHead(); renderHighlights(); placeBadges()
  } catch (err) { console.warn('refresh', err) }
}
load().then(() => {
  refreshedAt = Date.now()
  connect(); requestAnimationFrame(frame)
  setInterval(() => { if (!document.hidden) refresh() }, REFRESH_MS)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - refreshedAt > REFRESH_MS) refresh() })
}).catch((err) => { console.error(err); document.documentElement.classList.remove('wait'); $('ticker').textContent = t('err.load'); setTimeout(() => location.reload(), 10000) })
