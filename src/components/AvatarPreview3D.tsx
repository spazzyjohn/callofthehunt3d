import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AvatarAppearance,
  buildFullBodyAvatar,
  disposeFullBodyAvatar,
  updateFullBodyAvatarAnimation,
} from '../engine/avatar';
import { detectSoftwareGl } from '../engine/deviceProfile';

interface AvatarPreview3DProps {
  appearance: AvatarAppearance;
  className?: string;
}

export const AvatarPreview3D: React.FC<AvatarPreview3DProps> = ({ appearance, className = '' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const yawRef = useRef(Math.PI + 0.35);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const w = Math.max(180, container.clientWidth || 300);
    const h = Math.max(220, container.clientHeight || 280);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, alpha: true });
    } catch {
      return;
    }
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    const onLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onLost, false);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = env.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
    const target = new THREE.Vector3(0, 0.94, 0);

    scene.add(new THREE.HemisphereLight(0xedf4f8, 0x3b352c, 0.85));
    const keyLight = new THREE.DirectionalLight(0xfff0d8, 2.0);
    keyLight.position.set(2.8, 4.2, 3.6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x88b9e6, 0.85);
    rimLight.position.set(-3.2, 2.2, -3.0);
    scene.add(rimLight);

    // Subtle timber plinth so feet visually ground cleanly
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.72, 0.06, 32),
      new THREE.MeshStandardMaterial({ color: 0x262e27, roughness: 0.88, metalness: 0.05 })
    );
    plinth.position.y = -0.03;
    scene.add(plinth);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.64, 0.68, 36),
      new THREE.MeshBasicMaterial({ color: 0xd99b38, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(ring);

    const rig = buildFullBodyAvatar(appearance, { castShadow: false });
    scene.add(rig.root);

    let dist = 3.15;
    let pitch = 0.14;
    let dragging = false;
    let lastX = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      yawRef.current -= (e.clientX - lastX) * 0.014;
      lastX = e.clientX;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      dist = Math.max(1.85, Math.min(4.6, dist + e.deltaY * 0.0025));
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const nw = Math.max(120, container.clientWidth);
      const nh = Math.max(120, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastMs = performance.now();

    const renderTick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.008, (now - lastMs) / 1000));
      lastMs = now;

      if (!dragging) yawRef.current += dt * 0.35;

      updateFullBodyAvatarAnimation(rig, {
        dt,
        moveSpeed: 0,
        crouching: false,
        aiming: false,
        grounded: true,
        reloading: false,
        pitch: 0,
        equippedTool: appearance.equippedTool || 'rifle_walnut',
      });

      camera.position.set(
        target.x + Math.sin(yawRef.current) * Math.cos(pitch) * dist,
        target.y + Math.sin(pitch) * dist,
        target.z + Math.cos(yawRef.current) * Math.cos(pitch) * dist
      );
      camera.lookAt(target);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        frameId = window.setTimeout(renderTick, 75);
      } else {
        frameId = requestAnimationFrame(renderTick);
      }
    };
    renderTick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      disposeFullBodyAvatar(rig);
      plinth.geometry.dispose();
      (plinth.material as THREE.Material).dispose();
      ring.geometry.dispose();
      (ring.material as THREE.Material).dispose();
      env.dispose();
      dom.removeEventListener('webglcontextlost', onLost);
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, [
    appearance.hatId,
    appearance.jacketId,
    appearance.trousersId,
    appearance.bootsId,
    appearance.glovesId,
    appearance.backpackId,
    appearance.headShape,
    appearance.skinTone,
    appearance.equippedTool,
  ]);

  return <div ref={containerRef} className={`w-full h-full cursor-grab active:cursor-grabbing ${className}`} />;
};
