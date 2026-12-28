'use strict'
const {spawn}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const {join}=require('node:path')
const {existsSync}=require('node:fs')
const {EventEmitter}=require('node:events')
const providers = Object.freeze({ollama:null,lmstudio:null,openrouter:'OPENROUTER_API_KEY',openai:'OPENAI_API_KEY',anthropic:'ANTHROPIC_API_KEY',deepseek:'DEEPSEEK_API_KEY'})
const voiceDir='sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-int8-2026-06-05'
const oneLine = (v,limit) => typeof v==='string' && v.length<=limit && !/[\x00-\x1f\x7f]/.test(v) ? v.trim() : ''
const fail=message=>{throw new Error(message)}
const endStates=new Set(['failed','done','stopped'])
function options(root,home,request) {
  const env={}
  for(const key of ['SYSTEMROOT','WINDIR','USERPROFILE','LOCALAPPDATA','APPDATA','PROGRAMDATA','PROGRAMFILES','PROGRAMFILES(X86)','COMMONPROGRAMFILES','PUBLIC','COMSPEC','PATHEXT','TEMP','TMP','SYSTEMDRIVE','HOMEDRIVE','HOMEPATH','USERNAME','OS','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS']){
    if(process.env[key])env[key]=process.env[key]
  }
  Object.assign(env,{PATH:[join(root,'runtime'),join(root,'runtime','DLLs'),join(env.SYSTEMROOT||'C:\\Windows','System32'),env.SYSTEMROOT].join(';'),
    OPENSKYDIVE_HOME:home,OPENSKYDIVE_RUN_LOGS:'off',OPENSKYDIVE_INSTANT:'0',OPENSKYDIVE_PAUSE_ON_INPUT:'1',OPENSKYDIVE_AGENT:'jiuwen',PYTHONUTF8:'1'})
  const args=['-s','-B','-u','-X','utf8']
  if(request.mode==='voice'){
    args.push('tide_dictate.py')
    if(process.env.OPENSKYDIVE_VOICE_MODEL)env.OPENSKYDIVE_VOICE_MODEL=process.env.OPENSKYDIVE_VOICE_MODEL
  }else{
    args.push('-m','openskydive_bridge','--confirm-all')
    if(request.mode==='demo')args.push('--fake','--step-delay','0.55')
    else {
      const {provider,mode,consent}=request, model=oneLine(request.model,150),target=oneLine(request.target,110)
      if(!['dry','act'].includes(mode)||consent!==true) fail('请先确认本次任务的范围与数据去向。')
      if(!Object.hasOwn(providers,provider)||!model||!target||target.startsWith('-'))fail('请填写模型与一个目标应用。')
      const key=providers[provider]
      if(key&&!process.env[key]?.trim())fail(`未配置 ${key}。配置后请重启 Tide，或选择本机服务。`)
      if(key)env[key]=process.env[key]
      env.OPENSKYDIVE_PROVIDER=provider;env.OPENSKYDIVE_MODEL=model
      args.push('--private-app',target)
    }
  }
  return {args,env}
}
class Engine extends EventEmitter {
  current=null
  constructor(root,home){super();this.root=root;this.home=home;this.exe=join(root,'runtime','python.exe')}
  status(){
    const vd=process.env.OPENSKYDIVE_VOICE_MODEL || join(process.env.USERPROFILE||'','.cache','openskydive','voice',voiceDir)
    return {engine:existsSync(this.exe)&&existsSync(join(this.root,'openskydive_bridge','__main__.py')),voice:existsSync(join(vd,'tokens.txt')),inUse:!!this.current}
  }
  launch(r){
    const {args,env}=options(this.root,this.home,r)
    const child=spawn(this.exe,args,{env,cwd:this.root,windowsHide:true,shell:false,stdio:['pipe','pipe','ignore']})
    child.stdin.on('error',()=>{})
    return child
  }
  start(owner,r){
    if(this.current)fail('另一项任务正在运行或退出，请稍后再试。')
    if(!['demo','dry','act'].includes(r?.mode))fail('不支持的模式。')
    const demo=r.mode==='demo'
    const text=demo?'Export a sample file':typeof r.text==='string'?r.text.trim():''
    if(!text||text.length>3500||text.includes('\0'))fail('请输入 1–3500 字的任务。')
    const task=randomUUID(),child=this.launch(r),job={task,child,owner,paused:false,waiting:null,ended:false,stopping:false,seen:new Set(),mode:r.mode}
    this.current=job
    const send=(type,extra={})=>{
      if(!child.stdin.destroyed&&!child.stdin.writableEnded)child.stdin.write(JSON.stringify({dir:'command',type,task,...extra})+'\n')
    }
    const notify=event=>this.emit('event',owner,{...event,task})
    const finish=event=>{
      if(job.ended)return
      job.ended=true;job.waiting=null
      clearTimeout(job.startTimer);clearTimeout(job.deadline);clearTimeout(job.confirmTimer);clearTimeout(job.stopTimer)
      if(!child.stdin.destroyed)child.stdin.end()
      job.killTimer=setTimeout(()=>child.kill(),5000)
      notify(event)
    }
    const stop=(why='')=>{
      if(job.stopping||job.ended)return
      job.stopping=true;job.waiting=null;clearTimeout(job.confirmTimer)
      send('stop');notify({type:'stopping',reason:why})
      job.stopTimer=setTimeout(()=>finish({type:'stopped',reason:why||'已中断。请检查目标应用的实际状态。'}),3500)
    }
    Object.assign(job,{send,stop})
    job.deadline=setTimeout(()=>stop('任务达到 15 分钟上限。'),900000)
    job.startTimer=setTimeout(()=>stop('引擎启动超时。'),90000)
    const invalid=()=>stop('引擎消息异常，已停止。')
    let buffer=''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',chunk=>{
      buffer+=chunk
      if(buffer.length>2*1024*1024){buffer='';invalid();return}
      let i
      while((i=buffer.indexOf('\n'))!==-1){
        const line=buffer.slice(0,i);buffer=buffer.slice(i+1)
        if(!line.trim()||job.ended)continue
        let m
        try{m=JSON.parse(line)}catch{invalid();continue}
        if(m?.dir!=='event')continue
        if(m.type==='helper_ended'){finish({type:'failed',reason:'桌面引擎意外退出，请检查目标应用。'});continue}
        if(m.task!==task)continue
        clearTimeout(job.startTimer)
        if(endStates.has(m.type)){
          finish(job.stopping?{type:'stopped'}:{type:m.type,summary:String(m.summary||'').slice(0,6000),reason:String(m.reason||'').slice(0,1800),steps:m.steps});continue
        }
        if(job.stopping)continue
        if(m.type==='keys'&&m.active){send('keys_ready');continue}
        if(m.type==='hands'&&m.state==='busy'){send('hands_ready',{agreement:m.agreement,ok:false});stop('不支持持续占用鼠标。');continue}
        if(m.type==='confirm'){
          if(!oneLine(m.id,180)||job.waiting||job.seen.has(m.id)||job.seen.size>=120||m.preview||typeof m.question!=='string'||!m.question.trim()||m.question.length>5000){stop('无法完整显示该请求，已停止。');continue}
          job.waiting=m.id;job.seen.add(m.id)
          job.confirmTimer=setTimeout(()=>stop('确认已过期。'),90000)
          notify({type:m.type,id:m.id,question:m.question,code:m.say?.question?.values?.step?.code});continue
        }
        if(m.type==='paused')job.paused=true
        if(m.type==='resumed')job.paused=false
        if(['paused','resumed','thinking','step','guide'].includes(m.type))notify({type:m.type,n:m.n,title:String(m.title||'').slice(0,1100),reason:String(m.reason||'').slice(0,1100),code:m.say?.title?.code})
      }
    })
    child.once('error',()=>finish({type:'failed',reason:'无法启动内置引擎，请检查安装文件。'}))
    child.once('close',()=>{
      if(!job.ended)finish({type:job.stopping?'stopped':'failed',reason:'引擎连接已关闭。未自动重试。'})
      clearTimeout(job.killTimer)
      if(this.current===job){this.current=null;notify({type:'released'})}
    })
    send('start',{mode:demo?'act':r.mode,text,language:'zh-CN'})
    return task
  }
  control(owner,request){
    const j=this.current
    if(!j||j.ended||j.owner!==owner||request.task!==j.task)fail('该任务已结束或不属于当前窗口。')
    if(request.action==='stop'){j.stop();return}
    if(j.stopping)fail('任务正在停止。')
    if(request.action==='answer'&&j.waiting&&j.waiting===request.id&&typeof request.allow==='boolean'&&!j.paused){
      clearTimeout(j.confirmTimer);j.waiting=null;j.send('answer',{id:request.id,allow:request.allow});return
    }
    if((request.action==='pause'&&!j.paused)||(request.action==='resume'&&j.paused)){j.send(request.action);return}
    fail('操作已失效，请检查当前步骤。')
  }
  stop(owner){if(this.current?.owner===owner)this.current.stop()}
  async dictate(owner,pcm){
    if(this.current||this.recognizer)fail('引擎忙，请稍后再试。')
    if(!this.status().voice)fail('找不到本地中英语音模型。')
    if(!(pcm instanceof Uint8Array)||pcm.length<3200||pcm.length>960000||pcm.length%2)fail('录音长度应在 0.1 到 30 秒之间。')
    const child=this.launch({mode:'voice'})
    this.recognizer={owner,child}
    return new Promise((resolve,reject)=>{
      let text='';const timer=setTimeout(()=>child.kill(),55000)
      child.stdout.setEncoding('utf8');child.stdout.on('data',b=>{if(text.length<16000)text+=b;else child.kill()})
      child.once('error',()=>reject(Error('无法启动语音引擎。')))
      child.once('close',code=>{clearTimeout(timer);this.recognizer=null
        try{const result=JSON.parse(text);if(code!==0||typeof result.text!=='string')throw Error();resolve(result.text.slice(0,3500))}
        catch{reject(Error('本地识别未完成，请检查语音模型。'))}
      });child.stdin.end(pcm)
    })
  }
  detach(owner){this.stop(owner);if(this.recognizer?.owner===owner)this.recognizer.child.kill()}
}
module.exports={Engine,options}
