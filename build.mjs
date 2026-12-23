import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
const txt=path=>readFile(path,'utf8');
import {effects,lines} from './src/soundList.js';
const names=[...Object.keys(effects),...Object.keys(lines).map(id=>'speech-'+id)];
const clips={};
for(const name of names)clips[name]=(await readFile('audio/'+name+'.mp3')).toString('base64');
const pack=await build({entryPoints:['src/game.js'],target:'es2022',platform:'browser',format:'iife',bundle:true,
  define:{__KINETICA_AUDIO__:JSON.stringify(clips)},write:false,minify:true,legalComments:'inline'});
const fonts=[];
for(const [family,alphabet,weight] of [['rajdhani','latin',700],['manrope','cyrillic',600],['manrope','latin',600],['manrope','cyrillic',800],['manrope','latin',800]]){
 const bytes=await readFile('node_modules/@fontsource/'+family+'/files/'+family+'-'+alphabet+'-'+weight+'-normal.woff2');
 fonts.push('@font-face{font-family:'+family+';font-weight:'+weight+';src:url(data:font/woff2;base64,'+bytes.toString('base64')+') format("woff2");'+(alphabet==='cyrillic'?'unicode-range:U+0400-052F;':'')+'}');
}
const licenses=await Promise.all(['three/LICENSE','@fontsource/manrope/LICENSE','@fontsource/rajdhani/LICENSE','playwright-core/LICENSE'].map(path=>txt('node_modules/'+path)));
const apache=licenses[3].slice(0,licenses[3].indexOf('END OF TERMS AND CONDITIONS')+27);
const notices=['Three.js',licenses[0],'Manrope',licenses[1],'Rajdhani',licenses[2],'Rapier 3D · Dimforge · https://rapier.rs/ · Apache-2.0',apache].join('\n');
const html=(await txt('src/shell.html')).replace('/*STYLES*/',fonts.join('')+await txt('src/hud.css'))
  .replace('/*GAME*/',()=>pack.outputFiles[0].text.replaceAll(/<\/script/gi,'<\\/script'))
  .replace('LICENSES',()=>notices.replaceAll('&','&amp;').replaceAll('<','&lt;'));
await writeFile('KINETICA.html',html);
console.log('KINETICA.html — '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB');
