// Offline protocol replay. No child process, model, microphone or desktop access.
const { PassThrough }=require('node:stream')
const { EventEmitter }=require('node:events')
const assert=require('node:assert/strict')
const { Engine }=require('./engine.cjs')
let launches=0
function replay(){
  const abort=++launches===2
  const child=new EventEmitter(), stream=new PassThrough()
  child.stdin=stream;child.stdout=new PassThrough()
  let task,stage=0,closed=false
  const write=event=>{
    if(closed)return
    const bytes=Buffer.from(JSON.stringify({dir:'event',task,...event})+'\n')
    child.stdout.write(bytes.subarray(0,13));child.stdout.write(bytes.subarray(13))
  }
  stream.on('data',line=>setImmediate(()=>{
    const cmd=JSON.parse(line.toString());assert.equal(cmd.dir,'command')
    if(!task)task=cmd.task
    assert.equal(task,cmd.task)
    switch(cmd.type){
      case 'start':
        assert.equal(cmd.mode,'act');write({type:'done',task:'stale'});write({type:'thinking'})
        write({type:'step',n:1,title:'读取窗口'});if(abort)write({type:'confirm',id:'c1',question:'Opening the File menu?'});break
      case 'pause':write({type:'paused',resumable:true});break
      case 'resume':write({type:'resumed'});stage=1;write({type:'confirm',id:'c1',question:'Opening the File menu?'});break
      case 'stop':write({type:'stopped'});break
      case 'answer':
        assert.equal(cmd.allow,true);assert.equal(cmd.id,'c'+stage)
        write({type:'step',n:stage+1,title:stage===1?'Opening the File menu':'Clicking Export'})
        if(stage++===1)write({type:'confirm',id:'c2',question:'Clicking Export?'})
        else{write({type:'step',n:4,title:'Checking the saved file'});write({type:'done',steps:4,summary:'Finished all 4 steps'});write({type:'failed'})}
        break
      default:throw Error('Unexpected command')
    }
  }))
  child.kill=()=>{closed=true;child.emit('close',0)}
  stream.on('end',()=>setImmediate(child.kill))
  return child
}
Engine.prototype.launch=replay
console.log('In-memory replay (no external process)')
require('./verify.cjs')
