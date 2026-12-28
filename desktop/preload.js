;(()=>{
// This module is concatenated into the sandboxed preload, not a page script.
const {contextBridge,ipcRenderer}=require('electron')
if(window.top!==window||location.protocol!=='file:'||!/\/out\/renderer\/index\.html$/i.test(location.pathname))return
let workspace=null,host,root,mode='demo',current=null,result=null,paused=false,pending=null,recording=null,voiceBusy=false,initialized=false
const html=__TIDE_HTML__
const $=id=>root.getElementById(id)
const show=(id,visible)=>$(id).hidden=!visible
const feedback=(s='')=>{$('feedback').textContent=s}
const request=async r=>{const res=await ipcRenderer.invoke('tide:request',r);if(!res||res.error)throw Error(res?.error||'未收到引擎响应。');return res}
const error=e=>feedback(e.message||'无法完成操作。')
const visible=()=>!!host&&!host.hidden
const setOpen=open=>{
  host.hidden=!open
  document.documentElement.toggleAttribute('data-tide-open',open)
  window.dispatchEvent(new Event('tide-visibility'))
}
const snapshot=()=>{
  try{const w=workspace?.();return w&&typeof w.id==='string'?{id:w.id,label:String(w.label).slice(0,110),branch:String(w.branch).slice(0,180),remote:!!w.remote}:null}catch{return null}
}
contextBridge.exposeInMainWorld('tideWorkspace',{bind(fn){if(!workspace&&typeof fn==='function')workspace=fn}})
const label=w=>!w?'本机桌面':[w.label,w.branch].filter(Boolean).join('  /  ')
function context(w){
  $('project').textContent=label(w);$('project').title=label(w)
  $('badge').textContent=w?w.remote?'远程 · 仅本机验收':'工作区快照':'独立任务'
}
const names={demo:'离线演练',dry:'只读检查',act:'监督操作'}
const demoText={'step.demoRead':'读取示例窗口','step.demoMenu':'打开文件菜单','step.demoExport':'点击导出','step.demoCheck':'检查保存结果'}
const local=()=>['lmstudio','ollama'].includes($('provider').value)
function scope(){
  const p=$('provider').value
  $('where').textContent=local()?`连接本机 ${p==='ollama'?'localhost:11434':'localhost:1234'}。请先在本机加载支持工具的模型。`:`使用 ${p.toUpperCase()}_API_KEY 环境变量，不在 Tide 中填写密钥。`
  $('permission').textContent=`同意本次将任务与目标应用的可见内容交给${local()?'本机模型服务':'所选云服务（可能计费）'}。${mode==='act'?'每次点击或输入前先询问。':'不执行点击或输入。'}工作区快照仅用于本地回执。`
  $('consent').checked=false
}
function updateMode(next){
  if(current||recording||voiceBusy)return
  mode=next;feedback();scope()
  for(const tab of root.querySelectorAll('[data-mode]'))tab.setAttribute('aria-pressed',String(tab.dataset.mode===mode))
  const demo=mode==='demo'
  show('form',!demo);show('input',!demo);show('sample',demo);show('voice',!demo)
  $('hint').textContent=demo?'用模拟文件走完导出流程。不联网，不读取屏幕，也不会实际点击。':mode==='dry'?'通过 Dive 读取指定应用并生成检查结果。不向应用发送点击或按键。':'只允许指定应用。确认前请核对窗口和步骤，拒绝或停止不会撤销已完成的操作。'
  $('safety').textContent=mode==='act'?'紧急停止  Ctrl + Alt + Esc  ·  接管鼠标或键盘时暂停':'按需加载引擎 · 不自动派发'
  $('start').textContent='开始'+names[mode]
}
function setBusy(){
  const busy=!!current||voiceBusy||!!recording
  for(const tab of root.querySelectorAll('[data-mode]'))tab.disabled=busy||!!result
  $('start').disabled=busy
  $('voice').disabled=voiceBusy
  for(const id of ['model','provider','target','criteria','task','consent'])$(id).disabled=busy
  show('start',!current&&!result);show('edit',!current&&!result);show('form',mode!=='demo'&&!current&&!result)
  show('pause',!!current&&!result);show('stop',!!current&&!result);show('reset',!!result&&!current);show('copy',!!result&&!current)
  show('run',!!current||!!result)
}
async function open(){
  if(!host)mount()
  setOpen(true);if(!current&&!result)context(snapshot())
  const state=await request({action:'status'})
  if(!state.engine)feedback('引擎文件缺失，请重新解压完整发行目录。')
  $('voice').title=state.voice?'仅在本机识别，最长 30 秒':'未找到本地模型，仍可用键盘输入'
  if(state.inUse&&!current)feedback('另一个窗口正在使用桌面引擎。')
}
function close(){
  if(recording)recording.cancel()
  if(current||voiceBusy)request({action:'detach'}).catch(()=>{})
  setOpen(false)
}
function toggle(){if(visible())close();else open().catch(error)}
const checklist=()=>mode==='demo'?['已核对两次确认的操作内容','已确认本次没有生成真实文件']:($('criteria').value.trim()||'已在目标应用中核对结果').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
async function start(){
  if(current||result||!visible()||voiceBusy||recording)return
  const w=snapshot(),items=checklist(),text=mode==='demo'?'导出示例文件':$('task').value.trim()
  if(items.length>12)throw Error('一次最多填写 12 条复核项。')
  if(mode!=='demo'&&(!text||!$('target').value.trim()||!$('model').value.trim()||!$('consent').checked))throw Error('请填写模型、目标应用和任务，并勾选本次共享范围。')
  const r={action:'start',mode,text,target:$('target').value.trim(),provider:$('provider').value,model:$('model').value.trim(),consent:$('consent').checked}
  current={...r,w,items,log:[],at:new Date().toISOString()};pending=null;paused=false;feedback();setBusy();context(w)
  $('status').textContent='正在加载引擎…';$('outcome').textContent='';$('count').textContent='';$('trace').replaceChildren();$('pause').textContent='暂停';$('stop').disabled=false;$('pause').disabled=true
  show('ask',false);show('review',false);$('consent').checked=false
  try{const response=await request(r);if(current)current.task=response.task}
  catch(e){current=null;setBusy();throw e}
}
async function control(action,extra={}){
  if(!current?.task)return
  await request({action,task:current.task,...extra})
}
async function decide(allow){
  if(!pending||paused||!visible())return
  const id=pending;pending=null;show('ask',false)
  $('status').textContent=allow?'已允许这一步':'已拒绝这一步'
  try{await control('answer',{allow,id})}catch(e){await control('stop').catch(()=>{});throw e}
}
function review(){
  const list=$('items');list.replaceChildren();$('notes').value=''
  for(const text of result.items){
    const l=document.createElement('label'),box=document.createElement('input'),span=document.createElement('span')
    l.className='check';box.type='checkbox';span.className='note';span.textContent=text;l.append(box,span);list.append(l)
  }
  list.onchange=score;score();show('review',true)
}
function score(){
  const checks=[...$('items').querySelectorAll('input')].map(x=>x.checked)
  const n=checks.filter(Boolean).length
  $('score').textContent=`${n} / ${checks.length} · ${n===checks.length&&result.end==='done'?(result.mode==='demo'?'演练已复核':'已复核'):'待复核'}`
  return checks
}
async function copy(){
  if(!result)return
  const w=snapshot(),r=result,checks=score(),same=(w?.id??null)===(r.w?.id??null)&&(w?.branch??'')===(r.w?.branch??'')
  const title=r.mode==='demo'?'模拟演练 · 未执行真实操作':r.end==='done'&&checks.every(Boolean)?'人工复核完成':'未通过完整复核'
  const rows=['# Tide · '+title,'',`时间：${r.at}`,`工作区：${label(r.w)}`,`任务编号：${r.task}`,`方式：${names[r.mode]}`]
  if(!same)rows.push('注意：当前工作区或分支已改变。仅供原任务参考，不可自动回传。')
  if(r.mode!=='demo')rows.push(`目标：${r.target}`,`模型：${r.provider} / ${r.model}`)
  rows.push('','## 任务',r.text,'','## 执行记录',...r.log.map(x=>'- '+x),'',`引擎状态：${r.end}`,r.message,'','## 复核',...r.items.map((item,i)=>`- [${checks[i]?'x':' '}] ${item}`),'',$('notes').value)
  await request({action:'copy',text:rows.join('\n')});feedback(same?'已复制 Markdown 回执。可粘贴给编码 Agent。':'分支或工作区已变化。已复制标注原工作区的回执，未自动发送。')
}
function reset(){
  if(current)return
  result=null;pending=null;setBusy();context(snapshot());updateMode(mode);feedback();$('trace').replaceChildren();$('items').replaceChildren()
}
let qaSteps=0,qaAsks=0,checking=false
function receive(m){
  if(!current||current.task&&current.task!==m.task)return
  current.task=m.task
  if(m.type==='released'){
    current=null;setBusy()
    if(checking)request({action:'smoke',ok:result?.end==='done'&&qaSteps===4&&qaAsks===2&&$('items').childElementCount===2}).catch(()=>{})
    return
  }
  if(result)return
  const title=$('status');$('pause').disabled=false
  if(m.type==='thinking'&&!pending&&!paused)title.textContent='正在处理…'
  if(m.type==='step'||m.type==='guide'){
    const value=(mode==='demo'&&demoText[m.code])||m.title||'读取应用'
    if(checking)qaSteps++
    if(current.log.length>=100)current.log.shift()
    current.log.push(value.slice(0,280));const li=document.createElement('li'),num=document.createElement('span')
    num.textContent=String(m.n||current.log.length).padStart(2,'0');li.append(num,document.createTextNode(value));$('trace').append(li)
    if($('trace').children.length>35)$('trace').firstChild.remove()
    $('trace').scrollTop=$('trace').scrollHeight;$('count').textContent=`${m.n||current.log.length} 步`;title.textContent=mode==='demo'?'模拟执行':'执行中'
  }
  if(m.type==='confirm'){
    pending=m.id;title.textContent='等待确认';$('question').textContent=mode==='demo'&&demoText[m.code]?demoText[m.code]+'？（模拟）':m.question
    show('ask',true);$('ask').scrollIntoView({block:'nearest'})
    if(checking&&mode==='demo'&&current.mode==='demo'){qaAsks++;decide(true).catch(error)}
  }
  if(m.type==='paused'||m.type==='resumed'){
    paused=m.type==='paused';$('pause').textContent=paused?'继续':'暂停';title.textContent=paused?'已暂停':pending?'等待确认':'继续执行';feedback(paused?m.reason:'')
    show('ask',!paused&&!!pending)
  }
  if(m.type==='stopping'){$('stop').disabled=true;$('pause').disabled=true;title.textContent='正在停止…';show('ask',false);feedback(m.reason)}
  if(['done','failed','stopped'].includes(m.type)){
    show('ask',false);pending=null;title.textContent=m.type==='done'?(mode==='demo'?'演练结束':'执行结束 · 等待复核'):m.type==='stopped'?'已停止':'任务未完成'
    const msg=mode==='demo'&&m.type==='done'?`完成 ${m.steps??current.log.length} 个模拟步骤，没有更改文件。`:m.summary||m.reason||'请检查目标应用的实际状态。'
    result={...current,message:msg,end:m.type};$('outcome').textContent=msg;review();setBusy();$('safety').textContent='回执仅在本窗口保留 · 不自动发送'
  }
}
ipcRenderer.on('tide:event',(_event,m)=>receive(m))
async function speak(){
  if(recording){recording.finish();return}
  if(voiceBusy||current||mode==='demo'||checking)return
  voiceBusy=true;setBusy();feedback();let stream
  try{
    if(!(await request({action:'status'})).voice)throw Error('未找到本机中英语音模型。可先用键盘输入。')
    stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true},video:false})
    if(!visible()||document.hidden){stream.getTracks().forEach(t=>t.stop());return}
    const rec=new MediaRecorder(stream),chunks=[];let cancel=false
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    const end=()=>{if(rec.state!=='inactive')rec.stop();stream.getTracks().forEach(t=>t.stop())}
    rec.start();const timer=setTimeout(end,29500)
    recording={finish:end,cancel:()=>{cancel=true;end()}}
    $('voiceText').textContent='停止听写';voiceBusy=false;setBusy()
    rec.onstop=async()=>{
      clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());recording=null;voiceBusy=true;setBusy();$('voiceText').textContent='正在识别…'
      try{
        if(cancel||!visible())return
        const audio=new OfflineAudioContext(1,16000,16000)
        const data=await audio.decodeAudioData(await new Blob(chunks).arrayBuffer())
        const samples=data.getChannelData(0).subarray(0,480000),pcm=new Int16Array(samples.length)
        for(let i=0;i<pcm.length;i++)pcm[i]=Math.max(-1,Math.min(1,samples[i]))*32767
        const {text}=await request({action:'dictate',pcm:new Uint8Array(pcm.buffer)})
        if(visible()&&text)$('task').value=($('task').value+' '+text).trim().slice(0,3500)
        $('consent').checked=false;feedback(text?'转写已填入，请核对后再开始。':'未识别到语音。')
      }catch(e){error(e)}finally{voiceBusy=false;$('voiceText').textContent='本地听写';setBusy()}
    }
  }catch(e){stream?.getTracks().forEach(t=>t.stop());error(e)}finally{if(!recording){voiceBusy=false;setBusy()}}
}
function mount(){
  host=document.createElement('div');host.id='tide-desktop-pane';host.hidden=true;root=host.attachShadow({mode:'closed'});root.innerHTML=html;document.body.append(host)
  const style=document.createElement('style');style.textContent='@media(min-width:1080px){html[data-tide-open] #root{width:calc(100% - 376px)!important}}';document.head.append(style)
  const actions={close,start,reset,copy,voice:speak,pause:()=>control(paused?'resume':'pause'),stop:()=>control('stop'),allow:()=>decide(true),deny:()=>decide(false)}
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||!e.isTrusted||!visible()||b.disabled)return
    if(b.dataset.mode){updateMode(b.dataset.mode);return}
    Promise.resolve().then(()=>actions[b.id]?.()).catch(error)
  })
  $('provider').onchange=()=>{$('model').value=$('provider').value==='ollama'?'qwen3.5:9b':'';scope()}
  for(const id of ['model','target','task','criteria'])$(id).oninput=()=>{$('consent').checked=false}
  updateMode('demo');setBusy()
}
window.addEventListener('keydown',ev=>{
  if(ev.isTrusted&&!ev.repeat&&ev.ctrlKey&&ev.altKey&&!ev.shiftKey&&ev.code==='KeyD'){ev.preventDefault();ev.stopImmediatePropagation();toggle()}
  else if(visible()&&ev.key==='Escape'&&ev.isTrusted&&ev.target===host){ev.preventDefault();ev.stopImmediatePropagation();if(current)control('stop').catch(error);else close()}
},true)
window.addEventListener('tide-toggle',toggle)
window.addEventListener('pagehide',()=>{if(host)close()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)recording?.cancel()})
window.addEventListener('DOMContentLoaded',async()=>{
  if(initialized)return;initialized=true
  try{
    if(!(await request({action:'status'})).check)return
    checking=true
    for(let i=0;i<240;i++){
      if(workspace&&document.getElementById('root')?.innerText.trim().length>12){await open();await start();return}
      await new Promise(resolve=>setTimeout(resolve,250))
    }
    await request({action:'smoke',ok:false})
  }catch{if(checking)request({action:'smoke',ok:false}).catch(()=>{})}
})

})();
