/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { motion, AnimatePresence } from 'motion/react';
import { Info, Layers, Maximize2, Settings, Zap, ZoomIn, ZoomOut, RefreshCw, MoveHorizontal } from 'lucide-react';

const JOINT_SPECS = {
  J1: {
    title: "Joint 1 (Base)",
    motor: "200W BLDC",
    ratio: "100:1",
    peakTorque: "152 Nm",
    fos: "4.6 (Static)",
    shaft: "Ø11mm Input / Ø30mm Max",
    components: [
      { 
        name: "BLDC Motor (200W)", 
        description: "High-torque brushless DC motor providing 0.64Nm rated and 1.9Nm peak input torque.",
        color: "#334155", 
        offset: -1.8 
      },
      { 
        name: "Bellows BK2-22", 
        description: "Stainless steel zero-backlash flexible coupling (8500 Nm/rad) connecting motor to HD.",
        color: "#94a3b8", 
        offset: -1.2 
      },
      { 
        name: "Wave Generator", 
        description: "Elliptical cam with thin-walled ball bearing. Provides input to the strain wave stage.",
        color: "#6366f1", 
        offset: -0.6 
      },
      { 
        name: "Flexspline (CSF-17)", 
        description: "Flexible cup with external teeth. Rotates in opposite direction at 100:1 reduction.",
        color: "#818cf8", 
        offset: 0 
      },
      { 
        name: "Circular Spline", 
        description: "Rigid internal gear fixed to housing. Flexspline meshes on major axis for reduction.",
        color: "#4338ca", 
        offset: 0.6 
      },
      { 
        name: "Stepped Output Shaft", 
        description: "EN8 Steel shaft (Sut=775 MPa) with Ø20-Ø30mm sections. FoS > 35 (Static).",
        color: "#1e293b", 
        offset: 1.4 
      }
    ]
  },
  J2: {
    title: "Joint 2 (Elbow)",
    motor: "100W BLDC",
    ratio: "50:1",
    peakTorque: "37 Nm",
    fos: "2.3 (Static)",
    shaft: "Ø8mm Input / Ø20mm Max",
    components: [
      { 
        name: "BLDC Motor (100W)", 
        description: "Compact 100W motor providing 0.32Nm rated torque for the distal joint.",
        color: "#475569", 
        offset: -1.8 
      },
      { 
        name: "Bellows BK2-15", 
        description: "Lighter bellows coupling rated for 1.5 Nm to minimize joint mass.",
        color: "#94a3b8", 
        offset: -1.2 
      },
      { 
        name: "Wave Generator", 
        description: "Optimized for 50:1 reduction. Transfers input velocity to strain wave.",
        color: "#6366f1", 
        offset: -0.6 
      },
      { 
        name: "Flexspline (CSF-11)", 
        description: "Small diameter Ø42mm flexspline for reduced link weight.",
        color: "#818cf8", 
        offset: 0 
      },
      { 
        name: "Circular Spline", 
        description: "Rigid outer ring assembly with ±0.03mm repeatability at tip.",
        color: "#4338ca", 
        offset: 0.6 
      },
      { 
        name: "Output Shaft", 
        description: "Ø20mm collar shaft supporting the link arm and end-effector.",
        color: "#1e293b", 
        offset: 1.4 
      }
    ]
  }
};

export function RobotAnatomy({ isDarkMode }: { isDarkMode: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const explosionFactor = useRef(0);
  const explosionTargetRef = useRef(0.0);
  const speedFactor = useRef(1);
  const [activeJoint, setActiveJoint] = useState<'J1' | 'J2'>('J1');
  const [explosionInput, setExplosionInput] = useState(0.0);
  const [selectedComp, setSelectedComp] = useState<number | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [motorSpeed, setMotorSpeed] = useState(1);
  
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const handleZoom = (delta: number) => {
    if (cameraRef.current && controlsRef.current) {
        const offset = cameraRef.current.position.clone().sub(controlsRef.current.target);
        offset.multiplyScalar(delta);
        cameraRef.current.position.copy(controlsRef.current.target).add(offset);
        controlsRef.current.update();
    }
  };

  const handleRotateFixed = (angleDelta: number) => {
    if (cameraRef.current && controlsRef.current) {
        // Simple rotation around Y axis through the target
        const offset = cameraRef.current.position.clone().sub(controlsRef.current.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angleDelta);
        cameraRef.current.position.copy(controlsRef.current.target).add(offset);
        controlsRef.current.update();
    }
  };
  
  const components = JOINT_SPECS[activeJoint].components;

  useEffect(() => {
    if (!containerRef.current) return;

    // --- Scene Setup ---
    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(50, containerRef.current.clientWidth / containerRef.current.clientHeight, 0.1, 1000);
    camera.position.set(5, 4, 6);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(5, 10, 5);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const pointLight = new THREE.PointLight(0x6366f1, 1, 10);
    pointLight.position.set(-2, 1, 2);
    scene.add(pointLight);

    const mainGroup = new THREE.Group();
    scene.add(mainGroup);

    const partGroups: THREE.Group[] = [];

    // --- Dynamic Geometry based on Specifications ---
    
    // 1. Motor
    const motorGroup = new THREE.Group();
    const motorGeo = new THREE.CylinderGeometry(1.2, 1.2, 0.8, 32);
    const motorMat = new THREE.MeshStandardMaterial({ color: components[0].color, metalness: 0.8, roughness: 0.2 });
    const motor = new THREE.Mesh(motorGeo, motorMat);
    motor.rotation.x = Math.PI / 2;
    motorGroup.add(motor);
    partGroups.push(motorGroup);

    // 2. Bellows Coupling
    const bellowsGroup = new THREE.Group();
    const hubGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.2, 16);
    const hubs = [new THREE.Mesh(hubGeo, motorMat), new THREE.Mesh(hubGeo, motorMat)];
    hubs[0].position.z = -0.25;
    hubs[1].position.z = 0.25;
    hubs.forEach(h => { h.rotation.x = Math.PI / 2; bellowsGroup.add(h); });
    
    const bellowsGeo = new THREE.TorusGeometry(0.45, 0.05, 12, 32);
    for(let i=0; i<3; i++) {
        const ring = new THREE.Mesh(bellowsGeo, motorMat);
        ring.position.z = (i - 1) * 0.15;
        bellowsGroup.add(ring);
    }
    partGroups.push(bellowsGroup);

    // Helper to create 2D Gear Profiles
    const createGearShape = (teeth: number, radius: number, depth: number) => {
        const shape = new THREE.Shape();
        const steps = teeth * 2;
        for (let i = 0; i < steps; i++) {
            const angle = (Math.PI * 2 * i) / steps;
            const r = i % 2 === 0 ? radius + depth : radius;
            if (i === 0) shape.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
            else shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
        }
        shape.closePath();
        return shape;
    };

    const teethRatio = activeJoint === 'J1' ? 100 : 50; 
    const fsTeeth = teethRatio;
    const csTeeth = teethRatio + 2;
    const baseRad = activeJoint === 'J1' ? 1.0 : 0.8;
    const toothH = 0.04;

    // 3. Wave Generator (Elliptical Core)
    const wgGroup = new THREE.Group();
    const wgShape = new THREE.Shape();
    wgShape.ellipse(0, 0, baseRad + 0.01, baseRad - 0.08, 0, Math.PI * 2, false, 0);
    const wgGeo = new THREE.ExtrudeGeometry(wgShape, { depth: 0.3, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, curveSegments: 32 });
    const wgMat = new THREE.MeshStandardMaterial({ color: components[2].color, metalness: 0.5, roughness: 0.5 });
    const wg = new THREE.Mesh(wgGeo, wgMat);
    wg.position.z = -0.15;
    wgGroup.add(wg);
    partGroups.push(wgGroup);

    // 4. Flexspline (Cup with external teeth)
    const fsGroup = new THREE.Group();
    const deformWrapper = new THREE.Group(); // Handles elliptical deformation
    const fsShape = createGearShape(fsTeeth, baseRad, toothH);
    const fsHole = new THREE.Path();
    fsHole.absarc(0, 0, baseRad - 0.04, 0, Math.PI * 2, false);
    fsShape.holes.push(fsHole);
    const fsGeo = new THREE.ExtrudeGeometry(fsShape, { depth: 0.8, bevelEnabled: false, curveSegments: 1 });
    const fsMat = new THREE.MeshStandardMaterial({ color: components[3].color, metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide });
    const fs = new THREE.Mesh(fsGeo, fsMat);
    fs.position.z = -0.4;
    deformWrapper.add(fs);
    fsGroup.add(deformWrapper);
    partGroups.push(fsGroup);

    // 5. Circular Spline (Ring with internal teeth)
    const csGroup = new THREE.Group();
    const csShape = new THREE.Shape();
    csShape.absarc(0, 0, baseRad + 0.3, 0, Math.PI * 2, false);
    
    // Add inner gear path as hole
    const csHole = new THREE.Path();
    const stepsCS = csTeeth * 2;
    for (let i = 0; i < stepsCS; i++) {
        const angle = (Math.PI * 2 * i) / stepsCS;
        const r = i % 2 === 0 ? baseRad + toothH + 0.01 - toothH : baseRad + toothH + 0.01;
        if (i === 0) csHole.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
        else csHole.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    csHole.closePath();
    csShape.holes.push(csHole);

    const csGeo = new THREE.ExtrudeGeometry(csShape, { depth: 0.4, bevelEnabled: false, curveSegments: 1 });
    const csMat = new THREE.MeshStandardMaterial({ color: components[4].color, metalness: 0.9, roughness: 0.2 });
    const cs = new THREE.Mesh(csGeo, csMat);
    cs.position.z = -0.2;
    csGroup.add(cs);
    partGroups.push(csGroup);

    // 6. Stepped Shaft (The interesting part from PDF Section 3.2)
    const shaftGroup = new THREE.Group();
    const J1_sections = [
        { r: 0.4, l: 0.3 }, // Section A: Ø20
        { r: 0.5, l: 0.5 }, // Section B: Ø25
        { r: 0.6, l: 0.8 }, // Section C: Ø30
        { r: 0.5, l: 0.4 }, // Section D: Ø25
        { r: 0.35, l: 0.2 } // Section E: Ø18
    ];
    const J2_sections = [
      { r: 0.3, l: 0.3 }, 
      { r: 0.4, l: 0.6 }, 
      { r: 0.3, l: 0.4 }
    ];
    const currentSections = activeJoint === 'J1' ? J1_sections : J2_sections;
    let currentZ = 0;
    const shaftMat = new THREE.MeshStandardMaterial({ color: components[5].color, metalness: 1.0, roughness: 0.1 });
    
    currentSections.forEach(sec => {
        const geo = new THREE.CylinderGeometry(sec.r, sec.r, sec.l, 32);
        const mesh = new THREE.Mesh(geo, shaftMat);
        mesh.rotation.x = Math.PI / 2;
        mesh.position.z = currentZ + sec.l / 2;
        shaftGroup.add(mesh);
        currentZ += sec.l;
    });
    partGroups.push(shaftGroup);
    
    // 7. Housing (Wireframe/Semi-transparent)
    const housingGroup = new THREE.Group();
    const housingGeo = new THREE.CylinderGeometry(1.6, 1.6, 5, 32, 1, true);
    const housingMat = new THREE.MeshStandardMaterial({ 
        color: "#ffffff", 
        transparent: true, 
        opacity: 0.1, 
        side: THREE.DoubleSide
    });
    const housing = new THREE.Mesh(housingGeo, housingMat);
    housing.rotation.x = Math.PI / 2;
    housingGroup.add(housing);
    
    const wireframe = new THREE.LineSegments(
        new THREE.EdgesGeometry(housingGeo),
        new THREE.LineBasicMaterial({ color: "#6366f1", transparent: true, opacity: 0.2 })
    );
    wireframe.rotation.x = Math.PI / 2;
    housingGroup.add(wireframe);
    scene.add(housingGroup);

    partGroups.forEach(g => mainGroup.add(g));

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = autoRotate;
    controlsRef.current = controls;

    let frameId: number;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      explosionFactor.current = THREE.MathUtils.lerp(explosionFactor.current, explosionTargetRef.current, 0.05);

      const wgRotationSpeed = 0.04 * speedFactor.current;
      const ratio = activeJoint === 'J1' ? 100 : 50;
      
      partGroups.forEach((group, i) => {
        const offsetVal = components[i].offset;
        group.position.z = offsetVal * explosionFactor.current * 2.5;
        
        if (i < 3) {
            // Motor, Bellows, WG spin at high speed
            group.rotation.z -= wgRotationSpeed;
        } else if (i === 3) {
            // Flexspline output rotation (rotates opposite relation to WG)
            const fsRotation = group.rotation.z + (wgRotationSpeed / ratio);
            group.rotation.z = fsRotation;
            
            // Apply elliptical scale (bulge where WG pushes)
            const wrapper = group.children[0];
            const compensateRot = partGroups[2].rotation.z - fsRotation;
            wrapper.rotation.z = compensateRot;
            
            // As explosion increases, relax the deformation so it becomes round when pulled apart
            const defAmt = Math.max(0, 1.0 - (explosionFactor.current * 0.8));
            wrapper.scale.set(1.0 + (0.015 * defAmt), 1.0 - (0.08 * defAmt), 1.0);
            
            // Re-rotate mesh inside wrapper back to neutral for visual correctness
            wrapper.children[0].rotation.z = -compensateRot;
            
        } else if (i === 5) {
            // Output shaft follows FS rotation
            group.rotation.z += (wgRotationSpeed / ratio);
        }
      });

      controls.autoRotate = autoRotate;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!containerRef.current) return;
      camera.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameId);
      renderer.dispose();
      motorGeo.dispose();
      hubGeo.dispose();
      bellowsGeo.dispose();
      if(wgGeo) wgGeo.dispose();
      if(fsGeo) fsGeo.dispose();
      if(csGeo) csGeo.dispose();
      shaftMat.dispose();
    };
  }, [activeJoint]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  return (
    <div className="w-full h-full relative flex flex-col min-[660px]:flex-row overflow-hidden">
      
      {/* Sidebar Controls */}
      <div className={`w-full min-[660px]:w-96 h-auto min-[660px]:h-full glass-panel z-20 flex flex-col border-b min-[660px]:border-b-0 min-[660px]:border-r overflow-y-auto custom-scrollbar p-6 gap-6 ${isDarkMode ? 'bg-slate-900 border-white/10' : 'bg-white/80 border-slate-200'}`}>
        
        <div className="space-y-4">
          <div className="flex items-center gap-2 mb-1 text-indigo-500">
            <Layers className="w-4 h-4" />
            <h2 className="text-xs font-bold uppercase tracking-widest">DS-2 Mechanical Design</h2>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Actuator Assembly</h1>
          
          {/* Joint Toggle */}
          <div className={`flex p-1 rounded-xl ${isDarkMode ? 'bg-white/5' : 'bg-slate-100'}`}>
            {(['J1', 'J2'] as const).map(j => (
                <button 
                  key={j} onClick={() => setActiveJoint(j)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${activeJoint === j ? 'bg-indigo-600 shadow-sm text-white' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  {JOINT_SPECS[j].title}
                </button>
            ))}
          </div>

          <p className={`text-[11px] leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Coaxial transmission stack for the {JOINT_SPECS[activeJoint].title}. 
            Meets the required repeatability of ±0.1mm and end-effector speed of 1.5 m/s maximum.
          </p>
        </div>

        {/* Technical Specification Summary Cards */}
        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-200/50">
            {[{ l: "Motor", v: JOINT_SPECS[activeJoint].motor },
                { l: "Ratio", v: JOINT_SPECS[activeJoint].ratio },
                { l: "Peak Torque", v: JOINT_SPECS[activeJoint].peakTorque },
                { l: "FoS (Static)", v: JOINT_SPECS[activeJoint].fos }
            ].map((spec, i) => (
                <div key={i} className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/5 border-white/5' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1">{spec.l}</div>
                    <div className="text-xs font-mono font-bold text-indigo-600">{spec.v}</div>
                </div>
            ))}
        </div>

        {/* Visual Controls */}
        <div className="space-y-4 pt-4 border-t border-slate-200/50">
           <div className="space-y-3">
              <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Explosion Distance</span>
                <span>{(explosionInput * 100).toFixed(0)}%</span>
              </div>
              <input 
                type="range" min="0" max="1" step="0.01" 
                value={explosionInput} 
                onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setExplosionInput(val);
                    explosionTargetRef.current = val;
                }}
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
           </div>
           
           <div className="space-y-3">
              <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Motor Speed</span>
                <span>{(motorSpeed * 100).toFixed(0)}%</span>
              </div>
              <input 
                type="range" min="0" max="2" step="0.1" 
                value={motorSpeed} 
                onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setMotorSpeed(val);
                    speedFactor.current = val;
                }}
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
           </div>
           
           <button 
             onClick={() => setAutoRotate(!autoRotate)}
             className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all border ${
                autoRotate ? (isDarkMode ? 'bg-indigo-900/40 border-indigo-500/30 text-indigo-400' : 'bg-indigo-50 border-indigo-200 text-indigo-600') : (isDarkMode ? 'bg-slate-800/50 border-white/10 text-slate-400 hover:bg-slate-800' : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100')
             }`}
           >
             <RotateCcw className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin-slow' : ''}`} />
             {autoRotate ? 'Dynamic Rotation: Active' : 'Rotation Paused'}
           </button>
        </div>

        {/* Component Detailed List */}
        <div className="space-y-3 pt-4 border-t border-slate-200/50">
           <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Component Details</h3>
           <div className="space-y-2">
              {components.map((comp, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedComp(selectedComp === i ? null : i)}
                  className={`w-full text-left p-3 rounded-xl transition-all border relative overflow-hidden group ${
                    selectedComp === i 
                    ? (isDarkMode ? 'bg-slate-800 border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm shadow-indigo-500/10' : 'bg-white border-indigo-500 ring-2 ring-indigo-50 shadow-sm shadow-indigo-100')
                    : (isDarkMode ? 'bg-white/5 border-white/10 hover:bg-white/10' : 'bg-white border-slate-100 hover:border-slate-200')
                  }`}
                >
                  <div className="flex items-center gap-3 relative z-10">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: comp.color }} />
                    <span className={`text-[12px] font-bold ${selectedComp === i ? (isDarkMode ? 'text-indigo-400' : 'text-indigo-600') : (isDarkMode ? 'text-slate-300' : 'text-slate-700')}`}>{comp.name}</span>
                  </div>
                  
                  <AnimatePresence>
                    {selectedComp === i && (
                      <motion.div 
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <p className={`text-[11px] leading-relaxed mt-2 pl-5 pt-1 border-l-2 border-indigo-500/20 ${isDarkMode ? 'text-slate-300' : 'text-slate-500'}`}>
                          {comp.description}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </button>
              ))}
           </div>
        </div>

        {/* Fatigue & Analysis Footer */}
        <div className="mt-auto pt-4 border-t border-slate-200/50">
            <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3 p-3 bg-indigo-600 rounded-2xl text-white shadow-lg shadow-indigo-200">
                   <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                      <Zap className="w-5 h-5" />
                   </div>
                   <div className="overflow-hidden">
                      <h4 className="text-[10px] font-bold uppercase tracking-wider">Fatigue Verification</h4>
                      <p className="text-xs font-mono font-bold truncate">n_f ≈ {activeJoint === 'J1' ? '88' : '> 50'} (DE-Goodman)</p>
                   </div>
                </div>
                
                <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-200'} space-y-3`}>
                    <div className="flex items-center gap-2 text-indigo-500">
                        <Maximize2 className="w-4 h-4" />
                        <h4 className="text-[10px] font-bold uppercase tracking-widest">Design Validation</h4>
                    </div>
                    <div className="space-y-2">
                        {[
                            { l: "Backlash", v: "< 1 arcmin", ok: true },
                            { l: "Deflection", v: activeJoint === 'J1' ? "0.009 mm" : "0.011 mm", ok: true },
                            { l: "Repeatability", v: activeJoint === 'J1' ? "±0.04 mm" : "±0.03 mm", ok: true }
                        ].map((item, i) => (
                            <div key={i} className="flex justify-between items-center text-[10px]">
                                <span className="text-slate-400 font-medium">{item.l}</span>
                                <span className={`font-mono font-bold ${item.ok ? 'text-green-500' : 'text-amber-500'}`}>{item.v}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            <p className="text-[9px] text-slate-400 mt-3 text-center uppercase tracking-tighter italic">Ref: DS-2 Chapter 4 Detailed Mechanical Design</p>
        </div>
      </div>

      {/* Main Viewport */}
      <div className={`flex-1 relative ${isDarkMode ? 'bg-slate-950' : 'bg-slate-50'} overflow-hidden transition-colors`} ref={containerRef}>
        <div className={`absolute inset-x-0 top-0 h-40 bg-gradient-to-b ${isDarkMode ? 'from-slate-950/80' : 'from-white/40'} to-transparent pointer-events-none z-10`} />
        <div className={`absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t ${isDarkMode ? 'from-slate-950/80' : 'from-white/40'} to-transparent pointer-events-none z-10`} />
        
        {/* Camera Controls */}
        <div className="absolute right-6 bottom-6 flex flex-col gap-2 z-30">
           <button 
             onClick={() => handleZoom(0.8)}
             className={`p-2.5 rounded-xl border backdrop-blur-md transition-all shadow-sm ${isDarkMode ? 'bg-slate-900/60 border-white/10 text-slate-300 hover:bg-slate-800' : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white'}`}
             title="Zoom In"
           >
             <ZoomIn className="w-4 h-4" />
           </button>
           <button 
             onClick={() => handleZoom(1.2)}
             className={`p-2.5 rounded-xl border backdrop-blur-md transition-all shadow-sm ${isDarkMode ? 'bg-slate-900/60 border-white/10 text-slate-300 hover:bg-slate-800' : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white'}`}
             title="Zoom Out"
           >
             <ZoomOut className="w-4 h-4" />
           </button>
           <button 
             onClick={() => handleRotateFixed(Math.PI / 4)}
             className={`p-2.5 rounded-xl border backdrop-blur-md transition-all shadow-sm ${isDarkMode ? 'bg-slate-900/60 border-white/10 text-slate-300 hover:bg-slate-800' : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white'}`}
             title="Rotate Fixed"
           >
             <MoveHorizontal className="w-4 h-4" />
           </button>
           <button 
             onClick={() => {
                if (cameraRef.current && controlsRef.current) {
                    cameraRef.current.position.set(5, 4, 6);
                    controlsRef.current.target.set(0, 0, 0);
                    controlsRef.current.update();
                }
             }}
             className={`p-2.5 rounded-xl border backdrop-blur-md transition-all shadow-sm ${isDarkMode ? 'bg-slate-900/60 border-white/10 text-slate-300 hover:bg-slate-800' : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white'}`}
             title="Reset View"
           >
             <RefreshCw className="w-4 h-4" />
           </button>
        </div>

        {/* Interaction Hint Overlay */}
        <div className="absolute bottom-6 left-6 flex flex-col gap-2 z-20">
            <div className={`flex items-center gap-3 px-4 py-2 rounded-full glass-panel border ${isDarkMode ? 'border-white/10 bg-slate-900/50' : 'border-white/50'} shadow-sm`}>
              <Info className="w-4 h-4 text-indigo-500" />
              <span className={`text-[10px] font-bold ${isDarkMode ? 'text-slate-300' : 'text-slate-500'} uppercase tracking-widest`}>VISUALIZING SECTION 6.3 CAD ASSEMBLY COMPONENT</span>
            </div>
            <div className={`px-4 py-1.5 rounded-full ${isDarkMode ? 'bg-white/5 border-white/10 text-slate-300' : 'bg-white/40 border-white/50 text-slate-400'} border text-[9px] font-mono uppercase tracking-widest self-start`}>
               Transmission Plan: BLDC → Bellows → Wave Gen → Flexspline → Output
            </div>
        </div>

        {/* Status Indicators */}
        {!selectedComp && (
            <div className="absolute top-8 right-8 flex flex-col gap-4 z-20 pointer-events-none opacity-60 hover:opacity-100 transition-opacity">
               <div className={`glass-panel p-4 rounded-2xl flex items-center gap-4 ${isDarkMode ? 'bg-slate-900/80 border-white/10' : ''} border-l-4 border-l-indigo-600 min-w-48`}>
                  <Settings className="w-6 h-6 text-indigo-500" />
                  <div>
                    <h4 className="text-xs font-bold font-mono">LINK LENGTH</h4>
                    <p className={`text-[10px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'} font-mono`}>{activeJoint === 'J1' ? '250' : '200'} mm ARM</p>
                  </div>
               </div>
               <div className={`glass-panel p-4 rounded-2xl flex items-center gap-4 ${isDarkMode ? 'bg-slate-900/80 border-white/10' : ''} border-l-4 border-l-indigo-400 min-w-48`}>
                  <Zap className={`w-6 h-6 ${isDarkMode ? 'text-indigo-400' : 'text-slate-400'}`} />
                  <div>
                    <h4 className="text-xs font-bold font-mono">INERTIA RATIO</h4>
                    <p className={`text-[10px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'} font-mono`}>{activeJoint === 'J1' ? '1.94 : 1' : '4.18 : 1'}</p>
                  </div>
               </div>
               <div className={`glass-panel p-4 rounded-2xl flex flex-col gap-2 ${isDarkMode ? 'bg-slate-900/80 border-white/10 border-l-slate-600' : 'border-l-slate-800'} border-l-4 min-w-48`}>
                  <h4 className={`text-[10px] font-bold font-mono ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>SHAFT MATERIAL</h4>
                  <div className="flex items-center justify-between">
                     <span className="text-xs font-bold font-mono">EN8 / C45</span>
                     <span className={`text-[9px] font-mono ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>775 MPa Sut</span>
                  </div>
               </div>
            </div>
        )}
      </div>
    </div>
  );
}

function RotateCcw(props: any) {
  return (
    <svg 
      {...props}
      xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" 
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
      <path d="M3 3v5h5"/>
    </svg>
  );
}
