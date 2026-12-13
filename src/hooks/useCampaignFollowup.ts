import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import { campaignFollowupSchema, DEFAULT_CAMPAIGN_FOLLOWUP, type CampaignFollowup } from '@/lib/campaignFollowup';
import { readCampaignFollowup, saveCampaignFollowup } from '@/lib/campaignFollowup.functions';

export function useCampaignFollowup(workspace:string|null|undefined,key:string,channel:string){
 const {user}=useAuth();const read=useServerFn(readCampaignFollowup);const save=useServerFn(saveCampaignFollowup);
 const storageKey=`toraff:campaign-followup:${user?.id}:${workspace}:${key}`;
 const [value,setValue]=useState<CampaignFollowup>(DEFAULT_CAMPAIGN_FOLLOWUP);const edited=useRef(false);const [loaded,setLoaded]=useState(false);const [loadedScope,setLoadedScope]=useState('');
 useEffect(()=>{edited.current=false;setLoaded(false);try{const parsed=campaignFollowupSchema.safeParse(JSON.parse(localStorage.getItem(storageKey)??'null'));setValue(parsed.success?parsed.data:DEFAULT_CAMPAIGN_FOLLOWUP);edited.current=parsed.success;}catch{setValue(DEFAULT_CAMPAIGN_FOLLOWUP);}setLoadedScope(storageKey);setLoaded(true);},[storageKey]);
 const query=useQuery({queryKey:['campaign-followup',user?.id,workspace,key,channel],enabled:!!user&&!!workspace,queryFn:()=>read({data:{workspace:workspace??'',key,channel}}),staleTime:30000,retry:false});
 useEffect(()=>{if(query.data&&!edited.current)setValue(query.data);},[query.data]);
 const change=(next:CampaignFollowup)=>{edited.current=true;setValue(next);try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{/* optional device cache */}};
 const currentValue=loadedScope===storageKey?value:DEFAULT_CAMPAIGN_FOLLOWUP;
 // Only a choice the user made is stored, so an untouched control keeps following the default (semi automatic).
 const persist=async()=>{if(!user||!workspace||loadedScope!==storageKey)throw new Error('יש להמתין לטעינת הגדרות ההמשך');if(!edited.current)return null;return save({data:{workspace,key,channel,settings:currentValue}});};
 return {value:currentValue,change,persist,loaded:loaded&&loadedScope===storageKey};
}