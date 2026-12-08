import { useEffect, useRef } from "react";
import * as THREE from "three";
import type {
  ClueNode,
  DisasterKind,
  DistrictId,
  ScenarioBlueprint,
  WeatherKind,
} from "../types/council";

interface KurzgesagtCityCanvasProps {
  scenario: ScenarioBlueprint;
  activeDistrict: DistrictId;
  weather: WeatherKind;
  disaster: DisasterKind;
  collectedClueIds: string[];
  onCollectClue: (clue: ClueNode) => void;
  onReachDistrict: (districtId: DistrictId) => void;
  moveCommandRef: React.MutableRefObject<{ dx: number; dz: number; dash: boolean }>;
}

export function KurzgesagtCityCanvas({
  scenario,
  activeDistrict,
  weather,
  disaster,
  collectedClueIds,
  onCollectClue,
  onReachDistrict,
  moveCommandRef,
}: KurzgesagtCityCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const collectedRef = useRef<string[]>(collectedClueIds);
  collectedRef.current = collectedClueIds;

  const weatherRef = useRef<WeatherKind>(weather);
  weatherRef.current = weather;

  const disasterRef = useRef<DisasterKind>(disaster);
  disasterRef.current = disaster;

  const callbacksRef = useRef({ onCollectClue, onReachDistrict });
  callbacksRef.current = { onCollectClue, onReachDistrict };

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const pal = scenario.palette;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(pal.baseGround);
    scene.fog = new THREE.FogExp2(pal.fogColor, 0.015);

    const width = host.clientWidth || 800;
    const height = host.clientHeight || 520;

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 220);
    camera.position.set(18, 22, 26);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(pal.balancedAccent, pal.shadowTone, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight("#FFF5DC", 1.55);
    keyLight.position.set(16, 28, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 90;
    const d = 28;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(pal.skylineGlow, 0.9);
    rimLight.position.set(-18, 14, -20);
    scene.add(rimLight);

    const groundMat = new THREE.MeshStandardMaterial({
      color: pal.shadowTone,
      roughness: 0.72,
      metalness: 0.08,
    });
    const ground = new THREE.Mesh(new THREE.BoxGeometry(44, 1.4, 54), groundMat);
    ground.position.y = -0.7;
    ground.receiveShadow = true;
    scene.add(ground);

    const roadMat = new THREE.MeshStandardMaterial({
      color: pal.baseGround,
      roughness: 0.55,
      metalness: 0.12,
    });
    const avenue = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 42), roadMat);
    avenue.position.y = 0.04;
    avenue.receiveShadow = true;
    scene.add(avenue);

    const waterMat = new THREE.MeshStandardMaterial({
      color: pal.balancedAccent,
      transparent: true,
      opacity: 0.0,
      roughness: 0.2,
      metalness: 0.3,
    });
    const waterPlane = new THREE.Mesh(new THREE.BoxGeometry(38, 0.4, 48), waterMat);
    waterPlane.position.y = -0.35;
    scene.add(waterPlane);

    const buildingGroup = new THREE.Group();
    const trimMat = new THREE.MeshStandardMaterial({
      color: pal.balancedAccent,
      emissive: pal.balancedAccent,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: pal.skylineGlow,
      emissive: pal.skylineGlow,
      emissiveIntensity: 0.55,
    });

    const zRows = [15, 7.5, 0, -7.5, -15];
    zRows.forEach((zPos, rowIdx) => {
      [-12.5, 12.5].forEach((xPos, sideIdx) => {
        const h = 3.2 + ((rowIdx * 3 + sideIdx * 2 + scenario.id.length) % 5) * 1.45;
        const w = 4.6;
        const depth = 4.6;

        const baseTier = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.5, 0.7, depth + 0.5),
          new THREE.MeshStandardMaterial({ color: pal.baseGround, roughness: 0.6 })
        );
        baseTier.position.set(xPos, 0.35, zPos);
        baseTier.castShadow = true;
        baseTier.receiveShadow = true;
        buildingGroup.add(baseTier);

        const bodyTier = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, depth),
          new THREE.MeshStandardMaterial({
            color: (rowIdx + sideIdx) % 2 === 0 ? pal.shadowTone : pal.baseGround,
            roughness: 0.45,
          })
        );
        bodyTier.position.set(xPos, 0.7 + h / 2, zPos);
        bodyTier.castShadow = true;
        bodyTier.receiveShadow = true;
        buildingGroup.add(bodyTier);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.34, depth + 0.14), trimMat);
        strip.position.set(xPos, 0.7 + h * 0.68, zPos);
        buildingGroup.add(strip);

        if ((rowIdx + sideIdx) % 2 === 0) {
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 1.8, 8), beaconMat);
          spire.position.set(xPos, 0.7 + h + 0.9, zPos);
          buildingGroup.add(spire);
        }
      });

      [-4.8, 4.8].forEach((tx, tIdx) => {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.22, 1.1, 8),
          new THREE.MeshStandardMaterial({ color: "#6D4C41" })
        );
        trunk.position.set(tx, 0.55, zPos + (tIdx === 0 ? 1.8 : -1.8));
        trunk.castShadow = true;
        buildingGroup.add(trunk);

        const puff = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.05, 1),
          new THREE.MeshStandardMaterial({
            color: tIdx === 0 ? pal.balancedAccent : pal.skylineGlow,
            roughness: 0.5,
          })
        );
        puff.position.set(tx, 1.45, zPos + (tIdx === 0 ? 1.8 : -1.8));
        puff.castShadow = true;
        buildingGroup.add(puff);
      });
    });
    scene.add(buildingGroup);

    const districtBeacons: Array<{ id: DistrictId; mesh: THREE.Mesh; x: number; z: number }> = [];
    scenario.districts.forEach((dStage) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.45, 0.18, 12, 28),
        new THREE.MeshStandardMaterial({
          color: pal.skylineGlow,
          emissive: pal.skylineGlow,
          emissiveIntensity: 0.65,
        })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(dStage.position.x, 0.25, dStage.position.z);
      scene.add(ring);
      districtBeacons.push({ id: dStage.id, mesh: ring, x: dStage.position.x, z: dStage.position.z });
    });

    const clueMeshes: Array<{ clue: ClueNode; mesh: THREE.Mesh }> = [];
    scenario.districts.forEach((dStage) => {
      dStage.clues.forEach((clue) => {
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.58, 0),
          new THREE.MeshStandardMaterial({
            color: clue.kind === "verified" ? pal.balancedAccent : pal.tensionAccent,
            emissive: clue.kind === "verified" ? pal.balancedAccent : pal.tensionAccent,
            emissiveIntensity: 0.5,
          })
        );
        orb.position.set(clue.x, 1.2, clue.z);
        orb.castShadow = true;
        scene.add(orb);
        clueMeshes.push({ clue, mesh: orb });
      });
    });

    const vehicles: Array<{ mesh: THREE.Mesh; dir: number; speed: number }> = [];
    const hazardMat = new THREE.MeshStandardMaterial({
      color: pal.hazardColor,
      emissive: pal.hazardColor,
      emissiveIntensity: 0.25,
    });
    for (let i = 0; i < 6; i++) {
      const car = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 2.0), i % 2 === 0 ? trimMat : hazardMat);
      car.position.set(i % 2 === 0 ? -1.45 : 1.45, 0.46, -16 + i * 6.2);
      car.castShadow = true;
      scene.add(car);
      vehicles.push({ mesh: car, dir: i % 2 === 0 ? -1 : 1, speed: 4.5 + (i % 3) * 1.6 });
    }

    const player = new THREE.Group();
    const playerBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.45, 0.75, 8, 12),
      new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.35 })
    );
    playerBody.position.y = 1.05;
    playerBody.castShadow = true;
    player.add(playerBody);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.26, 0.42),
      new THREE.MeshStandardMaterial({
        color: pal.balancedAccent,
        emissive: pal.balancedAccent,
        emissiveIntensity: 0.45,
      })
    );
    visor.position.set(0, 1.32, 0.32);
    player.add(visor);

    const startStage = scenario.districts.find((d) => d.id === activeDistrict) ?? scenario.districts[0];
    player.position.set(0, 0, startStage.position.z + 2.4);
    scene.add(player);

    const particleCount = 160;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 32;
      pPositions[i * 3 + 1] = Math.random() * 16 + 1;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 42;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: pal.skylineGlow,
      size: 0.28,
      transparent: true,
      opacity: 0.75,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => keys.add(e.key.toLowerCase());
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const onResize = () => {
      if (!host) return;
      const w = host.clientWidth || 800;
      const h = host.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      let ix = moveCommandRef.current.dx;
      let iz = moveCommandRef.current.dz;
      if (keys.has("arrowleft") || keys.has("a")) ix -= 1;
      if (keys.has("arrowright") || keys.has("d")) ix += 1;
      if (keys.has("arrowup") || keys.has("w")) iz -= 1;
      if (keys.has("arrowdown") || keys.has("s")) iz += 1;

      const len = Math.hypot(ix, iz);
      const speedMult = moveCommandRef.current.dash || keys.has(" ") || keys.has("shift") ? 14.5 : 8.5;
      if (len > 0.01) {
        const nx = ix / len;
        const nz = iz / len;
        player.position.x = Math.max(-10, Math.min(10, player.position.x + nx * speedMult * dt));
        player.position.z = Math.max(-19, Math.min(19, player.position.z + nz * speedMult * dt));
        player.rotation.y = Math.atan2(nx, nz);
      }

      const dis = disasterRef.current;
      const weath = weatherRef.current;
      const gridlockMult = dis === "traffic_gridlock" ? 1.85 : 1.0;

      vehicles.forEach((v) => {
        v.mesh.position.z += v.dir * v.speed * gridlockMult * dt;
        if (v.mesh.position.z > 20) v.mesh.position.z = -20;
        if (v.mesh.position.z < -20) v.mesh.position.z = 20;
      });

      const targetWaterOpacity = dis === "flooded_streets" ? 0.52 : 0.0;
      waterMat.opacity += (targetWaterOpacity - waterMat.opacity) * 0.08;
      waterPlane.position.y = dis === "flooded_streets" ? 0.08 : -0.35;

      if (dis === "grid_blackout") {
        keyLight.intensity = 0.95 + Math.sin(elapsed * 16) * 0.35;
      } else {
        keyLight.intensity = 1.55;
      }

      const tremorX = dis === "seismic_tremor" ? Math.sin(elapsed * 32) * 0.14 : 0;
      const tremorY = dis === "seismic_tremor" ? Math.cos(elapsed * 28) * 0.1 : 0;

      const posAttr = pGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        let py = posAttr.getY(i) - (weath === "diagonal_rain" ? 16 : 2.5) * dt;
        let px = posAttr.getX(i) + (weath === "diagonal_rain" ? -5.5 : Math.sin(elapsed + i) * 0.8) * dt;
        if (py < 0.4) {
          py = 15.5;
          px = (Math.random() - 0.5) * 32;
        }
        posAttr.setXY(i, px, py);
      }
      posAttr.needsUpdate = true;

      districtBeacons.forEach((b) => {
        b.mesh.rotation.z += 1.6 * dt;
        const dist = Math.hypot(player.position.x - b.x, player.position.z - b.z);
        if (dist < 2.2) {
          callbacksRef.current.onReachDistrict(b.id);
        }
      });

      clueMeshes.forEach(({ clue, mesh }) => {
        const collected = collectedRef.current.includes(clue.id);
        mesh.visible = !collected;
        if (!collected) {
          mesh.rotation.y += 2.2 * dt;
          mesh.position.y = 1.2 + Math.sin(elapsed * 3 + clue.x) * 0.22;
          const dist = Math.hypot(player.position.x - clue.x, player.position.z - clue.z);
          if (dist < 1.8) {
            callbacksRef.current.onCollectClue(clue);
          }
        }
      });

      camera.position.x += (player.position.x * 0.65 + 15 + tremorX - camera.position.x) * 0.08;
      camera.position.z += (player.position.z + 19 - camera.position.z) * 0.08;
      camera.position.y = 19.5 + tremorY;
      camera.lookAt(player.position.x * 0.5, 1.0, player.position.z - 1.5);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, [scenario, moveCommandRef]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[380px] sm:h-[460px] rounded-2xl overflow-hidden border-2 shadow-2xl"
      style={{ borderColor: scenario.palette.balancedAccent }}
    />
  );
}