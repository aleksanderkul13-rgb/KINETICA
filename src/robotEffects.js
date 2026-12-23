import * as T from 'three';

// Scuffed enamel, exposed metal and fractures in link-local space. Each
// piece keeps its own wear level as it rotates or separates from the frame.
function coat(material){
  const wear={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.wear=wear;
    shader.vertexShader='varying vec3 steelPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nsteelPosition=position;');
    shader.fragmentShader='varying vec3 steelPosition; uniform float wear;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      if(wear>0.001){
        vec3 p=steelPosition;
        vec2 uv=vec2(p.x+p.z*.89,p.y+p.x*.2);
        float n=sin(uv.x*142.+sin(uv.y*63.))*sin(uv.y*118.);
        float rough=fract(sin(dot(floor(uv*380.),vec2(12.9898,78.233)))*43758.54);
        float chip=sin(uv.x*29.+sin(uv.y*41.))+n*.58+rough*.5;
        float crack=abs(sin(uv.x*33.+uv.y*13.+n*.23+sin(uv.y*94.)*.14));
        float bare=smoothstep(1.95-wear*1.7,2.1-wear*1.7,chip);
        float split=(1.-smoothstep(.01,.02+.12*wear,crack))*smoothstep(.25,.55,wear);
        diffuseColor.rgb=mix(diffuseColor.rgb*(1.-wear*.53),vec3(.039,.052,.061)+.12*rough,bare);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.01,.006,.003),split);
      }`);
  };
  return wear;
}
export function createEffects(root,parts){
  const count=140,buffer=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(count*6),3);
  const color=new T.BufferAttribute(new Float32Array(count*6),3);
  buffer.setAttribute('position',pos);buffer.setAttribute('color',color);
  const material=new T.LineBasicMaterial({vertexColors:true,depthWrite:false,toneMapped:false});
  const cloud=new T.LineSegments(buffer,material);
  const tail=new T.Vector3();
  cloud.frustumCulled=false;cloud.raycast=()=>{};
  const particles=[];
  function emit(p,oil){
    if(particles.length>=count)return;
    const random=()=>Math.random()-.5;
    const v=new T.Vector3(random(),random()+.21,random()).multiplyScalar(oil?1.5:9);
    v.addScaledVector(p.velocity,.32);
    particles.push({origin:(oil?p.point:p.origin).clone(),v,life:.17+Math.random()*.32,oil});
  }
  function burst(p,broken){
    for(let i=0;i<(broken?42:9);i++)emit(p,false);
  }
  function step(dt,pressurised){
    if(pressurised)for(const p of parts)if(!p.loose&&p.health.leak>0&&Math.random()<p.health.leak*dt*14)emit(p,true);
    let i=0;
    for(const a of particles){
      a.life-=dt;if(a.life<=0)continue;
      a.v.y-=9.81*dt;a.origin.addScaledVector(a.v,dt);
      if(a.origin.y<.01){
        if(a.oil||a.bounced)continue;
        a.origin.y=.01;a.v.y*=-.42;a.bounced=true;
      }
      a.origin.toArray(pos.array,i*6);
      tail.copy(a.origin).addScaledVector(a.v,-Math.min(.024,a.life*.09)).toArray(pos.array,i*6+3);
      if(a.oil)color.setXYZ(i*2,.025,.061,.054).setXYZ(i*2+1,.12,.17,.15);
      else color.setXYZ(i*2,1,Math.min(.94,a.life*2.7),.12).setXYZ(i*2+1,.55,.048,.008);
      particles[i++]=a;
    }
    particles.length=i;
    buffer.setDrawRange(0,i*2);
    if(i){
      if(!cloud.parent)root.parent?.add(cloud);
      pos.needsUpdate=color.needsUpdate=true;
    }else cloud.removeFromParent();
  }
  function update(){
    for(const p of parts){
      if(!p.paint)continue;
      p.scuff??=coat(p.paint);
      const h=p.health;
      p.scuff.value=Math.max(h.wear,h.strain,p.loose?.4:0);
      p.paint.emissive.setRGB(Math.max(0,(h.temp-75)/160),0,0);
    }
  }
  function clear(){particles.length=0;cloud.removeFromParent()}
  function dispose(){clear();buffer.dispose();material.dispose()}
  return {burst,step,update,clear,dispose};
}
