import { NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { MODELS } from "@/lib/models";

export async function GET(req){
  const u=new URL(req.url);
  const id=u.searchParams.get("id")||"";
  const model=MODELS[u.searchParams.get("model")]?u.searchParams.get("model"):null;
  if(!model || !/^[\w-]{8,80}$/.test(id)) return NextResponse.json({error:"Bad request"},{status:400});
  fal.config({credentials:process.env.FAL_KEY});
  try{
    const endpoint=MODELS[model].endpoint;
    const st=await fal.queue.status(endpoint,{requestId:id});
    if(st.status!=="COMPLETED") return NextResponse.json({status:st.status});
    const res=await fal.queue.result(endpoint,{requestId:id});
    const url=res?.data?.video?.url || res?.data?.video_url || null;
    return NextResponse.json({status:"COMPLETED",videoUrl:url});
  }catch(e){
    console.error("clip status error",e?.message);
    return NextResponse.json({status:"FAILED",error:"The clip could not be made. Try again."});
  }
}
