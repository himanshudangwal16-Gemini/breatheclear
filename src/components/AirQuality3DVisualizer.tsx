import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, ChevronDown, ChevronUp, Compass, Eye, Layers, RotateCcw } from 'lucide-react';
import type { AqiScale, HourlyForecastPoint } from '../types/airQuality';
import { getSeverityStyles, getTokenForValue } from '../lib/aqiVisuals';

export interface CitySeries3D {
  name: string;
  country: string;
  hourly: HourlyForecastPoint[];
}

interface AirQuality3DVisualizerProps {
  series: CitySeries3D[];
  scale: AqiScale;
  darkMode: boolean;
  lowBandwidth?: boolean;
  title?: string;
  subtitle?: string;
}

interface InspectedBar {
  city: string;
  hourLabel: string;
  value: number | null;
  pm25: number | null;
  windKmh: number | null;
  categoryLabel: string;
  token: ReturnType<typeof getTokenForValue>;
}

type CameraPreset = 'perspective' | 'side' | 'top';

// Reusable module-scope math objects (zero GC allocations in animation/render loop)
const _mouse = new THREE.Vector2();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function getScaleVal(point: HourlyForecastPoint, scale: AqiScale): number | null {
  if (scale === 'india_naqi') return point.indiaNaqi;
  if (scale === 'eu_eaqi') return point.euAqi;
  return point.usAqi;
}

function getCategoryName(val: number | null, scale: AqiScale): string {
  const token = getTokenForValue(val, scale);
  if (val === null) return 'Unavailable';
  if (token === 'good') return 'Good';
  if (token === 'fair') return scale === 'india_naqi' ? 'Satisfactory' : 'Moderate';
  if (token === 'moderate') return scale === 'us_epa' ? 'Sensitive Groups' : 'Moderate';
  if (token === 'poor') return scale === 'us_epa' ? 'Unhealthy' : 'Poor';
  if (token === 'very_poor') return 'Very Unhealthy';
  return 'Hazardous / Severe';
}

function createProceduralGridTexture(darkMode: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = darkMode ? '#0D1B2A' : '#EBF3FA';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = darkMode ? 'rgba(169, 204, 238, 0.14)' : 'rgba(47, 85, 120, 0.12)';
    ctx.lineWidth = 2;
    const step = 64;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    ctx.strokeStyle = darkMode ? 'rgba(76, 155, 224, 0.28)' : 'rgba(76, 155, 224, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, size - 4, size - 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(15, 29, 45, 0.42)');
    grad.addColorStop(0.65, 'rgba(15, 29, 45, 0.14)');
    grad.addColorStop(1, 'rgba(15, 29, 45, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTextLabelTexture(label: string, darkMode: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = darkMode ? '#A9CCEE' : '#2F5578';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 22), 492, 48);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const AirQuality3DVisualizer: React.FC<AirQuality3DVisualizerProps> = ({
  series,
  scale,
  darkMode,
  lowBandwidth = false,
  title = '3D Air Quality Variation Skyline',
  subtitle = 'Drag to orbit, scroll to zoom, and click or hover any 3D column to inspect hourly air quality from Good (Green) to Severe (Red).',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [showThreshold, setShowThreshold] = useState(true);
  const [preset, setPreset] = useState<CameraPreset>('perspective');
  const [inspected, setInspected] = useState<InspectedBar | null>(null);

  const presetRef = useRef<CameraPreset>('perspective');
  const triggerCameraRef = useRef<((p: CameraPreset) => void) | null>(null);
  const thresholdGroupRef = useRef<THREE.Group | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  const normalizedSeries = useMemo(() => {
    return series
      .filter((s) => s.hourly.length > 0)
      .slice(0, 3)
      .map((s) => ({
        ...s,
        points: s.hourly.slice(0, 24),
      }));
  }, [series]);

  // Compute default inspected bar (current hour of first city)
  useEffect(() => {
    const firstCity = normalizedSeries[0];
    const firstPt = firstCity?.points[0];
    if (firstCity && firstPt) {
      const val = getScaleVal(firstPt, scale);
      setInspected({
        city: firstCity.name,
        hourLabel: firstPt.hourLabel,
        value: val,
        pm25: firstPt.pm2_5,
        windKmh: firstPt.windSpeedKmh,
        categoryLabel: getCategoryName(val, scale),
        token: getTokenForValue(val, scale),
      });
    }
  }, [normalizedSeries, scale]);

  // Toggle safe-threshold laser plane visibility cleanly without rebuilding WebGL scene
  useEffect(() => {
    if (thresholdGroupRef.current) {
      thresholdGroupRef.current.visible = showThreshold;
      requestRenderRef.current?.();
    }
  }, [showThreshold]);

  useEffect(() => {
    if (lowBandwidth || normalizedSeries.length === 0) return;
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL strictly from renderer string (never userAgent)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 420;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // WebGL context loss/restore safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const bgHex = darkMode ? 0x09131e : 0xeef5fc;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.024);

    // Mandatory studio environment map for crisp metallic caps & glass columns
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    const rowCount = normalizedSeries.length;
    const baseDist = rowCount > 1 ? 18.5 : 15.8;
    camera.position.set(baseDist * 0.62, rowCount > 1 ? 10.5 : 8.8, baseDist * 0.85);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 8;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.target.set(0, 1.8, 0);
    controls.update();

    // 3-Point Balanced Studio Lighting (warm key + cool logo-blue hemisphere fill + crisp rim)
    const hemiLight = new THREE.HemisphereLight(0xa9ccee, darkMode ? 0x102033 : 0x2f5578, darkMode ? 0.95 : 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, darkMode ? 1.85 : 2.1);
    keyLight.position.set(11, 18, 12);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -16;
      keyLight.shadow.camera.right = 16;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x4c9be0, darkMode ? 1.15 : 0.8);
    rimLight.position.set(-14, 9, -12);
    scene.add(rimLight);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const gridTex = createProceduralGridTexture(darkMode);
    gridTex.anisotropy = maxAnisotropy;
    textures.push(gridTex);

    const shadowTex = createContactShadowTexture();
    textures.push(shadowTex);

    // Architectural Stage Deck (multi-part composite base grounded at Y=0)
    const stageWidth = 17.6;
    const stageDepth = rowCount === 1 ? 5.2 : rowCount === 2 ? 8.2 : 11.2;

    const contactGeo = new THREE.PlaneGeometry(stageWidth * 1.35, stageDepth * 1.45);
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: darkMode ? 0.55 : 0.35,
    });
    const contactPlane = new THREE.Mesh(contactGeo, contactMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = -0.34;
    scene.add(contactPlane);
    geometries.push(contactGeo);
    materials.push(contactMat);

    const deckGeo = new THREE.BoxGeometry(stageWidth, 0.32, stageDepth);
    const deckMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x132437 : 0xdbe9f6,
      roughness: 0.65,
      metalness: 0.2,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = -0.16;
    deck.receiveShadow = !isSoftwareGl;
    scene.add(deck);
    geometries.push(deckGeo);
    materials.push(deckMat);

    // Brushed logo-navy outer frame rail around deck
    const trimGeo = new THREE.BoxGeometry(stageWidth + 0.24, 0.14, stageDepth + 0.24);
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x2f5578,
      roughness: 0.28,
      metalness: 0.78,
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.y = -0.24;
    scene.add(trim);
    geometries.push(trimGeo);
    materials.push(trimMat);

    // Top calibrated coordinate grid surface (offset Y=+0.01 + polygonOffset to avoid Z-fighting)
    const gridPlaneGeo = new THREE.PlaneGeometry(stageWidth - 0.3, stageDepth - 0.3);
    const gridPlaneMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.75,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const gridPlane = new THREE.Mesh(gridPlaneGeo, gridPlaneMat);
    gridPlane.rotation.x = -Math.PI / 2;
    gridPlane.position.y = 0.01;
    gridPlane.receiveShadow = !isSoftwareGl;
    scene.add(gridPlane);
    geometries.push(gridPlaneGeo);
    materials.push(gridPlaneMat);

    // Compute dynamic vertical scaling so both clean green cities and severe smog cities read dramatically
    const allVals = normalizedSeries.flatMap((s) =>
      s.points.map((p) => getScaleVal(p, scale)).filter((v): v is number => v !== null),
    );
    const scalePeak = Math.max(
      scale === 'eu_eaqi' ? 100 : 200,
      allVals.length > 0 ? Math.max(...allVals) * 1.12 : 200,
    );
    const maxColHeight = 6.2;

    // Shared geometries for multi-part composite AQI columns (Pedestal + Core Prism + Brushed Cap)
    const pedestalGeo = new THREE.BoxGeometry(0.48, 0.12, 0.48);
    const coreGeo = new THREE.BoxGeometry(0.38, 1.0, 0.38);
    const capGeo = new THREE.BoxGeometry(0.42, 0.07, 0.42);
    geometries.push(pedestalGeo, coreGeo, capGeo);

    const pedestalMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x1d354f : 0x9cb9d6,
      roughness: 0.62,
      metalness: 0.35,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xa9ccee,
      roughness: 0.22,
      metalness: 0.85,
    });
    materials.push(pedestalMat, capMat);

    const interactiveMeshes: THREE.Mesh[] = [];
    const colSpacingX = 0.66;
    const rowSpacingZ = 2.85;

    normalizedSeries.forEach((cityRow, rIdx) => {
      const zPos = (rIdx - (rowCount - 1) / 2) * rowSpacingZ;

      // Recessed city track rail
      const railGeo = new THREE.BoxGeometry(stageWidth - 1.1, 0.04, 0.82);
      const railMat = new THREE.MeshStandardMaterial({
        color: darkMode ? 0x152a40 : 0xcde0f2,
        roughness: 0.7,
        metalness: 0.2,
      });
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, 0.02, zPos);
      scene.add(rail);
      geometries.push(railGeo);
      materials.push(railMat);

      // City label plate mounted flush on left edge of the track
      const labelTex = createTextLabelTexture(cityRow.name, darkMode);
      labelTex.anisotropy = maxAnisotropy;
      textures.push(labelTex);
      const labelGeo = new THREE.PlaneGeometry(3.2, 0.6);
      const labelMat = new THREE.MeshBasicMaterial({
        map: labelTex,
        transparent: true,
        depthWrite: false,
      });
      const labelMesh = new THREE.Mesh(labelGeo, labelMat);
      labelMesh.rotation.x = -Math.PI / 2;
      labelMesh.position.set(-stageWidth / 2 - 1.75, 0.04, zPos);
      scene.add(labelMesh);
      geometries.push(labelGeo);
      materials.push(labelMat);

      const count = cityRow.points.length;
      const startX = -((count - 1) * colSpacingX) / 2;

      cityRow.points.forEach((pt, hIdx) => {
        const val = getScaleVal(pt, scale);
        const token = getTokenForValue(val, scale);
        const sev = getSeverityStyles(token);
        const hRatio = val !== null ? Math.max(0.08, Math.min(1.0, val / scalePeak)) : 0.08;
        const colHeight = Math.max(0.32, hRatio * maxColHeight);
        const xPos = startX + hIdx * colSpacingX;

        const columnGroup = new THREE.Group();
        columnGroup.position.set(xPos, 0.04, zPos);

        // Part 1: Grounded Pedestal
        const ped = new THREE.Mesh(pedestalGeo, pedestalMat);
        ped.position.y = 0.06;
        columnGroup.add(ped);

        // Part 2: Color-coded Atmospheric Core Prism
        const coreMat = new THREE.MeshPhysicalMaterial({
          color: sev.hex,
          emissive: sev.hex,
          emissiveIntensity: darkMode ? 0.24 : 0.12,
          roughness: 0.24,
          metalness: 0.12,
          clearcoat: 0.75,
          clearcoatRoughness: 0.18,
        });
        materials.push(coreMat);

        const core = new THREE.Mesh(coreGeo, coreMat);
        core.scale.y = colHeight;
        core.position.y = 0.12 + colHeight / 2;
        core.castShadow = !isSoftwareGl;
        core.receiveShadow = !isSoftwareGl;
        core.layers.enable(1);
        core.userData = {
          city: cityRow.name,
          hourLabel: pt.hourLabel,
          value: val,
          pm25: pt.pm2_5,
          windKmh: pt.windSpeedKmh,
          categoryLabel: getCategoryName(val, scale),
          token,
          baseEmissive: darkMode ? 0.24 : 0.12,
        };
        columnGroup.add(core);
        interactiveMeshes.push(core);

        // Part 3: Brushed Metallic Top Cap
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.y = 0.12 + colHeight + 0.035;
        columnGroup.add(cap);

        scene.add(columnGroup);
      });

      // Connecting glowing atmospheric trend ribbon along the top of each city's columns
      if (cityRow.points.length >= 2) {
        const curvePts = cityRow.points.map((pt, hIdx) => {
          const val = getScaleVal(pt, scale);
          const hRatio = val !== null ? Math.max(0.08, Math.min(1.0, val / scalePeak)) : 0.08;
          const colHeight = Math.max(0.32, hRatio * maxColHeight);
          return new THREE.Vector3(startX + hIdx * colSpacingX, 0.28 + colHeight, zPos);
        });
        const curve = new THREE.CatmullRomCurve3(curvePts);
        const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.035, 8, false);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: 0x4c9be0,
          emissive: 0x4c9be0,
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.6,
        });
        const tube = new THREE.Mesh(tubeGeo, tubeMat);
        scene.add(tube);
        geometries.push(tubeGeo);
        materials.push(tubeMat);
      }
    });

    // Safe Green Threshold Reference Plane ("Good" air boundary: US/India <= 50, EU <= 20)
    const goodLimit = scale === 'eu_eaqi' ? 20 : 50;
    const goodY = 0.16 + Math.max(0.08, Math.min(1.0, goodLimit / scalePeak)) * maxColHeight;
    const thresholdGroup = new THREE.Group();
    const threshPlaneGeo = new THREE.PlaneGeometry(stageWidth - 0.5, stageDepth - 0.5);
    const threshPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: darkMode ? 0.13 : 0.11,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const threshMesh = new THREE.Mesh(threshPlaneGeo, threshPlaneMat);
    threshMesh.rotation.x = -Math.PI / 2;
    threshMesh.position.y = goodY;
    thresholdGroup.add(threshMesh);

    const threshEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(stageWidth - 0.5, 0.01, stageDepth - 0.5));
    const threshLineMat = new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.7 });
    const threshBorder = new THREE.LineSegments(threshEdges, threshLineMat);
    threshBorder.position.y = goodY;
    thresholdGroup.add(threshBorder);
    thresholdGroup.visible = showThreshold;
    scene.add(thresholdGroup);
    thresholdGroupRef.current = thresholdGroup;
    geometries.push(threshPlaneGeo, threshEdges);
    materials.push(threshPlaneMat, threshLineMat);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // On-demand render scheduler with software-WebGL fence pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let animatingCamera = false;
    let lastClockMs = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((nowMs) => {
        if (disposed) return;
        renderDirty = false;
        const delta = Math.min(0.1, (nowMs - lastClockMs) / 1000);
        lastClockMs = nowMs;

        if (animatingCamera) {
          const lambda = 6.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, lambda, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, lambda, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, lambda, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, lambda, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, lambda, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, lambda, delta);

          if (
            camera.position.distanceTo(_targetPos) < 0.04 &&
            controls.target.distanceTo(_targetLook) < 0.04
          ) {
            camera.position.copy(_targetPos);
            controls.target.copy(_targetLook);
            animatingCamera = false;
          } else {
            renderDirty = true;
          }
        }

        const dampingActive = controls.update();
        if (dampingActive && !isSoftwareGl) {
          renderDirty = true;
        }
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;

    // Camera preset transitions
    const moveCameraTo = (nextPreset: CameraPreset) => {
      presetRef.current = nextPreset;
      setPreset(nextPreset);
      if (nextPreset === 'perspective') {
        _targetPos.set(baseDist * 0.62, rowCount > 1 ? 10.5 : 8.8, baseDist * 0.85);
        _targetLook.set(0, 1.8, 0);
      } else if (nextPreset === 'side') {
        _targetPos.set(0, 4.2, baseDist * 1.05);
        _targetLook.set(0, 2.1, 0);
      } else {
        _targetPos.set(0, rowCount > 1 ? 20 : 17, 2.5);
        _targetLook.set(0, 0.5, 0);
      }
      if (isSoftwareGl) {
        camera.position.copy(_targetPos);
        controls.target.copy(_targetLook);
        animatingCamera = false;
      } else {
        animatingCamera = true;
      }
      requestRender();
    };
    triggerCameraRef.current = moveCameraTo;

    const onControlStart = () => {
      animatingCamera = false;
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', requestRender);

    // Raycasting hover/click inspection (layer 1, throttled)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    let hoveredMesh: THREE.Mesh | null = null;
    let lastRaycastMs = 0;

    const inspectAtEvent = (ev: PointerEvent, force = false) => {
      const now = performance.now();
      if (!force && now - lastRaycastMs < 48) return;
      lastRaycastMs = now;

      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);

      if (hoveredMesh && (!hits[0] || hits[0].object !== hoveredMesh)) {
        const mat = hoveredMesh.material as THREE.MeshPhysicalMaterial;
        mat.emissiveIntensity = hoveredMesh.userData.baseEmissive ?? 0.15;
        hoveredMesh = null;
        renderer.domElement.style.cursor = 'grab';
        requestRender();
      }

      if (hits.length > 0) {
        const mesh = hits[0].object as THREE.Mesh;
        if (mesh !== hoveredMesh) {
          hoveredMesh = mesh;
          const mat = mesh.material as THREE.MeshPhysicalMaterial;
          mat.emissiveIntensity = 0.72;
          renderer.domElement.style.cursor = 'pointer';
          setInspected({
            city: mesh.userData.city,
            hourLabel: mesh.userData.hourLabel,
            value: mesh.userData.value,
            pm25: mesh.userData.pm25,
            windKmh: mesh.userData.windKmh,
            categoryLabel: mesh.userData.categoryLabel,
            token: mesh.userData.token,
          });
          requestRender();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => inspectAtEvent(e, false);
    const onPointerDown = (e: PointerEvent) => inspectAtEvent(e, true);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    // Responsive ResizeObserver
    const ro = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    ro.observe(container);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
    };
  }, [normalizedSeries, scale, darkMode, lowBandwidth]);

  const scaleLabel =
    scale === 'india_naqi' ? 'India NAQI' : scale === 'eu_eaqi' ? 'EU EAQI' : 'US EPA AQI';

  const inspectedStyles = inspected ? getSeverityStyles(inspected.token) : null;

  return (
    <section
      aria-labelledby="aqi-3d-heading"
      className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[#E5EFF8] dark:border-[#1A2F45] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="aqi-3d-heading" className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
            {title}
          </h2>
          <p className="text-xs text-[#536D88] dark:text-[#96B3CE] mt-0.5">{subtitle}</p>
        </div>

        {/* Color-coded legend (never color alone — paired with clear labels) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#46617C] dark:text-[#9AB7D4]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
            Good
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
            Moderate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-orange-500" aria-hidden="true" />
            Sensitive
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-600" aria-hidden="true" />
            Unhealthy
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-700" aria-hidden="true" />
            Severe
          </span>
        </div>
      </div>

      {lowBandwidth || webglUnavailable ? (
        <div className="p-8 text-center space-y-2 bg-[#F4F8FC] dark:bg-[#09131E]">
          <Box className="w-8 h-8 mx-auto text-[#4C9BE0]" aria-hidden="true" />
          <p className="text-sm font-medium text-[#122233] dark:text-[#EAF3FC]">
            {lowBandwidth
              ? '3D WebGL view paused in Low-Bandwidth Mode'
              : 'Interactive 3D view unavailable on this browser context'}
          </p>
          <p className="text-xs text-[#536D88] dark:text-[#96B3CE]">
            Disable Low-Bandwidth Mode in the sidebar to explore the interactive 3D AQI skyline, or inspect the 2D chart and screen-reader Data Table below.
          </p>
        </div>
      ) : (
        <div className="relative h-[400px] sm:h-[440px] w-full bg-[#EEF5FC] dark:bg-[#09131E]">
          {/* Dedicated empty WebGL mount ref container */}
          <div ref={mountRef} className="w-full h-full" aria-label="Interactive 3D air quality skyline canvas" />

          {/* Minimal Top-Left Live Inspection Readout (solid rgba surface, no backdrop-filter over WebGL) */}
          {inspected && inspectedStyles && (
            <div
              aria-live="polite"
              className="pointer-events-none absolute top-3.5 left-3.5 z-10 rounded-lg border border-[#D8E6F3] dark:border-[#1E354D] bg-white/95 dark:bg-[#0F1D2D]/95 px-3.5 py-2.5 shadow-sm max-w-[260px]"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-semibold text-[#122233] dark:text-[#EAF3FC] truncate">
                  {inspected.city}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE]">
                  {inspected.hourLabel}
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className={`text-2xl font-bold font-mono tabular-nums ${inspectedStyles.scoreText}`}>
                  {inspected.value ?? '—'}
                </span>
                <span className={`text-xs font-semibold ${inspectedStyles.text}`}>
                  {inspected.categoryLabel}
                </span>
              </div>
              <p className="text-[11px] font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE] mt-0.5">
                {scaleLabel} · PM2.5 {inspected.pm25 !== null ? `${inspected.pm25} µg/m³` : '—'} · Wind{' '}
                {inspected.windKmh !== null ? `${inspected.windKmh} km/h` : '—'}
              </p>
            </div>
          )}

          {/* Collapsible Unified Bottom Control Dock (Zero Viewport Occlusion) */}
          <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[94%]">
            <button
              type="button"
              onClick={() => setDockOpen((o) => !o)}
              className="mb-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D8E6F3] dark:border-[#1E354D] bg-white/95 dark:bg-[#0F1D2D]/95 text-[11px] font-medium text-[#2F5578] dark:text-[#A9CCEE] hover:text-[#122233] dark:hover:text-white transition-colors whitespace-nowrap"
            >
              {dockOpen ? (
                <>
                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                  Hide 3D Controls
                </>
              ) : (
                <>
                  <ChevronUp className="w-3 h-3" aria-hidden="true" />
                  Show 3D Controls
                </>
              )}
            </button>

            {dockOpen && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D8E6F3] dark:border-[#1E354D] bg-white/95 dark:bg-[#0F1D2D]/95 shadow-sm">
                <button
                  type="button"
                  onClick={() => triggerCameraRef.current?.('perspective')}
                  aria-pressed={preset === 'perspective'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    preset === 'perspective'
                      ? 'bg-[#2F5578] text-white dark:bg-[#4C9BE0] dark:text-[#09131E]'
                      : 'text-[#2F5578] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  3D Orbit
                </button>
                <button
                  type="button"
                  onClick={() => triggerCameraRef.current?.('side')}
                  aria-pressed={preset === 'side'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    preset === 'side'
                      ? 'bg-[#2F5578] text-white dark:bg-[#4C9BE0] dark:text-[#09131E]'
                      : 'text-[#2F5578] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  Side Profile
                </button>
                <button
                  type="button"
                  onClick={() => triggerCameraRef.current?.('top')}
                  aria-pressed={preset === 'top'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    preset === 'top'
                      ? 'bg-[#2F5578] text-white dark:bg-[#4C9BE0] dark:text-[#09131E]'
                      : 'text-[#2F5578] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  Top Grid
                </button>

                <span className="h-4 w-px bg-[#D8E6F3] dark:bg-[#1E354D] mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  onClick={() => setShowThreshold((s) => !s)}
                  aria-pressed={showThreshold}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    showThreshold
                      ? 'bg-emerald-600/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40'
                      : 'text-[#536D88] dark:text-[#96B3CE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]'
                  }`}
                >
                  Safe Green Plane ({scale === 'eu_eaqi' ? '≤20' : '≤50'})
                </button>

                <button
                  type="button"
                  onClick={() => triggerCameraRef.current?.('perspective')}
                  aria-label="Reset 3D camera"
                  className="p-1.5 rounded-md text-[#536D88] dark:text-[#96B3CE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]"
                  title="Reset view"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
