import {Vector3 as V,Quaternion as Q,Euler,MathUtils} from 'three';

const {smoothstep}=MathUtils;
const UP=new V(0,1,0);
const euler=new Euler();
const angles=(x,y=0,z=0)=>new Q().setFromEuler(euler.set(x,y,z,'YXZ'));

// These are joint motor set points. The caller limits the effort and feeds
// back the solved contacts, including a failed post or a slipping palm.
export function recoveryPlan({legs,main,chest,head}){
  let route,post;
  function choose(belly,side,fall,grips,feetReady,up){
    // Give the final orientation priority over the direction of the shove.
    // If both shoulders are level, use the arm that caught the first impact.
    const lower=Math.abs(side)>.42?-Math.sign(side):fall.lower;
    const planted=legs.find(l=>l.support&&l.grip>.52);
    post=lower||(planted?-planted.s:side<0?1:-1);
    if(grips)route='grip';
    else if(fall.vertical&&feetReady&&up>.72)route='feet';
    else if(belly>.72)route='prone';
    else if(lower)route='side';
    else if(belly<-.26)route='back';
    else route='prone';
    return {route,leading:route==='side'||route==='back'?-post:side<0?1:-1};
  }

  // Put the chest between the palms after a forward fall. From the back,
  // curl to sitting with heels ahead and one hand behind the hip. From the
  // side, turn towards the loaded arm while swinging the top knee across.
  function gather(yaw,progress){
    const frame=new Q().setFromAxisAngle(UP,yaw);
    const side=route==='side',back=route==='back';
    const pivot=post*smoothstep(progress,.1,.95);
    const hip=side?angles(-.24,-pivot*.41,-post*.4):
      back?angles(-.57,-pivot*.17,-pivot*.13):angles(.72);
    main.local.copy(frame).multiply(hip);
    chest.local.copy(side?angles(.46,pivot*.46,-post*.24):
      back?angles(.67,pivot*.33,-pivot*.08):angles(.53));
    head.local.copy(side?angles(-.2,-pivot*.4,post*.35):
      back?angles(.23,-pivot*.24,pivot*.18):angles(-.48));
    for(const l of legs){
      const lower=l.s===post;
      if(back){
        const flex=lower?1.32:2.08;
        l.thigh.local.copy(angles(-1.04-flex*.5,l.s*.17,l.s*.15));
        l.shin.local.copy(angles(flex));
        l.foot.local.copy(angles(.47));
      }else if(side){
        l.thigh.local.copy(lower?angles(-.91,.54*post,.32*post):angles(-2.01,-.28*post,-.29*post));
        l.shin.local.copy(angles(lower?2.16:1.75));
        l.foot.local.copy(angles(lower?-.48:.29));
      }else{
        l.thigh.local.copy(angles(-.86,.13*l.s,.16*l.s));
        l.shin.local.copy(angles(1.97));
        l.foot.local.copy(angles(-.81));
      }
      // The unweighted arm reaches forward as a counterweight. The hands
      // controller overrides only the arms that actually need an anchor.
      l.upper.local.copy(angles(-.95,post*.22,l.s*.29));
      l.fore.local.copy(angles(-.72));
    }
  }
  return {choose,gather,get post(){return post}};
}
