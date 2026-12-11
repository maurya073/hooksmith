# Makes the short voice samples in public/voices (one per Gemini voice, English and Hindi) for the voice picker.
# Run from the project folder: set -a; . ./.env.local; set +a; python3 scripts/make-voice-samples.py public/voices
# It skips samples that already exist, so it can be run again after a free-limit pause. It uses the same free
# voice quota as the app, so do not run it right before a demo.
import json,os,sys,base64,struct,urllib.request,urllib.error,time,subprocess
key=os.environ["GEMINI_API_KEY"]; root=sys.argv[1]
VOICES="Zephyr Puck Charon Kore Fenrir Leda Orus Aoede Callirrhoe Autonoe Enceladus Iapetus Umbriel Algieba Despina Erinome Algenib Rasalgethi Laomedeia Achernar Alnilam Schedar Gacrux Pulcherrima Achird Zubenelgenubi Vindemiatrix Sadachbia Sadaltager Sulafat".split()
TEXT={"en":"Hi! This is how your Reel will sound in my voice.","hi":"नमस्ते! आपकी रील मेरी आवाज़ में कुछ ऐसी सुनाई देगी।"}
def wav(pcm,rate=24000): return b"RIFF"+struct.pack("<I",36+len(pcm))+b"WAVEfmt "+struct.pack("<IHHIIHH",16,1,1,rate,rate*2,2,16)+b"data"+struct.pack("<I",len(pcm))+pcm
for lang,text in TEXT.items():
  for v in VOICES:
    out=f"{root}/{lang}/{v}.mp3"
    if os.path.exists(out): continue
    for attempt in range(6):
      ok=False
      for model in ["gemini-3.8-flash-tts","gemini-3.1-flash-tts-preview","gemini-2.5-flash-preview-tts"]:
        body=json.dumps({"contents":[{"parts":[{"text":text}]}],"generationConfig":{"responseModalities":["AUDIO"],"speechConfig":{"voiceConfig":{"prebuiltVoiceConfig":{"voiceName":v}}}}}).encode()
        try:
          j=json.load(urllib.request.urlopen(urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",body,{"Content-Type":"application/json","x-goog-api-key":key}),timeout=60))
          pcm=base64.b64decode([p for p in j["candidates"][0]["content"]["parts"] if "inlineData" in p][0]["inlineData"]["data"])
          tmp=out+".wav"; open(tmp,"wb").write(wav(pcm))
          subprocess.run(["ffmpeg","-v","error","-y","-i",tmp,"-af","silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse","-ac","1","-b:a","48k",out],check=True); os.remove(tmp)
          print(lang,v,"ok",model,flush=True); ok=True; break
        except urllib.error.HTTPError as e:
          print(lang,v,model,e.code,flush=True)
        except Exception as e: print(lang,v,model,"err",str(e)[:60],flush=True)
      if ok: break
      time.sleep(20)
