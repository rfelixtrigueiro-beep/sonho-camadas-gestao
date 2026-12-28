'use client';
import {useRef,useState} from 'react';

/** Drafts stay inside the current browser tab, isolated by authenticated account and environment. */
export function useSessionDraft<T>(key:string,empty:T,restore?:(value:unknown)=>T){
 const [draft,setDraft]=useState<T>(()=>{
  if(!key||typeof window==='undefined')return empty;
  try{const raw=window.sessionStorage.getItem(key);if(raw===null)return empty;const value:unknown=JSON.parse(raw);return restore?restore(value):value as T}catch{return empty}
 });
 const current=useRef(draft);
 function update(next:T|((previous:T)=>T)){
  const value=typeof next==='function'?(next as (previous:T)=>T)(current.current):next;
  current.current=value;setDraft(value);
  if(key)try{if(value===null)window.sessionStorage.removeItem(key);else window.sessionStorage.setItem(key,JSON.stringify(value))}catch{/* Keep the form usable if storage is blocked. */}
 }
 return [draft,update] as const;
}

const attachments=new Map<string,File>();
/** File inputs cannot be restored from sessionStorage. Keep the file during component remounts only. */
export function useDraftAttachment(key:string){
 const [file,setFile]=useState<File|null>(()=>attachments.get(key)??null);
 function update(next:File|null){if(next)attachments.set(key,next);else attachments.delete(key);setFile(next)}
 return [file,update] as const;
}
