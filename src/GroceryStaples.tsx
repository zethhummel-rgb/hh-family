import {useTutorialPractice} from './InteractiveTutorial';
import {useRegisteredDraft} from './draftGroup';
import {useUnsavedChanges} from './useUnsavedChanges';
import type {ReactNode} from 'react';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Check,ChevronDown,Pencil,Plus,ShoppingBasket,Star,Trash2} from 'lucide-react';
import {addGroceryStaples,deleteGroceryStaple,groceryCategories,loadGroceryStaples,normalizeGroceryTitle,saveGroceryStaple,type GroceryStaple} from './groceryStaplesData';
import {stapleAddedEvent} from './groceryData';
import './grocery-staples.css';

type Grocery={id:string;title:string;category:string;done:number|boolean};
type Props={tools?:ReactNode;disabled?:boolean;openItemId?:string;householdId:string;groceries:Grocery[];itemsLoading:boolean;itemsError:string;onListChanged:()=>Promise<void>;data:ReturnType<typeof useGroceryStaples>};
const errorMessage=(error:unknown)=>error instanceof Error?error.message:(error as {message?:string})?.message||'Please try again.';

export function useGroceryStaples(householdId:string,enabled:boolean){
 const [rows,setRows]=useState<GroceryStaple[]|null>(null),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState('');
 const generation=useRef(0);
 const load=useCallback(async()=>{
  if(!enabled)return;
  const request=++generation.current;setLoading(true);
  try{
   const rows=await loadGroceryStaples(householdId);
   if(request===generation.current){setRows(rows);setLoadError('')}
  }catch(error){if(request===generation.current)setLoadError(errorMessage(error))}
  finally{if(request===generation.current)setLoading(false)}
 },[householdId,enabled]);
 useEffect(()=>{
  if(!enabled){setLoading(false);return}
  void load();
  const refresh=()=>{if(!document.hidden)void load()};
  window.addEventListener('focus',refresh);
  window.addEventListener(stapleAddedEvent,refresh);
  const timer=setInterval(refresh,30000);
  return()=>{generation.current++;window.removeEventListener('focus',refresh);window.removeEventListener(stapleAddedEvent,refresh);clearInterval(timer)};
 },[enabled,load]);
 const keys=useMemo(()=>rows?.map(item=>normalizeGroceryTitle(item.title)).sort(),[rows]);
 return {rows,setRows,keys,loading,loadError,load};
}

export default function GroceryStaples({tools,disabled=false,openItemId,householdId,groceries,itemsLoading,itemsError,onListChanged,data}:Props){
 const tutorial=useTutorialPractice();
 const {rows,setRows,loading,loadError,load}=data;
 const staples=rows??[],loaded=rows!==null;
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false),[actionError,setActionError]=useState(''),[notice,setNotice]=useState('');
 const [adding,setAdding]=useState<Set<string>>(()=>new Set()),[addErrors,setAddErrors]=useState<Set<string>>(()=>new Set());
 const pendingAdds=useRef(new Set<string>());
 const [editor,setEditor]=useState<{item:GroceryStaple|null}|null>(null),[title,setTitle]=useState(''),[category,setCategory]=useState('Other'),[removeConfirm,setRemoveConfirm]=useState(false);
 const revealedItem=useRef<string|undefined>(undefined);
 const dirty=!!editor&&(title!==(editor.item?.title||'')||category!==(editor.item?.category||'Other'));
 const guard=useUnsavedChanges(dirty,busy,closeEditor,save);
 useRegisteredDraft({dirty,busy,save,discard:closeEditor});

 const pending=useRef(false),mounted=useRef(false),titleInput=useRef<HTMLInputElement>(null),newButton=useRef<HTMLButtonElement>(null),editorTrigger=useRef<HTMLElement|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useEffect(()=>{if(editor)titleInput.current?.focus()},[editor]);
 useEffect(()=>{if(openItemId)setOpen(true)},[openItemId]);
 useEffect(()=>{if(!openItemId||revealedItem.current===openItemId||!open||loading)return;const frame=requestAnimationFrame(()=>{const node=document.getElementById('staple-'+openItemId);if(node){revealedItem.current=openItemId;node.focus({preventScroll:true});node.scrollIntoView({block:'center',behavior:'smooth'})}});return()=>cancelAnimationFrame(frame)},[openItemId,open,loading]);
 const openNames=useMemo(()=>new Set(groceries.filter(item=>!item.done).map(item=>normalizeGroceryTitle(item.title))),[groceries]);
 const suggestions=useMemo(()=>{
  const saved=new Set(data.keys),unique=new Map<string,Grocery>();
  for(const item of groceries){const key=normalizeGroceryTitle(item.title);if(key&&!saved.has(key)&&!unique.has(key))unique.set(key,item)}
  return [...unique.values()].sort((a,b)=>a.title.localeCompare(b.title));
 },[data.keys,groceries]);
 const canUseList=!itemsLoading&&!itemsError,canUseStaples=loaded&&!loadError;
 function beginEdit(item:GroceryStaple|null,trigger:HTMLElement){guard.requestClose(()=>{editorTrigger.current=trigger;setEditor({item});setTitle(item?.title||'');setCategory(item?.category||'Other');setRemoveConfirm(false);setActionError('');setNotice('')})}
 function closeEditor(){setEditor(null);setRemoveConfirm(false);setActionError('');requestAnimationFrame(()=>{const target=editorTrigger.current;((target?.isConnected?target:null)||newButton.current)?.focus()})}
 async function perform(operation:()=>Promise<void>){
  if(pending.current)return false;pending.current=true;setBusy(true);setActionError('');setNotice('');
  try{await operation();return true}catch(error){if(mounted.current)setActionError(errorMessage(error));return false}
  finally{pending.current=false;if(mounted.current)setBusy(false)}
 }
 async function save(){if(tutorial.intercept('staple'))return false;if(!title.trim()){setActionError('Enter an item name.');titleInput.current?.focus();return false}return perform(async()=>{
  const item=await saveGroceryStaple(householdId,{title,category},editor?.item?.id);
  if(!mounted.current)return;setRows(old=>[...(old??[]).filter(row=>row.id!==item.id),item].sort((a,b)=>a.title.localeCompare(b.title)));setNotice(editor?.item?'Staple updated.':'Saved to your household staples.');closeEditor();void load();
 })}
 async function remove(){if(!editor?.item)return;const item=editor.item;await perform(async()=>{
  await deleteGroceryStaple(householdId,item.id);if(!mounted.current)return;setRows(old=>old?.filter(row=>row.id!==item.id)??null);setNotice('Removed from staples. Your shopping list is unchanged.');closeEditor();void load();
 })}
 async function add(item:GroceryStaple){
  const {id,title}=item;
  if(disabled||pending.current||!canUseList||!canUseStaples||openNames.has(normalizeGroceryTitle(title))||pendingAdds.current.has(id))return;
  pendingAdds.current.add(id);
  setAdding(new Set(pendingAdds.current));
  setAddErrors(old=>new Set([...old].filter(value=>value!==id)));
  try{
   await addGroceryStaples(householdId,[id]);
   await onListChanged();
  }catch{
   if(mounted.current)setAddErrors(old=>new Set([...old,id]));
  }finally{
   pendingAdds.current.delete(id);
   if(mounted.current)setAdding(new Set(pendingAdds.current));
  }
 }
 return <section className={'grocery-staples'+(open?' is-open':'')} aria-label="Grocery staples">{guard.confirmation}
  <div className="staples-header"><button type="button" disabled={disabled} className="staples-toggle" aria-expanded={open} aria-controls="staples-content" onClick={()=>guard.requestClose(()=>{closeEditor();setOpen(value=>!value)})}><span className="staples-symbol"><Star size={19}/></span><span><b>Staples</b><small>{loaded&&!loadError?staples.length:''}</small></span><ChevronDown size={18}/></button>{tools}</div>
  {open&&<div className="staples-content" id="staples-content" inert={disabled}>
   <p className="staples-intro">Tap a staple to add it to your shopping list.</p>
   {loadError&&<div className="staples-error" role="alert"><p>We couldn’t load your staples. {loadError}</p><button type="button" className="text-button" disabled={loading||busy} onClick={()=>void load()}>Try again</button></div>}
   {!loaded&&loading&&<p className="quiet" role="status">Loading your staples…</p>}
   {notice&&<p className="staples-notice" role="status"><Check size={16}/><span>{notice}</span></p>}
   {actionError&&<p className="staples-error" role="alert">{actionError}</p>}
   {canUseStaples&&!editor&&<>
    <div className="staples-tools"><span>{staples.length?'Choose for this shop':'Your usuals, all together.'}</span><button type="button" className="text-button" ref={newButton} disabled={busy} onClick={event=>beginEdit(null,event.currentTarget)}><Plus size={16}/>New staple</button></div>
    {!staples.length&&<div className="staples-empty"><ShoppingBasket size={24}/><p>Milk, bread, coffee… save your first staple and it’ll be ready whenever you need it.</p></div>}
    {!!staples.length&&<>
     {!canUseList&&<p className="staples-list-help" role="status">{itemsError?'Your shopping list could not be refreshed. Try the list’s refresh above before adding staples.':'Checking your shopping list…'}</p>}
     <div className="staples-rows">{staples.map(item=>{
      const onList=canUseList&&openNames.has(normalizeGroceryTitle(item.title));
      const saving=adding.has(item.id);
      return <div key={item.id}>
       <div id={'staple-'+item.id} tabIndex={-1} className={'staple-row'+(onList?' on-list':'')+(openItemId===item.id?' activity-destination':'')}>
        <label className="staple-choice"><input type="checkbox" checked={onList||saving} disabled={busy||onList||saving||!canUseList} onChange={()=>void add(item)} aria-label={item.title+', add to shopping list'}/><span><b>{item.title}</b><small>{item.category}</small></span></label>
        <span role="status" className="staple-on-list">{onList?<><Check size={12}/>On list</>:saving?'Adding…':null}</span>
        <button type="button" className="icon-button staple-edit" disabled={busy||saving} aria-label={'Edit staple '+item.title} onClick={event=>beginEdit(item,event.currentTarget)}><Pencil size={16}/></button>
       </div>
       {!onList&&addErrors.has(item.id)&&<p className="staples-error" role="alert">Couldn’t add {item.title}. Tap it to try again.</p>}
      </div>
     })}</div>
     <p className="staples-footnote">Picking an item up won’t remove it from your staples.</p>
    </>}
   </>}
   {editor&&<form className="staple-editor" onSubmit={event=>{event.preventDefault();void save()}} aria-labelledby="staple-editor-title">
    <h3 id="staple-editor-title">{editor.item?'Edit staple':'Save a staple'}</h3>
    {!editor.item&&suggestions.length>0&&canUseList&&<label>Use an item from your list<select defaultValue="" disabled={busy} onChange={event=>{const item=suggestions.find(row=>row.id===event.target.value);if(item){setTitle(item.title);setCategory(item.category);titleInput.current?.focus()}}}><option value="">Choose an item (optional)</option>{suggestions.map(item=><option value={item.id} key={item.id}>{item.title}{item.done?' · picked up':''}</option>)}</select></label>}
    <label>Item name<input ref={titleInput} required maxLength={160} value={title} disabled={busy} onChange={event=>setTitle(event.target.value)} placeholder="e.g. Milk, 2 litres" autoComplete="off"/></label>
    <label>Category<select data-tour="staple-category" value={category} disabled={busy} onChange={event=>setCategory(event.target.value)}>{groceryCategories.map(value=><option key={value}>{value}</option>)}</select></label>
    <p className="staples-list-help">Shared with your household. Saving a staple doesn’t add it to today’s shopping list.</p>
    <div className="staple-editor-actions"><button type="button" className="text-button" disabled={busy} onClick={()=>guard.requestClose()}>Cancel</button><button type="submit" className="button primary" disabled={busy||!normalizeGroceryTitle(title)}>{busy?'Saving…':editor.item?'Save changes':'Save staple'}</button></div>
    {editor.item&&<div className="staple-remove">{removeConfirm?<><p>Remove “{editor.item.title}” from staples? Items already on your shopping list will stay there.</p><div><button type="button" className="text-button" disabled={busy} onClick={()=>setRemoveConfirm(false)}>Keep staple</button><button type="button" className="text-button" disabled={busy} onClick={()=>void remove()}><Trash2 size={15}/>Remove staple</button></div></>:<button type="button" className="text-button" disabled={busy} onClick={()=>setRemoveConfirm(true)}><Trash2 size={15}/>Remove from staples</button>}</div>}
   </form>}
  </div>}
 </section>;
}
