import { createFileRoute } from '@tanstack/react-router';
import { timingSafeEqual, createHash } from 'node:crypto';
import { z } from 'zod';
import { handleBrokerOutreachReply } from '@/lib/brokerOutreach.functions';

export const Route=createFileRoute('/api/public/broker-outreach/reply')({server:{handlers:{POST:async({request})=>{
  // Existing Meta receiver validates Meta signatures first, then hands off with its service credential.
  const secret=process.env['SUPABASE_SERVICE_ROLE_KEY'];
  const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
  if(!secret||!token||!timingSafeEqual(createHash('sha256').update(secret).digest(),createHash('sha256').update(token).digest()))return new Response('Unauthorized',{status:401});
  if(Number(request.headers.get('content-length')??0)>20000)return new Response('Too large',{status:413});
  const input=z.object({phone:z.string().regex(/^9725\d{8}$/),messageId:z.string().min(1).max(300),replyTo:z.string().max(300).nullable(),text:z.string().max(4000)}).safeParse(await request.json());
  if(!input.success)return new Response('Invalid input',{status:400});
  try{
    return Response.json({...await handleBrokerOutreachReply(input.data),flow_version:3});
  }catch(error){
    // Never 500: log the exact reason. A possibly-sent message stays handled (no duplicate); otherwise the webhook sends its fallback reply.
    const reason=error instanceof Error?error.message:JSON.stringify(error);
    console.error('[broker-outreach-reply] failed',reason);
    const maybeSent=/outreach_send_uncertain|מזהה הודעה/.test(reason);
    return Response.json({handled:maybeSent,error:reason.slice(0,300),flow_version:3});
  }
}}}});