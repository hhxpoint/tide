'use strict'
const {Engine,options}=require('./engine.cjs')
const assert=require('node:assert/strict')
const {resolve,join}=require('node:path')
const {tmpdir}=require('node:os')
const root=resolve(process.argv[2],'resources','dive'),home=join(tmpdir(),'tide-offline')
const bridge=new Engine(root,home)
assert(bridge.status().engine)
const owner={};let assertions=0
const real={mode:'act',provider:'ollama',text:'Read',model:'local',target:'Notepad',consent:true}
for(const variation of [{mode:'unexpected'},{target:''},{target:'--fake'},{provider:'constructor'},{provider:'arbitrary'},{consent:false},{model:'x\ny'}]){
  assert.throws(()=>options(root,home,{...real,...variation}));assertions++
}
const config=options(root,home,real)
assert.deepEqual(config.args.slice(-3),['--confirm-all','--private-app','Notepad'])
assert.equal(config.env.OPENSKYDIVE_PAUSE_ON_INPUT,'1')
assert(!Object.keys(config.env).some(k=>k.endsWith('_API_KEY')))
const demo=options(root,home,{mode:'demo',provider:'openai'})
assert(demo.args.includes('--fake'));assert(!Object.keys(demo.env).some(k=>k.endsWith('_API_KEY')))
console.log('Policy: '+assertions+' invalid configurations rejected; demo and local provider have no credentials')
async function run(abort){
 const start=Date.now();let task,terminal,confirms=0,steps=0,paused=false,resumed=false,denied=false
 const control=(action,opts={})=>bridge.control(owner,{task,action,...opts})
 return new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{bridge.stop(owner);reject(Error('Deadline'))},65000)
   const listen=(who,m)=>{
    try{
     assert.equal(who,owner);assert.equal(m.task,task)
     if(m.type==='step')steps++
     if(m.type==='step'&&m.n===1&&!abort) control('pause')
     if(m.type==='paused'){paused=true;control('resume')}
     if(m.type==='resumed')resumed=true
     if(m.type==='confirm'){
       confirms++;assert.throws(()=>bridge.control({},{task,action:'answer',id:m.id,allow:true}))
       assert.throws(()=>control('answer',{id:'expired',allow:true}))
       assert.throws(()=>bridge.control(owner,{task:'other',action:'stop'}))
       if(abort){bridge.detach(owner);return}
       control('answer',{id:m.id,allow:true});assert.throws(()=>control('answer',{id:m.id,allow:true}));denied=true
     }
     if(['failed','done','stopped'].includes(m.type))terminal=m.type
     if(m.type==='released'){
       clearTimeout(timeout);bridge.off('event',listen)
       console.log({terminal,steps,confirms,paused,resumed,elapsed:Date.now()-start});assert.equal(terminal,abort?'stopped':'done')
       if(!abort){assert.equal(steps,4);assert.equal(confirms,2);assert(denied&&paused&&resumed)}
       assert.equal(bridge.current,null);resolve()
     }
    }catch(e){clearTimeout(timeout);bridge.off('event',listen);bridge.stop(owner);reject(e)}
   }
   bridge.on('event',listen)
   try {task=bridge.start(owner,{mode:'demo'})}catch(e){clearTimeout(timeout);bridge.off('event',listen);reject(e);return}
   assert.throws(()=>bridge.start(owner,{mode:'demo'}))
 })
}
run(false).then(()=>run(true)).then(()=>console.log('PASS: pause/resume, scoped confirmations, replay refusal, owner disconnect and shutdown')).catch(e=>{console.error(e);process.exitCode=1})
