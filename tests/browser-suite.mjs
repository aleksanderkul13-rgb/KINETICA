import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// npm appends arguments to the last command of a shell chain. Forward
// scenario and recording options to the runner that actually consumes them.
const args=process.argv.slice(2);
const scripts=['browser','field-ui','stages-ui','touch','base-ui','recovery-ui','controls-ui'];
const root=fileURLToPath(new URL('../',import.meta.url));
if(!existsSync(new URL('../KINETICA.html',import.meta.url)))throw Error('Сначала соберите игру командой npm run build');
for(const name of args.length?['browser']:scripts){
  const file=fileURLToPath(new URL('./'+name+'.mjs',import.meta.url));
  console.log('▶ tests/'+name+'.mjs',...args);
  const run=spawnSync(process.execPath,[file,...args],{cwd:root,stdio:'inherit',windowsHide:true});
  if(run.error)throw run.error;
  if(run.status!==0){process.exitCode=run.status||1;break}
}
