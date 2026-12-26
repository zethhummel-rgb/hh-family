import {useState} from 'react';
import {safeStorage} from './loginStorage';
import {authNamespace} from './config';
import './accessibility.css';

const sizes = ['Standard','Large','Extra large'] as const;
const switches = [
  ['bold','Bold text','Make letters heavier.'],
  ['contrast','Higher contrast','Darken secondary text and outlines.'],
  ['motion','Reduce motion','Limit animations and transitions.'],
] as const;
type Preferences = {size:typeof sizes[number]; bold:boolean; contrast:boolean; motion:boolean};
const defaults:Preferences={size:'Standard',bold:false,contrast:false,motion:false};
const storage = safeStorage(()=>window.localStorage);
const key = authNamespace+'hh:reading:v1';

function read():Preferences {
  try {
    const value=JSON.parse(storage.getItem(key) || '{}');
    return {size:sizes.includes(value.size)?value.size:'Standard',bold:value.bold===true,contrast:value.contrast===true,motion:value.motion===true};
  } catch {return defaults}
}
function apply(p:Preferences) {
  const root=document.documentElement;
  root.dataset.hhSize=['standard','large','larger'][sizes.indexOf(p.size)];
  for(const [id] of switches) root.toggleAttribute('data-hh-'+id,p[id]);
}
if(typeof document!=='undefined') apply(read());

export default function AccessibilitySettings(){
  const [settings,setSettings]=useState(read);
  function change(p:Preferences){
    storage.setItem(key,JSON.stringify(p));
    apply(p);
    setSettings(p);
  }
  return <section className="hh-access">
    <p className="settings-page-description">Choose how HH looks on this device.</p>
    <div className="settings-detail-card reading-example">
      <strong>Hockey practice</strong>
      <span>Tomorrow at 5 p.m. · Maple Rink</span>
    </div>
    <fieldset><legend>Text size</legend>
      <div className="reading-sizes">{sizes.map(size=><label key={size}>
        <input type="radio" name="hh-size" value={size} checked={settings.size===size} onChange={()=>change({...settings,size})}/>
        <span>{size}</span>
      </label>)}</div>
    </fieldset>
    <div className="settings-group-rows">{switches.map(([id,title,copy])=><label key={id} className="reading-switch">
      <span><b>{title}</b><small>{copy}</small></span>
      <input type="checkbox" role="switch" checked={settings[id]} onChange={e=>change({...settings,[id]:e.currentTarget.checked})}/>
    </label>)}</div>
    <button type="button" className="text-button" onClick={()=>change(defaults)}>Restore defaults</button>
    {storage.failed&&<p role="alert">Changes apply for this visit. Your device couldn’t save them.</p>}
  </section>;
}
