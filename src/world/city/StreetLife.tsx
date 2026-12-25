"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { CollisionWall } from "@/world/office/collision";
import { signalAspect, type TrafficAxis } from "./trafficFlow";
import { WALKABLE_PROPERTIES } from "./walkableLayout";

const STOPS = [
  { x: -44, z: -8 },
  { x: 44, z: -8 },
];
export const STREET_PROP_WALLS: CollisionWall[] = STOPS.map((p, i) => ({
  id: "bus-shelter-" + i,
  active: true,
  bounds: { minX: p.x - 2.8, maxX: p.x + 2.8, minZ: p.z + 0.65, maxZ: p.z + 1.12 },
}));

function Box({ position, size, color, opacity=1, glow=0 }:{
  position:[number,number,number];
  size:[number,number,number];
  color:string;
  opacity?:number;
  glow?:number;
}) {
  return <mesh position={position} castShadow receiveShadow>
    <boxGeometry args={size}/>
    <meshStandardMaterial color={color} roughness={opacity<1 ? .17 : .65}
      transparent={opacity<1} opacity={opacity} depthWrite={opacity===1}
      metalness={opacity<1 ? .25 : .35} emissive={color} emissiveIntensity={glow}/>
  </mesh>;
}

function Shelter({x,z}:{x:number;z:number}) {
  return <group position={[x,0,z]}>
    <Box position={[0,2.6,0]} size={[6,.17,2.4]} color="#364b5b"/>
    <Box position={[-2.85,1.3,.9]} size={[.12,2.6,.12]} color="#7d8f9c"/>
    <Box position={[2.85,1.3,.9]} size={[.12,2.6,.12]} color="#7d8f9c"/>
    <Box position={[-2.85,1.3,-.95]} size={[.12,2.6,.12]} color="#7d8f9c"/>
    <Box position={[2.85,1.3,-.95]} size={[.12,2.6,.12]} color="#7d8f9c"/>
    <Box position={[0,1.25,.98]} size={[5.8,2.3,.05]} color="#85b6ca" opacity={.27}/>
    <Box position={[0,.55,.6]} size={[4.7,.16,.7]} color="#4b606d"/>
    <Box position={[-2.1,.28,.6]} size={[.12,.48,.5]} color="#778998"/>
    <Box position={[2.1,.28,.6]} size={[.12,.48,.5]} color="#778998"/>
    <Box position={[0,1.75,1.05]} size={[2.1,.22,.08]} color="#5ee0d3" glow={.7}/>
    <pointLight position={[0,2.2,0]} color="#d9f9ff" intensity={4} distance={6}/>
  </group>;
}

/** Each visible signal uses exactly the same phase function as traffic AI. */
function SignalLamp({ x, z, axis, rotation = 0 }:{
  x:number;z:number;axis:TrafficAxis;rotation?:number;
}) {
  const red = useRef<THREE.MeshStandardMaterial>(null);
  const amber = useRef<THREE.MeshStandardMaterial>(null);
  const green = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    const aspect = signalAspect(state.clock.elapsedTime, axis);
    if(red.current) red.current.emissiveIntensity=aspect==="RED"?2.6:.08;
    if(amber.current) amber.current.emissiveIntensity=aspect==="AMBER"?2.2:.08;
    if(green.current) green.current.emissiveIntensity=aspect==="GREEN"?2.3:.08;
  });
  return <group position={[x,0,z]} rotation={[0,rotation,0]}>
    <mesh position={[0,2.35,0]} castShadow>
      <cylinderGeometry args={[.075,.09,4.7,8]}/>
      <meshStandardMaterial color="#525c63" metalness={.67} roughness={.38}/>
    </mesh>
    <Box position={[0,4.22,-.12]} size={[.66,1.55,.42]} color="#202b32"/>
    {[
      { y:4.66, color:"#f53a41", ref:red },
      { y:4.22, color:"#f5bf43", ref:amber },
      { y:3.78, color:"#49ee9c", ref:green },
    ].map((lamp) => (
      <mesh key={lamp.y} position={[0,lamp.y,-.35]}>
        <sphereGeometry args={[.18,12,10]}/>
        <meshStandardMaterial ref={lamp.ref} color="#20252b" emissive={lamp.color} emissiveIntensity={.08} roughness={.3}/>
      </mesh>
    ))}
  </group>;
}

/** Paved, illuminated access paths through the gaps between skyline buildings. */
function PropertyApproaches() {
  return <group>
    {WALKABLE_PROPERTIES.map((p)=>(
      <group key={p.id}>
        <mesh position={[p.x,.028,77]} rotation={[-Math.PI/2,0,0]} receiveShadow>
          <planeGeometry args={[2.1,40]}/>
          <meshStandardMaterial color="#b1a99a" roughness={.95}/>
        </mesh>
        {[75,86,92].map((z)=>(
          <group key={z}>
            {[-1,1].map((side)=>(
              <group key={side} position={[p.x+side*1.65,0,z]}>
                <Box position={[0,.44,0]} size={[.13,.88,.13]} color="#667683"/>
                <Box position={[0,.93,0]} size={[.21,.15,.21]} color={p.accent} glow={.8}/>
              </group>
            ))}
          </group>
        ))}
      </group>
    ))}
  </group>;
}

export function StreetLife() {
  return <group>
    <PropertyApproaches />
    {STOPS.map((stop,i)=><Shelter key={i} x={stop.x} z={stop.z}/>)}
    {/* Main and north junctions: paired opposing horizontal/vertical phases. */}
    {[-1,1].map((side)=>(
      <group key={side}>
        {[10.8,59].map((z)=>(
          <group key={z}>
            <SignalLamp x={side*46.8} z={z} axis="horizontal" rotation={side*Math.PI/2}/>
            <SignalLamp x={side*59.5} z={z-3} axis="vertical" rotation={side===1?Math.PI:0}/>
          </group>
        ))}
      </group>
    ))}
  </group>;
}
