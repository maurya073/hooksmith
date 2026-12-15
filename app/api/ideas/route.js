import { NextResponse } from "next/server";
import { provider, hasKey, generate, isJsonArray } from "@/lib/llm";
import { HOOKS, libraryLine, evidenceFor, rate } from "@/lib/insights";
import { demoIdeas } from "@/lib/demo";

export const maxDuration = 60;

const CAM={owner:"the owner",staff:"a team member",none:"nobody on camera (hands and product only)"};

function extractJson(text){
  const start=text.indexOf("["), end=text.lastIndexOf("]");
  if(start<0||end<start) throw new Error("No JSON array in the answer");
  return JSON.parse(text.slice(start,end+1));
}

export async function POST(req){
  const b=await req.json().catch(()=>({}));
  const kind=String(b.kind||"").trim().slice(0,120);
  const biz=String(b.biz||"").trim().slice(0,120);
  const aud=String(b.aud||"").trim().slice(0,160);
  const goal=["bookings","walk-ins","sales","followers"].includes(b.goal)?b.goal:"bookings";
  const cam=["owner","staff","none"].includes(b.cam)?b.cam:"owner";
  if(!kind) return NextResponse.json({error:"Tell me what kind of business it is."},{status:400});

  let raw, demo=false;
  if(!hasKey(provider())){
    raw=demoIdeas(kind); demo=true;
  }else{
    const prompt=`You write Instagram Reel ideas for small businesses. Business type: ${kind}. Business name: ${biz||"not given"}. Audience: ${aud||"not given"}. Goal: ${goal}. On camera: ${CAM[cam]}. Hook Library evidence (small sample, medians): ${libraryLine()}.
Return ONLY a JSON array of exactly 6 objects that mix different hook types. Each object: {"title":string,"hookType":one of ${HOOKS.join(", ")},"textHook":string of at most 12 words shown on screen in the first 3 seconds,"spoken":string first spoken line or "None (music only)","scenes":[{"t":"0-3s","say":string,"show":string},{"t":"3-18s","say":string,"show":string},{"t":"18-30s","say":string,"show":string}],"videoPrompt":string prompt for an AI video model for a vertical 25 second clip with no on-screen text and no real person's likeness,"why":string one line}.
Rules: specific to this exact business, filmable on a phone, plain words, no invented statistics, no fake testimonials. If the business type is "Content creator", the person is the brand: write ideas about their niche, their audience and their own on-camera voice, not about selling a product or a service. Each scene's "show" field describes what the camera sees in one or two sentences. The Reel is 30 seconds long and the "say" lines are its whole voiceover, so they must fill that time when read at a natural pace (about 3.5 words per second, about 105 words in all): scene 1 "say" is 8 to 11 words (the spoken hook), scene 2 "say" is 55 to 62 words (the story: the problem, what the business does about it, a concrete detail or two), scene 3 "say" is 35 to 40 words (the payoff and a clear call to action). Write it the way a person talks to a friend: full flowing sentences, not a list of slogans.`;
    try{
      const text=await generate(prompt,{check:isJsonArray});
      raw=extractJson(text);
    }catch(e){
      console.error("ideas error",e?.message);
      return NextResponse.json({error:"The AI could not write the ideas this time. Try again, or check your API key."},{status:502});
    }
  }
  const ideas=(Array.isArray(raw)?raw:[]).slice(0,6).map((x,i)=>{
    const scenes=(Array.isArray(x.scenes)?x.scenes:[]).slice(0,3).map(s=>({t:String(s.t||""),say:String(s.say||""),show:String(s.show||"")}));
    while(scenes.length<3) scenes.push({t:"",say:"",show:""});
    const idea={
      id:"i"+i, title:String(x.title||"Idea"), hookType:HOOKS.includes(x.hookType)?x.hookType:"Story",
      textHook:String(x.textHook||""), spoken:String(x.spoken||""), scenes,
      videoPrompt:String(x.videoPrompt||""), why:String(x.why||""),
    };
    idea.rating=rate(idea,!!aud,cam);
    idea.evidence=evidenceFor(idea.hookType,kind);
    return idea;
  }).sort((a,b)=>b.rating.total-a.rating.total);
  return NextResponse.json({ideas,demo});
}
