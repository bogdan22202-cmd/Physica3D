import assert from 'node:assert/strict';
import {fractureCells,paintFracture,COLS,ROWS,TILE,pattern,rim,MAX_VERTICES} from '../js/ice.js';
import {Winter} from '../js/winter.js';

const atlas=new Uint8Array(COLS*ROWS*TILE*TILE*4),seen=new Set();
let tested=0;
for(let seed=0;seed<32;seed++){
  const s={x:seed+.125,z:7.312,r:1.35,damage:1,seed:(Math.imul(seed,927103)+4257)>>>0};
  const {c,b}=pattern(s);
  paintFracture(atlas,seed,s);
  const w=new Winter();
  w.shatter(s,4,.12,0,0);
  const cells=fractureCells(s);
  assert.equal(cells.length,18);
  seen.add(JSON.stringify(cells[0].points));
  assert.equal(cells.length,w.pieces.length);
  const edges=new Map(),segments=[];
  const turn=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
  let sum=0,totalMass=0;
  for(const [i,cell] of cells.entries()){
    const p=w.pieces[i],points=cell.points;
    let area=0;
    for(const [j,l,m] of p.faces){
      const [x,y]=points[j],[u,v]=points[l],[X,Y]=points[m];
      const triangle=((u-x)*(Y-y)-(v-y)*(X-x))/2;
      assert(triangle>0);
      area+=triangle;
    }
    assert(Math.abs(area-cell.area)<1e-9);
    sum+=area;totalMass+=p.mass;
    for(const [j,[x,y]] of points.entries()){
      const [X,Y]=points[(j+1)%points.length];
      const [dx,dz]=p.shape[j];
      // Transform a shard back to world space, exactly as the mesh does.
      const px=p.x+p.r*(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw));
      const pz=p.z+p.r*(dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw));
      assert(Math.hypot(px-s.x-s.r*(x*c-y*b),pz-s.z-s.r*(x*b+y*c))<1e-10);
      const tx=Math.floor(128+TILE*(seed%COLS)+25*(x+X));
      const ty=Math.floor(128+TILE*Math.floor(seed/COLS)+25*(y+Y));
      // Bilinear footprint of the half-resolution line at the shared edge.
      const at=ty*TILE*COLS+tx;
      assert(Math.max(...[0,1,-1,TILE*COLS,-TILE*COLS].map(d=>atlas[4*(at+d)]))>50);
      const A=points[j],B=points[(j+1)%points.length];
      for(const [C,D] of segments){
        if(A===C||A===D||B===C||B===D)continue;
        assert(!(turn(A,B,C)*turn(A,B,D)<0&&turn(C,D,A)*turn(C,D,B)<0),'crossed cuts');
      }
      segments.push([A,B]);
      const key=[x,y,X,Y].join(),reverse=[X,Y,x,y].join();
      assert(!edges.has(key));
      if(!edges.delete(reverse))edges.set(key,[x,y,X,Y]);
      tested++;
    }
  }
  // Internal seams cancel. The remaining edges must exactly bound the hole.
  assert.equal(edges.size,96);
  let perimeterArea=0;
  for(const [x,y,X,Y] of edges.values()){
    const a=(x+X)/2,d=(y+Y)/2;
    assert(Math.abs(rim(s,a*c-d*b,a*b+d*c)-s.r*Math.hypot(a,d))<1e-9);
    perimeterArea+=(x*Y-X*y)/2;
  }
  assert(Math.abs(sum-perimeterArea)<1e-9);
  assert(Math.abs(totalMass-917*.12*s.r*s.r*perimeterArea)<1e-8);
  w.update(.05);
  assert(w.pieces.every(p=>p.y===4));
  w.update(.18);
  assert(w.pieces.some(p=>p.y<4)&&w.pieces.some(p=>p.y>4));
  for(let j=0;j<3;j++)w.shatter({...s,x:s.x+5*(j+1)},4,.12,0,0);
  assert(w.pieces.reduce((n,p)=>n+18*p.shape.length-12,0)<=MAX_VERTICES);
}
assert.equal(seen.size,32);
console.log('OK: 32 distinct networks,',tested,'directed edges, triangulation, area and mass.');
