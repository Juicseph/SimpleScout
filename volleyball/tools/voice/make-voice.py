"""
Builds the parts of the radio voice that come with the app, into js/voice/. Run only to update them; the results are in the repository.

  python3 -I tools/voice/make-voice.py MISAKI_WHEEL CMUDICT_INDEX_JS KOKORO_JS_DIR ORT_WEB_DIST TOKENIZER_JSON js/voice

  misaki 0.7.4 from PyPI (Apache 2.0): American English words with the sound letters Kokoro was trained on
  cmu-pronouncing-dictionary 3.0.0 from npm (CMUdict, BSD): many surnames, turned into the same letters, and what the letter table is learned from
  kokoro-js 1.2.1 from npm (Apache 2.0): the voices. Only the part for short lines is kept, in half precision
  onnxruntime-web 1.24.3 from npm (MIT): runs the model
  tokenizer.json of onnx-community/Kokoro-82M-v1.0-ONNX. The model itself is not packed: the app fetches it once, see js/voice.js
"""
import sys,json,re,math,random,collections,zlib,base64,zipfile,struct,array,os
wheel,cmujs,kokoro,ort,tok,dest=sys.argv[1:7]
z=zipfile.ZipFile(wheel); gold=json.loads(z.read('misaki/data/us_gold.json')); silver=json.loads(z.read('misaki/data/us_silver.json'))
raw={}
for line in open(cmujs,encoding='utf8'):
    m=re.match(r'\s+"((?:[^"\\]|\\.)*)": "([^"]*)"',line)
    if m and '(' not in m[1]: raw[m[1].replace('\\','')]=m[2].split('#')[0].split()
V={'AA':'ɑ','AE':'æ','AH':'ʌ','AO':'ɔ','AW':'W','AY':'I','EH':'ɛ','ER':'ɜɹ','EY':'A','IH':'ɪ','IY':'i','OW':'O','OY':'Y','UH':'ʊ','UW':'u'}
C={'B':'b','CH':'ʧ','D':'d','DH':'ð','F':'f','G':'ɡ','HH':'h','JH':'ʤ','K':'k','L':'l','M':'m','N':'n','NG':'ŋ','P':'p','R':'ɹ','S':'s','SH':'ʃ','T':'t','TH':'θ','V':'v','W':'w','Y':'j','Z':'z','ZH':'ʒ'}
def conv(ph):
    out=[]
    for i,p in enumerate(ph):
        if p[-1].isdigit():
            b,n=p[:-1],p[-1]; x=V[b]
            if n=='0': x={'AH':'ə','ER':'əɹ'}.get(b,x)
            out.append({'1':'ˈ','2':'ˌ','0':''}[n]+x)
        else: out.append(C[p])
    r=''.join(out)
    # an American t between vowels, the second unstressed, is a tap
    r=re.sub(r'(?<=[AIOWYiuæɑəɛɪɹʊʌɔ])t(?=[əɪiO])','ɾ',r)
    r=re.sub(r'(?<=[bdfhkmnpstvzðŋɡɾʃʒʤʧθ])əl(?=$|z$|d$)','ᵊl',r)
    r=re.sub(r'(?<=[td])ən(?=$|z$|t$)','ᵊn',r)
    return r
cmu={w:conv(p) for w,p in raw.items()}

# ---------- letters to sounds, for a name in no list: each letter gives 0 to 2 sounds, chosen by the letters around it ----------
def units(p): return re.findall(r'[ˈˌ]?(?:ɜɹ|əɹ|ᵊl|ᵊn|.)',p)
data=[(w,units(p)) for w,p in cmu.items() if w.isalpha() and w.isascii() and 2<len(w)<16]
random.seed(3); random.shuffle(data); train=data
# EM over which letter gives which sounds
cnt=collections.defaultdict(lambda:1.0); tot=collections.defaultdict(lambda:1.0)
def align(w,u,prob):
    n,m=len(w),len(u); INF=-1e9; import math
    best=[[INF]*(m+1) for _ in range(n+1)]; back=[[0]*(m+1) for _ in range(n+1)]; best[0][0]=0
    for i in range(n):
        for j in range(m+1):
            b=best[i][j]
            if b<=INF: continue
            for k in (0,1,2):
                if j+k<=m:
                    v=b+prob(w[i],tuple(u[j:j+k]))
                    if v>best[i+1][j+k]: best[i+1][j+k]=v; back[i+1][j+k]=k
    if best[n][m]<=INF: return None
    out=[]; j=m
    for i in range(n,0,-1): k=back[i][j]; out.append(tuple(u[j-k:j])); j-=k
    return out[::-1]
import math
strip=lambda t: tuple(x.replace('ˈ','').replace('ˌ','') for x in t)
vow=set('aeiouy'); isv=lambda x: x[-1] in 'AIOWYæɑəɛɪʊʌuiɔ' or x in('ɜɹ','əɹ')
def first(l,t):
    if not t: return -3.0
    if len(t)==1: return -1.0 if (l in vow)==isv(t[0]) else -4.0
    return -5.0
sample=train[:30000]; prob=first
for it in range(4):
    c=collections.Counter(); n=collections.Counter()
    for w,u in sample:
        su=list(strip(u)); a=align(w,su,prob)
        if a:
            for l,t in zip(w,a): c[(l,t)]+=1; n[l]+=1
    prob=(lambda c,n:(lambda l,t: math.log((c[(l,t)]+0.05)/(n[l]+5))))(c,n)
CTX=[(0,0),(0,1),(1,1),(1,2),(2,2),(2,3),(3,3),(4,4)]
tab=[collections.defaultdict(collections.Counter) for _ in CTX]
def ctx(w,i,l,r): s='#'*4+w+'#'*4; i+=4; return s[i-l:i]+'|'+s[i]+'|'+s[i+1:i+1+r]
k=0
for w,u in train:
    su=list(strip(u)); a=align(w,su,prob)
    if not a: continue
    j=0
    for i,t in enumerate(a):
        full=' '.join(u[j:j+len(t)]); j+=len(t)
        for q,(l,r) in enumerate(CTX): tab[q][ctx(w,i,l,r)][full]+=1
# keep a longer context only where it changes the answer and has been seen twice
keep=[{} for _ in CTX]
for q,(l,r) in enumerate(CTX):
    for key,c in tab[q].items():
        (v,n),=c.most_common(1); N=sum(c.values())
        if q and N<2: continue
        if q:
            L,ch,R=key.split('|'); w=(L+ch+R); i=len(L)
            # what the shorter ones say
            prev=None
            for p in range(q-1,-1,-1):
                l2,r2=CTX[p]; kk=(L[len(L)-l2:] if l2 else '')+'|'+ch+'|'+R[:r2]
                if kk in keep[p]: prev=keep[p][kk]; break
            if prev==v: continue
        keep[q][key]=v
print('entries',[len(k) for k in keep],sum(map(len,keep)))

# ---------- the word list ----------
pick=lambda v: v if isinstance(v,str) else v and v.get('DEFAULT')
low={};cap={}
for d in (silver,gold):
    for k,v in d.items():
        v=pick(v)
        if v and re.fullmatch(r"[a-z][a-z']*",k): low[k]=v
        elif v and re.fullmatch(r"[A-Z][a-z']+",k): cap[k.lower()]=v
words={w:low.get(w) or cap.get(w) or p for w,p in cmu.items() if re.fullmatch(r"[a-z][a-z']*",w)}
for w,p in cap.items(): words.setdefault(w,p)
pack=lambda b: base64.b64encode(zlib.compress(b,9)[2:-4]).decode() # plain deflate
put=lambda n,head,body: open(os.path.join(dest,n),'w',encoding='utf8').write(f'/* {head} Made by tools/voice/make-voice.py. */\n(window.VB_VOICE = window.VB_VOICE || {{}});\n{body}')
lines='\n'.join(f'{w}\t{p}' for w,p in sorted(words.items())); rules='\n'.join(f'{q}{k}\t{v}' for q,t in enumerate(keep) for k,v in sorted(t.items()))
put('words.js','How words and names sound. From misaki (Apache 2.0) and CMUdict (BSD).',f"VB_VOICE.words = '{pack(lines.encode())}';\nVB_VOICE.rules = '{pack(rules.encode())}';\n")

# ---------- the voices: one row of 256 numbers for each length of a line, up to LONG sound letters ----------
LONG=120
def half(name):
    a=array.array('f'); a.frombytes(open(f'{kokoro}/voices/{name}.bin','rb').read()[:LONG*1024]); return struct.pack(f'<{len(a)}e',*a)
names=['am_michael','am_fenrir','am_onyx','af_heart','af_bella']
vocab=json.load(open(tok))['model']['vocab']
put('styles.js','Voices of Kokoro-82M (Apache 2.0), by hexgrad.',f"VB_VOICE.long = {LONG};\nVB_VOICE.letters = {json.dumps(vocab,ensure_ascii=False)};\nVB_VOICE.styles = {{\n"+''.join(f"  {n}: '{base64.b64encode(half(n)).decode()}',\n" for n in names)+'};\n')

# ---------- what runs the model ----------
js=re.sub(r'\n?//# sourceMappingURL=.*','',open(f'{ort}/ort.wasm.min.js',encoding='utf8').read()); mjs=open(f'{ort}/ort-wasm-simd-threaded.mjs',encoding='utf8').read()
put('engine.js','ONNX Runtime Web 1.24.3 (MIT), Copyright (c) Microsoft Corporation.',f"VB_VOICE.ort = {json.dumps(js,ensure_ascii=False)};\nVB_VOICE.glue = {json.dumps(mjs,ensure_ascii=False)};\nVB_VOICE.wasm = '{pack(open(f'{ort}/ort-wasm-simd-threaded.wasm','rb').read())}';\n")
print(len(words),'words',sum(map(len,keep)),'letter rules')
