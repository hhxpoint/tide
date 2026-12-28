const { app } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const qa = process.env.ORCA_BACKGROUND_LAUNCH === '1' && process.env.TIDE_QA_DIR
const profile = qa ? path.resolve(qa) : path.join(app.getPath('appData'), 'Tide')
fs.mkdirSync(profile,{recursive:true})
if(qa){
  const qaHome=path.join(profile,'home')
  fs.mkdirSync(qaHome,{recursive:true})
  app.setPath('home',qaHome)
  process.env.HOME=process.env.USERPROFILE=qaHome
}
app.setName('Tide')
app.setPath('userData',profile)
app.setPath('sessionData',profile)
app.commandLine.appendSwitch('user-data-dir',profile)
app.setAppUserModelId('io.hhxpoint.tide')
process.env.ORCA_TELEMETRY_DISABLED='1'
process.env.ORCA_DIAGNOSTICS_DISABLED='1'
process.env.ORCA_USER_DATA_PATH=profile
const { ipcMain, BrowserWindow, globalShortcut,clipboard }=require('electron')
const {fileURLToPath}=require('node:url')
const {Engine}=require('./engine.cjs')
const dive=new Engine(path.join(process.resourcesPath,'dive'),path.join(profile,'Dive'))
const owners=new WeakSet()
const stopKey='Control+Alt+Escape'
let ownsShortcut=false
function isWorkspace(wc){
  try{
    if(wc.isDestroyed()||!BrowserWindow.fromWebContents(wc)||wc.getType()!=='window')return false
    const target=path.normalize(fileURLToPath(wc.getURL())).toLowerCase()
    return ['app.asar','app.asar.unpacked'].some(dir=>target===path.join(process.resourcesPath,dir,'out','renderer','index.html').toLowerCase())
  }catch{return false}
}
function releaseKey(){if(ownsShortcut){globalShortcut.unregister(stopKey);ownsShortcut=false}}
function forget(wc){dive.detach(wc)}
function ready(wc){
  if(owners.has(wc))return
  owners.add(wc)
  BrowserWindow.fromWebContents(wc)?.on('hide',()=>forget(wc))
  wc.once('destroyed',()=>forget(wc))
  wc.on('render-process-gone',()=>forget(wc))
  wc.on('did-start-navigation',(_e,details,inPlace,main)=>{
    if(typeof details==='object'?details.isMainFrame&&!details.isSameDocument:main&&!inPlace)forget(wc)
  })
}
dive.on('event',(wc,message)=>{
  if(message.type==='released')releaseKey()
  if(isWorkspace(wc))wc.send('tide:event',message)
  else forget(wc)
})
let qaEnded=false
function report(ok,code){
  if(!qa||qaEnded)return
  qaEnded=true
  const result={ok,code,version:app.getVersion(),name:app.getName(),isolated:path.resolve(app.getPath('userData'))===profile,hidden:BrowserWindow.getAllWindows().every(w=>!w.isVisible())}
  result.ok=ok&&result.isolated&&result.hidden&&result.name==='Tide'&&result.version==='0.3.0'
  fs.writeFileSync(path.join(profile,'Tide-smoke.json'),JSON.stringify(result))
  setTimeout(()=>app.exit(result.ok?0:1),300)
}
if(qa&&process.env.TIDE_SELF_CHECK==='1')setTimeout(()=>report(false,'timeout'),150000).unref()
ipcMain.handle('tide:request',async(event,r)=>{
  const wc=event.sender
  if(!r||event.senderFrame!==wc.mainFrame||!isWorkspace(wc))return {error:'只能在 Tide 主工作区打开。'}
  ready(wc)
  try{
    switch(r.action){
      case 'status':return {...dive.status(),check:!!qa&&process.env.TIDE_SELF_CHECK==='1'}
      case 'start':{
        if(qa&&r.mode!=='demo')return {error:'测试环境只允许运行离线演练。'}
        if(dive.current||dive.recognizer)return {error:'引擎正在使用中。'}
        if(r.mode==='act'){
          ownsShortcut=globalShortcut.register(stopKey,()=>dive.stop(wc))
          if(!ownsShortcut)return {error:'无法注册紧急停止键 Ctrl+Alt+Esc。为安全起见，未执行。'}
        }
        try{return {task:dive.start(wc,r)}}catch(err){releaseKey();throw err}
      }
      case 'pause':case 'resume':case 'answer':case 'stop':dive.control(wc,r);return {ok:true}
      case 'detach':forget(wc);return {ok:true}
      case 'dictate':if(!qa)return {text:await dive.dictate(wc,r.pcm)};break
      case 'copy':if(!qa&&typeof r.text==='string'&&r.text.length<=48000){clipboard.writeText(r.text);return {ok:true}};break
      case 'smoke':if(qa&&process.env.TIDE_SELF_CHECK==='1'){report(r.ok===true&&dive.current===null,r.ok?'desktop-and-bridge':'renderer');return {ok:true}};break
    }
    return {error:'当前操作不可用。'}
  }catch(e){return {error:String(e.message||'操作失败。').slice(0,300)}}
})
app.on('before-quit',()=>{
  if(dive.current)dive.detach(dive.current.owner)
  if(dive.recognizer)dive.detach(dive.recognizer.owner)
  releaseKey()
})
