/*
 * Kartvizit sahnesinin 3B kısmı (three.js). Yalnızca CardStage tarafından, tembel yüklenerek kullanılır.
 * Kart spot ışığı altında süzülür, işaretçiye doğru eğilir, tıklanınca yaylanarak döner; arkasında
 * seçilen adedi sezdiren bir deste durur. Kâğıt ve kaplama, canvas'tan üretilen yüzey haritalarıyla
 * (renk, pürüz/metal/lak, kabartma) gösterilir; ağdan hiçbir doku indirilmez.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { CardDesign, CardFinishId } from "@shared/cards";
import { PAPER_SURFACE, applyPaperLook, drawPaperBump, paperLookOf, type PaperLook } from "./paperLook";
import { cardSizeMm, isBlankBack, renderFoilOverlay, renderPreviewFace, type CardImages, type CardSide } from "./renderCard";

export type CardStage3DProps = {
  design: CardDesign;
  images: CardImages;
  side: CardSide;
  onFlip: () => void;
  /** Her artışta kart "dağıtılır": hızlı bir tur atıp yerine oturur. */
  dealKey: number;
  /** Web yazı tipi yüklendiğinde artar; dokular yeniden çizilir. */
  fontVersion: number;
  reducedMotion: boolean;
};

/** Doku çözünürlüğü: milimetre başına piksel. */
const PPM = 14;
/** Sahne birimi santimetredir. */
const MM = 0.1;
const FOV = 30;
const STAGE_COLOR = "#0c0d15";
const GOLD = "#f0c25a";
const STACK_SHEET = 0.055;
const STACK_MAX = 26;
const STACK_COUNT: Record<number, number> = { 100: 4, 250: 7, 500: 11, 1000: 17, 2000: 26 };

type Motion = {
  pointerX: number;
  pointerY: number;
  tiltX: number;
  tiltY: number;
  dragX: number;
  dragY: number;
  dragging: boolean;
  lastX: number;
  lastY: number;
  /** Hedef açı = turns × π. Çift sayı ön yüz, tek sayı arka yüz. */
  turns: number;
  angle: number;
  velocity: number;
  hop: number;
  visible: boolean;
  invalidate: () => void;
};

const channel = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
/** Yüzey haritası rengi: R = lak (clearcoat), G = pürüz, B = metal. */
const surface = (coat: number, roughness: number, metal: number) => `rgb(${channel(coat)}, ${channel(roughness)}, ${channel(metal)})`;

function surfaceColors(finish: CardFinishId, look: PaperLook): { base: string; foil: string | null; coat: boolean; env: number } {
  const paper = PAPER_SURFACE[look].roughness;
  switch (finish) {
    case "mat":
      return { base: surface(0, Math.max(0.8, paper), 0), foil: null, coat: false, env: 0.2 };
    case "parlak":
      return { base: surface(1, 0.34, 0), foil: null, coat: true, env: 1.15 };
    case "kabartma-lak":
      return { base: surface(0, Math.max(0.84, paper), 0), foil: surface(1, 0.1, 0), coat: true, env: 1.1 };
    case "yaldiz":
      return { base: surface(0, Math.max(0.84, paper), 0), foil: surface(0, 0.24, 1), coat: false, env: 1.25 };
    default:
      return { base: surface(0, paper, 0), foil: null, coat: false, env: 0.4 };
  }
}

function roundedShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + w, y + h - r);
  shape.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + h);
  shape.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** Kart yüzü: köşeleri yuvarlatılmış düzlem; UV'ler dokunun tamamına yayılır. */
function faceGeometry(shape: THREE.Shape, w: number, h: number): THREE.ShapeGeometry {
  const geometry = new THREE.ShapeGeometry(shape, 10);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let index = 0; index < position.count; index++) uv.setXY(index, position.getX(index) / w + 0.5, position.getY(index) / h + 0.5);
  uv.needsUpdate = true;
  return geometry;
}

type FaceMaps = { color: THREE.CanvasTexture; surface: THREE.CanvasTexture; bump: THREE.CanvasTexture };

function makeTexture(width: number, height: number, srgb: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Ön ve arka yüzün yüzey haritalarını tasarımdan üretir ve güncel tutar. */
function useCardMaps(design: CardDesign, images: CardImages, fontVersion: number): { front: FaceMaps; back: FaceMaps } {
  const invalidate = useThree((state) => state.invalidate);
  const { w, h } = cardSizeMm(design);
  const width = Math.round(w * PPM);
  const height = Math.round(h * PPM);

  const maps = useMemo(() => {
    const face = (): FaceMaps => ({ color: makeTexture(width, height, true), surface: makeTexture(width, height, false), bump: makeTexture(width, height, false) });
    return { front: face(), back: face() };
  }, [width, height]);

  useEffect(
    () => () => {
      for (const face of [maps.front, maps.back]) {
        face.color.dispose();
        face.surface.dispose();
        face.bump.dispose();
      }
    },
    [maps],
  );

  useEffect(() => {
    const look = paperLookOf(design.options.paper);
    const colors = surfaceColors(design.options.finish, look);
    (["front", "back"] as const).forEach((side) => {
      const target = maps[side];
      const blank = isBlankBack(design, side);
      const special = colors.foil !== null && !blank;

      const print = renderPreviewFace(design, side, images, PPM);
      applyPaperLook(print, look);
      const color = (target.color.image as HTMLCanvasElement).getContext("2d");
      if (color) {
        color.drawImage(print, 0, 0, width, height);
        // Yaldız, kâğıdın üzerine basılan metal folyodur: kâğıt tonundan etkilenmez.
        if (special && design.options.finish === "yaldiz") color.drawImage(renderFoilOverlay(design, side, images, PPM, GOLD), 0, 0, width, height);
      }

      const surfaceCtx = (target.surface.image as HTMLCanvasElement).getContext("2d");
      if (surfaceCtx) {
        // Tek yön baskıda arka yüz kaplamasız, çıplak kâğıttır.
        surfaceCtx.fillStyle = blank ? surface(0, PAPER_SURFACE[look].roughness, 0) : colors.base;
        surfaceCtx.fillRect(0, 0, width, height);
        if (special) surfaceCtx.drawImage(renderFoilOverlay(design, side, images, PPM, colors.foil!), 0, 0, width, height);
      }

      const bump = (target.bump.image as HTMLCanvasElement).getContext("2d");
      if (bump) {
        drawPaperBump(bump, width, height, look);
        if (special) {
          bump.globalAlpha = design.options.finish === "kabartma-lak" ? 0.95 : 0.4;
          bump.drawImage(renderFoilOverlay(design, side, images, PPM, "#ffffff"), 0, 0, width, height);
          bump.globalAlpha = 1;
        }
      }
      target.color.needsUpdate = true;
      target.surface.needsUpdate = true;
      target.bump.needsUpdate = true;
    });
    invalidate();
  }, [design, images, fontVersion, maps, width, height, invalidate]);

  return maps;
}

/** Stüdyo yansımaları: ağdan HDR indirmeden, canvas'a çizilen ışık panelleriyle üretilir. */
function StudioEnvironment() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#3b3c47";
    ctx.fillRect(0, 0, 512, 256);
    const sky = ctx.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, "rgba(255,255,255,0.55)");
    sky.addColorStop(0.22, "rgba(170,180,210,0.16)");
    sky.addColorStop(0.6, "rgba(0,0,0,0)");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 256);
    if ("filter" in ctx) ctx.filter = "blur(7px)";
    const panel = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      // Ekvator izdüşümünün dikiş yerinde paneller karşı kenardan devam eder.
      if (x + w > 512) ctx.fillRect(x - 512, y, w, h);
    };
    panel(40, 46, 70, 74, "#ffffff");
    panel(170, 30, 34, 120, "#ffe9cf");
    panel(262, 60, 96, 40, "#ffffff");
    panel(400, 40, 30, 110, "#cfe0ff");
    panel(470, 70, 80, 36, "#fff4e6");
    panel(120, 150, 300, 8, "#6a6e80");
    panel(0, 200, 512, 56, "#2a2622");
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const generator = new THREE.PMREMGenerator(gl);
    const target = generator.fromEquirectangular(texture);
    scene.environment = target.texture;
    texture.dispose();
    generator.dispose();
    invalidate();
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene, invalidate]);

  return null;
}

type Layout = { w: number; h: number; floorY: number };

const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** Kartın, dönerken de kadraja sığacağı kamera uzaklığı. */
const cameraDistance = (layout: Layout, aspect: number) => Math.max((layout.h / 2 + 1.45) / TAN, (layout.w / 2 + 0.95) / (TAN * aspect));

function CameraRig({ layout }: { layout: Layout }) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    camera.position.set(0, 0.8, cameraDistance(layout, aspect));
    camera.lookAt(0, -0.4, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate, layout.h, layout.w, size.height, size.width]);

  return null;
}

function FaceMaterial({ maps, finish, look }: { maps: FaceMaps; finish: CardFinishId; look: PaperLook }) {
  const colors = surfaceColors(finish, look);
  const paper = PAPER_SURFACE[look];
  const raised = finish === "kabartma-lak" || finish === "yaldiz";
  return (
    <meshPhysicalMaterial
      // Lak/kadife gibi özellikler gölgelendiriciyi değiştirir; malzeme yeniden kurulur.
      key={`${finish}-${look}`}
      map={maps.color}
      roughnessMap={maps.surface}
      metalnessMap={maps.surface}
      clearcoatMap={colors.coat ? maps.surface : null}
      bumpMap={paper.bumpScale > 0 || raised ? maps.bump : null}
      bumpScale={Math.max(paper.bumpScale, raised ? 1.6 : 0)}
      roughness={1}
      metalness={1}
      clearcoat={colors.coat ? 1 : 0}
      clearcoatRoughness={0.1}
      sheen={look === "velvet" ? 1 : 0}
      sheenRoughness={0.55}
      sheenColor={look === "velvet" ? "#b9b4c4" : "#000000"}
      envMapIntensity={colors.env}
    />
  );
}

function Hero({ maps, design, layout, radius, motion, onFlip, reducedMotion }: { maps: { front: FaceMaps; back: FaceMaps }; design: CardDesign; layout: Layout; radius: number; motion: MutableRefObject<Motion>; onFlip: () => void; reducedMotion: boolean }) {
  const floatRef = useRef<THREE.Group>(null);
  const flipRef = useRef<THREE.Group>(null);
  const look = paperLookOf(design.options.paper);
  const paper = PAPER_SURFACE[look];
  const thickness = paper.thickness;

  const geometry = useMemo(() => {
    const shape = roundedShape(layout.w, layout.h, radius);
    const edge = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 10 });
    edge.translate(0, 0, -0.5);
    return { face: faceGeometry(shape, layout.w, layout.h), edge };
  }, [layout.w, layout.h, radius]);
  useEffect(
    () => () => {
      geometry.face.dispose();
      geometry.edge.dispose();
    },
    [geometry],
  );

  useFrame((state, delta) => {
    const current = motion.current;
    const dt = Math.min(delta, 1 / 30);
    const target = current.turns * Math.PI;
    if (reducedMotion) {
      current.angle = target;
      current.velocity = 0;
      current.hop = 0;
    } else {
      // Yay: hedefi biraz aşıp geri oturur.
      current.velocity += (130 * (target - current.angle) - 13.5 * current.velocity) * dt;
      current.angle += current.velocity * dt;
      if (current.hop > 0) current.hop = Math.max(0, current.hop - dt / 0.6);
    }
    const ease = 1 - Math.exp(-7 * dt);
    const wantX = -current.pointerY * 0.2;
    const wantY = current.pointerX * 0.3;
    current.tiltX += (wantX - current.tiltX) * (reducedMotion ? 1 : ease);
    current.tiltY += (wantY - current.tiltY) * (reducedMotion ? 1 : ease);
    if (!current.dragging) {
      const back = reducedMotion ? 1 : 1 - Math.exp(-4.5 * dt);
      current.dragX -= current.dragX * back;
      current.dragY -= current.dragY * back;
      if (Math.abs(current.dragX) < 0.0005) current.dragX = 0;
      if (Math.abs(current.dragY) < 0.0005) current.dragY = 0;
    }

    const time = state.clock.elapsedTime;
    const float = reducedMotion ? 0 : 1;
    const group = floatRef.current;
    const flip = flipRef.current;
    if (group && flip) {
      const lift = Math.abs(Math.sin(current.angle)) * 0.28 + Math.sin(current.hop * Math.PI) * 0.45;
      group.position.y = Math.sin(time * 0.9) * 0.11 * float + lift;
      group.position.z = Math.sin(current.hop * Math.PI) * 0.7;
      group.rotation.x = current.tiltX + current.dragX + Math.sin(time * 0.7) * 0.022 * float;
      group.rotation.y = current.tiltY + current.dragY + Math.sin(time * 0.5) * 0.03 * float;
      group.rotation.z = Math.sin(time * 0.6 + 1) * 0.012 * float;
      flip.rotation.y = current.angle;
    }

    const moving =
      Math.abs(target - current.angle) > 0.0008 ||
      Math.abs(current.velocity) > 0.0008 ||
      Math.abs(wantX - current.tiltX) > 0.0008 ||
      Math.abs(wantY - current.tiltY) > 0.0008 ||
      current.dragX !== 0 ||
      current.dragY !== 0 ||
      current.hop > 0;
    if (moving || (!reducedMotion && current.visible)) state.invalidate();
  });

  return (
    <group ref={floatRef}>
      <group
        ref={flipRef}
        onClick={(event) => {
          event.stopPropagation();
          if (event.delta < 8) onFlip();
        }}
      >
        <mesh geometry={geometry.edge} scale={[1, 1, thickness]} castShadow>
          <meshStandardMaterial color={paper.core} roughness={0.9} envMapIntensity={0.4} />
        </mesh>
        <mesh geometry={geometry.face} position={[0, 0, thickness / 2 + 0.003]}>
          <FaceMaterial maps={maps.front} finish={design.options.finish} look={look} />
        </mesh>
        <mesh geometry={geometry.face} position={[0, 0, -thickness / 2 - 0.003]} rotation={[0, Math.PI, 0]}>
          <FaceMaterial maps={maps.back} finish={design.options.finish} look={look} />
        </mesh>
      </group>
    </group>
  );
}

/** Deste: yere bırakılmış, üstü hafifçe yelpazelenmiş kart yığını. Yüksekliği adedi sezdirir. */
function Stack({ map, design, layout, radius }: { map: THREE.Texture; design: CardDesign; layout: Layout; radius: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const count = STACK_COUNT[design.options.quantity] ?? 11;
  const paper = PAPER_SURFACE[paperLookOf(design.options.paper)];

  const geometry = useMemo(() => {
    const shape = roundedShape(layout.w, layout.h, radius);
    const sheet = new THREE.ExtrudeGeometry(shape, { depth: STACK_SHEET * 0.86, bevelEnabled: false, curveSegments: 6 });
    sheet.rotateX(-Math.PI / 2);
    const top = faceGeometry(shape, layout.w, layout.h);
    top.rotateX(-Math.PI / 2);
    return { sheet, top };
  }, [layout.w, layout.h, radius]);
  useEffect(
    () => () => {
      geometry.sheet.dispose();
      geometry.top.dispose();
    },
    [geometry],
  );

  const helper = useMemo(() => new THREE.Object3D(), []);
  // Dar ekranda deste, kartın arkasından görünecek kadar içeri alınır.
  const aspect = size.width / Math.max(1, size.height);
  const z = -layout.h * 0.75 - 1;
  const halfView = TAN * aspect * (cameraDistance(layout, aspect) - z);
  const x = Math.max(layout.w * 0.12, Math.min(layout.w * 0.72, halfView - layout.w * 0.6));
  const fan = (index: number) => {
    const fromTop = count - 1 - index;
    const jitter = Math.sin(index * 12.9898) * 0.03;
    return fromTop < 4 ? jitter + (4 - fromTop) * 0.05 : jitter;
  };

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let index = 0; index < STACK_MAX; index++) {
      helper.position.set(Math.sin(index * 78.233) * 0.04, index * STACK_SHEET, Math.cos(index * 37.719) * 0.04);
      helper.rotation.set(0, fan(index), 0);
      helper.updateMatrix();
      mesh.setMatrixAt(index, helper.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, helper, invalidate, geometry]);

  return (
    <group position={[x, layout.floorY, z]} rotation={[0, -0.32, 0]}>
      <instancedMesh ref={meshRef} args={[geometry.sheet, undefined, STACK_MAX]} castShadow receiveShadow frustumCulled={false}>
        <meshStandardMaterial color={paper.core} roughness={0.92} envMapIntensity={0.35} />
      </instancedMesh>
      <mesh
        geometry={geometry.top}
        position={[Math.sin((count - 1) * 78.233) * 0.04, (count - 1) * STACK_SHEET + STACK_SHEET * 0.86 + 0.003, Math.cos((count - 1) * 37.719) * 0.04]}
        rotation={[0, fan(count - 1), 0]}
        receiveShadow
      >
        <meshStandardMaterial map={map} roughness={0.7} envMapIntensity={0.4} />
      </mesh>
    </group>
  );
}

function Scene({ design, images, side, onFlip, dealKey, fontVersion, reducedMotion, motion }: CardStage3DProps & { motion: MutableRefObject<Motion> }) {
  const invalidate = useThree((state) => state.invalidate);
  const maps = useCardMaps(design, images, fontVersion);
  const { w, h } = cardSizeMm(design);
  const layout = useMemo<Layout>(() => ({ w: w * MM, h: h * MM, floorY: -(h * MM) / 2 - 1.3 }), [w, h]);
  const radius = design.options.corners === "rounded" ? 0.4 : 0.03;

  useEffect(() => {
    motion.current.invalidate = invalidate;
    invalidate();
  }, [invalidate, motion]);

  // Gösterilen yüz değişince kart hep aynı yöne yarım tur atar.
  useEffect(() => {
    const current = motion.current;
    const wantsBack = side === "back";
    if ((Math.abs(current.turns) % 2 === 1) !== wantsBack) current.turns += 1;
    invalidate();
  }, [side, motion, invalidate]);

  const firstDeal = useRef(true);
  useEffect(() => {
    if (firstDeal.current) {
      firstDeal.current = false;
      return;
    }
    if (reducedMotion) return;
    const current = motion.current;
    current.turns += 2;
    current.hop = 1;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealKey]);

  return (
    <>
      <color attach="background" args={[STAGE_COLOR]} />
      <fog attach="fog" args={[STAGE_COLOR, 24, 58]} />
      <StudioEnvironment />
      <CameraRig layout={layout} />
      <ambientLight intensity={0.3} />
      <spotLight position={[-5.5, 13, 10]} angle={0.5} penumbra={1} intensity={5.2} decay={0} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} shadow-radius={6} />
      <directionalLight position={[6, 3, 9]} intensity={0.7} />
      <pointLight position={[9, 2, -7]} intensity={1.6} decay={0} color="#ffb070" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, layout.floorY, 0]} receiveShadow>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#1d2032" roughness={0.78} metalness={0.15} envMapIntensity={0.12} />
      </mesh>
      <Stack map={maps.front.color} design={design} layout={layout} radius={radius} />
      <Hero maps={maps} design={design} layout={layout} radius={radius} motion={motion} onFlip={onFlip} reducedMotion={reducedMotion} />
    </>
  );
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function CardStage3D(props: CardStage3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const motion = useRef<Motion>({
    pointerX: 0,
    pointerY: 0,
    tiltX: 0,
    tiltY: 0,
    dragX: 0,
    dragY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    turns: props.side === "back" ? 1 : 0,
    // Açılışta kart sahneye dönerek girer.
    angle: props.reducedMotion ? (props.side === "back" ? Math.PI : 0) : -Math.PI * 0.85,
    velocity: 0,
    hop: 0,
    visible: true,
    invalidate: () => undefined,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const current = motion.current;
    let onScreen = true;
    const refresh = () => {
      current.visible = onScreen && document.visibilityState === "visible";
      if (current.visible) current.invalidate();
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      refresh();
    });
    observer.observe(container);
    document.addEventListener("visibilitychange", refresh);

    const release = () => {
      if (!current.dragging) return;
      current.dragging = false;
      container.style.cursor = "grab";
      current.invalidate();
    };
    const move = (event: PointerEvent) => {
      if (current.dragging) {
        current.dragY += (event.clientX - current.lastX) * 0.011;
        current.dragX = clamp(current.dragX + (event.clientY - current.lastY) * 0.006, -0.7, 0.7);
        current.lastX = event.clientX;
        current.lastY = event.clientY;
      } else if (event.pointerType === "mouse") {
        const bounds = container.getBoundingClientRect();
        current.pointerX = clamp(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -1, 1);
        current.pointerY = clamp(1 - ((event.clientY - bounds.top) / bounds.height) * 2, -1, 1);
      }
      current.invalidate();
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      current.dragging = true;
      current.lastX = event.clientX;
      current.lastY = event.clientY;
      container.style.cursor = "grabbing";
    };
    const leave = () => {
      current.pointerX = 0;
      current.pointerY = 0;
      current.invalidate();
    };
    container.addEventListener("pointerdown", down);
    container.addEventListener("pointerleave", leave);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);

    // Telefonda kart, cihazın eğimine göre hafifçe yatar (izin istemeyen tarayıcılarda).
    let baseBeta: number | null = null;
    let baseGamma = 0;
    const orient = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null || current.dragging) return;
      if (baseBeta === null) {
        baseBeta = event.beta;
        baseGamma = event.gamma;
      }
      current.pointerX = clamp((event.gamma - baseGamma) / 28, -1, 1);
      current.pointerY = clamp(-(event.beta - baseBeta) / 28, -1, 1);
      current.invalidate();
    };
    const orientation = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & { requestPermission?: unknown }) | undefined;
    const useOrientation = !props.reducedMotion && window.matchMedia("(pointer: coarse)").matches && orientation !== undefined && typeof orientation.requestPermission !== "function";
    if (useOrientation) window.addEventListener("deviceorientation", orient);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      container.removeEventListener("pointerdown", down);
      container.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      if (useOrientation) window.removeEventListener("deviceorientation", orient);
    };
  }, [props.reducedMotion]);

  return (
    <div ref={containerRef} className="absolute inset-0" style={{ touchAction: "pan-y", cursor: "grab" }}>
      <Canvas flat shadows dpr={[1, 1.75]} frameloop="demand" camera={{ fov: FOV, near: 1, far: 120, position: [0, 0.9, 26] }} gl={{ antialias: true, powerPreference: "high-performance" }}>
        <Scene {...props} motion={motion} />
      </Canvas>
    </div>
  );
}
