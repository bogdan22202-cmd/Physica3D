// Многие телефоны дают шейдеру пикселей только 16 текстур. Лишняя текстура не собирается только там: на ПК ошибки не видно.
import assert from 'node:assert/strict';
import * as X from '../js/shaders.js';
import {SHARD_F} from '../js/winter-view.js';
import * as C from '../js/cave-view.js';
const LIMIT=16,seen=[];
for(const [name,src] of Object.entries({...X,SHARD_F,CAVE_WALL_F:C.WALL_F(X),CAVE_PROP_F:C.PROP_F(X),CAVE_POOL_F:C.POOL_F(X)})){
  if(typeof src!=='string'||!name.endsWith('_F'))continue;
  const text=src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g,''),names=new Set();
  for(const [,list] of text.matchAll(/uniform\s+(?:(?:high|medium|low)p\s+)?\w*sampler\w+\s+([^;]+);/g))for(const n of list.split(','))names.add(n.trim());
  const used=[...names].filter(n=>text.match(new RegExp('\\b'+n+'\\b','g')).length>1);
  assert(used.length<=LIMIT,`${name}: ${used.length} текстур, телефон даёт ${LIMIT}: ${used.join(', ')}`);
  seen.push([name,used.length]);
}
assert(seen.length>8);
console.log('OK: текстур в шейдерах',seen.sort((a,b)=>b[1]-a[1]).slice(0,4).map(a=>a.join(' ')).join(', '));
