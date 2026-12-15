import { NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { MODELS } from "@/lib/models";
import { takeOne } from "@/lib/limits";

export async function POST(req){
  if(!process.env.FAL_KEY) return NextResponse.json({demo:true,error:"No FAL_KEY set, so real clips are off."});
  const lim=await takeOne("clips");
  if(!lim.ok) return NextResponse.json({error:lim.message},{status:429});
  const b=await req.json().catch(()=>({}));
  const model=MODELS[b.model]?b.model:"wan";
  const prompt=String(b.prompt||"").slice(0,2000);
  if(prompt.length<10) return NextResponse.json({error:"Missing prompt"},{status:400});
  fal.config({credentials:process.env.FAL_KEY});
  try{
    const input={prompt, aspect_ratio:"9:16"};
    if(process.env.FAL_DURATION) input.duration=process.env.FAL_DURATION;
    const { request_id } = await fal.queue.submit(MODELS[model].endpoint,{input});
    return NextResponse.json({requestId:request_id,model});
  }catch(e){
    console.error("clip submit error",e?.message);
    return NextResponse.json({error:"The video service refused the request. Check the model's settings and your balance."},{status:502});
  }
}
