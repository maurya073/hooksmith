// Used only when no AI key is set, so the interface can be previewed.
export function demoIdeas(kind){
  const k=kind||"your business";
  const sc=(a,b,c)=>[
    {t:"0-3s",say:a[0],show:a[1]},
    {t:"3-18s",say:b[0],show:b[1]},
    {t:"18-30s",say:c[0],show:c[1]},
  ];
  const mk=(title,hookType,textHook,spoken,scenes,why)=>({
    title,hookType,textHook,spoken,scenes,
    videoPrompt:`Vertical 9:16 video, about 25 seconds, realistic phone-shot look, natural light, no on-screen text. ${scenes.map(s=>s.t+": "+s.show).join(" ")} Real-looking people, no logos, no celebrity likeness.`,
    why});
  return [
    mk("The mistake we see every week","Warning / mistake","Stop doing this at "+k,"If you keep doing this, it will cost you.",
      sc(["If you keep doing this, it will cost you.","Close-up of the mistake as it happens, hand pointing at it"],["Here is why it goes wrong and what it costs.","Show the problem, then the cost on screen"],["Do this one thing instead. Follow for more.","Show the fix being done, end on the owner smiling"]),"Warnings work when the cost is concrete."),
    mk("Something customers never see","Curiosity gap","I always wondered how this really works","I always wondered what actually happens behind the scenes.",
      sc(["I always wondered how this really works.","Close-up reveal of the hidden part"],["Here is the real answer, step by step.","Three quick cuts of the process"],["Now you know. Comment for part two.","Wide shot of the finished result"]),"A question the viewer wants answered keeps them watching."),
    mk("Start with the win","Result first","From problem to result in one visit","Watch the finished result first.",
      sc(["Watch the finished result.","Finished result on screen first"],["Here is how we got there.","Rewind to the starting problem, then three quick steps"],["Want this too? Book this week.","Owner to camera with a clear call to action"]),"Showing the result first earns the next 10 seconds."),
    mk("The question everyone asks","Question","Why does this keep happening?","Why does this keep happening to so many people?",
      sc(["Why does this keep happening?","Question appears as text while the camera pushes in"],["The honest reason is simple.","Owner explains in two sentences"],["Here is what to do next.","Show one action the viewer can take"]),"A direct question names the viewer's problem."),
    mk("The moment you will recognise","Relatable situation","When this happens, we all feel it","No words needed, just the look.",
      sc(["(a sigh or a look to camera)","One shot of the frustrating moment"],["Then it gets better.","Cut to the fix or the happy reaction"],["Follow for more moments like this.","Caption and trending audio"]),"Relatable moments get shared."),
    mk("Say the unpopular thing","Bold claim","You do not need what they told you","You do not need what they told you. Here is why.",
      sc(["You do not need what they told you.","Owner to camera, hard cut at 1.5 seconds"],["Here is what we see every day.","One real example on screen"],["The simple rule to follow.","Text of the rule on screen"]),"A confident, specific claim stops the scroll."),
  ];
}
