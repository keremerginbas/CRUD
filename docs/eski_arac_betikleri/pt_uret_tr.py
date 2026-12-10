# Parsel cizgi karolari (z14-16): IKA'dan cek, sunucuya yukle, yerelden sil. Kaldigi yerden devam eder.
import json,os,re,sys,time,subprocess,shutil,requests
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'analiz')
import p16_test as P
ROOT='/Users/kaan/THA-Harita/';STG='/private/tmp/claude-501/-Users-kaan-THA-Harita/499b49b1-0235-4608-9693-65039cac3582/scratchpad/pt_tr/'
DONE=ROOT+'analiz/pt_done.txt';B=1500
todo=[tuple(t) for t in json.load(open(ROOT+'analiz/pt_todo_tr.json'))]
done=set(open(DONE).read().split())
todo=[t for t in todo if '%d/%d/%d'%t not in done]
print('kalan',len(todo),flush=True)
from PIL import Image
import io
def bos(b):
    try:return Image.open(io.BytesIO(b)).convert('RGBA').getchannel('A').getbbox() is None
    except Exception:return False
def tok():return re.search(r'"(eyJ[^"]+)"',open(ROOT+'token.js').read()).group(1)
sess=requests.Session()
def fetch(t):
    z,x,y=t
    for k in range(4):
        try:
            r=sess.get('https://thamap.ikaharita.com/map/Wms',params=dict(SERVICE='WMS',VERSION='1.1.1',REQUEST='GetMap',FORMAT='image/png8',TRANSPARENT='true',LAYERS='tha:parseller',STYLES='',SRS='EPSG:3857',WIDTH=256,HEIGHT=256,BBOX=','.join(map(str,P.bbox(z,x,y))),access_token=P.T,SLD_BODY=P.sld(1.3)),timeout=60)
            if r.status_code in (401,403): return t,'AUTH'
            if r.status_code==200 and r.content[:4]==b'\x89PNG': return t,r.content
        except Exception: pass
        time.sleep(2*(k+1))
    return t,None
t0=time.time();n=0
for i in range(0,len(todo),B):
    P.T=tok();chunk=todo[i:i+B]
    with ThreadPoolExecutor(16) as ex: res=list(ex.map(fetch,chunk))
    if any(r[1]=='AUTH' for r in res): print('ANAHTAR GECERSIZ - durdu',flush=True);sys.exit(2)
    ok=[(t,b) for t,b in res if isinstance(b,bytes)];bosn=[t for t,b in ok if bos(b)];bs=set(bosn)
    shutil.rmtree(STG,ignore_errors=True);os.makedirs(STG,exist_ok=True);lst=[]
    for (z,x,y),b in ok:
        if (z,x,y) in bs: continue
        p='tiles/p_line/%d/%d/%d.png'%(z,x,y);os.makedirs(STG+os.path.dirname(p),exist_ok=True);open(STG+p,'wb').write(b);lst.append(p)
    open('/tmp/pt_list_tr.txt','w').write('\n'.join(lst)+'\n')
    for k in range(8):
        r=subprocess.run([os.path.expanduser('~/.local/bin/rsync'),'-t','--timeout=60','--files-from=/tmp/pt_list_tr.txt','-e','ssh -i '+os.path.expanduser('~/.ssh/xre_harita'),STG,'harita@192.168.1.248:/'],capture_output=True,text=True)
        if r.returncode==0:break
        print('rsync hata',r.returncode,r.stderr[-200:],flush=True)
        if 'No space left' in r.stderr: print('DISK DOLU - durdu',flush=True);sys.exit(3)
        time.sleep(300 if k<2 else 60)
    else: print('yukleme basarisiz - durdu',flush=True);sys.exit(4)
    with open(DONE,'a') as f: f.write('\n'.join('%d/%d/%d'%t for t,_ in ok)+'\n')
    n+=len(ok);shutil.rmtree(STG,ignore_errors=True)
    print('bos',len(bs),'tamam',n,'/',len(todo),'basarisiz',len(res)-len(ok),'gecen dk',round((time.time()-t0)/60,1),flush=True)
print('BITTI',flush=True)
