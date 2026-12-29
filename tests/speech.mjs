import assert from 'node:assert/strict';
import {lines} from '../src/soundList.js';
import {narration,speechEvent} from '../src/speech.js';

for(const [id,line] of Object.entries(lines)){
  assert.equal(speechEvent(line).clip,'speech-'+id);
  assert.equal(speechEvent(line+' 1,5 м.').clip,'speech-'+id);
}
assert.equal(speechEvent('По курсу балка!','collision').clip,'speech-dodge');
assert.equal(speechEvent('Беру деталь на весы.','weigh').clip,'speech-bolts');
assert.equal(speechEvent('Показание весов 35 кг.').clip,null);
const dir=narration();
const say=(cue,t,mode='normal',s=cue)=>dir.accept(s,speechEvent(s,cue),mode,t);
assert(say('comment',0));
assert(!say('comment',.1,'chatty','Слишком рано.'));
assert(say('result',.2));
assert(!say('comment',.4,'chatty','Важен результат.'));
assert(say('reply',.5));
assert(say('collision',.6));
for(const kind of ['reply','result','comment'])assert(!say(kind,1.8,'chatty'));
assert(say('reply',2.25));
assert(!say('comment',4));
assert(say('comment',6));
assert(!say('comment',8,'brief','Фоновое наблюдение.'));
assert(say('result',8.1,'brief'));
assert(say('fall',8.2,'brief'));
assert(!say('fall',8.4,'brief'));
dir.reset();
assert(say('fall',0));
console.log('Speech OK: recorded lines, event cues, priorities, cooldown, verbosity');
