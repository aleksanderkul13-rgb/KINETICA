import {chromium} from 'playwright-core';
import {existsSync, mkdirSync} from 'node:fs';
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
 const page=await browser.newPage({viewport:{width:1536,height:864}});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
 page.on('console',m=>{if(['warning','error','log'].includes(m.type()))console.log(m.text().slice(0,320))});
 console.log('WebGL2',await page.evaluate(()=>{let gl=document.createElement('canvas').getContext('webgl2');return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}));
 if(existsSync('KINETICA.html')){
   mkdirSync('checks',{recursive:true});
   const url=new URL('../KINETICA.html',import.meta.url).href;
   await page.goto(url+'?check=1');
   await page.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
   await page.waitForTimeout(1000);
   await page.screenshot({path:'checks/start.jpg',quality:92});
   console.log(await page.evaluate(()=>{let {fps,draws,tris,state,tilt}=window.lab.report();return {fps,draws,tris,state,tilt}}));
   const demoOnly=process.argv.includes('--demo-only');
   const labOnly=process.argv.includes('--damage-only');
   const dynamicsOnly=process.argv.includes('--dynamics-only');
   const guardOnly=process.argv.includes('--guard-only');
   const mindOnly=process.argv.includes('--mind-only');
   const inventionOnly=process.argv.includes('--invention-only');
   const all=!demoOnly&&!labOnly&&!dynamicsOnly&&!guardOnly&&!mindOnly&&!inventionOnly;
   if (all&&existsSync('tests/playthrough.mjs'))await (await import('./playthrough.mjs')).default(page);
   if(all||labOnly){
     await page.goto(url+'?check=1&damage=1');
     await page.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
     await (await import('./damage-ui.mjs')).default(page);
   }
   if(all||dynamicsOnly){
     await page.goto(url+'?check=1&physics=1');
     await page.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
     await (await import('./dynamics-ui.mjs')).default(page);
   }
   if(all||guardOnly){
     await page.goto(url+'?check=1&guard=1');
     await page.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
     await (await import('./guard-ui.mjs')).default(page);
   }
   if(all||mindOnly){
     await page.goto(url+'?check=1&mind=1');
     await page.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
     await (await import('./mind-ui.mjs')).default(page);
   }
   if(all||inventionOnly){
     await page.goto(url+'?check=1&invent=1');
     await page.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
     await (await import('./invention-ui.mjs')).default(page);
   }
   if(demoOnly)await page.setViewportSize({width:1280,height:720});
   const falls=process.argv.includes('--falls')||process.argv.includes('--stunt');
   if(process.argv.includes('--demo')||process.argv.includes('--hands')||process.argv.includes('--damage-video')||
      process.argv.includes('--physics-video')||process.argv.includes('--guard-video')||
      process.argv.includes('--dodge-video')||falls||demoOnly){
     await page.goto(url+'?check=1&demo=1');
     await page.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
     await (await import('./demo.mjs')).default(page,process.argv.includes('--hands'),falls);
   }
   await page.setViewportSize({width:1920,height:1080});
   await page.goto(url);
   await page.waitForSelector('#boot',{state:'hidden',timeout:15000});
   await page.mouse.click(100,300,{button:'right'});
   await page.locator('#push').click();
   await page.waitForTimeout(1100);
   console.log('Offline file 1920×1080',await page.locator('#fps').textContent());
   if(await page.evaluate(()=>performance.getEntriesByType('resource').some(entry=>/^https?:/.test(entry.name))))throw Error('Network requested');
   if(errors.length)throw Error(errors.join('\n'));
 }
} finally{setTimeout(()=>process.exit(process.exitCode||0),1500);await browser.close()}
