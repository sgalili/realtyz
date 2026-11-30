import { describe, expect, it, vi } from 'vitest';
import { ritaImagePayload, ritaShareImage, sendRitaOpening } from '../../supabase/functions/_shared/ritaOpeningFlow';

function fixture() {
  const records = new Map<string, Record<string, unknown>>();
  const admin = {
    rpc: async (_name:string, input:Record<string,unknown>) => {
      const key=`${input['_flow']}:${input['_step']}`;
      const previous=records.get(key);
      if(previous)return {data:{...previous,claimed:false},error:null};
      records.set(key,{status:'sending'});
      return {data:{claimed:true},error:null};
    },
    from:()=>{
      let flow='';let step='';let values:Record<string,unknown>={};
      const q={update:(v:Record<string,unknown>)=>{values=v;return q;},eq:(column:string,value:string)=>{if(column==='flow_key')flow=value;if(column==='step')step=value;return q;},then:(resolve:(value:unknown)=>void)=>{records.set(`${flow}:${step}`,values);resolve({error:null});}};
      return q;
    },
  };
  return {admin,records};
}
describe('mode-matched image-first opening',()=>{
  it.each([{mode:'brokers_only' as const,file:'og-brokers.png'},{mode:'full_marketplace' as const,file:'og-market.png'}])('sends $mode image before separate full text without a caption',async({mode,file})=>{
    const {admin}=fixture();const sends:Record<string,unknown>[]=[];
    const send=vi.fn(async(payload:Record<string,unknown>)=>{sends.push(payload);return `id-${sends.length}`;});
    const result=await sendRitaOpening(admin,{flow:'opening',phone:'972500000034',owner:null,mode,text:'full spec\nhttps://toraff.co.il/auth'},send);
    expect(sends).toEqual([{phone_number:'972500000034',image_url:`https://toraff.co.il/${file}?v=20261130`},{phone_number:'972500000034',message:'full spec\nhttps://toraff.co.il/auth'}]);
    expect(ritaImagePayload('972500000034',ritaShareImage(mode))).toEqual({messaging_product:'whatsapp',to:'972500000034',type:'image',image:{link:`https://toraff.co.il/${file}?v=20261130`}});
    expect(result).toEqual({imageId:'id-1',textId:'id-2'});
  });
  it('awaits image acceptance before starting text',async()=>{
    const {admin}=fixture();let accept:((value:string)=>void)|undefined;
    const send=vi.fn((payload:Record<string,unknown>)=>payload['image_url']?new Promise<string>(resolve=>{accept=resolve;}):Promise.resolve('text'));
    const work=sendRitaOpening(admin,{flow:'opening',phone:'972500000034',owner:null,mode:'brokers_only',text:'spec'},send);
    await vi.waitFor(()=>expect(send).toHaveBeenCalledTimes(1));
    if(!accept)throw new Error('Image was not started');accept('image');
    await work;expect(send).toHaveBeenCalledTimes(2);
  });
  it('does not resend accepted steps on replay',async()=>{
    const {admin}=fixture();const send=vi.fn(async()=> 'accepted-id');
    const input={flow:'opening',phone:'972500000034',owner:null,mode:'brokers_only' as const,text:'spec'};
    await sendRitaOpening(admin,input,send);await sendRitaOpening(admin,input,send);
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('halts after uncertain image outcome without text or blind resend',async()=>{
    const {admin,records}=fixture();const send=vi.fn(async()=>{throw new Error('network timeout');});
    const input={flow:'opening',phone:'972500000034',owner:null,mode:'brokers_only' as const,text:'spec'};
    await expect(sendRitaOpening(admin,input,send)).rejects.toThrow('network timeout');
    await expect(sendRitaOpening(admin,input,send)).rejects.toThrow('requires review');
    expect(send).toHaveBeenCalledTimes(1);expect(records.get('opening:image')?.['status']).toBe('needs_review');
  });
});