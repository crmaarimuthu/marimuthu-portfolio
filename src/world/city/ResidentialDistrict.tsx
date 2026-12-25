"use client";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PlayerTransform } from "@/player/playerMovement";
import type { CollisionWall } from "@/world/office/collision";

const X = 24, Z = 100;
const doorWall: CollisionWall = {id:"residence-door",active:true,bounds:{minX:X-1.5,maxX:X+1.5,minZ:Z-5.1,maxZ:Z-4.9}};
const walls: [string,number,number,number,number][] = [
 ["west",-6,0,.25,10],["east",6,0,.25,10],["back",0,5,12,.25],
 ["front-left",-3.75,-5,4.5,.25],["front-right",3.75,-5,4.5,.25],
 ["partition",0,2,.2,6],["sofa",-3,3,3,1],["table",-3,0,1.5,1],
 ["bed",3,3,2.5,3]
];
export function residentialWalls(): CollisionWall[] {
 return [...walls.map(([id,x,z,w,d])=>({id:"residence-"+id,active:true,bounds:{minX:X+x-w/2,maxX:X+x+w/2,minZ:Z+z-d/2,maxZ:Z+z+d/2}})),doorWall];
}
function Block({p,s,color,metal=0}:{p:[number,number,number];s:[number,number,number];color:string;metal?:number}){
 return <mesh position={p} castShadow receiveShadow><boxGeometry args={s}/><meshStandardMaterial color={color} roughness={.72} metalness={metal}/></mesh>;
}
export function ResidentialDistrict({getPlayerTransform}:{getPlayerTransform:()=>PlayerTransform}){
 const left=useRef<THREE.Group>(null),right=useRef<THREE.Group>(null);
 useFrame((_,dt)=>{
  const p=getPlayerTransform();
  const open=Math.hypot(p.x-X,p.z-(Z-5))<3.5;
  const target=open?2.2:.75;
  const alpha=1-Math.exp(-7*Math.min(dt,.05));
  if(left.current)left.current.position.x+=(-target-left.current.position.x)*alpha;
  if(right.current)right.current.position.x+=(target-right.current.position.x)*alpha;
  doorWall.active = !open || (right.current?.position.x ?? 0) < 1.65;
 });
 return <group position={[X,0,Z]}>
  <Block p={[0,-.04,0]} s={[12,.08,10]} color="#b8a48b"/>
  {walls.slice(0,6).map(([id,x,z,w,d])=><Block key={id} p={[x,1.6,z]} s={[w,3.2,d]} color="#d9d4c8"/>)}
  <Block p={[0,3.35,4.5]} s={[12.5,.3,1.5]} color="#39434b"/>
  <Block p={[-5.7,3.35,0]} s={[1.1,.3,10.5]} color="#39434b"/>
  <Block p={[5.7,3.35,0]} s={[1.1,.3,10.5]} color="#39434b"/>
  <Block p={[0,2.85,-5]} s={[3,.6,.3]} color="#39434b"/>
  <group ref={left} position={[-.75,0,-5]}><Block p={[0,1.25,0]} s={[1.5,2.5,.08]} color="#7d9ca9" metal={.35}/></group>
  <group ref={right} position={[.75,0,-5]}><Block p={[0,1.25,0]} s={[1.5,2.5,.08]} color="#7d9ca9" metal={.35}/></group>
  <Block p={[-3,.45,3]} s={[3,.9,1]} color="#536b70"/>
  <Block p={[-3,1,3.4]} s={[3,.7,.25]} color="#536b70"/>
  <Block p={[-3,.45,0]} s={[1.5,.9,1]} color="#72513b"/>
  <Block p={[3,.35,3]} s={[2.5,.7,3]} color="#ded8ce"/>
  <Block p={[3,.75,3.9]} s={[2.2,.2,.7]} color="#f4f1e9"/>
  <Block p={[3,.75,2.5]} s={[2.4,.15,1.8]} color="#45667a"/>
  <pointLight position={[-3,2.8,0]} intensity={20} distance={8} color="#ffe4bd"/>
  <pointLight position={[3,2.8,0]} intensity={18} distance={8} color="#fff0d8"/>
 </group>;
}
