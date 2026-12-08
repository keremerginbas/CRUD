/*
 * 3B branda ön izlemesi. Sahne bilinçli olarak koyu kalır (atölye ışığı hissi); çevresindeki arayüz tema
 * renklerini kullanır. Metin, logo ve baskı görseli tek bir CanvasTexture'a çizilir ve branda yüzeyiyle
 * aynı geometriyi paylaşır; böylece rüzgâr animasyonunda yüzeyle birlikte dalgalanır.
 */
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import type { DesignState } from "@/lib/designState";
import { drawDesignOverlay, surfaceSize, type DesignImages, type TextBounds } from "@/lib/designRender";

export type DesignerSceneProps = {
  design: DesignState;
  images: DesignImages;
  /** Web yazı tipi yüklendiğinde artar; dokunun yeniden çizilmesini tetikler. */
  fontVersion: number;
  onTextMove: (x: number, y: number) => void;
  /** Ekran görüntüsü almak için doldurulur. */
  captureRef: MutableRefObject<(() => string | null) | null>;
};

const TEXTURE_SIZE = 1024;
const LOGICAL_SIZE = 1000;
const SEGMENTS_X = 28;
const SEGMENTS_Y = 14;
const FOV = 45;
const CAMERA_MARGIN = 0.75;

const materialSurface: Record<string, { roughness: number; metalness: number }> = {
  "650 gr/m² PVC": { roughness: 0.32, metalness: 0.08 },
  "900 gr/m² ağır hizmet PVC": { roughness: 0.28, metalness: 0.12 },
  "Alev yürümez opsiyon": { roughness: 0.48, metalness: 0.04 },
  "0.50 mm şeffaf PVC": { roughness: 0.1, metalness: 0.04 },
  "0.80 mm kalın şeffaf PVC": { roughness: 0.12, metalness: 0.04 },
  "Delikli mesh branda": { roughness: 0.62, metalness: 0.02 },
  "Gölgelik file": { roughness: 0.78, metalness: 0 },
  "Dijital baskı PVC": { roughness: 0.35, metalness: 0.08 },
};
const defaultSurface = { roughness: 0.42, metalness: 0.06 };

/**
 * Gerçek ölçüyü sahne birimine çevirir: küçük brandalar küçük görünür, izin verilen en büyük ölçü
 * (30×15 m) bile en-boy oranı bozulmadan sahneye sığar.
 */
export function previewSize(width: number, height: number): { pw: number; ph: number } {
  const scale = Math.min(1.6, 9 / width, 5 / height);
  return { pw: width * scale, ph: height * scale };
}

/** Yüzeyi dalgalandırır. Kenarlar sabit kalır ki çerçeve ve kuşgözleriyle hizalı dursun. Bellek ayırmaz. */
function applyWave(geometry: THREE.PlaneGeometry, pw: number, ph: number, time: number, windy: boolean) {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const array = position.array as Float32Array;
  for (let offset = 0; offset < array.length; offset += 3) {
    const ux = array[offset];
    const uy = array[offset + 1];
    const x = ux * pw;
    const y = uy * ph;
    const weight = (1 - 4 * ux * ux) * (1 - 4 * uy * uy);
    const wave = windy
      ? Math.sin(x * 4.5 + time * 4.2) * 0.16 + Math.sin((x + y) * 3.2 + time * 3.4) * 0.09 + Math.cos(y * 5.1 + time * 2.8) * 0.05
      : Math.sin(x * 2.35) * 0.03 + Math.sin((x + y) * 1.4) * 0.015;
    array[offset + 2] = wave * weight;
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
}

function CameraFit({ pw, ph, controlsRef }: { pw: number; ph: number; controlsRef: MutableRefObject<OrbitControlsImpl | null> }) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const distance = Math.max((ph / 2 + CAMERA_MARGIN) / tan, (pw / 2 + CAMERA_MARGIN) / (tan * aspect));
    if (camera.position.lengthSq() < 0.0001) camera.position.set(0, 0, 1);
    camera.position.setLength(THREE.MathUtils.clamp(distance, 3, 40));
    camera.updateProjectionMatrix();
    controlsRef.current?.update();
    invalidate();
  }, [camera, controlsRef, invalidate, ph, pw, size.height, size.width]);

  return null;
}

function Tarp({ design, images, fontVersion, onTextMove, controlsRef }: Omit<DesignerSceneProps, "captureRef"> & { controlsRef: MutableRefObject<OrbitControlsImpl | null> }) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const groupRef = useRef<THREE.Group>(null);
  const textBounds = useRef<TextBounds | null>(null);
  const drag = useRef({ active: false, offsetX: 0, offsetY: 0 });

  const { pw, ph } = previewSize(design.width, design.height);
  const surface = materialSurface[design.material] ?? defaultSurface;
  const edgeDepth = Math.max(0.035, design.thickness * 0.008);
  const edgeOpacity = Math.min(1, design.opacity + 0.08);
  const materialKey = design.material.toLocaleLowerCase("tr-TR");
  const isMesh = materialKey.includes("mesh") || materialKey.includes("file");

  // Geometriler birim ölçüde bir kez üretilir; ölçü değişimi yalnızca scale ile uygulanır.
  const planeGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1, SEGMENTS_X, SEGMENTS_Y), []);
  const boxGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const ringGeometry = useMemo(() => new THREE.TorusGeometry(0.055, 0.014, 10, 24), []);
  const dragPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);
  const edgeColor = useMemo(() => new THREE.Color(design.color).multiplyScalar(0.62), [design.color]);

  const overlay = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_SIZE;
    canvas.height = TEXTURE_SIZE;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { canvas, texture };
  }, []);

  // File/mesh malzemelerde yüzeye ince örgü dokusu bindirilir.
  const weave = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.fillRect(0, 0, 16, 2);
      ctx.fillRect(0, 0, 2, 16);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);

  useEffect(() => {
    weave.repeat.set(Math.max(1, Math.round(pw * 9)), Math.max(1, Math.round(ph * 9)));
    invalidate();
  }, [invalidate, ph, pw, weave]);

  useEffect(() => {
    overlay.texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  }, [gl, overlay]);

  useEffect(
    () => () => {
      planeGeometry.dispose();
      boxGeometry.dispose();
      ringGeometry.dispose();
      overlay.texture.dispose();
      weave.dispose();
      gl.domElement.style.cursor = "";
    },
    [boxGeometry, gl, overlay, planeGeometry, ringGeometry, weave],
  );

  const { width, height, text, textColor, textFont, textSize, textX, textY, logoScale, logoX, logoY, logoRotation } = design;
  const { logo, print } = images;
  useEffect(() => {
    const ctx = overlay.canvas.getContext("2d");
    if (!ctx) return;
    const { w, h } = surfaceSize(width, height, LOGICAL_SIZE);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    // Doku kare, yüzey değil: çizim yatay/dikey ayrı ölçeklenir, düzlemde gerçek oranına geri döner.
    ctx.setTransform(TEXTURE_SIZE / w, 0, 0, TEXTURE_SIZE / h, 0, 0);
    textBounds.current = drawDesignOverlay(
      ctx,
      w,
      h,
      { width, height, text, textColor, textFont, textSize, textX, textY, logoScale, logoX, logoY, logoRotation },
      { logo, print },
    );
    overlay.texture.needsUpdate = true;
    invalidate();
  }, [overlay, invalidate, fontVersion, width, height, text, textColor, textFont, textSize, textX, textY, logoScale, logoX, logoY, logoRotation, logo, print]);

  // Rüzgâr kapalıyken yüzey bir kez şekillendirilir ve sahne yalnızca değişiklikte çizilir.
  useEffect(() => {
    if (design.windAnimation) return;
    applyWave(planeGeometry, pw, ph, 0, false);
    groupRef.current?.rotation.set(0, 0, 0);
    invalidate();
  }, [design.windAnimation, invalidate, ph, planeGeometry, pw]);

  useFrame((state) => {
    if (!design.windAnimation) return;
    const time = state.clock.elapsedTime;
    applyWave(planeGeometry, pw, ph, time, true);
    const group = groupRef.current;
    if (group) {
      group.rotation.y = Math.sin(time * 0.28) * 0.045;
      group.rotation.x = Math.sin(time * 0.18) * 0.014;
    }
  });

  /** İşaretçinin branda düzlemindeki konumunu metin koordinatına (-2…2) çevirir. */
  const pointerToText = (event: ThreeEvent<PointerEvent>): { x: number; y: number } | null => {
    if (!event.ray.intersectPlane(dragPlane, hitPoint)) return null;
    return { x: (hitPoint.x / pw) * 4, y: (hitPoint.y / ph) * 4 };
  };

  const isOverText = (point: { x: number; y: number }) => {
    const bounds = textBounds.current;
    if (!bounds) return false;
    const u = point.x / 4 + 0.5;
    const v = point.y / 4 + 0.5;
    const pad = 0.03;
    return u >= bounds.u0 - pad && u <= bounds.u1 + pad && v >= bounds.v0 - pad && v <= bounds.v1 + pad;
  };

  const endDrag = (event: ThreeEvent<PointerEvent>) => {
    if (!drag.current.active) return;
    drag.current.active = false;
    const target = event.target as Element | null;
    if (target?.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId);
    if (controlsRef.current) controlsRef.current.enabled = true;
    gl.domElement.style.cursor = "";
  };

  return (
    <group ref={groupRef}>
      <mesh geometry={planeGeometry} scale={[pw, ph, 1]}>
        <meshStandardMaterial
          color={design.color}
          transparent={design.opacity < 1}
          opacity={design.opacity}
          roughness={surface.roughness}
          metalness={surface.metalness}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh
        geometry={planeGeometry}
        scale={[pw, ph, 1]}
        position={[0, 0, 0.012]}
        renderOrder={1}
        onPointerDown={(event) => {
          const point = pointerToText(event);
          if (!point || !isOverText(point)) return;
          event.stopPropagation();
          (event.target as Element).setPointerCapture(event.pointerId);
          drag.current.active = true;
          drag.current.offsetX = textX - point.x;
          drag.current.offsetY = textY - point.y;
          // OrbitControls aynı pointerdown'ı bizden sonra alır; sürükleme sırasında kamerayı döndürmesin.
          if (controlsRef.current) controlsRef.current.enabled = false;
          gl.domElement.style.cursor = "grabbing";
        }}
        onPointerMove={(event) => {
          const point = pointerToText(event);
          if (!point) return;
          if (!drag.current.active) {
            gl.domElement.style.cursor = isOverText(point) ? "grab" : "";
            return;
          }
          event.stopPropagation();
          onTextMove(
            THREE.MathUtils.clamp(Math.round((point.x + drag.current.offsetX) * 100) / 100, -2, 2),
            THREE.MathUtils.clamp(Math.round((point.y + drag.current.offsetY) * 100) / 100, -2, 2),
          );
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerOut={() => {
          if (!drag.current.active) gl.domElement.style.cursor = "";
        }}
      >
        <meshStandardMaterial map={overlay.texture} transparent depthWrite={false} roughness={0.7} metalness={0} />
      </mesh>

      {isMesh ? (
        <mesh geometry={planeGeometry} scale={[pw, ph, 1]} position={[0, 0, 0.02]} renderOrder={2} raycast={() => null}>
          <meshBasicMaterial map={weave} transparent opacity={0.3} depthWrite={false} />
        </mesh>
      ) : null}

      {(
        [
          [0, ph / 2 + 0.035, pw + 0.14, 0.07],
          [0, -ph / 2 - 0.035, pw + 0.14, 0.07],
          [-pw / 2 - 0.035, 0, 0.07, ph],
          [pw / 2 + 0.035, 0, 0.07, ph],
        ] as const
      ).map(([x, y, sx, sy], index) => (
        <mesh key={index} geometry={boxGeometry} position={[x, y, 0]} scale={[sx, sy, edgeDepth]}>
          <meshStandardMaterial color={edgeColor} roughness={0.36} metalness={0.18} transparent={edgeOpacity < 1} opacity={edgeOpacity} />
        </mesh>
      ))}

      {(
        [
          [-pw / 2, ph / 2],
          [pw / 2, ph / 2],
          [-pw / 2, -ph / 2],
          [pw / 2, -ph / 2],
        ] as const
      ).map(([x, y], index) => (
        <mesh key={index} geometry={ringGeometry} position={[x, y, edgeDepth / 2 + 0.01]}>
          <meshStandardMaterial color="#d1d5db" metalness={0.45} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

export default function DesignerScene({ design, images, fontVersion, onTextMove, captureRef }: DesignerSceneProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { pw, ph } = previewSize(design.width, design.height);

  useEffect(
    () => () => {
      captureRef.current = null;
    },
    [captureRef],
  );

  return (
    <Canvas
      camera={{ position: [0, 0, 8], fov: FOV, near: 0.1, far: 120 }}
      dpr={[1, 1.75]}
      frameloop={design.windAnimation ? "always" : "demand"}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl, scene, camera }) => {
        captureRef.current = () => {
          try {
            // preserveDrawingBuffer kullanmadan: aynı görevde çiz ve oku.
            gl.render(scene, camera);
            return gl.domElement.toDataURL("image/png");
          } catch {
            return null;
          }
        };
      }}
      role="img"
      aria-label={`${design.width}×${design.height} metre branda 3B ön izlemesi`}
    >
      <color attach="background" args={["#11111f"]} />
      <hemisphereLight args={["#ffffff", "#1b1b2e", 1.05]} />
      <directionalLight position={[5, 6, 8]} intensity={1.7} />
      <directionalLight position={[-6, -2, 6]} intensity={0.55} />
      <pointLight position={[0, 2, 7]} intensity={18} color="#ff9a52" />
      <Tarp design={design} images={images} fontVersion={fontVersion} onTextMove={onTextMove} controlsRef={controlsRef} />
      <gridHelper args={[40, 40, "#303348", "#202235"]} position={[0, -ph / 2 - 0.7, -1.25]} />
      <CameraFit pw={pw} ph={ph} controlsRef={controlsRef} />
      <OrbitControls ref={controlsRef} makeDefault enableDamping={false} enablePan={false} minDistance={2.5} maxDistance={45} />
    </Canvas>
  );
}
