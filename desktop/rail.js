// Pinned Orca 1.4.324 bindings: reuse its existing rail primitive, tooltip and store.
function TideRail() {
  const [active, open] = Z.useState(false)
  Z.useEffect(() => {
    const update = () => open(document.documentElement.hasAttribute('data-tide-open'))
    update()
    window.addEventListener('tide-visibility', update)
    return () => window.removeEventListener('tide-visibility', update)
  }, [])
  return $.jsx(tU, {tooltip:'Dive · 桌面验收  (Ctrl+Alt+D)',children:$.jsx(eU, {
    itemId:'tide-dive',label:'Dive · 桌面验收',active,tabStop:false,
    icon:$.jsx('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round',children:$.jsx('path',{d:'M3 4h18v12H3z M8 20h8 M12 16v4 M6 11c4 0 4-6 8-2 1 1 2 2 4 2'})}),
    onClick:()=>window.dispatchEvent(new Event('tide-toggle'))
  })})
}
window.tideWorkspace?.bind(() => {
  const s=K.getState(), id=s.activeWorktreeId
  if (!id) return null
  const tree=Object.values(s.worktreesByRepo??{}).flat().find(w=>w?.id===id)
  const folder=(Array.isArray(s.folderWorkspaces)?s.folderWorkspaces:Object.values(s.folderWorkspaces??{})).find(w=>w?.id===id)
  const repo=s.repos?.find(r=>r.id===(tree?.repoId??folder?.repoId??s.activeRepoId))
  const selected=tree??folder
  return {id:String(id), label:String(selected?.displayName||selected?.name||repo?.displayName||repo?.name||'当前工作区'),branch:String(tree?.branch||'').replace(/^refs\/heads\//,''),remote:!!(repo?.sshConnectionId||repo?.runtimeEnvironmentId||s.activeWorkspaceExecutionHostId && s.activeWorkspaceExecutionHostId!=='local')}
})
