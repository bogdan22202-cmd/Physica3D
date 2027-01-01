import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync('js/main.js','utf8');
const events={},buttons={},calls=[],S={walk:true,ready:true,tool:0},ctx={
 S,catalog:{open:false},life:{dead:false},winterMode:true,keys:new Set(),HANDS:['hands','axe','dig','pick','wall','rod','snow'],
 addEventListener:(k,f)=>events[k]=f,
 $:id=>buttons[id]??={hidden:true,classList:{contains:()=>false,toggle(){}},addEventListener:(k,f)=>events[id+k]=f,blur(){}},
 games:{toggle:()=>calls.push("G")},setTool:t=>calls.push("tool"+t),editor:()=>{},selectHand:k=>calls.push(k),take:()=>calls.push("E"),pack:x=>ctx.$('pack').hidden=!x,document:{exitPointerLock(){}},cancelHydro(){},use(){},fpsUI(){},menuPage(){},otherUI(){},setWalk(){},setSize(){},stopHand(){},resetInput(){},ptr:new Map(),me:{},joy:null
};
const key=k=>events.keydown({target:{matches:()=>false},code:k,preventDefault(){}});
vm.createContext(ctx);
const line=p=>src.split('\n').find(x=>x.startsWith(p));
for(const s of [line('const handActive ='),src.slice(src.indexOf("addEventListener('keydown', (e) =>"),src.indexOf("addEventListener('keyup'")),line("$('menuB').addEventListener")])vm.runInContext(s,ctx);
let failed=0,n=0;
function expect(name,value){n++;if(!value){failed++;console.log('FAIL',name,calls.join(' '))}calls.length=0;}
for(const w of [false,true]){
 ctx.winterMode=w;
 for(const state of ['walk','ride','dive']){
 S.ride=state==='ride';S.dive=state==='dive';
 for(let i=1;i<=8;i++)key('Digit'+i);
 expect('survival '+state+' winter='+w,calls.join()===(state==='walk'?ctx.HANDS.slice(0,w?7:6).join():''));
 }}
S.ride=S.dive=false;
ctx.$('pack').hidden=false;key('KeyE');key('KeyG');expect('pack',!calls.length);
events.menuBclick();expect('panels',ctx.$('pack').hidden&&!ctx.$('menu').hidden);
key('KeyG');key('Digit1');expect('menu',!calls.length);
ctx.$('menu').hidden=ctx.$('pack').hidden=true;ctx.life=null;S.walk=false;
for(let i=1;i<=8;i++)key('Digit'+i);
expect('creative',calls.join()==='tool1,tool2,tool3,tool4,tool5,tool6,tool7,tool8');
console.log(n,failed);process.exitCode=!!failed?1:0;
